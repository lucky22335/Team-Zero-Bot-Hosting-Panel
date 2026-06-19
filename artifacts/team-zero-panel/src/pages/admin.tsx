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
import { Users, Server, Activity, PowerOff, ShieldAlert, Trash2, Eye, EyeOff, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";

const MAX_SERVERS = 9;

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
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="font-mono text-center tracking-widest"
                  required
                />
              </div>
              <Button type="submit" variant="destructive" className="w-full font-bold uppercase tracking-wider" disabled={login.isPending}>
                {login.isPending ? "Verifying..." : "Grant Access"}
              </Button>
            </form>
          </div>
          <Link href="/login" className="text-muted-foreground hover:text-foreground text-sm block mt-8">
            Return to standard login
          </Link>
        </div>
      </div>
    </Layout>
  );
}

export function AdminDashboard() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showPasswords, setShowPasswords] = useState(false);

  const token = localStorage.getItem("adminToken");

  useEffect(() => {
    if (!token) setLocation("/admin");
  }, [token, setLocation]);

  const fetchOpts = { request: { headers: { "x-admin-token": token || "" } } };

  const { data: stats, refetch: refetchStats } = useAdminStats({
    ...fetchOpts,
    query: { refetchInterval: 5000 }
  });
  const { data: users, refetch: refetchUsers } = useAdminListUsers({
    ...fetchOpts,
    query: { refetchInterval: 5000 }
  });
  const { data: bots, refetch: refetchBots } = useAdminListBots({
    ...fetchOpts,
    query: { refetchInterval: 5000 }
  });

  const deleteUser = useAdminDeleteUser();

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    setLocation("/admin");
  };

  const handleRefresh = () => {
    refetchStats();
    refetchUsers();
    refetchBots();
    toast({ title: "Data refreshed" });
  };

  const handleDeleteUser = (id: number, username: string) => {
    if (!confirm(`Delete user "${username}" and all their servers?`)) return;
    deleteUser.mutate(
      { userId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getAdminListUsersQueryKey() });
          queryClient.invalidateQueries({ queryKey: getAdminListBotsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getAdminStatsQueryKey() });
          toast({ title: "User deleted" });
        },
        onError: () => toast({ title: "Failed to delete user", variant: "destructive" })
      }
    );
  };

  const handleDeleteServer = async (botId: number, botName: string) => {
    if (!confirm(`Delete server "${botName}"?`)) return;
    try {
      const res = await fetch(`/api/admin/bots/${botId}`, {
        method: "DELETE",
        headers: { "x-admin-token": token || "" },
        credentials: "include",
      });
      if (!res.ok) throw new Error();
      queryClient.invalidateQueries({ queryKey: getAdminListBotsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getAdminStatsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getAdminListUsersQueryKey() });
      toast({ title: "Server deleted" });
    } catch {
      toast({ title: "Failed to delete server", variant: "destructive" });
    }
  };

  if (!token) return null;

  const usedSlots = stats?.totalBots ?? 0;
  const slotsPercent = Math.round((usedSlots / MAX_SERVERS) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col dark">
      <header className="border-b border-destructive/20 bg-destructive/5 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-destructive" />
            <span className="font-bold uppercase tracking-widest text-destructive">Team Zero — Admin Panel</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={handleRefresh}>
              <RefreshCw className="w-4 h-4 mr-2" /> Refresh
            </Button>
            <Button variant="ghost" className="text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={handleLogout}>
              Exit
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-8 space-y-8">

        {/* Stats Cards */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-2 text-sm">
                <Users className="w-4 h-4 text-blue-400" /> Total Users
              </div>
              <div className="text-3xl font-bold font-mono">{stats.totalUsers}</div>
            </div>
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-2 text-sm">
                <Server className="w-4 h-4 text-purple-400" /> Servers
              </div>
              <div className="text-3xl font-bold font-mono">
                {stats.totalBots}
                <span className="text-base text-muted-foreground font-normal"> / {MAX_SERVERS}</span>
              </div>
              <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${slotsPercent >= 100 ? 'bg-destructive' : slotsPercent >= 70 ? 'bg-yellow-500' : 'bg-primary'}`}
                  style={{ width: `${Math.min(slotsPercent, 100)}%` }}
                />
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {(stats as any).availableSlots ?? 0} slots available
              </div>
            </div>
            <div className="bg-card border border-primary/20 p-6 rounded-lg bg-primary/5">
              <div className="flex items-center gap-2 text-primary mb-2 text-sm">
                <Activity className="w-4 h-4" /> Running
              </div>
              <div className="text-3xl font-bold font-mono text-primary">{stats.runningBots}</div>
            </div>
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-2 text-muted-foreground mb-2 text-sm">
                <PowerOff className="w-4 h-4" /> Stopped
              </div>
              <div className="text-3xl font-bold font-mono">{stats.stoppedBots}</div>
            </div>
          </div>
        )}

        {/* Auto-refresh indicator */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          Live — auto-refreshes every 5 seconds
        </div>

        {/* Users Table */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight">User Registry</h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground gap-1.5"
              onClick={() => setShowPasswords(!showPasswords)}
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPasswords ? "Hide Passwords" : "Show Passwords"}
            </Button>
          </div>
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="w-14 text-xs">ID</TableHead>
                  <TableHead className="text-xs">Username</TableHead>
                  <TableHead className="text-xs">Email</TableHead>
                  {showPasswords && <TableHead className="text-xs text-yellow-500">Password</TableHead>}
                  <TableHead className="text-xs">Joined</TableHead>
                  <TableHead className="text-xs text-center">Servers</TableHead>
                  <TableHead className="text-xs text-center">Running</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={showPasswords ? 8 : 7} className="text-center text-muted-foreground py-8 text-sm">
                      No users registered yet
                    </TableCell>
                  </TableRow>
                )}
                {users?.map(u => (
                  <TableRow key={u.id} className="border-border hover:bg-muted/20">
                    <TableCell className="font-mono text-xs text-muted-foreground">{u.id}</TableCell>
                    <TableCell className="font-bold text-sm">{u.username}</TableCell>
                    <TableCell className="text-muted-foreground text-xs">{u.email}</TableCell>
                    {showPasswords && (
                      <TableCell className="font-mono text-xs text-yellow-400 bg-yellow-500/5">
                        {(u as any).password || "—"}
                      </TableCell>
                    )}
                    <TableCell className="text-xs text-muted-foreground">
                      {format(new Date(u.createdAt), 'MMM d, yyyy')}
                    </TableCell>
                    <TableCell className="text-center font-mono text-sm">{u.botCount}</TableCell>
                    <TableCell className="text-center">
                      {(u.runningBots ?? 0) > 0 ? (
                        <span className="text-xs text-primary font-bold">{u.runningBots}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/20 h-7 w-7"
                        onClick={() => handleDeleteUser(u.id, u.username)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Servers Table */}
        <div className="space-y-3">
          <h2 className="text-lg font-bold tracking-tight">All Servers</h2>
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="w-14 text-xs">ID</TableHead>
                  <TableHead className="text-xs">Server Name</TableHead>
                  <TableHead className="text-xs">Owner ID</TableHead>
                  <TableHead className="text-xs">Language</TableHead>
                  <TableHead className="text-xs">RAM</TableHead>
                  <TableHead className="text-xs">CPU</TableHead>
                  <TableHead className="text-xs">Storage</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bots?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-muted-foreground py-8 text-sm">
                      No servers created yet
                    </TableCell>
                  </TableRow>
                )}
                {bots?.map(b => (
                  <TableRow key={b.id} className="border-border hover:bg-muted/20">
                    <TableCell className="font-mono text-xs text-muted-foreground">{b.id}</TableCell>
                    <TableCell className="font-bold text-sm">{b.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{b.userId}</TableCell>
                    <TableCell>
                      <span className={`text-xs px-2 py-0.5 rounded font-mono ${b.type === 'nodejs' ? 'bg-green-500/10 text-green-400' : 'bg-blue-500/10 text-blue-400'}`}>
                        {b.type === 'nodejs' ? 'Node.js' : 'Python'}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">512 MB</TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">0.5 vCPU</TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">20 GB</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${b.status === 'running' ? 'bg-primary shadow-[0_0_6px_rgba(0,255,0,0.6)] animate-pulse' : 'bg-muted-foreground'}`} />
                        <span className={`text-xs uppercase tracking-wider ${b.status === 'running' ? 'text-primary' : 'text-muted-foreground'}`}>
                          {b.status}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/20 h-7 w-7"
                        onClick={() => handleDeleteServer(b.id, b.name)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </main>

      <footer className="border-t border-border py-6 text-center">
        <p className="text-sm text-muted-foreground font-mono">Powered By Rana Usman</p>
      </footer>
    </div>
  );
}
