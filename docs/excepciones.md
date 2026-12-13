# Manejo integral de excepciones · Fase 11

En `c04313b`, la API ya distinguía validación, autenticación, permisos, ausencia y conflictos de versión. El middleware también trataba JSON malformado y cuerpos de más de 16 KiB como 400. Salud y las demás operaciones devolvían 500 genérico ante cualquier fallo de dependencia. El rollback fallido de la migración podía sustituir la causa inicial. El cliente suponía un JSON exitoso con `data` y podía perder el mensaje de 401 si fallaba el cierre de sesión. [Auditoría EXC-001 a EXC-003](auditoria-tecnica.md#excepciones-y-observabilidad) · [Matriz de excepciones](screenshots/fase-11/matriz-excepciones.md)

## Clasificación y respuestas HTTP

Los handlers conservan los resultados de negocio y `HttpError`. Las fronteras de PostgreSQL y Firebase clasifican fallos mediante metadatos del driver o SDK. El middleware recibe categorías propias de la aplicación y genera `{ error: { code, message, fields? } }`. Solo Zod añade `fields`. Una respuesta HTTP 401 incluye `WWW-Authenticate: Bearer`. La salud conserva HTTP 200 cuando PostgreSQL está disponible y devuelve `503 DEPENDENCY_UNAVAILABLE` si la conexión falla de forma identificable. Un fallo inesperado de salud sigue dando `500 INTERNAL_ERROR`. [Middleware](../backend/src/errors.ts) · [Categorías de dependencia](../backend/src/dependency-failure.ts)

```mermaid
flowchart TD
  A["Solicitud HTTP a Express"] --> B["Validación, autorización y operación"]
  B --> C["PostgreSQL o Firebase"]
  C -->|"Fallo identificable"| D["Categoría de dependencia y causa interna"]
  B -->|"Error de entrada o negocio"| E["Middleware central"]
  B -->|"Rechazo inesperado"| E
  D --> E
  E -->|"Error esperado"| F["JSON 400, 401, 403, 404, 409 o 429"]
  E -->|"Indisponibilidad comprobable"| G["JSON 503 genérico"]
  E -->|"Invariante, resultado incierto o defecto"| H["JSON 500 genérico"]
  E -->|"Encabezados ya enviados"| I["Express finaliza la respuesta abierta"]
```

[Flujo editable en draw.io](screenshots/fase-11/flujo-excepciones.drawio)

| Origen | Decisión de clasificación |
| --- | --- |
| Zod y parser JSON | Se mantienen `400 INVALID_INPUT`, `400 INVALID_CURSOR` y `400 INVALID_BODY` para sus escenarios. Los nombres desconocidos de entrada se reemplazan por un mensaje fijo. Parseo, límite, discrepancia de longitud y codificación no permitida conservan el error seguro del cuerpo. |
| Firebase Admin | Ausencia de Bearer, token inválido, expirado o revocado, y usuario deshabilitado durante verificación producen 401. Si la cuenta desaparece entre la autenticación y la comprobación ADMIN, se exige iniciar sesión de nuevo. La falta del permiso ADMIN vigente devuelve 403. |
| Tareas personales | Propietario incorrecto, tarea ausente e historial ajeno producen el mismo 404. El 409 se reserva al conflicto de versión de una tarea propia. |
| Fallo interno | Se conserva `500 INTERNAL_ERROR` sin mensajes originales. Una respuesta ya iniciada se delega de forma segura al manejador predeterminado de Express. |
| Dependencia temporal | `503 DEPENDENCY_UNAVAILABLE` solo ante una señal clasificada del adaptador. La respuesta omite el nombre y los detalles de la dependencia. |

## PostgreSQL, Firebase y transacciones

**PostgreSQL.** `postgres.ts` distingue la adquisición de conexiones, las lecturas y el punto en que una escritura puede haberse confirmado. Identifica códigos de transporte transitorios, ciertos estados de conexión de la clase 08, `53300` y `57P01` a `57P03`. Docker retiró el nombre de PostgreSQL de su DNS al detener el servicio temporal y `pg` devolvió `ENOTFOUND`. Se trata como indisponibilidad durante la ejecución de la API, que solo empieza a escuchar tras validar su conexión y esquema en el arranque. El rechazo de configuración `08004` y el resultado de transacción desconocido `08007` quedan en 500. Los tiempos de espera de `pg-pool` que llegan sin código quedan en 500. El pool mantiene el límite de conexión y el de sentencia existentes. [Frontera PostgreSQL](../backend/src/postgres.ts) · [Códigos PostgreSQL 17](https://www.postgresql.org/docs/17/errcodes-appendix.html)

Las restricciones `23502`, `23503`, `23505` y `23514` son internas en las operaciones actuales. Las entradas corregibles ya se validan con Zod. La unicidad de historial pertenece a una invariante interna. El 409 de edición lo decide la versión dentro de la operación. `40001` y `40P01` quedan clasificados internamente como transacción abortada con respuesta 500. Se conserva la causa y se evita reenviar la operación. Si se pierde la conexión durante un `COMMIT` o tras enviar una escritura independiente, se mantiene el fallo genérico. [Repositorio transaccional](../backend/src/task-repository.ts) · [Pruebas de PostgreSQL y rollback](../backend/tests/task-acid.test.ts)

**Firebase Admin.** El adaptador traduce tiempo de espera de red, ciertos códigos de transporte y HTTP 502, 503 o 504 cuando el SDK identifica ese estado en su error. `app/network-error` con causa `ENOTFOUND` se trata como indisponibilidad para el servicio emulado `firebase` de Compose. Se reprodujo al detener su contenedor temporal. El SDK real, un fallo de configuración, permisos propios del proveedor y un `auth/internal-error` sin estado HTTP temporal conservan el manejo genérico. El guard rechaza el acceso si no puede comprobarse la identidad o el permiso vigente. [Frontera Firebase](../backend/src/firebase.ts) · [Guards](../backend/src/auth.ts) · [Códigos de Firebase Admin](https://firebase.google.com/docs/auth/admin/errors)

**ACID y proceso.** El PATCH sigue usando el mismo cliente para `BEGIN`, escrituras, confirmación o rollback. Se devuelve el cliente en `finally` y se descarta si falla el rollback. El migrador preserva la excepción original y descarta el cliente cuando falla la reversión. Express 5 envía los rechazos de promesas al middleware. Un error fatal fuera del ciclo HTTP emite un mensaje fijo y termina con código 1. El apagado de rutina por señal cierra el servidor y el pool. [Migrador](../backend/src/migrate.ts) · [Arranque y apagado](../backend/src/server.ts) · [Errores asíncronos en Express 5](https://expressjs.com/en/guide/error-handling/)

## Privacidad y frontend

La respuesta y el diagnóstico conservan campos acotados. Los errores de dependencias registran únicamente el nombre fijo de la dependencia y una categoría interna. La causa, el stack, el cuerpo, las credenciales y los detalles SQL quedan fuera del diagnóstico emitido. Los datos de versiones y estado se compararon en la pila temporal tras recuperar PostgreSQL.

El cliente distingue red, respuesta vacía 204, JSON exitoso con `data`, formato inesperado y 503. Un problema al cerrar una sesión no sustituye el mensaje original de 401. En 409 se conserva el flujo existente de recarga explícita y, en 503, el formulario mantiene los datos para que el usuario decida cuándo reintentar. [Cliente](../frontend/src/api.ts) · [Decodificación](../frontend/src/api-response.ts) · [Escenario de navegador](../tests/e2e/exceptions.spec.ts)

## Resultados y límites

Los escenarios EXC-CP01 a EXC-CP17 cubren validaciones, acceso, conflicto, fallos del SDK, recuperación, invariantes, rollback y mensajes seguros. La verificación real se hizo en Compose con PostgreSQL y Auth Emulator desechables. En ambos casos se conservó el proceso de Express y se recuperó el acceso. Para comprobar Firebase Emulator tras reiniciarlo, el ensayo inició una sesión nueva con el mismo UID y verificó sus tareas. La interrupción del servicio administrado de Firebase queda fuera del alcance comprobado. Si el SDK reduce un fallo de firma o descarga de certificados a un código de argumento sin conservar metadatos de red, la aplicación conserva la clasificación del SDK. `/api/health` certifica la comprobación PostgreSQL y el emulador mantiene su healthcheck separado. Los fallos de proxy cuando Express está inaccesible corresponden al propio Nginx. [Respuestas HTTP](screenshots/fase-11/respuestas-http.txt) · [Indisponibilidad y recuperación](screenshots/fase-11/infraestructura.txt) · [Regresión SOLID y ACID](screenshots/fase-11/regresion.txt)

## Defensa en dos minutos

1. **0:00–0:35.** Abre `errors.ts` y ejecuta `node .\node_modules\vitest\vitest.mjs run backend/tests/http.test.ts -t 'EXC-CP01|EXC-CP03|EXC-CP08' --reporter=verbose`. Muestra HTTP 400, 401 y 409.
2. **0:35–1:05.** Ejecuta `node .\node_modules\vitest\vitest.mjs run backend/tests/http.test.ts -t 'EXC-CP09|EXC-CP10' --reporter=verbose`. Compara el 500 genérico con el 503 y señala dónde los adaptadores conservan la causa.
3. **1:05–2:00.** Con la [pila desechable preparada](pruebas.md#preparar-la-pila-acid), ejecuta `node scripts/test-dependency-recovery.mjs`. Observa el 503 al detener PostgreSQL y el 200 cuando vuelve, con la misma tarea e historial. Para incluir Firebase Emulator usa `node scripts/test-dependency-recovery.mjs --firebase`. Si el reinicio demora, muestra el [registro de infraestructura ya verificado](screenshots/fase-11/infraestructura.txt).

La propuesta para las fases 12 a 15 se detalla en el [plan integrado de observabilidad](observabilidad.md#propuesta-integrada-tras-la-fase-11).
## Diagnóstico correlacionado

Las fases 12 a 15 añaden contexto de solicitud, eventos Pino y métricas de rechazos y dependencias en los límites ya clasificados. La API conserva los formatos y códigos HTTP. Los logs y spans usan mensajes y atributos definidos por la aplicación. [Catálogo y correlación](observabilidad.md)
