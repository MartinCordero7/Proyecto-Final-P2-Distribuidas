# Guía de exposición y defensa de SecureTask 2.0

**Manual operativo para una defensa de 15 minutos**

Empieza con una tarea y sigue la misma operación hasta PostgreSQL y Grafana. Usa el emulador para el recorrido en vivo y el registro de la Fase 21 para contar qué se comprobó con Firebase real. La instalación y la preparación de sesiones se realizan antes de que empiece el cronómetro.

La documentación del proyecto y las instrucciones de esta fase fijan el límite en 15 minutos. En los archivos y nombres consultados del repositorio y del directorio del curso no se localizó el enunciado original ni la rúbrica del docente. El cronograma sigue la distribución solicitada y la matriz académica disponible. [Matriz de cumplimiento](matriz-cumplimiento.md)

## Cronograma

| Minuto | Bloque | Máximo |
| --- | --- | ---: |
| 00:00–01:00 | Introducción y objetivo | 1 min |
| 01:00–03:00 | Arquitectura distribuida y tecnologías | 2 min |
| 03:00–06:00 | Cinco principios SOLID | 3 min |
| 06:00–09:00 | ACID y demostración transaccional | 3 min |
| 09:00–10:00 | Manejo de excepciones | 1 min |
| 10:00–12:00 | Observabilidad | 2 min |
| 12:00–13:00 | Autenticación, seguridad e infraestructura | 1 min |
| 13:00–15:00 | Conclusiones y preguntas | 2 min |

## Recursos y servicios que debes preparar

- Arranca el proyecto emulado `securetask-p2-acid-validation` con los servicios `frontend`, `backend`, `postgres` y `firebase`. Verifica que `db-bootstrap` y `db-migrate` terminen en código 0.
- Activa el perfil `observability`, con `collector`, `loki`, `prometheus`, `tempo` y `grafana`. Usa `http://localhost:18085` para la web, `9299` para Auth Emulator, `4002` para su consola, `15434` para PostgreSQL del laboratorio y `http://localhost:13001/d/securetask-observabilidad` para el dashboard.
- Deja dos sesiones USER o pestañas de edición de **Preparar revisión** abiertas con la misma versión y una sesión ADMIN en otro contexto del navegador. Usa los accesos sintéticos generados bajo `.local/defensa/`, en privado. Deja lista **Verificar telemetría** para el cambio de estado del bloque de Grafana.
- Abre el diagrama del README, la lista de tareas, el dashboard y Explore. Fija en el editor `tasks.ts`, `task-input.ts`, `task-repository.ts`, `task-filters.ts`, `task-repository-contract.ts`, `admin-handlers.ts`, `server.ts`, `app.ts`, `errors.ts` y `auth.ts`. Prepara también `002_task_history.sql` y `postgres/application-grants.sql`.
- Conserva una terminal PowerShell con las variables del paso 07 cargadas y la guía de comandos a mano. Abre previamente el rollback, la carrera 200/409, la huella de durabilidad, el ensayo de recuperación y una traza con COMMIT. [Índice de evidencias](evidencias.md)
- Si la pila real sigue ocupando 18085 o hay otra pila en un puerto del laboratorio, usa un equipo con puertos disponibles o muestra el respaldo de esa parte. Si el laboratorio devuelve 429 después de una corrida intensiva, espera la ventana del limitador antes de empezar. Si faltan señales tras 20 segundos, usa el respaldo. La prueba completa de recuperación tardó unos 43 segundos y la de observabilidad 78 segundos, por lo que se reservan fuera del tiempo en vivo. [Ensayo técnico](screenshots/fase-18/ensayo.txt)

## Guion oral y referencias de cada bloque

### 00:00–01:00 · Introducción y objetivo

**Objetivo.** Presentar un caso vinculado a los requisitos académicos. **Guion.** «SecureTask permite trabajar con tareas propias y conservar el historial de sus cambios de estado. Voy a seguir una actualización para comprobar qué ocurre al confirmar, al competir con otra edición y al buscarla en la telemetría».

**Mostrar.** El panel de tareas desde la sesión USER y los RF-02 a RF-04 del README. El paso 11 sitúa estado, versión e historial en la interfaz. **Resultado esperado.** La audiencia identifica la operación que se seguirá en el resto de la defensa. **Transición.** «Veamos por qué una edición recorre varios componentes».

### 01:00–03:00 · Arquitectura distribuida y tecnologías

**Objetivo.** Explicar quién atiende cada tramo y cómo arranca. **Guion.** «Nginx sirve React y reenvía las rutas de API a Express. El SDK del navegador obtiene el ID token y el backend lo verifica con Firebase Admin. Express consulta PostgreSQL con una cuenta de aplicación. Los servicios se comunican por red y se ejecutan en contenedores coordinados por Compose».

