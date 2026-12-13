# Matriz de dependencias de la Fase 06

La referencia es `1f26ac379b65a3e0b28d7be7ea1572928b4ffa91`. Reproduce el estado inicial con `git show 1f26ac3:backend/src/app.ts`, `git show 1f26ac3:backend/src/auth.ts` y `git show 1f26ac3:backend/src/server.ts`.

| Consumidor | Dependencia, operaciones y origen en la Fase 05 | Contrato utilizado en la Fase 06 | Composición final |
| --- | --- | --- | --- |
| `createApp`, repositorio | Construía `TaskRepository` con `Pick<Pool, 'query'>`. Distribuía operaciones personales, listado y recuento | `PersonalTaskRepository`, `AdminTaskReader` y `TaskStatusReader`, por separado | `server.ts` crea un repositorio y lo entrega a las tres capacidades |
| `GET /api/health` | `createApp` ejecutaba `db.query('SELECT 1')` sobre el pool creado en `server.ts` | Función `checkHealth: () => Promise<void>` | `server.ts` la conecta con el mismo pool del repositorio y las migraciones |
| `authenticate` | `Pick<Auth, 'verifyIdToken'>` y `DecodedIdToken` del SDK. Verifica el token con control de revocación | `TokenVerifier`, con los campos de identidad que consume la aplicación | `server.ts` entrega el SDK configurado por `initializeFirebase` |
| `requireAdmin` | `Pick<Auth, 'getUser'>` del SDK. Lee `disabled` y el claim `admin` vigente | `AdminAccountReader` | La misma instancia del SDK se entrega por separado como capacidad de consulta |
| `tasksRouter` | Contrato `PersonalTaskRepository`, distribuido entre `TaskReader` y `TaskWriter`. Recibía la instancia construida en `createApp` | Los contratos personales de LSP e ISP | `createApp` entrega el repositorio personal recibido |
| `listAdminTasks` | `AdminTaskReader.listSystem`, conectado al repositorio construido en `createApp` | Conserva `AdminTaskReader` | Recibe `adminTasks` |
| `listAdminUsers` y `countUsers` | `UserLister.listUsers`, con firma derivada del SDK. Proyectan perfiles y recorren páginas | `UserLister` expresa sus parámetros y el resultado consumido dentro de la aplicación | Reciben `userLister`, resuelto con el mismo SDK |
| `adminStats` | `TaskStatusReader.countByStatus` y `UserLister.listUsers`. `createApp` distribuía los dos adaptadores | Conserva ambas capacidades, ahora independientes de la implementación | Recibe `taskStatus` y `userLister` |

En la Fase 05 ya se pasaban el pool y el SDK por parámetro. La capa de aplicación aún importaba sus tipos y construía la persistencia. En la Fase 06, `createApp` recibe capacidades definidas por sus consumidores. PostgreSQL y Firebase las satisfacen en el arranque. Los tests de aplicación pueden resolver las mismas capacidades con dobles explícitos.

[Punto de composición](../../../backend/src/server.ts) · [Montaje Express](../../../backend/src/app.ts) · [Contratos de autenticación](../../../backend/src/auth-contract.ts) · [Contratos de tareas](../../../backend/src/task-repository-contract.ts) · [Pruebas con dependencias alternativas](../../../backend/tests/http.test.ts)
