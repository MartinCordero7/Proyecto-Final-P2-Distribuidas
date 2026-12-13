# Principios SOLID en SecureTask 2.0

La [auditoría de la Fase 01](auditoria-tecnica.md) fijó el diagnóstico inicial. La Fase 02 demostró responsabilidad única en tareas y la Fase 03 comprobó abierto/cerrado en el listado administrativo. La Fase 04, basada en `f874bf20d1fcae0c6ac087703c3457b1721748a0`, demuestra sustitución en las operaciones personales. ISP y DIP conservan su evaluación anterior.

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
| `app.ts` | Mantiene el ensamblado de Express y las rutas administrativas. Instancia el repositorio importado y reutiliza el esquema de paginación de tareas. La validación del cursor de usuarios permanece en este módulo. [Composición](../backend/src/app.ts#L29) · [Listados y estadísticas ADMIN](../backend/src/app.ts#L63) |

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

Cada `TaskFilterStrategy` declara el nombre de su parámetro, un esquema Zod y una columna fija de la aplicación. `taskFilterShape` incorpora al esquema estricto los parámetros registrados como opcionales. `composeTaskFilters` recorre el registro, une las condiciones con `AND` y devuelve el fragmento SQL y los valores en estructuras separadas. El comentario `SOLID - OCP` identifica ese compositor como el componente estable. El router sigue a cargo de HTTP, el esquema valida la consulta y el repositorio ejecuta SQL, de acuerdo con SRP. [Contrato y compositor](../backend/src/task-filters.ts#L3) · [Registro](../backend/src/task-filter-strategies.ts#L5) · [Validación](../backend/src/task-input.ts#L23) · [Handler](../backend/src/app.ts#L84)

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

`PersonalTaskRepository` define las cinco operaciones que usa `tasksRouter`. PostgreSQL implementa el contrato con las consultas existentes y se sigue construyendo en `createApp`. `InMemoryTaskRepository` usa un `Map`, ordena sus filas y devuelve copias independientes mediante `structuredClone`. El router recibe el contrato en su firma e invoca los mismos handlers con ambas implementaciones. Los comentarios `SOLID - LSP` en el contrato y los dos adaptadores identifican estas invariantes. [Contrato](../backend/src/task-repository-contract.ts#L15) · [PostgreSQL](../backend/src/task-repository.ts#L9) · [Memoria](../backend/tests/support/in-memory-task-repository.ts#L5) · [Router](../backend/src/tasks.ts#L8) · [Composición habitual](../backend/src/app.ts#L30)

| Operación | Comportamiento compartido |
| --- | --- |
| `create` | Recibe el UID autenticado y los datos completos que devuelve Zod. Genera un UUID v4 y fechas válidas de creación y actualización. El propietario sale del parámetro autenticado. |
| `list` | Devuelve solo las tareas del UID, en orden descendente de creación y de UUID si empata el instante de almacenamiento. Una cuenta sin tareas recibe `[]`. |
| `read` | Acepta un UUID válido, con sus dígitos hexadecimales en mayúscula o minúscula. Devuelve la tarea propia o `undefined` cuando está ausente o pertenece a otro UID. |
| `update` | Aplica solo los campos validados presentes a la tarea propia. Conserva los omitidos, el ID, el propietario y la fecha de creación. Devuelve la tarea actualizada o `undefined` ante ausencia o propiedad ajena. |
| `remove` | Devuelve `true` cuando elimina una tarea propia. Una tarea ajena, inexistente o ya eliminada produce `false`. |

La validación Zod ocurre antes del repositorio. Las fechas son `Date` y las diferencias de precisión de reloj entre almacenes quedan fuera de la equivalencia literal. El desempate se verifica con registros que tienen el mismo instante exacto. Una ausencia de dominio usa los valores indicados. Los fallos operativos se propagan. El consumidor traduce `undefined` y `false` a HTTP 404 sin distinguir el origen de almacenamiento. [Contrato y precondiciones](../backend/src/task-repository-contract.ts#L15) · [SQL parametrizado](../backend/src/task-repository.ts#L16) · [Respuestas HTTP](../backend/src/tasks.ts#L17)

`testRepositoryContract` recibe una fábrica y ejecuta los mismos 14 casos de repositorio y un escenario HTTP para cada implementación. Las pruebas de persistencia solo inspeccionan tareas, booleanos y ausencias. La prueba HTTP monta el router y el middleware de errores reales con una identidad sintética controlada, y verifica creación, edición parcial, consulta, 404 frente a otra cuenta o un UUID ausente y borrado. La regresión Playwright comprueba autenticación y roles con Firebase Emulator aparte. [Suite compartida](../backend/tests/task-repository-contract.test.ts#L19) · [Sustitución HTTP](../backend/tests/task-repository-contract.test.ts#L130) · [Resultados por implementación](screenshots/fase-04/contrato-y-consumidor.txt)

**Resultado.** PostgreSQL real **14/14** y memoria **14/14** en persistencia. El mismo caso de router aprobó con ambos. Vitest completo **42/42**, Playwright **15/15** y CP15 aprobada. La alternativa en memoria pertenece al código de pruebas. Durabilidad, concurrencia, transacciones, listado administrativo, filtros y estadísticas quedan fuera del contrato personal. PostgreSQL conserva esas capacidades en la aplicación habitual.

### Demostración LSP de un minuto

1. **0–15 s.** Muestra `PersonalTaskRepository`, sus dos implementaciones y la firma de `tasksRouter`.
2. **15–35 s.** Con PostgreSQL temporal ya iniciado, ejecuta `npm.cmd test -- backend/tests/task-repository-contract.test.ts --reporter=verbose`. Señala que ambos adaptadores recorren la misma función de pruebas.
3. **35–60 s.** Identifica LSP-CP04 a LSP-CP06 y LSP-HTTP01 en ambos informes. Explica que otra cuenta obtiene ausencia o rechazo de persistencia y el mismo 404 en HTTP, mientras la tarea propia conserva sus datos.

La [preparación exacta de PostgreSQL y el comando](pruebas.md#reproducir-la-suite-con-ambos-adaptadores) dejan la base lista antes del minuto de defensa.

## I · Segregación de interfaces — Parcialmente cumplido

`authenticate` depende solo de `verifyIdToken` y `requireAdmin` solo de `getUser`. `TaskRepository` consume `query` y `changeAdminRole` delimita sus operaciones de administración de identidad. En cambio, `countUsers` se declara con `FirebaseAuth` aunque solo usa `listUsers`, y `tasksRouter` recibe un repositorio que también ofrece operaciones de lectura de sistema que el router personal nunca invoca. `Task` acopla su representación al contrato de filas de `pg`. [Contratos de guards, líneas 33 y 49](../backend/src/auth.ts#L33) · [Contratos y consumidor, líneas 14–26](../backend/src/app.ts#L14) · [Rol CLI, líneas 3–6](../backend/src/admin-role.ts#L3) · [Filas y consultas](../backend/src/task-repository.ts#L4) · [Rutas personales](../backend/src/tasks.ts#L8)

- **Mejora.** Definir contratos acotados para verificación, consulta/listado de identidad y CRUD personal frente a consultas administrativas, donde exista un consumidor que los justifique. Las operaciones de rol quedan en su CLI.
- **Pruebas.** Compilar handlers y dobles que exponen únicamente las operaciones usadas, y repetir los escenarios USER y ADMIN sin cambiar su semántica.
- **Defensa.** Ejecutar un caso personal con un doble que suministra solo las operaciones personales y mostrar que las consultas administrativas usan su contrato propio.

### Propuesta para la Fase 05

Partir de los consumidores existentes. Si las rutas de consulta y los handlers de escritura necesitan dobles distintos, separar dentro de `PersonalTaskRepository` las capacidades de lectura (`list`, `read`) y escritura (`create`, `update`, `remove`). La fábrica `tasksRouter` puede recibir la composición de ambas capacidades mientras monte todas las rutas. PostgreSQL conservaría una única implementación. [Contrato personal](../backend/src/task-repository-contract.ts#L21) · [Rutas](../backend/src/tasks.ts#L8)

Las consultas ADMIN tienen otra finalidad. El listado usa `listSystem` y el resumen usa `countByStatus`. Definir el contrato de lectura que cada consumidor utilice cuando se separe esa composición. `countUsers` solo necesita `listUsers`, aunque recibe un tipo de Auth con más métodos. Reducir esa dependencia es un segundo caso comprobable. [Consumidores administrativos](../backend/src/app.ts#L19) · [Listado y resumen](../backend/src/app.ts#L84)

Probar los consumidores con dobles que expongan solo las operaciones requeridas. Repetir CP11 a CP14 y los filtros de OCP. Mantener las consultas, los guards y la suite LSP compartida evita duplicar lógica durante la segregación.

## D · Inversión de dependencias — Parcialmente cumplido

`server.ts` construye `Pool` e inicializa Firebase antes de inyectar ambos en `createApp`. Eso permite montar Express con dobles y concentra las conexiones en el arranque. `createApp` todavía construye `TaskRepository` y sus dependencias se declaran a partir de `Pool` y `Auth`. `identityFrom` consume `DecodedIdToken` del proveedor y la representación de tareas usa un tipo de fila de `pg`. La política HTTP depende de detalles de persistencia e identidad aunque las instancias lleguen por parámetros. [Composición, líneas 6–26](../backend/src/server.ts#L6) · [Dependencias y fábrica](../backend/src/app.ts#L14) · [Identidad, líneas 22–39](../backend/src/auth.ts#L22) · [Tipo de fila, líneas 4–13](../backend/src/task-repository.ts#L4)

- **Mejora.** Mover el ensamblado de los adaptadores concretos al arranque y hacer que los consumidores dependan de contratos propios. Mantener la creación de `Pool` y del SDK en el borde. Emplear inyección explícita sin contenedor adicional.
- **Pruebas.** Construir la app de prueba con contratos de aplicación y dobles, sin inicializar Firebase ni abrir PostgreSQL. Ejecutar luego Playwright en la composición real del emulador.
- **Defensa.** Señalar la dirección de los imports, intercambiar un adaptador desde la composición y ejecutar un caso HTTP con el doble y otro con Docker.
