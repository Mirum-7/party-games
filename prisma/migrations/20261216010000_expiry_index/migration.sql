-- Prisma cannot express a partial index on the effective start date.
CREATE INDEX "games_expiry_idx"
 ON "games" (COALESCE("lastStartedAt", "createdAt"), "id")
 WHERE "status" IN ('LOBBY', 'FINISHED');
