# Pruebas y evidencias de SecureTask 2.0

## Fases 16 y 17 · Autenticación e infraestructura

| Verificación | Resultado |
| --- | --- |
| Referencia `3680f32` | Vitest 97/97 y Playwright 18/18. |
| Regresión con roles separados | Vitest 115/115 con PostgreSQL y Playwright 19/19 con y sin observabilidad. Compilación y tipos estrictos aprobados. |
| Autenticación | AUTH-CP01–17 comprobados mediante el emulador y dobles según el caso. La sesión anterior y la sesión nueva sin ADMIN devolvieron 403 tras retirar el rol. La verificación con Firebase real queda pendiente. |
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

El primero comprueba PostgreSQL y el segundo añade Auth Emulator. La recuperación de Auth usa un nuevo inicio de sesión con el mismo UID. El caso de navegador inyecta el 503 únicamente en la página de pruebas y confirma su efecto sobre la interfaz. Repite CP15 con `--external-restart` para que el reinicio apunte a la pila desechable.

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

Para CP15 ejecuta `npm.cmd run test:persistence -- --external-restart`. En otra terminal con las mismas opciones de Compose, al recibir el aviso de la tarea guardada ejecuta `docker @acidLab stop` y `docker @acidLab up -d --wait`, y reanuda la prueba. Al terminar, retira solo los recursos de esa pila desechable con `docker @acidLab down --volumes --rmi local`. Elimina sus dos archivos locales y cierra la sesión PowerShell para descartar variables de prueba.

## Fase 06 · Inversión de dependencias

| Comprobación | Resultado |
| --- | --- |
| Regresión de referencia en `1f26ac3` | Vitest 49/49 con PostgreSQL y Playwright 15/15. |
| Compilación | TypeScript de backend y frontend, Vite y comprobación TypeScript estricta de DIP, ISP y LSP aprobados. Se repitieron los mismos dos avisos de directivas de React Router de la referencia. |
| Vitest final con PostgreSQL | 56/56 en seis archivos. ISP 7/7. LSP 14/14 en PostgreSQL y 14/14 en memoria, con LSP-HTTP01 aprobado en ambos adaptadores. |
| DIP-CP01 a DIP-CP09 | 9/9, con Express completo, repositorio en memoria y funciones controladas de verificación, consultas ADMIN y salud. El fallo de salud mantuvo HTTP 500 con respuesta genérica. |
| DIP-CP10, composición real | `server.ts` ejecutado en Compose con PostgreSQL y Firebase Auth Emulator. Salud HTTP 200 y Playwright 15/15, incluidos registro, sesión, permisos, propiedad, CRUD, estadísticas y filtros. |
| CP15 | La identidad y la tarea se conservaron tras detener y arrancar la pila temporal. Salud HTTP 200 antes y después. |

Las escrituras de prueba se ejecutaron en `securetask-p2-fase06-validation` con volúmenes propios. Usó los puertos locales 18085 para web, 9299 para Auth, 4002 para la consola y 15434 para PostgreSQL. CP15 usó `scripts/test-persistence.mjs --external-restart` y el reinicio se aplicó explícitamente a ese proyecto Compose. [Ejecución y suites](screenshots/fase-06/resultados-pruebas.txt) · [Despliegue habitual](screenshots/fase-06/despliegue.txt)

### Reproducir las pruebas de DIP

Ejecuta los siguientes comandos desde la raíz con las dependencias instaladas. Las pruebas DIP con dobles usan Express en loopback y prescinden de los servicios externos.

```powershell
npm.cmd test -- backend/tests/http.test.ts -t DIP --reporter=verbose
npm.cmd test -- backend/tests/isp.test.ts --reporter=verbose
& '.\node_modules\.bin\tsc.cmd' --noEmit --strict --target ES2023 --module NodeNext --esModuleInterop --skipLibCheck backend/tests/http.test.ts backend/tests/isp.test.ts backend/tests/task-repository-contract.test.ts
```

