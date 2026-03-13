const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4001";

export interface Market {
  id: number;
  title: string;
  description?: string;
  status: "active" | "resolved" | "archived";
  creator?: string;
  createdAt: string;
  outcomes: MarketOutcome[];
  totalMarketBets: number;
  participantCount: number;
  resolvedOutcomeId?: number | null;
  resolvedOutcomeTitle?: string | null;
}

export interface MarketOutcome {
  id: number;
  title: string;
  odds: number;
  totalBets: number;
}

export interface User {
  id: number;
  username: string;
  email: string;
  balance: number;
  isAdmin: boolean;
  token: string;
  apiKey?: string | null;
}

export interface Bet {
  id: number;
  userId: number;
  marketId: number;
  outcomeId: number;
  amount: number;
  createdAt: string;
  market?: { id: number; title: string; status: string; resolvedOutcomeId?: number | null };
  outcome?: { id: number; title: string };
  won?: boolean;
  currentOdds?: number;
}

export interface PaginatedMarkets {
  markets: Market[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface LeaderboardEntry {
  id: number;
  username: string;
  balance: number;
  totalWinnings: number;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private getAuthHeader(apiKey?: string) {
    if (apiKey) return { Authorization: `ApiKey ${apiKey}` };
    const token = localStorage.getItem("auth_token");
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  }

  private async request(endpoint: string, options: RequestInit = {}): Promise<any> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers = {
      "Content-Type": "application/json",
      ...this.getAuthHeader(),
      ...options.headers,
    };

    const response = await fetch(url, { ...options, headers });
    const data = await response.json();

    if (!response.ok) {
      if (data.errors && Array.isArray(data.errors)) {
        const errorMessage = data.errors.map((e: any) => `${e.field}: ${e.message}`).join(", ");
        throw new Error(errorMessage);
      }
      throw new Error(data.error || `API Error: ${response.status}`);
    }

    return data ?? {};
  }

  async register(username: string, email: string, password: string): Promise<User> {
    return this.request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
  }

  async login(email: string, password: string): Promise<User> {
    return this.request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  }

  async listMarkets(status: string = "active", sort: string = "createdAt", page: number = 1): Promise<PaginatedMarkets> {
    return this.request(`/api/markets?status=${status}&sort=${sort}&page=${page}`);
  }

  async getMarket(id: number): Promise<Market> {
    return this.request(`/api/markets/${id}`);
  }

  async createMarket(title: string, description: string, outcomes: string[]): Promise<Market> {
    return this.request("/api/markets", {
      method: "POST",
      body: JSON.stringify({ title, description, outcomes }),
    });
  }

  async placeBet(marketId: number, outcomeId: number, amount: number): Promise<Bet> {
    return this.request(`/api/markets/${marketId}/bets`, {
      method: "POST",
      body: JSON.stringify({ outcomeId, amount }),
    });
  }

  async resolveMarket(marketId: number, outcomeId: number) {
    return this.request(`/api/markets/${marketId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ outcomeId }),
    });
  }

  async archiveMarket(marketId: number) {
    return this.request(`/api/markets/${marketId}/archive`, {
      method: "POST",
    });
  }

  async getProfile(): Promise<User> {
    return this.request("/api/profile");
  }

  async getUserBets(page: number = 1): Promise<{
    activeBets: Bet[];
    resolvedBets: Bet[];
    totalActive: number;
    totalResolved: number;
    page: number;
    limit: number;
  }> {
    return this.request(`/api/profile/bets?page=${page}`);
  }

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    return this.request("/api/leaderboard");
  }

  async generateApiKey(): Promise<{ apiKey: string }> {
    return this.request("/api/profile/api-key", { method: "POST" });
  }

  async revokeApiKey(): Promise<{ success: boolean }> {
    return this.request("/api/profile/api-key", { method: "DELETE" });
  }

  createSSEConnection(onEvent: (event: string, data: any) => void): EventSource {
    const token = localStorage.getItem("auth_token");
    const es = new EventSource(`${this.baseUrl}/api/sse`);
    es.addEventListener("bet_placed", (e) => onEvent("bet_placed", JSON.parse(e.data)));
    es.addEventListener("market_created", (e) => onEvent("market_created", JSON.parse(e.data)));
    es.addEventListener("market_resolved", (e) => onEvent("market_resolved", JSON.parse(e.data)));
    es.addEventListener("market_archived", (e) => onEvent("market_archived", JSON.parse(e.data)));
    return es;
  }
}

export const api = new ApiClient(API_BASE_URL);
