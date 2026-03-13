import { Market } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { useState } from "react";

interface MarketCardProps {
  market: Market;
  onUpdate?: () => void;
}

export function MarketCard({ market, onUpdate }: MarketCardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);

  const statusColor = {
    active: "default",
    resolved: "secondary",
    archived: "outline",
  } as const;

  const totalBets = market.totalMarketBets;

  return (
    <Card className="bg-slate-800/60 border-slate-700 hover:border-indigo-500/50 transition-all hover:shadow-lg hover:shadow-indigo-500/10 flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-white text-lg leading-tight line-clamp-2">{market.title}</CardTitle>
            <CardDescription className="text-slate-500 text-xs mt-1">
              by {market.creator || "Unknown"} · {market.participantCount} participants
            </CardDescription>
          </div>
          <Badge variant={statusColor[market.status]} className="shrink-0 capitalize">{market.status}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 flex-1 flex flex-col">
        {/* Outcomes */}
        <div className="space-y-1.5 flex-1">
          {market.outcomes.map((outcome) => (
            <div key={outcome.id} className="flex items-center justify-between bg-slate-900/60 px-3 py-2 rounded-md">
              <div className="flex items-center gap-2 min-w-0">
                {market.status === "resolved" && market.resolvedOutcomeId === outcome.id && (
                  <span className="text-green-400 text-xs shrink-0">✓ Won</span>
                )}
                <p className="text-sm text-slate-300 truncate">{outcome.title}</p>
              </div>
              <div className="text-right shrink-0 ml-2">
                <p className="text-base font-bold text-indigo-400">{outcome.odds}%</p>
              </div>
            </div>
          ))}
        </div>

        {/* Stats */}
        <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-700 pt-2">
          <span>Pool: <span className="text-slate-300 font-medium">${totalBets.toFixed(2)}</span></span>
          {market.status === "resolved" && market.resolvedOutcomeTitle && (
            <span className="text-green-400">Winner: {market.resolvedOutcomeTitle}</span>
          )}
        </div>

        <Button
          className="w-full"
          size="sm"
          onClick={() => navigate({ to: `/markets/${market.id}` })}
        >
          {market.status === "active" ? "Place Bet" : "View Details"}
        </Button>
      </CardContent>
    </Card>
  );
}
