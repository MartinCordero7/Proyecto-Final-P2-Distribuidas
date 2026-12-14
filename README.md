# SecureTask 2.0

Aplicación académica de gestión de tareas con autenticación, historial y detección de ediciones concurrentes. El proyecto demuestra los cinco principios SOLID, cuatro propiedades ACID y diagnóstico por logs, métricas y trazas. Deriva de [la práctica de autenticación](https://github.com/MartinCordero7/Distribuidas_Autenticacion_Practica) en `c70fa31fd747663b610c0e6e86e613882d4f2224`, con redes, volúmenes y repositorio propios.

## Funciones y requisitos

| ID | Requisito funcional |
| --- | --- |
| RF-01 | Registrar usuarios, iniciar y cerrar sesión y solicitar recuperación por correo. Google se ofrece en el modo Firebase real. |
| RF-02 | Crear, consultar, editar y eliminar las tareas propias con estado y prioridad. |
| RF-03 | Consultar el historial de cambios de estado de una tarea propia. La edición y el historial se confirman juntos. |
| RF-04 | Detectar versiones obsoletas y permitir recargar la tarea conservando el borrador. |
| RF-05 | Consultar usuarios, estadísticas y todas las tareas con ADMIN. Los listados aplican paginación y permiten combinar estado y prioridad en tareas. |
| RF-06 | Rechazar credenciales inválidas, acceso administrativo sin permiso y acceso a recursos de otra cuenta. |

## Arquitectura

El navegador ejecuta React y usa Firebase Authentication. Nginx sirve la interfaz y entrega las solicitudes `/api` a un monolito modular Express. PostgreSQL persiste tareas e historial. Compose coordina los trabajos puntuales de bootstrap y migraciones, y el perfil opcional añade la infraestructura de observabilidad.

```mermaid
flowchart LR
  User[Usuario] --> React[React y SDK Firebase]
  React -->|HTTP local| Nginx[Nginx]
  React <-->|Sesión| Auth[Firebase Authentication]
  Nginx -->|API REST| Express[Express]
  Express -->|Verifica token y ADMIN| Auth
  Express -->|securetask_app| PG[(PostgreSQL)]
  Boot[Bootstrap puntual] -->|Prepara roles| PG
  Boot -->|Salida 0| Mig[Migración puntual]
  Mig -->|securetask_migrator| PG
  Mig -->|Salida 0| Express
  Express -. Pino y OpenTelemetry por OTLP .-> Collector[Collector opcional]
  Collector --> Loki[(Loki)]
  Prom[(Prometheus)] -->|Scrape| Collector
  Collector --> Tempo[(Tempo)]
  Grafana[Grafana] --> Loki
  Grafana --> Prom
  Grafana --> Tempo
```

React, Vite, Express, TypeScript, Node.js 24, PostgreSQL 17, Firebase Authentication y Nginx forman la aplicación. Docker Compose organiza el arranque. Pino y OpenTelemetry instrumentan la API, con Collector, Loki, Prometheus, Tempo y Grafana en el perfil opcional. Vitest y Playwright ejecutan la regresión. [Versiones de observabilidad](docs/observabilidad.md#arquitectura-y-versiones) · [Arquitectura detallada](docs/arquitectura.md)

## Requisitos de instalación

- Docker Desktop con contenedores Linux o Docker Engine con Compose 2.24.4 o posterior. Validado en Docker 29.10.1 y Compose 5.8.1.
- Node.js 24 y npm si se van a ejecutar pruebas o generar las contraseñas locales con los comandos de abajo. Chromium se instala mediante Playwright.
- Acceso a los registros de imágenes, dependencias y Firebase Emulator durante la construcción. El modo real necesita además un proyecto autorizado de Firebase y conectividad con el proveedor.

## Ejecución mediante Firebase Authentication Emulator

Desde PowerShell en la raíz del repositorio, crea `.env` si no existe y genera credenciales independientes para PostgreSQL. En una instalación con volumen existente, conserva la credencial de bootstrap original. [Procedimiento de adopción](docs/infraestructura.md#instalación-y-actualización)

```powershell
if (-not (Test-Path -LiteralPath '.env')) {
  @('APP_PORT=18084', 'APP_ORIGIN=http://localhost:18084',
    'FIREBASE_AUTH_PORT=9199', 'FIREBASE_UI_PORT=4001') | Set-Content -Encoding ascii .env
}
foreach ($variable in 'EMULATOR_POSTGRES_PASSWORD','POSTGRES_MIGRATION_PASSWORD','POSTGRES_APP_PASSWORD') {
  $current = Get-Content -LiteralPath .env
  if ($current -match ("^$variable=.+")) { continue }
  if ($current -match ("^$variable=")) { throw "Completa $variable en .env" }
  $localSecret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
  if ($LASTEXITCODE -ne 0 -or -not $localSecret) { throw 'No se pudo generar la credencial local.' }
  Add-Content -Encoding ascii .env "$variable=$localSecret"
}
Remove-Variable localSecret -ErrorAction SilentlyContinue
$base = @('compose','--env-file','.env','-p','securetask-p2-emulator','-f','compose.yaml','-f','compose.emulator.yaml')
docker @base up -d --build --wait
docker @base ps -a
```

`db-bootstrap` y `db-migrate` deben mostrar `Exited (0)`. La web y la salud responden HTTP 200. Para reiniciar la pila emulada sin observabilidad usa `docker @base stop` y `docker @base up -d --wait`. `stop` conserva redes y volúmenes. También puedes usar `docker @base down` para retirar contenedores conservando los volúmenes nombrados.

### Con observabilidad

```powershell
New-Item -ItemType Directory -Force .local/observability | Out-Null
if (-not (Test-Path .local/observability/habitual.env)) {
  $grafanaSecret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
  if ($LASTEXITCODE -ne 0 -or -not $grafanaSecret) { throw 'No se pudo generar la credencial de Grafana.' }
  "GRAFANA_ADMIN_PASSWORD=$grafanaSecret" | Set-Content -Encoding ascii .local/observability/habitual.env
  Remove-Variable grafanaSecret
}
$obs = @('compose','--env-file','.env','--env-file','.local/observability/habitual.env',
    '-p','securetask-p2-emulator','-f','compose.yaml','-f','compose.emulator.yaml',
    '-f','compose.observability.yaml','--profile','observability')
docker @obs up -d --build --wait
docker @obs ps -a
```

Para iniciar de nuevo con el mismo perfil usa `docker @obs stop` seguido de `docker @obs up -d --wait`. Para volver al modo base, detén solo los servicios de telemetría y recrea el backend con la configuración base. Se conservan las señales almacenadas. [Comandos y retención](docs/observabilidad.md#operación-y-defensa)

| Acceso habitual | URL |
| --- | --- |
| Aplicación | [localhost:18084](http://localhost:18084) |
| Salud PostgreSQL a través de la API | [localhost:18084/api/health](http://localhost:18084/api/health) |
| Auth Emulator | `http://localhost:9199` |
| Consola del emulador | [localhost:4001/auth](http://localhost:4001/auth) |
| Grafana · usuario predeterminado `admin` y contraseña local | [localhost:3001](http://localhost:3001/d/securetask-observabilidad) |

### Firebase real

El 13 de diciembre de 2026 se validó Firebase real en el proyecto `securetask-p2-real`, con aplicación en `18085` y PostgreSQL independiente. La configuración Firebase compartida con la práctica original también comparte identidades. Prepara `.env.real` con los valores públicos autorizados y la referencia al JSON privado, con un puerto y una base independientes. [Configuración y alcance](docs/autenticacion.md#preparación-local-del-modo-real) · [Validación manual](docs/validacion-firebase-real.md)

```powershell
docker compose --env-file .env.real -p securetask-p2-real -f compose.yaml up -d --build --wait
```

Cuentas SQL: la credencial de bootstrap se configura con `EMULATOR_POSTGRES_PASSWORD` o `POSTGRES_PASSWORD`, según el modo. `POSTGRES_MIGRATION_PASSWORD` y `POSTGRES_APP_PASSWORD` se definen por entorno. `POSTGRES_DB` y `POSTGRES_USER` identifican la base real y su cuenta inicial. `APP_PORT` y `APP_ORIGIN` deben coincidir. Las variables `FIREBASE_WEB_*` y `FIREBASE_PROJECT_ID` se aplican al construir. `FIREBASE_SERVICE_ACCOUNT_FILE` es una ruta privada de solo lectura. `GRAFANA_PORT`, `GRAFANA_ADMIN_USER` y `GRAFANA_ADMIN_PASSWORD` controlan el acceso local al dashboard. [Variables de ejemplo](.env.example)

## Principios SOLID

| Principio | Implementación y archivo | Documentación y evidencia |
| --- | --- | --- |
| SRP | Router HTTP, validación y persistencia separados. [Router](backend/src/tasks.ts) | [Diagnóstico y prueba](docs/solid.md#implementación-de-la-fase-02) · [Evidencia HTTP](docs/screenshots/fase-02/contrato-http.txt) |
| OCP | El compositor añade estrategias registradas de filtrado. [Compositor](backend/src/task-filters.ts) | [Implementación](docs/solid.md#implementación-de-la-fase-03) · [Evidencia](docs/screenshots/fase-03/etapas-ocp.txt) |
| LSP | PostgreSQL y memoria satisfacen el contrato de tareas personales y el mismo consumidor. [Contrato](backend/src/task-repository-contract.ts) | [Implementación](docs/solid.md#implementación-de-la-fase-04) · [Evidencia](docs/screenshots/fase-04/contrato-y-consumidor.txt) |
| ISP | Cada consumidor usa capacidades acotadas, como `countUsers` con `listUsers`. [Handlers](backend/src/admin-handlers.ts) | [Implementación](docs/solid.md#implementación-de-la-fase-05) · [Matriz](docs/screenshots/fase-05/matriz-consumidores.md) |
| DIP | `server.ts` conecta adaptadores concretos con los contratos de `createApp`. [Composición](backend/src/server.ts) | [Implementación](docs/solid.md#implementación-de-la-fase-06) · [Evidencia](docs/screenshots/fase-06/solid-consolidado.md) |

## Propiedades ACID

| Propiedad | Implementación y archivo | Documentación y evidencia |
| --- | --- | --- |
| Atomicidad | Actualización e historial se ejecutan en la misma transacción. [Repositorio](backend/src/task-repository.ts#L43) | [Atomicidad](docs/acid.md#fase-07--atomicidad) · [Rollback](docs/screenshots/fase-07/atomicidad.txt) |
| Consistencia | Restricciones SQL y validación de entradas y versión. [DDL](backend/migrations/002_task_history.sql) | [Consistencia](docs/acid.md#fase-08--consistencia) · [Restricciones verificadas](docs/screenshots/fase-08/consistencia.txt) |
| Aislamiento | Bloqueo de fila en READ COMMITTED y control de versión. [Bloqueo](backend/src/task-repository.ts#L148) | [Aislamiento](docs/acid.md#fase-09--aislamiento) · [Carrera HTTP 200 / 409](docs/screenshots/fase-09/aislamiento.txt) |
| Durabilidad | Se responde tras COMMIT. WAL y volumen conservan tareas e historial tras reinicio. [Prueba](scripts/test-durability.mjs) | [Durabilidad](docs/acid.md#fase-10--durabilidad) · [Evidencia](docs/screenshots/fase-10/durabilidad.txt) |

## API, excepciones y seguridad

La API publica salud en `GET /api/health`, perfil en `GET /api/auth/me`, CRUD en `/api/tasks` e historial en `GET /api/tasks/:id/history`. `PATCH` exige la versión vigente. Las rutas `/api/admin/users`, `/api/admin/stats` y `/api/admin/tasks` requieren ADMIN. La última acepta `status`, `priority` y `page`. El tamaño de página lo fija el servidor.

| HTTP | Escenario |
| --- | --- |
| 400 | Entrada, filtro o JSON inválido |
| 401 | Credencial ausente o inválida |
| 403 | Permiso ADMIN insuficiente |
| 404 | Recurso ausente o de otra cuenta |
| 409 | `TASK_VERSION_CONFLICT` |
| 429 | Límite de solicitudes |
| 500 | Fallo interno con mensaje genérico |
| 503 | Dependencia temporalmente indisponible |

Firebase Admin comprueba tokens y permisos vigentes. Express usa `securetask_app` y obtiene la propiedad del UID verificado. Pino y OpenTelemetry usan campos permitidos y rutas normalizadas. Las credenciales, exportaciones y archivos locales quedan excluidos de Git. [Excepciones](docs/excepciones.md) · [Autenticación](docs/autenticacion.md) · [Privilegios](docs/infraestructura.md)

Los logs estructurados se consultan en Loki, las métricas en Prometheus y las trazas en Tempo. Grafana aprovisiona las tres fuentes y correlaciona logs y trazas mediante `trace_id`. La aplicación conserva sus operaciones si el perfil está apagado. [Consultas y correlación](docs/observabilidad.md)

## Pruebas

Prepara primero la [pila desechable](docs/pruebas.md#preparar-la-pila-acid). Los comandos que reinician servicios apuntan al laboratorio y CP15 exige el nombre explícito.

```powershell
npm.cmd ci --no-audit
npm.cmd exec -- playwright install chromium
npm.cmd run build
npm.cmd test -- --maxWorkers=2
npm.cmd run test:e2e
npm.cmd run test:persistence -- --project securetask-p2-acid-validation
npm.cmd run check:publication
```

La regresión consolidada aprobó **124/124 casos de Vitest** y **19/19 de Playwright en cada perfil**. CP15, durabilidad y recuperación de dependencias aprobaron por separado. Los 19 casos de navegador se repitieron al cambiar el perfil. [Resultados, tiempos y alcance](docs/screenshots/fase-18/regresion.txt)

## Documentación y defensa

- [Matriz de cumplimiento](docs/matriz-cumplimiento.md) · [Auditoría y hallazgos](docs/auditoria-tecnica.md) · [Plan de implementación](docs/plan-implementacion.md)
- [Índice de evidencias](docs/evidencias.md) · [Pruebas](docs/pruebas.md)
- [Guía operativa de exposición](docs/guia-exposicion-final.md) · [Guion de defensa](docs/defensa.md) · [Guía rápida de PowerShell](docs/guia-rapida-defensa.md)

La defensa usa el emulador y datos sintéticos. Firebase real quedó validado para el alcance ejecutado. La prueba aislada de audiencia con un token auténtico de otro proyecto quedó fuera del alcance aceptado. La durabilidad comprobada corresponde al mismo volumen PostgreSQL tras reinicio y recreación. Grafana y los almacenes de telemetría se ejecutan localmente. [Repositorio SecureTask 2.0](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas)
