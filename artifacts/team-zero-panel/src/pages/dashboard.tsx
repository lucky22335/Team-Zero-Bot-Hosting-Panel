import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useListBots, useDeleteBot, getListBotsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Plus, Server, Trash2, Cpu, HardDrive, MemoryStick } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

const MAX_SERVERS = 9;

const SERVER_SPECS = {
  ram: "512 MB",
  cpu: "0.5 vCPU",
  storage: "20 GB",
};

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user, isLoading: isAuthLoading, error: authError } = useGetMe({ query: { retry: false } });
  const { data: bots, isLoading: isBotsLoading } = useListBots({ query: { enabled: !!user, refetchInterval: 8000 } });
  const deleteBot = useDeleteBot();
  const { toast } = useToast();

  useEffect(() => {
    if (authError) {
      setLocation("/login");
    }
  }, [authError, setLocation]);

  const handleDelete = (id: number) => {
    if (!confirm("Delete this server permanently?")) return;
    deleteBot.mutate(
      { botId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
          toast({ title: "Server deleted" });
        },
        onError: () => {
          toast({ title: "Failed to delete server", variant: "destructive" });
        }
      }
    );
  };

  if (isAuthLoading || !user) return <div className="min-h-screen bg-background dark" />;

  const hasServer = bots && bots.length > 0;
  const myBot = hasServer ? bots[0] : null;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">My Server</h1>
            <p className="text-muted-foreground mt-1">Welcome, <span className="text-primary font-mono">{user.username}</span></p>
          </div>
          {!hasServer && (
            <Button asChild className="font-bold">
              <Link href="/bots/new">
                <Plus className="w-4 h-4 mr-2" /> Create Server
              </Link>
            </Button>
          )}
        </div>

        {isBotsLoading ? (
          <div className="h-64 bg-card border border-border rounded-lg animate-pulse" />
        ) : !myBot ? (
          <div className="text-center py-20 bg-card border border-border border-dashed rounded-lg">
            <Server className="w-14 h-14 text-muted-foreground mx-auto mb-4 opacity-40" />
            <h3 className="text-xl font-bold mb-2">No server yet</h3>
            <p className="text-muted-foreground mb-6">Create your free server to start hosting your bot.</p>
            <div className="flex items-center justify-center gap-6 mb-6 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <MemoryStick className="w-4 h-4 text-primary" />
                <span>{SERVER_SPECS.ram} RAM</span>
              </div>
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-primary" />
                <span>{SERVER_SPECS.cpu}</span>
              </div>
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-primary" />
                <span>{SERVER_SPECS.storage} Storage</span>
              </div>
            </div>
            <Button asChild size="lg">
              <Link href="/bots/new">Create Server</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Server Card */}
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="p-6 border-b border-border/50">
                <div className="flex items-start justify-between">
                  <div>
                    <Link href={`/bots/${myBot.id}`} className="text-2xl font-bold hover:text-primary transition-colors block mb-3">
                      {myBot.name}
                    </Link>
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-mono px-2.5 py-1 rounded font-bold ${myBot.type === 'nodejs' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'}`}>
                        {myBot.type === 'nodejs' ? 'Node.js' : 'Python'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className={`w-2.5 h-2.5 rounded-full ${myBot.status === 'running' ? 'bg-primary shadow-[0_0_10px_rgba(0,255,0,0.6)] animate-pulse' : 'bg-muted-foreground'}`} />
                        <span className={`text-sm font-bold uppercase tracking-wider ${myBot.status === 'running' ? 'text-primary' : 'text-muted-foreground'}`}>
                          {myBot.status}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/20"
                    onClick={() => handleDelete(myBot.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Resource Specs */}
              <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
                <div className="p-4 flex flex-col items-center gap-1">
                  <MemoryStick className="w-5 h-5 text-primary mb-1" />
                  <div className="text-xl font-bold font-mono">512 MB</div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">RAM</div>
                </div>
                <div className="p-4 flex flex-col items-center gap-1">
                  <Cpu className="w-5 h-5 text-primary mb-1" />
                  <div className="text-xl font-bold font-mono">0.5</div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">vCPU</div>
                </div>
                <div className="p-4 flex flex-col items-center gap-1">
                  <HardDrive className="w-5 h-5 text-primary mb-1" />
                  <div className="text-xl font-bold font-mono">20 GB</div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">Storage</div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-4 flex items-center justify-between bg-muted/20">
                <div className="text-xs text-muted-foreground">
                  Created {format(new Date(myBot.createdAt), 'MMM d, yyyy')}
                  {myBot.startedAt && (
                    <span className="ml-3">
                      Last started {format(new Date(myBot.startedAt), 'MMM d, HH:mm')}
                    </span>
                  )}
                </div>
                <Button asChild className="font-bold">
                  <Link href={`/bots/${myBot.id}`}>
                    Manage Server
                  </Link>
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Each account is limited to 1 server. Delete this server to create a new one.
            </p>
          </div>
        )}
      </div>
    </Layout>
  );
}
