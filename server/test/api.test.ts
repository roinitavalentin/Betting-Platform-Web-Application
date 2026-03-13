import { describe, it, expect, beforeAll } from "bun:test";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { app } from "../index";
import db from "../src/db";

const BASE = "http://localhost";

// Shared state across tests
let authToken: string;
let adminToken: string;
let userId: number;
let adminId: number;
let marketId: number;
let outcomeId: number;
let outcomeId2: number;
let apiKey: string;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

describe("Auth", () => {
  const username = "testuser";
  const email = "test@example.com";
  const password = "testpass123";

  it("POST /api/auth/register — creates a new user", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      }),
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeDefined();
    expect(data.username).toBe(username);
    expect(data.email).toBe(email);
    expect(data.token).toBeDefined();
    expect(data.balance).toBe(1000);
    expect(data.isAdmin).toBe(false);

    authToken = data.token;
    userId = data.id;
  });

  it("POST /api/auth/register — rejects duplicate user", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      }),
    );
    expect(res.status).toBe(409);
  });

  it("POST /api/auth/register — validates input", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "ab", email: "bad", password: "12" }),
      }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors.length).toBeGreaterThan(0);
  });

  it("POST /api/auth/register — creates an admin user", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "adminuser", email: "admin@test.com", password: "adminpass123" }),
      }),
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    adminToken = data.token;
    adminId = data.id;

    // Manually set is_admin via DB for testing
    await db.run(`UPDATE users SET is_admin = 1 WHERE id = ${adminId}`);
  });

  it("POST /api/auth/login — logs in with valid credentials", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(userId);
    expect(data.token).toBeDefined();
  });

  it("POST /api/auth/login — rejects invalid credentials", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe("Markets", () => {
  it("POST /api/markets — requires auth", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Test market", outcomes: ["Yes", "No"] }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("POST /api/markets — creates a market", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: "Will it rain tomorrow?",
          description: "Weather prediction",
          outcomes: ["Yes", "No"],
        }),
      }),
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeDefined();
    expect(data.title).toBe("Will it rain tomorrow?");
    expect(data.outcomes).toHaveLength(2);

    marketId = data.id;
    outcomeId = data.outcomes[0].id;
    outcomeId2 = data.outcomes[1].id;
  });

  it("POST /api/markets — validates input", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ title: "Hi", outcomes: ["Only one"] }),
      }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors.length).toBeGreaterThan(0);
  });

  it("GET /api/markets — lists markets with pagination", async () => {
    const res = await app.handle(new Request(`${BASE}/api/markets?status=active&page=1`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.markets)).toBe(true);
    expect(data.total).toBeDefined();
    expect(data.page).toBe(1);
    expect(data.totalPages).toBeDefined();
    expect(data.markets[0].outcomes).toBeDefined();
  });

  it("GET /api/markets — supports sorting by totalBets", async () => {
    const res = await app.handle(new Request(`${BASE}/api/markets?sort=totalBets`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.markets)).toBe(true);
  });

  it("GET /api/markets/:id — returns market detail", async () => {
    const res = await app.handle(new Request(`${BASE}/api/markets/${marketId}`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(marketId);
    expect(data.outcomes).toHaveLength(2);
    expect(data.participantCount).toBeDefined();
  });

  it("GET /api/markets/:id — 404 for nonexistent market", async () => {
    const res = await app.handle(new Request(`${BASE}/api/markets/99999`));
    expect(res.status).toBe(404);
  });
});

describe("Bets", () => {
  it("POST /api/markets/:id/bets — requires auth", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outcomeId, amount: 100 }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("POST /api/markets/:id/bets — places a bet and deducts balance", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId, amount: 50 }),
      }),
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.amount).toBe(50);

    // Verify balance was deducted
    const profileRes = await app.handle(
      new Request(`${BASE}/api/profile`, {
        headers: { Authorization: `Bearer ${authToken}` },
      }),
    );
    const profile = await profileRes.json();
    expect(profile.balance).toBe(950);
  });

  it("POST /api/markets/:id/bets — rejects insufficient balance", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId, amount: 99999 }),
      }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Insufficient balance");
  });

  it("POST /api/markets/:id/bets — rejects admin placing bets", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ outcomeId, amount: 10 }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("POST /api/markets/:id/bets — validates amount", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId, amount: -10 }),
      }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors.length).toBeGreaterThan(0);
  });
});

