# Plan de implementación de SecureTask 2.0

Base de trabajo `c70fa31fd747663b610c0e6e86e613882d4f2224` de [Distribuidas_Autenticacion_Practica](https://github.com/MartinCordero7/Distribuidas_Autenticacion_Practica). Cada fase empieza con autorización expresa. Los resultados académicos se consolidan en la [matriz de cumplimiento](matriz-cumplimiento.md).

| Fase | Objetivo | Criterios de aceptación | Estado | Resultados obtenidos |
| --- | --- | --- | --- | --- |
| 00 · Preparación del entorno | Establecer una línea base reproducible en un entorno independiente. | Verificar commit y remotos, arrancar el emulador con recursos propios, aprobar las pruebas heredadas y revisar los archivos publicables y las evidencias. | Validada localmente. Publicación pendiente de aprobación. | Cuatro servicios saludables, HTTP 200, Vitest 9/9, Playwright 12/12 y CP15 aprobado. [Resultados y capturas](screenshots/fase-00/README.md). |
| 01 · Auditoría técnica | Levantar el estado actual de la arquitectura y las brechas académicas. | Registrar componentes, dependencias, flujos, brechas, riesgos y prioridades con referencias al código. | Pendiente | Por registrar. |
| 02 · Responsabilidad única | Delimitar responsabilidades según sus motivos de cambio. | Mostrar un caso verificable, identificarlo con un comentario en el código y aprobar la regresión aplicable. | Pendiente | Por registrar. |
| 03 · Abierto/cerrado | Facilitar la extensión de un comportamiento existente. | Demostrar una extensión con pruebas y señalar con un comentario dónde se aplica el principio. | Pendiente | Por registrar. |
| 04 · Sustitución de Liskov | Garantizar que las implementaciones respeten su contrato común. | Ejercitar implementaciones intercambiables bajo el mismo contrato y documentar el principio con un comentario en el código. | Pendiente | Por registrar. |
| 05 · Segregación de interfaces | Delimitar interfaces según los consumidores. | Identificar interfaces ajustadas a cada consumidor, documentar el caso con un comentario y verificar a sus llamadores. | Pendiente | Por registrar. |
| 06 · Inversión de dependencias | Orientar las dependencias de las políticas hacia abstracciones. | Demostrar el uso de implementaciones sustituibles, probar la política y señalar el principio con un comentario. | Pendiente | Por registrar. |
| 07 · Atomicidad | Demostrar la unidad de una operación transaccional. | Verificar confirmación en éxito y reversión completa frente a un fallo intermedio. | Pendiente | Por registrar. |
| 08 · Consistencia | Verificar que las operaciones preserven invariantes. | Probar operaciones válidas e inválidas y confrontar el estado resultante con las reglas y restricciones. | Pendiente | Por registrar. |
| 09 · Aislamiento | Demostrar el comportamiento de transacciones concurrentes. | Reproducir un escenario con sesiones concurrentes y verificar el resultado frente al nivel de aislamiento elegido. | Pendiente | Por registrar. |
| 10 · Durabilidad | Verificar la conservación de escrituras confirmadas. | Confirmar una operación y comprobar el mismo resultado tras reiniciar el servicio de datos. | Pendiente | Por registrar. |
| 11 · Manejo de excepciones | Establecer respuestas y recuperación coherentes frente a fallos. | Probar errores esperados e inesperados y verificar el código de respuesta y la protección de datos internos. | Pendiente | Por registrar. |
| 12 · Logs | Registrar eventos relevantes para el diagnóstico. | Demostrar registros estructurados con contexto y revisar que los campos publicados excluyan secretos y datos personales. | Pendiente | Por registrar. |
| 13 · Métricas | Medir el comportamiento operativo de la aplicación. | Generar tráfico, consultar las métricas acordadas y comprobar que reflejan las operaciones ejecutadas. | Pendiente | Por registrar. |
| 14 · Trazas | Seguir solicitudes entre los componentes instrumentados. | Capturar una traza con sus operaciones, duración y estado para una solicitud reproducible. | Pendiente | Por registrar. |
| 15 · Integración de observabilidad | Correlacionar el diagnóstico con logs, métricas y trazas. | Reproducir un escenario y usar las tres señales para explicar su resultado. | Pendiente | Por registrar. |
| 16 · Validación de autenticación | Auditar la autenticación, sesiones, roles y acceso a recursos. | Verificar flujos de identidad, accesos autorizados, rechazos y aislamiento por propietario. | Pendiente | Por registrar. |
| 17 · Docker e infraestructura | Verificar la entrega reproducible de servicios y datos. | Construir desde un checkout limpio, comprobar salud, redes, persistencia y configuración local. | Pendiente | Por registrar. |
| 18 · Pruebas integrales | Validar la aplicación y sus requisitos transversales. | Ejecutar las suites y escenarios académicos, registrar resultados reales y resolver regresiones de entrega. | Pendiente | Por registrar. |
| 19 · Documentación y evidencias | Consolidar las instrucciones y el respaldo de cada requisito. | Reproducir los pasos del README y relacionar cada requisito con evidencia revisada. | Pendiente | Por registrar. |
| 20 · Preparación de la defensa | Preparar la demostración y la exposición técnica. | Ensayar una demostración funcional de hasta 15 minutos con tiempo para explicar las decisiones. | Pendiente | Por registrar. |
| 21 · Auditoría y publicación definitiva | Cerrar la revisión académica y preparar la entrega final. | Revisar matriz, pruebas, secretos, capturas y remoto, obtener aprobación y confirmar el commit publicado. | Pendiente | Por registrar. |
