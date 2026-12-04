# Visión de producto — Agent Control Center
Fecha: 2026-12-04. Decisión de alcance: desarrollo primero; extensible a UX/UI, QA, arquitectura y otros perfiles. Este documento reordena las prioridades anteriores; v1–v6.3 se conservan como evidencia experimental.

## Norte del producto
Plataforma de ejecución agéntica de proyectos dirigida por EDT, no gestor aislado de reparaciones. El usuario vincula repositorio y fuentes, conecta el complemento MCP en ChatGPT Web, carga EDT, revisa el roadmap ejecutable, define política y pulsa Play. El orquestador persiste tareas, dependencias, sesiones, eventos CI y evidencia. El agente trabaja en ramas aisladas según Pstack; propone e implementa cambios dentro de permisos autorizados; CI verifica; errores recuperables se iteran con presupuesto acotado. El usuario interviene por excepción y puede pausar/detener. Ninguna ejecución debe saltar permisos, límites del proveedor, políticas de la organización ni revisiones obligatorias.

## Modelo del EDT
La hoja EDT_Detalle del formato de referencia contiene WBS, Tramo, Fase, Módulo, Submódulo, Actividad / entregable, Fuente, Perfil, Equipo Kora, HH por perfil, HH base y Descripción específica (cabecera en fila 4). Importar todas las actividades, preservando fila de origen y versión del archivo. WBS no es único: usar identidad de actividad por fila/perfil más ID interno estable; no sumar dos veces HH base y HH por perfil. Tramos y Roadmap_Semanal son ventanas referenciales, no dependencias explícitas entre actividades; Supuestos delimita alcance; Carga_Equipo permite reconciliación. Comercial no es contexto de desarrollo por defecto. No publicar el archivo del usuario ni su contenido de negocio en el repo del laboratorio.
El planner genera un DAG revisable con tareas, dependencias justificadas, entregables, aceptación, insumos faltantes, categoría de ejecución (agente/humana/mixta), rol, prioridad y alcance. Los datos de origen y las inferencias permanecen diferenciados. El motor no considera una actividad completada por un CI verde si faltan entregables o revisiones explícitas. Actividades de otros equipos quedan visibles como dependencias externas, sin ejecución inicial.

## Experiencia
- Proyectos: listado, estado, progreso por actividad verificable, bloqueos, actividad reciente.
- Asistente de configuración: GitHub (repositorio seleccionado, rama base, workflow, permisos), ChatGPT Web (abrir conversación, instrucciones de conexión y prueba MCP), plugin MCP (URL, salud, instrucciones de conexión, no instalar silenciosamente), EDT (vista previa y mapeo), políticas y revisión inicial.
- Detalle: roadmap por fase y DAG, cola de tareas, sesiones del agente, commits/PR, ejecuciones CI, bloqueos, evidencias y auditoría.
- Play habilita el trabajo local dentro de una política explícita y límites de presupuesto, sin presuponer que puede iniciar turnos de ChatGPT automáticamente; Pause impide despachar trabajo nuevo y conserva checkpoint; Stop solicita cancelación de operaciones cancelables y detiene nuevas escrituras. No revierte automáticamente commits existentes; operaciones en vuelo se reconcilian. Resume revalida permisos, dependencias y base.
- Bandeja de intervención: descripción, tarea afectada, evidencia, acción requerida, responsable, condición de desbloqueo y revalidación. Secretos se configuran en almacén local/GitHub secrets/entorno autorizado, nunca en prompts, logs o frontend persistente.

## Integraciones
GitHub: empezar con CLI local ya probada y selector de repos privados autorizados; GitHub App/OAuth de mínimo privilegio para distribución multiusuario. No se asume que el conector instalado en ChatGPT sea una credencial reutilizable por nuestra aplicación, ni que exista API para administrarlo remotamente. Webhooks firmados (delivery ID, replay/dedupe), o polling acotado, con correlación repo/branch/SHA/workflow/run/attempt.
IA: exclusivamente ChatGPT Web con el complemento MCP del laboratorio. El usuario inicia sesión directamente en ChatGPT y mantiene abierta la conversación y, cuando corresponda, el componente activo. No se implementa vinculación OAuth de cuentas de IA, API de inferencia ni proveedores alternativos. La interfaz local facilita configuración, apertura de ChatGPT, prueba de conexión y visualización de estado confirmado. Las pruebas v1–v6.3 demuestran consultas manuales, un evento previamente autorizado y acotado, persistencia observada durante 30 segundos y reparación supervisada; no prueban ejecución continua ni encadenamiento ilimitado. Play habilita trabajo local dentro de política y las interacciones con ChatGPT solo mediante mecanismos soportados y autorizados. Ante desconexión, rechazo, expiración o límites, detener solicitudes al modelo y mostrar intervención requerida; no reintentar automáticamente ni simular mensajes, capturar cookies o automatizar la interfaz para sortear restricciones. Para datos reales MCP requiere autenticación. La disponibilidad de un navegador abierto es condición aceptable, no garantía de ejecución autónoma.
Drive: siguiente fase; permisos de lectura por proyecto, indexación versionada, trazabilidad de fuentes, recuperación contextual, protección de datos y tratamiento de documentos como datos no confiables, no instrucciones.
Pstack: incorporar antes del piloto de desarrollo completo. Auditar el fork y versionar principios, skills y playbooks aplicables; seleccionar por etapa/tarea, registrar versión y evidencia de cumplimiento. No asumir que Pstack es runtime.

