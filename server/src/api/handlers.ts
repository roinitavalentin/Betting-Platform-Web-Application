import { eq, and, desc, asc, sql, ne, inArray } from "drizzle-orm";
import db from "../db";
import { usersTable, marketsTable, marketOutcomesTable, betsTable } from "../db/schema";
import { hashPassword, verifyPassword, type AuthTokenPayload } from "../lib/auth";
import {
  validateRegistration,
  validateLogin,
  validateMarketCreation,
  validateBet,
} from "../lib/validation";

type JwtSigner = {
  sign: (payload: AuthTokenPayload) => Promise<string>;
};

// SSE subscribers for real-time updates
const sseClients = new Set<(data: string) => void>();

export function broadcastUpdate(event: string, data: unknown) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const send of sseClients) {
    try { send(message); } catch { sseClients.delete(send); }
  }
}

// ---- Auth ----

export async function handleRegister({
  body, jwt, set,
}: {
  body: { username: string; email: string; password: string };
  jwt: JwtSigner;
  set: { status: number };
}) {
  const { username, email, password } = body;
  const errors = validateRegistration(username, email, password);
  if (errors.length > 0) { set.status = 400; return { errors }; }

  const existingUser = await db.query.usersTable.findFirst({
    where: (users, { or, eq }) => or(eq(users.email, email), eq(users.username, username)),
  });

  if (existingUser) {
    set.status = 409;
    return { errors: [{ field: "email", message: "User already exists" }] };
  }

  const passwordHash = await hashPassword(password);
  const newUser = await db.insert(usersTable).values({ username, email, passwordHash }).returning();
  const token = await jwt.sign({ userId: newUser[0].id });

  set.status = 201;
  return {
    id: newUser[0].id,
    username: newUser[0].username,
    email: newUser[0].email,
    balance: newUser[0].balance,
    isAdmin: newUser[0].isAdmin,
    token,
  };
}

export async function handleLogin({
  body, jwt, set,
}: {
  body: { email: string; password: string };
  jwt: JwtSigner;
  set: { status: number };
}) {
  const { email, password } = body;
  const errors = validateLogin(email, password);
  if (errors.length > 0) { set.status = 400; return { errors }; }

  const user = await db.query.usersTable.findFirst({ where: eq(usersTable.email, email) });

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    set.status = 401;
    return { error: "Invalid email or password" };
  }

  const token = await jwt.sign({ userId: user.id });
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    balance: user.balance,
    isAdmin: user.isAdmin,
    token,
  };
}

// ---- Markets ----

async function enrichMarket(market: typeof marketsTable.$inferSelect & {
  creator?: { username: string } | null;
  outcomes: Array<typeof marketOutcomesTable.$inferSelect>;
  resolvedOutcome?: typeof marketOutcomesTable.$inferSelect | null;
}) {
  const betsPerOutcome = await Promise.all(
    market.outcomes.map(async (outcome) => {
      const totalBets = await db.select().from(betsTable).where(eq(betsTable.outcomeId, outcome.id));
      const totalAmount = totalBets.reduce((sum, bet) => sum + bet.amount, 0);
      return { outcomeId: outcome.id, totalBets: totalAmount, betCount: totalBets.length };
    }),
  );

  // Count unique participants
  const participantRows = await db
    .selectDistinct({ userId: betsTable.userId })
    .from(betsTable)
    .where(eq(betsTable.marketId, market.id));
  const participantCount = participantRows.length;

  const totalMarketBets = betsPerOutcome.reduce((sum, b) => sum + b.totalBets, 0);

  return {
    id: market.id,
    title: market.title,
    description: market.description,
    status: market.status,
    creator: market.creator?.username,
    createdAt: market.createdAt,
    resolvedOutcomeId: market.resolvedOutcomeId,
    resolvedOutcomeTitle: market.resolvedOutcome?.title ?? null,
    outcomes: market.outcomes.map((outcome) => {
      const ob = betsPerOutcome.find((b) => b.outcomeId === outcome.id);
      const outcomeBets = ob?.totalBets ?? 0;
      const odds = totalMarketBets > 0 ? Number(((outcomeBets / totalMarketBets) * 100).toFixed(2)) : 0;
      return { id: outcome.id, title: outcome.title, odds, totalBets: outcomeBets };
    }),
    totalMarketBets,
    participantCount,
  };
}

