ALTER TABLE "NotificationOutbox" ADD COLUMN "recipientName" TEXT;
UPDATE "NotificationOutbox" n SET "recipientName"=r.name
FROM "Package" p JOIN "Recipient" r ON r.id=p."recipientId"
WHERE p.id=n."packageId" AND p.assignment=n.assignment;
UPDATE "NotificationOutbox" SET "recipientName"='Asignación anterior' WHERE "recipientName" IS NULL;
ALTER TABLE "NotificationOutbox" ALTER COLUMN "recipientName" SET NOT NULL;