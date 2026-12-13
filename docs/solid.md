# Principios SOLID en SecureTask 2.0

La [auditoría de la Fase 01](auditoria-tecnica.md) fijó el diagnóstico sobre el commit `2881e14449c9ec12a4782971fe5a33cb46f7747a`. La Fase 02 actualiza la evidencia de responsabilidad única, sobre la base `5540109d4d7713dc3a3a71fe3237f14124f00ef6`. Los estados de OCP, LSP, ISP y DIP conservan su evaluación anterior.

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

## O · Abierto/cerrado — No demostrado

`authenticate` recibe el verificador y `createApp` permite montar dobles. `authMessage` centraliza traducciones en una tabla que facilita agregar un código, aunque agregar un código sigue siendo una modificación del catálogo. En tareas, incorporar un estado toca esquemas, restricción PostgreSQL, recuento y etiquetas o iconos. Esa lista cerrada es una regla de dominio y su cambio justifica modificar el contrato. Tampoco se ha demostrado una extensión intercambiable de la política de lectura administrativa. [Verificador, líneas 33–46](../backend/src/auth.ts#L33) · [Composición y dependencias](../backend/src/app.ts#L14) · [Mapa de mensajes, líneas 1–24](../frontend/src/messages.ts#L1) · [Estados](../backend/src/task-input.ts#L5) · [Recuento](../backend/src/task-repository.ts#L69) · [Restricciones, líneas 3–9](../backend/migrations/001_tasks.sql#L3) · [Etiquetas, líneas 5–6](../frontend/src/api.ts#L5) · [Iconos, líneas 8–17](../frontend/src/tasks.tsx#L8)

- **Mejora.** Evaluar un punto de extensión cuando haya una segunda regla de lectura aprobada. Un caso útil sería agregar un filtro de reporte por estado mediante un selector validado y una regla de lectura registrada que preserve paginación y autorización. Mantener fijas las operaciones CRUD y la composición principal de rutas. Resolver en Fase 03 si el caso aprobado justifica la extensión.
- **Pruebas.** Ejecutar el listado existente sin filtro y con una regla adicional. Verificar filtros desconocidos, paginación y rechazo USER, y comprobar el diff del módulo que consume la regla.
- **Defensa.** Incorporar una segunda regla de reporte dentro de la extensión prevista y mostrar las dos variantes en pruebas sin cambiar el flujo base ni sus guards.

### Propuesta para la Fase 03

El listado administrativo pagina todas las tareas. Cuando se acumulan páginas, identificar pendientes o tareas de alta prioridad requiere revisar resultados que no pertenecen al conjunto buscado. Un filtro del lado del servidor permitiría filtrar antes de la paginación y conservar el orden actual.

- **Componente y extensión.** Extender solo `GET /api/admin/tasks` con un selector opcional de filtro y su valor. Registrar una estrategia por filtro, cada una con validación acotada y una condición SQL fija con valores parametrizados. El flujo común aplica la estrategia antes de `LIMIT/OFFSET`. La variante sin filtro mantiene el comportamiento y la estructura de respuesta actuales.
- **Archivos previstos.** `task-input.ts` valida la consulta, `task-repository.ts` conserva la consulta base y su paginación, y un módulo específico de filtros concentra el registro. `app.ts` pasa la consulta validada al flujo administrativo en el cambio inicial, manteniendo `requireAdmin`.
- **Prueba y defensa.** Preparar tareas en distintos estados y prioridades. Probar resultados y `hasNext` sin filtro, `filter=status&value=pending` y `filter=priority&value=high` con estrategias separadas. Probar selector o valor desconocido con 400 y acceso USER con 403. En la defensa, mostrar que incorporar la segunda estrategia cambia el registro y su implementación. El handler, el guard y el flujo de paginación conservan el mismo código. [Ruta administrativa](../backend/src/app.ts#L84) · [Consulta actual](../backend/src/task-repository.ts#L61)

## L · Sustitución de Liskov — No demostrado

`verifyIdToken`, `getUser`, `listUsers` y `db.query` son contratos estructurales del proveedor. El doble HTTP rechaza todos los tokens y entrega resultados mínimos de DB. Prueba los caminos seleccionados de Express, con un cast a la firma de `Pool`, y carece de una segunda implementación del contrato de tareas con comportamiento equivalente. `tasksRouter` recibe `TaskRepository`, cuya propiedad privada refuerza el acoplamiento nominal. Firebase real y emulado conservan una forma de SDK común, con garantías distintas de firma. [Dependencias, líneas 14–15](../backend/src/app.ts#L14) · [Dobles, líneas 8–17](../backend/tests/http.test.ts#L8) · [Repositorio, líneas 19–20](../backend/src/task-repository.ts#L19) · [Router, líneas 8–11](../backend/src/tasks.ts#L8) · [Inicialización por modo, líneas 23–36](../backend/src/firebase.ts#L23) · [Diferencia de firma en Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)

- **Mejora.** Especificar el contrato del repositorio de tareas. La identidad y un ID válidos son precondiciones en el límite definido. El contrato preserva propiedad, orden, ausencia como `undefined`, borrado booleano, parche parcial, tipos de fecha y propagación de fallos. En Fase 04, ejecutar la misma suite contra PostgreSQL y un doble en memoria con implementación de ese comportamiento. Evitar un segundo adaptador de producción sin necesidad.
- **Pruebas.** Crear, listar, leer, actualizar y borrar con el mismo conjunto de aserciones. Incluir orden, ausencia, acceso ajeno, defaults en la capa responsable, errores y paginación si forma parte del contrato.
- **Defensa.** Cambiar la implementación inyectada en la prueba de contrato y obtener los mismos resultados observables. Mostrar qué fallo señala el contrato si una implementación entrega una tarea ajena.

## I · Segregación de interfaces — Parcialmente cumplido

`authenticate` depende solo de `verifyIdToken` y `requireAdmin` solo de `getUser`. `TaskRepository` consume `query` y `changeAdminRole` delimita sus operaciones de administración de identidad. En cambio, `countUsers` se declara con `FirebaseAuth` aunque solo usa `listUsers`, y `tasksRouter` recibe un repositorio que también ofrece operaciones de lectura de sistema que el router personal nunca invoca. `Task` acopla su representación al contrato de filas de `pg`. [Contratos de guards, líneas 33 y 49](../backend/src/auth.ts#L33) · [Contratos y consumidor, líneas 14–26](../backend/src/app.ts#L14) · [Rol CLI, líneas 3–6](../backend/src/admin-role.ts#L3) · [Filas y consultas](../backend/src/task-repository.ts#L4) · [Rutas personales](../backend/src/tasks.ts#L8)

- **Mejora.** Definir contratos acotados para verificación, consulta/listado de identidad y CRUD personal frente a consultas administrativas, donde exista un consumidor que los justifique. Las operaciones de rol quedan en su CLI.
- **Pruebas.** Compilar handlers y dobles que exponen únicamente las operaciones usadas, y repetir los escenarios USER y ADMIN sin cambiar su semántica.
- **Defensa.** Ejecutar un caso personal con un doble que suministra solo las operaciones personales y mostrar que las consultas administrativas usan su contrato propio.

## D · Inversión de dependencias — Parcialmente cumplido

`server.ts` construye `Pool` e inicializa Firebase antes de inyectar ambos en `createApp`. Eso permite montar Express con dobles y concentra las conexiones en el arranque. `createApp` todavía construye `TaskRepository` y sus dependencias se declaran a partir de `Pool` y `Auth`. `identityFrom` consume `DecodedIdToken` del proveedor y la representación de tareas usa un tipo de fila de `pg`. La política HTTP depende de detalles de persistencia e identidad aunque las instancias lleguen por parámetros. [Composición, líneas 6–26](../backend/src/server.ts#L6) · [Dependencias y fábrica](../backend/src/app.ts#L14) · [Identidad, líneas 22–39](../backend/src/auth.ts#L22) · [Tipo de fila, líneas 4–13](../backend/src/task-repository.ts#L4)

- **Mejora.** Mover el ensamblado de los adaptadores concretos al arranque y hacer que los consumidores dependan de contratos propios. Mantener la creación de `Pool` y del SDK en el borde. Emplear inyección explícita sin contenedor adicional.
- **Pruebas.** Construir la app de prueba con contratos de aplicación y dobles, sin inicializar Firebase ni abrir PostgreSQL. Ejecutar luego Playwright en la composición real del emulador.
- **Defensa.** Señalar la dirección de los imports, intercambiar un adaptador desde la composición y ejecutar un caso HTTP con el doble y otro con Docker.
