import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { hashPassword } from "../lib/auth";

const db = drizzle(new Database(process.env.DB_FILE_NAME || "database.sqlite"), { schema });

const USERS = [
  { username: "admin", email: "admin@example.com", password: "admin123", isAdmin: true, balance: 10000 },
  { username: "alice", email: "alice@example.com", password: "password123", isAdmin: false, balance: 1000 },
  { username: "bob", email: "bob@example.com", password: "password456", isAdmin: false, balance: 1000 },
  { username: "charlie", email: "charlie@example.com", password: "password789", isAdmin: false, balance: 1000 },
];

const MARKETS = [
  {
    title: "Will Bitcoin reach $100k by end of 2025?",
    description: "Bitcoin price prediction for the end of the year",
    outcomes: ["Yes", "No"],
  },
  {
    title: "Will it rain tomorrow in NYC?",
    description: "Weather prediction for New York City",
    outcomes: ["Yes", "No", "Maybe"],
  },
  {
    title: "Who will win the 2024 US Presidential Election?",
    description: "Political prediction market",
    outcomes: ["Candidate A", "Candidate B", "Other"],
  },
];

async function deleteAllData() {
  console.log("🗑️  Deleting all data...");
  await db.delete(schema.betsTable);
  await db.delete(schema.marketOutcomesTable);
  await db.delete(schema.marketsTable);
  await db.delete(schema.usersTable);
  console.log("✅ All data deleted\n");
}

async function seedDatabase() {
  console.log("🌱 Seeding database...\n");
  const createdUsers: Array<{ id: number; username: string; email: string; password: string }> = [];

  for (const user of USERS) {
    const passwordHash = await hashPassword(user.password);
    const created = await db.insert(schema.usersTable).values({
      username: user.username, email: user.email, passwordHash,
      balance: user.balance, isAdmin: user.isAdmin,
    }).returning();
    createdUsers.push({ id: created[0].id, username: user.username, email: user.email, password: user.password });
    console.log(`  ✓ Created user: ${user.username} (${user.isAdmin ? "ADMIN" : "user"})`);
  }

  for (let i = 0; i < MARKETS.length; i++) {
    const marketData = MARKETS[i];
    const createdBy = createdUsers[(i % (createdUsers.length - 1)) + 1].id; // skip admin
    const market = await db.insert(schema.marketsTable).values({
      title: marketData.title, description: marketData.description, createdBy,
    }).returning();
    console.log(`  ✓ Created market: "${marketData.title}"`);
    for (let j = 0; j < marketData.outcomes.length; j++) {
      await db.insert(schema.marketOutcomesTable).values({
        marketId: market[0].id, title: marketData.outcomes[j], position: j,
      });
    }
  }

  console.log("\n✅ SEEDING COMPLETE!");
  console.log("\n🔑 TEST CREDENTIALS:");
  for (const user of createdUsers) {
    console.log(`  ${user.username} / ${user.password}`);
  }
}

async function main() {
  const command = process.argv[2];
  if (command === "reset") { await deleteAllData(); await seedDatabase(); }
  else if (command === "seed") { await seedDatabase(); }
  else if (command === "delete") { await deleteAllData(); }
  else { console.log("Usage: bun src/db/seed.ts [seed|reset|delete]"); }
}

main().catch(console.error);
