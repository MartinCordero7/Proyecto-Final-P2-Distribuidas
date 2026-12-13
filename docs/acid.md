# Propiedades ACID en SecureTask 2.0

Las fases 07 a 10 se ejecutaron conjuntamente. El escenario de negocio es cambiar el estado de una tarea propia y consultar su historial. Cada fase conserva sus resultados y criterios de aceptación.

## Fase 07 · Atomicidad

**Diagnóstico.** El migrador tenía una transacción explícita. La edición de tareas ejecutaba una sola sentencia, así que faltaba demostrar dos escrituras de negocio que debieran confirmarse o revertirse juntas.

**Operación.** `TaskRepository.update` obtiene un cliente del pool. En ese cliente comienza la transacción, bloquea la tarea propia y compara la versión, aplica el parche y registra una fila de historial si el estado cambió. Espera `COMMIT` antes de responder. Si falla una consulta, intenta `ROLLBACK`, preserva el error original y libera el cliente. Si falla el rollback, el pool descarta el cliente. [Transacción y consultas](../backend/src/task-repository.ts#L39)

**Demostración.** ACI-CP01 confirma el cambio y el evento. El disparador de integración de ACI-CP02 comprueba que ya se ejecutó el UPDATE y devuelve `P0702` al intentar insertar el historial. Una conexión independiente compara la fila completa y sus eventos antes y después del rollback. ACI-CP03 comprueba una edición sin cambio de estado y un parche idéntico. ACI-CP04 conserva la protección por propietario y ACI-CP05 comprueba una edición válida posterior y clientes devueltos al pool. Atomicidad abarca la tarea y su historial en PostgreSQL. [Evidencia de Atomicidad](screenshots/fase-07/atomicidad.txt)

```mermaid
flowchart TD
  A["PATCH con UID autenticado y versión esperada"] --> B["BEGIN en un cliente PostgreSQL"]
  B --> C["SELECT por UID e ID con FOR UPDATE"]
  C --> D{"¿Tarea propia y versión vigente?"}
  D -->|"Ausente o ajena"| E["COMMIT sin escrituras · HTTP 404"]
  D -->|"Versión obsoleta"| F["COMMIT sin escrituras · HTTP 409"]
  D -->|"Versión vigente"| G{"¿Hay cambios efectivos?"}
  G -->|"No"| H["COMMIT · misma tarea y versión"]
  G -->|"Sí"| I["UPDATE condicionado por UID, ID y versión"]
  I --> J{"¿Cambió el estado?"}
  J -->|"Sí"| K["INSERT del cambio y versión del UPDATE"]
  J -->|"No"| L["COMMIT · HTTP 200"]
  K --> L
  I -.->|"Fallo"| M["ROLLBACK y liberación · HTTP 500"]
  K -.->|"Fallo"| M
  L -.->|"Fallo de COMMIT"| M
```

[Abrir versión editable del flujo en draw.io](screenshots/fase-07/transaccion-acid.drawio)

## Fase 08 · Consistencia

**Diagnóstico.** Zod y PostgreSQL ya limitaban estados y prioridades. Hacían falta las restricciones del historial y pruebas que comprobasen directamente el esquema.

| Garantía | Aplicación | PostgreSQL |
| --- | --- | --- |
| Identidad y propiedad | El UID viene del token. La edición y la consulta filtran por ese UID. El cliente solo envía campos permitidos del parche. | `tasks.owner_uid` y `task_history.changed_by` son obligatorios y tienen un máximo de 128 caracteres. El actor de historial debe ser no vacío. |
| Estado y prioridad | Zod acepta los valores actuales y valida la versión como entero positivo en el rango de PostgreSQL. | Se conservan los `CHECK` de tareas. Los dos estados del evento pertenecen al mismo conjunto y deben diferir. |
| Tarea y evento | La operación usa el estado bloqueado y el estado y versión devueltos por el UPDATE. Se registra un único evento por transición efectiva. | La FK referencia una tarea existente y la cascada elimina sus eventos al borrarla. El par `task_id, task_version` es único. `tasks.version >= 1` y `task_history.task_version >= 2`. |

La correspondencia entre el actor, el propietario y la transición efectiva pertenece a la operación transaccional. Las restricciones del historial garantizan la integridad declarada de cada fila. El historial empieza con la migración `002_task_history.sql`, tiene el mismo ciclo de vida que la tarea y se presenta sin identificadores de Firebase. El índice único sirve para consultar por tarea y versión descendente. La lectura devuelve todos los cambios de estado de una tarea. Para el volumen académico actual se usa una sola consulta y se deja la paginación como cambio posterior si el historial crece.

**Demostración.** CON-CP01 a CON-CP09 comprueban los valores admitidos, el rechazo HTTP, las restricciones SQL, la cascada y el acceso. PostgreSQL devolvió `23514` para valores fuera de restricciones, `23503` para una tarea inexistente, `23502` para una versión nula y `23505` para un duplicado. CON-CP10 aplicó ambas migraciones desde un esquema vacío y volvió a ejecutar el migrador con datos. La actualización aislada desde 001 también conservó los atributos originales con el historial vacío. [Modelo SQL](../backend/migrations/002_task_history.sql) · [Validación](../backend/src/task-input.ts) · [Evidencia de Consistencia](screenshots/fase-08/consistencia.txt)

## Fase 09 · Aislamiento

**Diagnóstico.** Dos ediciones podían enviar datos de una lectura anterior y sobrescribir cambios confirmados. El UPDATE filtraba por tarea y propietario.

**Operación.** El PATCH exige la versión conocida por el cliente. PostgreSQL usa `READ COMMITTED`. `SELECT ... FOR UPDATE` bloquea la fila propia y obtiene el estado de la versión que puede editarse. Una petición que esperaba el bloqueo compara la versión vigente al obtenerlo. El UPDATE incluye de nuevo propietario, identificador y versión. Una edición efectiva incrementa la versión en uno. Un parche idéntico con versión vigente conserva versión, fecha e historial. Si la tarea es propia y la versión queda obsoleta, responde 409. Si el propietario no coincide o falta la tarea, responde 404 antes de comprobar la versión. [Repositorio](../backend/src/task-repository.ts) · [Contrato HTTP](../backend/src/tasks.ts) · [Aislamiento de PostgreSQL 17](https://www.postgresql.org/docs/17/transaction-iso.html)

**Demostración.** AIS-CP01/02/06 comprueban versión vigente, conflicto y recuperación. En AIS-CP03/05 una tercera sesión retiene la fila hasta verificar dos PID distintos de las peticiones HTTP bloqueados en `pg_stat_activity`. En tres rondas hubo un 200 y un 409, un incremento y un único evento correspondiente al ganador. AIS-CP04 bloquea de forma controlada el INSERT posterior al UPDATE y lee desde otra sesión antes de la confirmación. La lectura conserva versión 1 e historial vacío hasta el COMMIT. AIS-CP07 conserva el 404 para otra cuenta. La protección comprobada es la edición concurrente sobre la misma versión de una tarea. [Evidencia de Aislamiento](screenshots/fase-09/aislamiento.txt)

**Interfaz.** El formulario mantiene el borrador si recibe 409. El usuario puede revisarlo y decidir cargar explícitamente la versión actual descartando ese borrador. El listado permite actualizar los datos si la acción rápida de completar encuentra un conflicto. Ninguno reenvía un PATCH automáticamente. [Formulario y listado](../frontend/src/tasks.tsx) · [Pruebas de navegador](../tests/e2e/task-history.spec.ts)

## Fase 10 · Durabilidad

**Diagnóstico.** CP15 probaba la persistencia de una tarea y su identidad emulada tras una parada y arranque planificados. Faltaba demostrar la recuperación del historial confirmado tras sustituir el contenedor PostgreSQL.

**Operación y demostración.** El script de durabilidad crea una tarea sintética y confirma dos transiciones. Captura versión, estado, fechas e IDs de los dos eventos. Compara los datos mediante SQL y la API y calcula la misma huella determinista antes y después de cada intervención. Usa el volumen `securetask-p2-acid-validation_pg_demo_data` montado en `/var/lib/postgresql/data`. Se verificaron `fsync=on`, `synchronous_commit=on` y `full_page_writes=on`. El repositorio espera la confirmación y el motor PostgreSQL proporciona las garantías de WAL. [Script](../scripts/test-durability.mjs) · [WAL en PostgreSQL 17](https://www.postgresql.org/docs/17/runtime-config-wal.html)

DUR-CP01 a DUR-CP04 verifican reinicio, recreación con el mismo volumen y equivalencia por ambas vías. DUR-CP05 comprueba la recuperación del servicio de datos tras terminar abruptamente el proceso del contenedor desechable. El alcance de la evidencia es el mismo volumen local con las transacciones confirmadas. Quedan fuera la pérdida de volumen, la recuperación ante desastres y los fallos físicos de almacenamiento. [Evidencia de Durabilidad](screenshots/fase-10/durabilidad.txt)

## Contrato de edición e historial

- Crear o consultar devuelve `version` como número, inicialmente 1.
- `PATCH /api/tasks/:id` exige `version` y al menos un campo de la tarea. Ejemplo de cuerpo `{"version":1,"status":"completed"}`. Devuelve la tarea con la versión resultante.
- Una versión inválida o falta de campos produce `400 INVALID_INPUT`. Una versión desactualizada para una tarea propia devuelve `409 TASK_VERSION_CONFLICT`. La ausencia y la propiedad ajena devuelven `404 NOT_FOUND`.
- `GET /api/tasks/:id/history` exige sesión y propiedad. Devuelve `{ data: [...] }` ordenado por `taskVersion` descendente. Cada elemento contiene `id`, `previousStatus`, `newStatus`, `changedAt` y `taskVersion`. Una tarea propia sin transiciones devuelve una lista vacía.

[Historial visible en el panel](screenshots/fase-08/historial.png) · [Handlers de tareas](../backend/src/tasks.ts)

## Defensa de cuatro minutos

Prepara la [pila de validación aislada y variables PowerShell](pruebas.md#preparar-la-pila-acid). Usa cuatro segmentos de un minuto. Los comandos Vitest seleccionan grupos de pruebas y mantienen sus identificadores.

| Tiempo | Acción y comando PowerShell |
| --- | --- |
| 0:00–1:00 | Muestra `BEGIN` y `COMMIT` y ejecuta `npm.cmd test -- backend/tests/task-acid.test.ts -t ACI-CP --reporter=verbose`. Señala el éxito y el SQLSTATE de rollback con la fila completa conservada. |
| 1:00–2:00 | Abre la migración y ejecuta `npm.cmd test -- backend/tests/task-acid.test.ts -t CON-CP05 --reporter=verbose` para mostrar el rechazo directo de estados iguales. Abre el historial en una tarea sintética. |
| 2:00–3:00 | Ejecuta `npm.cmd test -- backend/tests/task-acid.test.ts -t AIS-CP03 --reporter=verbose`. Muestra los dos PID esperando, 200/409, versión 2 y el único evento. |
| 3:00–4:00 | Muestra las huellas registradas antes y después de la recreación. En una sesión con más tiempo, ejecuta `node scripts/test-durability.mjs --crash` y compara los valores por SQL y API mientras el contenedor recupera la salud. |

## Propuesta para la Fase 11 · Excepciones

| HTTP actual | Diagnóstico y alcance propuesto |
| --- | --- |
| 400 | Zod y el parser ya distinguen datos y cuerpos inválidos. Unificar el formato de errores de campos y conservar su ubicación y mensajes seguros. |
| 401 y 403 | El guard separa credencial faltante, inválida o revocada de falta de permisos. Conservar `WWW-Authenticate` y distinguir fallos del proveedor por disponibilidad. |
| 404 y 409 | Propiedad y ausencia conservan 404. El 409 se usa para el conflicto de versión verificable en una tarea propia. Documentar ambos sin revelar recursos ajenos. |
| 500 | El fallback oculta detalles SQL. Clasificar violaciones por restricción y contexto, conservar las causas de la transacción y la limpieza internamente y probar fallos inesperados. Evitar traducir cualquier SQLSTATE de integridad en un error de usuario por defecto. |
| 503 | Evaluar una respuesta específica para PostgreSQL o Firebase temporalmente indisponibles cuando se pueda reproducir la causa. Los fallos no clasificados mantienen el 500 genérico actual. |

La propuesta se limita al manejo centralizado de errores, traducción en adaptadores y pruebas de cada respuesta. [Handler actual](../backend/src/errors.ts) · [Auditoría de excepciones](excepciones.md)
## Telemetría de los resultados transaccionales

Desde las fases 12 a 15, el repositorio registra `committed` después de que COMMIT termina correctamente y `rolled_back` cuando se comprueba la reversión previa a COMMIT. Si el resultado de COMMIT o ROLLBACK es incierto, se registra `unknown`. Los logs, contadores y spans son auxiliares a la transacción. [Eventos y resultados](observabilidad.md)
