# SecureTask 2.0

SecureTask 2.0 es un proyecto académico de Aplicaciones Distribuidas de la Universidad de las Fuerzas Armadas ESPE. Parte de [Distribuidas_Autenticacion_Practica](https://github.com/MartinCordero7/Distribuidas_Autenticacion_Practica) en el commit `c70fa31fd747663b610c0e6e86e613882d4f2224`.

## Contexto académico

La Fase 00 prepara y verifica un entorno independiente de la aplicación heredada. Firebase Authentication gestiona la identidad. Express verifica la sesión y los permisos antes de consultar las tareas en PostgreSQL. Consulta el [plan de implementación](docs/plan-implementacion.md), la [matriz de cumplimiento](docs/matriz-cumplimiento.md) y los [resultados y evidencias de la Fase 00](docs/screenshots/fase-00/README.md).

## Objetivos

- Integrar registro, autenticación, recuperación y cierre de sesión mediante Firebase.
- Proteger una API REST con ID tokens, roles administrativos y reglas de propiedad.
- Ejecutar la aplicación con Docker y demostrar su comportamiento mediante pruebas y evidencias reproducibles.

## Por qué Firebase Authentication

El SDK web ofrece acceso con contraseña y Google, persistencia de sesión y recuperación de contraseña. El SDK administrativo permite verificar tokens y asignar roles desde un entorno autorizado. Auth Emulator permite probar los flujos locales con las mismas APIs de los SDK. [Firebase Authentication](https://firebase.google.com/docs/auth)

## Tecnologías

| Componente | Tecnologías |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript, React Router, Nginx |
| Backend | Node.js 24, Express 5, TypeScript, Zod, Firebase Admin SDK |
| Datos | PostgreSQL 17, nodo cliente `pg`, migraciones SQL |
| Autenticación | Firebase Client SDK, Firebase Authentication, Auth Emulator |
| Ejecución y verificación | Docker Compose, Git, npm, Vitest, Playwright |

## Arquitectura

```mermaid
flowchart LR
  browser["Navegador · React y Firebase Client SDK"]
  firebase["Firebase Authentication · Identidad y claims"]
  subgraph docker["Docker Compose"]
    frontend["Frontend · Nginx"]
    backend["Backend · Express y Firebase Admin SDK"]
    database[("PostgreSQL · Tareas")]
    frontend -->|Proxy /api con Bearer| backend
    backend -->|SQL parametrizado con UID| database
  end
  browser -->|Carga de la SPA y API REST| frontend
  browser <-->|Inicio de sesión e ID token| firebase
  backend <-->|Verificación de sesión y consulta de cuentas| firebase
```

En el modo emulado, el componente de identidad se ejecuta dentro de un contenedor local adicional. La interacción entre frontend, API e identidad se describe en [Arquitectura](docs/arquitectura.md).

## Funcionalidades heredadas

- Registro e ingreso con correo y contraseña, inicio de sesión con Google, recuperación y cierre de sesión.
- Panel personal, perfil, filtros de estado y operaciones de creación, edición, consulta, finalización y eliminación de tareas.
- Administración de solo lectura con listado de usuarios, listado de tareas y estadísticas generales.

## Roles y permisos

| Operación | USER | ADMIN |
| --- | --- | --- |
| Panel personal y perfil | Sí | Sí |
| Crear y gestionar tareas propias | Sí | Sí |
| Consultar usuarios, tareas globales y estadísticas | — | Sí |
| Editar o eliminar tareas ajenas | — | — |
| Asignar roles desde la aplicación | — | — |

Firebase incluye el claim `admin: true` en el ID token de la cuenta administradora. Cualquier otro valor otorga permisos de USER. El backend comprueba la propiedad de la tarea en cada operación personal.

## Requisitos previos

- Docker Desktop en modo contenedores Linux o Docker Engine con Docker Compose **2.24.4 o posterior**. En Windows, inicia Docker Desktop antes de ejecutar los comandos.
- Puertos locales 18084 para la aplicación, 9199 para Auth Emulator y 4001 para su interfaz.
- Conectividad para descargar imágenes y dependencias al construir. El modo real también necesita salida a Firebase durante su ejecución.
- Node.js 24 y npm para ejecutar Vitest y Playwright directamente en el equipo anfitrión. La aplicación en Compose solo requiere Docker.
- Un proyecto Firebase para el modo real. Para las pruebas con el emulador basta el proyecto local `demo-securetask`.

## Ejecución mediante Firebase Authentication Emulator

El emulador usa cuentas locales del proyecto `demo-securetask` y un volumen propio. Desde PowerShell, prepara tres contraseñas distintas en `.env`, que Git excluye. Si ya existe el volumen, conserva la contraseña original de bootstrap.

```powershell
if (-not (Test-Path -LiteralPath '.env')) {
    @(
        'APP_PORT=18084'
        'APP_ORIGIN=http://localhost:18084'
        'FIREBASE_AUTH_PORT=9199'
        'FIREBASE_UI_PORT=4001'
    ) | Set-Content -LiteralPath '.env' -Encoding ascii
}
foreach ($variable in 'EMULATOR_POSTGRES_PASSWORD', 'POSTGRES_MIGRATION_PASSWORD', 'POSTGRES_APP_PASSWORD') {
    $lines = Get-Content -LiteralPath '.env'
    if ($lines -match ("^$variable=.+")) { continue }
    if ($lines -match ("^$variable=")) { throw "Completa $variable en .env" }
    $localPassword = node -p "require('node:crypto').randomBytes(32).toString('hex')"
    if ($LASTEXITCODE -ne 0 -or -not $localPassword) { throw 'No se pudo generar la contraseña local' }
    Add-Content -LiteralPath '.env' -Encoding ascii -Value "$variable=$localPassword"
}
Remove-Variable -Name localPassword -ErrorAction SilentlyContinue
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml up --build -d --wait
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml ps -a
```

Abre [SecureTask 2.0](http://localhost:18084) y comprueba la etiqueta **Emulador local** al ingresar. El [endpoint de salud](http://localhost:18084/api/health) debe responder HTTP 200. La [interfaz del emulador](http://localhost:4001/auth) muestra las cuentas locales. Usa direcciones ficticias como `usuario@example.test`.

Compose crea las redes `securetask-p2-emulator_app` y `securetask-p2-emulator_database`, y los volúmenes `securetask-p2-emulator_pg_demo_data` y `securetask-p2-emulator_firebase_demo_data`. Los tres puertos publicados se enlazan a `127.0.0.1`. `db-bootstrap` y `db-migrate` deben terminar con código 0. Express se conecta como `securetask_app` después de la migración. [Separación de cuentas y actualización segura](docs/infraestructura.md)

```powershell
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml logs --tail=100
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml down
```

El apagado normal exporta las cuentas del emulador a su volumen. Conserva la contraseña de `.env` mientras uses el mismo volumen de PostgreSQL.

## Observabilidad opcional

La API escribe logs JSON con Pino. El perfil opcional exporta logs, métricas y trazas mediante OpenTelemetry Collector hacia Loki, Prometheus y Tempo. Grafana aprovisiona el dashboard **SecureTask 2.0 — Observabilidad** en el puerto local 3001. Los almacenes y Collector quedan en una red interna.

La ejecución normal del emulador sigue disponible con los dos archivos Compose base. Para habilitar el perfil, prepara la contraseña local de Grafana y añade el archivo Compose de observabilidad. [Comandos de activación y desactivación](docs/observabilidad.md#operación-y-defensa) · [Pruebas](docs/pruebas.md#fases-12-a-15--observabilidad)

## Configuración opcional de Firebase real

La Fase 16 validó el emulador. La prueba de SecureTask 2.0 con un proveedor real queda pendiente. Si dos aplicaciones usan el mismo proyecto de Firebase real, comparten las identidades y los Custom Claims. Verifica el proyecto autorizado antes de crear cuentas o cambiar roles. [Alcance de autenticación](docs/autenticacion.md)

1. Abre [Firebase Console](https://console.firebase.google.com/), crea un proyecto para la práctica y anota su **ID del proyecto**. Puedes omitir Google Analytics. Mantén el plan gratuito si cubre la práctica.
2. En **Configuración del proyecto → General → Tus apps**, registra una aplicación web con el botón **`</>`**. Copia los valores públicos `projectId`, `apiKey`, `authDomain` y `appId`.
3. Abre **Authentication → Comenzar → Sign-in method**. Habilita **Correo electrónico/contraseña** y guarda. Luego habilita **Google**, selecciona un correo de asistencia para el proyecto y guarda.
4. En **Authentication → Settings → Authorized domains**, agrega `localhost` para el entorno local. Escribe el dominio sin protocolo ni puerto. Abre la aplicación usando `localhost` de forma consistente.
5. En **Configuración del proyecto → Cuentas de servicio**, usa una cuenta autorizada del mismo proyecto con permisos de Firebase Authentication para consultar cuentas, gestionar claims y revocar sesiones. Para la práctica, genera la clave privada desde Firebase Console si la política del proyecto lo permite. Guarda el archivo como `secrets/service-account.json` o en una ruta privada fuera del repositorio.
6. Copia `.env.example` como `.env.real` y completa la configuración pública, la ruta a la cuenta privada y tres contraseñas independientes de PostgreSQL. Git excluye `.env.real`.
7. Ejecuta Docker Compose, abre la aplicación y registra una cuenta de prueba. Comprueba que la cuenta aparece en **Authentication → Users**.
8. Elige otra cuenta de prueba para ADMIN o promueve la cuenta existente con el script de administración. Vuelve a iniciar sesión y verifica ambos roles.

## Variables de entorno

Usa `.env` con el emulador y `--env-file .env.real` al ejecutar el modo real.

| Variables | Uso |
| --- | --- |
| `APP_PORT`, `APP_ORIGIN` | Puerto local y origen exacto permitido por la API. Actualiza ambos si cambias el puerto. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_AUTH_DOMAIN`, `FIREBASE_WEB_APP_ID` | Configuración pública del SDK web. El ID también identifica el proyecto en Firebase Admin. |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | Ruta privada del JSON montado en modo de solo lectura en el backend. Usa barras `/` en rutas Windows. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base y credencial de bootstrap del modo real. |
| `EMULATOR_POSTGRES_PASSWORD` | Credencial de bootstrap del emulador. |
| `POSTGRES_MIGRATION_PASSWORD`, `POSTGRES_APP_PASSWORD` | Credenciales de migración y aplicación. Usa valores distintos entre sí y respecto al bootstrap, con valores propios para cada entorno. |
| `FIREBASE_AUTH_PORT`, `FIREBASE_UI_PORT` | Puertos locales del emulador. Solo se usan con la configuración emulada. |

El SDK web se configura al construir el frontend. Reconstruye la imagen si cambias las variables públicas. Las variables de activación del emulador se establecen mediante el segundo archivo Compose.

## Ejecución con Firebase Authentication real

Desde la carpeta del proyecto, con el archivo `.env.real` configurado, ejecuta los siguientes comandos.

```powershell
docker compose --env-file .env.real -p securetask-p2-real up --build -d --wait
docker compose --env-file .env.real -p securetask-p2-real ps
```

Abre [SecureTask 2.0](http://localhost:18084). La API responde en [el endpoint de salud](http://localhost:18084/api/health) cuando termina la migración y está disponible PostgreSQL.

```powershell
docker compose --env-file .env.real -p securetask-p2-real logs --tail=100 frontend backend postgres
```

El proyecto Compose `securetask-p2-real` tiene redes y volumen PostgreSQL propios. Ambos modos usan el puerto 18084 de forma predeterminada. Para ejecutarlos simultáneamente, elige un puerto libre para uno y ajusta también su `APP_ORIGIN`.

## Creación y asignación de administradores

Primero registra la cuenta. Desde el entorno autorizado que controla el contenedor backend, ejecuta:

```powershell
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml exec backend node backend/dist/scripts/admin-role.js grant "email:usuario@example.test"
docker compose -p securetask-p2-emulator -f compose.yaml -f compose.emulator.yaml exec backend node backend/dist/scripts/admin-role.js revoke "email:usuario@example.test"
```

También puedes pasar `uid:UID_DE_FIREBASE`. Para el modo real, usa `docker compose --env-file .env.real -p securetask-p2-real exec backend` con el mismo comando `node`. Después de asignar o retirar el rol, cierra sesión e ingresa de nuevo para actualizar los permisos. La retirada de ADMIN también revoca las sesiones de la cuenta.

## API REST

| Método | Ruta | Permiso | Éxito |
| --- | --- | --- | --- |
| GET | `/api/health` | Público | 200 |
| GET | `/api/auth/me` | Sesión válida | 200 |
| GET | `/api/tasks` | Sesión válida, tareas propias | 200 |
| POST | `/api/tasks` | Sesión válida | 201 |
| GET | `/api/tasks/:id` | Propietario | 200 |
| GET | `/api/tasks/:id/history` | Propietario | 200 |
| PATCH | `/api/tasks/:id` | Propietario, versión vigente | 200 |
| DELETE | `/api/tasks/:id` | Propietario | 204 |
| GET | `/api/admin/users` | ADMIN | 200 |
| GET | `/api/admin/tasks` | ADMIN | 200 |
| GET | `/api/admin/stats` | ADMIN | 200 |

Las rutas protegidas reciben `Authorization: Bearer <ID_TOKEN>`. Las respuestas incluyen `data` o `error`, salvo HTTP 204 que devuelve cuerpo vacío. Las solicitudes inválidas reciben 400, las sesiones inválidas reciben 401, la falta de permiso administrativo recibe 403 y las tareas inexistentes o ajenas reciben 404. El límite por IP devuelve 429 y los errores internos controlados reciben 500.

Los fallos temporales identificados de PostgreSQL o Firebase devuelven `503 DEPENDENCY_UNAVAILABLE`. `GET /api/health` comprueba PostgreSQL y devuelve 200 si la consulta de control funciona, 503 si se identifica su indisponibilidad y 500 genérico ante un fallo inesperado. [Contrato y recuperación de dependencias](docs/excepciones.md)

Para crear una tarea, envía `title` y, opcionalmente, `description`, `status` y `priority`. Los estados API son `pending`, `in_progress` y `completed`. Las prioridades son `low`, `medium` y `high`. Al crear o consultar obtienes `version`. En `PATCH` envía esa versión y al menos un campo de tarea, por ejemplo `{"version":1,"status":"completed"}`. Un cambio efectivo incrementa la versión. Un parche idéntico conserva la versión y la fecha. Ante un `409 TASK_VERSION_CONFLICT` en una tarea propia, el formulario permite recuperar la edición confirmada. El backend obtiene el propietario del UID autenticado.

El cambio de estado y su evento se confirman en una sola transacción. En **Editar tarea → Ver historial**, el propietario puede consultar estados, fechas y versiones resultantes. La API devuelve los eventos del más reciente por versión al más antiguo, o una lista vacía si aún no hay cambios. Al borrar la tarea se elimina su historial. [Diseño y evidencias ACID](docs/acid.md)

`GET /api/admin/users` responde con `items` y `nextCursor`. Envía el valor como `?cursor=...` para avanzar. `GET /api/admin/tasks?page=1` devuelve `items` y `hasNext`. Ambos listados usan páginas de 25 registros.

En **Tareas del sistema**, ADMIN puede filtrar por estado, prioridad o ambos y volver al listado completo con **Limpiar filtros**. La API acepta `status` (`pending`, `in_progress`, `completed`) y `priority` (`low`, `medium`, `high`). Por ejemplo, `GET /api/admin/tasks?page=1&status=completed&priority=high` añade `data.total` con el total de coincidencias. Los valores vacíos, repetidos o inválidos y los parámetros desconocidos reciben `400 INVALID_INPUT`. [Demostración y evidencias](docs/pruebas.md#fase-03--filtros-administrativos-extensibles)

## Pruebas automatizadas

Con Node.js 24 y npm instalados, ejecuta desde la raíz:

```bash
npm ci
npm test
npx playwright install chromium
npm run test:e2e
npm run test:persistence
```

Inicia primero los servicios con la configuración del emulador para Playwright y persistencia. Vitest se ejecuta de forma independiente. El script de persistencia detiene y vuelve a levantar solo `securetask-p2-emulator`, así que ejecútalo cuando no haya pruebas de navegador en curso. Consulta el [catálogo de pruebas heredado](docs/pruebas.md).

Si PowerShell restringe los lanzadores de npm, usa `npm.cmd` y `npx.cmd`.

En PowerShell habilita la captura para ejecutar las 12 pruebas de Playwright. Por defecto, las imágenes se guardan en la carpeta ignorada `.local/evidence`.

```powershell
$env:SECURETASK_CAPTURE = '1'
npm.cmd run test:e2e
Remove-Item Env:SECURETASK_CAPTURE
```

Playwright y el script de persistencia leen el archivo `.env` si existe. Si pruebas otro origen desde la terminal, puedes establecer `APP_ORIGIN` y `SECURETASK_TEST_AUTH_URL` en el entorno.

## Capturas heredadas del proyecto base

Las 17 imágenes de esta sección pertenecen a la práctica original. Las [capturas de SecureTask 2.0](docs/screenshots/fase-00/README.md) corresponden al nuevo entorno.

### Funcionamiento con Firebase Authentication Emulator

Las capturas de la aplicación se tomaron con Playwright y cuentas de prueba de Firebase Authentication Emulator. La evidencia de infraestructura se obtuvo directamente en Docker Desktop.

#### Autenticación

**E01 · Inicio de sesión.** El formulario permite entrar con correo y contraseña y ofrece la opción de continuar con Google.

![Formulario de inicio de sesión](docs/screenshots/01-inicio-sesion.png)

**E02 · Registro de usuarios.** La persona crea su cuenta con correo y confirmación de contraseña.

![Registro de cuenta](docs/screenshots/02-registro.png)

#### Funcionalidades del usuario

**E03 · Panel personal.** Una cuenta USER recién registrada accede al resumen de sus tareas.

![Panel personal](docs/screenshots/03-dashboard-usuario.png)

**E04 · Creación de una tarea.** El formulario define el título, la descripción, el estado y la prioridad.

![Creación de una tarea](docs/screenshots/04-creacion-tarea.png)

**E05 · Gestión de tareas.** El listado confirma la creación y ofrece acciones de edición, finalización y eliminación.

![Gestión de tareas propias](docs/screenshots/05-gestion-tareas.png)

**E06 · Perfil.** El perfil muestra el rol y el método de acceso de la cuenta de demostración.

![Perfil de usuario](docs/screenshots/06-perfil-usuario.png)

#### Funcionalidades administrativas

**E07 · Panel administrativo.** La cuenta ADMIN consulta el número de usuarios y las tareas agrupadas por estado.

![Panel administrativo con estadísticas](docs/screenshots/07-dashboard-administrador.png)

**E08 · Usuarios registrados.** El listado muestra las cuentas de prueba, su rol y su estado.

![Listado administrativo de usuarios](docs/screenshots/08-gestion-usuarios.png)

#### Control de acceso

**E09 · Acceso denegado.** Una cuenta USER recibe el aviso al intentar abrir el panel administrativo.

![Acceso administrativo denegado](docs/screenshots/09-acceso-denegado.png)

#### Cierre de sesión

**E10 · Sesión cerrada.** La aplicación vuelve al formulario de ingreso tras cerrar la sesión.

![Confirmación de cierre de sesión](docs/screenshots/10-cierre-sesion.png)

#### Infraestructura Docker

**E12 · Contenedores en ejecución.** Docker Desktop muestra PostgreSQL, Express, Nginx y Firebase Authentication Emulator en el grupo `securetask-demo`.

![Contenedores de SecureTask en Docker Desktop](docs/screenshots/11-contenedores-docker.jpg)

#### Integración con Firebase

**E11 · Firebase Authentication Emulator.** La consola local muestra las cuentas utilizadas durante las pruebas.

![Consola de Firebase Authentication Emulator](docs/screenshots/12-firebase-authentication.png)

### Funcionamiento con Firebase Authentication real

Las capturas corresponden a la comprobación manual del estudiante. Por privacidad se ocultaron los nombres, iniciales, correos, UID y detalles privados del entorno local que aparecían en pantalla. Se conservaron los proveedores de acceso, los roles, las tareas y el estado de los servicios.

**E13 · Inicio de sesión mediante Google.** El selector de cuentas de Google muestra la solicitud de acceso al proyecto Firebase de SecureTask.

![Selector de cuentas de Google para SecureTask](docs/screenshots/13-inicio-sesion-google.png)

**E14 · Panel después de la autenticación.** El panel muestra una sesión activa con el rol USER y el resumen de las tareas de la cuenta.

![Panel personal después de iniciar sesión con Google](docs/screenshots/14-dashboard-firebase-real.png)

**E15 · Usuarios registrados en Firebase Console.** La consola muestra cuentas registradas con correo electrónico y con Google, identificadas por sus respectivos iconos.

![Cuentas registradas con correo electrónico y Google en Firebase Console](docs/screenshots/15-usuarios-firebase-real.png)

**E16 · Acceso al panel con el rol ADMIN.** El rol visible en la cabecera habilita la sección de administración y la consulta de tareas de otras cuentas.

![Vista de tareas del sistema con el rol ADMIN](docs/screenshots/16-administrador-firebase-real.png)

**E17 · Contenedores del entorno real.** Docker Desktop muestra frontend, backend y PostgreSQL bajo `securetask-real`, con respuestas HTTP 200 en los registros de la aplicación.

![Tres servicios del entorno real en Docker Desktop](docs/screenshots/17-docker-firebase-real.png)

## Solución de problemas

| Síntoma | Comprobación |
| --- | --- |
| Compose no conecta con Docker | Inicia Docker Desktop en modo Linux y consulta los servicios con el comando `ps` del modo elegido. |
| El backend no inicia en modo real | Verifica la ruta del JSON, que el usuario del contenedor pueda leerlo y que el ID corresponda al mismo proyecto de Firebase. Consulta los logs del backend. |
| El navegador muestra error de dominio al entrar con Google | Agrega `localhost` en los dominios autorizados, confirma que el proveedor está habilitado y permite ventanas emergentes. |
| La API responde 403 a una cuenta recién promovida | Cierra la sesión, vuelve a iniciar sesión y comprueba el rol en el perfil. |
| El navegador recibe 403 al cambiar el puerto | Ajusta `APP_PORT` y `APP_ORIGIN` y vuelve a crear los servicios. Usa el mismo host y puerto configurados. |
| PostgreSQL mantiene la contraseña de bootstrap anterior | Conserva la configuración original del volumen y usa el procedimiento de adopción. [Actualización](docs/infraestructura.md#instalación-y-actualización) |
| El emulador no levanta por un puerto ocupado | Elige puertos libres para `FIREBASE_AUTH_PORT` y `FIREBASE_UI_PORT`. Si cambias el puerto de Auth, vuelve a ejecutar Compose con `up --build` para actualizar Firebase y el frontend. |

## Consideraciones de seguridad

- Firebase Admin verifica el token y la revocación en cada solicitud protegida. El SDK web utiliza persistencia de la pestaña y la aplicación no guarda tokens manualmente.
- Cerrar sesión elimina la sesión local. Firebase no revoca automáticamente los tokens ya emitidos por ese cierre local. El script de retirada de ADMIN sí solicita revocar sesiones y los endpoints administrativos verifican el claim vigente.
- El UID verificado determina la propiedad. La API valida entradas, usa consultas parametrizadas y aplica Helmet, CORS de origen exacto y límite de solicitudes por IP.
- Nginx publica la aplicación en loopback. Un despliegue externo requiere HTTPS y un origen autorizado específico. CORS complementa la autorización de Firebase.
- Las credenciales de la cuenta de servicio se montan exclusivamente en el backend. Conserva los secretos fuera de Git y usa cuentas de prueba para las capturas.

## Repositorio de entrega

El remoto `origin` de entrega es [Proyecto-Final-P2-Distribuidas](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas). Ejecuta `npm run check:publication` y revisa las imágenes visualmente. Con los archivos en el índice, usa `npm run check:publication -- --staged`. La publicación de `main` queda pendiente de revisión y aprobación.

## Referencias oficiales

- [Acceso con correo y contraseña en Firebase](https://firebase.google.com/docs/auth/web/password-auth)
- [Acceso con Google en Firebase](https://firebase.google.com/docs/auth/web/google-signin)
- [Persistencia de autenticación de Firebase](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- [Configuración de Firebase Admin SDK](https://firebase.google.com/docs/admin/setup)
- [Verificación de ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Firebase Custom Claims](https://firebase.google.com/docs/auth/admin/custom-claims)
- [Administración de sesiones Firebase](https://firebase.google.com/docs/auth/admin/manage-sessions)
- [Firebase Authentication Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)
- [Docker Compose](https://docs.docker.com/compose/)
- [PostgreSQL](https://www.postgresql.org/docs/17/)
- [Playwright](https://playwright.dev/docs/intro)
- [Vitest](https://vitest.dev/guide/)