**Mostrar.** El [diagrama](../README.md#arquitectura), `frontend/nginx.conf` para el proxy y `compose.yaml` para dependencias, redes y trabajos. Ejecuta el paso 12. Nginx mantiene la SPA y la API en un mismo origen para el navegador. Las capas de tareas, historial y administración viven dentro de un solo proceso Express. Bootstrap y migración son trabajos puntuales. Compose usa su estado de salida para ordenar el inicio. **Resultado esperado.** Se distinguen los servicios activos y los trabajos que terminan en código 0. **Transición.** «Dentro del backend, el código se divide por responsabilidad y contrato».

### 03:00–06:00 · Cinco principios SOLID

**Objetivo.** Mostrar un ejemplo por principio y vincularlo a un cambio de mantenimiento. **Guion.** «Parto del PATCH. Sigo la entrada y el acceso a datos. Luego muestro cómo se amplían los filtros y cómo se prueban los contratos sin inicializar toda la infraestructura».

| Principio | Qué mostrar | Justificación y beneficio |
| --- | --- | --- |
| SRP | `tasks.ts` y `registerTaskWrites`, `task-input.ts` y `updateTask`, `TaskRepository` en `task-repository.ts` | HTTP, esquema y persistencia cambian por motivos distintos. Ajustar un campo no obliga a reescribir las respuestas ni la transacción. |
| OCP | `composeTaskFilters` en `task-filters.ts` y las estrategias en `task-filter-strategies.ts` | Ampliar los criterios registrados conserva el compositor y sus parámetros SQL. Cada extensión se revisa en un punto acotado. |
| LSP | `PersonalTaskRepository` en `task-repository-contract.ts` y contrato compartido en `backend/tests/task-repository-contract.test.ts` | PostgreSQL y memoria cumplen el comportamiento prometido para tareas personales, incluyendo propietario, ausencia, edición, versión e historial. Esto facilita sustituir dependencias en pruebas. |
| ISP | `countUsers` en `admin-handlers.ts` y `UserLister` en `auth-contract.ts`. Contrastar `TaskReader` con `TaskWriter`. | Un consumidor recibe las capacidades que usa. Los dobles no implementan métodos de infraestructura ajenos al caso. |
| DIP | `server.ts` y `createApp` en `app.ts`, incluido `AppDependencies` | El arranque elige adaptadores. La lógica HTTP usa contratos y puede probarse con sustitutos. Las decisiones de infraestructura permanecen en la composición. |

**Demostración.** Señala los comentarios en el editor y usa el paso 13 si hace falta mostrar la selección de pruebas. Los cambios anteriores favorecen el mantenimiento y las pruebas. La escala de despliegue depende además de la carga y de las dependencias. **Transición.** «La separación nos permite observar con claridad qué se confirma en una edición y qué se revierte».

### 06:00–09:00 · ACID y transacción

**Objetivo.** Explicar las cuatro propiedades a partir de la misma actualización. **Guion.** «La tarea y el historial de un cambio de estado se escriben con el mismo cliente. La respuesta de éxito llega después del COMMIT. Un fallo al registrar el historial revierte la edición».

| Propiedad | Ancla y evidencia que debes mostrar |
| --- | --- |
| Atomicidad | `updateTransaction` en `task-repository.ts`. Señala `BEGIN ISOLATION LEVEL READ COMMITTED`, `COMMIT` y `ROLLBACK`. ACI-CP02 provoca un fallo real de INSERT en el laboratorio y compara fila y eventos después de revertir. |
| Consistencia | `001_tasks.sql` y `002_task_history.sql`. Muestra restricciones de estado, relación con la tarea, transición efectiva y unicidad por tarea y versión. CON-CP03 observa `23514`. |
| Aislamiento | `FOR UPDATE` y comparación de versión en `task-repository.ts`. AIS-CP03 observa dos competidores y una única edición confirmada con HTTP 200/409. AIS-CP04 verifica visibilidad de datos confirmados. |
| Durabilidad | DUR-CP01–05 y huella del mismo volumen. El estado confirmado y el historial se pidieron de nuevo por SQL y API después de reiniciar y recrear PostgreSQL. |

**Pantalla y resultado.** Ejecuta el paso 14. En el paso 15 guarda dos ediciones que parten de la misma versión y abre el historial de la tarea. La primera transición se registra y la edición obsoleta recibe 409. Muestra el registro de durabilidad en lugar de reiniciar servicios en vivo. Cambiar un atributo sin transición de estado puede aumentar la versión sin añadir un evento. [ACID](acid.md) · [Regresión](screenshots/fase-18/regresion.txt)

**Transición.** «El conflicto de versión tiene una respuesta para el usuario. Veamos cómo se distingue de un fallo interno o de una dependencia».

### 09:00–10:00 · Manejo de excepciones

**Objetivo.** Mostrar el contrato público y el diagnóstico interno. **Guion.** «Los límites de PostgreSQL y Firebase clasifican fallos conocidos. El middleware entrega respuestas uniformes. La aplicación conserva los detalles internos fuera de esa respuesta».

**Mostrar.** `handleError` en `errors.ts`, `classifyPostgresError` en `postgres.ts` y `firebaseAuthBoundary` en `firebase.ts`. Ejecuta el 401 del paso 16. Recuerda 400 para entrada inválida, 403 para privilegio insuficiente, 404 para recurso ausente o ajeno, 409 para conflicto, 500 para fallo interno y 503 para una dependencia temporalmente no disponible. Si tienes 20 segundos de margen, usa el paso 17. **Resultado esperado.** La llamada de loopback muestra un 401 con cuerpo público. La [evidencia de recuperación](screenshots/fase-18/regresion.txt) muestra el retorno a HTTP 200 tras recuperar las dependencias. **Transición.** «La respuesta le dice al cliente qué pasó. La telemetría nos permite localizar dónde».

### 10:00–12:00 · Observabilidad

**Objetivo.** Correlacionar una solicitud distribuida desde la operación hasta sus señales. **Guion.** «Pino escribe el evento estructurado. OpenTelemetry instrumenta HTTP, la transacción y llamadas de cliente. El Collector distribuye señales. Loki consulta logs, Prometheus agrega métricas y Tempo conserva trazas. Grafana conecta esas vistas».

**Mostrar.** Edita **Verificar telemetría** y guarda. Señala **Operaciones confirmadas**, **Resultados transaccionales** y, si aporta, **Conflictos de versión**. Usa los pasos 18–21. En Loki abre la entrada reciente y sigue **Traza en Tempo**. En Tempo muestra PATCH, `task.update` y el span PostgreSQL de COMMIT. En `backend/src/telemetry/logging.ts` y `setup.ts` indica formato e instrumentación. En `observability/grafana/provisioning/datasources/securetask.yaml` señala el enlace derivado. **Resultado esperado.** En el ensayo de la Fase 18 las señales aparecieron en aproximadamente 1,7 s en Loki y Tempo y 7,3 s en Prometheus. Usa hasta 20 s dentro del bloque, luego abre el respaldo. [Explore Loki](screenshots/fase-15/explore-loki.png) · [Explore Tempo](screenshots/fase-15/explore-tempo.png)

**Transición.** «Ahora comprobamos qué identidad pudo generar la operación y qué permisos tiene el backend».

### 12:00–13:00 · Autenticación, seguridad e infraestructura

**Objetivo.** Contrastar identidad, autorización y privilegio SQL. **Guion.** «Express verifica el ID token con Firebase Admin y pide comprobar revocación. Para ADMIN consulta también el permiso vigente. Para tareas personales el UID verificado limita la consulta. En PostgreSQL, bootstrap, migración y aplicación son tres identidades distintas».

**Mostrar.** Las dos sesiones del paso 22, `authenticate` y `requireAdmin` de `auth.ts`, `postgres/roles.sql` y `postgres/application-grants.sql`. El paso 23 muestra que `securetask_app` carece de superusuario, creación de bases y creación de roles. La prueba PRIV-CP04 previa devuelve `42501`. Las redes y volúmenes separan instalaciones, incluso si el proveedor Firebase es compartido. **Resultado esperado.** USER opera con sus tareas y ADMIN accede al panel. Para Firebase real, menciona Google, correo, rechazo de firma alterada, expiración natural, renovación sin nuevo ingreso, revocación y deshabilitación comprobadas. [Validación manual](validacion-firebase-real.md)

**Transición.** «Cierro con lo comprobado y con el límite de evidencia que conviene aclarar».

### 13:00–15:00 · Conclusiones y preguntas

**Objetivo.** Cerrar el caso y dejar evidencia localizable. **Guion.** «La edición confirma tarea e historial, detecta una versión obsoleta y deja una traza consultable. La regresión aprobó 124 de 124 con Vitest y 19 de 19 con Playwright en cada perfil. CP15 verificó persistencia en el laboratorio. El cierre manual con Firebase real tiene un registro independiente».

**Mostrar.** La matriz, el índice y el paso 24. **Resultado esperado.** Queda claro que AUTH-001 se cerró con limitación aceptada. La audiencia y el emisor originales fueron correctos. La audiencia manipulada fue rechazada con la firma invalidada. Queda fuera el ensayo aislado con un token auténtico de otro proyecto. **Cierre.** Pregunta al docente qué bloque quiere profundizar y abre la evidencia correspondiente.

## Secuencia de comandos para la defensa

Los pasos «Antes» y «Después» quedan fuera de los 15 minutos. Conserva la misma terminal PowerShell para reutilizar $lab y $vt. Las consultas de Explore se pegan en su fuente de datos. Los pasos de navegador se intercalan con los comandos.

### Antes de la exposición

#### 01. Ubicar el repositorio

**Antes — Obligatorio, PowerShell, ambos modos**

```powershell
Set-Location -LiteralPath 'C:\Users\alejo\OneDrive\Documentos\SEPTIMO SEMESTRE\DISTRIBUIDAS\P2\Proyecto_Final_P2'
git status --short --branch
git log -1 --oneline
```

**Resultado esperado.** La ruta corresponde a SecureTask 2.0 y Git muestra la revisión de trabajo.

**Qué decir.** El repositorio de entrega tiene historial propio.

**Siguiente acción.** Comprueba motores y puertos.

#### 02. Comprobar Docker y los puertos publicados

**Antes — Obligatorio, PowerShell, emulador**

```powershell
docker version
docker compose version
docker ps --format 'table {{.Names}}\t{{.Ports}}'
Get-NetTCPConnection -State Listen -LocalPort 18085,9299,4002,15434,13001 -ErrorAction SilentlyContinue
```

**Resultado esperado.** Docker responde. Los puertos deben estar libres o pertenecer al laboratorio que vas a reutilizar.

**Qué decir.** El puerto 18085 también se usó con Firebase real. Ambos modos necesitan puertos distintos si coinciden en la misma máquina.

**Siguiente acción.** Si hay una colisión, usa un equipo con los puertos libres o lleva el respaldo. El guion conserva la pila real y el proyecto original.

#### 03. Preparar dependencias de las demostraciones focalizadas

**Antes — Opcional, PowerShell, emulador**

```powershell
npm.cmd ci --no-audit
```

**Resultado esperado.** Se instalan las dependencias fijadas por el lockfile. Las operaciones de la interfaz usan el navegador habitual.

**Qué decir.** La instalación se hace antes de exponer. Las pruebas elegidas usan el runtime del proyecto.

**Siguiente acción.** Prepara la configuración privada.

#### 04. Crear la configuración del laboratorio si falta

**Antes — Obligatorio, PowerShell, emulador**

```powershell
New-Item -ItemType Directory -Force '.local/acid' | Out-Null
$labEnv = '.local/acid/stack.env'
if (-not (Test-Path -LiteralPath $labEnv)) {
  $labKeys = 1..4 | ForEach-Object {
    node -p "require('node:crypto').randomBytes(32).toString('hex')"
  }
  if (@($labKeys | Where-Object { $_ -match '^[a-f0-9]{64}$' }).Count -ne 4) {
    throw 'No se generaron las cuatro credenciales del laboratorio.'
  }
  @(
    'APP_PORT=18085'
    'APP_ORIGIN=http://localhost:18085'
    'FIREBASE_AUTH_PORT=9299'
    'FIREBASE_UI_PORT=4002'
    'EMULATOR_POSTGRES_DB=securetask_lsp_test'
    'GRAFANA_PORT=13001'
    "EMULATOR_POSTGRES_PASSWORD=$($labKeys[0])"
    "POSTGRES_APP_PASSWORD=$($labKeys[1])"
    "POSTGRES_MIGRATION_PASSWORD=$($labKeys[2])"
    "GRAFANA_ADMIN_PASSWORD=$($labKeys[3])"
  ) | Set-Content -LiteralPath $labEnv -Encoding ascii
  Remove-Variable labKeys
}
$labOverride = '.local/acid/stack.yaml'
if (-not (Test-Path -LiteralPath $labOverride)) {
  @(
    'services:'
    '  postgres:'
    '    ports:'
    '      - "127.0.0.1:15434:5432"'
    '    networks: [database, lsp_test]'
    'networks:'
    '  lsp_test:'
  ) | Set-Content -LiteralPath $labOverride -Encoding ascii
}
```

**Resultado esperado.** Los dos archivos existen bajo .local. Una configuración existente se reutiliza y debe corresponder a estos puertos y contener las claves del laboratorio.

**Qué decir.** Las contraseñas se generan y guardan sin mostrarlas. Si falta una clave de Grafana en una configuración heredada, complétala en privado siguiendo docs/pruebas.md y conserva la del volumen si ya existe.

**Siguiente acción.** Arranca Compose con el perfil.

#### 05. Arrancar la pila de defensa y activar observabilidad

**Antes — Obligatorio, PowerShell, emulador**

```powershell
$lab = @('compose','--env-file','.local/acid/stack.env',
  '-p','securetask-p2-acid-validation','-f','compose.yaml',
  '-f','compose.emulator.yaml','-f','.local/acid/stack.yaml',
  '-f','compose.observability.yaml','--profile','observability')
docker @lab up -d --build --wait --wait-timeout 150
if ($LASTEXITCODE -ne 0) { throw 'El laboratorio no quedó listo.' }
docker @lab ps -a
```

**Resultado esperado.** Frontend, backend, PostgreSQL y Firebase saludables. db-bootstrap y db-migrate en Exited (0). El perfil inicia Grafana y los servicios de telemetría.

**Qué decir.** Compose espera los trabajos SQL y las dependencias declaradas. Un trabajo puntual en código 0 se considera completado.

**Siguiente acción.** Comprueba cada punto de entrada.

#### 06. Comprobar salud SQL, Firebase y Grafana

**Antes — Obligatorio, PowerShell, emulador**

```powershell
curl.exe -fsS --max-time 5 http://127.0.0.1:18085/api/health
curl.exe -fsS --max-time 5 -o NUL http://127.0.0.1:9299/emulator/v1/projects/demo-securetask/config
if ($LASTEXITCODE -ne 0) { throw 'Auth Emulator no responde.' }
curl.exe -fsS --max-time 5 http://127.0.0.1:13001/api/health
docker @lab exec -T postgres pg_isready -U securetask_app -d securetask_lsp_test
node scripts/test-persistence.mjs --project securetask-p2-acid-validation --validate-only
```

**Resultado esperado.** La API devuelve data.status = ok. Auth Emulator responde, Grafana indica base de datos ok, pg_isready acepta conexiones y el selector confirma el laboratorio.

**Qué decir.** El healthcheck de la API cubre PostgreSQL. Auth y Grafana se comprueban por separado.

**Siguiente acción.** Prepara el entorno de las pruebas focalizadas.

#### 07. Configurar la terminal de laboratorio

**Antes — Obligatorio para los comandos SQL de prueba, PowerShell, emulador**

```powershell
$labConfig = Get-Content -Raw -LiteralPath '.local/acid/stack.env' |
  ConvertFrom-StringData
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '15434'
$env:PGDATABASE = 'securetask_lsp_test'
$env:PGUSER = 'securetask_app'
$env:PGPASSWORD = $labConfig['POSTGRES_APP_PASSWORD']
$env:SECURETASK_ACID_MIGRATOR_PASSWORD = $labConfig['POSTGRES_MIGRATION_PASSWORD']
$env:SECURETASK_ACID_POSTGRES = '1'
$env:SECURETASK_LSP_POSTGRES = '1'
$env:SECURETASK_SQL_PRIVILEGES = '1'
$env:APP_ORIGIN = 'http://localhost:18085'
$env:SECURETASK_TEST_AUTH_URL = 'http://localhost:9299'
$vt = './node_modules/vitest/vitest.mjs'
Remove-Variable labConfig
```

**Resultado esperado.** Las variables quedan en la sesión y el ejecutor habilita las pruebas de PostgreSQL. Las asignaciones no imprimen valores.

**Qué decir.** Express y las escrituras bajo prueba usan el usuario de aplicación. Los triggers de prueba se preparan con el migrador del laboratorio.

**Siguiente acción.** Crea los datos sintéticos.

#### 08. Preparar cuentas y tareas del recorrido

**Antes — Obligatorio, PowerShell, emulador**

```powershell
if (-not (Test-Path -LiteralPath '.local/defensa/accesos.json')) {
  node scripts/prepare-defense.mjs --project securetask-p2-acid-validation
  if ($LASTEXITCODE -ne 0) { throw 'No se preparó el escenario de defensa.' }
}
```

**Resultado esperado.** El preparador produce dos cuentas, tres tareas, dos transiciones y un conflicto 409. Con un escenario existente, se conserva el archivo local.

**Qué decir.** En privado comprueba que los accesos correspondan al laboratorio activo. Si el volumen fue sustituido, conserva el archivo anterior aparte en privado y vuelve a preparar el escenario. No proyectes el JSON.

**Siguiente acción.** Abre las pestañas y deja las sesiones listas.


#### 08a. Reproducir durabilidad antes de la exposición

**Antes — Opcional, PowerShell, emulador.** El script comprueba el proyecto y el volumen desechables y reinicia o recrea su PostgreSQL. Termina antes de abrir las dos ediciones. Para mostrar la evidencia existente basta abrir el archivo de huellas.

```powershell
node scripts/test-durability.mjs --crash
```

**Resultado esperado.** La huella de la tarea y el historial permanece idéntica por SQL y API. El escenario de interrupción solo afecta al PostgreSQL del laboratorio.

**Qué decir.** El volumen conserva los datos confirmados tras reinicio, recreación y corte abrupto en el laboratorio.

**Siguiente acción.** Comprueba la salud del paso 06 y abre las pestañas del paso 09.

#### 09. Abrir la aplicación y la telemetría

**Antes — Obligatorio, PowerShell y navegador, emulador**

```powershell
Start-Process 'http://localhost:18085'
Start-Process 'http://localhost:13001/d/securetask-observabilidad'
Start-Process 'http://localhost:13001/explore'
```

**Resultado esperado.** Pestañas abiertas para aplicación, dashboard y Explore. USER y ADMIN quedan en contextos distintos. Prepara dos pestañas USER de edición de Preparar revisión con el mismo estado inicial.

**Qué decir.** La sesión es de pestaña. Confirma cada rol al preparar el navegador y mantén ocultos los datos de acceso.

**Siguiente acción.** Abre el diagrama del README, el editor y los respaldos.

#### 10. Confirmar disponibilidad de la pila real ya activa

**Antes — Opcional, PowerShell, Firebase real**

```powershell
docker ps --filter 'label=com.docker.compose.project=securetask-p2-real' --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
```

**Resultado esperado.** Solo si se eligió una revisión de la pila real, se observa su estado. La demostración principal sigue en el laboratorio emulado.

**Qué decir.** Las identidades Firebase son compartidas. La Fase 21 acredita la prueba real mediante el registro documental.

**Siguiente acción.** Si la pila real ocupa 18085, omite su pantalla durante el recorrido emulado o prepara el laboratorio en otro equipo.

### Durante la exposición

#### 11. Presentar el problema y el flujo

**00:00 — Obligatorio, Navegador, emulador**

**Resultado esperado.** Panel de tareas con historial y edición visible.

**Qué decir.** Una tarea tiene estado y versión. La aplicación detecta ediciones concurrentes y conserva la transición confirmada.

**Siguiente acción.** Abre el diagrama y muestra la pila.

#### 12. Mostrar servicios, redes y volúmenes

**01:15 — Obligatorio, PowerShell, emulador**

```powershell
docker @lab ps -a
docker network ls --filter 'label=com.docker.compose.project=securetask-p2-acid-validation'
docker volume ls --filter 'label=com.docker.compose.project=securetask-p2-acid-validation'
```

**Resultado esperado.** Servicios principales activos, trabajos SQL en código 0 y recursos nombrados del laboratorio.

**Qué decir.** React se sirve con Nginx, Express recibe la API y verifica identidad con Firebase. Las tareas se persisten en PostgreSQL.

**Siguiente acción.** Ve al editor y abre las referencias SOLID.

#### 13. Demostrar OCP, LSP, ISP y DIP con casos focalizados

**04:20 — Opcional, PowerShell, emulador**

```powershell
node $vt run backend/tests/task-filters.test.ts backend/tests/task-repository-contract.test.ts backend/tests/isp.test.ts backend/tests/http.test.ts -t 'composición de filtros|LSP|ISP|DIP' --maxWorkers=2
```

**Resultado esperado.** La selección reproduce los contratos ejercitados en la Fase 18. SRP se explica siguiendo el PATCH por router, esquema y repositorio.

**Qué decir.** El mismo contrato de tareas funciona con PostgreSQL y memoria. Los dobles inyectados prueban la composición y el alcance reducido de las interfaces.

**Siguiente acción.** Pasa al mismo PATCH y su transacción.

#### 14. Mostrar rollback, restricción y concurrencia

**06:20 — Obligatorio, PowerShell, emulador**

```powershell
node $vt run backend/tests/task-acid.test.ts -t 'ACI-CP02|CON-CP03|AIS-CP03|AIS-CP04' --reporter=verbose
```

**Resultado esperado.** En el laboratorio, ACI-CP02 comprueba rollback, CON-CP03 observa 23514 y AIS-CP03 comprueba HTTP 200/409. AIS-CP04 comprueba visibilidad del estado confirmado.

**Qué decir.** El trigger de prueba es temporal y las escrituras se realizan con el rol de aplicación. El bloqueo y la comparación de versión deciden qué edición se confirma.

**Siguiente acción.** Muestra las dos ediciones preparadas o el respaldo si vas justo de tiempo.

#### 15. Mostrar conflicto e historial de Preparar revisión

**07:10 — Obligatorio, Navegador, emulador**

**Resultado esperado.** Guarda la primera edición como En progreso. En la segunda, todavía abierta con la versión anterior, intenta guardar Completada. React informa el conflicto y ofrece recuperar la versión. La transición confirmada aparece en el historial tras recargar.

**Qué decir.** La primera operación confirma una versión nueva y un evento. La segunda no sobrescribe el cambio. Muestra la huella de DUR-CP01 a CP05 para el reinicio y la recreación.

**Siguiente acción.** Usa el conflicto como entrada al manejo de excepciones.

#### 16. Mostrar una ruta protegida sin sesión

**09:05 — Obligatorio, PowerShell, emulador**

```powershell
curl.exe -i --max-time 5 http://127.0.0.1:18085/api/tasks
```

**Resultado esperado.** HTTP 401 con respuesta pública de autenticación.

**Qué decir.** La API valida el token antes de consultar las tareas.

**Siguiente acción.** Muestra la clasificación en errors.ts y la evidencia 500/503.

#### 17. Reproducir respuestas con dependencias controladas

**09:35 — Contingencia, PowerShell, emulador**

```powershell
node $vt run backend/tests/http.test.ts -t 'EXC-CP01|EXC-CP04|EXC-CP08|EXC-CP09|EXC-CP10|EXC-CP11'
```

**Resultado esperado.** La selección muestra validación, autenticación, 409, error inesperado y dependencia temporalmente no disponible.

**Qué decir.** 400 y 409 son resultados públicos esperados. El 500 oculta el detalle interno y el 503 comunica una dependencia temporalmente no disponible. La recuperación está en la evidencia del laboratorio.

**Siguiente acción.** Pasa al dashboard sin interrumpir servicios.

#### 18. Generar una transición observable

**10:00 — Obligatorio, Navegador, emulador**

**Resultado esperado.** Edita Verificar telemetría de En progreso a Completada y guarda. En Grafana abre Operaciones confirmadas y Resultados transaccionales con Últimos 15 minutos.

**Qué decir.** La misma solicitud cambia la tarea y genera señales correlacionables. Mientras se exportan, explica la transacción.

**Siguiente acción.** Consulta la métrica o usa el panel si el tiempo es corto.

#### 19. Consultar el incremento por operación

**10:25 — Obligatorio, Explore / Prometheus, emulador**

```promql
sum by (operation) (increase(securetask_task_operations_total[5m]))
```

**Resultado esperado.** Se observa la serie change_state si la ventana incluye la operación y el scrape ya la recogió. Si aún no aparece, sigue a Loki y vuelve al panel después.

**Qué decir.** Prometheus responde preguntas agregadas por operación y tiempo.

**Siguiente acción.** Busca el evento reciente en Loki.

#### 20. Localizar el log de la transición

**10:50 — Obligatorio, Explore / Loki, emulador**

```logql
{service_name="securetask-api"} | json | event="task.state_changed"
```

**Resultado esperado.** Aparece el evento reciente con request_id y trace_id. Selecciona el más reciente después de guardar.

**Qué decir.** Pino emite JSON estructurado. Loki permite filtrar el evento y leer el contexto de la solicitud.

**Siguiente acción.** Pulsa Traza en Tempo en el log.

#### 21. Encontrar la operación si el enlace directo no abre

**11:20 — Contingencia, Explore / Tempo, emulador**

```traceql
{ name = "task.update" }
```

**Resultado esperado.** La búsqueda devuelve trazas de edición. Selecciona la vinculada por trace_id o la más reciente y revisa PATCH, task.update y COMMIT de PostgreSQL.

**Qué decir.** Tempo muestra la secuencia de spans. La correlación por trace_id une Loki y Tempo. Prometheus se vincula por operación y ventana temporal.

**Siguiente acción.** Concluye la correlación antes del minuto 12.

#### 22. Contrastar USER y ADMIN

**12:00 — Obligatorio, Navegador, emulador**

**Resultado esperado.** USER muestra sus tareas y ADMIN abre el panel con estadísticas y listados. Usa el 401 observado en el paso 16.

**Qué decir.** Express verifica el ID token con comprobación de revocación y consulta el claim ADMIN vigente. El UID delimita los recursos propios.

**Siguiente acción.** Muestra el rol de aplicación y el respaldo del rechazo SQL.

#### 23. Mostrar la cuenta con mínimo privilegio

**12:30 — Obligatorio, PowerShell, emulador**

```powershell
docker @lab exec -T postgres psql -XAt -U securetask_app -d securetask_lsp_test -c 'select current_user,rolsuper,rolcreatedb,rolcreaterole from pg_roles where rolname=current_user'
```

**Resultado esperado.** securetask_app con los tres privilegios administrativos en falso. El respaldo de PRIV-CP04 muestra SQLSTATE 42501.

**Qué decir.** La API tiene CRUD en tasks y lectura e inserción en task_history. El rechazo DDL se probó con esa identidad en el laboratorio.

**Siguiente acción.** Resume la evidencia real sin operar sobre cuentas compartidas.

#### 24. Cerrar y responder preguntas

**13:00 — Obligatorio, Editor y navegador, evidencia emulada y real**

**Resultado esperado.** Matriz e índice visibles. Se presentan 124/124 de Vitest y 19/19 de Playwright en cada perfil por separado de la comprobación manual real.

**Qué decir.** AUTH-001 abarcó firma, expiración, renovación y revocación. La audiencia aislada con token auténtico de otro proyecto quedó fuera del alcance aceptado.

**Siguiente acción.** Usa el tiempo restante para una pregunta o para abrir la evidencia.

### Después de la exposición

#### 25. Detener únicamente el laboratorio de defensa

**Después — Opcional, PowerShell, emulador**

```powershell
docker @lab stop
docker @lab ps -a
```

**Resultado esperado.** El laboratorio se detiene conservando los contenedores, los volúmenes y sus datos.

**Qué decir.** Ejecuta este cierre solo si corresponde al laboratorio de tu demostración. La pila real y el proyecto original quedan fuera del comando.

**Siguiente acción.** Cierra las sesiones de navegador y conserva las evidencias.

## Banco de preguntas para estudiar

Estas respuestas sirven para preparar la defensa. Mantén el tiempo de preguntas dentro del bloque 13:00–15:00.

1. **¿Por qué es una aplicación distribuida?** El navegador, Nginx, Express, PostgreSQL y Firebase ejecutan procesos distintos y se comunican mediante protocolos de red.
2. **¿Por qué se describe Express como un monolito modular?** Los módulos de autenticación, tareas y administración comparten un único despliegue de backend.
3. **¿Para qué sirve Nginx?** Sirve la aplicación React y deriva las solicitudes de `/api` a Express dentro de la red Docker.
4. **¿Dónde está SRP?** El router de tareas maneja HTTP, `task-input.ts` valida y `task-repository.ts` opera sobre PostgreSQL.
5. **¿Qué cambio demuestra OCP?** Prioridad se añadió al registro de estrategias junto a estado. El compositor mantuvo su algoritmo.
6. **¿Cómo se demuestra LSP?** Una suite compartida comprueba resultados equivalentes en PostgreSQL y memoria, incluidos propiedad, ausencia, actualizaciones parciales y conflicto de versión.
7. **¿Por qué se aplica ISP?** El consumidor depende de sus operaciones efectivas. `countUsers` usa solo `listUsers` y las consultas de tareas usan `TaskReader`.
8. **¿Cómo se distingue DIP de ISP?** ISP limita las operaciones de cada contrato. DIP permite que `createApp` use esos contratos y que `server.ts` componga PostgreSQL y Firebase.
9. **¿Qué dependencia puede sustituirse?** La prueba de `createApp` usa un repositorio en memoria y verificadores controlados. PostgreSQL y Firebase siguen siendo las implementaciones de ejecución.
10. **¿Qué garantiza la atomicidad?** Una conexión ejecuta toda la escritura, incluido el historial. La operación informa éxito después de `COMMIT`.
11. **¿Qué ocurre si falla el INSERT del historial?** El repositorio revierte y libera el cliente. Se conservan los atributos, la versión y los eventos previos.
12. **¿Dónde se garantiza la consistencia?** Zod valida la entrada. PostgreSQL aplica restricciones de estados, versiones y relaciones. La transacción vincula el evento con la actualización que lo originó.
13. **¿Por qué usar READ COMMITTED?** Junto al bloqueo de la fila propia y la comparación de versión, evita la actualización perdida en el caso probado. Las lecturas externas ven cambios confirmados.
14. **¿Cómo se evita una actualización perdida?** Dos solicitudes sobre la misma versión compiten por la fila. La ganadora confirma y la segunda recibe `409 TASK_VERSION_CONFLICT`.
15. **¿Qué registra el historial?** Cambios efectivos de estado con la versión resultante. Una edición ordinaria puede aumentar la versión sin generar historial.
16. **¿Qué se comprobó sobre durabilidad?** Los datos confirmados y sus huellas se conservaron tras reiniciar y recrear PostgreSQL con el mismo volumen, dentro del laboratorio.
17. **¿Qué sucede al perder el volumen?** La recuperación dependería de un respaldo. La prueba del proyecto conservó el volumen y evaluó reinicio y recreación.
18. **¿Cómo distingue el backend HTTP 500 de 503?** Usa 503 para indisponibilidad temporal reconocida de una dependencia y 500 genérico para un fallo inesperado.
19. **¿Qué ocurre cuando PostgreSQL deja de responder?** Los casos cubiertos producen 503. Al recuperarse PostgreSQL, las operaciones vuelven a funcionar sin alterar los datos previos comprobados.
20. **¿Qué ocurre si Firebase deja de responder?** Las verificaciones afectadas rechazan el acceso. El proveedor temporalmente no disponible puede provocar 503, según la clasificación del adaptador.
21. **¿Qué diferencia existe entre logs, métricas y trazas?** Los logs registran eventos. Las métricas agregan contadores y latencias. Las trazas muestran el recorrido y la duración de los spans.
22. **¿Cómo se relacionan los tres pilares?** Prometheus identifica una tendencia mediante etiquetas acotadas. Loki permite localizar el evento, y su `trace_id` abre la traza en Tempo desde Grafana.
23. **¿Grafana recibe la solicitud de la aplicación?** La operación va de Express a sus dependencias. Grafana consulta las fuentes de telemetría, de forma separada.
24. **¿Qué pasa si Grafana se detiene?** La aplicación puede operar con sus dependencias de negocio disponibles. La visualización queda temporalmente indisponible.
25. **¿Qué diferencia hay entre autenticación y autorización?** Firebase establece la identidad. Express decide si esa identidad dispone de rol administrativo o es propietaria de la tarea.
26. **¿Por qué no se guardan las cuentas en PostgreSQL?** Firebase administra cuentas, credenciales y claims. PostgreSQL conserva las tareas y su vínculo con el UID autenticado.
27. **¿Qué pasa al expirar un token?** El backend lo rechaza con 401. Una sesión válida puede obtener del SDK de Firebase un token renovado sin pedir otro inicio de sesión.
28. **¿Cerrar sesión equivale a revocarla?** El cierre elimina el estado local del navegador. La revocación opera en Firebase. La validación real comprobó el rechazo posterior del mismo token.
29. **¿Cómo se trata una cuenta deshabilitada?** La comprobación real obtuvo 401 con el token anterior. Una nueva autenticación recuperó el acceso después de rehabilitar la cuenta temporal.
30. **¿Cómo se comprueba el mínimo privilegio?** Express usa `securetask_app`. La evidencia muestra que puede operar tareas y consultar o insertar historial, mientras que un DDL devuelve `42501`.
31. **¿Qué quedó fuera del alcance en Firebase real?** Se verificaron los claims del token aceptado y el rechazo de un token manipulado. Quedó sin ejecutar la prueba aislada con un token auténtico firmado por otro proyecto.
32. **¿Qué se revisaría para producción?** Separar el proveedor de identidad compartido, definir respaldo y restauración, revisar TLS y gestión de secretos, y dimensionar retención y acceso a la telemetría. Son tareas de despliegue fuera del alcance de la validación académica.

### Cambios pequeños que podría solicitar el docente

| Solicitud | Primer lugar para revisar | Forma de acotar el cambio |
| --- | --- | --- |
| Cambiar el texto de un conflicto | `frontend/src/tasks.tsx` y `frontend/src/api.ts` | Ajustar el mensaje del flujo y conservar HTTP 409, versión y recuperación. |
| Agregar un criterio administrativo | `backend/src/task-filter-strategies.ts` y `backend/src/task-filters.ts` | Revisar el registro y añadir una estrategia parametrizada. Verificar el total filtrado y la consulta paginada. |
| Cambiar una regla de entrada | `backend/src/task-input.ts` | Modificar el esquema correspondiente y comprobar compatibilidad con PostgreSQL y el formulario. |
| Usar otro repositorio para probar el router | `backend/src/task-repository-contract.ts`, `backend/src/app.ts` y `backend/tests/support/in-memory-task-repository.ts` | Conservar los contratos y cambiar el montaje en pruebas. |
| Ajustar la consulta de un panel | `observability/grafana/dashboards/` | Mantener las unidades, la plantilla de ruta y las etiquetas de baja cardinalidad. |

Explica el límite del cambio antes de editar. Trabaja en un entorno autorizado y conserva el comportamiento previo para los demás escenarios.

<!-- page-break -->

## Consulta rápida durante la defensa

| Cronómetro | Orden y evidencia |
| --- | --- |
| 00:00–03:00 | Tarea en la interfaz → contenedores y salud → diagrama de arquitectura. Pasos 11–12. |
| 03:00–06:00 | SRP → OCP → LSP → ISP → DIP. Muestra símbolos y resultados ya disponibles. Pasos 13–14. |
| 06:00–09:00 | Cambia a completada → abre historial → guarda la versión antigua desde la pestaña B → muestra rollback, aislamiento y huellas. Pasos 15–17. |
| 09:00–10:00 | HTTP 401 en consola → clasificación → evidencia de 500, 503 y recuperación. Pasos 18–19. |
| 10:00–12:00 | Dashboard → PromQL → Loki → Tempo. Pasos 20–23. |
| 12:00–15:00 | Roles → cuenta SQL limitada y rechazo histórico → limitación de audiencia → preguntas. Paso 24. |

**Puertos.** Laboratorio emulado 18085, Auth 9299, UI Auth 4002, SQL 15434 y Grafana 13001. Entorno emulado habitual 18084 y Grafana 3001. Pila real 18085 en una ventana separada por la coincidencia de puertos.

**Archivos.** SOLID en `tasks.ts`, `task-input.ts`, `task-filters.ts`, `task-filter-strategies.ts`, `task-repository-contract.ts`, `admin-handlers.ts`, `app.ts` y `server.ts`. ACID en `task-repository.ts` y migraciones. Excepciones en `errors.ts`. Telemetría en `backend/src/telemetry/` y `observability/`.

**Frases clave.** Commit antes de informar éxito. Versión antigua devuelve 409. Propiedad ajena devuelve 404. La correlación con Tempo utiliza `trace_id`. El rol SQL de Express limita las operaciones de base, y el backend aplica la propiedad por UID.

**Resultados históricos.** Vitest 124/124. Playwright 19/19 con observabilidad y 19/19 sin observabilidad. CP15 aprobada en laboratorio. Firebase real validado manualmente con la limitación de audiencia documentada.

**Si falla el directo.** Cambia a [regresión final](screenshots/fase-18/regresion.txt), [ACID](acid.md), [excepciones](excepciones.md), [observabilidad](observabilidad.md), [privilegios](infraestructura.md) o [validación con Firebase real](validacion-firebase-real.md). Conserva el cronómetro.

<!-- page-break -->

## Anexo de comandos rápidos

### 01. Ubicar el repositorio

Antes — Obligatorio, PowerShell, ambos modos

```powershell
Set-Location -LiteralPath 'C:\Users\alejo\OneDrive\Documentos\SEPTIMO SEMESTRE\DISTRIBUIDAS\P2\Proyecto_Final_P2'
git status --short --branch
git log -1 --oneline
```

### 02. Comprobar Docker y los puertos publicados

Antes — Obligatorio, PowerShell, emulador

```powershell
docker version
docker compose version
docker ps --format 'table {{.Names}}\t{{.Ports}}'
Get-NetTCPConnection -State Listen -LocalPort 18085,9299,4002,15434,13001 -ErrorAction SilentlyContinue
```

### 03. Preparar dependencias de las demostraciones focalizadas

Antes — Opcional, PowerShell, emulador

```powershell
npm.cmd ci --no-audit
```

### 04. Crear la configuración del laboratorio si falta

Antes — Obligatorio, PowerShell, emulador

```powershell
New-Item -ItemType Directory -Force '.local/acid' | Out-Null
$labEnv = '.local/acid/stack.env'
if (-not (Test-Path -LiteralPath $labEnv)) {
  $labKeys = 1..4 | ForEach-Object {
    node -p "require('node:crypto').randomBytes(32).toString('hex')"
  }
  if (@($labKeys | Where-Object { $_ -match '^[a-f0-9]{64}$' }).Count -ne 4) {
    throw 'No se generaron las cuatro credenciales del laboratorio.'
  }
  @(
    'APP_PORT=18085'
    'APP_ORIGIN=http://localhost:18085'
    'FIREBASE_AUTH_PORT=9299'
    'FIREBASE_UI_PORT=4002'
    'EMULATOR_POSTGRES_DB=securetask_lsp_test'
    'GRAFANA_PORT=13001'
    "EMULATOR_POSTGRES_PASSWORD=$($labKeys[0])"
    "POSTGRES_APP_PASSWORD=$($labKeys[1])"
    "POSTGRES_MIGRATION_PASSWORD=$($labKeys[2])"
    "GRAFANA_ADMIN_PASSWORD=$($labKeys[3])"
  ) | Set-Content -LiteralPath $labEnv -Encoding ascii
  Remove-Variable labKeys
}
$labOverride = '.local/acid/stack.yaml'
if (-not (Test-Path -LiteralPath $labOverride)) {
  @(
    'services:'
    '  postgres:'
    '    ports:'
    '      - "127.0.0.1:15434:5432"'
    '    networks: [database, lsp_test]'
    'networks:'
    '  lsp_test:'
  ) | Set-Content -LiteralPath $labOverride -Encoding ascii
}
```

### 05. Arrancar la pila de defensa y activar observabilidad

Antes — Obligatorio, PowerShell, emulador

```powershell
$lab = @('compose','--env-file','.local/acid/stack.env',
  '-p','securetask-p2-acid-validation','-f','compose.yaml',
  '-f','compose.emulator.yaml','-f','.local/acid/stack.yaml',
  '-f','compose.observability.yaml','--profile','observability')
docker @lab up -d --build --wait --wait-timeout 150
if ($LASTEXITCODE -ne 0) { throw 'El laboratorio no quedó listo.' }
docker @lab ps -a
```

### 06. Comprobar salud SQL, Firebase y Grafana

Antes — Obligatorio, PowerShell, emulador

```powershell
curl.exe -fsS --max-time 5 http://127.0.0.1:18085/api/health
curl.exe -fsS --max-time 5 -o NUL http://127.0.0.1:9299/emulator/v1/projects/demo-securetask/config
if ($LASTEXITCODE -ne 0) { throw 'Auth Emulator no responde.' }
curl.exe -fsS --max-time 5 http://127.0.0.1:13001/api/health
docker @lab exec -T postgres pg_isready -U securetask_app -d securetask_lsp_test
node scripts/test-persistence.mjs --project securetask-p2-acid-validation --validate-only
```

### 07. Configurar la terminal de laboratorio

Antes — Obligatorio para los comandos SQL de prueba, PowerShell, emulador

```powershell
$labConfig = Get-Content -Raw -LiteralPath '.local/acid/stack.env' |
  ConvertFrom-StringData
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '15434'
$env:PGDATABASE = 'securetask_lsp_test'
$env:PGUSER = 'securetask_app'
$env:PGPASSWORD = $labConfig['POSTGRES_APP_PASSWORD']
$env:SECURETASK_ACID_MIGRATOR_PASSWORD = $labConfig['POSTGRES_MIGRATION_PASSWORD']
$env:SECURETASK_ACID_POSTGRES = '1'
$env:SECURETASK_LSP_POSTGRES = '1'
$env:SECURETASK_SQL_PRIVILEGES = '1'
$env:APP_ORIGIN = 'http://localhost:18085'
$env:SECURETASK_TEST_AUTH_URL = 'http://localhost:9299'
$vt = './node_modules/vitest/vitest.mjs'
Remove-Variable labConfig
```

### 08. Preparar cuentas y tareas del recorrido

Antes — Obligatorio, PowerShell, emulador

```powershell
if (-not (Test-Path -LiteralPath '.local/defensa/accesos.json')) {
  node scripts/prepare-defense.mjs --project securetask-p2-acid-validation
  if ($LASTEXITCODE -ne 0) { throw 'No se preparó el escenario de defensa.' }
}
```

### 08a. Reproducir durabilidad en el laboratorio

Antes — Opcional, PowerShell, emulador

```powershell
node scripts/test-durability.mjs --crash
```

### 09. Abrir la aplicación y la telemetría

Antes — Obligatorio, PowerShell y navegador, emulador

```powershell
Start-Process 'http://localhost:18085'
Start-Process 'http://localhost:13001/d/securetask-observabilidad'
Start-Process 'http://localhost:13001/explore'
```

### 10. Confirmar disponibilidad de la pila real ya activa

Antes — Opcional, PowerShell, Firebase real

```powershell
docker ps --filter 'label=com.docker.compose.project=securetask-p2-real' --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
```

### 12. Mostrar servicios, redes y volúmenes

01:15 — Obligatorio, PowerShell, emulador

```powershell
docker @lab ps -a
docker network ls --filter 'label=com.docker.compose.project=securetask-p2-acid-validation'
docker volume ls --filter 'label=com.docker.compose.project=securetask-p2-acid-validation'
```

### 13. Demostrar OCP, LSP, ISP y DIP con casos focalizados

04:20 — Opcional, PowerShell, emulador

```powershell
node $vt run backend/tests/task-filters.test.ts backend/tests/task-repository-contract.test.ts backend/tests/isp.test.ts backend/tests/http.test.ts -t 'composición de filtros|LSP|ISP|DIP' --maxWorkers=2
```

### 14. Mostrar rollback, restricción y concurrencia

06:20 — Obligatorio, PowerShell, emulador

```powershell
node $vt run backend/tests/task-acid.test.ts -t 'ACI-CP02|CON-CP03|AIS-CP03|AIS-CP04' --reporter=verbose
```

### 16. Mostrar una ruta protegida sin sesión

09:05 — Obligatorio, PowerShell, emulador

```powershell
curl.exe -i --max-time 5 http://127.0.0.1:18085/api/tasks
```

### 17. Reproducir respuestas con dependencias controladas

09:35 — Contingencia, PowerShell, emulador

```powershell
node $vt run backend/tests/http.test.ts -t 'EXC-CP01|EXC-CP04|EXC-CP08|EXC-CP09|EXC-CP10|EXC-CP11'
```

### 19. Consultar el incremento por operación

10:25 — Obligatorio, Explore / Prometheus, emulador

```promql
sum by (operation) (increase(securetask_task_operations_total[5m]))
```

### 20. Localizar el log de la transición

10:50 — Obligatorio, Explore / Loki, emulador

```logql
{service_name="securetask-api"} | json | event="task.state_changed"
```

### 21. Encontrar la operación si el enlace directo no abre

11:20 — Contingencia, Explore / Tempo, emulador

```traceql
{ name = "task.update" }
```

### 23. Mostrar la cuenta con mínimo privilegio

12:30 — Obligatorio, PowerShell, emulador

```powershell
docker @lab exec -T postgres psql -XAt -U securetask_app -d securetask_lsp_test -c 'select current_user,rolsuper,rolcreatedb,rolcreaterole from pg_roles where rolname=current_user'
```

### 25. Detener únicamente el laboratorio de defensa

Después — Opcional, PowerShell, emulador

```powershell
docker @lab stop
docker @lab ps -a
```
