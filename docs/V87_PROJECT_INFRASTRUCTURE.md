# ACC v8.7 — PostgreSQL local de proyecto

## Autorización
Perfil opt-in en Integraciones / Entorno agéntico, disponible solo para Claude Code. Play fija la selección con la propuesta y el estado persistido del runner. No se permite cambiarla al recuperar una actividad. Los proyectos sin este perfil mantienen el comportamiento anterior. El agente no recibe Bash, PowerShell, Docker, credenciales ni terminal.

## Aprovisionamiento
ACC utiliza el contexto Docker local (socket Unix o named pipe), la imagen postgres:16 y nombres acc-pg-<projectId> y acc-pg-data-<projectId>. Verifica etiquetas de proyecto/repositorio, volumen local, puertos publicados solo en loopback, contenedor sin modo privilegiado y montaje esperado. La imagen se obtiene si falta (tag de versión mayor, no digest inmutable). Una base acc_app y su rol no superusuario quedan en el volumen; las credenciales se generan localmente y no se imprimen. Docker y el host local son la frontera de confianza: esto no es un sandbox para código de repositorios no confiables ni una instalación de producción.

## Contrato de desarrollo
El perfil proporciona infraestructura disponible; no convierte PostgreSQL en un requisito funcional. Si el proyecto usa PostgreSQL, el backend usa DATABASE_URL; sin archivos .env generados, sin credenciales en Git, sin synchronize. Cuando se requieran cambios de esquema, SQL incremental en apps/api/src/migrations/0001_init.sql, 0002_*.sql, etc. SQL transaccional sin metacomandos psql, barra invertida ni control explícito de transacción. Hash SHA-256 de contenido normalizado LF; historial append-only. Opcional apps/api/src/seed.sql para datos sintéticos de prueba. No se ejecuta seed sobre la base persistente. Si se requieren datos de referencia persistentes, usar una migración revisada. No ejecutar scripts Docker Compose del repositorio.

La autorización amplía únicamente los manifests existentes y el lockfile existente identificados en el inventario; no workflows ni .env. En manifests existentes solo cambian dependencies/devDependencies; versiones nuevas exactas del registro, no URLs ni scripts. Si hay lockfile, ACC lo genera dentro del alcance y ejecuta npm ci; si no hay, npm install --package-lock=false. La EDT debe autorizar las rutas correspondientes. No añade archivos de infraestructura no autorizados.

## Validación
Antes de npm test se crea una base temporal con rol no administrador propio, se aplican migraciones y seed; se pasa DATABASE_URL/TEST_DATABASE_URL al proceso de pruebas. Antes de la comparación visual se crea otra base temporal, las variables no se envían a Vite ni Chromium. La base de desarrollo no se comparte con pruebas. Build, test, visual (si aplica) y pruebas sobre el SHA definitivo siguen siendo obligatorios. Después de la validación del SHA se aplican migraciones a la base de desarrollo y se guarda evidencia estructurada sin credenciales antes del push. El servidor exige evidencia de disponibilidad y validación PostgreSQL si el perfil está habilitado, pero acepta un inventario de cero migraciones incluso en la última actividad. No se crean tablas de negocio ni pruebas de persistencia sin necesidad funcional. Una EDT que sí exige persistencia debe verificar ese comportamiento mediante sus criterios de aceptación; aprovisionar PostgreSQL por sí solo no demuestra persistencia de negocio.

Se conserva el volumen entre actividades y reinicios. Las bases temporales creadas por cada invocación se eliminan únicamente si la autorización sigue vigente; tras interrupciones pueden quedar conservadas para revisión (máximo 20). No se elimina automáticamente una base persistente, un volumen existente, ni un contenedor ajeno. No se conectan bases externas o de producción. Las migraciones de desarrollo se aplican antes del push: un fallo de publicación conserva ese estado local; recuperación de commit y registro de migraciones permiten reintento exacto, no rollback destructivo. La administración de limpieza de huérfanos y motores adicionales queda fuera de este incremento.

## Arrancar la app validada
Desde la raíz del repositorio objetivo, con rama experiment/project-<id> y árbol limpio:
`node <ruta-ACC>/scripts/project-db-dev.mjs`
El comando explícito del operador verifica el binding existente, arranca el contenedor si estaba detenido e inyecta el entorno solamente al dev:api. No imprime la cadena de conexión ni aplica migraciones nuevas. En otra terminal del proyecto: npm run dev:web. Usar las rutas/puertos del proyecto.

## Aprendizaje operativo
ACC-DB-001, ACC-DB-002 y ACC-DB-003 se incorporan al catálogo versionado existente y clasifican únicamente eventos del host. No persisten secretos ni texto SQL en las métricas.

## Validación
npm run build, npm test. CI Linux ejecuta prueba real Docker: rol sin privilegios, seed temporal, persistencia al reabrir y aislamiento. Para exigirla localmente: ACC_REQUIRE_PROJECT_DB_TESTS=1 (PowerShell: $env:ACC_REQUIRE_PROJECT_DB_TESTS='1'). No hay nueva migración del PostgreSQL de ACC. Los cambios del perfil se almacenan en el estado existente. La siguiente prueba Windows con Claude y EDT completa no está incluida en el desarrollo de esta versión.
