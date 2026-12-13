# Revisión de cumplimiento de Paquetería EDEM v5

Fecha: 12 de diciembre de 2026.

## Dictamen

El recorrido principal del MVP académico está implementado y supera las pruebas disponibles. No procede afirmar que la especificación v5 esté cumplida al 100 %: hay un fallo reproducible de recuperación del worker, funciones administrativas incompletas y validaciones pendientes. El proyecto permite demostrar el flujo con cuentas y contactos ficticios; no está preparado todavía para operar con los sistemas reales de EDEM.

## Alcance de la revisión

Contraste con `Paqueteria_EDEM_especificacion_v5.md`, la versión Markdown de la especificación presente junto al PDF. Revisión de los fuentes propios de API y web, modelos Prisma, las dos migraciones SQL, scripts, configuración, OpenAPI, pruebas y README. Los archivos compilados y las dependencias no se consideran una implementación independiente. No se ha modificado la lógica de la aplicación.

## Matriz de requisitos

| Requisito v5 | Evaluación | Evidencia / límite |
| --- | --- | --- |
| Alta con nombre y pegatina editables | Cumplido | Formulario React y validación Zod; pegatina de letra y tres cifras. |
| Una ficha por bulto; pegatinas reutilizables | Cumplido | UUID por ficha; referencia sin unicidad global; prueba de cuatro bultos. |
| Alta pendiente y reserva atómica del PIN | Cumplido | `register` dentro de transacción; fallo de reserva revierte el alta. |
| Alta independiente del directorio | Cumplido | El worker consulta después de guardar. |
| Comparación normalizada y asociación exacta única | Cumplido en demo | Directorio ficticio normaliza espacios, mayúsculas y tildes; homónimos quedan pendientes. |
| Resolver asociación sin repetir alta | Cumplido | Búsqueda manual y asociación versionada sobre la ficha original. |
| Identidad institucional | Simulada según alcance | Adaptador con cuentas ficticias, token opaco y autorización de titular. |
| Dos avisos independientes y misma URL sin PIN | Cumplido en simulación | Outbox por evento/canal; ambos textos apuntan a la ficha. |
| Ausencia de contacto y fallo de proveedor | Parcial | Canal ausente y fallo de envío cubiertos; fallo al consultar contacto atasca el aviso, véase H1. |
| Mis paquetes y PIN solo del titular | Cumplido | Lista sin PIN; recurso protegido; error uniforme para PIN indisponible o ajeno. |
| Consulta del PIN sin consumirlo | Cumplido | Preview sin escritura; PIN por POST en el cuerpo. |
| Entrega atómica sobre ficha original | Cumplido en pruebas locales | Bloqueo de fila, versión, ciclo, pegatina, credencial, operador y hora; evento único. |
| Idempotencia | Cumplido en escrituras de negocio | Clave por actor y huella de petición; repetición devuelve resultado, cambio de datos da 409. |
| Recogida asistida | Cumplido | Motivo y verificación; consume la credencial activa. |
| Retenciones, reasignación y rectificaciones | Cumplido en revisión de código | Bloqueo de recogida/avisos; reasignación con otro PIN; custodia recuperada abre otro ciclo. Cobertura automática parcial de las ramas. |
| Revocación y reemisión con motivo | Cumplido | Retirada del cifrado, auditoría y no reutilización de valores previos del mismo bulto. |
| Folios de contingencia únicos | Cumplido | Unicidad en BD y alta retenida; prueba de duplicado. |
| PIN criptográfico de seis cifras con ceros | Cumplido | `randomInt`, cadena con `padStart`, HMAC, AES-GCM e índices únicos parciales. |
| Claves separadas y versionadas | Parcial | Dos secretos distintos y campo de versión; lectura limitada a versión 1, sin mecanismo de rotación. |
| Sin PIN en enlaces, avisos y logs; no-store | Cumplido en los caminos revisados | Proyecciones explícitas, mensajes sin PIN, logs genéricos y cabecera global. |
| Roles y límites de intentos | Cumplido para demo local | Roles en servidor; límites por cuenta en consultas y confirmaciones; sesiones y límites en memoria. |
| CSRF si hay cookies | No aplica al mecanismo actual | Bearer explícito; no se usan cookies de autenticación. |
| Bandejas, historial, filtros y paginación | Parcial en web | API con fecha, estado, referencia y paginación; la web no permite introducir el filtro de fecha. |
| Administración de integraciones | Incompleto | Hay bandeja/reintentos, pero no configuración de integraciones mediante UI/API. |
| Revisión y resolución de envíos ambiguos | Incompleto | Se muestran como SENDING, pero no hay operación para registrar el resultado de la comprobación. |
| Arquitectura Node/TS/Express/Zod, React/Vite, Prisma/PostgreSQL | Cumplido | Capas y adaptadores separados; `app.ts` separado de `server.ts`. |
| Migraciones, seed, OpenAPI, configuración y README | Entregado | Dos migraciones, datos ficticios y scripts; esquema Prisma validado. OpenAPI revisado, sin prueba automática de conformidad de todas las respuestas. |
| Concurrencia real en PostgreSQL 16 | Pendiente de verificar | Las pruebas usan PGlite con una conexión efectiva; no equivalen a varios clientes PostgreSQL independientes. |

