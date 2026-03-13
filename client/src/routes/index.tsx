import { useEffect, useState, useCallback, useRef } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { api, Market, PaginatedMarkets } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { MarketCard } from "@/components/market-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";

function DashboardPage() {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<PaginatedMarkets | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("active");
  const [sort, setSort] = useState<string>("createdAt");
  const [page, setPage] = useState(1);
  const sseRef = useRef<EventSource | null>(null);

  const loadMarkets = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const result = await api.listMarkets(status, sort, page);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load markets");
    } finally {
      setIsLoading(false);
    }
  }, [status, sort, page]);

  useEffect(() => { loadMarkets(); }, [loadMarkets]);

  // SSE real-time updates
  useEffect(() => {
    if (!isAuthenticated) return;
    const es = api.createSSEConnection((event) => {
      if (["bet_placed", "market_created", "market_resolved", "market_archived"].includes(event)) {
        loadMarkets();
      }
    });
    sseRef.current = es;
    return () => es.close();
  }, [isAuthenticated, loadMarkets]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-indigo-950">
        <div className="text-center max-w-lg px-6">
          <div className="mb-6 text-6xl">📊</div>
          <h1 className="text-5xl font-bold mb-4 text-white">PredictMarket</h1>
          <p className="text-slate-400 mb-8 text-lg">Create and participate in prediction markets. Put your knowledge to the test.</p>
          <div className="flex gap-4 justify-center">
            <Button size="lg" onClick={() => navigate({ to: "/auth/login" })}>Login</Button>
            <Button size="lg" variant="outline" onClick={() => navigate({ to: "/auth/register" })}>Sign Up</Button>
          </div>
        </div>
      </div>
    );
  }

  const markets = data?.markets ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-indigo-950">
      {/* Nav */}
      <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-xl font-bold text-white">📊 PredictMarket</Link>
          <div className="flex items-center gap-3">
            <span className="text-slate-400 text-sm font-medium hidden sm:block">
              💰 ${user?.balance?.toFixed(2)}
            </span>
            {user?.isAdmin && <Badge variant="destructive" className="text-xs">Admin</Badge>}
            <Link to="/leaderboard">
              <Button variant="outline" size="sm">🏆 Leaderboard</Button>
            </Link>
            <Link to="/profile">
              <Button variant="outline" size="sm">👤 {user?.username}</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/auth/logout" })}>Logout</Button>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-white">Markets</h1>
            <p className="text-slate-400 mt-1">
              {data ? `${data.total} markets total` : "Loading..."}
            </p>
          </div>
          <Button onClick={() => navigate({ to: "/markets/new" })}>+ Create Market</Button>
        </div>

        {/* Filters + Sort */}
        <div className="mb-6 flex flex-wrap gap-3 items-center">
          <div className="flex gap-2">
            {["active", "resolved", "archived"].map((s) => (
              <Button
                key={s}
                size="sm"
                variant={status === s ? "default" : "outline"}
                onClick={() => { setStatus(s); setPage(1); }}
                className="capitalize"
              >
                {s}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-slate-400 text-sm">Sort:</span>
            <select
              value={sort}
              onChange={(e) => { setSort(e.target.value); setPage(1); }}
              className="bg-slate-800 border border-slate-700 text-white rounded px-2 py-1 text-sm"
            >
              <option value="createdAt">Newest</option>
              <option value="totalBets">Total Bets</option>
              <option value="participants">Participants</option>
            </select>
            <Button variant="outline" size="sm" onClick={loadMarkets} disabled={isLoading}>
              {isLoading ? "↻" : "↻ Refresh"}
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-md bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400 mb-6">{error}</div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <Card key={i} className="bg-slate-800/50 border-slate-700 h-64 animate-pulse" />
            ))}
          </div>
        ) : markets.length === 0 ? (
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="flex items-center justify-center py-16">
              <div className="text-center">
                <p className="text-4xl mb-4">📭</p>
                <p className="text-slate-400 text-lg">No {status} markets found.{" "}
                  {status === "active" && <button onClick={() => navigate({ to: "/markets/new" })} className="text-indigo-400 hover:underline">Create one!</button>}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {markets.map((market) => (
              <MarketCard key={market.id} market={market} onUpdate={loadMarkets} />
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 mt-8">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Previous</Button>
            <span className="text-slate-400 text-sm">Page {page} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next →</Button>
          </div>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/")(({ component: DashboardPage }));
