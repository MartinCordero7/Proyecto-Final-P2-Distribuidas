# Fase 21 — Validación manual de Firebase real

Validación ejecutada el **13 de diciembre de 2026**. Este registro consolida las observaciones facilitadas por el propietario. Es un registro documental y su fuente es esa validación previa. Su alcance es distinto de la regresión automatizada en emulador y de las pruebas con dobles.

## Entorno

| Componente | Observación |
| --- | --- |
| Docker Compose | Proyecto `securetask-p2-real`, aplicación en `18085`, Firebase Authentication real y emulador deshabilitado. |
| Servicios | Backend, frontend y PostgreSQL saludables. Bootstrap y migraciones finalizados. `/api/health` devolvió `data.status = ok`. |
| Datos y red | PostgreSQL y redes de aplicación y base de datos independientes. Volumen `securetask-p2-real_pg_data`. |
| Identidad | Se reutilizó la configuración Firebase del proyecto original. Las identidades son compartidas y los recursos Docker y PostgreSQL son independientes. |

## Resultados observados

| Escenario | Resultado observado |
| --- | --- |
| Inicio de sesión con Google | Exitoso |
| Inicio de sesión con correo y contraseña | Exitoso |
| Solicitud sin token | HTTP 401 |
| Solicitud con token malformado | HTTP 401 |
| Solicitud con token legítimo | HTTP 200 |
| Token con firma criptográfica alterada | HTTP 401 |
| Audiencia y emisor del token original | Coincidieron con los esperados |
| Token con audiencia manipulada | HTTP 401. La alteración también invalida la firma. |
| Token original antes de expirar | HTTP 200 |
| Mismo token después de la expiración natural | HTTP 401 |
| Renovación mediante Firebase SDK | Exitosa, sin iniciar sesión nuevamente. Se observó al navegar del perfil al listado de tareas y generar nuevas solicitudes. |
| Acceso con token renovado | HTTP 200 |
| Cierre de sesión en el navegador | Exitoso. Se bloqueó el acceso posterior a la interfaz protegida. |
| Revocación de sesiones | HTTP 200 antes. Firebase Admin SDK ejecutó `revokeRefreshTokens()`. El mismo token recibió HTTP 401 y una nueva autenticación fue exitosa. |
| Cuenta deshabilitada y rehabilitada | HTTP 200 con cuenta habilitada. Tras `disabled = true`, el token anterior recibió HTTP 401. Tras `disabled = false`, una nueva autenticación recuperó el acceso. |
| Eliminación de la cuenta temporal | Exitosa. La consulta posterior devolvió `auth/user-not-found`. |

La cuenta temporal se creó con autorización expresa. La revocación se realizó directamente mediante Firebase Admin SDK, sin cambiar claims ni roles. Se eliminaron la cuenta de prueba y la copia temporal del token que se había conservado en la memoria del navegador. Los usuarios preexistentes y sus roles se conservaron.

## Persistencia con la sesión real

Desde la interfaz se creó y actualizó una tarea autenticada. Se comprobó su persistencia, el control de versiones y la coherencia entre su estado final y el historial.

| Campo | Valor final |
| --- | --- |
| Título | Validación Firebase Real |
| Descripción | Prueba de actualización con Firebase real |
| Prioridad | `high` |
| Estado | `completed` |
| Versión | `3` |

| previous_status | new_status | task_version |
| --- | --- | ---: |
| `pending` | `completed` | 3 |

El historial registra transiciones de estado. La versión también puede avanzar cuando cambian otros atributos de la tarea.

## Alcance y cierre

La prueba aislada de audiencia con un token auténtico y correctamente firmado por otro proyecto Firebase **no se ejecutó**. El token original declaró audiencia y emisor correctos y se aceptó. El token con la audiencia manipulada se rechazó, pero la modificación también invalida la firma, por lo que el rechazo no permite aislar la audiencia como causa. Los dos proyectos adicionales revisados carecían de Firebase Authentication configurado. El propietario aceptó el alcance académico sin habilitar proveedores ni crear infraestructura adicional.

Durante las operaciones administrativas se observó el aviso `The fromJSON method is deprecated. Please use the JWT constructor instead.` Las operaciones finalizaron correctamente. Se registra como observación técnica no bloqueante.

**AUTH-001 queda cerrado con limitación de alcance documentada.** El criterio original pide casos de revocación, expiración, cuenta deshabilitada y firma, y resultados separados por modo cuando exista un proyecto real autorizado. La validación cubre esos escenarios y el criterio no exige un token auténtico de otro proyecto para aislar la audiencia. [Criterio original](auditoria-tecnica.md#identidad-infraestructura-y-pruebas) · [Matriz](matriz-cumplimiento.md)
