# Pruebas y evidencias de SecureTask 2.0

## Fase 18 · Regresión consolidada

La copia de `4bd60dc` se creó con `git archive`, sin archivos locales ni binarios. Se instalaron las dependencias por lockfile y Chromium en esa copia. Las correcciones de los ejecutores y el procedimiento de preparación de la defensa se probaron allí.

| Ejecución | Resultado |
| --- | --- |
| Instalación | Imágenes construidas, esquema inicializado e identidades SQL separadas. Los trabajos puntuales terminaron en código 0. |
| Compilación | TypeScript de la aplicación, Vite y comprobación estricta de los contratos aprobados. |
| Vitest | **124/124 casos únicos** en 12 archivos. Incluye 9 casos nuevos de selección segura. |
| Playwright | **19 casos únicos**, aprobados con y sin observabilidad. La prueba dirigida de SRP repite un caso. |
| Comprobaciones independientes | CP15, durabilidad, adopción de volumen existente, recuperación de PostgreSQL y Auth Emulator, e integración de Loki, Prometheus, Tempo y Grafana. |

[Resultados exactos](screenshots/fase-18/regresion.txt) · [Instalación](screenshots/fase-18/instalacion.txt) · [CP15](screenshots/fase-18/cp15.txt) · [Ensayo técnico](screenshots/fase-18/ensayo.txt)

## Fases 16 y 17 · Autenticación e infraestructura

| Verificación | Resultado |
| --- | --- |
| Referencia `3680f32` | Vitest 97/97 y Playwright 18/18. |
| Regresión con roles separados | Vitest 115/115 con PostgreSQL y Playwright 19/19 con y sin observabilidad. Compilación y tipos estrictos aprobados. |
| Autenticación | AUTH-CP01–17 comprobados mediante el emulador y dobles según el caso. La sesión anterior y la sesión nueva sin ADMIN devolvieron 403 tras retirar el rol. En esas fases quedó pendiente la verificación con Firebase real. La [Fase 21](validacion-firebase-real.md) consolidó su validación manual posterior. |
| Mínimo privilegio | Dieciséis comprobaciones PostgreSQL. CRUD e historial permitidos, cambios administrativos y modificaciones directas del historial rechazados. |
| Instalación y adopción | Dos migraciones aplicadas desde una base vacía; se preservaron los datos de la base previa y su registro de migraciones. |
| Persistencia, excepciones y observabilidad | CP15, DUR-CP01–05, recuperación de PostgreSQL y Auth Emulator, y comprobaciones de Loki, Prometheus, Tempo y Grafana aprobadas. |

[Autenticación](screenshots/fase-16/autenticacion.txt) · [Privilegios](screenshots/fase-17/privilegios.txt) · [Instalación](screenshots/fase-17/instalacion.txt) · [Regresión](screenshots/fase-17/regresion.txt) · [Despliegue](screenshots/fase-17/despliegue.txt)

