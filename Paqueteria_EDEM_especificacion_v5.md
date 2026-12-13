# Paquetería EDEM

**Especificación funcional y técnica · Versión 5 · 7 de diciembre de 2026**

EDEM · MDES · MVP académico para la presentación del 14 de diciembre

## 1. Alcance y flujo acordado

Recepción escribe el nombre completo del destinatario y la referencia de la pegatina, como `A123`. Al guardar, el servidor crea un registro por bulto y reserva un PIN aleatorio de seis dígitos. Después consulta el directorio de EDEM y, una vez asociada la persona correcta, envía el mismo enlace por correo institucional y WhatsApp. El destinatario abre el enlace, inicia sesión y ve el PIN. Recepción comprueba el bulto y confirma la entrega en el registro original.

### Proceso actual observado

1. El repartidor deja el bulto, hace una foto como justificante y se marcha.
2. Recepción coloca una pegatina interna. La referencia observada consta de una letra y tres cifras y sirve para localizar el bulto. Anota en Excel el nombre y la referencia.
3. Recepción busca a la persona en el directorio y le avisa. El canal que utilizan hoy queda por confirmar.
4. Al recoger, el destinatario accede con su cuenta en el ordenador de recepción, introduce el DNI y confirma que se lleva el paquete.

### Pendiente de confirmar con EDEM

| Tema | Decisión pendiente |
| --- | --- |
| Organización del almacén | Cómo asignan estanterías y posiciones, cómo interpretan la referencia y cuándo la reutilizan. |
| Registros de entregados | Dónde quedan los registros actuales tras recoger, si se archivan, conservan o eliminan, quién puede consultarlos y qué plazo se aplicaría en producción. |
| Directorio y cuenta institucional | Quién gestiona el acceso, qué identificador comparten directorio e inicio de sesión, qué contactos se pueden consultar y cómo se verifica presencialmente la identidad. |
| Canales | Confirmar los canales que usa recepción hoy, las cuentas o proveedores autorizados y el envío por WhatsApp y correo en producción. |

La demo usa un punto de recepción, un directorio con datos ficticios y cuentas de prueba. Un correo puede enviarse a un buzón de prueba autorizado. WhatsApp se muestra como simulado mientras falte acceso real. El destinatario usa el navegador del móvil y el MVP prescinde de OCR, cámara y QR. Los eventos de entrega se conservan para demostrar el flujo. La conservación en producción queda pendiente.

## 2. Operación y pantallas

### Registrar y asociar

1. **Recepción** escribe nombre completo y referencia de pegatina. Ambos son editables antes de guardar. La referencia visible puede reutilizarse en el histórico. El ID interno identifica el bulto y distingue fichas con la misma referencia.
2. **El servidor** guarda el registro en `PENDING_ASSOCIATION` y reserva su PIN dentro de la misma transacción. Devuelve el resultado del alta aunque el directorio o los proveedores se demoren. El PIN reservado permanece oculto hasta la asociación.
3. **El directorio** se consulta por nombre completo. Se normalizan espacios, mayúsculas y tildes al comparar, y se conserva la grafía original. Una coincidencia exacta y única que el directorio devuelve con un identificador estable permite asociar automáticamente. Si hay homónimos, dudas, ausencia de coincidencia o una caída, queda pendiente y recepción puede resolverlo sin volver a dar de alta el bulto.
4. **El sistema** vincula el bulto a la identidad verificada, activa el PIN y encola correo institucional y WhatsApp para los contactos habilitados. Ante un contacto ausente, el otro canal puede seguir adelante. Ambos avisos llevan la misma URL sin PIN y llevan a la ficha tras el inicio de sesión.

### Mostrar el PIN y entregar

1. El destinatario abre el enlace y accede con su cuenta institucional cuando la integración esté disponible. La demo simula ese acceso. El servidor comprueba que la ficha sea suya. La pantalla de recogida muestra únicamente el PIN de ese bulto.
2. Recepción escribe el PIN en su panel. El resultado muestra nombre completo y pegatina para localizar el bulto. Recepción coteja la pegatina y verifica a la persona según el procedimiento que acuerde EDEM.
3. **Confirmar entrega** marca ese mismo bulto como `DELIVERED`, consume el PIN y registra el operador y la hora en una sola transacción. Consultar el PIN deja la ficha intacta. Si falta el móvil, recepción puede aplicar el procedimiento de recogida asistida acordado y registrar el motivo.

| Rol | Acciones |
| --- | --- |
| Destinatario | Accede a `Mis paquetes` y ve los PIN vigentes de sus propios bultos. |
| Recepción | Alta manual, asociación de pendientes, consulta por PIN, recogida e incidencias. |
| Supervisor | Resuelve retenciones, reasigna y rectifica con comprobación física. Revoca o reemite PIN y concilia folios. |
| Administrador | Configura integraciones y sigue los envíos y sus reintentos. |

