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

### Extensión del roadmap — equipos paralelos y continuidad de contexto (2026-12-04)
Decisión de producto: el EDT define equipos y perfiles. El objetivo no es una conversación de 100 actividades, sino agentes de distintos miembros trabajando simultáneamente sobre actividades listas del DAG, cada uno con contexto y rama de trabajo aislados. El runner v7 sigue siendo secuencial y de una sesión activa por instancia; lo siguiente es trabajo pendiente, no una capacidad validada.

| Prioridad propuesta | Entrega | Criterio de aceptación |
|---|---|---|
| P1 | Sesión inicial simplificada desde Play | Distinguir disponibilidad MCP, solicitud preparada y sesión autorizada. Investigar si una herramienta de planificación puede devolver el panel de ejecución y si un panel ya abierto puede iniciar el flujo mediante una acción soportada del usuario. Desde el dashboard, abrir conversación asociada y facilitar autorización sin pasos redundantes. No asumir que una URL de chat, una notificación MCP o una llamada al servidor pueden iniciar un turno o montar UI en un chat clásico. Respetar confirmaciones del host. |
| P1 | Observabilidad de contexto por agente | Medir bytes, tokens estimados de entradas/salidas observables, turnos despachados, archivos/logs entregados y antigüedad de sesión. Diferenciar estimación de medición exacta: MCP no expone el contexto interno completo ni el presupuesto restante del chat clásico. Umbrales configurables y alertas, sin prometer precisión. |
| P1 | Checkpoint y handoff | Persistir actividad, rol, dependencias, alcance autorizado, rama, SHA, decisiones, CI, impedimentos y trabajo pendiente. Probar reanudación en nueva conversación o bifurcación de chat iniciada por el usuario; comparar calidad, latencia y contexto observable. No transferir credenciales. Reconciliar escrituras en vuelo, revocar la sesión anterior y autorizar la nueva sin repetir commits. No confundir rama de conversación con rama Git; una nueva conversación puede mantener la rama Git. |
| P2 | Scheduler multiagente y equipos en tiempo real | DAG global, asignaciones por miembro/rol/equipo del EDT, colas de trabajo, capacidad, leases de actividad, permisos y exclusión de rutas incompatibles. Sesiones aisladas y estados/alertas por agente; pausa por rama del DAG o global. Probar al menos dos miembros con agentes y conversaciones distintas, tareas independientes concurrentes y una dependencia cruzada que se libera solo al integrar cambios verificados. |
| P2 | Integración de ramas y verificación conjunta | Ramas por unidad de trabajo/agente según política, PR hacia rama de integración protegida, revisión de conflictos, CI sobre el resultado combinado, trazabilidad de commits y aceptación humana cuando corresponda. Un CI verde aislado no libera dependencias que necesitan código integrado. No fusionar main automáticamente ni eliminar revisiones obligatorias. |
| P2 | Panel de control MCP opcional | Reutilizar componentes React para supervisión ligera dentro de ChatGPT; datos de UI por canal exclusivo del componente y contexto mínimo para el modelo. Mantener el dashboard web como espacio de administración. Probar montaje, desmontaje y pérdida de sesión. |

