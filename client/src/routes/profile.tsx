import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { api, Bet } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function ProfilePage() {
  const { user, isAuthenticated, updateUser } = useAuth();
  const navigate = useNavigate();
  const [betsData, setBetsData] = useState<{
    activeBets: Bet[];
    resolvedBets: Bet[];
    totalActive: number;
    totalResolved: number;
    page: number;
    limit: number;
  } | null>(null);
  const [activePage, setActivePage] = useState(1);
  const [resolvedPage, setResolvedPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [apiKey, setApiKey] = useState<string | null | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    (async () => {
      setIsLoading(true);
      try {
        const [bets, profile] = await Promise.all([
          api.getUserBets(activePage),
          api.getProfile(),
        ]);
        setBetsData(bets);
        setApiKey(profile.apiKey);
        updateUser({ balance: profile.balance, apiKey: profile.apiKey });
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [isAuthenticated, activePage]);

  const handleGenerateKey = async () => {
    setIsGenerating(true);
    try {
      const { apiKey: key } = await api.generateApiKey();
      setApiKey(key);
      setShowKey(true);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRevokeKey = async () => {
    if (!confirm("Revoke API key? Any bots using it will stop working.")) return;
    await api.revokeApiKey();
    setApiKey(null);
    setShowKey(false);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <Card className="bg-slate-800 border-slate-700">
          <CardContent className="py-12 flex flex-col items-center gap-4">
            <p className="text-slate-400">Please log in to view your profile</p>
            <Button onClick={() => navigate({ to: "/auth/login" })}>Login</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const PAGE_SIZE = 20;
  const activeTotalPages = betsData ? Math.ceil(betsData.totalActive / PAGE_SIZE) : 1;
  const resolvedTotalPages = betsData ? Math.ceil(betsData.totalResolved / PAGE_SIZE) : 1;

  return (
    <div className="min-h-screen bg-slate-900">
      <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-white hover:text-indigo-400">← Markets</Link>
          <Link to="/leaderboard"><Button variant="outline" size="sm">🏆 Leaderboard</Button></Link>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        {/* Profile Header */}
        <Card className="bg-slate-800/60 border-slate-700">
          <CardContent className="py-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-white">{user?.username}</h1>
                <p className="text-slate-400">{user?.email}</p>
                {user?.isAdmin && <Badge variant="destructive" className="mt-1">Admin</Badge>}
              </div>
              <div className="text-right">
                <p className="text-slate-400 text-sm">Balance</p>
                <p className="text-3xl font-bold text-indigo-400">${user?.balance?.toFixed(2)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* API Key */}
        <Card className="bg-slate-800/60 border-slate-700">
          <CardHeader><CardTitle className="text-white">🔑 API Key</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-slate-400 text-sm">Use your API key to place bets programmatically. Pass it as <code className="bg-slate-900 px-1 rounded text-indigo-400">Authorization: ApiKey YOUR_KEY</code></p>
            {apiKey ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-green-400 truncate">
                    {showKey ? apiKey : apiKey.slice(0, 9) + "•••••••••••••••••••••••" + apiKey.slice(-4)}
                  </code>
                  <Button variant="outline" size="sm" onClick={() => setShowKey(!showKey)}>
                    {showKey ? "Hide" : "Show"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(apiKey); }}>
                    Copy
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button variant="default" size="sm" onClick={handleGenerateKey} disabled={isGenerating}>
                    Regenerate
                  </Button>
                  <Button variant="destructive" size="sm" onClick={handleRevokeKey}>Revoke</Button>
                </div>
              </div>
            ) : (
              <Button onClick={handleGenerateKey} disabled={isGenerating}>
                {isGenerating ? "Generating..." : "Generate API Key"}
              </Button>
            )}
          </CardContent>
        </Card>

        {isLoading ? (
          <Card className="bg-slate-800/60 border-slate-700">
            <CardContent className="py-12 text-center text-slate-400 animate-pulse">Loading bets...</CardContent>
          </Card>
        ) : (
          <>
            {/* Active Bets */}
            <Card className="bg-slate-800/60 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white flex items-center justify-between">
                  <span>Active Bets ({betsData?.totalActive ?? 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!betsData?.activeBets.length ? (
                  <p className="text-slate-500 text-sm py-4 text-center">No active bets yet. <Link to="/" className="text-indigo-400 hover:underline">Browse markets</Link></p>
                ) : (
                  <div className="space-y-2">
                    {betsData.activeBets.map((bet) => (
                      <Link key={bet.id} to={`/markets/${bet.marketId}`} className="block">
                        <div className="flex items-center justify-between p-3 bg-slate-900/60 rounded-lg hover:bg-slate-900 transition-colors">
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-sm font-medium truncate">{bet.market?.title}</p>
                            <p className="text-slate-400 text-xs mt-0.5">Outcome: {bet.outcome?.title}</p>
                          </div>
                          <div className="text-right ml-4 shrink-0">
                            <p className="text-white font-bold">${bet.amount.toFixed(2)}</p>
                            <p className="text-indigo-400 text-xs">{bet.currentOdds}% odds</p>
                          </div>
                        </div>
                      </Link>
                    ))}
                    {activeTotalPages > 1 && (
                      <div className="flex items-center justify-center gap-3 pt-2">
                        <Button size="sm" variant="outline" disabled={activePage <= 1} onClick={() => setActivePage(p => p - 1)}>←</Button>
                        <span className="text-slate-400 text-xs">Page {activePage} of {activeTotalPages}</span>
                        <Button size="sm" variant="outline" disabled={activePage >= activeTotalPages} onClick={() => setActivePage(p => p + 1)}>→</Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Resolved Bets */}
            <Card className="bg-slate-800/60 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white">Resolved Bets ({betsData?.totalResolved ?? 0})</CardTitle>
              </CardHeader>
              <CardContent>
                {!betsData?.resolvedBets.length ? (
                  <p className="text-slate-500 text-sm py-4 text-center">No resolved bets yet.</p>
                ) : (
                  <div className="space-y-2">
                    {betsData.resolvedBets.map((bet) => (
                      <Link key={bet.id} to={`/markets/${bet.marketId}`} className="block">
                        <div className="flex items-center justify-between p-3 bg-slate-900/60 rounded-lg hover:bg-slate-900 transition-colors">
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-sm font-medium truncate">{bet.market?.title}</p>
                            <p className="text-slate-400 text-xs mt-0.5">Bet on: {bet.outcome?.title}</p>
                          </div>
                          <div className="text-right ml-4 shrink-0">
                            <p className="text-white font-bold">${bet.amount.toFixed(2)}</p>
                            <Badge variant={bet.won ? "default" : "secondary"} className="text-xs mt-1">
                              {bet.won ? "✓ Won" : "✗ Lost"}
                            </Badge>
                          </div>
                        </div>
                      </Link>
                    ))}
                    {resolvedTotalPages > 1 && (
                      <div className="flex items-center justify-center gap-3 pt-2">
                        <Button size="sm" variant="outline" disabled={resolvedPage <= 1} onClick={() => setResolvedPage(p => p - 1)}>←</Button>
                        <span className="text-slate-400 text-xs">Page {resolvedPage} of {resolvedTotalPages}</span>
                        <Button size="sm" variant="outline" disabled={resolvedPage >= resolvedTotalPages} onClick={() => setResolvedPage(p => p + 1)}>→</Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/profile")({ component: ProfilePage });