## 3. Base técnica y datos

Trabajar en la carpeta de paquetería del equipo. La ruta original es `C:\Workspace\01-edem\proyecto_paqueteria`. La referencia docente es AcademIA de Emilio Carrión, rama `origin/s5-checkpoint`, commit `49abf2dd759d4f9e132684585efa5de05a335572`, en `C:\Workspace\01-edem\modulos_mdes\orm\clase_1\academia-api-alumnos`. Revisar la estructura existente y usar la copia docente como referencia de lectura.

- **API**. Node.js, TypeScript, Express, Zod y REST bajo `/api/v1`. Separar `app.ts` de `server.ts` para probar la aplicación sin levantar el servidor.
- **Capas**. Ruta y autenticación, validación, controlador, servicio y repositorio. El servicio aplica permisos por recurso y coordina las transacciones.
- **Persistencia y web**. PostgreSQL y Prisma con migraciones versionadas. Web con React y Vite. Conservar la disposición existente de `apps/api` y `apps/web`. Añadir OpenAPI, configuración de ejemplo, datos ficticios y pruebas.
- **Integraciones**. Adaptadores separados para identidad, directorio, correo y WhatsApp. La demo se puede ejecutar con adaptadores locales o simulados. Las llamadas externas se ejecutan fuera de las transacciones.

| Entidad | Campos y restricciones |
| --- | --- |
| `Package` | ID, nombre capturado, referencia de pegatina, destinatario institucional nullable, estado, versión, versión de asignación, ciclo de custodia y fechas. |
| `PickupPin` | Bulto, huella de búsqueda, valor cifrado, versión de clave, estado `RESERVED`, `ACTIVE`, `CONSUMED` o `REVOKED`, ciclo y fechas. Un PIN reservado o activo por bulto y un valor reservado o activo por vez. |
| `Recipient` y `Contact` | Identificador institucional, nombre de presentación y organización para distinguir homónimos. Los contactos autorizados se resuelven desde el adaptador de directorio. |
| `PackageEvent` y `PackageIncident` | Historial de altas, asociación, entrega, retención y correcciones con operador, fecha y motivo. |
| `NotificationOutbox` | Evento, canal, estado, intentos, siguiente intento, asignación y resultado. Un aviso por evento y canal. |

Estados principales del bulto. `PENDING_ASSOCIATION` → `RECEIVED` → `DELIVERED`. `RETURNED` representa devolución física y `VOIDED` un alta anulada. Una retención bloquea la recogida y los avisos pendientes. La pegatina sirve para buscar y cotejar físicamente. Se conserva el historial al sustituirla o reutilizarla.

## 4. PIN y seguridad de recogida

- **Generación y unicidad**. Tratar el PIN como una cadena de seis dígitos, desde `000000` hasta `999999`. Usar un generador criptográfico. La base de datos impone unicidad con un índice único parcial sobre la huella de los PIN reservados o activos. Si una inserción colisiona, reintentar con otro valor de forma acotada. Reservar PIN y dar de alta el bulto de forma atómica.
- **Almacenamiento**. Guardar una huella calculada con HMAC y clave de servidor para buscar, y una copia cifrada autenticada para mostrar el mismo PIN al titular. Mantener ambas claves separadas de la base de datos. Retirar el valor recuperable al consumir o revocar. Versionar claves y coordinar su rotación con los PIN que sigan vigentes.
- **Vigencia**. Un PIN activo se mantiene hasta la entrega o hasta su invalidación autorizada. Abrir la página desde cualquiera de los canales no genera otro. Si se reasigna el bulto, invalidar el PIN anterior y los avisos pendientes. Una reemisión autorizada genera un PIN distinto del revocado para ese bulto y deja constancia del motivo.
- **Acceso**. El titular ve su PIN tras autenticarse y superar la autorización del servidor. La consulta del personal exige rol de recepción y aplica límites de intentos. El PIN viaja en el cuerpo de la consulta de recepción y queda fuera de enlaces, avisos y logs. Las respuestas que lo muestran llevan `Cache-Control: no-store`.
- **Confirmación**. Validar estado, versión, PIN, ciclo y referencia del bulto. Consumir el PIN, marcar la entrega y registrar el evento en una transacción. Una segunda confirmación concurrente no entrega dos veces. Si se pierde la respuesta, consultar el estado antes de repetir la operación física. La recogida asistida también consume o invalida la credencial activa.

## 5. Contrato REST y avisos

Rutas relativas a `/api/v1`. Validar entradas con Zod, controlar permisos en servidor, proyectar salidas explícitas y paginar listados. El actor sale de la sesión. En escrituras usar `Idempotency-Key` y, al cambiar fichas existentes, versión esperada. Un reintento con la misma clave y datos recupera el resultado original. Con la misma clave y datos distintos, devolver `409`.

