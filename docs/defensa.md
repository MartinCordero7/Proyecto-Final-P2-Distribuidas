# Defensa de SecureTask 2.0 · 15 minutos

## Preparación antes de exponer

Prepara la [pila desechable](pruebas.md#preparar-la-pila-acid) con .env local, dependencias, Chromium y los cuatro servicios principales saludables. Añade el [perfil de observabilidad del laboratorio](pruebas.md#fases-12-a-15--observabilidad). Usa la web en 18085, Auth Emulator en 9299, Grafana en 13001 y PostgreSQL de pruebas en 15434. Evita mostrar el archivo local de accesos en el proyector.

```powershell
node scripts/test-persistence.mjs --project securetask-p2-acid-validation --validate-only
node scripts/prepare-defense.mjs --project securetask-p2-acid-validation
```

El segundo comando valida el proyecto y prepara dos cuentas sintéticas, tres tareas de estados y prioridades distintos, dos transiciones y un conflicto. `.local/defensa/accesos.json` contiene los accesos locales y los IDs de solicitud. Usa dos contextos de navegador para las sesiones USER y ADMIN. Deja abiertas las ventanas de código, Grafana y la terminal con el entorno SQL de pruebas. Si la sesión de Grafana todavía no está activa, ingresa con el usuario local y su configuración de laboratorio.

## Cronograma

| Tiempo | Bloque y acción |
| --- | --- |
| 00:00–00:55 | Presenta la tarea académica y el [diagrama](../README.md#arquitectura). Ubica el navegador, Express, Auth y PostgreSQL. Distingue los dos trabajos SQL y los servicios de telemetría. |
| 00:55–03:45 | SOLID. Abre las cinco referencias abreviadas y ejecuta la selección de pruebas o muestra su salida ya preparada. |
| 03:45–07:35 | ACID. Recorre rollback, restricción, conflicto y huella persistente. Muestra el panel de historial con una tarea sintética. |
| 07:35–09:20 | Excepciones. Muestra 400, 401/403, 409, 500 y 503. Ejecuta casos focalizados y abre la evidencia de recuperación. |
| 09:20–12:20 | Observabilidad. Guarda una transición, sigue la métrica, el log y la traza, y muestra el conflicto de versión. |
| 12:20–14:25 | Autenticación y Docker. Contrasta USER con ADMIN, muestra salud y volúmenes, y ejecuta el rechazo SQL. |
| 14:25–15:00 | Reserva para una demora de exportación, una pregunta o una evidencia de respaldo. |

## SOLID

| Principio | Qué abrir y explicar | Comprobación |
| --- | --- | --- |
| SRP | En [tasks.ts](../backend/src/tasks.ts#L7) muestra el comentario `SOLID - SRP` y el PATCH. [task-input.ts](../backend/src/task-input.ts#L5) decide si la entrada es válida. [TaskRepository](../backend/src/task-repository.ts#L15) persiste. | `npm.cmd run test:e2e -- tests/e2e/tasks.spec.ts -g SRP`. [Contrato HTTP](screenshots/fase-02/contrato-http.txt) |
| OCP | En [task-filters.ts](../backend/src/task-filters.ts#L15) muestra `composeTaskFilters`. Los criterios se incorporan mediante el registro de estrategias con esquemas Zod y columnas permitidas. | `npm.cmd test -- backend/tests/task-filters.test.ts`. [Comparación OCP](screenshots/fase-03/etapas-ocp.txt) |
| LSP | En [task-repository-contract.ts](../backend/src/task-repository-contract.ts#L47) muestra `PersonalTaskRepository` y su comentario. El mismo consumidor recibe PostgreSQL o memoria. Ambos respetan propiedad, ausencia, edición, versión e historial. | `npm.cmd test -- backend/tests/task-repository-contract.test.ts`. [Contrato y consumidor](screenshots/fase-04/contrato-y-consumidor.txt) |
| ISP | En [admin-handlers.ts](../backend/src/admin-handlers.ts#L12) muestra `countUsers` y el comentario de segregación. Su dependencia expone `listUsers`. Contrasta con lectura y escritura de tareas. | `npm.cmd test -- backend/tests/isp.test.ts`. [Matriz de consumidores](screenshots/fase-05/matriz-consumidores.md) |
| DIP | En [server.ts](../backend/src/server.ts#L48) muestra la composición concreta. [createApp](../backend/src/app.ts#L28) recibe `AppDependencies` y permite pruebas con dobles. | `npm.cmd test -- backend/tests/http.test.ts -t DIP`. [Validación](screenshots/fase-06/solid-consolidado.md) |

Para agrupar OCP, LSP, ISP y DIP en Windows, usa la llamada directa de Vitest disponible en la [guía rápida](guia-rapida-defensa.md). Los patrones con `|` requieren evitar el paso por `npm.cmd`. SRP se demuestra aparte con el endpoint PATCH o la prueba de navegador.

## ACID

1. **Atomicidad.** Abre [`updateTransaction`](../backend/src/task-repository.ts#L43). Sigue el mismo cliente desde BEGIN hasta COMMIT. ACI-CP02 instala un trigger en el laboratorio, falla el INSERT en el historial y comprueba la fila y los eventos tras rollback.
2. **Consistencia.** Abre [002_task_history.sql](../backend/migrations/002_task_history.sql). Muestra la clave foránea, la unicidad por tarea y versión y la restricción de transición efectiva. CON-CP03 comprueba el rechazo de valores inválidos con SQLSTATE `23514`.
3. **Aislamiento.** Abre el [bloqueo de fila y la comparación de versión](../backend/src/task-repository.ts#L148). AIS-CP03 observa dos sesiones en espera y después un HTTP 200, un 409 y un solo evento. AIS-CP04 verifica que un lector externo ve el estado confirmado.
4. **Durabilidad.** Muestra una tarea en versión 3 con dos eventos y la huella idéntica tras reinicio y recreación. La prueba de interrupción recupera el mismo volumen. Lleva la [salida de durabilidad](screenshots/fase-18/regresion.txt) ya abierta. Ejecuta el reinicio completo únicamente si hay margen y en el laboratorio.

```powershell
$vt = './node_modules/vitest/vitest.mjs'
node $vt run backend/tests/task-acid.test.ts -t 'ACI-CP02|CON-CP03|AIS-CP03|AIS-CP04' --reporter=verbose
```

## Excepciones

Muestra [`handleError`](../backend/src/errors.ts) y la clasificación en [PostgreSQL](../backend/src/postgres.ts) y [Firebase](../backend/src/firebase.ts). Usa la terminal para una petición sin credenciales. Ejecuta los casos HTTP seleccionados con dependencias controladas para validación, conflicto, fallo inesperado y conexión temporalmente no disponible. El 500 devuelve un mensaje interno genérico y el 503 comunica una dependencia temporalmente indisponible. Abre la [recuperación real en el laboratorio](screenshots/fase-18/regresion.txt) para completar el recorrido. La prueba de interrupción completa dura más que los casos focalizados.

```powershell
curl.exe -i --max-time 5 http://127.0.0.1:18085/api/tasks
node $vt run backend/tests/http.test.ts -t 'EXC-CP01|EXC-CP04|EXC-CP08|EXC-CP09|EXC-CP10|EXC-CP11'
```

## Observabilidad

1. Abre **SecureTask 2.0 — Observabilidad**. Usa **Últimos 15 minutos** para la operación en vivo. Si el escenario se sembró antes, amplía a **Última hora** para sus eventos.
2. Edita **Verificar telemetría** y cambia su estado. En el dashboard muestra **Operaciones confirmadas** y **Resultados transaccionales**. Usa las incidencias almacenadas para respaldar el 409 del escenario preparado.
3. En **Explore → Loki** localiza `task.state_changed`. Si hay varios cambios, filtra por `request_id`, visible como respuesta `X-Request-ID` en la pestaña Red de las herramientas del navegador.
4. Abre **Traza en Tempo** desde el log o pega `trace_id` en **Explore → Tempo**. Señala el span del PATCH, `task.update` y los spans PostgreSQL, incluido `COMMIT`. El ensayo obtuvo las señales tras varios segundos. Reserva hasta 20 segundos para la exportación y el scrape antes de abrir el respaldo.

```promql
sum by (operation) (increase(securetask_task_operations_total[5m]))
sum by (result) (increase(securetask_transactions_total[5m]))
sum(increase(securetask_version_conflicts_total[5m]))
```

```logql
{service_name="securetask-api"} | json | event="task.state_changed"
{service_name="securetask-api"} | json | event="task.version_conflict"
```

```traceql
{ name = "task.update" }
```

[Captura del dashboard](screenshots/fase-15/dashboard.png) · [Log real](screenshots/fase-15/explore-loki.png) · [Traza real](screenshots/fase-15/explore-tempo.png)

## Autenticación y Docker

Abre el panel de USER y la sesión ADMIN preparada. Muestra una ruta protegida y el 401 de una petición sin token. La retirada de ADMIN y el rechazo de acceso ajeno están verificados en [la Fase 16](screenshots/fase-16/autenticacion.txt). En Docker muestra cuatro servicios principales, los trabajos `db-bootstrap` y `db-migrate` terminados en 0 y los volúmenes del proyecto de laboratorio. Ejecuta `PRIV-CP04` para obtener `42501` con la cuenta de aplicación. Todo el recorrido de autenticación usa el emulador y datos sintéticos. La validación manual de Firebase real se presenta mediante el [registro de la Fase 21](validacion-firebase-real.md).

## Riesgos y respaldo

| Riesgo | Preparación o alternativa |
| --- | --- |
| Construcción y descarga de Chromium | Deja el entorno preparado antes del turno. No incluyas la instalación en el cronograma. |
| Demora de OTLP o de Prometheus | Conserva abierto un log y su traza ya consultados. Usa una ventana temporal acorde al estado de la pila. |
| 429 tras muchas solicitudes | Evita ejecutar el recorrido completo de Playwright justo antes de la exposición. Respeta la ventana de un minuto del limitador. |
| Recuperación de dependencias o reinicio | Muestra el resultado registrado y los comandos reproducibles. Ejecuta reinicios solo sobre la pila desechable. |
| Falta de conectividad o autorización para Firebase real | Continúa con el emulador y muestra el registro documental de la validación real. |
| Sesiones USER y ADMIN mezcladas | Mantén contextos de navegador independientes y confirma el rol visible antes de empezar. |

[Tiempos y resultados del ensayo técnico](screenshots/fase-18/ensayo.txt) · [Evidencias por requisito](evidencias.md) · [Guía rápida](guia-rapida-defensa.md)

## Preguntas técnicas

| Pregunta | Respuesta |
| --- | --- |
| ¿Por qué es una aplicación distribuida? | Navegador, proxy, proceso de API, servicio de identidad y base de datos se comunican por red. Los componentes tienen ciclos de fallo distintos. |
| ¿Por qué no son microservicios? | Tareas, historial y administración se ejecutan en un solo backend Express y usan la misma base de aplicación. |
| ¿Dónde se aplica SRP? | La validación está en los esquemas, HTTP en el router y SQL en el repositorio. |
| ¿Cómo se demuestra OCP? | El compositor consume estrategias declaradas. Estado y prioridad reutilizan el mismo algoritmo parametrizado. |
| ¿Por qué LSP requiere algo más que interfaces? | Las dos implementaciones deben respetar el mismo comportamiento observable, por ejemplo devolver ausencia para un recurso ajeno o rechazar una versión obsoleta. |
| ¿Qué diferencia hay entre ISP y DIP? | ISP reduce cada contrato a lo que necesita su consumidor. DIP hace que la aplicación dependa de esos contratos y resuelve los adaptadores en el arranque. |
| ¿Cómo se garantiza la atomicidad? | Un único cliente ejecuta BEGIN, UPDATE, INSERT de historial y COMMIT. |
| ¿Qué ocurre si falla el INSERT? | Se revierte la transacción. El estado, versión e historial previo permanecen. |
| ¿Qué garantiza la consistencia? | PostgreSQL aplica restricciones e integridad referencial. La API comprueba formatos, identidad y permisos. |
| ¿Por qué READ COMMITTED? | La prueba comprueba lectura de datos ya confirmados. En la fila editada, el bloqueo serializa la comprobación de versión. |
| ¿Cómo se evitan actualizaciones perdidas? | Quien adquiere el bloqueo compara la última versión con la esperada. Solo un competidor que presenta esa versión modifica la fila. |
| ¿Qué ocurre con una versión obsoleta? | La API devuelve HTTP 409 y React permite recuperar la versión actual conservando el borrador. |
| ¿Qué garantiza la durabilidad ensayada? | La respuesta exitosa llega después de COMMIT. PostgreSQL recupera el estado confirmado desde el volumen conservado. |
| ¿Reiniciar equivale a perder el volumen? | El reinicio vuelve a usar los mismos datos y WAL. Perder el volumen elimina esa base de recuperación. |
| ¿Cómo se clasifican las excepciones? | Los límites traducen causas conocidas. El middleware construye respuestas públicas y uniformes. |
| ¿Qué diferencia hay entre 500 y 503? | 500 trata un fallo interno inesperado. 503 indica indisponibilidad temporal identificada de una dependencia. |
| ¿Qué diferencia hay entre logs, métricas y trazas? | Un log describe un evento, una métrica muestra un agregado y una traza ordena el trabajo asociado a una solicitud. |
| ¿Cómo se correlacionan? | Loki guarda `trace_id` y permite abrir la traza en Tempo. En Prometheus se acota por operación y ventana temporal. |
| ¿Qué ocurre cuando Grafana se detiene? | Se pierde la visualización durante la parada. La API y la persistencia de tareas siguen operativas. |
| ¿Cómo se autentica un usuario? | El SDK obtiene un ID token y Express lo verifica con Firebase Admin. |
| ¿Cómo se verifica ADMIN? | Hace falta el claim en el token y el permiso vigente en la cuenta. |
| ¿Cerrar sesión equivale a revocar? | Cerrar sesión borra la sesión local. Revocar es una operación del proveedor sobre las credenciales. |
| ¿Por qué Express no utiliza el superusuario? | La cuenta de bootstrap puede gestionar la instancia. Express recibe solo los permisos requeridos por su contrato. |
| ¿Qué permisos tiene `securetask_app`? | Conexión y uso de esquema, CRUD en `tasks` y lectura e inserción en `task_history`. |
| ¿Cómo se protegen las credenciales? | Archivos locales excluidos, montaje privado de solo lectura en Firebase real, identidades SQL separadas y redacción de telemetría. |
| ¿Cuáles son los límites? | Audiencia aislada entre proyectos fuera del alcance de Firebase real, durabilidad verificada en el mismo volumen, autorización por propietario en la API y telemetría local sin certificación de carga. |
