# platform-docs

Sitio de documentación de la plataforma DevSecOps, hecho con [Docusaurus](https://docusaurus.io) 3.10 y publicado en GitHub Pages.

## Qué contiene

| Carpeta | Contenido | Fuente de verdad |
|---|---|---|
| `docs/index.mdx`, `docs/estado.mdx` | Panel de inicio (herramientas, progreso, frentes, novedades, clústeres) y tablero de estado | Este repo (`src/data/estado.json` con `progreso` y `frentes`, `src/data/novedades.json`, `src/data/tool-versions.json`, `src/data/values-stats.json`) |
| `docs/apps/` | Guía de values del chart `microservice-base` para desarrolladores | Este repo. `referencia.md` se genera en cada build desde `values.schema.json` (`scripts/chart-values.mjs`, descripciones en `src/data/values-docs.json`); no se versiona |
| `docs/empezar/` | Visión general, puesta en marcha y diagramas | Este repo |
| `docs/herramientas/` | Modelo de operación, versiones y manual de upgrade de las herramientas de AKS | Este repo. `src/data/tool-versions.json` lo regenera `npm run versions` (metadatos en `src/data/tools-meta.json`) |
| `docs/seguridad/` | OIDC de GitHub Actions hacia Azure | Este repo |
| `docs/laboratorios/` | Laboratorio de OIDC con custom properties y su registro real | Este repo |
| `docs/repos/` | README y documentos de cada repo de plataforma | Cada repo. Se genera en cada build; no se versiona |
| `static/diagrams/` | `platform-devsecops.drawio` para descargar | Este repo |

## Uso local

```bash
npm ci
npm start
npm run build
npm run serve
```

`npm start` y `npm run build` sincronizan antes `docs/repos/` (`scripts/sync-repos.mjs`) y generan `docs/apps/referencia.md` (`scripts/chart-values.mjs`). Las dos leen los repos así:

- Sin `DOCS_TOKEN`: copia desde las carpetas vecinas (`../<repo>`). `DOCS_LOCAL_ROOT` cambia esa carpeta.
- Con `DOCS_TOKEN`: descarga desde la API de GitHub (rama `main`), como en CI.

`npm run versions` compara las versiones de `platform-charts/tools/*/Chart.yaml` con los índices Helm públicos de cada proyecto (y los tags OCI de ARC) y escribe `src/data/tool-versions.json`. Necesita red; si un índice no responde, mantiene el dato anterior marcado como *sin verificar*.

Qué repos y documentos se sincronizan está en `repos.json`. Los enlaces relativos de cada README se reescriben a GitHub, y los que apuntan a documentos que ya viven en este sitio (`moved`) se reescriben a su página.

El build falla con enlaces rotos. Las anclas rotas se informan como aviso.

## Publicación

`.github/workflows/docs.yml`:

- **Pull request**: build completo, sin publicar.
- **Push a `main`, manual y de lunes a viernes a las 06:00 UTC**: build y publicación en GitHub Pages. La ejecución programada trae los README actualizados, el schema del chart y las últimas versiones publicadas de las herramientas.

**⚠️ Visibilidad: el sitio incluye el tenant ID, el subscription ID, client IDs, los IDs de la org y del repo y nombres internos. GitHub Pages puede quedar público. Lo recomendable es Pages con control de acceso (solo existe en Enterprise Cloud) o no publicar esos valores.**

Requisitos:

1. Settings → Pages → Source: **GitHub Actions**.
2. Variable `PLATFORM_APP_CLIENT_ID` y secret `PLATFORM_APP_PRIVATE_KEY` (los de organización ya sirven). La GitHub App de plataforma debe estar instalada en los repos de `repos.json` con **Contents: read**.

## Agregar o cambiar documentación

- Página nueva: un `.md` en la carpeta de su sección, con `title`, `sidebar_label` y `sidebar_position` en el front matter. El menú se arma solo.
- Sección nueva: carpeta con `_category_.json`. El ícono del menú es `className: icon-<nombre>`; los íconos disponibles están en `scripts/icons.mjs` (Lucide). Tras agregar uno: `npm run icons`.
- Documento de otro repo: agregarlo en `repos.json`.
- Tablero: editar `src/data/estado.json`. Novedades de la portada: `src/data/novedades.json`.
- Clave nueva en el chart: agregar su descripción en `src/data/values-docs.json` (el build avisa las que faltan).
- Herramienta nueva: agregarla en `src/data/tools-meta.json` (grupo, workflow, notas y enlaces).
- Diagramas: bloques ` ```mermaid ` en cualquier página. Pestañas: componentes `Tabs` en páginas `.mdx`.
