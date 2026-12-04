# Agent Trigger Lab — registro de investigación y roadmap
Fecha de corte: 2026-12-04. Estado: v6.1 validada de extremo a extremo en laboratorio supervisado.

## Objetivo y límites
Investigar una arquitectura donde un orquestador determinista local gestione tareas, evidencia, estados, autorización, Git y QA; el modelo aporte razonamiento cuando sea necesario. Pstack es una biblioteca de metodología (skills, playbooks, principios), no un runtime agéntico; su integración es posterior. El experimento emplea ChatGPT Plus en chat clásico con un MCP personalizado registrado por el usuario, GitHub privado y GitHub CLI autenticado localmente. No se emplearon scraping, credenciales de inferencia ni evasión de controles. Los experimentos de eventos se limitaron a una solicitud por autorización, con plazo y detención ante rechazo. Los resultados no constituyen garantía de soporte comercial, disponibilidad en otros planes, automatización desatendida, ahorro de cuota o permiso para eludir límites. MCP Events documentado para otras superficies no se considera probado aquí.

## Registro experimental
| Versión | Hipótesis comprobada | Evidencia | Límite |
|---|---|---|---|
| v1 | Render mínimo MCP Apps | Handshake ui/initialize e initialized; widget visible | No prueba mensajería |
| v2 | Mensaje por clic explícito | ACK-MCP-V2 visible en chat | Una solicitud; se resolvió caché al actualizar plugin/chat |
| v3 | Evento nuevo FAIL después de autorización | ACK-MCP-V3 858c4ad7-5717-4efa-bd8e-9016b23ca5d2 | Ventana de 60 s, sondeo 5 s, sin segundo clic; no segundo plano |
| v4 | Persistencia después de nuevo turno | run 680c4448-760a-4380-a05b-6b8582d6ffbe; consultas 5/15/30 s | Solo 30 s con interfaz activa; commit 0173dff |
| v5 | Evidencia real de GitHub Actions a ChatGPT | run 47335592412, commit 8a6a86e, logVerified true, ACK-CI-V5 47335592412 | HTTP 500 sintético deliberado; una solicitud autorizada, sin escritura |
| v6 | Reparación funcional supervisada | run 47337814282 (14/18), commit f55ed81, run 47338448026 (18/18) | GitHub connector gestionó operaciones |
| v6.1 | Orquestador local gestiona rectificación | rama experiment/v61-live-fixture, run 47340230143 (14/18), commit 74ffb327ba9af2ab00c7a68d2f591aa40eff2b55, run 47344638910 (18/18); estado COMPLETED leído por MCP | Propuesta prepermitida, comandos manuales, un fixture |

### Evidencia v6.1
- Orquestador: rama experiment/v61-orchestrator, commit 0ab488608461922066c7eba2625c9c62156293ab; CI 47340752403, pruebas locales 18/18.
- Base del defecto: 9b0f4a8dcc4751322af3008b3e36d1988d50d675.
- Propuesta: calcular precio final tras descuento con redondeo entero; digest 4bf272a953edcbf4fe4dcbaf283c8fe116c5a6f0753467dece1fd1e8e0d32c49.
- Casos antes/después (esperado): estándar 2000/8000 (8000), descuento cero 0/10000 (10000), descuento total 10000/0 (0), redondeo 150/849 (849), subtotal cero 0/0 (0).
- No se cambiaron pruebas funcionales ni main. En la rama del orquestador se actualizó una prueba de inventario MCP de 8 a 9 herramientas y se añadieron validaciones de solo lectura y rechazo de escrituras; el primer CI de esa rama falló por el inventario anterior y el siguiente pasó.
- Evidencias de CI: https://github.com/CarloAguirre/agent-trigger-lab/actions/runs/47340230143 y https://github.com/CarloAguirre/agent-trigger-lab/actions/runs/47344638910.
- Estado persistido en disco, leído por get_repair_v61; no se usó el conector GitHub para aplicar/verificar la reparación v6.1. La aprobación y los comandos fueron manuales.

## Arquitectura y operación
GitHub Actions -> artifact/logs -> CLI local gh -> normalización/correlación -> estado persistente -> MCP de solo lectura -> ChatGPT (consulta manual) -> propuesta revisada -> autorización por digest -> commit en rama experimental -> CI -> verificación -> COMPLETED. El puerto 8787 expone únicamente datos sintéticos; 8788 administrativo nunca se publica. El túnel usa un dominio ngrok estable; el servidor debe reiniciarse tras cambiar de rama y se actualizan las herramientas del plugin. Si el host bloquea una acción, se detiene. No exponer código de clientes ni secretos en un MCP sin autenticación.

Máquina v6.1: WAITING_CI -> FAILURE_DETECTED -> ANALYSIS_REQUESTED -> AWAITING_APPROVAL -> APPLYING -> PATCH_APPLIED -> VERIFYING -> COMPLETED; STOPPED ante error de publicación. Se valida commit base, alcance del diff, digest, run ID, intento, rama, workflow, evidencia y resultados. La expresión correctiva se preconoce: no demuestra reparación genérica ni capacidad de generalización del modelo.