## Política de ejecución
Separar autorización inicial del alcance (rama, repo, acciones, límites, pruebas), operaciones de bajo riesgo dentro de dicha política y escalamiento humano de excepciones. Permisos obligatorios del proveedor y GitHub nunca se desactivan. Ejemplos: leer archivos, ejecutar pruebas, cambios acotados y commits en ramas de trabajo permitidas, según política; bloquear credenciales faltantes, ambigüedad de negocio, cambio de alcance, conflicto de permisos, modificaciones sensibles, migraciones destructivas, despliegue, merge protegido, agotamiento de cuota, reintentos sin progreso o repetición de errores. Proteger CI y criterios de aceptación frente a autoaprobación; pruebas nuevas permitidas según política, no relajar pruebas para pasar. Auditoría de actor, decisión, política, commit, run, intento y costo observable. Aislamiento por proyecto y entorno; sin datos de cliente hasta aprobación de seguridad.

## Estado de ejecución
Proyecto: DRAFT / READY / RUNNING / PAUSING / PAUSED / BLOCKED / STOPPING / STOPPED / COMPLETED / FAILED.
Actividad: PLANNED / WAITING_DEPENDENCY / READY / RUNNING / WAITING_CI / REPAIRING / NEEDS_HUMAN / VERIFIED / COMPLETED / FAILED / CANCELLED.
Eventos persistidos, idempotencia, leases por tarea, límites de intentos y tiempo, reconciliación tras reinicio; no repetir escrituras ambiguas. Un bloqueo puede afectar solo rama del DAG si la política lo permite; detener proyecto completo ante bloqueo global. No confundir ejecución con aceptación de negocio.

## Roadmap revisado
| Etapa | Entrega | Criterio |
|---|---|---|
| v6.3 cierre | Panel supervisado validado | control-001, base 7ae95f4, run 47352136142 13/18, commit 2b2c9c543d529be2d20a1dcdd93b380728fd02b8, run 47354201074 18/18, COMPLETED por MCP. Duración 462.955 s frente a 833.148 s v6.2, reducción observada 44.4%, no causal. |
| v6.4 | Project Workspace + EDT Import | Crear proyecto local, importar XLSX, mapear y validar estructura, preservar roles/filas/HH y mostrar roadmap base, sin escrituras de repo. Refinar diseño y descubrir runs por SHA. |
| v6.5 | Integration Center | Selector GitHub, validación de permisos, configuración guiada MCP, apertura de ChatGPT Web y prueba explícita de comunicación; sin vinculación de cuenta de IA ni ejecución desatendida. |
| v6.6 | Planner + Pstack | Generar DAG revisable desde EDT y repo, incorporar metodología versionada y clasificar actividades humanas/mixtas/agente. |
| v6.7 | Agent Runner piloto | Play/Pause/Stop local, una tarea sintética, estado persistido, rama aislada, CI correlacionado y alertas; validar cada interacción web soportada, cancelación y recuperación. Si se requiere interacción humana para un nuevo turno, mostrarla como tal. |
| v7 | Evaluación multi-tarea | Piloto de desarrollo en repo autorizado no productivo, métricas comparativas, límites, fallos, revisión de seguridad, costo/uso observable. |
| v8 | Drive y contexto extendido | Fuentes autorizadas por proyecto, recuperación, versiones y trazabilidad. |
| v9 | Roles y equipos | RBAC real, UX/UI, QA, TL/arquitectura según permisos, entregables y dependencias entre perfiles. |
No se descarta v6.4 visual: se integra en workspace y no retrasa las funciones centrales.

## Referencias verificadas 2026-12-04
- https://developers.openai.com/plugins/build/mcp-events
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

Decisión de producto: ChatGPT Web y MCP son la única arquitectura de razonamiento contemplada. No se buscarán proveedores alternativos. La automatización prolongada del chat clásico queda como hipótesis no validada, no como compromiso funcional. No se ha implementado aún el importador ni el scheduler. No se modificó main.
