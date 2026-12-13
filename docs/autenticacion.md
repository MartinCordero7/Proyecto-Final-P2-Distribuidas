# Autenticación y autorización · Fase 16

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

El checkout actual tiene `.env` emulado y carece de `.env.real`. En Docker, la configuración original registra un ID de Firebase y un montaje privado. La inspección usó exclusivamente metadatos, sin abrir la cuenta de servicio. Por tanto, no está configurado un proveedor real para SecureTask 2.0 y queda pendiente saber si reutilizará el del original. Dos aplicaciones que reutilizan un proyecto comparten identidades, claims y revocaciones.

El emulador expide tokens sin firma de producción. Las pruebas sobre expulsión de sesión y permisos locales distinguen qué valida la API y qué depende del proveedor. La suite de HTTP comprueba el tratamiento del código de token expirado o revocado con dobles. La cuenta deshabilitada, el rechazo de credenciales y la caída de Auth se ensayaron con el emulador. Quedan pendientes la firma y audiencia de tokens reales, su expiración y renovación en el servicio administrado, la revocación real y el acceso interactivo con Google. [Emulador de Authentication](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Verificación de ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

El ensayo de retirada devolvió HTTP 200 antes de retirar ADMIN, HTTP 403 con el token anterior y HTTP 403 con un token nuevo sin el claim. La aplicación protegida se comprobó con cuentas sintéticas. [Panel USER](screenshots/fase-16/sesion-user.png) · [Panel ADMIN](screenshots/fase-16/sesion-admin.png) · [Acceso denegado](screenshots/fase-16/acceso-denegado.png)

Para completar el alcance real, primero identifica un proyecto con autorización de solo lectura y acuerda la cuenta de prueba. La inspección de la configuración y la verificación de un token producido legítimamente por una sesión de prueba no requieren cambiar roles. Crear o eliminar usuarios, retirar sesiones, deshabilitar cuentas, modificar claims o habilitar proveedores requiere autorización explícita sobre ese proyecto. Si se prueba Google, la persona completa el inicio de sesión en el navegador. [Evidencia del emulador](screenshots/fase-16/autenticacion.txt)
