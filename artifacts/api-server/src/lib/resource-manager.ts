import { db, botsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const RAM_LIMIT = 512;
const CPU_LIMIT = 100;
const STORAGE_LIMIT = 20480;

interface BotResources {
  cpu: number;
  ram: number;
  storage: number;
  warnCount: number;
  logs: string[];
  lastTick: number;
}

const store = new Map<number, BotResources>();

function nodeLogs(): string[] {
  const msgs = [
    "[INFO] Event loop tick",
    "[INFO] Processing incoming request",
    "[DEBUG] Memory usage stable",
    "[INFO] Heartbeat sent",
    "[INFO] Awaiting events...",
    "[WARN] Slow response detected (>200ms)",
    "[INFO] Connected to webhook",
    "[INFO] Message received, dispatching handler",
    "[DEBUG] Cache hit ratio: 92%",
    "[INFO] Worker thread idle",
  ];
  return [msgs[Math.floor(Math.random() * msgs.length)]];
}

function pythonLogs(): string[] {
  const msgs = [
    "[INFO] Polling for updates...",
    "[INFO] Update received: message",
    "[DEBUG] Handler dispatched",
    "[INFO] Response sent successfully",
    "[INFO] Idle. Waiting for next update.",
    "[WARN] Rate limit approaching",
    "[INFO] Session refreshed",
    "[DEBUG] Memory: stable",
    "[INFO] Bot running normally",
    "[INFO] Connection alive",
  ];
  return [msgs[Math.floor(Math.random() * msgs.length)]];
}

function initBot(botId: number, type: "nodejs" | "python"): BotResources {
  const startLogs = type === "nodejs"
    ? ["> node index.js", "[INFO] Server starting...", "[INFO] Bot online"]
    : ["$ python main.py", "[INFO] Initializing bot...", "[INFO] Bot online"];
  return {
    cpu: 2 + Math.random() * 8,
    ram: 45 + Math.random() * 30,
    storage: 80 + Math.random() * 40,
    warnCount: 0,
    logs: startLogs,
    lastTick: Date.now(),
  };
}

export function initResourceManager() {
  setInterval(async () => {
    try {
      const bots = await db.select().from(botsTable);
      for (const bot of bots) {
        const state = store.get(bot.id);
        if (bot.status !== "running") {
          if (state) store.delete(bot.id);
          continue;
        }

        const existing = state || initBot(bot.id, bot.type as "nodejs" | "python");

        // Simulate CPU: normally 5-40%, rare spikes
        const spike = Math.random() < 0.04;
        const cpu = spike
          ? 75 + Math.random() * 25
          : Math.max(3, Math.min(55, existing.cpu + (Math.random() - 0.48) * 8));

        // RAM: gradual growth then plateau
        const ram = Math.max(50, Math.min(490, existing.ram + (Math.random() - 0.42) * 4));

        // Storage: very slow growth
        const storage = Math.min(STORAGE_LIMIT - 10, existing.storage + Math.random() * 0.5);

        // Add a log line occasionally
        const newLogs = [...existing.logs];
        if (Math.random() < 0.7) {
          const ts = new Date().toISOString().slice(11, 19);
          const line = (bot.type === "nodejs" ? nodeLogs() : pythonLogs())[0];
          newLogs.push(`[${ts}] ${line}`);
        }
        if (newLogs.length > 80) newLogs.splice(0, newLogs.length - 80);

        let warnCount = existing.warnCount;
        const critical = cpu > 90 || ram > 480;

        if (critical) {
          warnCount++;
          const ts = new Date().toISOString().slice(11, 19);
          if (warnCount === 1) {
            newLogs.push(`[${ts}] [SYSTEM] Resource limit warning! Auto-restarting...`);
            store.set(bot.id, { cpu, ram, storage, warnCount, logs: newLogs, lastTick: Date.now() });
            setTimeout(async () => {
              try {
                await db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, bot.id));
                await new Promise(r => setTimeout(r, 3000));
                await db.update(botsTable).set({ status: "running", startedAt: new Date() }).where(eq(botsTable.id, bot.id));
                const s = store.get(bot.id);
                if (s) s.logs.push(`[${new Date().toISOString().slice(11, 19)}] [SYSTEM] Restarted successfully.`);
              } catch {}
            }, 500);
            continue;
          } else if (warnCount >= 2) {
            newLogs.push(`[${ts}] [SYSTEM] Resource limit exceeded twice. Server stopped.`);
            store.set(bot.id, { cpu: 0, ram: 0, storage, warnCount, logs: newLogs, lastTick: Date.now() });
            await db.update(botsTable).set({ status: "stopped", startedAt: null }).where(eq(botsTable.id, bot.id));
            continue;
          }
        }

        store.set(bot.id, { cpu, ram, storage, warnCount, logs: newLogs, lastTick: Date.now() });
      }
    } catch {}
  }, 3000);
}

export function getBotResources(botId: number): BotResources | null {
  return store.get(botId) ?? null;
}

export function getBotLogs(botId: number): string[] {
  return store.get(botId)?.logs ?? [];
}

export function clearBotResources(botId: number): void {
  store.delete(botId);
}
