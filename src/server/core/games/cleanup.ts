import type { GameType } from "@/generated/prisma/client";
import { Prisma, prisma } from "@/server/db";
import { assertNoGameRecords } from "@/server/core/players/service";

import type { GameDefinition } from "./types";

const batchSize = 100;
const retentionMs = 7 * 24 * 60 * 60 * 1000;

export async function cleanupGames(input: {
  resolveDefinition: (type: GameType) => GameDefinition;
  dryRun: boolean;
  now?: Date;
}) {
  const cutoff = new Date((input.now ?? new Date()).getTime() - retentionMs);
  const expired = Prisma.sql`"status" IN ('LOBBY', 'FINISHED')
    AND COALESCE("lastStartedAt", "createdAt") <= ${cutoff}::timestamp`;
  const totals = { candidates: 0, deleted: 0, skipped: 0 };
  let cursor: string | undefined;
  while (true) {
    // Курсор по UUID продолжает работать после удаления предыдущей страницы.
    const rows: { id: string }[] = await prisma.$queryRaw`
      SELECT "id" FROM "games" WHERE ${expired}
      ${cursor ? Prisma.sql`AND "id" > ${cursor}::uuid` : Prisma.empty}
      ORDER BY "id" LIMIT ${batchSize}`;
    totals.candidates += rows.length;
    if (!input.dryRun) {
      for (const { id } of rows) {
        const deleted = await prisma.$transaction(async (tx) => {
          // PostgreSQL повторно проверяет WHERE после ожидания конкурентной записи.
          const [game] = await tx.$queryRaw<{ type: GameType; status: string }[]>`
            SELECT "type", "status" FROM "games"
            WHERE "id" = ${id}::uuid AND ${expired} FOR UPDATE`;
          if (!game) return false;

          if (game.status === "FINISHED") {
            await input.resolveDefinition(game.type).resetAttempt(tx, id);
          }
          await assertNoGameRecords(tx, id);
          await tx.game.update({ where: { id }, data: { hostPlayerId: null } });
          await tx.game.delete({ where: { id } });
          return true;
        });
        if (deleted) totals.deleted++;
        else totals.skipped++;
      }
    }
    if (rows.length < batchSize) return totals;
    cursor = rows[rows.length - 1]!.id;
  }
}
