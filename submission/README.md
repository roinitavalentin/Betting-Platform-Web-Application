# PredictMarket — Submission

## Demo Video / Screenshots

> Screenshots are included in this folder.

## Design Choices

### Architecture
The app follows a clean client/server separation:
- **Backend**: Bun + Elysia (TypeScript), SQLite via Drizzle ORM
- **Frontend**: React 19 + TanStack Router, Tailwind CSS v4, shadcn/ui components

### Features Implemented

**1. Main Dashboard**
- Displays all markets (active/resolved/archived) with outcomes, odds, and total bet pool
- Sorting by creation date, total bets, or participant count
- Filter by status (active / resolved / archived)
- Pagination: 20 markets per page with prev/next navigation
- Real-time updates via Server-Sent Events (SSE) — odds and bet totals update automatically

**2. User Profile Page**
- Shows current balance
- Active bets with live odds
- Resolved bets showing win/loss
- Separate pagination for each list (20 per page)

**3. Market Detail Page**
- SVG donut chart showing bet distribution across outcomes
- Current odds for each outcome with progress bars
- Click to select outcome + enter amount to place bet
- Client-side validation: amount must be positive, must have enough balance
- Real-time odds refresh via SSE

**4. Leaderboard**
- Ranks all users by total winnings (from resolved markets)
- Shows name and total winnings with medals for top 3

**5. Role System + Admin Controls**
- `isAdmin` flag on user. Seed creates `admin / admin123` as admin.
- Admin sees extra controls on market detail page
- Admin can resolve a market (select winning outcome, distribute pool proportionally)
- Admin can archive a market (refund all bets to bettors)

**6. Payout Distribution**
- When resolved: winners' stakes / total winning stakes × total pool = each winner's payout
- Balances updated immediately in the database

**7. User Balance Tracking**
- New users start with $1,000
- Balance deducted on bet placement (checked server-side)
- Balance credited on market resolution (proportional to stake)
- Balance shown in nav and profile

**8. API Key (Bonus)**
- Generate/revoke API keys from profile page
- Use `Authorization: ApiKey YOUR_KEY` header to authenticate
- All bet/market endpoints work with API key auth

### Real-time Updates
Used Server-Sent Events (SSE) at `GET /api/sse`. The server broadcasts events on bet placement, market creation, resolution, and archival. The frontend subscribes on mount and refreshes data automatically.

### Trade-offs / Notes
- SQLite is used for simplicity (no extra infra needed). WAL mode enabled for better concurrent reads.
- Pagination is offset-based (simple, appropriate for this scale).
- The `participantCount` field in the schema is kept for reference but computed dynamically for accuracy.
- Admin is designated at seed time via `isAdmin` flag in DB.

## How to Run

### Prerequisites
- [Bun](https://bun.sh/) runtime installed

### Steps
```bash
# 1. Setup server
cd server
cp .env.example .env       # or create .env with JWT_SECRET and DB_FILE_NAME
bun install
bun src/db/migrate.ts      # create tables
bun src/db/seed.ts reset   # seed with test data

# 2. Start server
bun dev                    # runs on http://localhost:4001

# 3. Setup client (new terminal)
cd ../client
bun install
bun dev                    # runs on http://localhost:3000
```

### Test Credentials
| Username | Email | Password | Role |
|----------|-------|----------|------|
| admin | admin@example.com | admin123 | Admin |
| alice | alice@example.com | password123 | User |
| bob | bob@example.com | password456 | User |
| charlie | charlie@example.com | password789 | User |

### API Usage (Bonus)
```bash
# 1. Login to get token
curl -X POST http://localhost:4001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'

# 2. Generate API key (from profile or via API)
curl -X POST http://localhost:4001/api/profile/api-key \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# 3. Use API key to place bets
curl -X POST http://localhost:4001/api/markets/1/bets \
  -H "Authorization: ApiKey pm_YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"outcomeId": 1, "amount": 50}'

# 4. List markets
curl http://localhost:4001/api/markets?status=active&sort=totalBets&page=1 \
  -H "Authorization: ApiKey pm_YOUR_API_KEY"
```
