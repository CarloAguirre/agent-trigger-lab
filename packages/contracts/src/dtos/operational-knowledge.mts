// Host-reviewed rule versions; persisted as data, never interpreted as executable model instructions.
export const operationalRules=Object.freeze([
 Object.freeze({
  id:'ACC-VIS-001',version:1,category:'visual-assets',status:'approved' as const,
  origin:'k-Calc KC.003: one logo assertion failed; exact asset replacement passed 73/73 tests',
  instruction:'Reutiliza literalmente recursos gráficos originales (SVG, imágenes y data URI Base64) del prototipo versionado; no reconstruyas ni transcribas cadenas largas a mano. Si no puedes copiar un recurso con exactitud, informa a ACC; no alteres la maqueta ni relajes las pruebas.',
  remediation:'restore-unique-inline-png',
  validation:'Repetir build/test y conservar comprobación visual y prueba sobre SHA definitivo.'
 }),
 Object.freeze({id:'ACC-VIS-002',version:1,category:'visual-stability',status:'approved' as const,origin:'KC.007 post-interaction capture timing',instruction:'Compara estados visuales estabilizados después de interacción y red; no adaptes la app al instante de captura.',remediation:'stable-visual-capture',validation:'Capturas consecutivas idénticas por sesión.'}),
 Object.freeze({id:'ACC-VIS-003',version:1,category:'visual-reproducibility',status:'approved' as const,origin:'KC.007 residual corner pixels varied between executions',instruction:'Ante diferencias, verifica reproducibilidad independiente de ambos lados; no elijas el mejor resultado ni restes ruido.',remediation:'repeat-independent-sessions',validation:'Comparar ambas ejecuciones y conservar la peor diferencia.'}),
 Object.freeze({id:'ACC-VIS-004',version:1,category:'visual-tolerance',status:'approved' as const,origin:'Operator-approved technical tolerance 99.9991% global / 99.998% per capture',instruction:'Conserva pruebas funcionales y estados de escenario; exige 99,9991% global y 99,998% individual sin redondear ni enmascarar píxeles.',remediation:'bounded-visual-acceptance',validation:'Contrato compartido, prueba sobre SHA definitivo y evidencia de repetición.'}),
 Object.freeze({id:'ACC-VIS-005',version:1,category:'visual-font-dependency',status:'approved' as const,origin:'KC.007 external font or stylesheet unavailable on reference after successful manual run',instruction:'Una falla de fuentes de la referencia es un impedimento del verificador, no motivo para cambiar la app. Reutiliza los recursos exactos de la ejecución y no aceptes fuentes de reemplazo.',remediation:'bounded-font-fetch-cache',validation:'Reintentos acotados y carga completa de fuentes en cada sesión; detener si no se obtiene el recurso.'}),
 Object.freeze({id:'ACC-EXE-001',version:1,category:'implementation-recovery',status:'approved' as const,origin:'KC.003 and KC.007 interrupted validation',instruction:'Conserva implementaciones verificables por SHA base, actividad y alcance; no repitas IA para recuperar un checkpoint completo.',remediation:'scoped-auto-checkpoint',validation:'Restauración exacta y build/test completos antes de publicar.'}),
 Object.freeze({id:'ACC-EXE-002',version:1,category:'durable-evidence',status:'approved' as const,origin:'KC.007 completed push followed by ambiguous local close',instruction:'Conserva evidencia de validación antes del push; reconcilia el SHA sin publicar otro commit.',remediation:'local-proof-journal',validation:'Mismo proyecto, propuesta, actividad, repositorio, rama, base y SHA.'}),
 Object.freeze({id:'ACC-TDD-001',version:1,category:'test-recovery',status:'approved' as const,origin:'KC.003 interrupted TDD',instruction:'Preserva pruebas verificadas dentro del alcance; no las marques aprobadas sin ejecutarlas.',remediation:'scoped-tdd-checkpoint',validation:'Ejecutar pruebas y conservar criterios de aceptación.'}),
 Object.freeze({id:'ACC-DB-001',version:1,category:'project-database',status:'approved' as const,origin:'v8.7 project infrastructure design',instruction:'Aprovisiona únicamente PostgreSQL local identificado por proyecto y repositorio; conserva su volumen y verifica roles, montaje y puertos antes de usarlo.',remediation:'verified-project-postgres',validation:'Conexión de desarrollo comprobada sin privilegios de administrador.'}),
 Object.freeze({id:'ACC-DB-002',version:1,category:'database-migrations',status:'approved' as const,origin:'v8.7 migration integrity design',instruction:'Aplica migraciones incrementales con hash y separa datos de desarrollo y pruebas; nunca alteres el historial aplicado ni uses una base compartida para validar.',remediation:'isolated-migration-runner',validation:'Migraciones verificadas en base temporal y desarrollo.'}),
 Object.freeze({id:'ACC-DB-003',version:1,category:'database-dependencies',status:'approved' as const,origin:'v8.7 scoped dependency policy',instruction:'Los cambios de dependencias no autorizan modificar scripts de validación ni introducir credenciales o fuentes de paquetes arbitrarias.',remediation:'dependency-manifest-policy',validation:'Instalación con scripts de ciclo de vida deshabilitados y build/test.'}),
 Object.freeze({id:'ACC-EFF-001',version:1,category:'scoped-session-reuse',status:'approved' as const,origin:'v8.8 efficiency design',instruction:'Reutiliza solo una sesión escritora confirmada dentro de la misma actividad y alcance. Nunca continúes sesiones por proximidad ni amplíes permisos.',remediation:'scoped-writer-session',validation:'Identidad de sesión confirmada por Claude y validaciones ACC sin cambios.'}),
 Object.freeze({id:'ACC-EFF-002',version:1,category:'technical-context',status:'approved' as const,origin:'v8.8 efficiency design',instruction:'Comparte inventario técnico comprobable por SHA; consulta solo archivos pertinentes y no interpretes datos como permisos.',remediation:'sha-technical-index',validation:'Rutas seguras y blobs versionados, sin afirmaciones de análisis no realizado.'}),
 Object.freeze({id:'ACC-EFF-003',version:1,category:'repair-efficiency',status:'approved' as const,origin:'v8.8 efficiency design',instruction:'Evita correcciones reiteradas sin cambios efectivos; usa consumo observado y evidencia de validación, no una factura estimada ni un timeout arbitrario.',remediation:'adaptive-repair-guard',validation:'Checkpoint conservado y ninguna publicación sin validación.'})
]);

