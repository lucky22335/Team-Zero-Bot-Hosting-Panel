import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  useAdminLogin, useAdminListUsers, useAdminListBots, useAdminStats, useAdminDeleteUser,
  getAdminListUsersQueryKey, getAdminListBotsQueryKey, getAdminStatsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, Server, Activity, PowerOff, ShieldAlert, Trash2, Eye, EyeOff, RefreshCw, FolderOpen, X, FileCode2, FileJson, FileText, File as FileIcon, Clock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";

const MAX_SERVERS = 9;

const EVENT_LABELS: Record<string, { label: string; color: string }> = {
  register: { label: "Register", color: "text-blue-400" },
  login: { label: "Login", color: "text-green-400" },
  login_failed: { label: "Login Failed", color: "text-red-400" },
  server_created: { label: "Server Created", color: "text-primary" },
  server_deleted: { label: "Server Deleted", color: "text-destructive" },
  server_started: { label: "Server Started", color: "text-primary" },
  server_stopped: { label: "Server Stopped", color: "text-yellow-400" },
  language_changed: { label: "Language Changed", color: "text-purple-400" },
};

function getFileIcon(name: string) {
  if (name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.py')) return <FileCode2 className="w-3.5 h-3.5 text-primary flex-shrink-0" />;
  if (name.endsWith('.json')) return <FileJson className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0" />;
  if (name.endsWith('.txt') || name.endsWith('.md')) return <FileText className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />;
  return <FileIcon className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />;
}

export function AdminLogin() {
  const [, setLocation] = useLocation();
  const login = useAdminLogin();
  const { toast } = useToast();
  const [password, setPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login.mutate(
      { data: { password } },
      {
        onSuccess: (data) => {
          localStorage.setItem("adminToken", data.token);
          setLocation("/admin/dashboard");
        },
        onError: () => {
          toast({ title: "Access denied", variant: "destructive" });
        }
      }
    );
  };

  return (
    <Layout hideNav>
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <ShieldAlert className="w-16 h-16 text-destructive mx-auto mb-4" />
          <h1 className="text-2xl font-bold uppercase tracking-widest text-destructive">Admin Override</h1>
          <div className="bg-card border border-destructive/30 p-6 rounded-lg shadow-[0_0_30px_rgba(255,0,0,0.1)]">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2 text-left">
                <Label htmlFor="password">Override Passphrase</Label>
                <Input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} className="font-mono text-center tracking-widest" required />
              </div>
              <Button type="submit" variant="destructive" className="w-full font-bold uppercase tracking-wider" disabled={login.isPending}>
                {login.isPending ? "Verifying..." : "Grant Access"}
              </Button>
            </form>
          </div>
          <Link href="/login" className="text-muted-foreground hover:text-foreground text-sm block mt-8">Return to standard login</Link>
        </div>
      </div>
    </Layout>
  );
}

interface BotFile { id: number; name: string; content: string; createdAt: string; updatedAt?: string; }
interface ActivityEvent { id: number; event: string; userId: number | null; username: string | null; botId: number | null; botName: string | null; detail: string | null; createdAt: string; }

