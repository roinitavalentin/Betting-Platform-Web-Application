import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { api, Market } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";

// Simple donut chart component
function OutcomeChart({ outcomes }: { outcomes: Market["outcomes"] }) {
  const total = outcomes.reduce((s, o) => s + o.totalBets, 0);
  if (total === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
        No bets placed yet
      </div>
    );
  }

  const colors = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];
  let offset = 0;
  const radius = 60;
  const cx = 80;
  const cy = 80;
  const circumference = 2 * Math.PI * radius;

  const segments = outcomes.map((o, i) => {
    const pct = o.totalBets / total;
    const dashArray = `${pct * circumference} ${circumference}`;
    const dashOffset = -offset * circumference;
    offset += pct;
    return { ...o, dashArray, dashOffset, color: colors[i % colors.length], pct };
  });

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <svg width="160" height="160" viewBox="0 0 160 160">
        <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#1e293b" strokeWidth="24" />
        {segments.map((seg, i) => (
          <circle
            key={i}
            cx={cx} cy={cy} r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth="24"
            strokeDasharray={seg.dashArray}
            strokeDashoffset={seg.dashOffset}
            style={{ transform: "rotate(-90deg)", transformOrigin: "80px 80px" }}
          />
        ))}
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" fill="white" fontSize="12" fontWeight="bold">
          ${total.toFixed(0)}
        </text>
      </svg>
      <div className="space-y-2 flex-1">
        {segments.map((seg, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
            <span className="text-slate-300 flex-1 truncate">{seg.title}</span>
            <span className="text-slate-400">${seg.totalBets.toFixed(2)}</span>
            <span className="font-bold text-white w-12 text-right">{(seg.pct * 100).toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MarketDetailPage() {
  const { id } = useParams({ from: "/markets/$id" });
  const navigate = useNavigate();
  const { isAuthenticated, user, updateUser } = useAuth();
  const [market, setMarket] = useState<Market | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOutcomeId, setSelectedOutcomeId] = useState<number | null>(null);
  const [betAmount, setBetAmount] = useState("");
  const [isBetting, setIsBetting] = useState(false);
  const [betSuccess, setBetSuccess] = useState(false);
  const [adminOutcomeId, setAdminOutcomeId] = useState<number | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const sseRef = useRef<EventSource | null>(null);
  const marketId = parseInt(id, 10);

  const loadMarket = async () => {
    try {
      const data = await api.getMarket(marketId);
      setMarket(data);
      if (!selectedOutcomeId && data.outcomes.length > 0) setSelectedOutcomeId(data.outcomes[0].id);
      if (!adminOutcomeId && data.outcomes.length > 0) setAdminOutcomeId(data.outcomes[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load market");
    }
  };

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      await loadMarket();
      setIsLoading(false);
    })();
  }, [marketId]);

  // SSE real-time
  useEffect(() => {
    const es = api.createSSEConnection((event, data) => {
      if (event === "bet_placed" && data.marketId === marketId) loadMarket();
      if (event === "market_resolved" && data.marketId === marketId) loadMarket();
      if (event === "market_archived" && data.marketId === marketId) loadMarket();
    });
    sseRef.current = es;
    return () => es.close();
  }, [marketId]);

  const handlePlaceBet = async () => {
    const amount = parseFloat(betAmount);
    if (!selectedOutcomeId) { setError("Please select an outcome"); return; }
    if (!betAmount || isNaN(amount) || amount <= 0) { setError("Please enter a valid positive amount"); return; }
    if (user && amount > user.balance) { setError("Insufficient balance"); return; }
    try {
      setIsBetting(true);
      setError(null);
      await api.placeBet(marketId, selectedOutcomeId, amount);
      setBetAmount("");
      setBetSuccess(true);
      setTimeout(() => setBetSuccess(false), 3000);
      await loadMarket();
      // Refresh balance
      const profile = await api.getProfile();
      updateUser({ balance: profile.balance });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to place bet");
    } finally {
      setIsBetting(false);
    }
  };

  const handleResolve = async () => {
    if (!adminOutcomeId) return;
    if (!confirm("Resolve this market? This will distribute winnings.")) return;
    try {
      setIsResolving(true);
      await api.resolveMarket(marketId, adminOutcomeId);
      await loadMarket();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve market");
    } finally {
      setIsResolving(false);
    }
  };

  const handleArchive = async () => {
    if (!confirm("Archive this market? All bets will be refunded.")) return;
    try {
      setIsArchiving(true);
      await api.archiveMarket(marketId);
      await loadMarket();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to archive market");
    } finally {
      setIsArchiving(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <Card className="bg-slate-800 border-slate-700">
          <CardContent className="flex flex-col items-center py-12 gap-4">
            <p className="text-slate-400">Please log in to view this market</p>
            <Button onClick={() => navigate({ to: "/auth/login" })}>Login</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <p className="text-slate-400 animate-pulse">Loading market...</p>
    </div>
  );

  if (!market) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <Card className="bg-slate-800 border-slate-700">
        <CardContent className="flex flex-col items-center py-12 gap-4">
          <p className="text-red-400">Market not found</p>
          <Button onClick={() => navigate({ to: "/" })}>Back to Markets</Button>
        </CardContent>
      </Card>
    </div>
  );

  const statusColor = { active: "default", resolved: "secondary", archived: "outline" } as const;

  return (
    <div className="min-h-screen bg-slate-900">
      {/* Nav */}
      <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-white hover:text-indigo-400 transition-colors">← Markets</Link>
          <div className="flex items-center gap-3">
            <span className="text-slate-400 text-sm hidden sm:block">💰 ${user?.balance?.toFixed(2)}</span>
            <Link to="/profile"><Button variant="outline" size="sm">👤 Profile</Button></Link>
          </div>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        {/* Market Header */}
        <Card className="bg-slate-800/60 border-slate-700">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="text-white text-2xl sm:text-3xl">{market.title}</CardTitle>
                {market.description && <p className="text-slate-400 mt-2">{market.description}</p>}
                <p className="text-slate-500 text-sm mt-2">
                  Created by {market.creator} · {market.participantCount} participants
                </p>
              </div>
              <Badge variant={statusColor[market.status]} className="capitalize shrink-0">{market.status}</Badge>
            </div>
            {market.status === "resolved" && market.resolvedOutcomeTitle && (
              <div className="mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
                <p className="text-green-400 font-medium">✓ Resolved: {market.resolvedOutcomeTitle}</p>
              </div>
            )}
          </CardHeader>
        </Card>

        {error && (
          <div className="rounded-md bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">{error}</div>
        )}
        {betSuccess && (
          <div className="rounded-md bg-green-500/10 border border-green-500/20 px-4 py-3 text-sm text-green-400">✓ Bet placed successfully!</div>
        )}

        {/* Chart */}
        <Card className="bg-slate-800/60 border-slate-700">
          <CardHeader><CardTitle className="text-white text-lg">Bet Distribution</CardTitle></CardHeader>
          <CardContent>
            <OutcomeChart outcomes={market.outcomes} />
          </CardContent>
        </Card>

        {/* Outcomes */}
        <Card className="bg-slate-800/60 border-slate-700">
          <CardHeader><CardTitle className="text-white text-lg">Outcomes</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {market.outcomes.map((outcome) => (
              <div
                key={outcome.id}
                className={`p-4 rounded-lg border-2 transition-all ${
                  market.status === "active" ? "cursor-pointer" : ""
                } ${
                  selectedOutcomeId === outcome.id && market.status === "active"
                    ? "border-indigo-500 bg-indigo-500/10"
                    : market.resolvedOutcomeId === outcome.id
                    ? "border-green-500/50 bg-green-500/5"
                    : "border-slate-700 bg-slate-900/40 hover:border-slate-600"
                }`}
                onClick={() => market.status === "active" && setSelectedOutcomeId(outcome.id)}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      {market.resolvedOutcomeId === outcome.id && <span className="text-green-400">✓</span>}
                      <h4 className="font-semibold text-white">{outcome.title}</h4>
                    </div>
                    <p className="text-sm text-slate-400 mt-1">Pool: ${outcome.totalBets.toFixed(2)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-3xl font-bold text-indigo-400">{outcome.odds}%</p>
                    <p className="text-xs text-slate-500">probability</p>
                  </div>
                </div>
                {/* Progress bar */}
                <div className="mt-3 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full transition-all" style={{ width: `${outcome.odds}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Pool stats */}
        <div className="grid grid-cols-2 gap-4">
          <Card className="bg-slate-800/60 border-slate-700">
            <CardContent className="py-4">
              <p className="text-slate-400 text-sm">Total Pool</p>
              <p className="text-2xl font-bold text-indigo-400">${market.totalMarketBets.toFixed(2)}</p>
            </CardContent>
          </Card>
          <Card className="bg-slate-800/60 border-slate-700">
            <CardContent className="py-4">
              <p className="text-slate-400 text-sm">Participants</p>
              <p className="text-2xl font-bold text-white">{market.participantCount}</p>
            </CardContent>
          </Card>
        </div>

        {/* Bet Section — hidden for admins */}
        {market.status === "active" && !user?.isAdmin && (
          <Card className="bg-slate-800/60 border-slate-700">
            <CardHeader><CardTitle className="text-white">Place Your Bet</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label className="text-slate-300 mb-2 block">Selected Outcome</Label>
                <div className="p-3 bg-slate-900 border border-slate-700 rounded-md text-white">
                  {market.outcomes.find((o) => o.id === selectedOutcomeId)?.title || "None selected"}
                </div>
              </div>
              <div>
                <Label htmlFor="betAmount" className="text-slate-300 mb-2 block">
                  Amount (Balance: ${user?.balance?.toFixed(2)})
                </Label>
                <Input
                  id="betAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={user?.balance}
                  value={betAmount}
                  onChange={(e) => setBetAmount(e.target.value)}
                  placeholder="Enter amount"
                  disabled={isBetting}
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>
              <Button
                className="w-full"
                onClick={handlePlaceBet}
                disabled={isBetting || !selectedOutcomeId || !betAmount}
              >
                {isBetting ? "Placing bet..." : `Place Bet${betAmount ? ` ($${parseFloat(betAmount || "0").toFixed(2)})` : ""}`}
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Admin Controls */}
        {user?.isAdmin && (
          <Card className="bg-red-500/5 border-red-500/30">
            <CardHeader><CardTitle className="text-red-400">⚙️ Admin Controls</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {market.status === "active" && (
                <>
                  <div>
                    <Label className="text-slate-300 mb-2 block">Select Winning Outcome</Label>
                    <select
                      value={adminOutcomeId ?? ""}
                      onChange={(e) => setAdminOutcomeId(parseInt(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 text-white rounded px-3 py-2"
                    >
                      {market.outcomes.map((o) => (
                        <option key={o.id} value={o.id}>{o.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-3">
                    <Button
                      variant="default"
                      onClick={handleResolve}
                      disabled={isResolving}
                      className="flex-1"
                    >
                      {isResolving ? "Resolving..." : "✓ Resolve Market"}
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={handleArchive}
                      disabled={isArchiving}
                      className="flex-1"
                    >
                      {isArchiving ? "Archiving..." : "🗃 Archive & Refund"}
                    </Button>
                  </div>
                </>
              )}
              {market.status !== "active" && (
                <p className="text-slate-400 text-sm">Market is {market.status}. No further actions available.</p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/markets/$id")({ component: MarketDetailPage });
