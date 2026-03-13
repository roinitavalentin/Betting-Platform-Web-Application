import { Elysia, t } from "elysia";
import { authMiddleware } from "../middleware/auth.middleware";
import {
  handleCreateMarket,
  handleListMarkets,
  handleGetMarket,
  handlePlaceBet,
  handleResolveMarket,
  handleArchiveMarket,
  handleGetUserBets,
  handleGetProfile,
  handleLeaderboard,
  handleGenerateApiKey,
  handleRevokeApiKey,
  handleSSE,
} from "./handlers";

export const marketRoutes = new Elysia({ prefix: "/api" })
  .use(authMiddleware)
  .get("/markets", handleListMarkets, {
    query: t.Object({
      status: t.Optional(t.String()),
      sort: t.Optional(t.String()),
      page: t.Optional(t.String()),
    }),
  })
  .get("/markets/:id", handleGetMarket, {
    params: t.Object({ id: t.Numeric() }),
  })
  .get("/leaderboard", handleLeaderboard)
  .get("/sse", handleSSE)
  .guard(
    {
      beforeHandle({ user, set }: any) {
        if (!user) {
          set.status = 401;
          return { error: "Unauthorized" };
        }
      },
    },
    (app) =>
      app
        .post("/markets", handleCreateMarket, {
          body: t.Object({
            title: t.String(),
            description: t.Optional(t.String()),
            outcomes: t.Array(t.String()),
          }),
        })
        .post("/markets/:id/bets", handlePlaceBet, {
          params: t.Object({ id: t.Numeric() }),
          body: t.Object({ outcomeId: t.Number(), amount: t.Number() }),
        })
        .post("/markets/:id/resolve", handleResolveMarket, {
          params: t.Object({ id: t.Numeric() }),
          body: t.Object({ outcomeId: t.Number() }),
        })
        .post("/markets/:id/archive", handleArchiveMarket, {
          params: t.Object({ id: t.Numeric() }),
        })
        .get("/profile", handleGetProfile)
        .get("/profile/bets", handleGetUserBets, {
          query: t.Object({
            type: t.Optional(t.String()),
            page: t.Optional(t.String()),
          }),
        })
        .post("/profile/api-key", handleGenerateApiKey)
        .delete("/profile/api-key", handleRevokeApiKey),
  );
