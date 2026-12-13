# Fase 00 · Verificación de SecureTask 2.0

La verificación se realizó el 12 de diciembre de 2026 en Windows con Docker Desktop 29.10.1, Docker Compose 5.8.1, Node.js 24.15.0 y Firebase Authentication Emulator. El punto de partida fue el commit `c70fa31fd747663b610c0e6e86e613882d4f2224`.

## Resultados

| Comprobación | Resultado observado |
| --- | --- |
| Servicios | Frontend, backend, PostgreSQL y Firebase en estado `healthy` dentro de `securetask-p2-emulator`. |
| HTTP | La aplicación y `/api/health` devolvieron HTTP 200 en 18084. Salud devolvió `{"data":{"status":"ok"}}`. La interfaz de Firebase respondió en 4001 y el servicio Auth en 9199. |
| Vitest | 9 de 9 aprobadas en 3 archivos. |
| Playwright | 12 de 12 aprobadas en Chromium con captura habilitada. Cubrió registro, sesión, recuperación emulada, permisos, roles USER y ADMIN, creación, edición, finalización y eliminación de tareas, y aislamiento por propietario. |
| Persistencia CP15 | Aprobada. El UID de la cuenta y la tarea guardada se conservaron tras reiniciar los cuatro servicios del proyecto emulado. |
| Recursos Docker | Redes `securetask-p2-emulator_app` y `securetask-p2-emulator_database`. Volúmenes `securetask-p2-emulator_pg_demo_data` y `securetask-p2-emulator_firebase_demo_data`. |
| Firebase real | Configuración Compose validada. Las comprobaciones funcionales de esta fase usaron el emulador. |
| Auditoría de publicación | Sin coincidencias en 80 archivos candidatos. Enlaces locales comprobados y capturas revisadas visualmente. |

La versión de Chromium requerida por Playwright se instaló bajo `.local/playwright`. La interfaz de Firebase inicialmente seguía consultando Auth en 9099. Se ajustó Firebase para anunciar el mismo puerto que publica Compose, y la suite completa aprobó después de la corrección. CP15 requirió cerrar las conexiones HTTP antes del reinicio para que el cliente abriera conexiones nuevas al verificar la persistencia.

La revisión de Git encontró una dirección de correo personal en los metadatos de los dos commits heredados. Publicar la rama con su historial conservaría esa dirección. La decisión sobre el historial queda pendiente antes de publicar.

## Capturas de esta ejecución

| Evidencia | Comprobación |
| --- | --- |
| [Aplicación en 18084](01-aplicacion-18084.jpg) | Barra de direcciones del navegador y formulario de ingreso en modo emulado. |
| [Contenedores independientes](02-contenedores.jpg) | Los cuatro servicios del proyecto nuevo en Docker Desktop. |
| [Cierre de sesión](03-cierre-de-sesion.png) | Confirmación después de autenticar y cerrar la sesión de una cuenta emulada. |
| [Gestión de tareas](04-gestion-de-tareas.png) | Sesión USER con una tarea creada, su estado, prioridad y acciones disponibles. |
| [Panel administrativo](05-panel-administrativo.png) | Sesión ADMIN con estadísticas obtenidas del entorno emulado. |

Se usaron cuentas sintéticas `@example.test` y capturas de Chromium, Playwright y Docker Desktop. Las 17 imágenes que están en el directorio superior pertenecen a la práctica base y se conservan como evidencia histórica.

[Instrucciones de ejecución](../../../README.md) · [Hoja de ruta](../../plan-implementacion.md)
