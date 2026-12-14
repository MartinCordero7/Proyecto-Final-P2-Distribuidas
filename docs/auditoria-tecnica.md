# Auditoría técnica y funcional de SecureTask 2.0

**Fase 01 · 12 de diciembre de 2026 · Código auditado `2881e14449c9ec12a4782971fe5a33cb46f7747a`.** El alcance cubre el código versionado del frontend, backend, migración SQL, Firebase, Compose, Dockerfiles, manifiestos y pruebas. Se inspeccionaron los contratos y se repitieron las suites en modo emulado. Los números de línea corresponden al commit auditado. Las propuestas se detallan en [SOLID](solid.md), [ACID](acid.md), [excepciones](excepciones.md) y [observabilidad](observabilidad.md).

## Arquitectura observada en la Fase 01

El apartado conserva el diagnóstico inicial. Para el estado consolidado, consulta [la arquitectura actual](arquitectura.md).

**Cliente-servidor de tres capas, con un backend monolítico organizado por módulos.** La aplicación distribuida se ejecuta en navegador, proxy web, una API Express, PostgreSQL y un proveedor de identidad. Tareas, administración y autorización se publican desde el mismo proceso y ciclo de despliegue. Firebase es un proveedor independiente de identidad y PostgreSQL es el almacén de tareas. El sistema presenta una sola API de negocio y carece de servicios de negocio desplegados por dominio de forma independiente.

