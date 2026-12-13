# Diagnóstico SOLID

La evaluación corresponde al código del commit `2881e14449c9ec12a4782971fe5a33cb46f7747a`. «Parcialmente cumplido» indica una separación efectiva con deficiencias verificables. «No demostrado» indica que la evidencia disponible no acredita el comportamiento que exige el principio. Los comentarios de identificación y las pruebas de cada refactorización siguen pendientes. La [auditoría técnica](auditoria-tecnica.md) reúne las prioridades y los criterios de cierre.

## S · Responsabilidad única — Parcialmente cumplido

| Aspecto | Diagnóstico |
| --- | --- |
| Evidencia | `migrate` coordina exclusivamente la aplicación y el registro de migraciones. `roleFor` decide el rol a partir del claim y `authMessage` traduce errores de Firebase para la UI. `tasks.ts` cambia por tres motivos distintos. Contiene reglas de entrada y valores predeterminados, SQL y mapeo de filas, y handlers que traducen identidad, resultados y errores a HTTP. `createApp` combina composición de middleware con la administración, incluido el recuento paginado de cuentas. [Migraciones, líneas 4–23](../backend/src/migrate.ts#L4) · [Regla de rol, líneas 5–6](../backend/src/auth.ts#L5) · [Mensajes, líneas 1–24](../frontend/src/messages.ts#L1) · [Validación, líneas 6–24](../backend/src/tasks.ts#L6) · [Repositorio, líneas 26–96](../backend/src/tasks.ts#L26) · [Router, líneas 99–122](../backend/src/tasks.ts#L99) · [Administración, líneas 60–91](../backend/src/app.ts#L60) |
| Deficiencia e impacto | Los tests de validación importan un módulo que también importa Express y contiene PostgreSQL. Las firmas del repositorio derivan de los esquemas Zod del transporte HTTP y el tipo `Task` hereda `QueryResultRow`. Cambiar una regla de entrada o la representación persistida obliga a revisar el mismo módulo y amplía la superficie de regresión. [Firmas, líneas 26–55 y 65–74](../backend/src/tasks.ts#L26) · [Importación del test, líneas 1–4](../backend/tests/domain.test.ts#L1) |
| Mejora, pruebas y defensa | Ejecutar el corte localizado de la siguiente sección. Comprobar validación, respuestas, propiedad, orden y paginación con las suites existentes y pruebas de caracterización puntuales. En defensa, seguir un `PATCH` por validación, router y repositorio. Mostrar un cambio de validación localizado y una prueba del repositorio que no arranca Express. |

### Propuesta de Fase 02 · Separar las responsabilidades de tareas

| Archivo | Responsabilidad propuesta |
| --- | --- |
| `backend/src/tasks.ts` | Mantener el router HTTP. Leer el UID autenticado, validar la entrada mediante el módulo de esquemas, delegar y traducir el resultado a HTTP. Conservar 201 con `Location`, 200, 204 y 404. |
| `backend/src/task-input.ts`, nuevo | Contener esquemas de creación y parche, UUID, tipos de entrada y los valores de estados y prioridades que usan los esquemas. Mantener objeto estricto, campos opcionales, recorte, límites y defaults actuales. |
| `backend/src/task-repository.ts`, nuevo | Mover `TaskRepository`, el tipo de fila y las consultas parametrizadas de tareas personales y administrativas. Mantener `Pick<Pool, 'query'>` como dependencia actual. Consumir los tipos de entrada sin invocar los esquemas. |
| `backend/src/app.ts` y `backend/tests/domain.test.ts` | Ajustar las importaciones en la composición y en los tests de esquemas. `createApp` conserva el montaje, la instancia de repositorio y las rutas administrativas. |

Conservar Firebase, middleware, prefijo de rutas, respuestas, tipos serializados, validaciones, defaults, filtros SQL por propietario, orden estable, paginación y recuentos administrativos. Mantener Express, Zod y `pg`, y el esquema PostgreSQL existente. El corte requiere dos módulos nuevos. Operaciones futuras, contratos de sustitución y cambios transaccionales corresponden a sus fases respectivas.

- **Pruebas.** Ejecutar Vitest y Playwright con captura habilitada en una pila aislada. Cubrir de forma explícita `Location` de creación, `PATCH` vacío, 404 para tarea inexistente o de otra cuenta, 204 sin cuerpo y orden/paginación administrativa. Reusar CP08–CP14. Añadir caracterización puntual solo donde una aserción existente deje pasar una regresión.
- **Aceptación.** El router carece de SQL, el repositorio carece de dependencia de Express y los esquemas carecen de acceso a persistencia. Queda un comentario breve que identifica SRP en el límite del que se dará evidencia. Las respuestas y los efectos observables coinciden con el contrato previo y pasan las pruebas aplicables.
- **Riesgos.** Alterar valores predeterminados, perder el UID de la sesión, tratar de forma distinta un parche parcial, modificar el orden de listas o los alias de la fila, o romper imports ESM. Comparar los contratos y ejecutar la compilación de backend junto con las pruebas antes de cerrar la fase.
- **Defensa.** Mostrar el módulo original, seguir una petición de edición en los tres archivos resultantes y ejecutar una prueba de validación y CP11. Explicar qué archivo cambia ante una regla de entrada, un ajuste HTTP o una consulta SQL.

## O · Abierto/cerrado — No demostrado

`authenticate` recibe el verificador y `createApp` permite montar dobles. `authMessage` centraliza traducciones en una tabla que facilita agregar un código, aunque agregar un código sigue siendo una modificación del catálogo. En tareas, incorporar un estado toca esquemas, restricción PostgreSQL, recuento y etiquetas o iconos. Esa lista cerrada es una regla de dominio y su cambio justifica modificar el contrato. Tampoco se ha demostrado una extensión intercambiable de la política de lectura administrativa. [Verificador, líneas 33–46](../backend/src/auth.ts#L33) · [Composición, líneas 12–16 y 29–32](../backend/src/app.ts#L12) · [Mapa de mensajes, líneas 1–24](../frontend/src/messages.ts#L1) · [Estados y recuento, líneas 6–19 y 89–95](../backend/src/tasks.ts#L6) · [Restricciones, líneas 3–9](../backend/migrations/001_tasks.sql#L3) · [Etiquetas, líneas 5–6](../frontend/src/api.ts#L5) · [Iconos, líneas 8–17](../frontend/src/tasks.tsx#L8)

- **Mejora.** Evaluar un punto de extensión cuando haya una segunda regla de lectura aprobada. Un caso útil sería agregar un filtro de reporte por estado mediante un selector validado y una regla de lectura registrada que preserve paginación y autorización. Mantener fijas las operaciones CRUD y la composición principal de rutas. Resolver en Fase 03 si el caso aprobado justifica la extensión.
- **Pruebas.** Ejecutar el listado existente sin filtro y con una regla adicional. Verificar filtros desconocidos, paginación y rechazo USER, y comprobar el diff del módulo que consume la regla.
- **Defensa.** Incorporar una segunda regla de reporte dentro de la extensión prevista y mostrar las dos variantes en pruebas sin cambiar el flujo base ni sus guards.

## L · Sustitución de Liskov — No demostrado

`verifyIdToken`, `getUser`, `listUsers` y `db.query` son contratos estructurales del proveedor. El doble HTTP rechaza todos los tokens y entrega resultados mínimos de DB. Prueba los caminos seleccionados de Express, con un cast a la firma de `Pool`, y carece de una segunda implementación del contrato de tareas con comportamiento equivalente. `tasksRouter` recibe `TaskRepository`, cuya propiedad privada refuerza el acoplamiento nominal. Firebase real y emulado conservan una forma de SDK común, con garantías distintas de firma. [Dependencias, líneas 12–13](../backend/src/app.ts#L12) · [Dobles, líneas 8–17](../backend/tests/http.test.ts#L8) · [Repositorio y router, líneas 39–40 y 99–102](../backend/src/tasks.ts#L39) · [Inicialización por modo, líneas 23–36](../backend/src/firebase.ts#L23) · [Diferencia de firma en Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)

- **Mejora.** Especificar el contrato del repositorio de tareas. La identidad y un ID válidos son precondiciones en el límite definido. El contrato preserva propiedad, orden, ausencia como `undefined`, borrado booleano, parche parcial, tipos de fecha y propagación de fallos. En Fase 04, ejecutar la misma suite contra PostgreSQL y un doble en memoria con implementación de ese comportamiento. Evitar un segundo adaptador de producción sin necesidad.
- **Pruebas.** Crear, listar, leer, actualizar y borrar con el mismo conjunto de aserciones. Incluir orden, ausencia, acceso ajeno, defaults en la capa responsable, errores y paginación si forma parte del contrato.
- **Defensa.** Cambiar la implementación inyectada en la prueba de contrato y obtener los mismos resultados observables. Mostrar qué fallo señala el contrato si una implementación entrega una tarea ajena.

## I · Segregación de interfaces — Parcialmente cumplido

`authenticate` depende solo de `verifyIdToken` y `requireAdmin` solo de `getUser`. `TaskRepository` consume `query` y `changeAdminRole` delimita sus operaciones de administración de identidad. En cambio, `countUsers` se declara con `FirebaseAuth` aunque solo usa `listUsers`, y `tasksRouter` recibe un repositorio que también ofrece operaciones de lectura de sistema que el router personal nunca invoca. `Task` acopla su representación al contrato de filas de `pg`. [Contratos de guards, líneas 33 y 49](../backend/src/auth.ts#L33) · [Contratos y consumidor, líneas 12–25](../backend/src/app.ts#L12) · [Rol CLI, líneas 3–6](../backend/src/admin-role.ts#L3) · [Tareas, líneas 26–40 y 81–122](../backend/src/tasks.ts#L26)

- **Mejora.** Definir contratos acotados para verificación, consulta/listado de identidad y CRUD personal frente a consultas administrativas, donde exista un consumidor que los justifique. Las operaciones de rol quedan en su CLI.
- **Pruebas.** Compilar handlers y dobles que exponen únicamente las operaciones usadas, y repetir los escenarios USER y ADMIN sin cambiar su semántica.
- **Defensa.** Ejecutar un caso personal con un doble que suministra solo las operaciones personales y mostrar que las consultas administrativas usan su contrato propio.

## D · Inversión de dependencias — Parcialmente cumplido

`server.ts` construye `Pool` e inicializa Firebase antes de inyectar ambos en `createApp`. Eso permite montar Express con dobles y concentra las conexiones en el arranque. `createApp` todavía construye `TaskRepository` y sus dependencias se declaran a partir de `Pool` y `Auth`. `identityFrom` consume `DecodedIdToken` del proveedor y la representación de tareas usa un tipo de fila de `pg`. La política HTTP depende de detalles de persistencia e identidad aunque las instancias lleguen por parámetros. [Composición, líneas 6–26](../backend/src/server.ts#L6) · [Dependencias, líneas 12–13 y 29–32](../backend/src/app.ts#L12) · [Identidad, líneas 22–39](../backend/src/auth.ts#L22) · [Tipo de fila, líneas 26–40](../backend/src/tasks.ts#L26)

- **Mejora.** Mover el ensamblado de los adaptadores concretos al arranque y hacer que los consumidores dependan de contratos propios. Mantener la creación de `Pool` y del SDK en el borde. Emplear inyección explícita sin contenedor adicional.
- **Pruebas.** Construir la app de prueba con contratos de aplicación y dobles, sin inicializar Firebase ni abrir PostgreSQL. Ejecutar luego Playwright en la composición real del emulador.
- **Defensa.** Señalar la dirección de los imports, intercambiar un adaptador desde la composición y ejecutar un caso HTTP con el doble y otro con Docker.