describe("Profile", () => {
  it("GET /api/profile — requires auth", async () => {
    const res = await app.handle(new Request(`${BASE}/api/profile`));
    expect(res.status).toBe(401);
  });

  it("GET /api/profile — returns user info", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/profile`, {
        headers: { Authorization: `Bearer ${authToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.username).toBeDefined();
    expect(data.balance).toBeDefined();
    expect(data.isAdmin).toBe(false);
  });

  it("GET /api/profile/bets — returns active and resolved bets", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/profile/bets`, {
        headers: { Authorization: `Bearer ${authToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.activeBets)).toBe(true);
    expect(Array.isArray(data.resolvedBets)).toBe(true);
    expect(data.totalActive).toBeGreaterThan(0);
    expect(data.activeBets[0].currentOdds).toBeDefined();
  });

  it("POST /api/profile/api-key — generates an API key", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/profile/api-key`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.apiKey).toBeDefined();
    expect(data.apiKey.startsWith("pm_")).toBe(true);
    apiKey = data.apiKey;
  });

  it("API key auth — works for authenticated requests", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/profile`, {
        headers: { Authorization: `ApiKey ${apiKey}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.username).toBeDefined();
  });

  it("DELETE /api/profile/api-key — revokes the API key", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/profile/api-key`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    // Verify key no longer works
    const profileRes = await app.handle(
      new Request(`${BASE}/api/profile`, {
        headers: { Authorization: `ApiKey ${apiKey}` },
      }),
    );
    expect(profileRes.status).toBe(401);
  });
});

describe("Admin — Resolve & Archive", () => {
  it("POST /api/markets/:id/resolve — requires admin", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/resolve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("POST /api/markets/:id/resolve — admin resolves market and distributes winnings", async () => {
    // Place another bet on outcomeId2 so there's a losing side
    await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId: outcomeId2, amount: 50 }),
      }),
    );

    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/resolve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ outcomeId }),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.resolvedOutcomeId).toBe(outcomeId);

    // Verify market is now resolved
    const marketRes = await app.handle(new Request(`${BASE}/api/markets/${marketId}`));
    const market = await marketRes.json();
    expect(market.status).toBe("resolved");
    expect(market.resolvedOutcomeId).toBe(outcomeId);
  });

  it("POST /api/markets/:id/resolve — cannot resolve already resolved market", async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${marketId}/resolve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ outcomeId }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("POST /api/markets/:id/archive — admin archives active market and refunds bets", async () => {
    // Create a fresh market to archive
    const createRes = await app.handle(
      new Request(`${BASE}/api/markets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: "Market to archive",
          outcomes: ["Yes", "No"],
        }),
      }),
    );
    const newMarket = await createRes.json();
    const newOutcomeId = newMarket.outcomes[0].id;

    // Place a bet
    await app.handle(
      new Request(`${BASE}/api/markets/${newMarket.id}/bets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ outcomeId: newOutcomeId, amount: 100 }),
      }),
    );

    const balanceBefore = (await (await app.handle(
      new Request(`${BASE}/api/profile`, { headers: { Authorization: `Bearer ${authToken}` } })
    )).json()).balance;

    // Archive
    const res = await app.handle(
      new Request(`${BASE}/api/markets/${newMarket.id}/archive`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.refundedBets).toBe(1);

    // Verify balance was refunded
    const balanceAfter = (await (await app.handle(
      new Request(`${BASE}/api/profile`, { headers: { Authorization: `Bearer ${authToken}` } })
    )).json()).balance;
    expect(balanceAfter).toBe(balanceBefore + 100);
  });
});

describe("Leaderboard", () => {
  it("GET /api/leaderboard — returns ranked users", async () => {
    const res = await app.handle(new Request(`${BASE}/api/leaderboard`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data[0].username).toBeDefined();
    expect(data[0].totalWinnings).toBeDefined();
    expect(data[0].balance).toBeDefined();
    // Should be sorted descending by totalWinnings
    if (data.length > 1) {
      expect(data[0].totalWinnings).toBeGreaterThanOrEqual(data[1].totalWinnings);
    }
  });
});

describe("Error handling", () => {
  it("returns 404 JSON for unknown routes", async () => {
    const res = await app.handle(new Request(`${BASE}/nonexistent`));
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe("Not found");
  });
});
