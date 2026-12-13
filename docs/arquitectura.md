# Arquitectura de SecureTask 2.0

SecureTask usa una arquitectura cliente-servidor con un backend monolítico modular. El [diagrama general](../README.md#arquitectura) distingue el plano de aplicación, los trabajos SQL y las señales opcionales.

## Responsabilidades

| Componente | Responsabilidad |
| --- | --- |
| React y Firebase Client SDK | Registro, inicio y cierre de sesión, recuperación, navegación y obtención del token de identidad. |
| Nginx | Archivos del frontend, rutas de la aplicación React y proxy de `/api` al backend en la red Docker. |
| Express | Montaje HTTP, middleware, autorización, validación de entradas y API REST. |
| Adaptadores del backend | Firebase Admin verifica tokens y consulta perfiles y claims. El repositorio PostgreSQL ejecuta consultas de tareas. |
| PostgreSQL | Tareas versionadas, historial de cambios efectivos de estado y registro de migraciones. Cada tarea conserva el UID del propietario. |
| Firebase Authentication | Identidades, proveedores de acceso, sesiones y claims administrativos. |
| `db-bootstrap` y `db-migrate` | Trabajos puntuales antes de abrir la API. Preparan roles y esquema con credenciales separadas de `securetask_app`. |
| Pino y OpenTelemetry | Instrumentación en el proceso Express. Emiten campos depurados y propagan el contexto de traza. |
| Collector, Loki, Prometheus, Tempo y Grafana | Servicios opcionales de transporte, almacenamiento y visualización de señales. |

## Flujo de una solicitud protegida

1. Firebase autentica a la persona y su SDK conserva la sesión durante la vida de la pestaña. La página puede recargarse.
2. React obtiene un ID token del SDK y lo envía con `Authorization: Bearer` al mismo origen.
3. Nginx pasa la solicitud a Express. Express usa `verifyIdToken(token, true)` y obtiene el UID y el claim administrativo del resultado.
4. Una operación personal consulta PostgreSQL con el UID verificado y el ID de la tarea como parámetros. Si el registro no pertenece al UID, la respuesta es HTTP 404.
5. Para las rutas de administración también se comprueba el claim vigente en Firebase. El listado global es de solo lectura y la administración de roles ocurre fuera de HTTP.

Crear y eliminar una tarea son sentencias SQL individuales. Actualizar toma un cliente del pool, bloquea la fila propia y comprueba la versión antes de escribir. La actualización y cualquier cambio de estado en el historial se confirman juntos. La migración y su registro usan una transacción y un bloqueo consultivo de PostgreSQL para coordinar arranques concurrentes. [Flujo transaccional](acid.md#fase-07--atomicidad)

Desde la Fase 02, `tasksRouter` recibe la solicitud y el UID autenticado, `task-input.ts` valida las entradas y `TaskRepository` ejecuta las consultas. [Router](../backend/src/tasks.ts#L8) · [Esquemas](../backend/src/task-input.ts#L13) · [Repositorio](../backend/src/task-repository.ts#L13)

Desde la Fase 03, el listado administrativo valida los filtros mediante el registro de estrategias y el repositorio compone condiciones parametrizadas. Con criterios activos, una sola sentencia calcula el total y la página de la misma selección filtrada. [Compositor](../backend/src/task-filters.ts#L17) · [Listado administrativo](../backend/src/task-repository.ts#L55)

Desde la Fase 04, `tasksRouter` recibe el contrato de operaciones personales. Las pruebas montan el mismo router con el repositorio PostgreSQL o con el adaptador en memoria. [Contrato personal](../backend/src/task-repository-contract.ts#L38) · [Prueba de sustitución](../backend/tests/task-repository-contract.test.ts#L130)

Desde la Fase 05, las rutas personales se registran en el mismo router con capacidades de lectura y escritura separadas. `app.ts` monta el guard ADMIN y los handlers de `admin-handlers.ts` en el mismo proceso Express. Los listados de tareas y usuarios y el resumen reciben únicamente las operaciones que invocan. [Grupos de rutas](../backend/src/tasks.ts#L8) · [Capacidades ADMIN](../backend/src/admin-handlers.ts#L24) · [Guard y montaje](../backend/src/app.ts#L61)

## Punto de composición del backend

`server.ts` inicializa Firebase Admin, crea el pool de `securetask_app` y comprueba el rol y las tablas antes de escuchar. Construye `TaskRepository` y la función SQL de salud con ese pool. El SDK satisface los contratos de verificación, consulta y listado. `createApp` distribuye esas capacidades a los routers y guards. El cierre de Express libera el pool y los proveedores de telemetría. [Arranque](../backend/src/server.ts) · [Contratos](../backend/src/app.ts#L12) · [Diagrama histórico editable de DIP](screenshots/fase-06/composicion-backend.drawio)

En la Fase 17, Docker ejecuta `db-bootstrap` y `db-migrate` antes de Express. `server.ts` sigue siendo el punto de composición, usando solo `securetask_app`. La salud SQL y la vida del emulador se comprueban por separado. [Infraestructura y roles](infraestructura.md) · [Flujo de autenticación](autenticacion.md)

## Fronteras de errores

El middleware central de Express entrega el contrato HTTP. Las fronteras PostgreSQL y Firebase identifican fallos de dependencia sin pasar sus mensajes al cliente. Una versión obsoleta produce HTTP 409. Salud devuelve HTTP 503 si se reconoce indisponibilidad de PostgreSQL y 500 cuando el fallo es inesperado. [Flujo de manejo de excepciones](excepciones.md)

## Observabilidad

El punto de entrada registra los proveedores OpenTelemetry antes de cargar Express. Los eventos HTTP, del repositorio y de los adaptadores usan el contexto activo. Pino registra JSON local y, cuando se activa el perfil, también envía los registros por OTLP. Collector, Loki, Prometheus, Tempo y Grafana pertenecen a la pila opcional. [Diagramas y flujo de señales](observabilidad.md#arquitectura-y-versiones)

## Modelo de datos de tareas e historial

```mermaid
erDiagram
  TASKS ||--o{ TASK_HISTORY : "registra cambios de estado"
  TASKS {
    uuid id PK
    varchar owner_uid
    varchar title
    varchar description
    text status
    text priority
    timestamptz created_at
    timestamptz updated_at
    int version
  }
  TASK_HISTORY {
    uuid id PK
    uuid task_id FK
    text previous_status
    text new_status
    varchar changed_by
    timestamptz changed_at
    int task_version
  }
```

`task_history.task_id` usa `ON DELETE CASCADE`. La clave única `(task_id, task_version)` permite consultar por versión descendente. `createApp` entrega la consulta al router mediante `TaskHistoryReader`. El repositorio PostgreSQL usa la misma base para ambas tablas y el frontend pide el historial al abrirlo. [Modelo editable en draw.io](screenshots/fase-08/modelo-acid.drawio) · [Migración](../backend/migrations/002_task_history.sql) · [Contrato especializado](../backend/src/task-repository-contract.ts) · [Consulta](../backend/src/task-repository.ts) · [Panel React](../frontend/src/task-history.tsx)

## Redes y modos

| Modo | Identidad | Redes y datos |
| --- | --- | --- |
| Real | Proyecto Firebase configurado y cuenta de servicio privada en el backend. | Proyecto Compose `securetask-p2-real` y volumen `securetask-p2-real_pg_data`. El navegador y el backend necesitan salida a Firebase. |
| Emulador | Firebase Authentication Emulator y proyecto local `demo-securetask`. | Proyecto Compose `securetask-p2-emulator` y volúmenes `securetask-p2-emulator_pg_demo_data` y `securetask-p2-emulator_firebase_demo_data`. |

La red `app` conecta el proxy con la API. Solo el backend se conecta a la red interna `database` junto con PostgreSQL. Los puertos publicados para el navegador y para el emulador están enlazados a la interfaz local. El modo real arranca únicamente con una cuenta de servicio correspondiente al proyecto y sin la variable `FIREBASE_AUTH_EMULATOR_HOST`.

Compose antepone el nombre de cada proyecto a sus redes y volúmenes. En el emulador, la aplicación se publica en 18084, Auth en 9199 y su interfaz en 4001. La Fase 00 validó el modo emulado. Cuando dos aplicaciones usan el mismo proyecto Firebase real, comparten identidades y Custom Claims aunque usen bases de tareas independientes.

## Decisiones

- Una tarea no necesita una fila de usuario en PostgreSQL. El UID actúa como identificador de identidad y Firebase conserva perfiles y credenciales.
- Las estadísticas consultan PostgreSQL y cuentan las páginas de usuarios de Firebase en el momento de la solicitud. El modelo es apropiado para un proyecto académico de pequeña escala.
- Los usuarios nuevos acceden con el rol USER por defecto. Solo el claim booleano `admin: true` concede ADMIN. Al retirar el claim, el script también revoca sesiones de Firebase y los endpoints administrativos consultan el permiso vigente.
- Los datos de tareas y las cuentas emuladas se conservan en volúmenes separados. Para guardar la exportación de Auth, el emulador debe detenerse normalmente.
