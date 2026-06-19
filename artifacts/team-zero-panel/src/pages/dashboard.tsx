import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useListBots, useDeleteBot, getListBotsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Plus, Server, Power, PowerOff, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user, isLoading: isAuthLoading, error: authError } = useGetMe({ query: { retry: false } });
  const { data: bots, isLoading: isBotsLoading } = useListBots({ query: { enabled: !!user } });
  const deleteBot = useDeleteBot();
  const { toast } = useToast();

  useEffect(() => {
    if (authError) {
      setLocation("/login");
    }
  }, [authError, setLocation]);

  const handleDelete = (id: number) => {
    if (!confirm("Are you sure you want to delete this bot?")) return;
    deleteBot.mutate(
      { botId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
          toast({ title: "Bot deleted successfully" });
        },
        onError: () => {
          toast({ title: "Failed to delete bot", variant: "destructive" });
        }
      }
    );
  };

  if (isAuthLoading || !user) return <div className="min-h-screen bg-background dark" />;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
            <p className="text-muted-foreground mt-1">Manage your bot instances</p>
          </div>
          <Button asChild className="font-bold">
            <Link href="/bots/new">
              <Plus className="w-4 h-4 mr-2" /> New Bot
            </Link>
          </Button>
        </div>

        {isBotsLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-48 bg-card border border-border rounded-lg animate-pulse" />
            ))}
          </div>
        ) : !bots || bots.length === 0 ? (
          <div className="text-center py-20 bg-card border border-border rounded-lg border-dashed">
            <Server className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-medium">No bots deployed</h3>
            <p className="text-muted-foreground mt-1 mb-4">You haven't created any bot instances yet.</p>
            <Button asChild>
              <Link href="/bots/new">Deploy Your First Bot</Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {bots.map((bot) => (
              <div key={bot.id} className="bg-card border border-border rounded-lg overflow-hidden flex flex-col group">
                <div className="p-5 border-b border-border/50 flex items-start justify-between">
                  <div>
                    <Link href={`/bots/${bot.id}`} className="text-xl font-bold hover:text-primary transition-colors block">
                      {bot.name}
                    </Link>
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs font-mono px-2 py-1 rounded bg-muted text-muted-foreground">
                        {bot.type}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className={`w-2 h-2 rounded-full ${bot.status === 'running' ? 'bg-primary shadow-[0_0_8px_rgba(0,255,0,0.5)]' : 'bg-muted-foreground'}`} />
                        <span className={`text-xs capitalize ${bot.status === 'running' ? 'text-primary' : 'text-muted-foreground'}`}>
                          {bot.status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-end text-sm text-muted-foreground">
                  <div className="grid grid-cols-2 gap-2 mb-4">
                    <div>
                      <div className="text-xs opacity-70">Created</div>
                      <div>{format(new Date(bot.createdAt), 'MMM d, yyyy')}</div>
                    </div>
                    {bot.startedAt && (
                      <div>
                        <div className="text-xs opacity-70">Last started</div>
                        <div>{format(new Date(bot.startedAt), 'MMM d, HH:mm')}</div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="bg-muted/30 p-3 flex items-center justify-end gap-2 border-t border-border">
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/bots/${bot.id}`}>Manage Files</Link>
                  </Button>
                  <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/20" onClick={() => handleDelete(bot.id)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
