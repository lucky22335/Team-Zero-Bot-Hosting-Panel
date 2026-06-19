import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { 
  useGetMe, useAdminLogin, useAdminListUsers, useAdminListBots, useAdminStats, useAdminDeleteUser,
  getAdminListUsersQueryKey, getAdminListBotsQueryKey, getAdminStatsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TerminalSquare, Users, Server, Activity, PowerOff, ShieldAlert, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";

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

  const token = localStorage.getItem("adminToken");
  
  useEffect(() => {
    if (!token) setLocation("/admin");
  }, [token, setLocation]);

  const fetchOpts = { request: { headers: { "x-admin-token": token || "" } } };

  const { data: stats } = useAdminStats(fetchOpts);
  const { data: users } = useAdminListUsers(fetchOpts);
  const { data: bots } = useAdminListBots(fetchOpts);
  const deleteUser = useAdminDeleteUser();

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    setLocation("/admin");
  };

  const handleDeleteUser = (id: number) => {
    if (!confirm("Delete this user and all their bots?")) return;
    deleteUser.mutate(
      { userId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getAdminListUsersQueryKey() });
          queryClient.invalidateQueries({ queryKey: getAdminListBotsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getAdminStatsQueryKey() });
          toast({ title: "User terminated" });
        },
        onError: () => toast({ title: "Failed to delete user", variant: "destructive" })
      }
    );
  };

  if (!token) return null;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col dark">
      <header className="border-b border-destructive/20 bg-destructive/5 backdrop-blur">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 text-destructive font-bold uppercase tracking-widest">
            <ShieldAlert className="w-5 h-5" /> OVERSEER
          </div>
          <Button variant="ghost" className="text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={handleLogout}>
            System Exit
          </Button>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-8 space-y-8">
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-3 text-muted-foreground mb-2">
                <Users className="w-5 h-5 text-blue-500" /> Total Users
              </div>
              <div className="text-3xl font-bold font-mono">{stats.totalUsers}</div>
            </div>
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-3 text-muted-foreground mb-2">
                <Server className="w-5 h-5 text-purple-500" /> Total Bots
              </div>
              <div className="text-3xl font-bold font-mono">{stats.totalBots}</div>
            </div>
            <div className="bg-card border border-primary/20 p-6 rounded-lg bg-primary/5">
              <div className="flex items-center gap-3 text-primary mb-2">
                <Activity className="w-5 h-5" /> Running
              </div>
              <div className="text-3xl font-bold font-mono text-primary">{stats.runningBots}</div>
            </div>
            <div className="bg-card border border-border p-6 rounded-lg">
              <div className="flex items-center gap-3 text-muted-foreground mb-2">
                <PowerOff className="w-5 h-5" /> Stopped
              </div>
              <div className="text-3xl font-bold font-mono">{stats.stoppedBots}</div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight border-b border-border pb-2">User Registry</h2>
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">ID</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Bots (Active)</TableHead>
                  <TableHead className="w-16"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users?.map(u => (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono text-xs">{u.id}</TableCell>
                    <TableCell className="font-bold">{u.username}</TableCell>
                    <TableCell className="text-muted-foreground">{u.email}</TableCell>
                    <TableCell className="text-xs">{format(new Date(u.createdAt), 'MMM d, yyyy')}</TableCell>
                    <TableCell className="text-right font-mono">
                      {u.botCount} <span className="text-primary">({u.runningBots || 0})</span>
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/20 h-8 w-8" onClick={() => handleDeleteUser(u.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight border-b border-border pb-2">Global Instances</h2>
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">ID</TableHead>
                  <TableHead>Bot Name</TableHead>
                  <TableHead>Owner ID</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bots?.map(b => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono text-xs">{b.id}</TableCell>
                    <TableCell className="font-bold">{b.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{b.userId}</TableCell>
                    <TableCell>
                      <span className="text-xs px-2 py-1 bg-muted rounded font-mono">{b.type}</span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${b.status === 'running' ? 'bg-primary' : 'bg-muted-foreground'}`} />
                        <span className={`text-xs uppercase tracking-wider ${b.status === 'running' ? 'text-primary' : 'text-muted-foreground'}`}>
                          {b.status}
                        </span>
                      </div>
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
