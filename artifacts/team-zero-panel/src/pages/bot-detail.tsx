import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useParams } from "wouter";
import {
  useGetMe, useGetBot, useStartBot, useStopBot, useListFiles,
  useUploadFile, useUpdateFile, useDeleteFile,
  getGetBotQueryKey, getListFilesQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { FullPageLoader } from "@/components/full-page-loader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Play, Square, FileCode2, FileJson, FileText,
  File as FileIcon, Plus, Save, Trash2, Edit2, TerminalSquare,
  RefreshCw, Cpu, MemoryStick, HardDrive, AlertTriangle
} from "lucide-react";

interface BotStats { cpu: number; ram: number; storage: number; status: string; warnCount: number; }

const RAM_LIMIT = 512;
const CPU_LIMIT = 100;
const STORAGE_LIMIT = 20480;

function ResourceBar({ value, max, label, unit, icon: Icon, warn = 80, danger = 92 }: {
  value: number; max: number; label: string; unit: string;
  icon: React.ElementType; warn?: number; danger?: number;
}) {
  const pct = Math.min(100, (value / max) * 100);
  const color = pct >= danger ? "bg-destructive" : pct >= warn ? "bg-yellow-500" : "bg-primary";
  const textColor = pct >= danger ? "text-destructive" : pct >= warn ? "text-yellow-400" : "text-primary";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Icon className="w-3.5 h-3.5" />
          <span>{label}</span>
        </div>
        <span className={`font-mono font-bold ${textColor}`}>
          {value.toFixed(1)}{unit} / {max}{unit}
        </span>
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function getFileIcon(name: string) {
  if (name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.py')) return <FileCode2 className="w-4 h-4 text-primary" />;
  if (name.endsWith('.json')) return <FileJson className="w-4 h-4 text-yellow-400" />;
  if (name.endsWith('.txt') || name.endsWith('.md')) return <FileText className="w-4 h-4 text-muted-foreground" />;
  return <FileIcon className="w-4 h-4 text-muted-foreground" />;
}

export default function BotDetail() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const botId = parseInt(params.botId || "0", 10);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: user, isLoading: isAuthLoading, error: authError } = useGetMe();
  const { data: bot, isLoading: isBotLoading } = useGetBot(botId, { query: { enabled: !!user && !!botId, refetchInterval: 4000 } as any });
  const { data: files } = useListFiles(botId, { query: { enabled: !!bot } as any });

  const startBot = useStartBot();
  const stopBot = useStopBot();
  const uploadFile = useUploadFile();
  const updateFile = useUpdateFile();
  const deleteFile = useDeleteFile();

  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [newFileContent, setNewFileContent] = useState("");
  const [isChangingLang, setIsChangingLang] = useState(false);
  const [activeTab, setActiveTab] = useState<"editor" | "console">("editor");
  const [stats, setStats] = useState<BotStats | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);
  const consoleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (authError) setLocation("/login");
  }, [authError, setLocation]);

  const activeFile = files?.find(f => f.id === activeFileId);

  useEffect(() => {
    if (activeFile) setFileContent(activeFile.content);
    else setFileContent("");
  }, [activeFileId, activeFile]);

  // Poll stats and console when running
  useEffect(() => {
    if (!user || !botId) return;
    const poll = async () => {
      try {
        const [statsRes, consoleRes] = await Promise.all([
          fetch(`/api/bots/${botId}/stats`, { credentials: "include" }),
          fetch(`/api/bots/${botId}/console`, { credentials: "include" }),
        ]);
        if (statsRes.ok) setStats(await statsRes.json());
        if (consoleRes.ok) {
          const data = await consoleRes.json();
          setConsoleLogs(data.logs || []);
        }
      } catch {}
    };
    poll();
    const interval = setInterval(poll, 3000);
    return () => clearInterval(interval);
  }, [user, botId]);

  // Auto-scroll console
  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [consoleLogs]);

  if (isAuthLoading) return <FullPageLoader text="Loading..." />;
  if (!user || isBotLoading) return <FullPageLoader text="Loading server..." />;
  if (!bot) return <Layout><div className="p-8 text-muted-foreground">Server not found.</div></Layout>;

  const isRunning = bot.status === "running";

  const handleStart = () => {
    startBot.mutate({ botId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
        toast({ title: "Server starting..." });
      }
    });
  };

  const handleStop = () => {
    stopBot.mutate({ botId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
        setStats(null);
        setConsoleLogs([]);
        toast({ title: "Server stopped" });
      }
    });
  };

  const handleChangeLanguage = async () => {
    if (!bot) return;
    if (bot.status === "running") {
      toast({ title: "Stop the server before changing language", variant: "destructive" });
      return;
    }
    const newType = bot.type === "nodejs" ? "python" : "nodejs";
    const label = newType === "nodejs" ? "Node.js" : "Python";
    if (!confirm(`Switch to ${label}? Files will be kept.`)) return;
    setIsChangingLang(true);
    try {
      const res = await fetch(`/api/bots/${botId}/type`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        credentials: "include", body: JSON.stringify({ type: newType }),
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || "Failed"); }
      queryClient.invalidateQueries({ queryKey: getGetBotQueryKey(botId) });
      toast({ title: `Language changed to ${label}` });
    } catch (e: any) {
      toast({ title: e.message || "Failed to change language", variant: "destructive" });
    } finally {
      setIsChangingLang(false);
    }
  };

  const handleSaveFile = () => {
    if (!activeFileId) return;
    updateFile.mutate({ botId, fileId: activeFileId, data: { content: fileContent } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey(botId) });
        toast({ title: "File saved" });
      }
    });
  };

  const handleRenameFile = (fileId: number, currentName: string) => {
    const newName = prompt("Enter new filename:", currentName);
    if (!newName || newName === currentName) return;
    updateFile.mutate({ botId, fileId, data: { name: newName } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListFilesQueryKey(botId) })
    });
  };

  const handleDeleteFile = (fileId: number) => {
    if (!confirm("Delete this file permanently?")) return;
    deleteFile.mutate({ botId, fileId }, {
      onSuccess: () => {
        if (activeFileId === fileId) setActiveFileId(null);
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey(botId) });
        toast({ title: "File deleted" });
      }
    });
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    uploadFile.mutate({ botId, data: { name: newFileName, content: newFileContent } }, {
      onSuccess: (newFile) => {
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey(botId) });
        setIsUploadOpen(false); setNewFileName(""); setNewFileContent("");
        setActiveFileId(newFile.id);
        toast({ title: "File created" });
      }
    });
  };

  const logLineColor = (line: string) => {
    if (line.includes("[SYSTEM]")) return "text-yellow-400";
    if (line.includes("[WARN]")) return "text-yellow-300";
    if (line.includes("[ERROR]")) return "text-red-400";
    if (line.includes("stopped") || line.includes("Restart")) return "text-orange-400";
    if (line.includes("online") || line.includes("starting") || line.includes("success")) return "text-primary";
    return "text-foreground/80";
  };

  return (
    <Layout>
      <div className="flex-1 flex flex-col" style={{ maxHeight: "calc(100vh - 57px)" }}>
        {/* Header */}
        <div className="bg-card border-b border-border px-4 py-3 flex items-center justify-between shrink-0 flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" asChild className="h-8 w-8 text-muted-foreground">
              <Link href="/dashboard"><ArrowLeft className="w-4 h-4" /></Link>
            </Button>
            <div>
              <h1 className="text-base font-bold tracking-tight">{bot.name}</h1>
              <div className="flex items-center gap-2 mt-0.5">
                <button
                  onClick={handleChangeLanguage}
                  disabled={isChangingLang || isRunning}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border font-bold transition-colors cursor-pointer select-none
                    ${bot.type === 'nodejs' ? 'bg-green-500/10 text-green-400 border-green-500/20 hover:bg-green-500/20' : 'bg-blue-500/10 text-blue-400 border-blue-500/20 hover:bg-blue-500/20'}
                    ${(isChangingLang || isRunning) ? 'opacity-50 cursor-not-allowed' : ''}`}
                  title={isRunning ? "Stop server to change language" : `Switch to ${bot.type === 'nodejs' ? 'Python' : 'Node.js'}`}
                >
                  {isChangingLang ? <RefreshCw className="w-3 h-3 animate-spin inline mr-1" /> : null}
                  {bot.type === 'nodejs' ? 'Node.js' : 'Python'}
                  {!isRunning && <span className="ml-1 opacity-60">⇄</span>}
                </button>
                <span className={`text-xs uppercase tracking-wider flex items-center gap-1.5 ${isRunning ? 'text-primary' : 'text-muted-foreground'}`}>
                  <div className={`w-2 h-2 rounded-full ${isRunning ? 'bg-primary shadow-[0_0_8px_rgba(0,255,0,0.5)] animate-pulse' : 'bg-muted-foreground'}`} />
                  {bot.status}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isRunning ? (
              <Button variant="destructive" onClick={handleStop} disabled={stopBot.isPending} size="sm" className="font-bold font-mono">
                <Square className="w-3.5 h-3.5 mr-1.5 fill-current" /> STOP
              </Button>
            ) : (
              <Button onClick={handleStart} disabled={startBot.isPending} size="sm" className="font-bold font-mono shadow-[0_0_15px_rgba(0,255,0,0.2)]">
                <Play className="w-3.5 h-3.5 mr-1.5 fill-current" /> START
              </Button>
            )}
          </div>
        </div>

        {/* Resource Bars (only when running) */}
        {isRunning && stats && (
          <div className="bg-card/50 border-b border-border px-4 py-3 shrink-0">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <ResourceBar value={stats.cpu} max={CPU_LIMIT} label="CPU" unit="%" icon={Cpu} warn={70} danger={90} />
              <ResourceBar value={stats.ram} max={RAM_LIMIT} label="RAM" unit="MB" icon={MemoryStick} warn={400} danger={470} />
              <ResourceBar value={stats.storage / 1024} max={STORAGE_LIMIT / 1024} label="Storage" unit="GB" icon={HardDrive} warn={15} danger={19} />
            </div>
            {stats.warnCount >= 1 && (
              <div className="mt-2 flex items-center gap-2 text-xs text-yellow-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                {stats.warnCount === 1 ? "Resource warning #1 — 2nd warning will stop the server permanently." : "Resource warning #2 — Server was stopped due to resource limit."}
              </div>
            )}
          </div>
        )}

        {/* Tabs: Editor / Console */}
        <div className="flex border-b border-border bg-card/30 shrink-0">
          <button
            onClick={() => setActiveTab("editor")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors -mb-px ${activeTab === "editor" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            Editor
          </button>
          <button
            onClick={() => setActiveTab("console")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors -mb-px flex items-center gap-1.5 ${activeTab === "console" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            <TerminalSquare className="w-3.5 h-3.5" />
            Console
            {isRunning && <span className="w-2 h-2 rounded-full bg-primary animate-pulse ml-1" />}
          </button>
        </div>

        {/* Editor Tab */}
        {activeTab === "editor" && (
          <div className="flex-1 flex overflow-hidden">
            {/* Sidebar */}
            <div className="w-52 border-r border-border bg-card/30 flex flex-col shrink-0">
              <div className="p-3 border-b border-border flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Files</span>
                <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
                  <DialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-6 w-6"><Plus className="w-4 h-4" /></Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-[500px]">
                    <DialogHeader><DialogTitle>Create New File</DialogTitle></DialogHeader>
                    <form onSubmit={handleUpload} className="space-y-4 pt-4">
                      <div className="space-y-2">
                        <Label>Filename</Label>
                        <Input value={newFileName} onChange={e => setNewFileName(e.target.value)} placeholder={bot.type === 'nodejs' ? 'index.js' : 'main.py'} className="font-mono text-sm" required />
                      </div>
                      <div className="space-y-2">
                        <Label>Content</Label>
                        <Textarea value={newFileContent} onChange={e => setNewFileContent(e.target.value)} className="font-mono text-sm h-40 resize-none" placeholder="// Write your code here..." />
                      </div>
                      <Button type="submit" className="w-full" disabled={uploadFile.isPending}>Create File</Button>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                {files?.map(f => (
                  <div key={f.id}
                    className={`group flex items-center justify-between px-2 py-1.5 rounded cursor-pointer text-sm font-mono transition-colors ${activeFileId === f.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-muted-foreground hover:text-foreground'}`}
                    onClick={() => setActiveFileId(f.id)}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      {getFileIcon(f.name)}
                      <span className="truncate text-xs">{f.name}</span>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button onClick={e => { e.stopPropagation(); handleRenameFile(f.id, f.name); }} className="text-muted-foreground hover:text-foreground p-1"><Edit2 className="w-3 h-3" /></button>
                      <button onClick={e => { e.stopPropagation(); handleDeleteFile(f.id); }} className="text-muted-foreground hover:text-destructive p-1"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  </div>
                ))}
                {files?.length === 0 && <div className="text-center p-4 text-xs text-muted-foreground italic">No files yet</div>}
              </div>
            </div>

            {/* Code Editor */}
            <div className="flex-1 flex flex-col bg-[#080808]">
              {activeFile ? (
                <>
                  <div className="h-10 border-b border-border/50 flex items-center justify-between px-4 bg-card/20 shrink-0">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground font-mono">
                      {getFileIcon(activeFile.name)}
                      {activeFile.name}
                      {fileContent !== activeFile.content && <span className="w-2 h-2 bg-yellow-500 rounded-full ml-2" title="Unsaved changes" />}
                    </div>
                    <Button variant="ghost" size="sm" className="h-7 text-xs font-bold tracking-wider text-primary hover:bg-primary/10"
                      onClick={handleSaveFile} disabled={updateFile.isPending || fileContent === activeFile.content}>
                      <Save className="w-3.5 h-3.5 mr-1.5" /> SAVE
                    </Button>
                  </div>
                  <textarea
                    value={fileContent}
                    onChange={e => setFileContent(e.target.value)}
                    className="flex-1 w-full bg-transparent text-foreground font-mono text-[13px] leading-relaxed p-4 resize-none focus:outline-none focus:ring-0 selection:bg-primary/30"
                    spellCheck="false"
                    placeholder="// Write your code here..."
                  />
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-muted-foreground">
                  <div className="text-center">
                    <TerminalSquare className="w-12 h-12 mx-auto mb-4 opacity-20" />
                    <p className="font-mono text-sm">Select a file to edit</p>
                    <p className="text-xs opacity-50 mt-1">Or create a new file with the + button</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Console Tab */}
        {activeTab === "console" && (
          <div className="flex-1 bg-[#050505] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-border/40 shrink-0">
              <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                <TerminalSquare className="w-3.5 h-3.5 text-primary" />
                {bot.name} — {isRunning ? <span className="text-primary">LIVE</span> : <span>offline</span>}
              </div>
              {!isRunning && (
                <Button onClick={handleStart} size="sm" className="h-6 text-xs font-bold font-mono">
                  <Play className="w-3 h-3 mr-1 fill-current" /> START
                </Button>
              )}
            </div>
            <div ref={consoleRef} className="flex-1 overflow-y-auto p-4 space-y-0.5 font-mono text-xs">
              {consoleLogs.length === 0 && (
                <div className="text-muted-foreground italic">
                  {isRunning ? "Waiting for output..." : "Start the server to see console output."}
                </div>
              )}
              {consoleLogs.map((line, i) => (
                <div key={i} className={`leading-relaxed ${logLineColor(line)}`}>{line}</div>
              ))}
              {isRunning && (
                <div className="flex items-center gap-1.5 text-primary/60 mt-1">
                  <span className="animate-pulse">▊</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
