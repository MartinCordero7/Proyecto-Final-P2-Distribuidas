# Índice de evidencias de SecureTask 2.0

Los resultados de la Fase 18 corresponden a una instalación del commit `4bd60dc` con los cambios de los ejecutores de prueba de esta fase. Las evidencias anteriores conservan la fecha, el alcance y los resultados de su ejecución original.

| Requisito o bloque de defensa | Evidencia principal | Respaldo |
| --- | --- | --- |
| Arquitectura | [Diagrama general](../README.md#arquitectura) y [modelo de datos](arquitectura.md#modelo-de-datos-de-tareas-e-historial) | [Composición editable de Fase 06](screenshots/fase-06/composicion-backend.drawio) y [flujo de telemetría editable](screenshots/fase-15/flujo-senales.drawio) |
| SOLID | [Tabla y recorrido](solid.md#validación-consolidada-y-defensa-solid) | [SRP](screenshots/fase-02/contrato-http.txt) · [OCP](screenshots/fase-03/etapas-ocp.txt) · [LSP](screenshots/fase-04/contrato-y-consumidor.txt) · [ISP](screenshots/fase-05/matriz-consumidores.md) · [DIP](screenshots/fase-06/solid-consolidado.md) |
| Atomicidad y consistencia | [Rollback](screenshots/fase-07/atomicidad.txt) y [restricciones](screenshots/fase-08/consistencia.txt) | [Transacción editable](screenshots/fase-07/transaccion-acid.drawio) · [ER editable](screenshots/fase-08/modelo-acid.drawio) |
| Aislamiento y durabilidad | [Solicitudes en competencia](screenshots/fase-09/aislamiento.txt) y [huellas](screenshots/fase-10/durabilidad.txt) | [Reejecución](screenshots/fase-18/regresion.txt) |
| Excepciones | [Respuestas HTTP](screenshots/fase-11/respuestas-http.txt) | [Caída y recuperación](screenshots/fase-11/infraestructura.txt) |
| Autenticación y autorización | [Casos y retirada ADMIN](screenshots/fase-16/autenticacion.txt) | [Panel USER](screenshots/fase-16/sesion-user.png) · [Panel ADMIN](screenshots/fase-16/sesion-admin.png) · [Acceso denegado](screenshots/fase-16/acceso-denegado.png) |
| Firebase real | [Registro documental de la Fase 21](validacion-firebase-real.md) | [Inspección histórica de la Fase 18](screenshots/fase-18/firebase-real.txt) · [Configuración](autenticacion.md#preparación-local-del-modo-real) |
| Docker y mínimo privilegio | [Permisos SQL](screenshots/fase-17/privilegios.txt) y [pila habitual](screenshots/fase-17/despliegue.txt) | [Instalación limpia y adopción](screenshots/fase-18/instalacion.txt) |
| Logs | [Consulta y redacción](screenshots/fase-12/loki-y-redaccion.txt) | [Explore de Loki](screenshots/fase-15/explore-loki.png) |
| Métricas | [Prometheus e incrementos](screenshots/fase-13/prometheus.txt) | [Panel ACID y excepciones](screenshots/fase-15/acid-y-excepciones.png) |
| Trazas y panel | [Tempo](screenshots/fase-14/tempo.txt) y [Dashboard](screenshots/fase-15/dashboard.png) | [Vínculo a Tempo](screenshots/fase-15/explore-tempo.png) · [Fuentes de Grafana](screenshots/fase-15/fuentes.png) |
| Regresión integral | [Resultados consolidados](screenshots/fase-18/regresion.txt) | [Pruebas y comandos](pruebas.md) |
| CP15 y aislamiento del ejecutor | [Resultados y guardas](screenshots/fase-18/cp15.txt) | [Código de selección](../scripts/test-target.mjs) |
| Defensa | [Guía operativa final](guia-exposicion-final.md) · [Guía de Word](../Guia_Exposicion_SecureTask_2.0.docx) · [Guion de Fase 20](defensa.md) · [Comandos](guia-rapida-defensa.md) | [Ensayo técnico](screenshots/fase-18/ensayo.txt) |
| Fases iniciales | [Implementación base](screenshots/fase-00/README.md) | [Diagnóstico de Fase 01](screenshots/fase-01/verificacion-entorno.txt) |
