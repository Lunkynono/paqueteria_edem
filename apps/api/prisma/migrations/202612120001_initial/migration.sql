-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PackageStatus" AS ENUM ('PENDING_ASSOCIATION', 'RECEIVED', 'DELIVERED', 'RETURNED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PinStatus" AS ENUM ('RESERVED', 'ACTIVE', 'CONSUMED', 'REVOKED');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "NoticeStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'FAILED', 'CANCELLED', 'MISSING');

-- CreateTable
CREATE TABLE "Recipient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organization" TEXT NOT NULL,

    CONSTRAINT "Recipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "recipientId" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "address" TEXT NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("recipientId","channel")
);

-- CreateTable
CREATE TABLE "Package" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sticker" TEXT NOT NULL,
    "status" "PackageStatus" NOT NULL DEFAULT 'PENDING_ASSOCIATION',
    "version" INTEGER NOT NULL DEFAULT 1,
    "assignment" INTEGER NOT NULL DEFAULT 0,
    "cycle" INTEGER NOT NULL DEFAULT 1,
    "recipientId" TEXT,
    "issue" TEXT,
    "held" BOOLEAN NOT NULL DEFAULT false,
    "folio" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "deliveredBy" TEXT,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupPin" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "encrypted" TEXT,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "PinStatus" NOT NULL,
    "cycle" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "PickupPin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageEvent" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageIncident" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "PackageIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationOutbox" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "assignment" INTEGER NOT NULL,
    "channel" "Channel" NOT NULL,
    "status" "NoticeStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttempt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Replay" (
    "actor" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "response" JSONB,

    CONSTRAINT "Replay_pkey" PRIMARY KEY ("actor","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Package_folio_key" ON "Package"("folio");

-- CreateIndex
CREATE INDEX "Package_sticker_idx" ON "Package"("sticker");

-- CreateIndex
CREATE INDEX "Package_recipientId_createdAt_idx" ON "Package"("recipientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PickupPin_packageId_fingerprint_key" ON "PickupPin"("packageId", "fingerprint");

-- CreateIndex
CREATE INDEX "PackageEvent_packageId_createdAt_idx" ON "PackageEvent"("packageId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_status_nextAttempt_idx" ON "NotificationOutbox"("status", "nextAttempt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationOutbox_eventId_channel_key" ON "NotificationOutbox"("eventId", "channel");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Recipient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Recipient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupPin" ADD CONSTRAINT "PickupPin_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageEvent" ADD CONSTRAINT "PackageEvent_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageIncident" ADD CONSTRAINT "PackageIncident_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PackageEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX live_pin ON "PickupPin" ("fingerprint") WHERE "status" IN ('RESERVED','ACTIVE');
CREATE UNIQUE INDEX live_package ON "PickupPin" ("packageId") WHERE "status" IN ('RESERVED','ACTIVE');
ALTER TABLE "PickupPin" ADD CONSTRAINT recoverable_only_while_live CHECK (("status" IN ('RESERVED','ACTIVE')) = ("encrypted" IS NOT NULL));
