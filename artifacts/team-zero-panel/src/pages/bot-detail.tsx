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
  Cpu, MemoryStick, HardDrive, AlertTriangle, Upload, FolderOpen, ChevronLeft, X
} from "lucide-react";

interface BotStats { cpu: number; ram: number; storage: number; status: string; warnCount: number; }
const RAM_LIMIT = 512;
const CPU_LIMIT = 100;

function ResourceBar({ value, max, label, unit, icon: Icon, warn = 80, danger = 92 }: {
  value: number; max: number; label: string; unit: string; icon: React.ElementType; warn?: number; danger?: number;
}) {
  const pct = Math.min(100, (value / max) * 100);
  const color = pct >= danger ? "bg-red-500" : pct >= warn ? "bg-yellow-500" : "bg-green-500";
  const textColor = pct >= danger ? "text-red-400" : pct >= warn ? "text-yellow-400" : "text-green-400";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1 text-muted-foreground"><Icon className="w-3 h-3" /><span>{label}</span></div>
        <span className={`font-mono font-bold text-[11px] ${textColor}`}>{value.toFixed(1)}{unit}</span>
      </div>
      <div className="h-1.5 bg-muted/60 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function getFileIcon(name: string) {
  if (name.endsWith('.js') || name.endsWith('.mjs') || name.endsWith('.cjs') || name.endsWith('.ts')) return <FileCode2 className="w-4 h-4 text-yellow-400 shrink-0" />;
  if (name.endsWith('.py')) return <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />;
  if (name.endsWith('.json')) return <FileJson className="w-4 h-4 text-orange-400 shrink-0" />;
  if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.env') || name.endsWith('.env.example')) return <FileText className="w-4 h-4 text-gray-400 shrink-0" />;
  return <FileIcon className="w-4 h-4 text-gray-500 shrink-0" />;
}

function logColor(line: string) {
  if (line.includes("[SYSTEM]")) return "text-cyan-400";
  if (line.includes("[ERR]") || /\b(Error|TypeError|SyntaxError|ReferenceError|ModuleNotFoundError|ImportError)\b/.test(line)) return "text-red-400";
  if (line.includes("[WARN]") || line.includes("warn") || line.includes("WARN")) return "text-yellow-300";
  if (/\b(online|ready|started|connected|listening|Running|success|✅)\b/i.test(line)) return "text-green-400";
  if (/\b(stopped|exit|killed|crash)\b/i.test(line)) return "text-orange-400";
  return "text-gray-300";
}