export async function handleListMarkets({
  query,
}: {
  query: { status?: string; sort?: string; page?: string };
}) {
  const statusFilter = query.status || "active";
  const sort = query.sort || "createdAt";
  const page = Math.max(1, parseInt(query.page || "1", 10));
  const limit = 20;
  const offset = (page - 1) * limit;

  // Get total count
  const countResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(marketsTable)
    .where(eq(marketsTable.status, statusFilter));
  const total = countResult[0].count;

  let orderBy;
  if (sort === "totalBets") {
    // We'll sort after enrichment
    orderBy = desc(marketsTable.createdAt);
  } else if (sort === "participants") {
    orderBy = desc(marketsTable.createdAt);
  } else {
    orderBy = desc(marketsTable.createdAt);
  }

  const markets = await db.query.marketsTable.findMany({
    where: eq(marketsTable.status, statusFilter),
    with: {
      creator: { columns: { username: true } },
      outcomes: { orderBy: (outcomes, { asc }) => asc(outcomes.position) },
      resolvedOutcome: true,
    },
    limit,
    offset,
    orderBy,
  });

  const enriched = await Promise.all(markets.map(enrichMarket));

  // Sort enriched results if needed
  if (sort === "totalBets") {
    enriched.sort((a, b) => b.totalMarketBets - a.totalMarketBets);
  } else if (sort === "participants") {
    enriched.sort((a, b) => b.participantCount - a.participantCount);
  }

  return { markets: enriched, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function handleGetMarket({ params, set }: { params: { id: number }; set: { status: number } }) {
  const market = await db.query.marketsTable.findFirst({
    where: eq(marketsTable.id, params.id),
    with: {
      creator: { columns: { username: true } },
      outcomes: { orderBy: (outcomes, { asc }) => asc(outcomes.position) },
      resolvedOutcome: true,
    },
  });

  if (!market) { set.status = 404; return { error: "Market not found" }; }
  return enrichMarket(market);
}

export async function handleCreateMarket({
  body, set, user,
}: {
  body: { title: string; description?: string; outcomes: string[] };
  set: { status: number };
  user: typeof usersTable.$inferSelect;
}) {
  const { title, description, outcomes } = body;
  const errors = validateMarketCreation(title, description || "", outcomes);
  if (errors.length > 0) { set.status = 400; return { errors }; }

  const market = await db.insert(marketsTable).values({
    title, description: description || null, createdBy: user.id,
  }).returning();

  const outcomeIds = await db.insert(marketOutcomesTable).values(
    outcomes.map((title: string, index: number) => ({ marketId: market[0].id, title, position: index })),
  ).returning();

  set.status = 201;
  const result = { id: market[0].id, title: market[0].title, description: market[0].description, status: market[0].status, outcomes: outcomeIds };
  broadcastUpdate("market_created", result);
  return result;
}

export async function handlePlaceBet({
  params, body, set, user,
}: {
  params: { id: number };
  body: { outcomeId: number; amount: number };
  set: { status: number };
  user: typeof usersTable.$inferSelect;
}) {
  const marketId = params.id;
  const { outcomeId, amount } = body;
  const errors = validateBet(amount);
  if (errors.length > 0) { set.status = 400; return { errors }; }

  if (user.isAdmin) {
    set.status = 403;
    return { error: "Admins cannot place bets to avoid conflicts of interest" };
  }

  const market = await db.query.marketsTable.findFirst({ where: eq(marketsTable.id, marketId) });
  if (!market) { set.status = 404; return { error: "Market not found" }; }
  if (market.status !== "active") { set.status = 400; return { error: "Market is not active" }; }

  const outcome = await db.query.marketOutcomesTable.findFirst({
    where: and(eq(marketOutcomesTable.id, outcomeId), eq(marketOutcomesTable.marketId, marketId)),
  });
  if (!outcome) { set.status = 404; return { error: "Outcome not found" }; }

  // Check balance
  const freshUser = await db.query.usersTable.findFirst({ where: eq(usersTable.id, user.id) });
  if (!freshUser || freshUser.balance < amount) {
    set.status = 400;
    return { error: "Insufficient balance" };
  }

  // Deduct balance
  await db.update(usersTable)
    .set({ balance: freshUser.balance - amount })
    .where(eq(usersTable.id, user.id));

  const bet = await db.insert(betsTable).values({
    userId: user.id, marketId, outcomeId, amount: Number(amount),
  }).returning();

  // Broadcast update
  broadcastUpdate("bet_placed", { marketId, outcomeId, amount });

  set.status = 201;
  return { id: bet[0].id, userId: bet[0].userId, marketId: bet[0].marketId, outcomeId: bet[0].outcomeId, amount: bet[0].amount };
}

// ---- Admin: Resolve Market ----

export async function handleResolveMarket({
  params, body, set, user,
}: {
  params: { id: number };
  body: { outcomeId: number };
  set: { status: number };
  user: typeof usersTable.$inferSelect;
}) {
  if (!user.isAdmin) { set.status = 403; return { error: "Admin access required" }; }

  const market = await db.query.marketsTable.findFirst({
    where: eq(marketsTable.id, params.id),
    with: { outcomes: true },
  });
  if (!market) { set.status = 404; return { error: "Market not found" }; }
  if (market.status !== "active") { set.status = 400; return { error: "Market is already resolved or archived" }; }

  const winningOutcome = market.outcomes.find((o) => o.id === body.outcomeId);
  if (!winningOutcome) { set.status = 400; return { error: "Outcome not found in this market" }; }

  // Get all bets
  const allBets = await db.select().from(betsTable).where(eq(betsTable.marketId, params.id));
  const totalPool = allBets.reduce((sum, b) => sum + b.amount, 0);

  // Find winning bets
  const winningBets = allBets.filter((b) => b.outcomeId === body.outcomeId);
  const winningTotal = winningBets.reduce((sum, b) => sum + b.amount, 0);

  // Distribute proportionally
  if (winningTotal > 0) {
    for (const bet of winningBets) {
      const winnings = (bet.amount / winningTotal) * totalPool;
      const bettor = await db.query.usersTable.findFirst({ where: eq(usersTable.id, bet.userId) });
      if (bettor) {
        await db.update(usersTable)
          .set({ balance: bettor.balance + winnings })
          .where(eq(usersTable.id, bet.userId));
      }
    }
  }

  // Mark resolved
  await db.update(marketsTable)
    .set({ status: "resolved", resolvedOutcomeId: body.outcomeId })
    .where(eq(marketsTable.id, params.id));

  broadcastUpdate("market_resolved", { marketId: params.id, outcomeId: body.outcomeId });
  return { success: true, marketId: params.id, resolvedOutcomeId: body.outcomeId, totalPool, winnersCount: winningBets.length };
}

// ---- Admin: Archive Market ----

export async function handleArchiveMarket({
  params, set, user,
}: {
  params: { id: number };
  set: { status: number };
  user: typeof usersTable.$inferSelect;
}) {
  if (!user.isAdmin) { set.status = 403; return { error: "Admin access required" }; }

  const market = await db.query.marketsTable.findFirst({ where: eq(marketsTable.id, params.id) });
  if (!market) { set.status = 404; return { error: "Market not found" }; }
  if (market.status !== "active") { set.status = 400; return { error: "Only active markets can be archived" }; }

  // Refund all bets
  const allBets = await db.select().from(betsTable).where(eq(betsTable.marketId, params.id));
  for (const bet of allBets) {
    const bettor = await db.query.usersTable.findFirst({ where: eq(usersTable.id, bet.userId) });
    if (bettor) {
      await db.update(usersTable).set({ balance: bettor.balance + bet.amount }).where(eq(usersTable.id, bet.userId));
    }
  }

  await db.update(marketsTable).set({ status: "archived" }).where(eq(marketsTable.id, params.id));
  broadcastUpdate("market_archived", { marketId: params.id });
  return { success: true, marketId: params.id, refundedBets: allBets.length };
}

// ---- User Profile ----

export async function handleGetProfile({
  user, set,
}: {
  user: typeof usersTable.$inferSelect;
  set: { status: number };
}) {
  if (!user) { set.status = 401; return { error: "Unauthorized" }; }
  const fresh = await db.query.usersTable.findFirst({ where: eq(usersTable.id, user.id) });
  return {
    id: fresh!.id,
    username: fresh!.username,
    email: fresh!.email,
    balance: fresh!.balance,
    isAdmin: fresh!.isAdmin,
    apiKey: fresh!.apiKey,
  };
}

export async function handleGetUserBets({
  user, query, set,
}: {
  user: typeof usersTable.$inferSelect;
  query: { type?: string; page?: string };
  set: { status: number };
}) {
  if (!user) { set.status = 401; return { error: "Unauthorized" }; }
  const page = Math.max(1, parseInt(query.page || "1", 10));
  const limit = 20;
  const offset = (page - 1) * limit;

  const bets = await db.query.betsTable.findMany({
    where: eq(betsTable.userId, user.id),
    with: {
      market: { columns: { id: true, title: true, status: true, resolvedOutcomeId: true } },
      outcome: { columns: { id: true, title: true } },
    },
    orderBy: desc(betsTable.createdAt),
  });

  const activeBets = bets.filter((b) => b.market.status === "active");
  const resolvedBets = bets.filter((b) => b.market.status === "resolved");

  // Enrich active bets with current odds
  const enrichedActive = await Promise.all(
    activeBets.map(async (bet) => {
      const allMarketBets = await db.select().from(betsTable).where(eq(betsTable.marketId, bet.marketId));
      const totalMarket = allMarketBets.reduce((s, b) => s + b.amount, 0);
      const outcomeBets = allMarketBets.filter((b) => b.outcomeId === bet.outcomeId).reduce((s, b) => s + b.amount, 0);
      const odds = totalMarket > 0 ? Number(((outcomeBets / totalMarket) * 100).toFixed(2)) : 0;
      return { ...bet, currentOdds: odds };
    }),
  );

  const totalActive = activeBets.length;
  const totalResolved = resolvedBets.length;

  return {
    activeBets: enrichedActive.slice(offset, offset + limit),
    resolvedBets: resolvedBets.map((b) => ({
      ...b,
      won: b.market.resolvedOutcomeId === b.outcomeId,
    })).slice(offset, offset + limit),
    totalActive,
    totalResolved,
    page,
    limit,
  };
}

// ---- Leaderboard ----

export async function handleLeaderboard() {
  // Calculate winnings per user: sum of bets on winning outcomes in resolved markets
  const users = await db.query.usersTable.findMany({
    columns: { id: true, username: true, balance: true },
  });

  const leaderboard = await Promise.all(
    users.map(async (user) => {
      // Total winnings = current balance - starting balance + total bet amount lost
      // Simpler: sum all bets, sum returned amounts from resolved markets
      const allBets = await db.query.betsTable.findMany({
        where: eq(betsTable.userId, user.id),
        with: { market: { columns: { status: true, resolvedOutcomeId: true } } },
      });

      const totalWagered = allBets.reduce((s, b) => s + b.amount, 0);
      const wonBets = allBets.filter(
        (b) => b.market.status === "resolved" && b.market.resolvedOutcomeId === b.outcomeId,
      );

      // For won bets, calculate actual payout
      let totalWinnings = 0;
      const marketGroups = new Map<number, typeof allBets>();
      for (const bet of allBets) {
        if (!marketGroups.has(bet.marketId)) marketGroups.set(bet.marketId, []);
        marketGroups.get(bet.marketId)!.push(bet);
      }

      for (const [marketId, marketBets] of marketGroups) {
        const market = marketBets[0].market;
        if (market.status !== "resolved" || !market.resolvedOutcomeId) continue;
        const userMarketBets = marketBets;
        // Get all bets in that market
        const allMarketBets = await db.select().from(betsTable).where(eq(betsTable.marketId, marketId));
        const totalPool = allMarketBets.reduce((s, b) => s + b.amount, 0);
        const winningTotal = allMarketBets.filter((b) => b.outcomeId === market.resolvedOutcomeId).reduce((s, b) => s + b.amount, 0);

        for (const bet of userMarketBets) {
          if (bet.outcomeId === market.resolvedOutcomeId && winningTotal > 0) {
            totalWinnings += (bet.amount / winningTotal) * totalPool;
          }
        }
      }

      return { id: user.id, username: user.username, balance: user.balance, totalWinnings: Math.round(totalWinnings * 100) / 100 };
    }),
  );

  return leaderboard.sort((a, b) => b.totalWinnings - a.totalWinnings);
}

// ---- API Key management ----

export async function handleGenerateApiKey({ user, set }: { user: typeof usersTable.$inferSelect; set: { status: number } }) {
  if (!user) { set.status = 401; return { error: "Unauthorized" }; }
  const apiKey = `pm_${crypto.randomUUID().replace(/-/g, "")}`;
  await db.update(usersTable).set({ apiKey }).where(eq(usersTable.id, user.id));
  return { apiKey };
}

export async function handleRevokeApiKey({ user, set }: { user: typeof usersTable.$inferSelect; set: { status: number } }) {
  if (!user) { set.status = 401; return { error: "Unauthorized" }; }
  await db.update(usersTable).set({ apiKey: null }).where(eq(usersTable.id, user.id));
  return { success: true };
}

// ---- SSE ----

export function handleSSE({ set }: { set: { headers: Record<string, string>; status: number } }) {
  set.headers["Content-Type"] = "text/event-stream";
  set.headers["Cache-Control"] = "no-cache";
  set.headers["Connection"] = "keep-alive";

  return new ReadableStream({
    start(controller) {
      const send = (data: string) => {
        controller.enqueue(new TextEncoder().encode(data));
      };
      sseClients.add(send);
      // Send initial ping
      send(": connected\n\n");

      // Heartbeat
      const interval = setInterval(() => {
        try { send(": ping\n\n"); } catch { clearInterval(interval); sseClients.delete(send); }
      }, 15000);

      return () => {
        clearInterval(interval);
        sseClients.delete(send);
      };
    },
  });
}
