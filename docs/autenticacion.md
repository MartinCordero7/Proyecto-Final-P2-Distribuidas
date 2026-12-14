# Autenticación y autorización

## Modelo comprobado

React usa Firebase Client SDK para registrar, autenticar y cerrar sesión. La persistencia es de pestaña. El SDK obtiene y renueva los ID tokens y la API no los almacena. Nginx reenvía la solicitud a Express. El middleware obtiene la identidad con `verifyIdToken(token, true)`. Las rutas administrativas exigen el claim `admin: true` en el token y consultan además el permiso vigente del usuario. El repositorio recibe el UID verificado para limitar las tareas y el historial a su propietario. PostgreSQL usa una identidad técnica común y la autorización por propietario se aplica en la API. [Cliente](../frontend/src/firebase.ts) · [Middleware](../backend/src/auth.ts) · [Repositorio](../backend/src/task-repository.ts)

| Escenario | Resultado |
| --- | --- |
| Credencial ausente, inválida, expirada o revocada, o usuario deshabilitado durante la verificación | HTTP 401 con `WWW-Authenticate: Bearer` |
| Permiso ADMIN insuficiente o retirado | HTTP 403 si la credencial todavía permite autenticar |
| Tarea o historial ajenos | HTTP 404 con el mismo contrato que un recurso ausente |
| Indisponibilidad de Firebase identificada | HTTP 503 temporal con mensaje público, sin conceder acceso |

Cerrar sesión elimina la sesión del navegador. En la prueba del emulador, un token emitido antes del cierre siguió siendo utilizable. Al retirar ADMIN, la CLI cambia el claim y solicita revocar las sesiones. Si la segunda llamada falla, la CLI devuelve código de salida 3 e indica que debe repetirse `revoke`. La API rechaza ADMIN al consultar el claim vigente, aunque todavía se autentique un token anterior para rutas personales. El reintento preserva los otros claims. La prueba con el doble confirma este fallo parcial y la regresión con el emulador confirma la pérdida de acceso administrativo al retirar el rol. [Cambio de rol](../backend/src/admin-role.ts) · [CLI](../backend/scripts/admin-role.ts) · [Prueba del fallo parcial](../backend/tests/http.test.ts) · [Sesiones Firebase](https://firebase.google.com/docs/auth/admin/manage-sessions)

## Entornos y alcance de la evidencia

| Modo | Configuración |
| --- | --- |
| Emulado | ID `demo-securetask`, host local o servicio Compose `firebase`, sin montaje de cuenta de servicio. La app y el emulador publican puertos en loopback. Las identidades viven en un volumen local del proyecto. |
| Real | Proyecto que no use el prefijo `demo-`, cuenta de servicio correspondiente en montaje privado de solo lectura y sin `FIREBASE_AUTH_EMULATOR_HOST`. El frontend necesita la configuración pública del mismo proyecto. La base y el proyecto Compose son distintos del emulador. |

El 13 de diciembre de 2026 se validó `securetask-p2-real` en `18085` con el emulador deshabilitado. La configuración Firebase del proyecto original se reutilizó y las identidades, los claims y las revocaciones pertenecen al proveedor compartido. Las redes y el volumen PostgreSQL de SecureTask 2.0 son independientes. [Validación manual](validacion-firebase-real.md)

El emulador expide tokens sin firma de producción. Las pruebas sobre expulsión de sesión y permisos locales distinguen qué valida la API y qué depende del proveedor. La suite de HTTP comprueba el tratamiento del código de token expirado o revocado con dobles. La cuenta deshabilitada, el rechazo de credenciales y la caída de Auth se ensayaron con el emulador. En modo real se comprobaron Google, correo, firma alterada, expiración natural, renovación, revocación y cuenta deshabilitada. La API aceptó el token original con audiencia y emisor esperados y rechazó el token con audiencia manipulada. La mutación también invalida su firma. La audiencia aislada con un token auténtico de otro proyecto quedó fuera del alcance aceptado. [Emulador de Authentication](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Verificación de ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

El ensayo de retirada devolvió HTTP 200 antes de retirar ADMIN, HTTP 403 con el token anterior y HTTP 403 con un token nuevo sin el claim. La aplicación protegida se comprobó con cuentas sintéticas. [Panel USER](screenshots/fase-16/sesion-user.png) · [Panel ADMIN](screenshots/fase-16/sesion-admin.png) · [Acceso denegado](screenshots/fase-16/acceso-denegado.png)

Para una validación real posterior, primero identifica un proyecto con autorización de solo lectura y acuerda la cuenta de prueba. La inspección de la configuración y la verificación de un token producido legítimamente por una sesión de prueba no requieren cambiar roles. Crear o eliminar usuarios, retirar sesiones, deshabilitar cuentas, modificar claims o habilitar proveedores requiere autorización explícita sobre ese proyecto. Si se prueba Google, la persona completa el inicio de sesión en el navegador. [Evidencia del emulador](screenshots/fase-16/autenticacion.txt)

## Preparación local del modo real

La revisión de la Fase 18 identificó el Project ID en los metadatos del contenedor original, un origen de montaje resoluble y las cuatro variables web en su configuración local. Los valores y el contenido del archivo privado quedan fuera de la evidencia. Los puertos 18087 y 13002 se identificaron entonces como alternativas. El ensayo manual posterior se realizó en 18085. [Inspección local](screenshots/fase-18/firebase-real.txt)

1. Copia `.env.example` como `.env.real` únicamente si todavía no existe. La validación usó `APP_PORT=18085` y `APP_ORIGIN=http://localhost:18085`. Para una ejecución simultánea con el laboratorio emulado, usa un puerto local libre como 18087 y ajusta ambas variables. Si activas observabilidad, 13002 puede usarse si sigue libre.
2. En el archivo local, configura `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_AUTH_DOMAIN` y `FIREBASE_WEB_APP_ID` del proyecto autorizado. Referencia el archivo de cuenta de servicio existente con `FIREBASE_SERVICE_ACCOUNT_FILE`, preferiblemente con una ruta absoluta de Windows que use barras `/`. El montaje es de solo lectura. La cuenta debe corresponder al mismo proyecto.
3. Genera tres credenciales SQL propias para `POSTGRES_PASSWORD`, `POSTGRES_MIGRATION_PASSWORD` y `POSTGRES_APP_PASSWORD`. Si habilitas observabilidad añade `GRAFANA_ADMIN_PASSWORD` al archivo local. El proyecto Compose `securetask-p2-real` recibe un volumen SQL propio y usa los mismos trabajos de bootstrap y migración.
4. Verifica que las opciones de acceso requeridas estén autorizadas en Firebase Console. La pantalla de acceso llama a `signInWithPopup` con `GoogleAuthProvider` en modo real. El dominio `localhost` debe estar habilitado para probar el flujo. El modo real omite la variable del emulador.

```powershell
docker compose --env-file .env.real -p securetask-p2-real -f compose.yaml up -d --build --wait
# Variante con observabilidad y Grafana separado:
docker compose --env-file .env.real -p securetask-p2-real -f compose.yaml -f compose.observability.yaml --profile observability up -d --build --wait
```

El procedimiento permite reproducir la configuración local cuando se autorice una nueva ejecución. Primero comprueba HTTP 200 en salud y que una petición anónima o con token inválido devuelve 401. Luego verifica la sesión de prueba, la audiencia del proyecto y el acceso a una ruta protegida. Prueba renovación con una sesión de prueba del SDK, o revocación y claims solo si están explícitamente autorizados. El token se procesa en el cliente y en la API. [Verificación de firma y audiencia](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