export default function BotDetail() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const botId = parseInt(params.botId || "0", 10);
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: user, error: authError } = useGetMe();
  const { data: bot } = useGetBot(botId, { query: { enabled: !!user && !!botId, refetchInterval: 2000 } as any });
  const { data: files, refetch: refetchFiles } = useListFiles(botId, { query: { enabled: !!bot } as any });

  const uploadFile = useUploadFile();
  const updateFile = useUpdateFile();
  const deleteFile = useDeleteFile();

  // Tab: "files" | "console"
  const [activeTab, setActiveTab] = useState<"files" | "console">("files");
  // Mobile: when editing a file, show editor full-screen
  const [editingFile, setEditingFile] = useState<number | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [savedContent, setSavedContent] = useState("");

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

  const activeFile = files?.find(f => f.id === editingFile);

  useEffect(() => {
    if (activeFile) {
      setFileContent(activeFile.content);
      setSavedContent(activeFile.content);
    }
  }, [editingFile, activeFile?.id]);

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

  if (!user || !bot) return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-t-green-500 border-transparent animate-spin" />
    </div>
  );

  const isRunning = bot.status === "running";
  const isUnsaved = activeFile && fileContent !== savedContent;

  async function doAction(action: "start" | "stop" | "restart") {
    setActionPending(action);
    if (action !== "stop") setActiveTab("console");
    try {
      const res = await fetch(`/api/bots/${botId}/${action}`, { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || `Failed to ${action}`, variant: "destructive" });
      } else {
        qc.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
        if (action === "stop") setConsoleLogs([]);
        toast({ title: action === "start" ? "⏳ Server starting..." : action === "stop" ? "⏹ Server stopped" : "🔄 Restarting..." });
      }
    } catch {
      toast({ title: `Failed to ${action}`, variant: "destructive" });
    } finally {
      setActionPending(null);
      setTimeout(() => qc.invalidateQueries({ queryKey: getGetBotQueryKey(botId) }), 2000);
    }
  }

  async function handleChangeLanguage() {
    if (!bot) return;
    if (isRunning) { toast({ title: "Stop the server before changing language", variant: "destructive" }); return; }
    const newType = bot.type === "nodejs" ? "python" : "nodejs";
    if (!confirm(`Switch to ${newType === "nodejs" ? "Node.js" : "Python"}? Files are kept.`)) return;
    const res = await fetch(`/api/bots/${botId}/type`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      credentials: "include", body: JSON.stringify({ type: newType }),
    });
    if (res.ok) {
      qc.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
      toast({ title: `Language changed to ${newType === "nodejs" ? "Node.js" : "Python"}` });
    } else {
      const d = await res.json();
      toast({ title: d.error || "Failed", variant: "destructive" });
    }
  }

  function openFile(fileId: number) {
    setEditingFile(fileId);
  }

  function closeEditor() {
    if (isUnsaved && !confirm("Discard unsaved changes?")) return;
    setEditingFile(null);
    setFileContent("");
    setSavedContent("");
  }

  function handleSaveFile() {
    if (!editingFile) return;
    updateFile.mutate({ botId, fileId: editingFile, data: { content: fileContent } }, {
      onSuccess: () => {
        setSavedContent(fileContent);
        qc.invalidateQueries({ queryKey: getListFilesQueryKey(botId) });
        toast({ title: "✅ File saved" });
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" })
    });
  }

  function handleCreateFile(e: React.FormEvent) {
    e.preventDefault();
    if (!newFileName.trim()) return;
    uploadFile.mutate({ botId, data: { name: newFileName.trim(), content: newFileContent } }, {
      onSuccess: (f) => {
        refetchFiles();
        setNewFileOpen(false); setNewFileName(""); setNewFileContent("");
        setEditingFile(f.id);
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
      const content = (ev.target?.result as string) ?? "";
      uploadFile.mutate({ botId, data: { name: file.name, content } }, {
        onSuccess: (f) => {
          refetchFiles();
          setEditingFile(f.id);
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
        if (editingFile === fileId) { setEditingFile(null); setFileContent(""); setSavedContent(""); }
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
      onSuccess: () => { refetchFiles(); setRenameOpen(false); toast({ title: "File renamed" }); }
    });
  }

  // If editing a file → show full-screen editor (mobile-first)
  if (editingFile && activeFile) {
    return (
      <div className="min-h-[100dvh] flex flex-col bg-[#080808] dark text-foreground">
        {/* Editor top bar */}
        <div className="bg-[#111] border-b border-border px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={closeEditor} className="p-1.5 text-muted-foreground hover:text-foreground">
              <ChevronLeft className="w-5 h-5" />
            </button>
            {getFileIcon(activeFile.name)}
            <span className="font-mono text-sm font-bold truncate">{activeFile.name}</span>
            {isUnsaved && <span className="w-2 h-2 bg-yellow-400 rounded-full shrink-0" title="Unsaved" />}
          </div>
          <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs px-4 shrink-0"
            onClick={handleSaveFile} disabled={updateFile.isPending || !isUnsaved}>
            <Save className="w-3.5 h-3.5 mr-1.5" /> Save
          </Button>
        </div>

        {/* Full-screen textarea */}
        <textarea
          value={fileContent}
          onChange={e => setFileContent(e.target.value)}
          className="flex-1 w-full bg-transparent text-green-300 font-mono text-[13px] leading-relaxed p-4 resize-none focus:outline-none selection:bg-green-500/30"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          autoComplete="off"
          style={{ minHeight: "calc(100dvh - 57px)" }}
        />
      </div>
    );
  }

  return (
    <Layout>
      <div className="flex flex-col" style={{ height: "calc(100dvh - 57px - 57px)" }}>

        {/* Header */}
        <div className="bg-[#111] border-b border-border px-3 py-2 flex items-center gap-2 shrink-0">
          <Button variant="ghost" size="icon" asChild className="h-8 w-8 shrink-0">
            <Link href="/dashboard"><ArrowLeft className="w-4 h-4" /></Link>
          </Button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm truncate max-w-[120px]">{bot.name}</span>
              <button
                onClick={handleChangeLanguage}
                disabled={isRunning}
                className={`text-[10px] font-mono px-2 py-0.5 rounded border font-bold shrink-0
                  ${bot.type === "nodejs" ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" : "bg-blue-500/10 text-blue-400 border-blue-500/20"}
                  ${isRunning ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
              >
                {bot.type === "nodejs" ? "Node.js" : "Python"}{!isRunning && " ⇄"}
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? "bg-green-500 shadow-[0_0_8px_rgba(0,255,0,0.5)] animate-pulse" : "bg-gray-500"}`} />
                <span className={`text-xs font-bold uppercase tracking-wide ${isRunning ? "text-green-400" : "text-muted-foreground"}`}>{bot.status}</span>
              </div>
            </div>
          </div>

          {/* Control buttons */}
          <div className="flex items-center gap-1 shrink-0">
            {!isRunning ? (
              <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs px-3 h-8"
                onClick={() => doAction("start")} disabled={actionPending !== null}>
                {actionPending === "start" ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span className="ml-1">START</span>
              </Button>
            ) : (
              <>
                <Button size="sm" variant="outline" className="border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 font-bold text-xs px-2 h-8"
                  onClick={() => doAction("restart")} disabled={actionPending !== null}>
                  <RefreshCw className={`w-3.5 h-3.5 ${actionPending === "restart" ? "animate-spin" : ""}`} />
                  <span className="ml-1 hidden sm:inline">RESTART</span>
                </Button>
                <Button size="sm" variant="destructive" className="font-bold text-xs px-2 h-8"
                  onClick={() => doAction("stop")} disabled={actionPending !== null}>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="ml-1 hidden sm:inline">STOP</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Resource gauges */}
        {isRunning && stats && (
          <div className="bg-[#0d0d0d] border-b border-border px-4 py-2 shrink-0">
            <div className="grid grid-cols-3 gap-3">
              <ResourceBar value={stats.cpu} max={CPU_LIMIT} label="CPU" unit="%" icon={Cpu} warn={70} danger={90} />
              <ResourceBar value={stats.ram} max={RAM_LIMIT} label="RAM" unit="MB" icon={MemoryStick} warn={400} danger={470} />
              <ResourceBar value={Math.round(stats.storage / 1024 * 10) / 10} max={20} label="Disk" unit="GB" icon={HardDrive} warn={15} danger={19} />
            </div>
            {stats.warnCount >= 1 && (
              <div className="flex items-center gap-1.5 text-xs text-yellow-400 mt-1.5">
                <AlertTriangle className="w-3 h-3 shrink-0" />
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
                ${activeTab === tab ? "border-green-500 text-green-400" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {tab === "console" && <TerminalSquare className="w-3.5 h-3.5" />}
              {tab === "files" && <FolderOpen className="w-3.5 h-3.5" />}
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
              {tab === "console" && isRunning && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
            </button>
          ))}
        </div>

        {/* FILES TAB — mobile: full list, click opens full-screen editor */}
        {activeTab === "files" && (
          <div className="flex-1 overflow-y-auto bg-[#0a0a0a]">
            {/* Toolbar */}
            <div className="sticky top-0 bg-[#0d0d0d] border-b border-border px-3 py-2 flex items-center justify-between z-10">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {files?.length ?? 0} file{(files?.length ?? 0) !== 1 ? "s" : ""}
              </span>
              <div className="flex items-center gap-1">
                <input ref={fileInputRef} type="file" accept=".js,.ts,.py,.json,.txt,.md,.env,.mjs,.cjs,.toml,.yaml,.yml" className="hidden" onChange={handlePhoneUpload} />
                <button onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 text-xs text-green-400 border border-green-500/30 bg-green-500/10 hover:bg-green-500/20 px-3 py-1.5 rounded font-bold transition-colors">
                  <Upload className="w-3.5 h-3.5" /> Upload
                </button>
                <button onClick={() => { setNewFileName(bot.type === "nodejs" ? "index.js" : "main.py"); setNewFileOpen(true); }}
                  className="flex items-center gap-1.5 text-xs text-primary border border-primary/30 bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded font-bold transition-colors ml-1">
                  <Plus className="w-3.5 h-3.5" /> New
                </button>
              </div>
            </div>

            {/* File list */}
            {files?.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <FileIcon className="w-12 h-12 text-muted-foreground/20 mb-4" />
                <p className="text-sm font-medium text-muted-foreground">No files yet</p>
                <p className="text-xs text-muted-foreground/60 mt-1 mb-6">
                  {bot.type === "nodejs" ? "Create index.js to start your bot" : "Create main.py to start your bot"}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="w-3.5 h-3.5 mr-1.5" /> Upload File
                  </Button>
                  <Button size="sm" onClick={() => { setNewFileName(bot.type === "nodejs" ? "index.js" : "main.py"); setNewFileOpen(true); }}>
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> New File
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-border/40">
                {files?.map(f => (
                  <div key={f.id} className="flex items-center justify-between px-4 py-3 hover:bg-white/5 active:bg-white/10 transition-colors cursor-pointer"
                    onClick={() => openFile(f.id)}>
                    <div className="flex items-center gap-3 min-w-0">
                      {getFileIcon(f.name)}
                      <div className="min-w-0">
                        <p className="text-sm font-mono font-medium truncate">{f.name}</p>
                        <p className="text-[11px] text-muted-foreground/60">
                          {f.content.split("\n").length} lines · {Math.round(f.content.length / 1024 * 10) / 10 || "<1"} KB
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 ml-2" onClick={e => e.stopPropagation()}>
                      <button onClick={() => openRename(f.id, f.name)} className="p-2 text-muted-foreground hover:text-foreground rounded">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDeleteFile(f.id, f.name)} className="p-2 text-muted-foreground hover:text-red-400 rounded">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Entry file hint */}
            {files && files.length > 0 && (
              <div className="px-4 py-3 border-t border-border/30">
                <p className="text-[11px] text-muted-foreground/50 font-mono">
                  Entry: <span className="text-primary/60">{bot.type === "nodejs" ? "index.js" : "main.py"}</span>
                  {files.some(f => f.name === (bot.type === "nodejs" ? "index.js" : "main.py"))
                    ? " ✓" : " ⚠️ not found"}
                </p>
              </div>
            )}
          </div>
        )}

        {/* CONSOLE TAB */}
        {activeTab === "console" && (
          <div className="flex-1 bg-[#050505] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border/30 shrink-0">
              <div className="flex items-center gap-2 text-xs font-mono">
                <TerminalSquare className="w-3.5 h-3.5 text-green-500" />
                <span className="text-muted-foreground">{bot.name}</span>
                <span className={isRunning ? "text-green-400 font-bold" : "text-gray-500"}>
                  {isRunning ? "● LIVE" : "○ offline"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {consoleLogs.length > 0 && (
                  <button onClick={() => setConsoleLogs([])} className="text-muted-foreground hover:text-foreground p-1">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {!isRunning && (
                  <Button size="sm" className="h-7 text-xs bg-green-600 hover:bg-green-700 text-white font-bold px-3"
                    onClick={() => doAction("start")} disabled={actionPending !== null}>
                    <Play className="w-3 h-3 mr-1 fill-current" /> START
                  </Button>
                )}
              </div>
            </div>
            <div ref={consoleRef} className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-0.5 leading-5">
              {consoleLogs.length === 0 ? (
                <div className="text-muted-foreground/40 italic space-y-1">
                  <p>{isRunning ? "Waiting for output..." : "Server offline — press START to run your bot."}</p>
                  {!isRunning && (
                    <p className="text-[11px]">
                      {`Need entry file: ${bot.type === "nodejs" ? "index.js" : "main.py"}`}
                      {files?.some(f => f.name === (bot.type === "nodejs" ? "index.js" : "main.py"))
                        ? " ✓ (found)" : " ⚠️ (not found — create it first)"}
                    </p>
                  )}
                </div>
              ) : (
                consoleLogs.map((line, i) => <div key={i} className={logColor(line)}>{line}</div>)
              )}
              {isRunning && <div className="text-green-500/50 animate-pulse mt-1">▊</div>}
            </div>
          </div>
        )}
      </div>

      {/* New file dialog */}
      <Dialog open={newFileOpen} onOpenChange={setNewFileOpen}>
        <DialogContent className="sm:max-w-[540px] max-w-[95vw]">
          <DialogHeader><DialogTitle>Create New File</DialogTitle></DialogHeader>
          <form onSubmit={handleCreateFile} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Filename</Label>
              <Input value={newFileName} onChange={e => setNewFileName(e.target.value)}
                placeholder={bot.type === "nodejs" ? "index.js" : "main.py"}
                className="font-mono" required autoFocus />
            </div>
            <div className="space-y-2">
              <Label>Content <span className="text-muted-foreground text-xs">(optional — edit after creating)</span></Label>
              <Textarea value={newFileContent} onChange={e => setNewFileContent(e.target.value)}
                className="font-mono text-xs min-h-[140px] resize-y"
                placeholder={bot.type === "nodejs"
                  ? `const { Telegraf } = require('telegraf');\nconst bot = new Telegraf(process.env.BOT_TOKEN);\nbot.start(ctx => ctx.reply('Hello from Team Zero!'));\nbot.launch();\nconsole.log('Bot started!');`
                  : `import telebot\nbot = telebot.TeleBot('YOUR_TOKEN')\n@bot.message_handler(commands=['start'])\ndef start(msg):\n    bot.reply_to(msg, 'Hello from Team Zero!')\nprint('Bot started!')\nbot.polling()`}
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
        <DialogContent className="sm:max-w-[360px] max-w-[95vw]">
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
