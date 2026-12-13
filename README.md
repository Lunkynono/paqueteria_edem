# Paquetería EDEM

Aplicación de recepción, custodia y entrega de paquetes. Las cuentas, el directorio, los avisos simulados y el historial se guardan en la base de datos. La aplicación escucha en el ordenador local y los avisos permanecen dentro del buzón de la aplicación.

## Arranque con PostgreSQL 16

Con Node.js 24 y Docker Desktop en marcha, ejecuta desde la raíz en PowerShell:

```powershell
npm.cmd ci
node scripts/prepare-env.mjs
docker compose up -d --wait
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Si ya tienes un archivo `.env`, conserva las claves y omite la generación. También puedes usar un PostgreSQL existente indicando su conexión en `DATABASE_URL` y omitiendo Docker. El contenedor del proyecto escucha en `127.0.0.1:5433`. Para la demo local la web abre en [127.0.0.1:3001](http://127.0.0.1:3001/).

Como alternativa de escritorio, `npm.cmd run demo` arranca PostgreSQL embebido PGlite con las mismas migraciones, sin Docker. Su base persiste en `.demo/postgres` y escucha en `127.0.0.1:55432`, usuario y base `postgres`, sin contraseña ni SSL. Para cargar cuentas, arranca primero con `npm.cmd run demo -- --sql-only` y abre esa conexión en tu cliente SQL. Tras ejecutar la plantilla, desconecta el cliente, detén el modo SQL con Ctrl+C y arranca la web con `npm.cmd run demo`. Conserva `.demo/keys.json` junto a la base. Usa este modo en un equipo de confianza.

Ambos arranques dejan que prepares tus propias cuentas. Puedes cargar ejemplos voluntariamente con `npm.cmd run seed` en PostgreSQL externo o con `npm.cmd run demo -- --examples` en PGlite. Las cuentas de ejemplo usan la contraseña `<usuario>-edem` y se reservan para pruebas locales. Si estás actualizando una base existente, tras migrar crea sus cuentas en `Account` con los mismos IDs que las personas existentes. Las migraciones conservan los bultos y sus vínculos.

## Preparar tus cuentas en SQL

1. Abre [scripts/demo-accounts.sql](scripts/demo-accounts.sql) y adapta los usuarios, nombres, organización y contactos.
2. Genera un hash distinto por cuenta. Por ejemplo, en Windows ejecuta `node scripts/password-hash.mjs`, escribe la contraseña de 12 a 128 caracteres, pulsa Intro y después Ctrl+Z e Intro para cerrar la entrada. Copia la salida en el marcador `<HASH_…>` correspondiente. Utiliza contraseñas de ensayo. El archivo SQL recibe únicamente los hashes.
3. Ejecuta el SQL en tu cliente de base de datos. Para añadir más destinatarios, repite el bloque de destinatario con otro ID. Usa el ID como **Cuenta** al iniciar sesión.
4. Si necesitas desactivar una cuenta, cambia su campo `Account.enabled` a `false`. El historial se conserva. Para una sustitución de contraseña, actualiza el hash y elimina las filas de `Session` de esa cuenta dentro de la misma transacción.

Al guardar en Recepción se busca el nombre completo entre las personas con cuenta activa, ignorando tildes, mayúsculas y espacios de más. Una coincidencia única asigna el paquete y deja los avisos en cola. Si no hay coincidencias o hay homónimos, el paquete queda pendiente sin avisos ni PIN activo. Recepción puede abrir una incidencia desde la ficha para que Supervisión revise el destinatario.

## Recorrido desde el ordenador

1. Abre pestañas independientes para Administración, Recepción y la cuenta destinataria.
2. En Recepción registra el nombre completo y una pegatina como `A123`. Si hay una sola coincidencia exacta, el proceso la asocia y prepara los avisos.
3. En Administración comprueba los avisos simulados, o entra como la persona y ábrelos desde su buzón. Ambos canales apuntan a la misma ficha.
4. Abre el enlace como destinatario y consulta su PIN. En Recepción busca por PIN, coteja el bulto y confirma. La ficha y el historial reflejan la entrega.
5. Para demostrar recuperación, usa **Simular el próximo fallo** en un canal antes del alta y luego reintenta solo el aviso afectado. **Pausar** conserva los avisos en cola hasta reanudar. Si una base antigua conserva avisos **Por comprobar**, revísalos en el buzón antes de reencolarlos.

En Supervisión puedes resolver retenciones, reasignar, revocar o reemitir PIN y conciliar folios. Recepción y Supervisión pueden filtrar la bandeja y el historial por fecha UTC.

## Verificación y mantenimiento

```powershell
npm.cmd run db:validate
npm.cmd test
npm.cmd run test:web
```

Para la prueba web instala Chromium con Playwright o configura `CHROME_PATH` con la ruta del Chrome instalado. Las pruebas usan bases efímeras de PGlite por defecto. Para comprobar concurrencia con conexiones independientes configura `TEST_DATABASE_URL` con una **base PostgreSQL vacía y dedicada a pruebas**, aplica las migraciones a esa base, configura `DEMO=true` y dos claves de prueba independientes, y ejecuta `npm.cmd test`. La prueba escribe datos de ensayo en esa base. [Contrato OpenAPI](openapi.json).

Para rotar el cifrado en PostgreSQL externo, para la aplicación y conserva una copia de la base y de la configuración. Con la configuración antigua todavía activa, proporciona la nueva clave hexadecimal de 32 bytes mediante `NEW_PIN_CIPHER_KEY` y ejecuta `npm.cmd run pin:rotate-cipher`. La operación cambia el cifrado de PIN reservados y activos en una transacción. Después actualiza `PIN_CIPHER_KEY` y `PIN_CIPHER_KEY_VERSION` con la nueva clave y la versión indicada antes de volver a arrancar. La clave HMAC se mantiene estable para conservar la búsqueda, la detección de reutilización y la idempotencia. Rotar esa clave requiere un procedimiento aparte.

Quedan para un piloto la identidad y el directorio institucionales, el envío por proveedores autorizados, el procedimiento presencial, la organización del almacén y la política de archivo. Consulta la [especificación v5](Paqueteria_EDEM_especificacion_v5.md) y la [revisión de partida](REVISION_CUMPLIMIENTO_V5.md).
