import { Router } from "express";
import { db, botsTable, filesTable, activityTable } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";
import { z } from "zod";
import {
  startBot, stopBot, restartBot,
  getBotStats, getBotLogs, isBotRunning,
} from "../lib/process-manager";

const router = Router();
const MAX_TOTAL_SERVERS = 9;

function requireAuth(req: any, res: any, next: any) {
  if (!(req.session as any).userId) return res.status(401).json({ error: "Not authenticated" });
  next();
}

function formatBot(bot: any) {
  return {
    id: bot.id,
    name: bot.name,
    type: bot.type,
    status: bot.status,
    userId: bot.userId,
    createdAt: bot.createdAt.toISOString(),
    startedAt: bot.startedAt ? bot.startedAt.toISOString() : null,
  };
}

async function logActivity(event: string, opts: { userId?: number; username?: string; botId?: number; botName?: string; detail?: string }) {
  try { await db.insert(activityTable).values({ event, ...opts }); } catch {}
}

const botInputSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["nodejs", "python"]),
});

router.get("/bots", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const bots = await db.select().from(botsTable).where(eq(botsTable.userId, userId));
  return res.json(bots.map(b => ({
    ...formatBot(b),
    status: isBotRunning(b.id) ? "running" : b.status,
  })));
});

router.post("/bots", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const userBots = await db.select().from(botsTable).where(eq(botsTable.userId, userId));
  if (userBots.length >= 1) return res.status(400).json({ error: "You can only have 1 server per account" });

  const [{ total }] = await db.select({ total: count() }).from(botsTable);
  if (total >= MAX_TOTAL_SERVERS) return res.status(400).json({ error: "All servers are full. No slots available." });

  const parsed = botInputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

  const [bot] = await db.insert(botsTable).values({
    name: parsed.data.name, type: parsed.data.type, userId, status: "stopped",
  }).returning();

  logActivity("server_created", { userId, botId: bot.id, botName: bot.name, detail: `Created ${bot.type} server` });
  return res.status(201).json(formatBot(bot));
});

router.get("/bots/:botId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  return res.json({ ...formatBot(bot), status: isBotRunning(botId) ? "running" : bot.status });
});

router.delete("/bots/:botId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  await stopBot(botId);
  await db.delete(filesTable).where(eq(filesTable.botId, botId));
  await db.delete(botsTable).where(eq(botsTable.id, botId));
  logActivity("server_deleted", { userId, botId, botName: bot.name, detail: "Server deleted by user" });
  return res.json({ success: true });
});

router.patch("/bots/:botId/type", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const { type } = req.body;
  if (type !== "nodejs" && type !== "python") return res.status(400).json({ error: "Invalid type." });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  if (isBotRunning(botId)) return res.status(400).json({ error: "Stop the server before changing language" });
  const [updated] = await db.update(botsTable).set({ type }).where(eq(botsTable.id, botId)).returning();
  logActivity("language_changed", { userId, botId, botName: bot.name, detail: `Changed from ${bot.type} to ${type}` });
  return res.json(formatBot(updated));
});

router.post("/bots/:botId/start", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const result = await startBot(botId);
  if (!result.ok) return res.status(400).json({ error: result.error });

  logActivity("server_started", { userId, botId, botName: bot.name, detail: `${bot.type} server started` });
  const [updated] = await db.select().from(botsTable).where(eq(botsTable.id, botId)).limit(1);
  return res.json({ ...formatBot(updated), status: "running" });
});

router.post("/bots/:botId/stop", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  await stopBot(botId);
  await db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, botId));
  logActivity("server_stopped", { userId, botId, botName: bot.name, detail: `${bot.type} server stopped` });
  return res.json({ ...formatBot(bot), status: "stopped", startedAt: null });
});

router.post("/bots/:botId/restart", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const result = await restartBot(botId);
  if (!result.ok) return res.status(400).json({ error: result.error });

  logActivity("server_restarted", { userId, botId, botName: bot.name, detail: `${bot.type} server restarted` });
  const [updated] = await db.select().from(botsTable).where(eq(botsTable.id, botId)).limit(1);
  return res.json({ ...formatBot(updated), status: "running" });
});

router.get("/bots/:botId/stats", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const running = isBotRunning(botId);
  if (!running) return res.json({ cpu: 0, ram: 0, storage: 0, status: "stopped", warnCount: 0 });

  const stats = getBotStats(botId);
  return res.json({
    cpu: stats?.cpu ?? 0,
    ram: stats?.ram ?? 0,
    storage: stats?.storage ?? 0,
    status: "running",
    warnCount: stats?.warnCount ?? 0,
  });
});

router.get("/bots/:botId/console", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const logs = getBotLogs(botId);
  return res.json({ logs: logs.slice(-100) });
});

export default router;