| Componente | Responsabilidad y dependencias |
| --- | --- |
| React SPA | Presentación pública y privada con React Router. `main.tsx` monta las rutas. `public.tsx` coordina formularios con Firebase Client SDK. `session.tsx` obtiene los claims y `workspace.tsx` aplica guards de navegación. `tasks.tsx` y `admin.tsx` consumen `api.ts`, que obtiene el token y envía HTTP al mismo origen. El módulo administrativo reutiliza componentes del módulo de tareas. [Rutas, líneas 1–33](../frontend/src/main.tsx#L1) · [Autenticación, líneas 69–122](../frontend/src/public.tsx#L69) · [Sesión, líneas 12–43](../frontend/src/session.tsx#L12) · [Guards, líneas 8–19](../frontend/src/workspace.tsx#L8) · [Cliente, líneas 33–80](../frontend/src/api.ts#L33) · [Reutilización administrativa, líneas 1–7](../frontend/src/admin.tsx#L1) |
| Nginx | Sirve la SPA y recursos estáticos, y reenvía `/api/` a `backend:3000` por DNS de Docker. Aplica encabezados, fallback de rutas SPA y límites de conexión y lectura del proxy. [Nginx, líneas 1–28](../frontend/nginx.conf#L1) |
| Express | `server.ts` configura el pool y Firebase, migra y monta la API. `app.ts` instala Helmet, control de origen, CORS, limitación y parseo. Coordina salud, perfil, tareas y endpoints administrativos. `auth.ts` toma la decisión de acceso. `tasks.ts` reúne Zod, repositorio `pg` y router. `errors.ts` traduce fallos a HTTP. [Arranque, líneas 6–36](../backend/src/server.ts#L6) · [Composición, líneas 29–94](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L29) · [Identidad, líneas 22–56](../backend/src/auth.ts#L22) · [Módulo de tareas, líneas 6–122](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L6) · [Errores, líneas 14–37](../backend/src/errors.ts#L14) |
| Firebase Authentication | El cliente registra, autentica y solicita recuperación. El Admin SDK verifica tokens y consulta cuentas. La CLI administra el claim, fuera de las rutas HTTP. En modo real, ambos SDK consultan el servicio externo. En emulado se usa Firebase Tools en un contenedor y proyecto local `demo-securetask`. [SDK web, líneas 4–27](../frontend/src/firebase.ts#L4) · [SDK Admin, líneas 5–36](../backend/src/firebase.ts#L5) · [Rol, líneas 6–16](../backend/src/admin-role.ts#L6) · [Emulador, líneas 38–55](../compose.emulator.yaml#L38) |
| PostgreSQL | Conserva tareas y registro de migraciones. Solo Express accede por la red interna. El UID de Firebase vincula identidades con tareas. `pg` maneja el pool y las consultas parametrizadas. [Esquema, líneas 1–13](../backend/migrations/001_tasks.sql#L1) · [Migración, líneas 4–23](../backend/src/migrate.ts#L4) · [Red de datos, líneas 59–77](../compose.yaml#L59) |

Los manifiestos fijan React, Router, Firebase Client SDK y Lucide en la SPA. El backend usa Express, CORS, Helmet, express-rate-limit, Firebase Admin, `pg` y Zod. Vite y TypeScript construyen el código. Vitest y Playwright ejercitan el sistema. El lockfile y `npm ci` fijan la resolución de dependencias. [Frontend, líneas 6–14](../frontend/package.json#L6) · [Backend, líneas 6–16](../backend/package.json#L6) · [Scripts y herramientas, líneas 5–18](../package.json#L5) · [Lockfile](../package-lock.json)

```mermaid
flowchart LR
    Browser["Navegador · React SPA y Firebase Client SDK"]
    Real["Firebase Authentication real · externo"]
    subgraph Compose["Docker Compose · un modo por ejecución"]
        Nginx["Nginx · estáticos y proxy"]
        Api["API Express · tareas, identidad y administración"]
        Auth["Firebase Auth Emulator e interfaz"]
        Pg[("PostgreSQL · tareas y migraciones")]
        PgVol[("Volumen PostgreSQL del modo")]
        AuthVol[("Volumen de exportación de Auth")]
        Nginx -->|"red app · HTTP a backend:3000"| Api
        Api -->|"red database · SQL a postgres:5432"| Pg
        Api -->|"red app · Admin SDK, modo emulado"| Auth
        Pg --- PgVol
        Auth --- AuthVol
    end
    Browser -->|"localhost:18084 · SPA y API REST"| Nginx
    Browser -->|"modo emulado · Auth en 9199, interfaz en 4001"| Auth
    Browser -.->|"modo real · identidad"| Real
    Api -.->|"modo real · verificación y consulta"| Real
```

1. **Identidad.** Firebase entrega la sesión al navegador. La SPA usa persistencia de la pestaña y escucha cambios del ID token. El claim decide la navegación, mientras que la API vuelve a verificar el token y aplica los permisos. El cliente llama a Firebase directamente para autenticarse. [SDK web, líneas 14–27](../frontend/src/firebase.ts#L14) · [Sesión, líneas 12–43](../frontend/src/session.tsx#L12) · [Guard servidor, líneas 33–56](../backend/src/auth.ts#L33)
2. **Solicitud HTTP.** `api.ts` adjunta Bearer al mismo origen. Nginx dirige `/api/` al backend. Express comprueba origen, atiende salud antes de autenticar, limita solicitudes, valida el token, interpreta el JSON y despacha. Zod verifica entradas. Los handlers producen envolturas `data` o `error`, o 204 para borrado exitoso. [Cliente, líneas 33–60](../frontend/src/api.ts#L33) · [Proxy, líneas 12–19](../frontend/nginx.conf#L12) · [Orden de middleware, líneas 29–58](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L29) · [CRUD HTTP, líneas 99–122](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L99)
3. **Persistencia.** Express toma el UID autenticado y entrega comandos al repositorio. `pg.Pool` ejecuta la sentencia contra PostgreSQL, que aplica claves y restricciones. Los alias de columnas se serializan en la API. El arranque aplica migraciones en un cliente dedicado. [Servidor, líneas 6–26](../backend/src/server.ts#L6) · [SQL y alias, líneas 37–96](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L37) · [Migración, líneas 4–23](../backend/src/migrate.ts#L4)

El acoplamiento principal está en el módulo de tareas y en `createApp`. Validación, SQL y transporte comparten tipos, y la API depende de las firmas de `pg` y Firebase. El frontend y el backend coordinan por convención estados, prioridades, tipos de respuesta y rutas. El panel administrativo agrega dos fuentes bajo demanda. `countUsers` recorre páginas de Firebase y la lectura de tareas ocurre en paralelo, con posible diferencia temporal entre resultados y coste creciente conforme aumentan las cuentas. [Tareas, líneas 6–40 y 89–122](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L6) · [Contratos frontend, líneas 5–29](../frontend/src/api.ts#L5) · [Agregación, líneas 12–26 y 87–89](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L12)

## Arquitectura objetivo propuesta

Se mantienen el despliegue cliente-servidor, una API de negocio y las integraciones actuales. Los bloques marcados **propuesto** representan límites internos, un caso transaccional o servicios opcionales de telemetría de fases posteriores.

```mermaid
flowchart LR
    Web["SPA React · existente"] --> Proxy["Nginx · existente"]
    Web --> Identity["Firebase Auth real o emulado · existente"]
    Proxy --> Http
    subgraph App["Un proceso Express · existente"]
        Http["HTTP, guards y errores · límite propuesto"]
        Cases["Casos de uso y contratos propios · propuesto"]
        Adapters["Adaptadores PostgreSQL y Firebase · propuesto"]
        Signal["Pino y SDK OpenTelemetry · propuesto"]
        Http --> Cases
        Cases --> Adapters
        Http --> Signal
        Cases --> Signal
        Adapters --> Signal
    end
    Adapters --> Identity
    Adapters -->|"transacción de negocio propuesta"| Data[("PostgreSQL existente · historial propuesto")]
    subgraph Observe["Perfil opcional de observabilidad · propuesto"]
        Collector["OTel Collector"]
        Loki["Loki"]
        Tempo["Tempo"]
        Prometheus["Prometheus"]
        Grafana["Grafana"]
        Collector --> Loki
        Collector --> Tempo
        Prometheus -->|"scrape"| Collector
        Grafana --> Loki
        Grafana --> Tempo
        Grafana --> Prometheus
    end
    Signal -->|"OTLP"| Collector
```

El primer paso es la separación localizada de tareas, sin redistribuir módulos entre contenedores. Las interfaces se precisarán cuando haya consumidores distintos o una prueba de sustitución. El historial agrega una transacción local en PostgreSQL. La observabilidad usa límites de recursos y puede mantenerse desactivada para la ejecución habitual. [Fase 02](solid.md#implementación-de-la-fase-02) · [Historial](acid.md#fase-07--atomicidad) · [Integración](observabilidad.md#arquitectura-y-versiones)

## Autenticación y autorización

| Control | Evidencia y alcance |
| --- | --- |
| Token y rutas | `authenticate` exige Bearer y usa `verifyIdToken(token, true)`. Deriva identidad de los datos del token y trata los códigos de rechazo documentados como 401. Los guards React evitan mostrar rutas privadas y el backend decide el acceso. CP05–CP07 verifican redirección y rechazo HTTP. [Verificación, líneas 17–45](../backend/src/auth.ts#L17) · [Montaje, líneas 44–58](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L44) · [CP05–CP07](../tests/e2e/auth.spec.ts#L39) |
| USER y ADMIN | Solo `admin === true` otorga rol. El guard exige claim y confirma la cuenta vigente con `getUser`. La operación CLI conserva otros claims y solicita revocar sesiones al retirar ADMIN. CP12–CP14 comprueban acceso, retirada y rechazo de campos o encabezados que pretendan cambiar el rol. [Regla y guard, líneas 5–6 y 49–56](../backend/src/auth.ts#L5) · [CLI de roles, líneas 6–16](../backend/src/admin-role.ts#L6) · [Pruebas ADMIN y USER](../tests/e2e/admin.spec.ts#L4) |
| Propiedad | El backend toma el UID del token y filtra lectura, listado, edición y borrado personales. Incluso ADMIN usa el filtro al acceder por rutas personales. El acceso global administrativo es de lectura. CP11 verifica que otra cuenta obtiene 404 y que la creación rechaza un propietario aportado por el cliente. [Repositorio, líneas 42–86](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L42) · [Rutas, líneas 99–120](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L99) · [CP11, líneas 33–56](../tests/e2e/tasks.spec.ts#L33) |
| Separación de modos | El backend exige proyecto `demo-`, host del emulador y ausencia de credencial en modo emulado. Modo real exige proyecto distinto de `demo-`, cuenta de servicio y variable de emulador ausente. El overlay reemplaza configuración y elimina el bind. La SPA restringe Auth Emulator a loopback HTTP. [Firebase backend, líneas 5–36](../backend/src/firebase.ts#L5) · [Firebase frontend, líneas 14–27](../frontend/src/firebase.ts#L14) · [Override, líneas 3–28](../compose.emulator.yaml#L3) |
| Credenciales | El bind privado se monta de solo lectura únicamente en el backend real. El SDK web usa valores públicos de build. Git y Docker excluyen `.env`, cuentas de servicio, llaves y exportaciones. El emulador guarda sus datos en un volumen propio. [Bind, líneas 30–48](../compose.yaml#L30) · [Git ignore, líneas 7–36](../.gitignore#L7) · [Docker ignore, líneas 5–33](../.dockerignore#L5) |

La Fase 00 y esta auditoría comprobaron el emulador. CP04 muestra cierre local de sesión y CP13 retirada del rol. Son operaciones diferentes. La prueba de recuperación comprueba que se emite un código de restablecimiento en el emulador. CP16 con Google pertenece a la práctica original. En esta auditoría quedaba pendiente una validación explícita de SecureTask 2.0 con el proveedor real. El emulador usa tokens sin firma aceptados por el SDK en ese modo. En aquel diagnóstico quedaban por verificar la firma y el inicio mediante Google con Firebase real. Compartir proyecto Firebase real implica compartir identidades y claims. [CP04 y recuperación](../tests/e2e/auth.spec.ts#L30) · [Resultados de Fase 00](screenshots/fase-00/README.md) · [Registro de la práctica original](pruebas.md) · [Auth Emulator y tokens](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Verificación de ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

## Docker e infraestructura

| Área | Evaluación |
| --- | --- |
| Imágenes | Frontend y backend tienen builds multietapa con `npm ci`. El frontend entrega artefactos a Nginx, el backend usa usuario `node`, y Firebase Tools usa usuario `node` con directorio de exportación escribible. PostgreSQL usa la imagen 17.12. [Frontend](../frontend/Dockerfile#L1) · [Backend](../backend/Dockerfile#L1) · [Firebase](../firebase/Dockerfile#L1) · [PostgreSQL, línea 60](../compose.yaml#L60) |
| Redes y puertos | `app` enlaza Nginx, Express y Firebase emulado. `database` es interna y la comparten Express y PostgreSQL. Loopback publica web 18084, Auth 9199 y consola 4001 en el modo habitual. Backend escucha en 3000 y PostgreSQL en 5432 dentro de Docker. El modo real publica solo web y usa salida hacia Firebase. [Publicación, líneas 14–19](../compose.yaml#L14) · [Red de datos, líneas 49–77](../compose.yaml#L49) · [Emulador, líneas 38–55](../compose.emulator.yaml#L38) |
| Configuración y persistencia | Compose separa `securetask-p2-real` de `securetask-p2-emulator` por proyecto y nombres de redes y volúmenes. El overlay usa `!override` y `!reset`. Compose aplica contraseña local y origen por variables, y Firebase Emulator anuncia el mismo puerto Auth que se publica. Los datos SQL y el snapshot de Auth residen en volúmenes distintos. [Compose real, líneas 1–15 y 37–80](../compose.yaml#L1) · [Compose emulado, líneas 1–60](../compose.emulator.yaml#L1) · [Plantilla](../.env.example) |
| Arranque y salud | PostgreSQL usa `pg_isready`. Express espera a PostgreSQL y, en emulado, también a Firebase, y migra antes de escuchar. Nginx espera la salud de Express y comprueba la API por el proxy. La salud continuada de Express comprueba PostgreSQL. El healthcheck de Firebase es independiente de la respuesta `/api/health`. [Dependencias y checks, líneas 16–24 y 49–72](../compose.yaml#L16) · [Checks Firebase, líneas 25–28 y 50–55](../compose.emulator.yaml#L25) · [Salud de API, líneas 44–46](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L44) |
| Operación futura | Agregar Collector, Loki, Tempo, Prometheus y Grafana en un perfil opcional con red dedicada, retención corta, almacenamiento propio y Grafana en loopback. El perfil deja a la pila base operativa por sí sola. [Diseño y estimaciones](observabilidad.md#retención-y-límites) |

Se confirmó por consulta de catálogo que el rol empleado por la API en la pila emulada tiene privilegio de superusuario de PostgreSQL. El rol viene de `POSTGRES_USER` y se usa también como `PGUSER`. La red privada restringe la exposición, aunque no limita el alcance del rol de aplicación dentro de PostgreSQL. Separar roles de bootstrap, migración y uso ordinario corresponde a la Fase 17. [Roles en Compose, líneas 19–36](../compose.emulator.yaml#L19) · [Lectura de catálogo](screenshots/fase-01/verificacion-entorno.txt)

## Pruebas y ejecución

| Tipo | Suite y requisitos ejercitados | Resultado de Fase 01 |
| --- | --- | --- |
| Unitaria de backend | Cuatro pruebas de esquemas, defaults, entradas desconocidas, rol booleano y combinaciones incorrectas de Firebase. La configuración válida emulada se comprueba en el mismo grupo. [Pruebas de dominio](../backend/tests/domain.test.ts#L1) | 4/4 |
| Unitaria de frontend | Dos pruebas de mensajes de autenticación y rechazo de mensajes crudos o claves desconocidas del proveedor. [Pruebas de mensajes](../frontend/tests/messages.test.ts#L1) | 2/2 |
| Integración HTTP con dobles | Tres pruebas de Express con pool y Auth simulados. Salud y encabezados, 401 y control de origen. [Pruebas HTTP](../backend/tests/http.test.ts#L1) | 3/3 |
| E2E de identidad y sesión | Siete pruebas de registro, acceso correcto e incorrecto, cierre, ruta privada, API 401 y recuperación. Seis usan navegador y una usa HTTP directamente. [CP01–CP07 y recuperación](../tests/e2e/auth.spec.ts#L1) | 7/7 |
| E2E e integración de autorización | Dos pruebas combinan navegador, API y Firebase Admin para CP12–CP14. [Pruebas administrativas](../tests/e2e/admin.spec.ts#L1) | 2/2 |
| E2E de tareas e integración API | Una prueba de UI cubre CP08–CP10. Una prueba solo HTTP verifica propiedad y ausencia para el usuario ajeno en CP11. [Pruebas de tareas](../tests/e2e/tasks.spec.ts#L1) | 2/2 |
| E2E para evidencias | Un escenario optativo recorre UI, sesión, tareas, ADMIN y la consola de Firebase. Se habilitó con `SECURETASK_CAPTURE=1`. [Prueba de evidencias](../tests/e2e/evidence.spec.ts#L13) | 1/1 |
| Integración de persistencia | CP15 por HTTP y Compose. Obtiene UID y tarea, espera reinicio externo, autentica de nuevo y verifica el mismo objeto. [Script, líneas 38–57](../scripts/test-persistence.mjs#L38) | Aprobada |

**Totales medidos** · Vitest **9/9** en tres archivos. Playwright **12/12** en Chromium. CP15 **aprobada**. La aplicación habitual respondió HTTP 200 en una consulta de solo lectura. En `securetask-p2-fase01-audit` se ejecutaron las pruebas con los Compose versionados y puertos temporales 18085, 9299 y 4002. Las cuentas y tareas sintéticas quedaron en volúmenes exclusivos que se retiraron al terminar. CP15 usó `--external-restart` para dirigir la parada y el arranque únicamente a la pila temporal. Los contenedores habituales y los del proyecto original conservaron identificadores y estados. La evidencia nueva contiene lecturas de catálogo, configuración de logs y memoria, además de estados de salud. Las capturas de ejecución de Playwright quedaron en la carpeta ignorada y no se duplican en el informe. [Evidencia técnica](screenshots/fase-01/verificacion-entorno.txt)

**Escenarios pendientes.** SOLID requiere pruebas de equivalencia de contratos y cambios localizados. ACID requiere rollback multiescritura, verificación de restricciones por SQL y concurrencia coordinada, además del historial tras recreación. Excepciones requiere simulación de dependencias caídas, fallo inesperado, validación del parser y sesión revocada por causa. Observabilidad requiere aserciones de campos depurados, deltas de series y relación entre spans. La ejecución no midió cobertura de líneas, rendimiento bajo carga ni tolerancia a caídas de proveedor real. [Matriz de cumplimiento](matriz-cumplimiento.md)

## Hallazgos

**22 hallazgos** · 8 de prioridad alta, 13 de media y 1 de baja. Alta identifica una exigencia obligatoria aún sin demostración o una brecha con impacto funcional relevante. Media prioriza mantenimiento, verificación y operación. Baja corresponde a una mejora complementaria.

### SOLID

Seguimiento de la Fase 03. **SOLID-002 quedó cerrado** mediante dos estrategias de filtrado administrativo y la comparación del núcleo entre ambas etapas. La tabla conserva el diagnóstico original. [Implementación y evidencia](solid.md#implementación-de-la-fase-03)

Seguimiento de la Fase 04. **SOLID-003 quedó cerrado** para las operaciones personales. Una suite compartida y un mismo router verificaron PostgreSQL real y memoria. [Implementación y evidencia](solid.md#implementación-de-la-fase-04)

Seguimiento de la Fase 05. **SOLID-004 quedó cerrado** para las rutas personales, las consultas ADMIN y el recuento de usuarios. Siete pruebas con dobles mínimos y comprobación estricta de firmas respaldan la segregación. SOLID-005 y DOCKER-003 siguen pendientes de sus fases asignadas. [Implementación y evidencia](solid.md#implementación-de-la-fase-05)

Seguimiento de la Fase 06. **SOLID-005 quedó cerrado** para la composición de Express, la persistencia, la salud y la autenticación evaluadas. `server.ts` prepara las implementaciones y la app usa contratos propios. El montaje con dobles y la ejecución real local respaldan la evidencia. **DOCKER-003** conserva su estado pendiente para la Fase 17. [Implementación y evidencia](solid.md#implementación-de-la-fase-06)

| ID y requisito | Evidencia e impacto | Prioridad y fase | Propuesta y criterio de aceptación |
| --- | --- | --- | --- |
| SOLID-001 · Responsabilidad única | `tasks.ts` reúne validación, SQL y HTTP. Cada cambio obliga a revisar límites ajenos al motivo del cambio. [Esquemas, repositorio y router, líneas 6–122](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L6) | Media · 02 | Dividir el módulo en router, esquemas y repositorio. Los tres conservan las respuestas y reglas de propiedad, y tienen un caso de prueba y un comentario que muestran el límite. |
| SOLID-002 · Abierto/cerrado | Hay puntos inyectables, pero falta una extensión funcional que pruebe que el consumidor queda estable. Agregar un estado de dominio cambia esquemas, PostgreSQL y UI por diseño. [Estados, líneas 6–19](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L6) · [Restricciones, líneas 6–7](../backend/migrations/001_tasks.sql#L6) · [UI, líneas 5–6](../frontend/src/api.ts#L5) | Alta · 03 | Seleccionar una regla adicional de lectura administrativa que justifique un punto de extensión. Variantes antigua y nueva aprueban con autorización y paginación conservadas. |
| SOLID-003 · Sustitución de Liskov | El doble de `Pool` simula casos HTTP y el router exige una clase concreta. La capacidad de sustituir implementaciones con igual comportamiento no se ha probado. [Doble, líneas 8–17](../backend/tests/http.test.ts#L8) · [Router, línea 99](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L99) | Alta · 04 | Ejecutar el mismo contrato contra PostgreSQL y un doble fiel. Deben coincidir propiedad, orden, ausencia, modificaciones parciales y borrado. |
| SOLID-004 · Segregación de interfaces | Los guards tienen contratos pequeños, y `countUsers` y el router personal dependen de operaciones adicionales que no usan. Esto aumenta requisitos de dobles y acoplamiento entre consumidores. [Consulta, líneas 12–25](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L12) · [Repositorio y router, líneas 81–120](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L81) | Media · 05 | Especializar contratos usados por consultas personales, administrativas e identidad. Los consumidores deben compilar y pasar sus pruebas con las operaciones que necesitan. |
| SOLID-005 · Inversión de dependencias | Se inyectan Auth y query, pero `createApp` crea el repositorio y declara contratos del SDK y del driver. Cambiar proveedor implica revisar la capa de aplicación. [Composición, líneas 12–32](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L12) · [Arranque, líneas 6–26](../backend/src/server.ts#L6) | Media · 06 | Mover la composición concreta al arranque y usar contratos propios. Probar la app con dobles sin inicializar SDK o pool, y con adaptadores reales en Compose. |

### ACID

Seguimiento de fases 07 a 10. **ACID-001**, **ACID-002**, **ACID-003** y **ACID-004** quedaron cerrados para la operación de actualización e historial evaluada. Se comprobó rollback por un fallo real de PostgreSQL, rechazo de escrituras inválidas, conflicto de dos sesiones, persistencia tras reinicio y recreación, y recuperación de transacciones confirmadas en el entorno desechable. [Resultados separados y límites de la evidencia](acid.md)

| ID y requisito | Evidencia e impacto | Prioridad y fase | Propuesta y criterio de aceptación |
| --- | --- | --- | --- |
| ACID-001 · Atomicidad | Las transacciones explícitas corresponden a la migración. El CRUD actual escribe por sentencia y falta un escenario de negocio que revierta dos escrituras relacionadas. [Migración, líneas 6–23](../backend/src/migrate.ts#L6) · [Escrituras, líneas 49–78](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L49) | Alta · 07 | Escribir tarea e historial con un cliente. Una prueba confirma ambas escrituras y otra provoca fallo intermedio y verifica rollback completo. |
| ACID-002 · Consistencia | Estado y prioridad se refuerzan en SQL, el título tiene diferencias de normalización y la propiedad depende del predicado de aplicación. Las pruebas directas del esquema y futuras invariantes del historial faltan. [DDL, líneas 1–13](../backend/migrations/001_tasks.sql#L1) · [Zod y propiedad, líneas 9–24 y 42–78](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L9) | Media · 08 | Formular invariantes y probar ambos límites, incluyendo título, estado, prioridad y evento ligado a su operación. Cada regla se verifica donde corresponde. |
| ACID-003 · Aislamiento | `READ COMMITTED` y `UPDATE` sin versión permiten que ediciones solapadas sobre un campo válido se sobrescriban. Falta una prueba concurrente. [Lectura de configuración](screenshots/fase-01/verificacion-entorno.txt) · [UPDATE, líneas 65–73](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L65) | Alta · 09 | Aplicar control optimista y prueba coordinada. Una operación gana, la otra obtiene conflicto aplicable y solo una deja evento. Propiedad sigue protegida. |
| ACID-004 · Durabilidad | CP15 valida tarea y UID tras detener y levantar la pila con sus volúmenes. Falta ampliar el escenario al historial confirmado y recreación del servicio de datos. [CP15, líneas 38–57](../scripts/test-persistence.mjs#L38) · [Volúmenes, líneas 30–60](../compose.emulator.yaml#L30) | Media · 10 | Recrear PostgreSQL en el entorno de prueba conservando el volumen y verificar tarea, versión y evento confirmado mediante lectura nueva. |

### Excepciones y observabilidad

Seguimiento de la Fase 11. **EXC-001**, **EXC-002** y **EXC-003** quedaron cerrados dentro de los escenarios probados. La API verifica clasificación, respuestas seguras, rollback y recuperación en PostgreSQL y Firebase Emulator. El cliente caracteriza caída temporal, validación, formato exitoso, 204 y 401. **DOCKER-003** continúa pendiente de la Fase 17. [Implementación de excepciones](excepciones.md)

| ID y requisito | Evidencia e impacto | Prioridad y fase | Propuesta y criterio de aceptación |
| --- | --- | --- | --- |
| EXC-001 · Clasificación y diagnóstico | Un fallo de dependencia cae en 500 al igual que un bug. El rollback fallido puede sustituir la causa del migrador. Esto dificulta decidir si el servicio se puede recuperar o si existe un defecto. [Fallback, líneas 31–36](../backend/src/errors.ts#L31) · [Rollback, líneas 18–23](../backend/src/migrate.ts#L18) | Alta · 11 | Clasificar fallos conocidos por operación, mapear 503 solo para indisponibilidad aplicable y preservar causa. Dobles verifican 500, 503 y respuestas sin detalles internos. |
| EXC-002 · Contrato de entrada | Fallos de parser conocidos terminan en 400, incluido el límite. Otros errores del parser y extracciones de `error.code` carecen de normalización uniforme. [Parser, líneas 31–36](../backend/src/errors.ts#L31) · [Firebase, líneas 38–43](../backend/src/auth.ts#L38) | Media · 11 | Caracterizar JSON, límite, cursor y UUID. Definir sus estados aplicables con aserciones sobre forma y ausencia de cuerpo crudo. |
| EXC-003 · Cliente HTTP | La rama exitosa presupone JSON válido con `data`, y un fallo de red o de limpieza de sesión puede ocultar el mensaje útil. [Cliente, líneas 33–60](../frontend/src/api.ts#L33) | Media · 11 | Validar la forma básica de la respuesta y distinguir formato, red y sesión. Probar 204, respuesta exitosa inesperada y 401 con limpieza. |
| OBS-001 · Logs | Consola sin estructura y logs de acceso con línea completa. No hay ID de solicitud ni clasificación para diagnóstico. [Backend, líneas 16–36](../backend/src/server.ts#L16) · [Formato observado](screenshots/fase-01/verificacion-entorno.txt) | Alta · 12 | Emitir JSON con Pino, claves depuradas y contexto. Una prueba confirma correlación por solicitud y ausencia de datos sensibles. |
| OBS-002 · Métricas | Salud y estadísticas de negocio no miden la operación HTTP. Falta medir volumen, latencia, fallos, Auth y transacciones. [Salud y estadísticas, líneas 44–46 y 87–89](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L44) | Alta · 13 | Instrumentar contadores e histograma con etiquetas acotadas. Los deltas coinciden con tráfico de prueba, incluyendo un resultado fallido y un rollback. |
| OBS-003 · Trazas | El proxy y el backend carecen de seguimiento explícito de una solicitud entre Auth y DB. Esto impide atribuir latencia y errores por operación. [Proxy, líneas 12–19](../frontend/nginx.conf#L12) · [Auth, líneas 33–56](../backend/src/auth.ts#L33) · [Consulta, líneas 49–54](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/tasks.ts#L49) | Alta · 14, integración en 15 | Instrumentar HTTP, Express, Auth y SQL. Mostrar una traza con relaciones padre-hijo y atributos depurados, y correlacionarla con logs y métricas en Fase 15. |

Seguimiento de las fases 12 a 15. **OBS-001** cerrado con registros estructurados consultados en Loki y marcadores sintéticos ausentes en las salidas verificadas. **OBS-002** cerrado con incrementos, histograma y cardinalidad comprobados en Prometheus. **OBS-003** cerrado con spans de la API y sus clientes correlacionados en Loki y Tempo. **DOCKER-002** cerrado para el alcance del laboratorio, tras comprobar recursos, retención y continuidad con la exportación desactivada y con cada servicio de telemetría detenido. **DOCKER-003** conserva su resolución en la Fase 17. [Pruebas](pruebas.md#fases-12-a-15--observabilidad) · [Recursos medidos](screenshots/fase-15/recursos.txt)

### Identidad, infraestructura y pruebas

| ID y requisito | Evidencia e impacto | Prioridad y fase | Propuesta y criterio de aceptación |
| --- | --- | --- | --- |
| AUTH-001 · Alcance de autenticación | Las suites actuales usan tokens del emulador. CP13 admite 401 o 403 para la sesión anterior. La evidencia del proveedor real es heredada, de modo que no acredita una regresión en SecureTask 2.0 real. [CP13, líneas 22–46](../tests/e2e/admin.spec.ts#L22) · [CP16 heredada](pruebas.md#verificación-manual-de-firebase-real) | Media · 16 | Especificar casos de revocación, expiración, cuenta deshabilitada y firma. Registrar resultados separados por modo cuando exista proyecto real autorizado. |
| AUTH-002 · Retirada de ADMIN | El claim se retira antes de solicitar la revocación. Si falla la segunda llamada, la cuenta puede conservar sesiones para uso no administrativo. El guard consulta el claim vigente y bloquea privilegios. [Cambio de rol, líneas 12–16](../backend/src/admin-role.ts#L12) · [Guard, líneas 49–56](../backend/src/auth.ts#L49) | Media · 16 | Modelar resultado parcial y reintento verificable. Un doble que falle al revocar demuestra bloqueo administrativo y diagnóstico claro del estado pendiente. |
| DOCKER-001 · Salud de dependencias | El arranque espera a Firebase emulado, mientras que el chequeo periódico de la API solo consulta DB. La API puede aparecer saludable con Auth indisponible. [Salud, líneas 44–46](https://github.com/MartinCordero7/Proyecto-Final-P2-Distribuidas/blob/5540109d4d7713dc3a3a71fe3237f14124f00ef6/backend/src/app.ts#L44) · [Check del emulador, líneas 50–55](../compose.emulator.yaml#L50) | Media · 17 | Documentar semántica de salud y definir señales no intrusivas de disponibilidad. Verificar que se distingue un fallo de DB de una degradación de Auth sin crear usuarios ni sesiones en healthchecks. |
| DOCKER-002 · Coste del perfil de telemetría | La pila consume recursos separados y no hay medición para el perfil propuesto. Su consumo de disco y memoria debe dimensionarse para la defensa. [Medición del entorno](screenshots/fase-01/verificacion-entorno.txt) · [Redes actuales, líneas 74–80](../compose.yaml#L74) | Baja · 15 | Activar perfil opcional con retención y puertos acotados. Medir consumo y demostrar disponibilidad de la pila base con perfil apagado. |
| DOCKER-003 · Mínimo privilegio SQL | La cuenta de la API coincide con el rol inicial de PostgreSQL, observado como superusuario en el emulador. Una operación no prevista tendría mayor alcance dentro del almacén. [Variables, líneas 19–36](../compose.emulator.yaml#L19) · [Consulta de rol](screenshots/fase-01/verificacion-entorno.txt) | Media · 17 | Diferenciar privilegios de bootstrap, migración y ejecución. La API debe conservar CRUD con un rol sin privilegios de administración y la migración debe seguir completándose. |
| TEST-001 · Cobertura por requisito | Hay dobles HTTP y regresión funcional, y quedan huecos en contratos, concurrencia, inyección de fallos y telemetría. El estado de la suite no permite inferir cobertura académica completa. [Pruebas HTTP, líneas 8–43](../backend/tests/http.test.ts#L8) · [Pruebas de tareas, líneas 4–56](../tests/e2e/tasks.spec.ts#L4) | Media · 18 | Mantener un escenario reproducible por requisito con pruebas de las fases precedentes y reportar resultados ejecutados y limitaciones. |
| TEST-002 · Ejecución aislada de CP15 | La ruta automática fija `securetask-p2-emulator` incluso cuando se usa otro origen. Su lanzamiento en otra pila podría reiniciar el proyecto habitual. [Destino y modo externo, líneas 8–16 y 42–50](../scripts/test-persistence.mjs#L8) | Media · 18 | Vincular el reinicio al proyecto explícito y validado o usar el mecanismo externo documentado. Comprobar que una ejecución aislada reinicia únicamente sus contenedores. |

Seguimiento de las fases 16 y 17. **AUTH-002** cerrado tras comprobar el fallo parcial, el bloqueo vigente de ADMIN y el reintento. **AUTH-001** validado en emulador y con dobles, con Firebase real pendiente. **DOCKER-001** cerrado para el entorno emulado mediante salud SQL, healthcheck propio de Auth y comprobación de su indisponibilidad y recuperación. **DOCKER-003** cerrado en la pila habitual emulada y el laboratorio mediante separación efectiva de roles y DDL rechazado con `42501`. TEST-001 y TEST-002 se conservan para la Fase 18. [Autenticación](autenticacion.md) · [Infraestructura](infraestructura.md)

## Cierre de la auditoría

La Fase 21 consolidó la validación manual del 13 de diciembre de 2026. **AUTH-001 queda cerrado con limitación de alcance documentada**, con **22 hallazgos cerrados y 0 pendientes**. El criterio original se mantiene y pide casos de revocación, expiración, cuenta deshabilitada y firma, con resultados separados por modo. La evidencia informada cubre esos casos. La prueba aislada con un token auténtico de otro proyecto no se ejecutó y queda fuera del alcance académico aceptado. El aviso de Firebase Admin sobre `fromJSON` se registra como observación técnica no bloqueante. [Registro de la Fase 21](validacion-firebase-real.md)

En las fases 18 a 20 se revisaron los **22 hallazgos** de la tabla original. **TEST-001** se cerró con la matriz por requisito y la regresión integral desde un checkout limpio. **TEST-002** se cerró tras rechazar destinos protegidos y observar que CP15 reinició solo el PostgreSQL y el Auth Emulator del laboratorio. Playwright también valida el proyecto antes de ejecutar casos. Al concluir esas fases, **AUTH-001** era el único hallazgo abierto. Faltaba evidencia funcional con el proveedor real. [Matriz](matriz-cumplimiento.md) · [Pruebas definitivas](screenshots/fase-18/regresion.txt) · [CP15](screenshots/fase-18/cp15.txt) · [Firebase real](screenshots/fase-18/firebase-real.txt)

La auditoría revisó el código y las dependencias declaradas, sin escaneo de dependencias por CVE ni ensayos destructivos. Los límites bajo carga, la recuperación por pérdida de volumen y las propiedades del historial futuro permanecen fuera de la evidencia. La auditoría de publicación comprueba archivos candidatos y enlaces. Los metadatos heredados tienen el alcance ya registrado en Fase 00. El historial queda preservado y cualquier publicación requiere aprobación. [Fase 00](screenshots/fase-00/README.md) · [Plan actualizado](plan-implementacion.md)
