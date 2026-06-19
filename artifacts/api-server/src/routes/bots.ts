import { Router } from "express";
import { db, botsTable, filesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { z } from "zod";

const router = Router();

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
  return res.json({ success: true });
});

router.post("/bots/:botId/start", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });

  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const [updated] = await db.update(botsTable)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(botsTable.id, botId))
    .returning();
  return res.json(formatBot(updated));
});

router.post("/bots/:botId/stop", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });

  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const [updated] = await db.update(botsTable)
    .set({ status: "stopped", startedAt: null })
    .where(eq(botsTable.id, botId))
    .returning();
  return res.json(formatBot(updated));
});

export default router;
