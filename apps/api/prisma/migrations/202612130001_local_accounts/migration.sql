CREATE TYPE "AccountRole" AS ENUM ('OWNER', 'RECEPTION', 'SUPERVISOR', 'ADMIN');
CREATE TABLE "Account" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "role" "AccountRole" NOT NULL,
  "passwordHash" TEXT NOT NULL CHECK (length("passwordHash") = 161),
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "recipientId" TEXT UNIQUE REFERENCES "Recipient" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT owner_matches_recipient CHECK (
    ("role" = 'OWNER' AND "recipientId" IS NOT NULL AND "id" = "recipientId")
    OR ("role" <> 'OWNER' AND "recipientId" IS NULL)
  )
);
CREATE TABLE "Session" (
  "tokenHash" TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Session_expiresAt_idx" ON "Session" ("expiresAt");
ALTER TABLE "NotificationOutbox" ADD COLUMN "lastError" TEXT;
CREATE TABLE "DemoChannel" (
  "channel" "Channel" PRIMARY KEY,
  "paused" BOOLEAN NOT NULL DEFAULT false,
  "failNext" BOOLEAN NOT NULL DEFAULT false
);
