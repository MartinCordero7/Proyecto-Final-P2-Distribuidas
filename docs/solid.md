# Principios SOLID en SecureTask 2.0

La [auditoría de la Fase 01](auditoria-tecnica.md) fijó el diagnóstico inicial. Las fases 02 a 06 demuestran los cinco principios en los componentes evaluados. La [tabla consolidada](#validación-consolidada-y-defensa-solid) delimita el alcance de cada evidencia.

## S · Responsabilidad única — Cumplido en el módulo de tareas

El hallazgo **SOLID-001** clasificaba SRP como parcialmente cumplido. `tasks.ts` definía los esquemas, contenía las consultas y manejaba la traducción HTTP. Un cambio en límites de entrada, persistencia o respuesta afectaba el mismo archivo. Las pruebas de esquemas importaban también el router. [Módulo de tareas antes del cambio](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts)

### Implementación de la Fase 02

Antes, el router, los esquemas y `TaskRepository` residían en `tasks.ts`, y la validación de la página administrativa de tareas residía en `app.ts`. La estructura resultante separa tres responsabilidades.

```text
backend/src/
├── tasks.ts            Router HTTP de tareas
├── task-input.ts       Esquemas y tipos de los datos validados
└── task-repository.ts  Persistencia de tareas en PostgreSQL
```

| Archivo | Responsabilidad y referencia |
| --- | --- |
| `tasks.ts` | `tasksRouter` monta las cinco rutas personales, obtiene el UID de `res.locals.identity`, valida cuerpo e ID, delega al repositorio y responde. `missing()` y los errores de Zod siguen el middleware centralizado. El comentario SRP identifica el contrato HTTP y la delegación. [Router y comentario, líneas 6–32](../backend/src/tasks.ts#L6) |
| `task-input.ts` | `createTask`, `updateTask`, `taskId` y `taskPageQuery` centralizan formatos, límites y valores predeterminados para tareas. Exporta los tipos de salida de Zod para persistencia. El comentario SRP identifica dónde cambiar una regla de entrada sin tocar HTTP ni SQL para un cambio de formato compatible. [Esquemas y comentario, líneas 3–27](../backend/src/task-input.ts#L3) |
| `task-repository.ts` | `TaskRepository` concentra el SQL parametrizado, alias de filas, operaciones personales, listado y recuento global. Los tipos de entrada se importan solo en compilación. El comentario SRP identifica el límite de persistencia, separado de solicitudes y respuestas. [Repositorio y comentario, líneas 17–77](../backend/src/task-repository.ts#L17) |
| `app.ts` | En esta fase mantenía el ensamblado de Express y declaraba los handlers administrativos, que compartían el repositorio. La Fase 05 movió esos handlers y sus validaciones a `admin-handlers.ts`. [Montaje HTTP actual](../backend/src/app.ts#L28) · [Handlers actuales](../backend/src/admin-handlers.ts#L24) |

Se conservaron los predicados de propietario, el orden y la paginación, el recuento administrativo, los defaults de Zod, los estados HTTP y las envolturas de respuesta. El caso de uso actual conecta validación, identidad y una llamada de persistencia. Una capa de servicio adicional duplicaría esa coordinación sin aportar una política propia.

### Demostración reproducible con PATCH

Usa una [pila temporal](pruebas.md#reproducir-la-demostración-de-parche). Ejecuta el caso `SRP conserva Location` y CP11 para contrastar las respuestas del propietario y de otra cuenta.

1. `PATCH /api/tasks/:id` llega a `tasksRouter` tras la autenticación. El router lee el UID de la sesión e invoca `taskId.parse` y `updateTask.parse`. [Handler PATCH, líneas 22–26](../backend/src/tasks.ts#L22)
2. `task-input.ts` comprueba UUID y cuerpo estricto, rechaza un parche vacío con HTTP 400 a través del middleware y admite `{"status":"completed"}`. [Parche y UUID, líneas 20–23](../backend/src/task-input.ts#L20) · [Middleware, líneas 14–24](../backend/src/errors.ts#L14)
3. `TaskRepository.update` ejecuta la sentencia parametrizada. `WHERE owner_uid = $1 AND id = $2` protege la tarea y `COALESCE` conserva los campos omitidos. [UPDATE, líneas 45–54](../backend/src/task-repository.ts#L45)
4. El router devuelve 200 con `data` para la edición propia y 404 con `NOT_FOUND` cuando la consulta no encuentra una fila del propietario. La prueba repite la comprobación con GET, PATCH y DELETE para la otra cuenta. [Router, líneas 17–29](../backend/src/tasks.ts#L17) · [CP11 y caracterización](../tests/e2e/tasks.spec.ts#L33)

En la defensa, muestra dónde cambia cada parte. Ajustar el recorte o un límite de entrada compatible corresponde a `task-input.ts`. Cambiar la consulta o su mapeo corresponde a `task-repository.ts`. Cambiar un encabezado o la construcción de la respuesta corresponde a `tasks.ts`. Un cambio del contrato, como un campo nuevo, puede requerir coordinación entre esquemas, SQL, respuestas y clientes.

**Resultado.** Compilación TypeScript aprobada, Vitest 9/9, Playwright 13/13 (12 existentes y un caso adicional), CP15 aprobada y salud HTTP 200 en la pila temporal. Se cierran las condiciones de SOLID-001 para el módulo de tareas. Siguen pendientes la sustitución del repositorio concreto, la segregación de contratos y la separación de responsabilidades administrativas más amplias. [Estructura y pruebas](screenshots/fase-02/estructura-y-pruebas.txt) · [Contrato HTTP observado](screenshots/fase-02/contrato-http.txt)

## O · Abierto/cerrado — Cumplido para los filtros administrativos

**Hallazgo SOLID-002.** La auditoría encontró puntos de inyección, pero todavía faltaba una extensión comprobada. El listado administrativo paginaba todas las tareas y obligaba a revisar varias páginas para localizar, por ejemplo, las completadas de prioridad alta. El filtro se aplica en PostgreSQL antes de paginar. [Hallazgo de la auditoría](auditoria-tecnica.md#solid)

### Implementación de la Fase 03

Cada `TaskFilterStrategy` declara el nombre de su parámetro, un esquema Zod y una columna fija de la aplicación. `taskFilterShape` incorpora al esquema estricto los parámetros registrados como opcionales. `composeTaskFilters` recorre el registro, une las condiciones con `AND` y devuelve el fragmento SQL y los valores en estructuras separadas. El comentario `SOLID - OCP` identifica ese compositor como el componente estable. El router sigue a cargo de HTTP, el esquema valida la consulta y el repositorio ejecuta SQL, de acuerdo con SRP. [Contrato y compositor](../backend/src/task-filters.ts#L3) · [Registro](../backend/src/task-filter-strategies.ts#L5) · [Validación](../backend/src/task-input.ts#L23) · [Handler actual](../backend/src/admin-handlers.ts#L50)

| Etapa | Cambios | Resultado |
| --- | --- | --- |
| A · Estado | Se añadieron contrato, compositor y registro. `task-input.ts` deriva la validación, `app.ts` pasa los criterios y `task-repository.ts` integra el filtro, el total y la página. Se registró `status` y se añadieron las primeras pruebas. | TypeScript backend aprobado. Vitest 12/12 y prueba de integración de estado 1/1 con PostgreSQL. Antes de la implementación, esa prueba obtuvo 400 para un filtro de estado válido. |
| B · Prioridad | Se añadió una entrada `priority` al registro, se incorporaron controles de estado, prioridad y limpieza en `admin.tsx` con un estilo localizado, y se amplió la prueba de integración y UI. | TypeScript y Vite aprobados. Vitest 12/12, Playwright 15/15, CP15 y salud aprobadas. |

Entre A y B conservaron la misma huella Git `task-filters.ts`, `task-input.ts`, `app.ts`, `auth.ts` y `task-repository.ts`. El segundo criterio se hizo visible en el esquema y en SQL al registrarlo. Añadir su selector visual requirió integrar el control en la UI. La prueba unitaria registra además un criterio de prueba por título y verifica que el algoritmo compone sus parámetros sin cambios. [Huellas y diff de las etapas](screenshots/fase-03/etapas-ocp.txt) · [Prueba de extensión](../backend/tests/task-filters.test.ts#L11)

`GET /api/admin/tasks` conserva el guard ADMIN y el orden `created_at DESC, id DESC`. Sin filtros mantiene `data.items` y `data.hasNext`. Con filtros añade `data.total`. La consulta filtrada reutiliza la misma selección para el agregado y la página dentro de una sentencia SQL. El total es numérico y permanece disponible aun si el desplazamiento sobrepasa las coincidencias. `hasNext` se calcula con ese total. El cliente vuelve a la primera página al cambiar o limpiar criterios. [Consulta y paginación](../backend/src/task-repository.ts#L63) · [Interfaz](../frontend/src/admin.tsx#L68)

Los valores válidos provienen de los mismos enums de creación y edición. Se admite una ocurrencia por filtro. Un nombre desconocido, valor vacío, repetido o inválido devuelve `400 INVALID_INPUT` al ADMIN. Los valores se enlazan como parámetros, mientras que columnas, operador y conjunción salen del código. Se comprobó el rechazo de una cadena con comilla y que el total siguió intacto. La solicitud anónima recibe 401 y USER recibe 403. El compositor actual cubre comparaciones de igualdad unidas por `AND`. Otro operador o una disyunción podría requerir ampliar el contrato, y un selector nuevo en pantalla requiere trabajo de UI. [Validación de entradas y filtros](../backend/src/task-input.ts#L8) · [Pruebas HTTP y PostgreSQL](../tests/e2e/admin-filters.spec.ts#L25)

### Demostración de un minuto

1. **0–10 s.** Ingresa como ADMIN en el entorno emulado con datos sintéticos y abre **Tareas del sistema**. Señala la primera página sin criterios.
2. **10–35 s.** Elige **Completada**, muestra el total filtrado y una página posterior. Selecciona **Alta** con estado abierto, y luego combina **Alta** con **Completada**. Usa **Limpiar filtros** para recuperar el listado inicial.
3. **35–60 s.** Abre `TaskFilterStrategy` y las dos entradas del registro. Muestra la línea agregada para prioridad y las huellas idénticas del handler, el compositor y el repositorio. Explica qué parte cambia para extender el filtro y cómo conserva la autorización y la paginación.

Las [capturas y pruebas](pruebas.md#fase-03--filtros-administrativos-extensibles) muestran el recorrido ejecutado.

## L · Sustitución de Liskov — Cumplido para las operaciones personales

**Hallazgo SOLID-003.** El router exigía `TaskRepository`, incluida su dependencia privada de PostgreSQL y operaciones administrativas que el consumidor no usa. El doble anterior de `Pool` permitía comprobar algunas respuestas HTTP, pero faltaba una implementación alternativa que reprodujera el comportamiento de tareas. La compilación de caracterización rechazó el contrato personal al pasarlo al router antes de ajustar su firma. [Diagnóstico inicial](auditoria-tecnica.md#solid)

### Implementación de la Fase 04

`PersonalTaskRepository` define las cinco operaciones que usa `tasksRouter`. PostgreSQL implementa el contrato con las consultas existentes y desde la Fase 06 se construye en `server.ts`. `InMemoryTaskRepository` usa un `Map`, ordena sus filas y devuelve copias independientes mediante `structuredClone`. El router recibe el contrato en su firma e invoca los mismos handlers con ambas implementaciones. Los comentarios `SOLID - LSP` en el contrato y los dos adaptadores identifican estas invariantes. [Contrato](../backend/src/task-repository-contract.ts#L30) · [PostgreSQL](../backend/src/task-repository.ts#L9) · [Memoria](../backend/tests/support/in-memory-task-repository.ts#L5) · [Router](../backend/src/tasks.ts#L8) · [Composición habitual](../backend/src/server.ts#L27)

| Operación | Comportamiento compartido |
| --- | --- |
| `create` | Recibe el UID autenticado y los datos completos que devuelve Zod. Genera un UUID v4 y fechas válidas de creación y actualización. El propietario sale del parámetro autenticado. |
| `list` | Devuelve solo las tareas del UID, en orden descendente de creación y de UUID si empata el instante de almacenamiento. Una cuenta sin tareas recibe `[]`. |
| `read` | Acepta un UUID válido, con sus dígitos hexadecimales en mayúscula o minúscula. Devuelve la tarea propia o `undefined` cuando está ausente o pertenece a otro UID. |
| `update` | Aplica solo los campos validados presentes a la tarea propia. Conserva los omitidos, el ID, el propietario y la fecha de creación. Devuelve la tarea actualizada o `undefined` ante ausencia o propiedad ajena. |
| `remove` | Devuelve `true` cuando elimina una tarea propia. Una tarea ajena, inexistente o ya eliminada produce `false`. |

La validación Zod ocurre antes del repositorio. Las fechas son `Date` y las diferencias de precisión de reloj entre almacenes quedan fuera de la equivalencia literal. El desempate se verifica con registros que tienen el mismo instante exacto. Una ausencia de dominio usa los valores indicados. Los fallos operativos se propagan. El consumidor traduce `undefined` y `false` a HTTP 404 sin distinguir el origen de almacenamiento. [Contrato y precondiciones](../backend/src/task-repository-contract.ts#L30) · [SQL parametrizado](../backend/src/task-repository.ts#L16) · [Respuestas HTTP](../backend/src/tasks.ts#L17)

`testRepositoryContract` recibe una fábrica y ejecuta los mismos 14 casos de repositorio y un escenario HTTP para cada implementación. Las pruebas de persistencia solo inspeccionan tareas, booleanos y ausencias. La prueba HTTP monta el router y el middleware de errores reales con una identidad sintética controlada, y verifica creación, edición parcial, consulta, 404 frente a otra cuenta o un UUID ausente y borrado. La regresión Playwright comprueba autenticación y roles con Firebase Emulator aparte. [Suite compartida](../backend/tests/task-repository-contract.test.ts#L19) · [Sustitución HTTP](../backend/tests/task-repository-contract.test.ts#L130) · [Resultados por implementación](screenshots/fase-04/contrato-y-consumidor.txt)

**Resultado.** PostgreSQL real **14/14** y memoria **14/14** en persistencia. El mismo caso de router aprobó con ambos. Vitest completo **42/42**, Playwright **15/15** y CP15 aprobada. La alternativa en memoria pertenece al código de pruebas. Durabilidad, concurrencia, transacciones, listado administrativo, filtros y estadísticas quedan fuera del contrato personal. PostgreSQL conserva esas capacidades en la aplicación habitual.

### Demostración LSP de un minuto

1. **0–15 s.** Muestra `PersonalTaskRepository`, sus dos implementaciones y la firma de `tasksRouter`.
2. **15–35 s.** Con PostgreSQL temporal ya iniciado, ejecuta `npm.cmd test -- backend/tests/task-repository-contract.test.ts --reporter=verbose`. Señala que ambos adaptadores recorren la misma función de pruebas.
3. **35–60 s.** Identifica LSP-CP04 a LSP-CP06 y LSP-HTTP01 en ambos informes. Explica que otra cuenta obtiene ausencia o rechazo de persistencia y el mismo 404 en HTTP, mientras la tarea propia conserva sus datos.

La [preparación exacta de PostgreSQL y el comando](pruebas.md#reproducir-la-suite-con-ambos-adaptadores) dejan la base lista antes del minuto de defensa.

## I · Segregación de interfaces — Cumplido en los consumidores evaluados

### Implementación de la Fase 05

En la referencia `a2735e43`, las rutas personales ya dependían de `PersonalTaskRepository` gracias a LSP. Cada handler capturaba sus cinco operaciones aunque los GET solo leían y las mutaciones solo escribían. Los handlers ADMIN capturaban el repositorio concreto completo. `countUsers` y el listado de usuarios recibían un tipo Firebase con `verifyIdToken` y `getUser` además de `listUsers`. Los dos guards ya consumían un método cada uno. [Matriz de consumidores, operaciones disponibles, utilizadas y sobrantes](screenshots/fase-05/matriz-consumidores.md)

- `TaskReader` y `TaskWriter` delimitan las operaciones de los dos grupos de rutas personales. `tasksRouter` usa la composición `PersonalTaskRepository` para montarlos en un único router. El mismo repositorio PostgreSQL y el adaptador en memoria siguen satisfaciendo ese contrato personal. [Contratos](../backend/src/task-repository-contract.ts#L15) · [Consumidores HTTP](../backend/src/tasks.ts#L8)
- `AdminTaskReader` expone `listSystem`. `TaskStatusReader` expone `countByStatus`. Cada consulta recibe su capacidad y `createApp` conserva el montaje detrás de `requireAdmin`. Los filtros parametrizados, totales y paginación permanecen en el repositorio existente. [Handlers ADMIN](../backend/src/admin-handlers.ts#L50) · [Montaje de las rutas](../backend/src/app.ts#L61)
- `UserLister` conserva los argumentos de `Auth.listUsers`, el cursor de respuesta y los campos que usa el listado. `countUsers` suma los tamaños de página, pide lotes de 1000 y avanza con `pageToken`. Los dobles de ISP-CP03 a ISP-CP05 implementan solo `listUsers` y cubren una página, varias y cero usuarios. [Contrato](../backend/src/auth-contract.ts#L30) · [Recuento](../backend/src/admin-handlers.ts#L13) · [Pruebas](../backend/tests/isp.test.ts)

Los comentarios `SOLID - ISP` señalan las capacidades de lectura y escritura en `tasks.ts` y las consultas de Firebase y PostgreSQL en `admin-handlers.ts`. ISP-CP07 usa igualdad estricta de tipos para comprobar las operaciones accesibles en las firmas de producción. Las pruebas HTTP con dobles ejercitan esos consumidores. La autenticación, los roles, el aislamiento por propietario y la persistencia se verifican aparte en la regresión. [Resultados de la Fase 05](pruebas.md#fase-05--segregación-de-interfaces)

**Límites.** El montaje completo de tareas requiere ambas capacidades. El recuento comparte la forma de página con el listado administrativo y su coste sigue dependiendo del número de páginas. La sustitución LSP abarca el contrato personal.

### Demostración ISP de un minuto

1. **0–15 s.** Ejecuta `git show a2735e43:backend/src/app.ts` y muestra que `countUsers` recibía `FirebaseAuth` pese a que su única llamada era `listUsers`.
2. **15–40 s.** Muestra `UserLister` y ejecuta `npm.cmd test -- backend/tests/isp.test.ts -t countUsers --reporter=verbose`. Señala el doble de un método, el cursor de la segunda página y el total esperado.
3. **40–60 s.** Abre `registerTaskReads` y `registerTaskWrites`. Explica que el primero recibe `list` y `read`, y el segundo recibe las tres mutaciones. La comprobación estática confirma que las firmas solo exponen esas operaciones. [Comandos completos](pruebas.md#reproducir-las-pruebas-de-isp)

## D · Inversión de dependencias — Cumplido en la composición y los consumidores evaluados

### Implementación de la Fase 06

En `1f26ac3`, `server.ts` ya inyectaba el pool y el SDK. `createApp` todavía importaba y construía `TaskRepository` y ejecutaba `SELECT 1`. Los guards y el listado tenían firmas derivadas del SDK. [Matriz antes y después](screenshots/fase-06/matriz-dependencias.md)

`AppDependencies` agrupa el CRUD personal, las consultas ADMIN separadas, tres capacidades de identidad y una función de salud. `createApp` monta Express, distribuye cada capacidad a su consumidor y conserva el middleware de errores. `server.ts` construye un solo repositorio con el pool que ya usa el migrador, inyecta una función que ejecuta `SELECT 1` y conecta una sola instancia de Firebase Admin con `TokenVerifier`, `AdminAccountReader` y `UserLister`. El SDK satisface los tipos de la aplicación sin adaptadores de traducción adicionales. Los comentarios `SOLID - DIP` identifican el consumo en la fábrica y la construcción en el arranque. [Contrato y Express](../backend/src/app.ts#L12) · [Composición](../backend/src/server.ts#L27) · [Contratos de autenticación](../backend/src/auth-contract.ts)

El verificador solicita control de revocación y el guard ADMIN contrasta el permiso vigente. Salud responde 200 con `data.status: ok` si la función completa y 500 genérico si falla. La prueba de montaje alternativo usa el repositorio en memoria, dobles de cada capacidad y la app Express completa. DIP-CP01 a DIP-CP09 verifican ese montaje. DIP-CP10 usa el proceso real en Compose con PostgreSQL y Auth Emulator. [Pruebas HTTP](../backend/tests/http.test.ts) · [Resultados](screenshots/fase-06/resultados-pruebas.txt)

**Límites.** Los contratos de identidad reflejan los datos y los errores que consumen los guards, incluidos los códigos de Firebase que hoy se traducen a 401. La salud de la API comprueba PostgreSQL. La autenticación del proveedor se verificó con el emulador. Las migraciones, el SDK y el driver permanecen en infraestructura.

## Validación consolidada y defensa SOLID

La [tabla consolidada](screenshots/fase-06/solid-consolidado.md) reúne el estado de SOLID-001 a SOLID-005, el problema inicial, las funciones y comentarios académicos, las pruebas y el límite de cada evidencia.

### Recorrido de tres minutos

Prepara las pestañas de código y deja completada la suite PostgreSQL de LSP. Usa sus resultados para mostrar ambas implementaciones dentro del tiempo de exposición.

| Tiempo | Qué mostrar y decir | Comando o evidencia |
| --- | --- | --- |
| 0:00–0:30 · SRP | Sigue un PATCH desde `registerTaskWrites` a `updateTask` de Zod y `TaskRepository.update`. Cada módulo concentra un motivo de cambio | En la pila de pruebas, `npm.cmd run test:e2e -- tests/e2e/tasks.spec.ts -g SRP` |
| 0:30–1:00 · OCP | Muestra `taskFilterStrategies` y `composeTaskFilters`. La prioridad se registró con la misma lógica que el estado | `npm.cmd test -- backend/tests/task-filters.test.ts` |
| 1:00–1:30 · LSP | Abre `PersonalTaskRepository`, compara PostgreSQL con memoria y señala el mismo resultado funcional del router | `npm.cmd test -- backend/tests/task-repository-contract.test.ts --reporter=verbose` con [PostgreSQL temporal preparado](pruebas.md#reproducir-la-suite-con-ambos-adaptadores) |
| 1:30–2:00 · ISP | Abre `countUsers` y `UserLister`. El doble aporta un solo método y el recuento sigue el cursor | `npm.cmd test -- backend/tests/isp.test.ts -t countUsers` |
| 2:00–3:00 · DIP | Abre `server.ts` y señala el pool, el SDK, el repositorio y la función de salud. Pasa a `AppDependencies` y muestra los dobles de `http.test.ts` y el CRUD en memoria montado con Express | `npm.cmd test -- backend/tests/http.test.ts -t DIP --reporter=verbose` |

Los comandos que escriben datos usan [una pila temporal](pruebas.md#fase-06--inversión-de-dependencias). La defensa y la evidencia describen los componentes revisados.

## Propuesta para la Fase 07 · Atomicidad

`tasks` tiene una clave UUID, UID del propietario, estado y fechas. `TaskRepository.update` usa hoy un solo `UPDATE` parametrizado con el UID autenticado y el ID. Para demostrar atomicidad de negocio, registrar una transición de estado y la actualización asociada en la misma transacción. [Esquema](../backend/migrations/001_tasks.sql#L1) · [Actualización actual](../backend/src/task-repository.ts#L39)

1. Proponer `task_history` con ID de evento, FK `task_id`, estado anterior, estado nuevo, UID del actor y fecha del evento. Con `ON DELETE CASCADE`, el historial acompaña a la tarea durante su vida y se elimina con ella, preservando el borrado físico. Registrar solo transiciones efectivas. Mantener los estados permitidos por el esquema y evitar copias de títulos o descripciones.
2. Mantener el contrato de actualización personal y resolver la transacción dentro del adaptador PostgreSQL, con un cliente obtenido del pool. Usar `BEGIN`, leer la tarea del propietario con bloqueo de fila para obtener su estado anterior, ejecutar el parche y, si cambió el estado, insertar el evento con el mismo cliente. Confirmar con `COMMIT`. Al fallar, intentar `ROLLBACK`, conservar el fallo original y devolver o descartar el cliente en `finally` según el resultado de la limpieza. Una tarea ajena o ausente conserva el resultado previsto y queda sin evento.
3. Usar PostgreSQL desechable para probar confirmación de ambos cambios y rollback. Instalar únicamente allí un trigger de prueba en `task_history` que rechace el INSERT. Verificar desde otra conexión que, tras el fallo, el estado, la fecha de actualización y el número de eventos permanecen iguales. Retirar el trigger en la limpieza del ensayo. El montaje HTTP habitual conserva sus contratos y la inyección actual.
4. La Fase 08 ampliaría las restricciones e invariantes. La Fase 09 incorporaría una versión esperada y una prueba coordinada con dos clientes. La Fase 10 verificaría tarea e historial tras recrear PostgreSQL con el mismo volumen. [Propuesta ACID](acid.md#propuesta-para-fases-07-a-10--historial-de-operaciones)