## Hallazgos

### H1 — Alta prioridad: un fallo al resolver el contacto deja un aviso bloqueado

En `apps/api/src/services/worker.ts`, `send` cambia el aviso a `SENDING` antes de llamar a `directory.contact`. Esa llamada queda fuera del manejo de errores del proveedor. Si falla, el aviso permanece en `SENDING`: `drain` solo procesa `QUEUED`, y `retry` solo admite `FAILED` o `MISSING`. El mismo bloqueo puede producirse por interrupción del proceso en ese tramo.

Reproducción ejecutada sobre BD efímera: tomar un aviso fallido, ponerlo en cola, hacer que `directory.contact` lance un error, restaurar el adaptador y ejecutar otra vez `drain`. Resultado: sigue en `SENDING`; el reintento administrativo devuelve 409.

Recomendación: manejar el fallo anterior al envío como recuperable, registrar su causa y ofrecer conciliación explícita de los casos cuyo resultado sí sea ambiguo. Evitar el reenvío ciego después de un envío externo potencialmente efectuado.

### H2 — Prioridad media: administración de integraciones incompleta

La tabla de roles de v5 asigna al administrador configurar integraciones. `apps/web/src/Notifications.tsx` y `apps/api/src/routes/api.ts` solo ofrecen consulta y reintentos. Los adaptadores de identidad, directorio y mensajería son fijos de demo. La configuración de ejecución solo contempla puerto, BD, claves y modo demo.

Recomendación: concretar si la configuración debe existir en el MVP o quedar expresamente aplazada; implementar la interfaz/contrato si se mantiene como requisito.

### H3 — Prioridad media: rotación de claves solo documentada

`PickupPin.keyVersion` existe, pero `ownerPin` rechaza versiones distintas de 1 y los servicios criptográficos utilizan una única pareja de claves cargada al iniciar. El README advierte de que no deben cambiarse con PIN vigentes, pero no hay herramienta ni procedimiento ejecutable para migrar huellas/cifrados o coordinar la retirada y reemisión.

Recomendación: completar y probar el procedimiento antes de cualquier rotación o declarar esta capacidad fuera del MVP. No impide la demo con claves estables.

### H4 — Prioridad baja: filtro de fecha ausente en la interfaz

La API implementa `date`, pero `Desk.tsx` solo permite filtrar estado y pegatina. El historial de `Details.tsx` tampoco ofrece selección de fecha. La capacidad está disponible para un cliente REST, pero no completamente para el operador de la web.

### H5 — Validación pendiente: concurrencia de despliegue y ramas de recuperación

Las pruebas sí hacen peticiones simultáneas y verifican colisión/doble entrega, pero `db.ts` limita PGlite a una conexión efectiva. Falta repetir con PostgreSQL 16 y varios clientes independientes. Tampoco hay pruebas específicas para todas las acciones de resolución, interrupciones de worker, rotación y cada respuesta del contrato OpenAPI. Que pasen los tests actuales no demuestra esas capacidades.

## Verificaciones ejecutadas

- `npm.cmd test`: 9 pruebas de API aprobadas.
- `npm.cmd run typecheck`: aprobado para API y web.
- `npm.cmd run db:validate`: esquema válido.
- Compilación completa dentro de `npm.cmd run test:web`: aprobada.
- La primera prueba web no pudo arrancar porque faltaba el navegador descargado de Playwright. Repetida con Chrome instalado mediante `CHROME_PATH` y `node --test tests/browser.test.mjs`: 1 prueba integral aprobada (alta, avisos, enlace móvil, PIN, entrega, homónimo y reintento).
- Reproducción adicional de H1: bloqueo confirmado y reintento rechazado con 409.

No se han realizado envíos externos ni utilizado datos reales. Las pruebas usan bases efímeras; la compilación regenera los artefactos y la prueba web guarda capturas en `.demo/screens`.

## Límites aceptados por la propia especificación

La identidad y el directorio ficticios, WhatsApp simulado, un único punto de recepción, el navegador móvil y la ausencia de OCR/cámara/QR son coherentes con v5. El correo real a un buzón de prueba está permitido, pero no se exige: el adaptador actual también lo simula. Estos límites no deben contarse como errores del MVP.

Antes de un piloto siguen pendientes el acceso institucional, proveedores autorizados, contactos, procedimiento presencial y asistido, organización del almacén, reutilización de referencias y política de consulta/archivo/conservación. El README también identifica TLS, secretos, sesiones y límites compartidos como trabajo previo a datos reales.

## Cierre

El núcleo de la demo está cubierto y verificado. Para declarar cumplimiento íntegro hay que cerrar H1, resolver el alcance de H2 y H3, completar los filtros web si forman parte de la aceptación y ampliar la validación de concurrencia y recuperación. Los sistemas reales de EDEM requieren una fase de integración y decisiones externas adicionales.
