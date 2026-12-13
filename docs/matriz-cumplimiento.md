# Matriz de cumplimiento de SecureTask 2.0

Estado tras la Fase 11. La [auditoría técnica de la Fase 01](auditoria-tecnica.md) conserva el diagnóstico de referencia y la [hoja de ruta](plan-implementacion.md) fija los criterios de cierre.

| Requisito académico | Fase | Estado y evidencia |
| --- | --- | --- |
| SOLID · Responsabilidad única identificada con comentarios en el código | 01 y 02 | Cumplido en el módulo de tareas. SOLID-001 resuelto mediante separación de HTTP, esquemas y PostgreSQL, con tres comentarios SRP y regresión aprobada. [Implementación y defensa](solid.md#implementación-de-la-fase-02) |
| SOLID · Abierto/cerrado identificado con comentarios en el código | 01 y 03 | Cumplido en el filtrado administrativo. SOLID-002 cerrado. La estrategia de prioridad se registró con el mismo compositor, handler y repositorio. [Comparación](screenshots/fase-03/etapas-ocp.txt) |
| SOLID · Sustitución de Liskov identificada con comentarios en el código | 01 y 04 | Cumplido para tareas personales. SOLID-003 cerrado. PostgreSQL y memoria aprueban los 14 casos del mismo contrato y el mismo escenario HTTP. [Resultados comparados](screenshots/fase-04/contrato-y-consumidor.txt) |
| SOLID · Segregación de interfaces identificada con comentarios en el código | 01 y 05 | Cumplido en los consumidores evaluados. SOLID-004 cerrado. Lectura, escritura, consultas ADMIN y recuento usan contratos acotados, probados con dobles mínimos y TypeScript estricto. [Implementación](solid.md#implementación-de-la-fase-05) |
| SOLID · Inversión de dependencias identificada con comentarios en el código | 01 y 06 | Cumplido en la composición y los consumidores evaluados. SOLID-005 cerrado. Express usa contratos de tareas, salud y autenticación verificados con dobles y el montaje Docker. [Validación SOLID consolidada](screenshots/fase-06/solid-consolidado.md) |
| ACID · Atomicidad mediante un escenario práctico | 01 y 07 | Cumplido para actualización e historial. ACID-001 cerrado, incluido rollback tras un fallo real en INSERT. [Evidencia](screenshots/fase-07/atomicidad.txt) |
| ACID · Consistencia mediante un escenario práctico | 01 y 08 | Cumplido para las invariantes evaluadas. ACID-002 cerrado. Restricciones PostgreSQL, API, propiedad, cascada y migraciones verificadas. [Evidencia](screenshots/fase-08/consistencia.txt) |
| ACID · Aislamiento mediante un escenario práctico | 01 y 09 | Cumplido para actualizaciones concurrentes sobre la misma versión bajo READ COMMITTED. ACID-003 cerrado. Se observó un 200, un 409 y un evento por ronda. [Evidencia](screenshots/fase-09/aislamiento.txt) |
| ACID · Durabilidad mediante un escenario práctico | 01 y 10 | Cumplido para transacciones confirmadas en el volumen conservado. ACID-004 cerrado. SQL y API comparados tras reinicio, recreación e interrupción del servicio. [Evidencia](screenshots/fase-10/durabilidad.txt) |
| Manejo adecuado de excepciones | 01 y 11 | Cumplido en los escenarios evaluados. EXC-001 a EXC-003 cerrados. Clasificación, respuestas seguras, rollback y recuperación reproducidos. [Implementación y límites](excepciones.md) |
| Observabilidad · Logs | 01 y 12 | Demostrada. JSON local y real en Loki, correlación y redacción comprobadas. OBS-001 cerrado. [Evidencia](screenshots/fase-12/loki-y-redaccion.txt) |
| Observabilidad · Métricas | 01 y 13 | Demostrada. Incrementos, histograma y cardinalidad comprobados en Prometheus. OBS-002 cerrado. [Evidencia](screenshots/fase-13/prometheus.txt) |
| Observabilidad · Trazas | 01 y 14 | Demostrada en la API y sus spans de cliente. W3C, Tempo y vínculo con los logs comprobados. OBS-003 cerrado. [Evidencia](screenshots/fase-14/tempo.txt) |
| Observabilidad · Integración de las tres señales | 01 y 15 | Demostrada. Perfil opcional, dashboard aprovisionado, consultas y continuidad de negocio verificados. [Evidencia](screenshots/fase-15/integracion.txt) |
| Autenticación y sesiones | 00, 01 y 16 | Registro, inicio, cierre y recuperación comprobados en Auth Emulator. Modo real de SecureTask 2.0 pendiente de verificación. AUTH-001. [Auditoría](auditoria-tecnica.md#autenticación-y-autorización) |
| Protección de recursos y roles USER y ADMIN | 00, 01 y 16 | CP11–CP14 aprobadas en emulador. Casos de fallo parcial de revocación pendientes. AUTH-002. [Auditoría](auditoria-tecnica.md#autenticación-y-autorización) |
| Docker | 00, 01 y 17 | Arranque, salud y aislamiento emulados verificados. Ajustes de disponibilidad y mínimo privilegio pendientes. DOCKER-001 y DOCKER-003. [Auditoría](auditoria-tecnica.md#docker-e-infraestructura) |
| Pruebas integrales | 01, 03–11 y 18 | Última regresión local con Vitest 94/94, Playwright 18/18 y CP15 aprobada. SOLID, ACID y fallos operativos de Fase 11 comprobados. Escenarios transversales posteriores y aislamiento de la ruta automática de CP15 pendientes. TEST-001 y TEST-002. [Pruebas](pruebas.md#fase-11--manejo-integral-de-excepciones) |
| Documentación reproducible | 00, 01 y 19 | Guía emulada comprobada y auditoría trazable disponible. Reproducción de la entrega final pendiente. |
| Demostración funcional | 00, 01, 06, 18 y 20 | Flujo base verificado en emulador y recorrido SOLID de tres minutos documentado. La demostración integral queda pendiente de ensayo. [Recorrido SOLID](solid.md#recorrido-de-tres-minutos) |
| Defensa de máximo 15 minutos | 20 | Pendiente de verificación. |

Consulta el [registro de la Fase 00](screenshots/fase-00/README.md), la [evidencia de infraestructura de la Fase 01](screenshots/fase-01/verificacion-entorno.txt) y las [pruebas de la Fase 02](pruebas.md#fase-02--regresión-del-módulo-de-tareas).
