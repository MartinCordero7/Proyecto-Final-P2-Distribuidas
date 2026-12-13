# Infraestructura Docker y mínimo privilegio · Fase 17

## Arranque y redes

```mermaid
flowchart LR
  Browser[Navegador] --> Nginx[Nginx en loopback]
  Nginx --> API[Express con cuenta de aplicación]
  Init[Bootstrap puntual] --> PG[(PostgreSQL y volumen)]
  Init -->|Salida 0| Migrate[Migrador puntual]
  Migrate --> PG
  Migrate -->|Salida 0| API
  Auth[Firebase Emulator o proveedor real] <--> API
  API -. Perfil opcional .-> Telemetry[Collector y almacenes]
  Grafana[Grafana en loopback] --> Telemetry
```

Docker espera la salud de PostgreSQL para ejecutar `db-bootstrap`. Después espera el código 0 del bootstrap para ejecutar `db-migrate` y el código 0 del migrador antes de iniciar Express. En modo emulado, también espera la salud de Firebase. Los dos servicios puntuales quedan en `Exited (0)`. Solo la red interna de datos une PostgreSQL, bootstrap, migración y API. La red de aplicación une Nginx, Express y el emulador. Al activar observabilidad se agrega la red interna de telemetría. [Compose](../compose.yaml) · [Emulador](../compose.emulator.yaml) · [Condiciones de arranque de Compose](https://docs.docker.com/compose/how-tos/startup-order/)

En el entorno habitual se publican los puertos 18084 para la aplicación, 9199 para Auth Emulator, 4001 para su interfaz y 3001 para Grafana con perfil. Se enlazan a `127.0.0.1`. PostgreSQL, Express, Collector y los almacenes quedan internos. El modo real omite los puertos del emulador. El backend y el emulador arrancan con el usuario `node`. El bootstrap puntual se ejecuta como `postgres` en un contenedor separado. Las imágenes se fijan en los manifiestos. [Redes y salud observadas](screenshots/fase-17/despliegue.txt)

El endpoint `/api/health` verifica PostgreSQL. El healthcheck independiente del emulador comprueba su configuración por HTTP. La parada controlada distinguió salud PostgreSQL de disponibilidad de identidad. Si se detiene Auth, la comprobación de datos puede seguir en 200 mientras una ruta protegida devuelve 503. No se crean sesiones sintéticas desde healthchecks. [Recuperación y dependencias](screenshots/fase-17/regresion.txt)

## Cuentas y permisos

| Identidad | Alcance |
| --- | --- |
| Bootstrap | Cuenta inicial de la instancia dedicada. Crea y prepara los roles, adopta las tres tablas existentes y restringe privilegios de `PUBLIC`. Su contraseña ya existente se conserva en la actualización. Express carece de ella. |
| `securetask_migrator` | Login ordinario sin privilegios administrativos. Propietario del esquema `public` y las tablas de SecureTask. Ejecuta el registro de migraciones y los grants de aplicación. Su contenedor carece de credenciales Firebase. |
| `securetask_app` | Login ordinario, sin membresías. Puede conectarse a la base de SecureTask y usar el esquema `public`. Obtiene `SELECT/INSERT/UPDATE/DELETE` sobre `tasks` y `SELECT/INSERT` sobre `task_history`. El registro de migraciones queda reservado al propietario. La clave foránea mantiene el borrado en cascada. |

Los permisos se aplican en la instancia dedicada mediante roles SQL, sin cambiar los filtros de propietario de la API. Se retiran conexiones por `PUBLIC` a las bases administrativas de la instancia y el permiso de tablas temporales de la base de aplicación. El bootstrap se detiene si detecta otras bases activas o membresías previas para los roles. Express comprueba el usuario de ejecución y la presencia de las tablas antes de escuchar. [Bootstrap](../postgres/roles.sql) · [Permisos](../postgres/application-grants.sql) · [Migrador puntual](../backend/src/migration-entry.ts) · [Documentación PostgreSQL](https://www.postgresql.org/docs/17/ddl-priv.html)

Las comprobaciones de permisos y DDL se ejecutaron en la base desechable. El código `42501` confirmó el bloqueo de crear roles, crear bases, crear y alterar estructuras, borrarlas, conceder el rol de migración, cambiar el registro de migraciones, modificar directamente el historial, hacer tablas temporales y acceder a la base administrativa. Las pruebas de consistencia ejecutaron las escrituras con `securetask_app`. Para instalar los triggers de prueba se usó `securetask_migrator` en el laboratorio. [Permisos y DDL](screenshots/fase-17/privilegios.txt)

## Instalación y actualización

En una instalación limpia genera tres contraseñas distintas y sigue el [inicio desde PowerShell](../README.md#ejecución-mediante-firebase-authentication-emulator). Para reutilizar un volumen existente, conserva el nombre de proyecto, el nombre de base, el usuario inicial y su contraseña. Agrega únicamente `POSTGRES_APP_PASSWORD` y `POSTGRES_MIGRATION_PASSWORD` a la configuración local. El bootstrap corre aunque ya exista el directorio de datos. Las migraciones `001` y `002` ya aplicadas se reconocen por su registro. La ejecución vuelve a ajustar permisos de forma idempotente.

Antes de actualizar una pila con datos, comprueba salud, guarda los recuentos y huellas, y conserva un respaldo cifrado fuera de Git. El procedimiento habitual ejecuta ambos trabajos de forma explícita, espera sus códigos y actualiza solo el backend. Con la configuración del perfil ya preparada:

```powershell
$infra = @('compose', '--env-file', '.env', '--env-file', '.local/observability/habitual.env',
    '-p', 'securetask-p2-emulator', '-f', 'compose.yaml', '-f', 'compose.emulator.yaml',
    '-f', 'compose.observability.yaml', '--profile', 'observability')
docker @infra build backend
docker @infra stop backend
docker @infra up -d --no-deps --force-recreate db-bootstrap
docker @infra wait db-bootstrap
docker @infra up -d --no-deps --force-recreate db-migrate
docker @infra wait db-migrate
docker @infra up -d --no-deps --wait backend
```

Comprueba que cada comando termine correctamente y que `docker @infra ps -a` muestre `Exited (0)` para ambos trabajos. La pila habitual conserva sus volúmenes. Para detenerla, usa `stop` o `down` sin eliminar volúmenes. [Instalación limpia y adopción](screenshots/fase-17/instalacion.txt) · [Despliegue](screenshots/fase-17/despliegue.txt)

## Demostración de dos minutos

1. Entra en la pila de pruebas con una cuenta USER sintética y abre el panel. Abre una ventana privada y muestra el 401 de `/api/tasks`. Con la cuenta ADMIN sintética muestra el panel de administración. La prueba `AUTH-CP13` contrasta acceso ADMIN, retirada y sesión posterior.
2. Muestra el estado de los servicios con `docker @infra ps -a` y el montaje de datos. Usa la pila desechable para el rechazo negativo. [Preparación de pruebas](pruebas.md#fases-16-y-17--autenticación-e-infraestructura)

```powershell
curl.exe -i --max-time 5 http://127.0.0.1:18084/api/tasks
docker @infra ps -a
docker @infra exec -T postgres psql -XAt -U securetask_app -d securetask_demo -c 'SELECT current_user,rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user'
npm.cmd test -- backend/tests/postgres-privileges.test.ts -t PRIV-CP04 --reporter=verbose
```

La Fase 18 puede consolidar una sola corrida aislada de autenticación, ACID, recuperación, privilegios y las tres señales, incluyendo una comprobación del destino automático de CP15. El modo real debe conservar su propio resultado pendiente hasta contar con un proveedor autorizado.
