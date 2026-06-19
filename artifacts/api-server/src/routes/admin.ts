import { Router } from "express";
import { db, usersTable, botsTable, filesTable, activityTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";

const router = Router();

const ADMIN_PASSWORD = "ranausman094";
const ADMIN_TOKEN = "admin-team-zero-secret-token";
const MAX_TOTAL_SERVERS = 9;

function requireAdmin(req: any, res: any, next: any) {
  const token = req.headers["x-admin-token"] || (req.session as any).adminToken;
  if (token !== ADMIN_TOKEN) {
    return res.status(401).json({ error: "Admin access required" });
  }
  next();
}

router.post("/admin/login", (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Invalid admin password" });
  }
  (req.session as any).adminToken = ADMIN_TOKEN;
  return res.json({ success: true, token: ADMIN_TOKEN });
});

router.get("/admin/users", requireAdmin, async (req, res) => {
  const users = await db.select().from(usersTable);
  const result = await Promise.all(users.map(async (user) => {
    const bots = await db.select().from(botsTable).where(eq(botsTable.userId, user.id));
    const runningBots = bots.filter(b => b.status === "running").length;
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      password: user.rawPassword,
      createdAt: user.createdAt.toISOString(),
      botCount: bots.length,
      runningBots,
    };
  }));
  return res.json(result);
});

router.delete("/admin/users/:userId", requireAdmin, async (req, res) => {
  const userId = parseInt(req.params.userId);
  if (isNaN(userId)) return res.status(400).json({ error: "Invalid user id" });
  const bots = await db.select().from(botsTable).where(eq(botsTable.userId, userId));
  for (const bot of bots) {
    await db.delete(filesTable).where(eq(filesTable.botId, bot.id));
    await db.delete(botsTable).where(eq(botsTable.id, bot.id));
  }
  await db.delete(usersTable).where(eq(usersTable.id, userId));
  return res.json({ success: true });
});

router.get("/admin/bots", requireAdmin, async (req, res) => {
  const bots = await db.select().from(botsTable);
  return res.json(bots.map(bot => ({
    id: bot.id,
    name: bot.name,
    type: bot.type,
    status: bot.status,
    userId: bot.userId,
    createdAt: bot.createdAt.toISOString(),
    startedAt: bot.startedAt ? bot.startedAt.toISOString() : null,
  })));
});

router.delete("/admin/bots/:botId", requireAdmin, async (req, res) => {
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  await db.delete(filesTable).where(eq(filesTable.botId, botId));
  await db.delete(botsTable).where(eq(botsTable.id, botId));
  return res.json({ success: true });
});

router.get("/admin/bots/:botId/files", requireAdmin, async (req, res) => {
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const files = await db.select().from(filesTable).where(eq(filesTable.botId, botId));
  return res.json(files.map(f => ({
    id: f.id,
    name: f.name,
    content: f.content,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt ? f.updatedAt.toISOString() : null,
  })));
});

router.get("/admin/stats", requireAdmin, async (req, res) => {
  const users = await db.select().from(usersTable);
  const bots = await db.select().from(botsTable);
  const runningBots = bots.filter(b => b.status === "running").length;
  return res.json({
    totalUsers: users.length,
    totalBots: bots.length,
    runningBots,
    stoppedBots: bots.length - runningBots,
    maxServers: MAX_TOTAL_SERVERS,
    availableSlots: Math.max(0, MAX_TOTAL_SERVERS - bots.length),
  });
});

router.get("/admin/activity", requireAdmin, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit as string || "50"), 100);
  const events = await db.select().from(activityTable)
    .orderBy(desc(activityTable.createdAt))
    .limit(limit);
  return res.json(events.map(e => ({
    id: e.id,
    event: e.event,
    userId: e.userId,
    username: e.username,
    botId: e.botId,
    botName: e.botName,
    detail: e.detail,
    createdAt: e.createdAt.toISOString(),
  })));
});

export default router;
