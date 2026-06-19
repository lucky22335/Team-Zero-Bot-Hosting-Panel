import { Router } from "express";
import { db, botsTable, filesTable, activityTable } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";
import { z } from "zod";
import { getBotResources, getBotLogs, clearBotResources } from "../lib/resource-manager";

const router = Router();
const MAX_TOTAL_SERVERS = 9;

function requireAuth(req: any, res: any, next: any) {
  if (!(req.session as any).userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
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
  try {
    await db.insert(activityTable).values({ event, ...opts });
  } catch {}
}

const botInputSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["nodejs", "python"]),
});

router.get("/bots", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const bots = await db.select().from(botsTable).where(eq(botsTable.userId, userId));
  return res.json(bots.map(formatBot));
});

router.post("/bots", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;

  const userBots = await db.select().from(botsTable).where(eq(botsTable.userId, userId));
  if (userBots.length >= 1) {
    return res.status(400).json({ error: "You can only have 1 server per account" });
  }

  const [{ total }] = await db.select({ total: count() }).from(botsTable);
  if (total >= MAX_TOTAL_SERVERS) {
    return res.status(400).json({ error: "All servers are full. No slots available." });
  }

  const parsed = botInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const [bot] = await db.insert(botsTable).values({
    name: parsed.data.name,
    type: parsed.data.type,
    userId,
    status: "stopped",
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
  return res.json(formatBot(bot));
});

router.delete("/bots/:botId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  await db.delete(filesTable).where(eq(filesTable.botId, botId));
  await db.delete(botsTable).where(eq(botsTable.id, botId));
  clearBotResources(botId);
  logActivity("server_deleted", { userId, botId, botName: bot.name, detail: "Server deleted by user" });
  return res.json({ success: true });
});

router.patch("/bots/:botId/type", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const { type } = req.body;
  if (type !== "nodejs" && type !== "python") {
    return res.status(400).json({ error: "Invalid type." });
  }
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  if (bot.status === "running") {
    return res.status(400).json({ error: "Stop the server before changing language" });
  }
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
  const [updated] = await db.update(botsTable).set({ status: "running", startedAt: new Date() }).where(eq(botsTable.id, botId)).returning();
  clearBotResources(botId);
  logActivity("server_started", { userId, botId, botName: bot.name, detail: `${bot.type} server started` });
  return res.json(formatBot(updated));
});

router.post("/bots/:botId/stop", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  const [updated] = await db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, botId)).returning();
  clearBotResources(botId);
  logActivity("server_stopped", { userId, botId, botName: bot.name, detail: `${bot.type} server stopped` });
  return res.json(formatBot(updated));
});

router.get("/bots/:botId/stats", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  if (bot.status !== "running") {
    return res.json({ cpu: 0, ram: 0, storage: 0, status: "stopped" });
  }

  const resources = getBotResources(botId);
  return res.json({
    cpu: resources ? Math.round(resources.cpu * 10) / 10 : 0,
    ram: resources ? Math.round(resources.ram) : 0,
    storage: resources ? Math.round(resources.storage) : 0,
    status: bot.status,
    warnCount: resources?.warnCount ?? 0,
  });
});

router.get("/bots/:botId/console", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const logs = getBotLogs(botId);
  return res.json({ logs: logs.slice(-50) });
});

export default router;