Para repetir las pruebas de PostgreSQL de LSP, usa la [preparación de ambos adaptadores](#reproducir-la-suite-con-ambos-adaptadores). Para DIP-CP10, usa el [bloque de arranque y limpieza de la pila aislada](#reproducir-la-demostración-de-parche). Dentro del `try`, sustituye el comando Playwright de ese bloque por `npm.cmd run test:e2e -- tests/e2e/admin.spec.ts`. El escenario CP13 alcanza el recuento, los listados y el guard ADMIN a través de Firebase Emulator y PostgreSQL.

## Fase 05 · Segregación de interfaces

| Comprobación | Resultado |
| --- | --- |
| Regresión de referencia en `a2735e43` | Vitest 42/42 con PostgreSQL y Playwright 15/15. |
| Compilación | TypeScript del backend, Vite y comprobación TypeScript estricta de las suites ISP y LSP aprobados. |
| Vitest con PostgreSQL real | 49/49, incluidos ISP-CP01 a ISP-CP07. |
| ISP-CP08, suite compartida de LSP | PostgreSQL 14/14, memoria 14/14 y LSP-HTTP01 aprobado con ambos. |
| Playwright con Firebase Emulator y PostgreSQL | 15/15, incluidos CP11, roles USER y ADMIN, filtros y paginación. Se activó el escenario de evidencias en la salida local de pruebas. |
| Persistencia y salud | CP15 aprobada tras detener y levantar únicamente la pila temporal. HTTP 200 antes y después del reinicio. |

`securetask-p2-fase05-validation` usó redes y volúmenes propios. Las pruebas con dobles mínimos de HTTP usan identidades sintéticas. La regresión E2E comprueba la autenticación en el emulador. [Ejecución y suites](screenshots/fase-05/resultados-pruebas.txt) · [Despliegue habitual](screenshots/fase-05/despliegue.txt)

### Reproducir las pruebas de ISP

Desde la raíz del repositorio, con las dependencias instaladas:

```powershell
npm.cmd test -- backend/tests/isp.test.ts -t countUsers --reporter=verbose
npm.cmd test -- backend/tests/isp.test.ts --reporter=verbose
& '.\node_modules\.bin\tsc.cmd' --noEmit --strict --target ES2023 --module NodeNext --esModuleInterop --skipLibCheck backend/tests/isp.test.ts backend/tests/task-repository-contract.test.ts
```

La primera ejecución selecciona los tres escenarios de `countUsers`. La segunda ejecuta los siete casos ISP con dobles locales. La tercera comprueba las firmas con TypeScript, incluidas las aserciones de igualdad de ISP-CP07. Para el caso ISP-CP08, [prepara PostgreSQL y ejecuta la suite con ambos adaptadores](#reproducir-la-suite-con-ambos-adaptadores).

## Fase 04 · Sustitución del repositorio de tareas

Se usó `securetask-p2-fase04-validation`, con web en 18085, Auth en 9299, consola en 4002 y PostgreSQL en `127.0.0.1:15434`. `securetask_lsp_test` tuvo volúmenes y redes temporales propios. El script de integración exige activar `SECURETASK_LSP_POSTGRES=1`, usar esa base y conectarse por loopback. Sin esa variable, Vitest ejecuta los casos en memoria y marca los 15 casos PostgreSQL como omitidos.

| Ejecución | Resultado |
| --- | --- |
| Regresión previa al cambio | Vitest 12/12 y Playwright 15/15 en el commit base. |
| Compilación final | TypeScript backend y frontend, compilación estricta de la suite LSP y Vite aprobados. |
| Contrato personal | LSP-CP01 a LSP-CP14 aprobaron con PostgreSQL real y memoria. |
| Sustitución funcional | LSP-HTTP01 aprobó en ambos adaptadores con el mismo router y middleware de errores. La identidad se controla en la prueba. |
| Regresión completa | Vitest 42/42 en cinco archivos y Playwright 15/15. CP11, roles, filtros y paginación de la Fase 03 incluidos. |
| Persistencia | CP15 aprobada tras el reinicio externo de la pila temporal. Salud HTTP 200 en la pila temporal y la habitual. |

[Suite compartida](../backend/tests/task-repository-contract.test.ts#L19) · [Informe de Vitest](screenshots/fase-04/contrato-y-consumidor.txt) · [Estructura y regresión](screenshots/fase-04/regresion.txt) · [Despliegue](screenshots/fase-04/despliegue.txt)

### Reproducir la suite con ambos adaptadores

Desde la raíz, con npm y Docker disponibles, usa una sesión de PowerShell dedicada. Los siguientes comandos requieren libre `127.0.0.1:15434` y disponible el nombre `securetask-p2-lsp-demo`. Crean una base desechable con PostgreSQL 17.12 y el mismo esquema de la aplicación. El escenario HTTP del contrato usa una identidad controlada, por lo que este ensayo no necesita levantar Firebase.

```powershell
$name = 'securetask-p2-lsp-demo'
$env:POSTGRES_DB = 'securetask_lsp_test'
$env:POSTGRES_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
if ($LASTEXITCODE -ne 0 -or -not $env:POSTGRES_PASSWORD) { throw 'No se pudo generar la contraseña temporal' }
$started = $false
try {
    docker run --rm -d --name $name -p 127.0.0.1:15434:5432 -e POSTGRES_DB -e POSTGRES_PASSWORD postgres:17.12-bookworm
    if ($LASTEXITCODE -ne 0) { throw 'No arrancó PostgreSQL de demostración' }
    $started = $true
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        docker exec $name pg_isready -h 127.0.0.1 -U postgres -d securetask_lsp_test -q
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'PostgreSQL no está disponible' }
    foreach ($migration in @('001_tasks.sql', '002_task_history.sql')) {
        Get-Content -Raw -Encoding utf8 (Join-Path 'backend/migrations' $migration) |
            docker exec -i $name psql -v ON_ERROR_STOP=1 -U postgres -d securetask_lsp_test
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar el esquema' }
    }

    $env:SECURETASK_LSP_POSTGRES = '1'
    $env:PGHOST = '127.0.0.1'
    $env:PGPORT = '15434'
    $env:PGDATABASE = 'securetask_lsp_test'
    $env:PGUSER = 'postgres'
    $env:PGPASSWORD = $env:POSTGRES_PASSWORD
    npm.cmd test -- backend/tests/task-repository-contract.test.ts --reporter=verbose
    if ($LASTEXITCODE -ne 0) { throw 'La suite compartida detectó una regresión' }
} finally {
    if ($started) { docker stop $name }
    Remove-Item Env:POSTGRES_PASSWORD,Env:POSTGRES_DB,Env:SECURETASK_LSP_POSTGRES,Env:PGHOST,Env:PGPORT,Env:PGDATABASE,Env:PGUSER,Env:PGPASSWORD -ErrorAction SilentlyContinue
}
```

El resultado esperado tras el bloque ACID es **34/34**. Los casos LSP-CP04, CP05 y CP06 verifican ausencia o rechazo frente a otro propietario y conservación de los datos. LSP-CP15 y CP16 amplían el contrato a versiones e historial. LSP-HTTP01 verifica la traducción a 404 con ambos adaptadores. [Demostración de un minuto](solid.md#demostración-lsp-de-un-minuto)

## Fase 03 · Filtros administrativos extensibles

Las pruebas con datos se ejecutaron en `securetask-p2-fase03-validation`, con puertos 18085, 9299 y 4002 y volúmenes de PostgreSQL y Auth propios. Chromium usó cuentas y tareas sintéticas. El entorno habitual solo se actualizó después de las pruebas.

| Ejecución | Resultado |
| --- | --- |
| Línea base | Vitest 9/9 y Playwright 13/13. La prueba de caracterización nueva obtuvo el 400 esperado en el backend base para el filtro todavía ausente. |
| Etapa A | TypeScript backend aprobado. Vitest 12/12 y Playwright focalizado 1/1. Estado, paginación, total y errores comprobados con PostgreSQL. |
| Etapa B | TypeScript backend y frontend, y Vite aprobados. Vitest 12/12 y Playwright 15/15, incluidos los 13 casos previos. |
| Persistencia y salud | CP15 aprobada con reinicio externo de la pila temporal. Salud HTTP 200 en la pila temporal y la habitual. |

La suite unitaria cubre registro, composición, validación y separación de valores SQL. Las pruebas Playwright pasan por la API real contra PostgreSQL y contrastan cada página filtrada con las tareas del listado original. Cubren filtros individuales y combinados, cero coincidencias, página fuera de rango, sintaxis inválida, autorización 401/403, navegación y limpieza desde la UI. Para repetir solo estos casos, usa `npm.cmd run test:e2e -- admin-filters.spec.ts` con el origen y los puertos de Auth de una pila temporal. Para regenerar las capturas, define `SECURETASK_FILTER_CAPTURE_DIR` con una carpeta local ignorada. [Pruebas unitarias](../backend/tests/task-filters.test.ts) · [Suite de API y UI](../tests/e2e/admin-filters.spec.ts)

| Evidencia | Resultado observado |
| --- | --- |
| [Listado sin filtros](screenshots/fase-03/01-sin-filtros.png) | Muestra tareas de varios estados y prioridades. |
| [Filtro por estado](screenshots/fase-03/02-estado.png) | Completadas, 54 coincidencias. |
| [Filtro por prioridad](screenshots/fase-03/03-prioridad.png) | Alta, 3 coincidencias. |
| [Combinación](screenshots/fase-03/04-combinados.png) | Completada y Alta, 1 coincidencia. |
| [Paginación con el total filtrado](screenshots/fase-03/05-paginacion-filtrada.png) | Última página de las 54 coincidencias, con 4 filas y Siguiente deshabilitado. |
| [Comparación A/B](screenshots/fase-03/etapas-ocp.txt) | Mismas huellas del núcleo y una línea nueva en el registro de estrategias. |
| [Resultados de ejecución](screenshots/fase-03/pruebas.txt) | Resumen de la regresión, caracterización, persistencia y salud. |
| [Actualización de la pila habitual](screenshots/fase-03/despliegue.txt) | Evidencia de compilación desplegada y conservación de contenedores y datos. |

Las cinco capturas se obtuvieron durante las pruebas en Chromium. Las máscaras ocultan la cuenta y los UID visibles. Las cifras son las observadas en esa ejecución, con una página de 25 elementos. [Demostración para la defensa](solid.md#demostración-de-un-minuto)

## Fase 02 · Regresión del módulo de tareas

La validación usó `securetask-p2-fase02-validation`, con web en 18085, Auth en 9299 y consola en 4002. El proyecto temporal tuvo su propia red de aplicación, red de datos y volúmenes de PostgreSQL y Auth Emulator. Se usaron cuentas sintéticas y se retiraron los recursos temporales al finalizar.

| Ejecución | Resultado real |
| --- | --- |
| Línea base `5540109d4d7713dc3a3a71fe3237f14124f00ef6` | Vitest 9/9 y Playwright 12/12 con capturas habilitadas. |
| Caracterización contra la imagen base | 5/5 en `tasks.spec.ts` y `admin.spec.ts` tras agregar las aserciones y antes de modificar el backend. |
| `npm run build` después del cambio | TypeScript backend y frontend aprobados. Vite produjo la compilación web con advertencias sobre directivas de React Router. |
| Vitest después del cambio | 9/9 en tres archivos. La suite de esquemas importa `task-input.ts`. |
| Playwright después del cambio | 13/13 con capturas habilitadas. Pasaron las 12 pruebas existentes y una de caracterización adicional. |
| CP15 y salud | CP15 aprobada con `--external-restart` sobre la pila temporal. `GET /api/health` respondió HTTP 200 y `status: ok`. |

El caso añadido cubre `Location` y valores predeterminados al crear, UUID y parche inválidos (400), parche propio (200), consulta posterior y borrado sin cuerpo (204). CP11 ahora verifica tanto 404 como `NOT_FOUND` en lectura, edición y borrado ajenos. CP13 añade página inválida (400) y una página vacía en el límite admitido (200 con `hasNext: false`). CP06–CP07 y CP12 conservan el rechazo anónimo (401) y el rechazo de USER en rutas administrativas (403). El orden de los listados se comprobó conservando las cláusulas SQL de la línea base. [Tareas](../tests/e2e/tasks.spec.ts#L33) · [Administración](../tests/e2e/admin.spec.ts#L22) · [Estructura y resultados](screenshots/fase-02/estructura-y-pruebas.txt) · [Respuestas HTTP observadas](screenshots/fase-02/contrato-http.txt)

### Reproducir la demostración de parche

En una sesión nueva de PowerShell y desde la raíz, comprueba que 18085, 9299 y 4002 estén libres y que el proyecto `securetask-p2-srp-demo` esté disponible. Usa Node.js, Docker y Chromium de Playwright. Los volúmenes del proyecto de demostración son desechables.

```powershell
$env:APP_PORT = '18085'
$env:APP_ORIGIN = 'http://localhost:18085'
$env:FIREBASE_AUTH_PORT = '9299'
$env:FIREBASE_UI_PORT = '4002'
$env:SECURETASK_TEST_AUTH_URL = 'http://localhost:9299'
$env:EMULATOR_POSTGRES_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
if ($LASTEXITCODE -ne 0 -or -not $env:EMULATOR_POSTGRES_PASSWORD) { throw 'No se pudo preparar la contraseña temporal' }
$demo = @('compose', '-p', 'securetask-p2-srp-demo', '-f', 'compose.yaml', '-f', 'compose.emulator.yaml')
try {
    docker @demo up --build -d --wait
    if ($LASTEXITCODE -ne 0) { throw 'No arrancó la pila de demostración' }
    npm.cmd run test:e2e -- tasks.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'La demostración detectó una regresión' }
} finally {
    docker @demo down --volumes
    Remove-Item Env:EMULATOR_POSTGRES_PASSWORD
}
```

Si Chromium está instalado en la caché local del proyecto, establece `$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.local/playwright'` antes de la prueba. Para añadir CP15 mientras la pila temporal sigue activa, ejecuta `npm run test:persistence -- --external-restart`. Cuando el script indique que guardó la tarea, usa `docker @demo stop` y `docker @demo up -d --wait` en una terminal con la misma configuración y luego reanuda la prueba. La ruta automática de CP15 apunta al proyecto habitual. [Demostración y recorrido por el código](solid.md#demostración-reproducible-con-patch)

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

Para reproducir CP15 en SecureTask 2.0 con los comandos Docker en otra terminal, ejecuta `npm run test:persistence -- --external-restart`. Cuando el script indique que guardó la tarea, ejecuta `docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml stop` y después `docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml up -d --wait`. Presiona Entrar en la primera terminal para comparar los datos después del reinicio.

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
| Capturas de funcionamiento | 17 evidencias enlazadas en el README, 12 del emulador y 5 del entorno real. |

## Evidencias de infraestructura e identidad

E11 muestra las cuentas del emulador en `http://localhost:4000/auth`. E12 corresponde al proyecto Compose `securetask-demo`. E17 muestra los tres servicios de `securetask-real`. Los proyectos Compose usan redes y volúmenes independientes.

## Verificación manual de Firebase real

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