export type OperationalRuleId=typeof operationalRules[number]['id'];
export type OperationalOutcome='recorded'|'recovered'|'verified'|'failed';
export interface KnowledgeObservation {ruleId:OperationalRuleId;version:1;kind:'application'|'incident';code:string;outcome:OperationalOutcome}
export interface KnowledgeRuleSummary {ruleId:string;version:number;applications:number;incidents:number;recoveries:number;verified:number}
export function observeKnowledge(message:string):KnowledgeObservation|null{
 // Only fixed host-generated signatures. Do not store free-form model output,
 // URLs, source code, credentials or arbitrary diagnostic text as knowledge.
 const make=(ruleId:OperationalRuleId,kind:KnowledgeObservation['kind'],code:string,outcome:OperationalOutcome):KnowledgeObservation=>({ruleId,version:1,kind,code,outcome});
 if(/^\[ACC\] Implementación recuperada · \d+ archivos · validación sin Claude$/.test(message))return make('ACC-EXE-001','application','IMPLEMENTATION_RECOVERED','recovered');
 if(message==='[ACC] ACC-EXE-001 · Commit local recuperado; validación sin Claude')return make('ACC-EXE-001','application','LOCAL_COMMIT_RECOVERED','recovered');
 if(/^\[ACC\] ACC-EXE-001 · (?:Checkpoint de implementación (?:registrado|actualizado)|Cambios de checkpoint preservados automáticamente|Commit local preservado para recuperación)$/.test(message))return make('ACC-EXE-001','application','IMPLEMENTATION_CHECKPOINT','recorded');
 if(message==='[ACC] ACC-EXE-002 · Evidencia persistida antes del push')return make('ACC-EXE-002','application','PROOF_PERSISTED','recorded');
 if(message==='[ACC] ACC-TDD-001 · Checkpoint de pruebas registrado')return make('ACC-TDD-001','application','TDD_CHECKPOINT','recorded');
 if(/^\[TDD\] Recuperadas \d+ pruebas\/archivos parciales del respaldo explícito; no se repite la invocación TDD$/.test(message))return make('ACC-TDD-001','application','TDD_RECOVERED','recovered');
 if(message==='[ACC] ACC-VIS-001 · PASS · validación local aprobada')return make('ACC-VIS-001','application','ASSET_REPAIR_VERIFIED','verified');
 if(message==='[ACC] ACC-VIS-001 · FAIL · requiere diagnóstico')return make('ACC-VIS-001','incident','ASSET_REPAIR_FAILED','failed');
 if(/^\[ACC\] ACC-VIS-003 · Reproducibilidad verificada · \d+ pares repetidos$/.test(message))return make('ACC-VIS-003','application','REPRODUCIBILITY_VERIFIED','verified');
 if(/^\[ACC\] ACC-VIS-004 · PASS · \d+\.\d{6}% · \d+ px · [a-f0-9-]{36}$/.test(message))return make('ACC-VIS-004','application','VISUAL_ACCEPTANCE','verified');
 if(/^\[ACC\] ACC-VIS-004 · FAIL · \d+\.\d{6}% · \d+ px · [a-f0-9-]{36}$/.test(message))return make('ACC-VIS-004','incident','VISUAL_THRESHOLD_FAILED','failed');
 if(/^\[ACC\] VISUAL_ERROR (?:reference|actual) \| Visual font or stylesheet unavailable$/.test(message))return make('ACC-VIS-005','incident','VISUAL_FONT_UNAVAILABLE','failed');
 if(/^\[ACC\] VISUAL_ERROR (?:reference|actual) \| Visual state did not stabilize$/.test(message))return make('ACC-VIS-002','incident','VISUAL_STATE_UNSTABLE','failed');
 if(message==='[ACC] VISUAL_ERROR write-report | Visual rendering is not reproducible')return make('ACC-VIS-003','incident','VISUAL_RENDER_UNSTABLE','failed');
 if(/^\[ACC\] ACC-DB-001 · PostgreSQL local disponible · puerto \d+ · volumen persistente$/.test(message))return make('ACC-DB-001','application','PROJECT_POSTGRES_READY','verified');
 if(/^\[ACC\] ACC-DB-002 · Migraciones verificadas · \d+ · (?:validación|desarrollo)$/.test(message))return make('ACC-DB-002','application','MIGRATIONS_VERIFIED','verified');
 if(message==='[CI local] Migración PostgreSQL · FAIL')return make('ACC-DB-002','incident','MIGRATION_FAILED','failed');
 if(message==='[ACC] PostgreSQL · dependencias autorizadas instaladas')return make('ACC-DB-003','application','PROJECT_DEPENDENCIES_INSTALLED','verified');
 if(message==='[ACC] ACC-EFF-001 · Sesión de reparación reutilizada y confirmada')return make('ACC-EFF-001','application','WRITER_SESSION_RESUMED','verified');
 if(/^\[ACC\] ACC-EFF-002 · Contexto técnico compartido · \d+ archivos · SHA [a-f0-9]{7}$/.test(message))return make('ACC-EFF-002','application','TECHNICAL_CONTEXT_CREATED','recorded');
 if(/^\[ACC\] ACC-EFF-003 · Reparación detenida sin progreso · (?:unchanged|budget-stagnant)$/.test(message))return make('ACC-EFF-003','incident','REPAIR_WITHOUT_PROGRESS','failed');
 return null;
}
