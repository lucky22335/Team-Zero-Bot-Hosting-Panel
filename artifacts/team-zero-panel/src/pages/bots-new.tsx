import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useCreateBot, useListBots, getListBotsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Box, Code2, ServerCrash, Server } from "lucide-react";
import { FullPageLoader } from "@/components/full-page-loader";

const MAX_SERVERS = 9;

export default function NewBot() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user, isLoading: isAuthLoading, error: authError } = useGetMe();
  const { data: myBots, isLoading: isBotsLoading } = useListBots({ query: { enabled: !!user } as any });
  const createBot = useCreateBot();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [type, setType] = useState<"nodejs" | "python">("nodejs");
  const [totalFull, setTotalFull] = useState(false);

  useEffect(() => {
    if (authError) {
      setLocation("/login");
    }
  }, [authError, setLocation]);

  useEffect(() => {
    fetch("/api/admin/stats", { credentials: "include" }).then(r => r.json()).then(data => {
      if (data && typeof data.totalBots === "number") {
        setTotalFull(data.totalBots >= MAX_SERVERS);
      }
    }).catch(() => {});
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createBot.mutate(
      { data: { name, type } },
      {
        onSuccess: (bot) => {
          queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
          toast({ title: "Server created!" });
          setLocation(`/bots/${bot.id}`);
        },
        onError: (err: any) => {
          const msg = err?.response?.data?.error || "Failed to create server";
          if (msg.includes("full") || msg.includes("slots")) {
            setTotalFull(true);
          }
          toast({ title: msg, variant: "destructive" });
        }
      }
    );
  };

  if (isAuthLoading || isBotsLoading || !user) return <FullPageLoader text="Loading..." />;

  const hasExistingServer = myBots && myBots.length > 0;

  if (hasExistingServer) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8 max-w-2xl">
          <Button variant="ghost" className="mb-6 pl-0 text-muted-foreground hover:text-foreground" asChild>
            <Link href="/dashboard"><ArrowLeft className="w-4 h-4 mr-2" /> Back</Link>
          </Button>
          <div className="text-center py-16 bg-card border border-border rounded-lg">
            <Server className="w-14 h-14 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h2 className="text-2xl font-bold mb-2">Server Already Exists</h2>
            <p className="text-muted-foreground mb-6">
              Each account can only have <span className="text-primary font-bold">1 server</span>.<br />
              Delete your existing server first to create a new one.
            </p>
            <Button asChild>
              <Link href="/dashboard">Go to My Server</Link>
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  if (totalFull) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8 max-w-2xl">
          <Button variant="ghost" className="mb-6 pl-0 text-muted-foreground hover:text-foreground" asChild>
            <Link href="/dashboard"><ArrowLeft className="w-4 h-4 mr-2" /> Back</Link>
          </Button>
          <div className="text-center py-16 bg-card border border-destructive/30 rounded-lg shadow-[0_0_30px_rgba(255,0,0,0.05)]">
            <ServerCrash className="w-16 h-16 text-destructive mx-auto mb-4" />
            <h2 className="text-2xl font-bold mb-2 text-destructive">All Servers Full</h2>
            <p className="text-muted-foreground mb-2">
              The platform has reached its maximum capacity of <span className="text-destructive font-bold">{MAX_SERVERS} servers</span>.
            </p>
            <p className="text-muted-foreground text-sm">
              Please try again later or contact the admin.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <div className="mb-6">
          <Button variant="ghost" className="mb-4 pl-0 text-muted-foreground hover:text-foreground" asChild>
            <Link href="/dashboard">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to Dashboard
            </Link>
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Create Server</h1>
          <p className="text-muted-foreground mt-1">Configure your free server instance</p>
        </div>

        <div className="bg-card border border-border p-6 rounded-lg">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="name" className="text-base">Server Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="my-bot"
                required
                className="bg-background font-mono"
              />
            </div>

            <div className="space-y-3">
              <Label className="text-base">Runtime Language</Label>
              <RadioGroup value={type} onValueChange={(val: any) => setType(val)} className="grid grid-cols-2 gap-4">
                <div>
                  <RadioGroupItem value="nodejs" id="nodejs" className="peer sr-only" />
                  <Label
                    htmlFor="nodejs"
                    className="flex flex-col items-center justify-between rounded-md border-2 border-border bg-background p-4 hover:bg-muted/50 peer-data-[state=checked]:border-primary cursor-pointer transition-colors"
                  >
                    <Box className="mb-3 h-8 w-8 text-green-400" />
                    <span className="font-bold">Node.js</span>
                    <span className="text-xs text-muted-foreground mt-1">JavaScript / TypeScript</span>
                  </Label>
                </div>
                <div>
                  <RadioGroupItem value="python" id="python" className="peer sr-only" />
                  <Label
                    htmlFor="python"
                    className="flex flex-col items-center justify-between rounded-md border-2 border-border bg-background p-4 hover:bg-muted/50 peer-data-[state=checked]:border-blue-400 cursor-pointer transition-colors"
                  >
                    <Code2 className="mb-3 h-8 w-8 text-blue-400" />
                    <span className="font-bold">Python</span>
                    <span className="text-xs text-muted-foreground mt-1">Python 3.x</span>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="bg-muted/30 rounded-md p-4 text-sm text-muted-foreground space-y-1">
              <div className="font-semibold text-foreground mb-2">Server Resources</div>
              <div className="flex justify-between"><span>RAM</span><span className="font-mono text-primary">512 MB</span></div>
              <div className="flex justify-between"><span>CPU</span><span className="font-mono text-primary">0.5 vCPU</span></div>
              <div className="flex justify-between"><span>Storage</span><span className="font-mono text-primary">20 GB</span></div>
            </div>

            <div className="pt-2">
              <Button type="submit" size="lg" className="w-full font-bold" disabled={createBot.isPending}>
                {createBot.isPending ? "Creating..." : "Create Server"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
