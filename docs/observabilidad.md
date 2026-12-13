# Observabilidad de SecureTask 2.0

Las fases 12 a 15 comparten la infraestructura y conservan criterios y evidencias individuales. La Fase 01 encontró texto disperso en consola, estadísticas de negocio sin indicadores operativos y solicitudes sin trazabilidad. [Auditoría](auditoria-tecnica.md#observabilidad)

## Arquitectura y versiones

| Herramienta | Versión | Función y fuente oficial |
| --- | --- | --- |
| Pino | 10.3.1 | JSON local y un destino OTLP para el mismo registro. [Release](https://github.com/pinojs/pino/releases/tag/v10.3.1) |
| OpenTelemetry para Node.js | API 1.9.0, SDK estables 2.2.0, logs y exportadores HTTP 0.207.0 | Proveedores de trazas, métricas y logs coordinados y compatibles con Node 24. [Release coordinada](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental%2Fv0.207.0) |
| Collector contrib | 0.138.0 | Recibe OTLP/HTTP, limita memoria, depura atributos y enruta señales. [Release](https://github.com/open-telemetry/opentelemetry-collector-contrib/releases/tag/v0.138.0) |
| Loki | 3.6.7 | Recibe logs OTLP nativos y ofrece LogQL. [Release](https://github.com/grafana/loki/releases/tag/v3.6.7) · [Ingesta OTLP](https://grafana.com/docs/loki/latest/send-data/otel/) |
| Prometheus | 3.5.1 | Recopila métricas del Collector y conserva series locales. [Release](https://github.com/prometheus/prometheus/releases/tag/v3.5.1) |
| Tempo | 2.9.0 | Recibe OTLP/gRPC y ofrece búsqueda de trazas. [Release](https://github.com/grafana/tempo/releases/tag/v2.9.0) |
| Grafana | 12.4.1 | Aprovisiona fuentes de datos y dashboard. [Release](https://github.com/grafana/grafana/releases/tag/v12.4.1) |

```mermaid
flowchart LR
  Browser[Navegador] --> Nginx[Nginx y React]
  Nginx --> API[API Express]
  API --> Db[(PostgreSQL)]
  API --> Firebase[Firebase Authentication]
  API -. OTLP HTTP .-> Collector[Collector opcional]
  Collector --> Loki[(Loki)]
  Prometheus[(Prometheus)] -->|Scrape| Collector
  Collector --> Tempo[(Tempo)]
  Grafana[Grafana en loopback] --> Loki
  Grafana --> Prometheus
  Grafana --> Tempo
```

Grafana se conecta a la red interna de telemetría y a la red de aplicación para publicar su UI en loopback. Los almacenes y Collector no publican puertos en el host. Express inicia aunque los receptores estén caídos. [Compose](../compose.observability.yaml) · [Collector](../observability/collector.yaml) · [Entrada](../backend/src/entry.ts)

[Diagrama de arquitectura editable](screenshots/fase-15/arquitectura-observabilidad.drawio) · [Diagrama de secuencia editable](screenshots/fase-15/flujo-senales.drawio)

```mermaid
sequenceDiagram
  participant N as Nginx
  participant API as Express
  participant SQL as PostgreSQL
  participant O as Collector
  participant G as Almacenes de observabilidad
  N->>API: PATCH y traceparent opcional
  API->>SQL: BEGIN, bloqueo, UPDATE e historial
  SQL-->>API: COMMIT o error
  API-->>N: HTTP y X-Request-ID
  API-->>O: Lotes OTLP fuera del ciclo HTTP
  O-->>G: Logs a Loki y trazas a Tempo
  G->>O: Prometheus recopila métricas
```

## Fase 12 · Logs

Pino serializa `timestamp`, `level`, `service`, `environment`, `event`, `message` y campos acotados de contexto. `request_id` proviene del servidor y se devuelve como `X-Request-ID`. `trace_id` y `span_id` proceden de OpenTelemetry. El log HTTP incluye método, plantilla, código y duración en milisegundos. [Logger y transporte](../backend/src/telemetry/logging.ts)

| Evento | Nivel y momento |
| --- | --- |
| `server.started`, `server.stopping` | `info` para el ciclo del proceso |
| `server.start_failed`, `server.fatal`, `server.pool_close_failed` | `fatal` para fallos fatales, `error` si falla el cierre del pool |
| `http.request` | `info` al terminar, `warn` en 4xx o corte de conexión, `error` en 5xx. Se omite la salud exitosa |
| `http.validation_failed`, `auth.rejected`, `auth.forbidden` | `warn` al rechazar |
| `http.unexpected_error` | `error` en fallos inesperados |
| `task.created`, `task.updated`, `task.deleted`, `task.state_changed` | `info` tras éxito de la operación |
| `task.version_conflict` | `warn` al rechazar una edición obsoleta |
| `transaction.finished` | `info` tras COMMIT, `warn` en rollback verificado o resultado incierto |
| `dependency.failed` | `warn` por indisponibilidad, `error` por fallo interno clasificado |

`LOG_LEVEL` admite `debug`, `info`, `warn`, `error`, `fatal` y `silent`. La lista permitida y los mensajes fijos excluyen estructuras anidadas, cabeceras, cuerpos, excepciones privadas y valores SQL. Loki indexa servicio y entorno. Los IDs quedan en el cuerpo JSON. Nginx omite su log de acceso de `/api` para evitar guardar URLs crudas. [Nginx](../frontend/nginx.conf) · [Loki](../observability/loki.yaml)

## Fase 13 · Métricas

Prometheus consulta el Collector cada cinco segundos. Las etiquetas de ruta usan plantillas como `/api/tasks/:id` o `unmatched`. Los contadores son acumulativos por proceso. Para comparar ventanas se utilizan `increase` y `rate`, que contemplan reinicios.

| Serie en Prometheus | Tipo, unidad y etiquetas operativas |
| --- | --- |
| `securetask_http_requests_total` y `securetask_http_errors_total` | Contadores HTTP y errores 4xx/5xx, `method`, `route`, `status`. `0` representa conexión cerrada antes de terminar |
| `securetask_http_active_requests` | Gauge de solicitudes en curso |
| `securetask_http_request_duration_seconds_bucket`, `_count`, `_sum` | Histograma en segundos, `method`, `route`, `status`. Límites de 5 ms a 10 s y `+Inf` |
| `securetask_task_operations_total` | Contador por `operation` con `create`, `update`, `delete`, `change_state` |
| `securetask_transactions_total` | Contador por `result` con `committed`, `rolled_back`, `unknown` |
| `securetask_version_conflicts_total` | Contador de conflictos de edición |
| `securetask_rejections_total` | Contador por `result` con `invalid_input`, `unauthenticated`, `forbidden` |
| `securetask_dependency_failures_total` | Contador por `dependency` y `reason` |
| `securetask_backend_available` | Gauge 1 al exportar desde el backend. `up` corresponde al scrape del Collector y `/api/health` verifica PostgreSQL |
| `securetask_process_memory_bytes` | RSS del backend en bytes |
| `securetask_postgres_pool` | Conexiones `active`, `idle` y operaciones `waiting` según `pg.Pool` |

[HTTP](../backend/src/telemetry/http.ts) · [Negocio y pool](../backend/src/telemetry/business.ts) · [Prometheus](../observability/prometheus.yaml)

## Fase 14 · Trazas

La instrumentación explícita funciona en middleware Express, el repositorio y los límites de cliente de PostgreSQL y Firebase Admin. Los nombres incluyen método y plantilla HTTP, `task.update`, adquisición de conexión PostgreSQL, verbos SQL y operaciones controladas del SDK Firebase. Los spans de cliente representan el trabajo percibido desde la API. Nginx transmite `traceparent`. La instrumentación está en el backend y no se atribuyen spans propios al navegador, Nginx, PostgreSQL o Firebase.

Se acepta `traceparent` W3C v00 validado. El contexto continúa a través de promesas. El muestreo es completo para el laboratorio. Los HTTP 4xx conservan su código sin marcar el span servidor como error interno. Los spans de cliente documentan fallos sin serializar excepciones. Collector conserva método, plantilla, código HTTP y resultado transaccional. [Middleware](../backend/src/telemetry/http.ts) · [PostgreSQL](../backend/src/postgres.ts) · [Firebase](../backend/src/firebase.ts) · [Transacción](../backend/src/task-repository.ts)

## Fase 15 · Grafana, consultas y correlación

El dashboard **SecureTask 2.0 — Observabilidad** se aprovisiona automáticamente. En Explore, el campo derivado **Traza en Tempo** extrae `trace_id` del JSON de Loki y abre esa traza. Las métricas permiten acotar el periodo por ruta, estado o resultado y localizar su evento en Loki. Esta navegación desde métricas es manual. [Fuentes](../observability/grafana/provisioning/datasources/securetask.yaml) · [Dashboard y consultas](../observability/grafana/dashboards/securetask.json)

```promql
sum by (status) (rate(securetask_http_requests_total{route!="/api/health"}[1m]))
histogram_quantile(0.95, sum by (le) (rate(securetask_http_request_duration_seconds_bucket{route!="/api/health"}[1m])))
sum by (result) (increase(securetask_transactions_total[5m]))
sum(increase(securetask_version_conflicts_total[5m]))
```

```logql
{service_name="securetask-api"} | json | event="task.version_conflict"
{service_name="securetask-api"} | json | event="transaction.finished" | result="rolled_back"
```

```traceql
{ name = "task.update" }
```

## Operación y defensa

Para ejecutar sin observabilidad:

```powershell
docker compose -f compose.yaml -f compose.emulator.yaml up -d --build
```

Para activar el perfil, conserva `.env` y crea la configuración local de Grafana solo si todavía no existe. El primer arranque inicializa la cuenta local con esos valores. El usuario predeterminado es `admin`.

```powershell
New-Item -ItemType Directory -Force .local/observability | Out-Null
if (-not (Test-Path .local/observability/habitual.env)) {
  'GRAFANA_ADMIN_PASSWORD=' + [guid]::NewGuid().ToString('N') |
    Set-Content -Encoding ascii .local/observability/habitual.env
}
docker compose --env-file .env --env-file .local/observability/habitual.env -f compose.yaml -f compose.emulator.yaml -f compose.observability.yaml --profile observability up -d --build
```

Abre [Grafana local](http://localhost:3001/d/securetask-observabilidad). Para desactivar el perfil sin borrar las señales:

```powershell
docker compose --env-file .env --env-file .local/observability/habitual.env -f compose.yaml -f compose.emulator.yaml -f compose.observability.yaml --profile observability stop grafana tempo prometheus loki collector
docker compose -f compose.yaml -f compose.emulator.yaml up -d --no-deps backend
```

**Defensa de tres minutos.** Abre Grafana y crea una tarea sintética en la pila temporal. Cámbiala de estado y abre el historial. Muestra el contador de cambios confirmados y busca `task.state_changed` en Loki. Usa **Traza en Tempo** para localizar HTTP y los spans SQL. Muestra el conflicto 409 y su contador con el verificador. [Preparación de pruebas](pruebas.md)

```powershell
node scripts/test-observability.mjs
# Incluye caídas controladas y recreación de Grafana.
node scripts/test-observability.mjs --outages
```

## Retención y límites

Loki y Tempo retienen datos durante 48 h. Prometheus retiene hasta 2 días y 512 MB. Los cuatro volúmenes son locales y las instancias únicas. Node usa un plazo de dos segundos por exportación, lotes de 64 y colas de 256 para logs y trazas. Collector limita memoria, reintentos y colas. Una caída prolongada puede perder señales. PostgreSQL conserva la persistencia de negocio.

En reposo los cinco contenedores adicionales sumaron unos 411 MiB. Durante la regresión de navegador se observaron unos 416 MiB. Tempo concentró unos 191 MiB y el mayor porcentaje puntual de CPU fue de Loki, con 1,42 %. Los volúmenes temporales ocuparon aproximadamente 51 MiB tras el ensayo, principalmente Grafana. Son muestras puntuales del laboratorio. [Mediciones por contenedor](screenshots/fase-15/recursos.txt)

## Resultados y evidencias

| Fase | Verificación |
| --- | --- |
| 12 · Logs | Consulta de eventos JSON en Loki, COMMIT/ROLLBACK y redacción. [Salida y casos](screenshots/fase-12/loki-y-redaccion.txt) · [Explore](screenshots/fase-15/explore-loki.png) |
| 13 · Métricas | Incrementos, histograma y etiquetas acotadas en Prometheus. [Consultas y deltas](screenshots/fase-13/prometheus.txt) |
| 14 · Trazas | Trazas reales de commit, rollback y 503. Contexto W3C y el mismo trace_id en logs. [Spans y consultas](screenshots/fase-14/tempo.txt) · [Explore](screenshots/fase-15/explore-tempo.png) |
| 15 · Grafana | Tres fuentes, paneles con señales y verificación tras recrear Grafana. [Dashboard](screenshots/fase-15/dashboard.png) · [ACID y excepciones](screenshots/fase-15/acid-y-excepciones.png) · [Fuentes](screenshots/fase-15/fuentes.png) · [Historial de la aplicación](screenshots/fase-15/aplicacion-historial.png) |

Playwright aprobó 18/18 en ambos modos y Vitest 97/97 con PostgreSQL. El perfil temporal permitió crear tareas al detener cada servicio de observabilidad por separado. La pila habitual mantuvo las tres tareas y sus versiones, con el historial intacto y cuatro contenedores principales saludables. [Regresión](screenshots/fase-15/regresion.txt) · [Integración](screenshots/fase-15/integracion.txt) · [Despliegue](screenshots/fase-15/despliegue.txt)

## Propuesta para las fases 16 y 17

**Fase 16.** Repetir inicio de sesión, revocación, ADMIN/USER y acceso por propietario en el emulador. Acordar el proyecto, las cuentas de prueba y la autorización específica para operar sobre identidades o Custom Claims de Firebase real. Mantener la cuenta de servicio fuera de Git y documentar resultados por proveedor.

**Fase 17.** Resolver DOCKER-003 con credenciales separadas para bootstrap, migración y ejecución. Conceder al rol ordinario conexión, uso de esquema y operaciones requeridas sobre tareas e historial. Comprobar permisos positivos y prohibición de DDL en una pila aislada. Verificar redes, arranque desde cero, volúmenes, reinicios y healthchecks con y sin observabilidad.
