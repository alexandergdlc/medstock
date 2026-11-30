# Skills de desarrollo de MedStock

Codex descubre las skills versionadas en `.agents/skills/<nombre>/SKILL.md`.
Usar [Spec Kit](preparacion-spec-kit.md) para pasar del diseño a tareas
trazables. Elegir las skills de esta página según el trabajo y conservar los
requisitos, reglas y criterios de aceptación como referencia del producto.

## Aplicación por fase

| Fase | Skills y herramientas | Evidencia en MedStock |
|---|---|---|
| Diseño de interfaz | `frontend-design` y, si se trabaja en Figma, la integración indicada abajo | Bandeja de Farmacia en escritorio y móvil con cantidades solicitada, autorizada, entregada y pendiente. Revisar carga, vacío, error, entrega parcial y navegación por teclado. |
| Worker de ensayo y API | `workers-development` y `workers-best-practices` | En PL-003 reproducir por HTTP la concurrencia del despacho, el rollback y la recuperación por clave. Adjuntar estado de PostgreSQL antes y después. |
| Persistencia e identidad | `supabase-postgres-best-practices`. Usar `supabase` cuando el trabajo emplee Supabase | Revisar migraciones, restricciones, índices y transacciones. Probar permisos por sede y revocación en el ambiente correspondiente. PostgreSQL sigue como candidato documentado en el [ADR](adr/0001-orientacion-stack-y-entornos.md). |
| Pruebas de interfaz y CI | `playwright-cli` y `gh-fix-ci` | Usar el navegador para revisar el recorrido y obtener capturas o trazas. Versionar los recorridos con `@playwright/test` cuando exista la aplicación y ejecutarlos con GitHub Actions. Para un check fallido, consultar su ejecución y el fragmento de log relevante. |
| Preproducción y producción | `wrangler` o `cf-cli` según el proyecto, con `workers-best-practices` | Confirmar destino, bindings y migración del entorno. Registrar versión, comprobación de humo y procedimiento de reversión según el [diseño de entornos](entornos-identidad-2026-11.md). |

En un proyecto con `wrangler.jsonc`, `wrangler.json` o `wrangler.toml`, usar
`wrangler` para su configuración y comandos. Con `cloudflare.config.ts`, usar
`cf-cli`. Para un proyecto nuevo, seguir la guía de Cloudflare y documentar el CLI
elegido. Usar los scripts y las versiones fijadas por el proyecto cuando estén
disponibles.

Para trabajar desde un diseño de Figma, usar la integración de Figma y las skills
de referencia [`figma-use`](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/figma-use),
[`figma-generate-design`](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/figma-generate-design)
y [`figma-implement-design`](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/figma-implement-design).
Sus archivos de licencia remiten a los [términos de Figma](https://www.figma.com/legal/developer-terms/).
MedStock registra sus enlaces y utiliza la integración para acceder a ellas.

El despliegue requiere que el trabajo incluya el ambiente de destino. Usar
credenciales separadas por ambiente y datos sintéticos para el ensayo. Antes de
promover una versión a producción, identificar qué migraciones ejecuta, cómo
comprobar el flujo y cómo revertir el despliegue con datos compatibles.

## Fuentes y licencias de las copias del repositorio

Los archivos conservan el contenido de los commits de origen. Actualizar cada
grupo en un PR con el nuevo commit, su licencia y la revisión de referencias y
recursos auxiliares. Estas licencias corresponden a los materiales importados.

| Fuente fijada | Skills importadas | Licencia |
|---|---|---|
| [Anthropic `e4bb5d9`](https://github.com/anthropics/skills/tree/e4bb5d960d87126ff3b3a8af1a104b7db67560ba/skills/frontend-design) | `frontend-design` | [Apache-2.0](../.agents/skills/frontend-design/LICENSE.txt) |
| [Cloudflare `ff191de`](https://github.com/cloudflare/skills/tree/ff191de7d903788eceaf516a514ae7d3b56b924a/skills) | `workers-development`, `workers-best-practices`, `wrangler`, `cf-cli` | [Apache-2.0](../.agents/third-party-licenses/cloudflare-skills.txt) |
| [Supabase `c9be0e9`](https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills) | `supabase-postgres-best-practices`, `supabase` | [MIT](../.agents/third-party-licenses/supabase-agent-skills.txt) |
| [Microsoft `dc5f4d5`](https://github.com/microsoft/playwright-cli/tree/dc5f4d5616ab5a28ded12fd7101a4d49bd59a820/skills/playwright-cli) | `playwright-cli` | [Apache-2.0](../.agents/third-party-licenses/microsoft-playwright-cli.txt) |
| [OpenAI `49f948f`](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/gh-fix-ci) | `gh-fix-ci` | [Apache-2.0](../.agents/skills/gh-fix-ci/LICENSE.txt) |
