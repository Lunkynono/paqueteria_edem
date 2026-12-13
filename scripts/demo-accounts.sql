-- Edita usuarios y hashes antes de ejecutar. Genera cada hash con scripts/password-hash.mjs.
BEGIN;

INSERT INTO "Account" ("id", "name", "role", "passwordHash") VALUES
  ('mi-admin', 'Administración', 'ADMIN', '<HASH_ADMIN>'),
  ('mi-recepcion', 'Recepción', 'RECEPTION', '<HASH_RECEPCION>'),
  ('mi-supervisor', 'Supervisión', 'SUPERVISOR', '<HASH_SUPERVISOR>');

-- Repite este bloque con un identificador nuevo por destinatario.
INSERT INTO "Recipient" ("id", "name", "organization")
VALUES ('persona-01', 'Nombre Apellido', 'MDES');

INSERT INTO "Account" ("id", "name", "role", "passwordHash", "recipientId")
SELECT "id", "name", 'OWNER', '<HASH_DESTINATARIO>', "id"
FROM "Recipient" WHERE "id" = 'persona-01';

-- Omite la fila de un canal para simular que no consta su contacto.
INSERT INTO "Contact" ("recipientId", "channel", "address") VALUES
  ('persona-01', 'EMAIL', 'persona-01@example.invalid'),
  ('persona-01', 'WHATSAPP', '+34000000000');

COMMIT;