Después de [preparar la pila ACID](#preparar-la-pila-acid), ejecuta las comprobaciones específicas desde PowerShell. El puerto SQL se publica sólo en el laboratorio. El migrador de ese laboratorio prepara el trigger de prueba y Express hace las escrituras con `securetask_app`.

```powershell
npm.cmd test -- backend/tests/postgres-privileges.test.ts --reporter=verbose
npm.cmd test -- backend/tests/http.test.ts -t AUTH-CP13 --reporter=verbose
npm.cmd run test:e2e -- tests/e2e/auth.spec.ts tests/e2e/admin.spec.ts tests/e2e/tasks.spec.ts tests/e2e/task-history.spec.ts
node scripts/test-dependency-recovery.mjs --firebase
```

## Fases 12 a 15 · Observabilidad

| Ejecución | Resultado |
| --- | --- |
| Referencia `c7bad0d` | Vitest 94/94 y Playwright 18/18. |
| Regresión | TypeScript, Vite y tipos estrictos aprobados. Vitest 97/97 con PostgreSQL, Playwright 18/18 con exportación desactivada y 18/18 con exportación activa. CP15 y DUR-CP01–05 aprobadas. |
| LOG-CP01–08 | JSON local, eventos y correlación en Loki. Marcadores de cuerpo, credencial sintética y URL ausentes de la salida comprobada. |
| MET-CP01–09 | Incrementos reales, histograma, conflictos, rollback y cardinalidad verificados mediante Prometheus. |
| TRA-CP01–09 | Traza confirmada, revertida y de dependencia, con ID W3C, relaciones padre-hijo y vínculo con logs. |
| Integración | Cinco endpoints disponibles, fuentes y dashboard aprovisionados. El perfil dejó crear tareas con cada servicio de telemetría apagado por separado. |

[Logs](screenshots/fase-12/loki-y-redaccion.txt) · [Métricas](screenshots/fase-13/prometheus.txt) · [Trazas](screenshots/fase-14/tempo.txt) · [Integración](screenshots/fase-15/integracion.txt) · [Regresión](screenshots/fase-15/regresion.txt) · [Recursos](screenshots/fase-15/recursos.txt)

Primero ejecuta la [preparación de la pila ACID](#preparar-la-pila-acid). Verifica que 13001 esté libre para esta prueba y conserva su archivo local de contraseñas. El script requiere el proyecto desechable y comprueba los volúmenes antes de detener servicios.

```powershell
$grafanaLabPassword = node -p "require('node:crypto').randomBytes(32).toString('hex')"
Add-Content -Encoding ascii .local/acid/stack.env @('GRAFANA_PORT=13001', "GRAFANA_ADMIN_PASSWORD=$grafanaLabPassword")
$obsLab = $acidLab + @('-f', 'compose.observability.yaml', '--profile', 'observability')
docker @obsLab up -d --build --wait
npm.cmd test -- backend/tests/observability.test.ts --reporter=verbose
node scripts/test-observability.mjs
node scripts/test-observability.mjs --outages
npm.cmd run test:e2e
```

`--outages` comprueba PostgreSQL, recuperación, interrupciones individuales en telemetría y recreación de Grafana con el mismo volumen. Para repetir CP15 y el ensayo de durabilidad sigue las instrucciones de la pila ACID. Para retirar los recursos de observabilidad y datos temporales, usa `docker @obsLab down --volumes` con ese mismo nombre de proyecto.

## Fase 11 · Manejo integral de excepciones

| Ejecución | Resultado final |
| --- | --- |
| Referencia `c04313b` | Vitest 77/77 y Playwright 17/17 con PostgreSQL y Auth Emulator. |
| Compilación | TypeScript, Vite y comprobación estricta del backend y sus contratos aprobados. Vite conservó los avisos de directivas de React Router. |
| Vitest completo | 94/94. Incluye validación, acceso, conflicto, fallos de dependencias y migración. LSP 16/16 más una prueba HTTP por adaptador, ISP 7/7 y DIP 9/9 con dobles. |
| Playwright completo | 18/18. Se conservan sesión, roles, propiedad, CRUD, filtros, historial y recuperación del conflicto. El caso nuevo verifica el mensaje 503 y el borrador conservado. |
| Fallos de infraestructura | PostgreSQL y Auth Emulator desechables devolvieron 503 al detenerse y HTTP 200 al recuperarse. El backend conservó su contenedor y los datos conservaron su versión e historial. |
| ACID y CP15 | Casos ACI, CON, AIS y DUR aprobados. CP15 volvió a conservar identidad y tarea tras reiniciar la pila temporal. |

[Matriz de excepciones](screenshots/fase-11/matriz-excepciones.md) · [Respuestas HTTP](screenshots/fase-11/respuestas-http.txt) · [Indisponibilidad y recuperación](screenshots/fase-11/infraestructura.txt) · [Regresión](screenshots/fase-11/regresion.txt) · [Despliegue](screenshots/fase-11/despliegue.txt)

Para ejecutar los casos HTTP y de frontend con dobles, desde la raíz:

```powershell
npm.cmd test -- backend/tests/http.test.ts -t EXC --reporter=verbose
npm.cmd test -- backend/tests/migrate-errors.test.ts frontend/tests/api-response.test.ts --reporter=verbose
```

Para la prueba real, primero [prepara la pila de ACID en loopback](#preparar-la-pila-acid). El script verifica etiqueta de proyecto, puertos, modo emulado y volúmenes propios antes de detener una dependencia.

```powershell
node scripts/test-dependency-recovery.mjs
node scripts/test-dependency-recovery.mjs --firebase
npm.cmd run test:e2e -- tests/e2e/exceptions.spec.ts
```

El primero comprueba PostgreSQL y el segundo añade Auth Emulator. La recuperación de Auth usa un nuevo inicio de sesión con el mismo UID. El caso de navegador inyecta el 503 únicamente en la página de pruebas y confirma su efecto sobre la interfaz. Para repetir CP15 usa el [procedimiento actual del laboratorio](#preparar-la-pila-acid).

## Fases 07 a 10 · Regresión ACID y SOLID

| Nivel | Resultado |
| --- | --- |
| Referencia `d54ca5e` | Vitest 56/56 con PostgreSQL y Playwright 15/15. |
| Compilación | TypeScript, Vite y verificación TypeScript estricta de los contratos aprobados. Vite conserva los avisos de directivas de sus dependencias. |
| Vitest final | 77/77. Incluye siete casos ISP, nueve DIP con dobles, 16 casos LSP y un escenario HTTP por adaptador, más la integración ACID. |
| Playwright | 17/17 con Auth Emulator y PostgreSQL, con CRUD, historial, propiedad, 409, sesión, roles y filtros ADMIN. El panel de historial se capturó con datos sintéticos. |
| PostgreSQL desechable | Instalación desde cero, migración con 44 tareas de la regresión previa, restricciones SQL, rollback y tres rondas de concurrencia. |
| Persistencia | DUR-CP01 a CP05 y CP15. Reinicio, recreación e interrupción de PostgreSQL se probaron con el mismo volumen temporal. CP15 reinició la pila temporal completa. |

[Atomicidad](screenshots/fase-07/atomicidad.txt) · [Consistencia](screenshots/fase-08/consistencia.txt) · [Aislamiento](screenshots/fase-09/aislamiento.txt) · [Durabilidad](screenshots/fase-10/durabilidad.txt) · [Regresión integral](screenshots/fase-10/regresion.txt) · [Despliegue habitual](screenshots/fase-10/despliegue.txt)

### Preparar la pila ACID

Usa una sesión PowerShell nueva desde la raíz. Comprueba libres 18085, 9299, 4002 y 15434, y que el nombre de proyecto `securetask-p2-acid-validation` esté libre. La contraseña aleatoria y los archivos de ejecución quedan bajo `.local`, excluido de Git.

```powershell
New-Item -ItemType Directory -Force '.local/acid' | Out-Null
$acidLabPassword = node -p "require('node:crypto').randomBytes(32).toString('hex')"
if ($LASTEXITCODE -ne 0 -or -not $acidLabPassword) { throw 'Falta la contraseña temporal.' }
$acidLabAppPassword = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$acidLabMigratorPassword = node -p "require('node:crypto').randomBytes(32).toString('hex')"
[IO.File]::WriteAllLines((Join-Path $PWD '.local/acid/stack.env'), [string[]]@(
    'APP_PORT=18085', 'APP_ORIGIN=http://localhost:18085', 'FIREBASE_AUTH_PORT=9299', 'FIREBASE_UI_PORT=4002',
    'EMULATOR_POSTGRES_DB=securetask_lsp_test',
    "EMULATOR_POSTGRES_PASSWORD=$acidLabPassword",
    "POSTGRES_APP_PASSWORD=$acidLabAppPassword",
    "POSTGRES_MIGRATION_PASSWORD=$acidLabMigratorPassword"
))
[IO.File]::WriteAllText((Join-Path $PWD '.local/acid/stack.yaml'), @'
services:
  postgres:
    ports:
      - "127.0.0.1:15434:5432"
    networks: [database, lsp_test]
networks:
  lsp_test:
'@)
$acidLab = @('compose', '--env-file', '.local/acid/stack.env', '-p', 'securetask-p2-acid-validation',
    '-f', 'compose.yaml', '-f', 'compose.emulator.yaml', '-f', '.local/acid/stack.yaml')
docker @acidLab up --build -d --wait --wait-timeout 150
if ($LASTEXITCODE -ne 0) { throw 'No arrancó la pila desechable.' }
docker @acidLab exec -T postgres psql -XAt -U securetask_demo -d securetask_lsp_test -v ON_ERROR_STOP=1 -c 'CREATE SCHEMA IF NOT EXISTS acid_migration_test AUTHORIZATION securetask_migrator'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el esquema desechable de pruebas.' }
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '15434'
$env:PGDATABASE = 'securetask_lsp_test'
$env:PGUSER = 'securetask_app'
$env:PGPASSWORD = $acidLabAppPassword
$env:SECURETASK_ACID_MIGRATOR_PASSWORD = $acidLabMigratorPassword
$env:SECURETASK_SQL_PRIVILEGES = '1'
$env:SECURETASK_LSP_POSTGRES = '1'
$env:SECURETASK_ACID_POSTGRES = '1'
$env:APP_ORIGIN = 'http://localhost:18085'
$env:SECURETASK_TEST_AUTH_URL = 'http://localhost:9299'
npm.cmd test
npm.cmd run test:e2e
node scripts/test-durability.mjs --crash
```

Para contar también la prueba heredada de capturas, establece `SECURETASK_CAPTURE=1` y un `SECURETASK_CAPTURE_DIR` dentro de `.local` antes de Playwright. Si Chromium está en la caché local del proyecto, usa `$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.local/playwright'`. Los comandos por escenario están en el [recorrido de defensa](acid.md#defensa-de-cuatro-minutos).

CP15 exige el nombre del proyecto y valida etiquetas Compose, puertos locales, volúmenes y la configuración de Express. Solo reinicia PostgreSQL y Auth Emulator por ID. `--validate-only` comprueba la selección sin registrar cuentas ni reiniciar. Los otros ensayos que interrumpen servicios también verifican el laboratorio.

Playwright exige `APP_ORIGIN=http://localhost:18085` y `SECURETASK_TEST_AUTH_URL=http://localhost:9299` y valida el mismo proyecto antes de ejecutar o listar los casos. Esto evita que el navegador abra la pila habitual por defecto.

```powershell
npm.cmd run test:persistence -- --project securetask-p2-acid-validation --validate-only
npm.cmd run test:persistence -- --project securetask-p2-acid-validation
docker @acidLab stop
```

`stop` conserva los volúmenes. Puedes retirar contenedores temporales con `docker @acidLab down`. Si Docker agotó los rangos automáticos, reserva subredes comprobadas libres en `.local/acid/stack.yaml`. La configuración de redes de la prueba queda fuera del Compose habitual. [Rangos y evidencias del laboratorio](screenshots/fase-18/instalacion.txt)

## Fase 06 · Inversión de dependencias

Desde la [pila de pruebas](#preparar-la-pila-acid), ejecuta `npm.cmd test -- backend/tests/http.test.ts -t DIP`. [Resultados históricos](screenshots/fase-06/resultados-pruebas.txt)

## Fase 05 · Segregación de interfaces

### Reproducir las pruebas de ISP

`npm.cmd test -- backend/tests/isp.test.ts`. [Resultados históricos](screenshots/fase-05/resultados-pruebas.txt)

## Fase 04 · Sustitución de Liskov

### Reproducir la suite con ambos adaptadores

Con la [pila de pruebas](#preparar-la-pila-acid) y PostgreSQL habilitado, ejecuta `npm.cmd test -- backend/tests/task-repository-contract.test.ts`. [Resultados históricos](screenshots/fase-04/contrato-y-consumidor.txt)

## Fase 03 · Filtros administrativos extensibles

`npm.cmd test -- backend/tests/task-filters.test.ts` y `npm.cmd run test:e2e -- tests/e2e/admin-filters.spec.ts`. [Resultados históricos](screenshots/fase-03/pruebas.txt)

## Fase 02 · Responsabilidad única

### Reproducir la demostración de parche

Con el laboratorio activo, ejecuta `npm.cmd run test:e2e -- tests/e2e/tasks.spec.ts -g SRP`. [Contrato y resultado histórico](screenshots/fase-02/contrato-http.txt)

## Referencia histórica de la práctica original

Los resultados siguientes pertenecen al proyecto base en el commit `c70fa31fd747663b610c0e6e86e613882d4f2224`. La [Fase 00](screenshots/fase-00/README.md) registra la primera ejecución del entorno independiente.

## Pruebas automatizadas con Firebase Authentication Emulator

La ejecución automatizada previa se realizó el 12 de diciembre de 2026 en Windows con Docker Desktop. Se usó el proyecto `demo-securetask` en `http://localhost:18083`, con Firebase Authentication Emulator en los puertos 9099 y 4000.

| Verificación | Resultado |
| --- | --- |
| Docker Compose | Los cuatro servicios del emulador alcanzaron el estado `healthy`. La API de salud devolvió HTTP 200. |
| Vitest | 9 de 9 aprobadas en Node.js 24 dentro de Docker. La instalación local de dependencias Linux carecía del lanzador de Vitest para Windows. |
| Playwright | 12 de 12 aprobadas en Chromium con captura habilitada. Cubren CP01 a CP14, página de inicio, perfil, recuperación y evidencias. |
| CP15 | Aprobada tras detener y levantar los cuatro servicios. La cuenta conservó su UID y PostgreSQL devolvió la misma tarea. |
| Evidencias | E01 a E12 documentan los flujos del emulador y los servicios en Docker Desktop. |

## Cobertura de los escenarios académicos

Los casos CP01 a CP15 aprobaron en el emulador. CP16 aprobó mediante comprobación manual con Firebase Authentication real.

| ID | Escenario | Verificación |
| --- | --- | --- |
| CP01 | Registro con correo | Playwright valida el panel, rol USER y sesión tras recargar. |
| CP02 | Inicio de sesión válido | Playwright valida acceso a Mi panel. |
| CP03 | Contraseña incorrecta | Playwright valida rechazo con mensaje en español. |
| CP04 | Cierre de sesión | Playwright comprueba el aviso y el bloqueo posterior. |
| CP05 | Acceso privado anónimo | Playwright valida redirección al formulario de ingreso. |
| CP06 | API sin token | HTTP 401 con Express y en la pila emulada. |
| CP07 | API con token inválido | HTTP 401 con Express y en la pila emulada. |
| CP08 | Creación de tarea | Playwright confirma la tarea y su prioridad. |
| CP09 | Edición de tarea propia | Playwright comprueba los cambios y el marcado como completada. |
| CP10 | Eliminación de tarea propia | Playwright comprueba cancelación y eliminación confirmada. |
| CP11 | Acceso a tarea ajena | Playwright comprueba 404 para consulta, edición y eliminación. |
| CP12 | Acceso administrativo como USER | Playwright comprueba 403 en la API y acceso denegado en la UI. |
| CP13 | Acceso administrativo como ADMIN | Playwright usa Firebase Admin SDK y la función del script para conceder y retirar el claim, y verifica el panel y el acceso efectivo. |
| CP14 | Manipulación del rol desde el cliente | Playwright comprueba rechazo de campos inesperados y que el usuario sigue siendo USER. |
| CP15 | Persistencia después del reinicio | El script de persistencia reinicia los servicios y compara el UID y la tarea guardada. |
| CP16 | Google con Firebase real | Aprobado mediante comprobación manual del estudiante el 12 de diciembre de 2026. El selector de Google dio paso a **Mi panel**. Evidencias E13 y E14. |

Vitest valida reglas de dominio, respuestas HTTP de Express, entornos de Firebase y mensajes de autenticación. Las pruebas de navegador e integración usan cuentas nuevas del emulador por ejecución. La recuperación de contraseña verifica que Firebase Emulator emite la acción de restablecimiento.

El resultado anterior pertenece a la práctica original. En SecureTask 2.0, [CP15 usa la pila desechable](#preparar-la-pila-acid).

## Requisitos académicos

| Requisito | Verificación de entrega |
| --- | --- |
| Integrar la herramienta de autenticación investigada | Firebase Authentication comprobado con Auth Emulator y con el proyecto real `task-692b5`. |
| Inicio y cierre de sesión | Aprobados con correo y contraseña en CP02 y CP04 y comprobados en el modo real. El acceso con Google aprobó CP16. |
| Funcionalidades exclusivas | CP05 y CP08 a CP11 verifican rutas privadas, gestión de tareas y aislamiento por propietario. |
| Roles USER y ADMIN | CP12 a CP14 verifican acceso administrativo, retirada del rol y rechazo de privilegios enviados por el cliente. |
| Ejecución con Docker | Cuatro servicios operativos en el emulador y tres en el entorno real. CP15 verificó la persistencia de los datos emulados. |
| Código fuente en un repositorio público | Código publicado en [Distribuidas_Autenticacion_Practica](https://github.com/MartinCordero7/Distribuidas_Autenticacion_Practica), rama `main`. |
| Descripción, tecnologías y configuración | El [README](../README.md) reúne la arquitectura, los requisitos y los comandos para ambos modos. |
| Capturas históricas | Se conservaron las 17 evidencias de la práctica, 12 del emulador y 5 del modo real. [Índice](evidencias.md) |

## Evidencias de infraestructura e identidad

E11 muestra las cuentas del emulador en `http://localhost:4000/auth`. E12 corresponde al proyecto Compose `securetask-demo`. E17 muestra los tres servicios de `securetask-real`. Los proyectos Compose usan redes y volúmenes independientes.

## Verificación manual de Firebase real

SecureTask 2.0 se validó con Firebase real el 13 de diciembre de 2026. La [Fase 21](validacion-firebase-real.md) recoge los resultados informados por el propietario, separados de Vitest, Playwright y CP15. Los escenarios de este apartado corresponden al proyecto original.

El estudiante realizó estas comprobaciones el **12 de diciembre de 2026** en el proyecto Firebase `task-692b5`, con SecureTask en `http://localhost:18083`.

| Comprobación manual | Resultado observado |
| --- | --- |
| Registro con correo electrónico y contraseña | Se creó una cuenta con el proveedor de correo de Firebase Authentication. |
| Inicio y cierre de sesión | La cuenta inició sesión con sus credenciales y pudo cerrarla desde la aplicación. |
| Creación de tareas | Se creó una tarea y apareció en el panel personal. |
| Inicio de sesión con Google | Se completó el acceso desde el selector de cuentas de Google y se abrió el panel personal. E13 y E14. |
| Registro de usuarios en Firebase Console | La consola mostró las cuentas asociadas a los proveedores de correo y Google. E15. |
| Asignación de ADMIN | Se asignó el rol mediante Firebase Custom Claims. |
| Acceso administrativo y consulta de tareas ajenas | La cuenta ADMIN accedió a la sección de administración y consultó tareas de otra cuenta en **Tareas del sistema**. E16. |
| Ejecución con Docker | Frontend, backend y PostgreSQL se ejecutaron bajo `securetask-real`. E17. |

Durante la revisión de las evidencias, se volvió a comprobar el estado `healthy` de los tres servicios y la respuesta HTTP 200 del endpoint `/api/health`. Los resultados de Vitest, Playwright y la prueba de persistencia corresponden a la ejecución previa con el emulador.

Se ocultaron con máscaras opacas los datos personales y privados visibles en E13 a E17. Las capturas conservan los indicadores de autenticación, proveedores, roles, tareas y servicios necesarios para la comprobación.