Validación de la activación: la UI del MCP se renderiza cuando el host invoca la herramienta asociada y recibe su recurso (https://developers.openai.com/plugins/build/app-quickstart). Play externo por sí solo prepara trabajo y ticket; no existe en la arquitectura actual un mecanismo documentado para forzar una invocación en un chat clásico. Evaluar como alternativa independiente MCP Events para sesiones Work/dots con suscripción explícita y controles del host (https://developers.openai.com/plugins/build/mcp-events), sin cambiar el foco ChatGPT Web ni asumir disponibilidad o equivalencia con el chat clásico. Evitar manipular la interfaz, sesiones o límites del proveedor.


## Referencias verificadas 2026-12-04
- https://developers.openai.com/plugins/build/mcp-events
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

Decisión histórica: ChatGPT y MCP son la arquitectura de razonamiento contemplada. No se buscarán proveedores alternativos. La automatización prolongada del chat clásico queda como hipótesis no validada, no como compromiso funcional. Nota histórica: al redactar la visión original todavía no se habían implementado el importador ni el scheduler. El importador y el runner secuencial v7 ya existen; scheduler multiagente, monitor de contexto y handoff siguen pendientes. No se modificó main.


## Decisión Desktop-first — v7.2.2
Conversation Panels en ChatGPT Desktop se ha validado manualmente para apertura lateral, envío de un ACK y conservación del estado durante ese turno. La persistencia durante múltiples actividades reales todavía debe validarse. ChatGPT Desktop es la superficie de ejecución prioritaria; Agent Control Center Web sigue siendo el dashboard de administración. El soporte del chat web clásico se conserva como compatibilidad, oculto por defecto detrás del flag de frontend agent-feature-chatgpt-web. Se pausa su evolución; no se eliminan endpoints, datos, herramientas MCP ni soporte de pilotos anteriores. El flag es únicamente de presentación, no un mecanismo de seguridad.

Prioridad inmediata v7.3: sesión integrada Desktop sin transporte recurrente de códigos. Diseñar primero una asociación autenticada y revocable entre panel y proyecto, con un alcance explícito, protección frente a otras conversaciones, caducidad y reconciliación de operaciones en vuelo. Después unificar Play y consentimiento dentro de la superficie autorizada (o confirmar que el host admite el inicio desde el dashboard externo). No exponer un endpoint de reclamación de actividades sin credencial ni usar el proyecto único pendiente como autorización. Mantener las confirmaciones obligatorias de ChatGPT/GitHub. Hasta validar este reemplazo, el código de ejecución existente sigue siendo necesario también en Desktop; no ocultarlo sin alternativa funcional. La planificación inicial por prompt MCP sigue operativa. El scheduler multiagente, handoff efectivo y workspace React integrado se mantienen en el roadmap.

## Prioridad alta posterior a v8.0 — ACC Local Execution & Integration (2026-12-05)

**Objetivo de producto:** eliminar al desarrollador como intermediario manual entre ChatGPT, ACC, GitHub Actions y su editor. Entregar cambios validados al entorno de desarrollo y a ramas de integración/QA, sin repetir comprobaciones equivalentes ni debilitar las aprobaciones obligatorias. La decisión es priorizar esta integración tras v8.0 y antes de la ejecución multiagente; no iniciar su implementación durante la refactorización actual. Las versiones menores concretas se definirán al ordenar las dependencias del roadmap existente (EDT jerárquica, Workspace, autorización y handoff).

### Arquitectura propuesta, aún no implementada
- ACC Core conserva la autoridad sobre DAG, políticas, trabajos, leases, resultados, checkpoints y decisiones de avance.
- `apps/local-runner`: ejecutor independiente del editor, con identidad vinculada explícitamente al usuario, equipo, proyecto y repositorio local. Consulta trabajos autenticados (polling inicial, WebSocket opcional), heartbeat, cancelación, caducidad, idempotencia y resultados persistidos. No recibe órdenes de shell arbitrarias del modelo.
- `apps/vscode-extension`: ACC Connector distribuido inicialmente como VSIX; registra la configuración MCP mediante APIs soportadas del editor, permite emparejamiento/revocación explícitos, muestra estado, diffs, terminal y resultados. Probar Workspace Trust y consentimiento. Instalar MCP por sí solo no garantiza que un cliente ejecute comandos al recibir notificaciones; el ejecutor local será el consumidor de trabajos autorizado.
- MCP mantiene el canal de contexto/acciones del agente y la entrega de resultados acotados; no es un túnel de filesystem/terminal sin restricciones. ChatGPT sigue siendo el mecanismo de razonamiento existente; no se presupone acceso a sus conversaciones privadas, turnos automáticos, capacidades de otros hosts ni proveedores nuevos. Cuando el host no admita una solicitud de diagnóstico, registrar intervención pendiente.
- VS Code como primer host. Cursor y Copilot Plus (CarloAguirre/copilot-plus) son alternativas futuras de interfaz, no dependencias del MVP. Reutilizar capacidades de edición, Git, diff y terminal existentes en vez de desarrollar un IDE completo.

### Secuencia y puertas de calidad
1. Agente propone cambios dentro del alcance revisado, en rama aislada. ACC correlaciona proyecto, actividad, plan, repositorio, rama, SHA base y commit.
2. CI remoto obligatorio: build, typecheck, tests unitarios/integración, PostgreSQL desechable y seguridad. Evolucionar instalación reproducible, matriz Windows/Linux, reportes estructurados y artefactos vinculados al SHA/run/attempt; no considerar un artefacto o CI ajeno como evidencia. Para el producto futuro, no promover candidatos al entorno del usuario antes de CI verde.
3. ACC emite trabajo local solo para un candidato verificado. El ejecutor obtiene el SHA exacto en worktree aislado, verifica base y cambios locales, ejecuta perfil de validación preaprobado y reporta exit code, duración, entorno y resultados reales. No reset, merge, force push o modificación del checkout activo sin autorización. Worktree no es sandbox: restringir procesos, red, filesystem, secretos y recursos según riesgo; no ejecutar scripts no confiables con credenciales del usuario.
4. Separar validaciones independientes del entorno (CI) de smoke tests, configuración, dependencias y servicios locales. Reutilizar evidencia solo si coincide SHA, perfil de comprobaciones, dependencias y entorno relevante. No exigir repetir toda la suite local si CI ya cubrió la misma comprobación; el usuario no copia logs ni ejecuta comandos manualmente por defecto.
5. Resultado local negativo: ACC clasifica código/configuración/infraestructura, conserva evidencia sanitizada, detiene o solicita diagnóstico según política. Reparaciones acotadas, mismo alcance, presupuesto de intentos, no modificar pruebas para aprobar ni reenviar secretos/logs sin filtrar. Todo nuevo commit invalida la evidencia anterior y vuelve a CI. Stop revoca trabajos y reconcilia operaciones en vuelo; no promete revertir cambios externos ya ejecutados.
6. Resultado local positivo: habilitar integración DEV según consentimiento, revisión de diff y checkpoint. Para QA, PR hacia rama protegida y CI del resultado combinado/merge candidate; conservar aprobaciones, conflictos y aceptación funcional. No push directo a QA/main ni despliegue automático por CI verde. Restaurar cambios no publicados en workspace aislado o mediante revert auditable para cambios publicados, sin reescribir historial.

### Hitos y criterio de aceptación
| Hito | Entrega | Aceptación mínima |
|---|---|---|
| L0 — CI gate de desarrollo | Exigir CI verde antes de la integración automatizada de candidatos; diagnósticos y reportes | Fallo de compilación bloquea integración; SHA comprobado; no pedir suite local redundante |
| L1 — Local Runner PoC | Emparejamiento, trabajos autorizados, checkout aislado, un perfil de validación | Repo sintético, SHA exacto, resultados reales, checkout activo intacto, revocación y timeout |
| L2 — ACC Connector VS Code | VSIX, configuración MCP, estado de trabajo, consola y diff | Instalar/vincular explícitamente, recibir trabajo, visualizar cambios y Stop desde editor |
| L3 — Feedback y reparación | Persistencia de evidencia local, clasificación y canal de diagnóstico | Fallo controlado llega a ACC; ChatGPT recibe contexto solo mediante sesión/autorización soportada; nuevo candidato se verifica de nuevo |
| L4 — Promoción DEV/QA | Checkpoints, aceptación, PR y checks del código integrado | CI + validación local + política/aceptación; PR protegido, validación del resultado combinado; no liberar dependencias prematuramente |

Los hitos L1–L4 son propuestas, no capacidades ya validadas. L0–L4 describen el comportamiento futuro del producto. Durante v8.0 se mantiene el proceso colaborativo actual: publicar incrementos en la rama aislada, comunicar el SHA y el estado observado de CI, entregar comandos de integración local y recibir resultados del usuario. No se obliga al usuario a consultar periódicamente si el CI terminó ni se cambia el workflow actual. Mantener documentación, revisión humana y pruebas de seguridad como condiciones de avance.

### Cierre de la base backend v8.0 — 2026-12-06

La base nativa local NestJS/PostgreSQL se considera completa para el alcance de la refactorización, con evidencia de 154/154 pruebas locales y Linux CI 47654551440, auditoría 3 full / 0 runtime y deuda explícita en [V8_BACKEND_CLOSURE.md](V8_BACKEND_CLOSURE.md). No equivale a completar v8.0, retirar todo JavaScript, validar ejecución distribuida ni desplegar. Siguiente: migración React TSX incremental (49), después MCP y contratos compartidos restantes, aceptación integrada de v8.0 y luego ACC Local Execution & Integration L0–L4 antes de multiagente. Se conserva el workflow colaborativo vigente, las autorizaciones humanas, la rama aislada y los controles CI.

### Fundación frontend v8.0 — candidato de cierre

La migración de los 15 módulos funcionales originales a TS/TSX se implementó hasta el incremento 57 en la rama aislada. Ver [V8_FRONTEND_CLOSURE.md](V8_FRONTEND_CLOSURE.md) para evidencia, límites y deuda. Pendiente validación local integral del bloque y aceptación interactiva Desktop; la etapa siguiente es MCP y contratos compartidos. El usuario solicita agrupar incrementos cuando sea viable, mantener commits independientes y entregar una única integración local al finalizar el bloque. No sustituye las aprobaciones humanas del producto ni amplía su autoridad.

### Arquitectura modular frontend — bloque 59–64

Se incorporaron módulos por dominio, hooks, servicios, proyecciones y componentes reales, con guardas recursivas de arquitectura y aislamiento del workspace de Desktop. Ver [V8_FRONTEND_MODULES.md](V8_FRONTEND_MODULES.md). Pendiente validación acumulada del bloque. Siguiente: MCP y contratos restantes; después aceptación integrada v8.0 y ACC Local Execution & Integration.

### Fundación MCP v8.0 — arquitectura nativa

El bloque 65–70 separa el servidor MCP en módulos estrictos TypeScript y conserva la autoridad y los contratos históricos. Ver [V8_MCP_FOUNDATION.md](V8_MCP_FOUNDATION.md). La validación acumulada precede a la consolidación de contratos compartidos y aceptación integral; no implica aprobación de un piloto real ni de la futura ejecución local.

### Candidato integrado de fundación v8.0

Se completó la implementación prevista de NestJS/PostgreSQL, React TSX modular, MCP TypeScript modular y contratos compilados. Ver [V8_INTEGRATED_ACCEPTANCE.md](V8_INTEGRATED_ACCEPTANCE.md). Pendiente validación acumulada final y aceptación interactiva real. No equivale a autorización para producción o ejecución autónoma; después de aceptación sigue ACC Local Execution & Integration.

### Evidencia automatizada integrada v8.0

Incremento 73: CI Linux 47664905585 y pruebas Windows reportadas por el usuario, ambos 183/183 sin omisiones, auditoría 3 full / 0 runtime. La base técnica prevista se valida mediante gates automatizados; queda aceptación interactiva Web/Desktop y reinicio local antes del cierre formal. Ver V8_INTEGRATED_ACCEPTANCE.md. No iniciar ejecución real ni ampliar permisos por este resultado.

### v8.1 — One-Play workspace

Priorizar la vinculación y ejecución con un solo Play antes del Local Runner. Ver [V81_UNIFIED_WORKSPACE.md](V81_UNIFIED_WORKSPACE.md). Mantener alcance explícito, decisiones y excepciones humanas, CI y revocación. Desarrollo aislado en feature/v8.1-unified-workspace.

### v8.2 — Local CD and VS Code candidate
See [V82_LOCAL_CD.md](V82_LOCAL_CD.md). The opt-in local gate is part of the existing general runner and requires CI-approved SHA and structured local evidence before next dispatch. Local-only VS Code connector runs a fixed npm profile in detached worktrees. No change to main, historical authorization, external QA or deployment. Automated and real host acceptance are distinct. Start with a trusted synthetic repository; local worktrees are not a security sandbox. The zero-dependency extension is initially CommonJS, not part of the existing TypeScript workspace; native editor typing and stronger isolation are future hardening items.

### v9 — Multi-Agent & Multi-Provider Orchestration
Roadmap agreed: [V9_MULTI_AGENT.md](V9_MULTI_AGENT.md). Start with two independent ChatGPT sessions, DAG and exact path reservations, isolated PRs into a protected integration branch, combined CI/CD, then test Claude as a second provider. Keep deterministic orchestration and human acceptance outside the model. Develop in feature/v9-multi-agent; v8.2 remains unchanged.
