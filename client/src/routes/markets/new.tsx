import { useForm } from "@tanstack/react-form";
import { useNavigate, createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

function CreateMarketPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!isAuthenticated) { navigate({ to: "/auth/login" }); return null; }

  const form = useForm({
    defaultValues: { title: "", description: "", outcomes: ["", ""] },
    onSubmit: async (formData) => {
      const values = formData.value;
      if (!values.title.trim()) { setError("Market title is required"); return; }
      const validOutcomes = values.outcomes.filter((o) => o.trim());
      if (validOutcomes.length < 2) { setError("At least 2 outcomes are required"); return; }
      try {
        setIsLoading(true);
        setError(null);
        const market = await api.createMarket(values.title, values.description, validOutcomes);
        navigate({ to: `/markets/${market.id}` });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to create market");
      } finally {
        setIsLoading(false);
      }
    },
  });

  return (
    <div className="min-h-screen bg-slate-900">
      <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-white hover:text-indigo-400">← Markets</Link>
          <span className="text-slate-400 text-sm">💰 ${user?.balance?.toFixed(2)}</span>
        </div>
      </nav>
      <div className="max-w-2xl mx-auto px-4 py-8">
        <Card className="bg-slate-800/60 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white text-2xl">Create a Market</CardTitle>
            <CardDescription className="text-slate-400">Set up a new prediction market with possible outcomes</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => { e.preventDefault(); form.handleSubmit(); }} className="space-y-6">
              <form.Field name="title">
                {(field) => (
                  <div className="space-y-2">
                    <Label className="text-slate-300">Market Title</Label>
                    <Input
                      type="text"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                      placeholder="e.g., Will Bitcoin reach $100k by end of 2025?"
                      disabled={isLoading}
                      className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500"
                    />
                  </div>
                )}
              </form.Field>
              <form.Field name="description">
                {(field) => (
                  <div className="space-y-2">
                    <Label className="text-slate-300">Description (Optional)</Label>
                    <Textarea
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                      placeholder="Provide more context about this market..."
                      disabled={isLoading}
                      rows={3}
                      className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500"
                    />
                  </div>
                )}
              </form.Field>
              <div className="space-y-3">
                <Label className="text-slate-300">Outcomes (minimum 2)</Label>
                <form.Field name="outcomes">
                  {(field) => (
                    <div className="space-y-2">
                      {field.state.value.map((outcome, index) => (
                        <div key={index} className="flex gap-2">
                          <Input
                            type="text"
                            value={outcome}
                            onChange={(e) => {
                              const newOutcomes = [...field.state.value];
                              newOutcomes[index] = e.target.value;
                              field.handleChange(newOutcomes);
                            }}
                            placeholder={`Outcome ${index + 1}`}
                            disabled={isLoading}
                            className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500"
                          />
                          {field.state.value.length > 2 && (
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={() => {
                                const newOutcomes = field.state.value.filter((_, i) => i !== index);
                                field.handleChange(newOutcomes);
                              }}
                            >✕</Button>
                          )}
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => field.handleChange([...field.state.value, ""])}
                        disabled={isLoading}
                        className="w-full border-dashed"
                      >+ Add Outcome</Button>
                    </div>
                  )}
                </form.Field>
              </div>
              {error && (
                <div className="rounded-md bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">{error}</div>
              )}
              <div className="flex gap-3">
                <Button type="submit" className="flex-1" disabled={isLoading}>
                  {isLoading ? "Creating..." : "Create Market"}
                </Button>
                <Button type="button" variant="outline" onClick={() => navigate({ to: "/" })} disabled={isLoading}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/markets/new")({ component: CreateMarketPage });
