import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { api, LeaderboardEntry } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    api.getLeaderboard()
      .then(setEntries)
      .catch(console.error)
      .finally(() => setIsLoading(false));
  }, []);

  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="min-h-screen bg-slate-900">
      <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-white hover:text-indigo-400">← Markets</Link>
          <Link to="/profile" className="text-slate-400 hover:text-white text-sm">My Profile</Link>
        </div>
      </nav>

      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">🏆 Leaderboard</h1>
          <p className="text-slate-400">Top earners ranked by total winnings</p>
        </div>

        {isLoading ? (
          <Card className="bg-slate-800/60 border-slate-700">
            <CardContent className="py-12 text-center text-slate-400 animate-pulse">Loading...</CardContent>
          </Card>
        ) : (
          <Card className="bg-slate-800/60 border-slate-700">
            <CardContent className="p-0">
              {entries.length === 0 ? (
                <p className="text-slate-500 py-12 text-center">No data yet. Start betting!</p>
              ) : (
                <div className="divide-y divide-slate-700">
                  {entries.map((entry, i) => (
                    <div key={entry.id} className={`flex items-center gap-4 px-6 py-4 ${i < 3 ? "bg-indigo-500/5" : ""}`}>
                      <div className="w-8 text-center shrink-0">
                        {medals[i] || <span className="text-slate-500 text-sm font-bold">{i + 1}</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-semibold">{entry.username}</p>
                        <p className="text-slate-400 text-sm">Balance: ${entry.balance.toFixed(2)}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-lg font-bold ${entry.totalWinnings > 0 ? "text-green-400" : "text-slate-400"}`}>
                          ${entry.totalWinnings.toFixed(2)}
                        </p>
                        <p className="text-slate-500 text-xs">total winnings</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/leaderboard")({ component: LeaderboardPage });