export function AdminDashboard() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showPasswords, setShowPasswords] = useState(false);
  const [filesModal, setFilesModal] = useState<{ botId: number; botName: string } | null>(null);
  const [botFiles, setBotFiles] = useState<BotFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<BotFile | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [activeTab, setActiveTab] = useState<"users" | "servers" | "activity">("users");

  const token = localStorage.getItem("adminToken");

  useEffect(() => {
    if (!token) setLocation("/admin");
  }, [token, setLocation]);

  const fetchOpts = { request: { headers: { "x-admin-token": token || "" } } };

  const { data: stats, refetch: refetchStats } = useAdminStats({ ...fetchOpts, query: { refetchInterval: 5000 } as any });
  const { data: users, refetch: refetchUsers } = useAdminListUsers({ ...fetchOpts, query: { refetchInterval: 5000 } as any });
  const { data: bots, refetch: refetchBots } = useAdminListBots({ ...fetchOpts, query: { refetchInterval: 5000 } as any });
  const deleteUser = useAdminDeleteUser();

  const fetchActivity = async () => {
    try {
      const res = await fetch("/api/admin/activity?limit=50", { headers: { "x-admin-token": token || "" }, credentials: "include" });
      const data = await res.json();
      setActivity(Array.isArray(data) ? data : []);
    } catch {}
  };

  useEffect(() => {
    if (!token) return;
    fetchActivity();
    const interval = setInterval(fetchActivity, 5000);
    return () => clearInterval(interval);
  }, [token]);

  const handleRefresh = () => {
    refetchStats(); refetchUsers(); refetchBots(); fetchActivity();
    toast({ title: "Refreshed" });
  };

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    setLocation("/admin");
  };

  const handleDeleteUser = (id: number, username: string) => {
    if (!confirm(`Delete user "${username}" and all their servers?`)) return;
    deleteUser.mutate({ userId: id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getAdminListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getAdminListBotsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getAdminStatsQueryKey() });
        toast({ title: "User deleted" });
      },
      onError: () => toast({ title: "Failed to delete user", variant: "destructive" })
    });
  };

  const handleDeleteServer = async (botId: number, botName: string) => {
    if (!confirm(`Delete server "${botName}"?`)) return;
    try {
      const res = await fetch(`/api/admin/bots/${botId}`, { method: "DELETE", headers: { "x-admin-token": token || "" }, credentials: "include" });
      if (!res.ok) throw new Error();
      queryClient.invalidateQueries({ queryKey: getAdminListBotsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getAdminStatsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getAdminListUsersQueryKey() });
      toast({ title: "Server deleted" });
    } catch {
      toast({ title: "Failed to delete server", variant: "destructive" });
    }
  };

  const handleViewFiles = async (botId: number, botName: string) => {
    setFilesModal({ botId, botName });
    setSelectedFile(null);
    setFilesLoading(true);
    setBotFiles([]);
    try {
      const res = await fetch(`/api/admin/bots/${botId}/files`, { headers: { "x-admin-token": token || "" }, credentials: "include" });
      const data = await res.json();
      setBotFiles(Array.isArray(data) ? data : []);
    } catch {
      setBotFiles([]);
    } finally {
      setFilesLoading(false);
    }
  };

  if (!token) return null;

  const usedSlots = stats?.totalBots ?? 0;
  const slotsPercent = Math.round((usedSlots / MAX_SERVERS) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col dark">
      {/* Header */}
      <header className="border-b border-destructive/20 bg-destructive/5 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-destructive" />
            <span className="font-bold uppercase tracking-widest text-destructive text-sm">Team Zero — Admin</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="text-muted-foreground h-8 text-xs" onClick={handleRefresh}>
              <RefreshCw className="w-3 h-3 mr-1.5" /> Refresh
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive h-8 text-xs" onClick={handleLogout}>Exit</Button>
          </div>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-6 space-y-6">
        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-card border border-border p-4 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-1 text-xs"><Users className="w-3.5 h-3.5 text-blue-400" /> Total Users</div>
              <div className="text-2xl font-bold font-mono">{stats.totalUsers}</div>
            </div>
            <div className="bg-card border border-border p-4 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-1 text-xs"><Server className="w-3.5 h-3.5 text-purple-400" /> Servers</div>
              <div className="text-2xl font-bold font-mono">{stats.totalBots}<span className="text-sm text-muted-foreground font-normal"> / {MAX_SERVERS}</span></div>
              <div className="mt-2 h-1 bg-muted rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${slotsPercent >= 100 ? 'bg-destructive' : slotsPercent >= 70 ? 'bg-yellow-500' : 'bg-primary'}`} style={{ width: `${Math.min(slotsPercent, 100)}%` }} />
              </div>
            </div>
            <div className="bg-card border border-primary/20 bg-primary/5 p-4 rounded-lg">
              <div className="flex items-center gap-2 text-primary mb-1 text-xs"><Activity className="w-3.5 h-3.5" /> Running</div>
              <div className="text-2xl font-bold font-mono text-primary">{stats.runningBots}</div>
            </div>
            <div className="bg-card border border-border p-4 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-1 text-xs"><PowerOff className="w-3.5 h-3.5" /> Stopped</div>
              <div className="text-2xl font-bold font-mono">{stats.stoppedBots}</div>
            </div>
          </div>
        )}

        {/* Live indicator */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          Live — auto-refreshes every 5 seconds
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border">
          {[
            { key: "users" as const, label: "Users" },
            { key: "servers" as const, label: "Servers" },
            { key: "activity" as const, label: "Activity Log" },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${activeTab === tab.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Users Tab */}
        {activeTab === "users" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">User Registry</h2>
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground gap-1.5" onClick={() => setShowPasswords(!showPasswords)}>
                {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showPasswords ? "Hide" : "Show"} Passwords
              </Button>
            </div>
            <div className="bg-card border border-border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="text-xs w-12">ID</TableHead>
                    <TableHead className="text-xs">Username</TableHead>
                    <TableHead className="text-xs">Email</TableHead>
                    {showPasswords && <TableHead className="text-xs text-yellow-500">Password</TableHead>}
                    <TableHead className="text-xs">Joined</TableHead>
                    <TableHead className="text-xs text-center">Servers</TableHead>
                    <TableHead className="text-xs text-center">Running</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!users?.length && (
                    <TableRow><TableCell colSpan={showPasswords ? 8 : 7} className="text-center text-muted-foreground py-8 text-sm">No users yet</TableCell></TableRow>
                  )}
                  {users?.map(u => (
                    <TableRow key={u.id} className="border-border hover:bg-muted/20">
                      <TableCell className="font-mono text-xs text-muted-foreground">{u.id}</TableCell>
                      <TableCell className="font-bold text-sm">{u.username}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{u.email}</TableCell>
                      {showPasswords && <TableCell className="font-mono text-xs text-yellow-400 bg-yellow-500/5">{(u as any).password || "—"}</TableCell>}
                      <TableCell className="text-xs text-muted-foreground">{format(new Date(u.createdAt), 'MMM d, yy')}</TableCell>
                      <TableCell className="text-center font-mono text-sm">{u.botCount}</TableCell>
                      <TableCell className="text-center">
                        {(u.runningBots ?? 0) > 0 ? <span className="text-xs text-primary font-bold">{u.runningBots}</span> : <span className="text-xs text-muted-foreground">0</span>}
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/20 h-7 w-7" onClick={() => handleDeleteUser(u.id, u.username)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {/* Servers Tab */}
        {activeTab === "servers" && (
          <div className="space-y-3">
            <h2 className="text-base font-bold">All Servers</h2>
            <div className="bg-card border border-border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="text-xs w-12">ID</TableHead>
                    <TableHead className="text-xs">Name</TableHead>
                    <TableHead className="text-xs">Owner</TableHead>
                    <TableHead className="text-xs">Language</TableHead>
                    <TableHead className="text-xs">RAM</TableHead>
                    <TableHead className="text-xs">CPU</TableHead>
                    <TableHead className="text-xs">Storage</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs text-center">Files</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!bots?.length && (
                    <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground py-8 text-sm">No servers yet</TableCell></TableRow>
                  )}
                  {bots?.map(b => (
                    <TableRow key={b.id} className="border-border hover:bg-muted/20">
                      <TableCell className="font-mono text-xs text-muted-foreground">{b.id}</TableCell>
                      <TableCell className="font-bold text-sm">{b.name}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{b.userId}</TableCell>
                      <TableCell>
                        <span className={`text-xs px-1.5 py-0.5 rounded font-mono ${b.type === 'nodejs' ? 'bg-green-500/10 text-green-400' : 'bg-blue-500/10 text-blue-400'}`}>
                          {b.type === 'nodejs' ? 'Node.js' : 'Python'}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">512MB</TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">0.5</TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">20GB</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${b.status === 'running' ? 'bg-primary animate-pulse shadow-[0_0_6px_rgba(0,255,0,0.6)]' : 'bg-muted-foreground'}`} />
                          <span className={`text-xs uppercase ${b.status === 'running' ? 'text-primary' : 'text-muted-foreground'}`}>{b.status}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => handleViewFiles(b.id, b.name)}>
                          <FolderOpen className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/20 h-7 w-7" onClick={() => handleDeleteServer(b.id, b.name)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {/* Activity Tab */}
        {activeTab === "activity" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Activity Log</h2>
              <span className="text-xs text-muted-foreground">Last 50 events</span>
            </div>
            <div className="space-y-1">
              {!activity.length && (
                <div className="text-center py-12 bg-card border border-border rounded-lg text-muted-foreground text-sm">No activity recorded yet</div>
              )}
              {activity.map(ev => {
                const meta = EVENT_LABELS[ev.event] || { label: ev.event, color: "text-muted-foreground" };
                return (
                  <div key={ev.id} className="flex items-start gap-3 bg-card border border-border rounded px-3 py-2 text-xs hover:bg-muted/20">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-bold uppercase tracking-wide ${meta.color}`}>{meta.label}</span>
                        {ev.username && <span className="text-foreground font-mono">{ev.username}</span>}
                        {ev.botName && <span className="text-muted-foreground">→ <span className="text-foreground">{ev.botName}</span></span>}
                      </div>
                      {ev.detail && <div className="text-muted-foreground mt-0.5 truncate">{ev.detail}</div>}
                    </div>
                    <div className="text-muted-foreground flex-shrink-0 font-mono">
                      {format(new Date(ev.createdAt), 'HH:mm:ss')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Files Modal */}
      {filesModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-start justify-center p-4 overflow-auto">
          <div className="bg-card border border-border rounded-lg w-full max-w-4xl mt-8 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-primary" />
                <span className="font-bold">{filesModal.botName}</span>
                <span className="text-xs text-muted-foreground">— Server Files</span>
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setFilesModal(null); setSelectedFile(null); }}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex" style={{ minHeight: "400px" }}>
              {/* File list */}
              <div className="w-56 border-r border-border bg-background/50 p-2 space-y-0.5">
                {filesLoading && <div className="text-xs text-muted-foreground p-3">Loading...</div>}
                {!filesLoading && botFiles.length === 0 && (
                  <div className="text-xs text-muted-foreground p-3 italic">No files found</div>
                )}
                {botFiles.map(f => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFile(f)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs font-mono text-left transition-colors ${selectedFile?.id === f.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                  >
                    {getFileIcon(f.name)}
                    <span className="truncate">{f.name}</span>
                  </button>
                ))}
              </div>
              {/* File content */}
              <div className="flex-1 bg-[#080808] p-4 overflow-auto">
                {selectedFile ? (
                  <div>
                    <div className="flex items-center gap-2 mb-3 text-xs text-muted-foreground font-mono">
                      {getFileIcon(selectedFile.name)}
                      {selectedFile.name}
                      <span className="ml-auto">Updated: {selectedFile.updatedAt ? format(new Date(selectedFile.updatedAt), 'MMM d, HH:mm') : format(new Date(selectedFile.createdAt), 'MMM d, HH:mm')}</span>
                    </div>
                    <pre className="text-xs font-mono text-foreground/90 whitespace-pre-wrap break-all leading-relaxed">
                      {selectedFile.content || <span className="text-muted-foreground italic">Empty file</span>}
                    </pre>
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-full text-muted-foreground text-xs">
                    Select a file to view its content
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-border py-4 text-center">
        <p className="text-xs text-muted-foreground font-mono">Powered By Rana Usman</p>
      </footer>
    </div>
  );
}
