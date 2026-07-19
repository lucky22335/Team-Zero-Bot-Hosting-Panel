import { spawn, spawnSync, ChildProcess } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { db, botsTable, filesTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const BOT_BASE_DIR = "/tmp/bots";
const MAX_LOG_LINES = 300;
const RAM_LIMIT_MB = 512;
const CPU_WARN_PCT = 90;

interface ProcessEntry {
  proc: ChildProcess;
  logs: string[];
  cpu: number;
  ram: number;
  storage: number;
  warnCount: number;
  startedAt: number;
}

const procs = new Map<number, ProcessEntry>();

function ts(): string {
  return new Date().toISOString().slice(11, 19);
}

function pushLog(entry: ProcessEntry, line: string) {
  entry.logs.push(line);
  if (entry.logs.length > MAX_LOG_LINES) entry.logs.splice(0, entry.logs.length - MAX_LOG_LINES);
}

async function getBotDir(botId: number): Promise<string> {
  const dir = path.join(BOT_BASE_DIR, String(botId));
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

async function writeBotFilesToDisk(botId: number): Promise<void> {
  const dir = await getBotDir(botId);
  const files = await db.select().from(filesTable).where(eq(filesTable.botId, botId));
  await Promise.all(files.map(f => fs.writeFile(path.join(dir, f.name), f.content, "utf-8")));
}

async function readProcStat(pid: number): Promise<{ user: number; sys: number } | null> {
  try {
    const raw = await fs.readFile(`/proc/${pid}/stat`, "utf-8");
    const parts = raw.split(" ");
    return { user: parseInt(parts[13] ?? "0"), sys: parseInt(parts[14] ?? "0") };
  } catch { return null; }
}

async function readProcRam(pid: number): Promise<number> {
  try {
    const raw = await fs.readFile(`/proc/${pid}/status`, "utf-8");
    const match = raw.match(/VmRSS:\s+(\d+)\s+kB/);
    return match ? Math.round(parseInt(match[1]) / 1024) : 0;
  } catch { return 0; }
}

async function getDirSize(dirPath: string): Promise<number> {
  try {
    const entries = await fs.readdir(dirPath);
    const sizes = await Promise.all(entries.map(async e => {
      try { const s = await fs.stat(path.join(dirPath, e)); return s.isFile() ? s.size : 0; }
      catch { return 0; }
    }));
    return Math.round(sizes.reduce((a, b) => a + b, 0) / 1024);
  } catch { return 0; }
}

const prevCpuSamples = new Map<number, { user: number; sys: number; wallMs: number }>();

setInterval(async () => {
  for (const [botId, entry] of procs.entries()) {
    const pid = entry.proc.pid;
    if (!pid) continue;
    try {
      const stat = await readProcStat(pid);
      if (stat) {
        const prev = prevCpuSamples.get(botId);
        const now = Date.now();
        if (prev) {
          const deltaUser = stat.user - prev.user;
          const deltaSys = stat.sys - prev.sys;
          const deltaWall = (now - prev.wallMs) / 10;
          entry.cpu = Math.min(100, Math.round(((deltaUser + deltaSys) / Math.max(1, deltaWall)) * 100 * 10) / 10);
        }
        prevCpuSamples.set(botId, { user: stat.user, sys: stat.sys, wallMs: now });
      }
      const ram = await readProcRam(pid);
      if (ram > 0) entry.ram = ram;
      const dir = path.join(BOT_BASE_DIR, String(botId));
      entry.storage = await getDirSize(dir);

      if (entry.ram > RAM_LIMIT_MB || entry.cpu > CPU_WARN_PCT) {
        entry.warnCount++;
        if (entry.warnCount === 1) {
          pushLog(entry, `[${ts()}] [SYSTEM] ⚠️ Resource limit warning! Auto-restarting...`);
          await restartBot(botId);
        } else if (entry.warnCount >= 2) {
          pushLog(entry, `[${ts()}] [SYSTEM] ❌ Resource limit exceeded twice. Server stopped.`);
          await stopBot(botId);
          db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, botId)).catch(() => {});
        }
      }
    } catch {}
  }
}, 3000);

