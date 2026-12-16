BEGIN;
ALTER TABLE "games" ADD COLUMN "lastStartedAt" TIMESTAMP(3);

-- До миграции сброс раунда стирал startedAt. Даём таким комнатам полные семь суток.
UPDATE "games" SET "lastStartedAt" = COALESCE("startedAt", CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
COMMIT;