| Método y ruta | Acceso y resultado |
| --- | --- |
| `GET /auth/session` | Devuelve la sesión y el rol. La demo usa cuentas ficticias. El inicio institucional queda detrás de su adaptador. |
| `POST /packages` | Recepción. Recibe nombre y pegatina, guarda y reserva el PIN. Devuelve ID, estado y versión. |
| `POST /recipients/search` | Recepción. Busca por nombre y devuelve hasta cinco candidatos con ID, nombre y organización. |
| `PATCH /packages/:id/recipient` | Recepción. Confirma la asociación pendiente y habilita PIN y avisos. |
| `GET /me/packages` | Titular. Lista sus bultos sin incluir el PIN en cada fila. |
| `GET /me/packages/:id/pickup-pin` | Titular. Devuelve únicamente el PIN activo, sin caché. Los bultos ajenos y los PIN indisponibles devuelven un error uniforme. |
| `GET /packages` y `GET /packages/:id/events` | Personal autorizado. Bandeja de recepción e historial con filtros por estado, fecha y referencia. |
| `POST /pickups/preview` | Recepción. Recibe PIN y devuelve ID, nombre, pegatina y versión para el cotejo. |
| `POST /packages/:id/pickup` | Recepción. Confirma por PIN o en modo asistido, con pegatina y versión esperada. |
| `POST /packages/:id/pickup-pin/revoke` y `POST /packages/:id/pickup-pin/reissue` | Supervisor. Invalida o reemite con motivo, versión y auditoría. |
| `GET /incidents` y `POST /incidents/:id/resolve` | Bandeja del personal y resolución por supervisor. Abrir desde la ficha con `POST /packages/:id/incidents`. |
| `GET /notifications` y `POST /notifications/:id/retry` | Administrador. Consulta avisos y reintenta por canal cuando procede. |

Usar `401/403` para sesión o permisos, `404` para PIN no disponible en una consulta autorizada, `409` para conflicto, `429` para límites y `503` para indisponibilidad temporal. Proteger las escrituras autenticadas frente a CSRF cuando se usen cookies.

### Avisos y recuperación

Crear una tarea separada por canal en la misma transacción que confirma al destinatario. El worker comprueba la asignación y disponibilidad del bulto antes de enviar. Cada canal tiene su propio estado e intentos. Un fallo en WhatsApp no repite un correo ya enviado. Los avisos enviados contienen el enlace a la ficha, sin PIN ni datos del almacén. Los intentos ambiguos se revisan antes de reenviar fuera de la garantía del proveedor.

## 6. Incidencias, pruebas y demo

| Caso | Resultado verificable |
| --- | --- |
| Homónimo o directorio caído | El alta existe y el PIN queda reservado. El bulto se mantiene pendiente y el aviso espera a la asociación correcta. |
| Altas simultáneas con el mismo PIN candidato | Solo una reserva gana. La otra genera otro valor. Se conservan los ceros iniciales. |
| Cuatro bultos o pegatina reutilizada | Cada bulto tiene ID y PIN propio. El histórico distingue dos usos de la misma pegatina. |
| Apertura desde dos canales o días antes | Ambos enlaces llevan a la misma ficha y muestran el mismo PIN vigente. |
| Cuenta ajena o demasiados intentos | La API protege la ficha ajena y limita las consultas de PIN. |
| Entrega concurrente o respuesta perdida | Se registra un solo evento de entrega y el operador puede recuperar el resultado anterior. |
| Revocación o reasignación | El PIN anterior deja de funcionar. El supervisor puede reemitir con motivo y queda el histórico. |
| Fallo de proveedor | Un aviso fallido se revisa o reintenta de forma independiente. La demo distingue envíos reales y simulados. |
| Entrega equivocada o caída de servicio | Verificar custodia antes de rectificar. Durante la caída usar folios únicos y, al volver, conciliarlos una sola vez con avisos pausados. |

**Demo de 10 minutos.** Contexto (1 min), alta manual y asociación (2 min), avisos y pantalla con PIN (2 min), consulta y entrega (2 min), homónimo o doble confirmación (2 min) y pendientes de EDEM (1 min).

### Instrucciones para los agentes

1. Revisar la estructura existente y el repositorio de referencia. Mantener un contrato OpenAPI y casos de prueba compartidos.
2. Implementar primero el recorrido manual con datos ficticios. Cubrir alta y reserva, asociación, visualización del PIN por titular y entrega atómica.
3. Añadir avisos independientes, revocación y recuperación de errores. Usar cuentas y contactos de prueba para cualquier envío real.
4. Entregar migraciones, datos ficticios, OpenAPI, pruebas y README de arranque. Indicar qué verificaciones se ejecutaron y qué puntos deben confirmarse con EDEM antes de conectar sistemas reales.

**Reparto sugerido.** Una persona se ocupa de la web de recepción y la pantalla del PIN. Otra, de API y persistencia. La tercera, de identidad, directorio, avisos y coordinación de la demo.
