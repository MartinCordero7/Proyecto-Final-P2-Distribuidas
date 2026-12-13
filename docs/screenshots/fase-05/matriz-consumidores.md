# Matriz de consumidores de la Fase 05

La comparación parte de `a2735e43d49e8e15adf39b740fe6356446c29f09`. En ese commit, las rutas personales estaban declaradas en `tasksRouter` y los handlers ADMIN estaban declarados en `createApp`. El diagnóstico se puede reproducir con `git show a2735e43:backend/src/tasks.ts` y `git show a2735e43:backend/src/app.ts`.

| Consumidor | Dependencia y operaciones disponibles antes | Métodos que usaba | Métodos sobrantes antes | Capacidad utilizada en Fase 05 |
| --- | --- | --- | --- | --- |
| GET personal de lista y detalle | `PersonalTaskRepository`: `list`, `read`, `create`, `update`, `remove` | `list` para la lista y `read` para el detalle | `create`, `update`, `remove` | `TaskReader` en [registerTaskReads](../../../backend/src/tasks.ts#L17) |
| POST personal | `PersonalTaskRepository` | `create` | `list`, `read`, `update`, `remove` | `TaskWriter` en [registerTaskWrites](../../../backend/src/tasks.ts#L30), que agrupa las tres rutas de escritura |
| PATCH personal | `PersonalTaskRepository` | `update` | `list`, `read`, `create`, `remove` | `TaskWriter` en el registro de escritura |
| DELETE personal | `PersonalTaskRepository` | `remove` | `list`, `read`, `create`, `update` | `TaskWriter` en el registro de escritura |
| GET ADMIN de tareas | `TaskRepository`: las cinco operaciones personales más `listSystem` y `countByStatus` | `listSystem` | Las cinco personales y `countByStatus` | `AdminTaskReader` en [listAdminTasks](../../../backend/src/admin-handlers.ts#L61) |
| GET ADMIN de estadísticas | `TaskRepository` completo y `FirebaseAuth`: `listUsers`, `verifyIdToken`, `getUser` | `countByStatus` y `listUsers` a través de `countUsers` | Las cinco personales, `listSystem`, `verifyIdToken`, `getUser` | `TaskStatusReader` y `UserLister` en [adminStats](../../../backend/src/admin-handlers.ts#L68) |
| GET ADMIN de usuarios | `FirebaseAuth` | `listUsers` | `verifyIdToken`, `getUser` | `UserLister` en [listAdminUsers](../../../backend/src/admin-handlers.ts#L35) |
| Recuento en estadísticas ADMIN | `FirebaseAuth` | `listUsers` con límite 1000 y cursor opcional | `verifyIdToken`, `getUser` | `UserLister` en [countUsers](../../../backend/src/admin-handlers.ts#L24) |
| Guards en `auth.ts` | `Pick<Auth, 'verifyIdToken'>` y `Pick<Auth, 'getUser'>` | `verifyIdToken` para autenticación, `getUser` para autorización ADMIN | Ninguno | [Contratos existentes de authenticate y requireAdmin](../../../backend/src/auth.ts#L33) |

`tasksRouter` monta ambos grupos en el mismo router y requiere el contrato personal compuesto. Cada grupo usa todos los métodos de su capacidad. PostgreSQL implementa las capacidades personales y administrativas en una clase, mientras que memoria conserva el contrato personal de la suite LSP. [Contratos](../../../backend/src/task-repository-contract.ts) · [PostgreSQL](../../../backend/src/task-repository.ts#L13) · [Suite ISP](../../../backend/tests/isp.test.ts)
