# Diagnóstico y propuesta de observabilidad

## Estado actual

| Pilar | Evidencia | Brecha |
| --- | --- | --- |
| Logs | Express escribe texto a stdout al escuchar y a stderr cuando falla una solicitud, una conexión inactiva o el arranque. La CLI emite mensajes de resultado del cambio de rol. Firebase Emulator arranca con verbosidad `QUIET`. Se observaron en Nginx el formato de acceso `main` y el nivel `notice` para errores. Docker seleccionó el controlador `local` en la pila temporal. [Backend, líneas 16–36](../backend/src/server.ts#L16) · [Error HTTP, líneas 35–36](../backend/src/errors.ts#L35) · [CLI, líneas 11–17](../backend/scripts/admin-role.ts#L11) · [Firebase, línea 19](../firebase/Dockerfile#L19) · [Evidencia de ejecución](screenshots/fase-01/verificacion-entorno.txt) | Logs parciales. Sin estructura común, identificador de solicitud, taxonomía de eventos ni correlación entre capas. |
| Métricas | `/api/health` comprueba PostgreSQL con `SELECT 1`. `/api/admin/stats` obtiene recuentos de negocio de usuarios y estados de tareas. El limitador utiliza un contador local para aplicar 429. [Salud y limitador, líneas 44–54](../backend/src/app.ts#L44) · [Estadísticas, líneas 18–26 y 87–89](../backend/src/app.ts#L18) · [Agregación de tareas, líneas 89–95](../backend/src/tasks.ts#L89) | Métricas operativas no demostradas. El código carece de series para volumen HTTP, latencia, fallos, operaciones de tareas, resultados de Auth y confirmaciones o rollbacks. |
| Trazas | Nginx reenvía host, IP y protocolo. El backend llama a Firebase y a PostgreSQL con sus SDK. El repositorio y el cliente HTTP carecen de instrumentación, spans, identificadores de traza y manejo explícito de contexto. [Proxy, líneas 12–19](../frontend/nginx.conf#L12) · [Verificación y guard, líneas 33–56](../backend/src/auth.ts#L33) · [Acceso a datos, líneas 39–96](../backend/src/tasks.ts#L39) · [Cliente, líneas 33–60](../frontend/src/api.ts#L33) | Trazas no demostradas. La propagación efectiva entre capas todavía debe instrumentarse y verificarse. |

El formato observado en Nginx incluye línea de solicitud, dirección remota, referrer y user agent. Una URL con argumentos, como un cursor administrativo, puede acabar en el registro de acceso. El formato observado carece de un campo de autorización o de cuerpo. Evitar introducir esos campos al centralizar registros y reducir los identificadores de cliente al mínimo operativo. El escaneo de código y manifiestos se hizo sobre archivos versionados. La evidencia de ejecución recoge directivas, no registros con datos de usuarios.

El lockfile ya incluye OpenTelemetry transitivamente por paquetes de Firebase y de pruebas, y Winston por Firebase Tools. La API y la SPA propias carecen de inicialización de esas bibliotecas y de exportadores configurados para sus solicitudes. En la Fase 14, revisar los rangos y versiones transitivas con `npm ls` para evitar inicializar SDK duplicados. [OpenTelemetry en el lockfile](../package-lock.json#L1979) · [Winston en Firebase Tools](../package-lock.json#L5780) · [Entrada de la SPA](../frontend/src/main.tsx#L1) · [Entrada de la API](../backend/src/server.ts#L1)

## Integración futura

| Componente evaluado | Función en la propuesta |
| --- | --- |
| Pino | Un único emisor JSON para Express. Registra inicio, final HTTP, fallos de dependencias y resultados de operaciones relevantes. Depurar con lista de campos permitidos y reglas de redacción antes de exportar. [Redacción de Pino](https://github.com/pinojs/pino/blob/main/docs/redaction.md) |
| OpenTelemetry SDK | Instrumentar HTTP, Express y `pg` con versiones compatibles con Node 24 y ESM, inicializando antes de importar la aplicación. Agregar spans de Firebase Admin y de la operación de tareas cuando aporten contexto que la instrumentación automática no vea. Un mismo SDK para trazas y métricas. [OpenTelemetry para Node.js](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/) |
| OpenTelemetry Collector | Un Collector local recibe OTLP, filtra atributos, agrupa y enruta las tres señales. Configurar límites de memoria, colas y reintentos acotados. Enviar logs de Pino por un único transporte OTLP en la integración. Conservar salida local de diagnóstico con rotación y evitar recolectar otra vez el mismo stdout. [Collector](https://opentelemetry.io/docs/collector/) · [Transporte OTLP de Pino](https://github.com/pinojs/pino-opentelemetry-transport) |
| Grafana Loki | Persistir logs de la API recibidos por OTLP HTTP desde el Collector. Usar etiquetas estables de servicio y entorno. Mantener `trace_id` y `request_id` como campos consultables, sin convertirlos en etiquetas indexadas. [Ingesta de logs OTLP en Loki](https://grafana.com/docs/loki/latest/send-data/otel/) |
| Prometheus | Almacenar y consultar métricas mediante un único scrape al exportador Prometheus del Collector. Evitar dos rutas de ingesta para las mismas series y mantener `/metrics` en la red interna. [Exportador Prometheus del Collector](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/exporter/prometheusexporter/README.md) |
| Grafana Tempo | Persistir y consultar trazas con un despliegue monolítico local para la demostración. Recibir OTLP solo desde el Collector. [Despliegue de Tempo](https://grafana.com/docs/tempo/latest/set-up-for-tracing/setup-tempo/deploy/) |
| Grafana | Un único tablero para latencia, resultados y fallos, con búsqueda en Loki y Tempo a partir del mismo identificador de traza. Importar fuentes de datos reproducibles y reservar la UI para loopback. [Fuentes de ingesta del ecosistema Grafana](https://grafana.com/docs/opentelemetry/ingest/) |

Anclar la correlación en el span de entrada del backend y validar la propagación W3C `traceparent` en el límite de confianza. Conservar un identificador de solicitud propio para soporte, junto a `trace_id` y `span_id` en logs cuando haya span activo. Evitar nombres o datos de cuentas, IP en la aplicación, tokens, cookies, cuerpos, parámetros SQL y URL completas. Un span cliente mide tiempo y resultado al contactar Firebase y PostgreSQL. La trazabilidad interna de Firebase administrado queda fuera del control de SecureTask. El doble registro de la misma consulta vía spans automáticos y manuales se evita usando spans manuales para la operación o la transacción, y automáticos para las llamadas SQL. [Propagación de contexto](https://opentelemetry.io/docs/concepts/context-propagation/) · [Convenciones de spans de bases de datos](https://opentelemetry.io/docs/specs/semconv/db/database-spans/)

### Métricas y pruebas previstas

| Señal | Medición propuesta | Criterio |
| --- | --- | --- |
| HTTP | Contador por método, plantilla de ruta y código o clase, e histograma de duración como fuente del p95 y de la tasa de error. Separar o excluir salud de vistas de negocio. | Tráfico de prueba controlado cambia el contador, registra latencia y distingue un 400, 401 o 403 de un fallo inesperado. |
| Tareas | Contador por operación y resultado final. Usar una categoría de conflicto cuando exista control de versión. | Una operación exitosa y un rechazo conocidos incrementan sus series exactamente una vez. |
| Autenticación | Contador por resultado y causa acotada, por ejemplo `missing`, `rejected` o `provider_unavailable`. | Una solicitud válida y una rechazada se distinguen sin identificar a sus usuarios. |
| Transacciones | Contador al confirmar o revertir efectivamente una transacción del caso de negocio, y un resultado separado si el desenlace no se puede determinar. | El éxito y el rollback de Fase 07 dejan incrementos coherentes con lo persistido. |

Usar etiquetas acotadas. Para rutas dinámicas, registrar la plantilla del router, como `/api/tasks/:id`, y reservar una categoría fija si no hay coincidencia. IDs y mensajes libres quedan fuera de las etiquetas. [Convenciones de métricas HTTP de OpenTelemetry](https://opentelemetry.io/docs/specs/semconv/http/http-metrics/)

### Alcance Docker y costes previstos

En Fase 15, activar los servicios con un archivo Compose adicional y un perfil `observability`. Agregar al backend una conexión de telemetría mediante el override, manteniendo la red privada existente de PostgreSQL. Collector OTLP en 4318 interno, exportador para scrape en 9464, Prometheus en 9090, Loki en 3100 y puertos de consulta/ingesta de Tempo internos. Proponer `127.0.0.1:13000` para Grafana, previa verificación de puertos. El uso diario y las pruebas deben funcionar con el perfil apagado y ante una interrupción del Collector. [Perfiles de Docker Compose](https://docs.docker.com/compose/how-tos/profiles/)

La muestra de la Fase 01 situó el entorno habitual alrededor de 0,2 GiB en conjunto, con ~132 MiB para Firebase Emulator en ese instante. Para dimensionar el perfil futuro, reservar inicialmente **1,2–2,5 GiB de RAM adicional y 2–5 GiB de disco** como estimación de arranque de laboratorio. Medir el consumo real con una carga de demostración y ajustar antes de la defensa. Usar retención corta de 24–72 h donde sea apropiado, almacenamiento local dedicado para Prometheus, Loki y Tempo, y límites de volumen o rotación según el componente. Elegir una única réplica por servicio y un intervalo de scrape moderado, por ejemplo 15–30 s. Estas cifras describen un presupuesto de planificación. [Medición de la pila actual](screenshots/fase-01/verificacion-entorno.txt)

### Secuencia de aceptación

- **12 · Logs.** Probar creación, rechazo y fallo interno. Los eventos muestran identificador, ruta, duración, estado, nivel y causa acotada. Una revisión de campos comprueba la redacción de información sensible.
- **13 · Métricas.** Medir una carga controlada y comparar deltas con el resultado del caso de tareas y los intentos de autenticación.
- **14 · Trazas.** Capturar una solicitud con un span HTTP y spans de Auth y SQL relacionados. Probar estados de error y atributos depurados.
- **15 · Integración.** Elegir una solicitud de demostración, localizar su log y su traza, y ubicar el cambio de métricas en la misma ventana. Verificar operación con perfil apagado y consumo durante la demo.
