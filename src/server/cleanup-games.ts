import { cleanupGames } from "./core/games/cleanup";
import { prisma } from "./db";
import { getGameDefinition } from "./games/registry";

const args = Bun.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--dry-run")) {
  console.error("Usage: cleanup-games [--dry-run]");
  process.exitCode = 1;
} else if (!process.env.DATABASE_URL?.trim()) {
  console.error("DATABASE_URL required");
  process.exitCode = 1;
} else {
  try {
    const dryRun = args.includes("--dry-run");
    const totals = await cleanupGames({ resolveDefinition: getGameDefinition, dryRun });
    console.log(JSON.stringify({ dryRun, ...totals }));
  } catch {
    console.error("Game cleanup failed");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
