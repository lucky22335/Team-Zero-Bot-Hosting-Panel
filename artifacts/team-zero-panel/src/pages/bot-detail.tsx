import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation, useParams } from "wouter";
import {
  useGetMe, useGetBot, useListFiles,
  useUploadFile, useUpdateFile, useDeleteFile,
  getGetBotQueryKey, getListFilesQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Play, Square, RefreshCw, FileCode2, FileJson, FileText,
  File as FileIcon, Plus, Save, Trash2, Edit2, TerminalSquare,
  Cpu, MemoryStick, HardDrive, AlertTriangle, Upload, FolderOpen, X
} from "lucide-react";

interface BotStats { cpu: number; ram: number; storage: number; status: string; warnCount: number; }
const RAM_LIMIT = 512;
const CPU_LIMIT = 100;
const STORAGE_LIMIT = 20480;

function ResourceBar({ value, max, label, unit, icon: Icon, warn = 80, danger = 92 }: {
  value: number; max: number; label: string; unit: string; icon: React.ElementType; warn?: number; danger?: number;
}) {
  const pct = Math.min(100, (value / max) * 100);
  const color = pct >= danger ? "bg-destructive" : pct >= warn ? "bg-yellow-500" : "bg-primary";
  const textColor = pct >= danger ? "text-destructive" : pct >= warn ? "text-yellow-400" : "text-primary";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground"><Icon className="w-3.5 h-3.5" /><span>{label}</span></div>
        <span className={`font-mono font-bold ${textColor}`}>{value.toFixed(1)}{unit} / {max}{unit}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function getFileIcon(name: string) {
  if (name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.mjs')) return <FileCode2 className="w-3.5 h-3.5 text-yellow-400" />;
  if (name.endsWith('.py')) return <FileCode2 className="w-3.5 h-3.5 text-blue-400" />;
  if (name.endsWith('.json')) return <FileJson className="w-3.5 h-3.5 text-orange-400" />;
  if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.env')) return <FileText className="w-3.5 h-3.5 text-muted-foreground" />;
  return <FileIcon className="w-3.5 h-3.5 text-muted-foreground" />;
}

function logColor(line: string) {
  if (line.includes("[SYSTEM]")) return "text-cyan-400";
  if (line.includes("[ERR]") || line.includes("Error") || line.includes("error") || line.includes("TypeError") || line.includes("SyntaxError")) return "text-red-400";
  if (line.includes("[WARN]") || line.includes("warn")) return "text-yellow-300";
  if (line.includes("online") || line.includes("ready") || line.includes("started") || line.includes("connected") || line.includes("Running")) return "text-green-400";
  if (line.includes("stopped") || line.includes("exit")) return "text-orange-400";
  return "text-gray-300";
}

export default function BotDetail() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const botId = parseInt(params.botId || "0", 10);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: user, error: authError } = useGetMe();
  const { data: bot } = useGetBot(botId, { query: { enabled: !!user && !!botId, refetchInterval: 3000 } as any });
  const { data: files, refetch: refetchFiles } = useListFiles(botId, { query: { enabled: !!bot } as any });

  const uploadFile = useUploadFile();
  const updateFile = useUpdateFile();
  const deleteFile = useDeleteFile();

  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [activeTab, setActiveTab] = useState<"files" | "console">("files");
  const [stats, setStats] = useState<BotStats | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);
  const [actionPending, setActionPending] = useState<"start" | "stop" | "restart" | null>(null);

  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [newFileContent, setNewFileContent] = useState("");

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameFileId, setRenameFileId] = useState<number | null>(null);
  const [renameName, setRenameName] = useState("");

  const consoleRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (authError) setLocation("/login"); }, [authError, setLocation]);

  const activeFile = files?.find(f => f.id === activeFileId);

  useEffect(() => {
    if (activeFile) {
      setFileContent(activeFile.content);
      setSavedContent(activeFile.content);
    } else {
      setFileContent("");
      setSavedContent("");
    }
  }, [activeFileId, activeFile?.id]);

  const pollData = useCallback(async () => {
    if (!user || !botId) return;
    try {
      const [sr, cr] = await Promise.all([
        fetch(`/api/bots/${botId}/stats`, { credentials: "include" }),
        fetch(`/api/bots/${botId}/console`, { credentials: "include" }),
      ]);
      if (sr.ok) setStats(await sr.json());
      if (cr.ok) { const d = await cr.json(); setConsoleLogs(d.logs || []); }
    } catch {}
  }, [user, botId]);

  useEffect(() => {
    pollData();
    const id = setInterval(pollData, 2000);
    return () => clearInterval(id);
  }, [pollData]);

  useEffect(() => {
    if (consoleRef.current) consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
  }, [consoleLogs]);

  if (!user) return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-transparent border-t-primary animate-spin" />
    </div>
  );
  if (!bot) return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-transparent border-t-primary animate-spin" />
    </div>
  );

  const isRunning = bot.status === "running";

  async function doAction(action: "start" | "stop" | "restart") {
    setActionPending(action);
    try {
      const res = await fetch(`/api/bots/${botId}/${action}`, { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || `Failed to ${action}`, variant: "destructive" });
      } else {
        queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
        if (action === "stop") setConsoleLogs([]);
        if (action === "restart") setActiveTab("console");
        toast({ title: action === "start" ? "Server starting..." : action === "stop" ? "Server stopped" : "Server restarting..." });
      }
    } catch {
      toast({ title: `Failed to ${action}`, variant: "destructive" });
    } finally {
      setActionPending(null);
      setTimeout(() => queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) }), 1500);
    }
  }

  async function handleChangeLanguage() {
    if (!bot) return;
    if (isRunning) { toast({ title: "Stop the server before changing language", variant: "destructive" }); return; }
    const newType = bot.type === "nodejs" ? "python" : "nodejs";
    if (!confirm(`Switch to ${newType === "nodejs" ? "Node.js" : "Python"}? Files will be kept.`)) return;
    const res = await fetch(`/api/bots/${botId}/type`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      credentials: "include", body: JSON.stringify({ type: newType }),
    });
    if (res.ok) {
      queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
      toast({ title: `Language changed to ${newType === "nodejs" ? "Node.js" : "Python"}` });
    } else {
      const d = await res.json();
      toast({ title: d.error || "Failed", variant: "destructive" });
    }
  }

  function handleSaveFile() {
    if (!activeFileId) return;
    updateFile.mutate({ botId, fileId: activeFileId, data: { content: fileContent } }, {
      onSuccess: () => {
        setSavedContent(fileContent);
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey(botId) });
        toast({ title: "File saved" });
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" })
    });
  }

  function handleCreateFile(e: React.FormEvent) {
    e.preventDefault();
    uploadFile.mutate({ botId, data: { name: newFileName, content: newFileContent } }, {
      onSuccess: (f) => {
        refetchFiles();
        setNewFileOpen(false); setNewFileName(""); setNewFileContent("");
        setActiveFileId(f.id);
        toast({ title: `${newFileName} created` });
      },
      onError: () => toast({ title: "Failed to create file", variant: "destructive" })
    });
  }

  function handlePhoneUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      uploadFile.mutate({ botId, data: { name: file.name, content } }, {
        onSuccess: (f) => {
          refetchFiles();
          setActiveFileId(f.id);
          toast({ title: `${file.name} uploaded` });
        },
        onError: () => toast({ title: "Upload failed", variant: "destructive" })
      });
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleDeleteFile(fileId: number, name: string) {
    if (!confirm(`Delete "${name}"?`)) return;
    deleteFile.mutate({ botId, fileId }, {
      onSuccess: () => {
        if (activeFileId === fileId) { setActiveFileId(null); setFileContent(""); setSavedContent(""); }
        refetchFiles();
        toast({ title: "File deleted" });
      }
    });
  }

  function openRename(fileId: number, name: string) {
    setRenameFileId(fileId); setRenameName(name); setRenameOpen(true);
  }

  function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameFileId || !renameName.trim()) return;
    updateFile.mutate({ botId, fileId: renameFileId, data: { name: renameName.trim() } }, {
      onSuccess: () => {
        refetchFiles(); setRenameOpen(false);
        toast({ title: "File renamed" });
      }
    });
  }

  const isUnsaved = activeFile && fileContent !== savedContent;

  return (
    <Layout>
      <div className="flex flex-col" style={{ height: "calc(100vh - 57px)" }}>

        {/* Header */}
        <div className="bg-[#111] border-b border-border px-3 py-2 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="ghost" size="icon" asChild className="h-8 w-8 shrink-0">
              <Link href="/dashboard"><ArrowLeft className="w-4 h-4" /></Link>
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm truncate">{bot.name}</span>
                <button
                  onClick={handleChangeLanguage}
                  disabled={isRunning}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border font-bold shrink-0
                    ${bot.type === "nodejs" ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" : "bg-blue-500/10 text-blue-400 border-blue-500/20"}
                    ${isRunning ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:opacity-80"}`}
                  title={isRunning ? "Stop first" : "Click to switch language"}
                >
                  {bot.type === "nodejs" ? "Node.js" : "Python"}
                  {!isRunning && " ⇄"}
                </button>
                <div className="flex items-center gap-1.5">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? "bg-green-500 shadow-[0_0_8px_rgba(0,255,0,0.6)] animate-pulse" : "bg-gray-500"}`} />
                  <span className={`text-xs uppercase font-bold tracking-wide ${isRunning ? "text-green-400" : "text-muted-foreground"}`}>
                    {bot.status}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Control buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isRunning ? (
              <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs px-3"
                onClick={() => doAction("start")} disabled={actionPending !== null}>
                {actionPending === "start" ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span className="ml-1">START</span>
              </Button>
            ) : (
              <>
                <Button size="sm" variant="outline" className="border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 font-bold text-xs px-3"
                  onClick={() => doAction("restart")} disabled={actionPending !== null}>
                  {actionPending === "restart" ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span className="ml-1">RESTART</span>
                </Button>
                <Button size="sm" variant="destructive" className="font-bold text-xs px-3"
                  onClick={() => doAction("stop")} disabled={actionPending !== null}>
                  {actionPending === "stop" ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5 fill-current" />}
                  <span className="ml-1">STOP</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Resource gauges */}
        {isRunning && stats && (
          <div className="bg-[#0d0d0d] border-b border-border px-4 py-2 shrink-0 space-y-2">
            <div className="grid grid-cols-3 gap-3">
              <ResourceBar value={stats.cpu} max={CPU_LIMIT} label="CPU" unit="%" icon={Cpu} warn={70} danger={90} />
              <ResourceBar value={stats.ram} max={RAM_LIMIT} label="RAM" unit="MB" icon={MemoryStick} warn={400} danger={470} />
              <ResourceBar value={Math.round(stats.storage / 1024 * 10) / 10} max={20} label="Disk" unit="GB" icon={HardDrive} warn={15} danger={19} />
            </div>
            {stats.warnCount >= 1 && (
              <div className="flex items-center gap-1.5 text-xs text-yellow-400">
                <AlertTriangle className="w-3 h-3" />
                <span>{stats.warnCount === 1 ? "Warning #1 — 2nd warning will stop the server." : "Warning #2 — stopped due to resource limit."}</span>
              </div>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-border bg-[#0d0d0d] shrink-0">
          {(["files", "console"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-5 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 -mb-px flex items-center gap-1.5 transition-colors
                ${activeTab === tab ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {tab === "console" && <TerminalSquare className="w-3.5 h-3.5" />}
              {tab === "files" && <FolderOpen className="w-3.5 h-3.5" />}
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
              {tab === "console" && isRunning && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
            </button>
          ))}
        </div>

        {/* FILES TAB */}
        {activeTab === "files" && (
          <div className="flex-1 flex overflow-hidden">
            {/* File sidebar */}
            <div className="w-52 bg-[#0d0d0d] border-r border-border flex flex-col shrink-0">
              <div className="p-2 border-b border-border flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">Files</span>
                <div className="flex items-center gap-0.5">
                  <input ref={fileInputRef} type="file" accept=".js,.ts,.py,.json,.txt,.md,.env,.mjs,.cjs" className="hidden" onChange={handlePhoneUpload} />
                  <Button variant="ghost" size="icon" className="h-6 w-6" title="Upload file from device" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-6 w-6" title="New file" onClick={() => setNewFileOpen(true)}>
                    <Plus className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto py-1">
                {files?.length === 0 && (
                  <div className="p-4 text-center">
                    <FileIcon className="w-6 h-6 mx-auto mb-2 text-muted-foreground/40" />
                    <p className="text-xs text-muted-foreground">No files</p>
                    <p className="text-[10px] text-muted-foreground/60 mt-1">
                      {bot.type === "nodejs" ? "Need index.js to start" : "Need main.py to start"}
                    </p>
                  </div>
                )}
                {files?.map(f => (
                  <div key={f.id}
                    className={`group flex items-center justify-between px-2 py-1.5 cursor-pointer text-xs font-mono mx-1 rounded transition-colors
                      ${activeFileId === f.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}
                    onClick={() => setActiveFileId(f.id)}>
                    <div className="flex items-center gap-1.5 overflow-hidden min-w-0">
                      {getFileIcon(f.name)}
                      <span className="truncate">{f.name}</span>
                    </div>
                    <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                      <button onClick={e => { e.stopPropagation(); openRename(f.id, f.name); }} className="p-1 hover:text-foreground">
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button onClick={e => { e.stopPropagation(); handleDeleteFile(f.id, f.name); }} className="p-1 hover:text-destructive">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Editor */}
            <div className="flex-1 flex flex-col bg-[#080808] overflow-hidden">
              {activeFile ? (
                <>
                  <div className="h-9 border-b border-border/40 flex items-center justify-between px-3 bg-[#0f0f0f] shrink-0">
                    <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                      {getFileIcon(activeFile.name)}
                      <span>{activeFile.name}</span>
                      {isUnsaved && <span className="w-1.5 h-1.5 bg-yellow-400 rounded-full" title="Unsaved" />}
                    </div>
                    <Button size="sm" variant="ghost" className="h-7 text-xs font-bold text-green-400 hover:bg-green-500/10 px-3"
                      onClick={handleSaveFile} disabled={updateFile.isPending || !isUnsaved}>
                      <Save className="w-3.5 h-3.5 mr-1.5" /> Save
                    </Button>
                  </div>
                  <textarea
                    value={fileContent}
                    onChange={e => setFileContent(e.target.value)}
                    className="flex-1 bg-transparent text-foreground font-mono text-[13px] leading-relaxed p-4 resize-none focus:outline-none selection:bg-primary/30 overflow-auto"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    autoComplete="off"
                    placeholder={bot.type === "nodejs" ? "// Write your Node.js bot code here...\n// Entry file: index.js" : "# Write your Python bot code here\n# Entry file: main.py"}
                  />
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <TerminalSquare className="w-12 h-12 opacity-15" />
                  <div className="text-center">
                    <p className="text-sm font-medium">Select a file to edit</p>
                    <p className="text-xs opacity-60 mt-1">
                      {bot.type === "nodejs"
                        ? "Create index.js as your entry file"
                        : "Create main.py as your entry file"}
                    </p>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <Button size="sm" variant="outline" className="text-xs" onClick={() => fileInputRef.current?.click()}>
                      <Upload className="w-3.5 h-3.5 mr-1.5" /> Upload from Phone
                    </Button>
                    <Button size="sm" className="text-xs" onClick={() => {
                      setNewFileName(bot.type === "nodejs" ? "index.js" : "main.py");
                      setNewFileOpen(true);
                    }}>
                      <Plus className="w-3.5 h-3.5 mr-1.5" /> New File
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* CONSOLE TAB */}
        {activeTab === "console" && (
          <div className="flex-1 bg-[#050505] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border/30 shrink-0">
              <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                <TerminalSquare className="w-3.5 h-3.5 text-green-500" />
                <span>{bot.name}</span>
                <span className={isRunning ? "text-green-400 font-bold" : "text-gray-500"}>
                  {isRunning ? "● LIVE" : "○ offline"}
                </span>
              </div>
              {consoleLogs.length > 0 && (
                <button onClick={() => setConsoleLogs([])} className="text-muted-foreground hover:text-foreground text-xs">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div ref={consoleRef} className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-0.5 leading-5">
              {consoleLogs.length === 0 ? (
                <div className="text-muted-foreground/50 italic">
                  {isRunning ? "Waiting for output..." : `Start the server to see console output.\n\nEntry file needed: ${bot.type === "nodejs" ? "index.js" : "main.py"}`}
                </div>
              ) : (
                consoleLogs.map((line, i) => (
                  <div key={i} className={logColor(line)}>{line}</div>
                ))
              )}
              {isRunning && <div className="text-green-500/50 animate-pulse mt-1">▊</div>}
            </div>
          </div>
        )}
      </div>

      {/* New file dialog */}
      <Dialog open={newFileOpen} onOpenChange={setNewFileOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader><DialogTitle>Create New File</DialogTitle></DialogHeader>
          <form onSubmit={handleCreateFile} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Filename</Label>
              <Input value={newFileName} onChange={e => setNewFileName(e.target.value)}
                placeholder={bot.type === "nodejs" ? "index.js" : "main.py"}
                className="font-mono" required autoFocus />
            </div>
            <div className="space-y-2">
              <Label>Content <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Textarea value={newFileContent} onChange={e => setNewFileContent(e.target.value)}
                className="font-mono text-xs min-h-[180px] resize-y"
                placeholder={bot.type === "nodejs"
                  ? "const { Telegraf } = require('telegraf');\n\nconst bot = new Telegraf(process.env.BOT_TOKEN);\n\nbot.start(ctx => ctx.reply('Hello!'));\n\nbot.launch();"
                  : "import telebot\n\nbot = telebot.TeleBot('YOUR_TOKEN')\n\n@bot.message_handler(commands=['start'])\ndef start(msg):\n    bot.reply_to(msg, 'Hello!')\n\nbot.polling()"}
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setNewFileOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1" disabled={uploadFile.isPending}>
                {uploadFile.isPending ? "Creating..." : "Create File"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename dialog */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-[360px]">
          <DialogHeader><DialogTitle>Rename File</DialogTitle></DialogHeader>
          <form onSubmit={handleRename} className="space-y-4 pt-2">
            <Input value={renameName} onChange={e => setRenameName(e.target.value)} className="font-mono" required autoFocus />
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setRenameOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1">Rename</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