export async function startBot(botId: number): Promise<{ ok: boolean; error?: string }> {
  if (procs.has(botId)) await stopBot(botId);

  const [bot] = await db.select().from(botsTable).where(eq(botsTable.id, botId)).limit(1);
  if (!bot) return { ok: false, error: "Bot not found" };

  const files = await db.select().from(filesTable).where(eq(filesTable.botId, botId));
  const isNode = bot.type === "nodejs";
  const entryFile = isNode ? "index.js" : "main.py";
  const hasEntry = files.some(f => f.name === entryFile);

  if (!hasEntry) {
    return {
      ok: false,
      error: `Entry file "${entryFile}" not found. Please create it in the file manager first.`,
    };
  }

  await writeBotFilesToDisk(botId);
  const dir = await getBotDir(botId);

  const entry: ProcessEntry = {
    proc: null as any,
    logs: [],
    cpu: 0, ram: 0, storage: 0, warnCount: 0, startedAt: Date.now(),
  };

  // Install dependencies first
  if (isNode) {
    const hasPkg = files.some(f => f.name === "package.json");
    if (hasPkg) {
      pushLog(entry, `[${ts()}] [SYSTEM] Installing npm packages...`);
      const install = spawnSync("npm", ["install", "--prefer-offline", "--no-audit", "--no-fund"], {
        cwd: dir, timeout: 120000,
        env: { ...process.env, npm_config_cache: path.join(dir, ".npm-cache") },
      });
      if (install.status === 0) {
        pushLog(entry, `[${ts()}] [SYSTEM] ✅ npm install done`);
      } else {
        const errOut = (install.stderr?.toString() || install.stdout?.toString() || "").slice(0, 500);
        pushLog(entry, `[${ts()}] [SYSTEM] ⚠️ npm install warning: ${errOut}`);
      }
    }
  } else {
    const hasReqs = files.some(f => f.name === "requirements.txt");
    if (hasReqs) {
      pushLog(entry, `[${ts()}] [SYSTEM] Installing Python packages...`);
      const install = spawnSync("pip", ["install", "-r", "requirements.txt", "-q", "--break-system-packages"], {
        cwd: dir, timeout: 180000,
      });
      if (install.status === 0) {
        pushLog(entry, `[${ts()}] [SYSTEM] ✅ pip install done`);
      } else {
        const errOut = (install.stderr?.toString() || "").slice(0, 500);
        pushLog(entry, `[${ts()}] [SYSTEM] ⚠️ pip install warning: ${errOut}`);
      }
    }
  }

  const cmd = isNode ? "node" : "python3";
  pushLog(entry, `[${ts()}] [SYSTEM] Starting ${isNode ? "Node.js" : "Python"} → ${entryFile}`);

  const proc = spawn(cmd, [entryFile], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: "production", HOME: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });

  entry.proc = proc;
  procs.set(botId, entry);

  proc.stdout?.on("data", (chunk: Buffer) => {
    chunk.toString().split("\n").filter(l => l.trim()).forEach(l => pushLog(entry, `[${ts()}] ${l}`));
  });

  proc.stderr?.on("data", (chunk: Buffer) => {
    chunk.toString().split("\n").filter(l => l.trim()).forEach(l => pushLog(entry, `[${ts()}] [ERR] ${l}`));
  });

  proc.on("error", (err) => {
    pushLog(entry, `[${ts()}] [SYSTEM] Failed to start: ${err.message}`);
    procs.delete(botId);
    db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, botId)).catch(() => {});
  });

  proc.on("exit", (code, signal) => {
    const reason = signal ? `signal ${signal}` : `exit code ${code ?? "?"}`;
    pushLog(entry, `[${ts()}] [SYSTEM] Process exited (${reason})`);
    procs.delete(botId);
    prevCpuSamples.delete(botId);
    db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, botId)).catch(() => {});
  });

  pushLog(entry, `[${ts()}] [SYSTEM] Process started (PID ${proc.pid ?? "?"})`);
  await db.update(botsTable).set({ status: "running", startedAt: new Date() }).where(eq(botsTable.id, botId));
  return { ok: true };
}

export async function stopBot(botId: number): Promise<void> {
  const entry = procs.get(botId);
  if (!entry) return;
  try {
    entry.proc.kill("SIGTERM");
    setTimeout(() => { try { entry.proc.kill("SIGKILL"); } catch {} }, 3000);
  } catch {}
  procs.delete(botId);
  prevCpuSamples.delete(botId);
}

export async function restartBot(botId: number): Promise<{ ok: boolean; error?: string }> {
  const prevLogs = [...(procs.get(botId)?.logs ?? [])];
  const prevWarnCount = procs.get(botId)?.warnCount ?? 0;
  await stopBot(botId);
  await new Promise(r => setTimeout(r, 800));
  const result = await startBot(botId);
  const newEntry = procs.get(botId);
  if (newEntry && prevLogs.length > 0) {
    newEntry.logs = [...prevLogs, `[${ts()}] [SYSTEM] ─── Restarting ───`, ...newEntry.logs];
    if (newEntry.logs.length > MAX_LOG_LINES) newEntry.logs.splice(0, newEntry.logs.length - MAX_LOG_LINES);
    newEntry.warnCount = prevWarnCount;
  }
  return result;
}

export function getBotStats(botId: number) {
  const e = procs.get(botId);
  return e ? { cpu: e.cpu, ram: e.ram, storage: e.storage, warnCount: e.warnCount } : null;
}

export function getBotLogs(botId: number): string[] {
  return procs.get(botId)?.logs ?? [];
}

export function isBotRunning(botId: number): boolean {
  return procs.has(botId);
}

export async function syncFileToDisk(botId: number, filename: string, content: string): Promise<void> {
  try {
    const dir = await getBotDir(botId);
    await fs.writeFile(path.join(dir, filename), content, "utf-8");
  } catch {}
}

export async function deleteFileFromDisk(botId: number, filename: string): Promise<void> {
  try {
    await fs.unlink(path.join(BOT_BASE_DIR, String(botId), filename));
  } catch {}
}
