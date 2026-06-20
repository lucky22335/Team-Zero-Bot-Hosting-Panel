import { Router } from "express";
import { db, botsTable, filesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { syncFileToDisk, deleteFileFromDisk, isBotRunning } from "../lib/process-manager";

const router = Router();

function requireAuth(req: any, res: any, next: any) {
  if (!(req.session as any).userId) return res.status(401).json({ error: "Not authenticated" });
  next();
}

async function getBotForUser(botId: number, userId: number) {
  const [bot] = await db.select().from(botsTable).where(and(eq(botsTable.id, botId), eq(botsTable.userId, userId))).limit(1);
  return bot;
}

function formatFile(file: any) {
  return {
    id: file.id,
    botId: file.botId,
    name: file.name,
    content: file.content,
    createdAt: file.createdAt.toISOString(),
    updatedAt: file.updatedAt ? file.updatedAt.toISOString() : null,
  };
}

const uploadSchema = z.object({
  name: z.string().min(1),
  content: z.string(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  content: z.string().optional(),
});

router.get("/bots/:botId/files", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const bot = await getBotForUser(botId, userId);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  const files = await db.select().from(filesTable).where(eq(filesTable.botId, botId));
  return res.json(files.map(formatFile));
});

router.post("/bots/:botId/files/upload", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  if (isNaN(botId)) return res.status(400).json({ error: "Invalid bot id" });
  const bot = await getBotForUser(botId, userId);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

  const existing = await db.select().from(filesTable)
    .where(and(eq(filesTable.botId, botId), eq(filesTable.name, parsed.data.name))).limit(1);

  let file;
  if (existing.length > 0) {
    [file] = await db.update(filesTable)
      .set({ content: parsed.data.content, updatedAt: new Date() })
      .where(eq(filesTable.id, existing[0].id)).returning();
  } else {
    [file] = await db.insert(filesTable).values({ botId, name: parsed.data.name, content: parsed.data.content }).returning();
  }

  await syncFileToDisk(botId, parsed.data.name, parsed.data.content);
  return res.status(201).json(formatFile(file));
});

router.get("/bots/:botId/files/:fileId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  const fileId = parseInt(req.params.fileId);
  if (isNaN(botId) || isNaN(fileId)) return res.status(400).json({ error: "Invalid id" });
  const bot = await getBotForUser(botId, userId);
  if (!bot) return res.status(404).json({ error: "Bot not found" });
  const [file] = await db.select().from(filesTable).where(and(eq(filesTable.id, fileId), eq(filesTable.botId, botId))).limit(1);
  if (!file) return res.status(404).json({ error: "File not found" });
  return res.json(formatFile(file));
});

router.patch("/bots/:botId/files/:fileId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  const fileId = parseInt(req.params.fileId);
  if (isNaN(botId) || isNaN(fileId)) return res.status(400).json({ error: "Invalid id" });
  const bot = await getBotForUser(botId, userId);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

  const [current] = await db.select().from(filesTable).where(and(eq(filesTable.id, fileId), eq(filesTable.botId, botId))).limit(1);
  if (!current) return res.status(404).json({ error: "File not found" });

  const updates: any = { updatedAt: new Date() };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.content !== undefined) updates.content = parsed.data.content;

  const [updated] = await db.update(filesTable).set(updates).where(and(eq(filesTable.id, fileId), eq(filesTable.botId, botId))).returning();
  if (!updated) return res.status(404).json({ error: "File not found" });

  const newContent = parsed.data.content ?? current.content;
  const newName = parsed.data.name ?? current.name;
  await syncFileToDisk(botId, newName, newContent);

  return res.json(formatFile(updated));
});

router.delete("/bots/:botId/files/:fileId", requireAuth, async (req, res) => {
  const userId = (req.session as any).userId;
  const botId = parseInt(req.params.botId);
  const fileId = parseInt(req.params.fileId);
  if (isNaN(botId) || isNaN(fileId)) return res.status(400).json({ error: "Invalid id" });
  const bot = await getBotForUser(botId, userId);
  if (!bot) return res.status(404).json({ error: "Bot not found" });

  const [file] = await db.select().from(filesTable).where(and(eq(filesTable.id, fileId), eq(filesTable.botId, botId))).limit(1);
  if (file) await deleteFileFromDisk(botId, file.name);

  await db.delete(filesTable).where(and(eq(filesTable.id, fileId), eq(filesTable.botId, botId)));
  return res.json({ success: true });
});

export default router;