## Roadmap y criterios de aceptación
| Etapa | Estado al corte | Criterio |
|---|---|---|
| v1–v6.1 | Validado en alcance descrito | Evidencias anteriores |
| v6.2 | Pendiente al corte | Manifiesto por tarea, evidencia estructurada, contexto local, propuesta multiarchivo no predeterminada, diff íntegro autorizado, publicación atómica en rama de laboratorio, CI correlacionado y auditoría; pruebas de rechazo |
| v6.3 | Pendiente | Panel de revisión/consentimiento y estado, autenticación, mínimo privilegio, cancelación; no escritura pública |
| v7 | Pendiente | Medir tiempo humano, llamadas al modelo, tiempo de CI, latencia, costo observable y tasa de éxito frente al flujo manual; no inferir cuota si no es visible |
| v8 | Pendiente | Integrar skills/playbooks/principios de Pstack como insumos versionados y evaluables; medir calidad frente a baseline |
| Producción | No aprobada | Soporte oficial del modo de uso, seguridad, aislamiento, permisos, observabilidad y aprobación organizacional |

## Riesgos y decisiones
No confundir aceptación de un mensaje MCP con generación de respuesta: verificar ACK. No confundir éxito del pipeline de pruebas con seguridad productiva. No probar contra repositorios de clientes. Separar propuesta y ejecución; rechazar cambios en tests, configuración CI, secretos, dependencias o rutas fuera de alcance. No publicar automáticamente ni reintentar escrituras ambiguas; reconciliar manualmente. Para trabajo asíncrono usar mecanismos oficialmente soportados, no asumir que chat clásico constituye un runtime desatendido. El laboratorio documenta un comportamiento observado en esta cuenta y sesión, no una característica contractual.

## Fuentes internas
README histórico; src/server.mjs; src/ci-report.mjs; scripts/watch-ci.mjs; src/repair-v61.mjs; scripts/repair-v61.mjs; test/repair-v61.test.mjs; logs y ACK de la conversación del laboratorio. Las afirmaciones sobre Pstack se basan en la evaluación previa del fork, no en una nueva auditoría de su HEAD.

## Actualización: v6.2 validada (2026-12-04)
- Motor: experiment/v62-orchestrator, cfd5f2e1f8d3528f6d628e3edff89eb2bd8f21cb; CI 47347618769 (23/23).
- Tarea checkout-001: manifiesto declarativo, dos fuentes, seis criterios, 18 pruebas totales. Base 7ae95f49c766b24ec2da4233578987f8d67fc172, run 47347081815 (13 PASS, 5 FAIL).
- Propuesta no predeterminada en el motor: invertir condición de envío, cambiar tasa 10% a 19%; aprobación digest 7028492f68bd987b8b8249027b0513697d92bd2ce900e15cbe25d213295712da.
- Commit único a25112f52d1c793250c59d2d9729aab60de7881d, run 47349590755 (18 PASS, 0 FAIL). Estado COMPLETED confirmado por CLI y get_repair_v62 vía MCP. No se modificaron tests funcionales ni main.
- Auditoría UTC: inicio 13:53:08.096, fallo 13:53:20.937, contexto 13:55:10.901, propuesta 13:57:35.700, aplicación 14:01:24.974–14:01:32.736, verificación 14:06:54.558–14:07:01.244. Total 833.148 s; intervalos delimitados collect 12.841 s, apply 7.762 s, verify 6.686 s, suma 27.289 s. Otros intervalos mezclan interacción, CI y espera; no son mediciones de inferencia ni ahorro de cuota.
- Alcance: repositorio/ramas de laboratorio, hasta cinco reemplazos de fuentes existentes, contexto compartido manualmente y autorización explícita. No generalización productiva.
- Roadmap vigente: v6.2 VALIDADA en ese alcance; v6.3 panel local autenticado con lectura, revisión y acciones supervisadas; v7 medición comparativa; v8 Pstack. El registro anterior se conserva como fotografía histórica.

## Actualización: v6.3 validada
Tarea control-001, rama experiment/v62-control-fixture, run inicial 47352136142 (13/18), commit correctivo 2b2c9c543d529be2d20a1dcdd93b380728fd02b8, run final 47354201074 (18/18), COMPLETED mediante UI y lectura MCP. Creación, evidencia, contexto, propuesta, aprobación y verificación se ejecutaron desde panel; contexto y propuesta intercambiados manualmente. CI del panel 47352372265 (25/25). Duración 462.955 s frente a 833.148 s de v6.2; reducción observada 44.4%, no causal. El conector GitHub se usó para identificar el run correctivo. No se ha demostrado autonomía prolongada.
El alcance acordado ahora es ChatGPT Web + MCP exclusivamente; ver PRODUCT-VISION.md. La v6.4 inicia workspace e importación EDT, sin ejecución de actividades.
