---
title: "Diagramas"
sidebar_label: "Diagramas"
sidebar_position: 3
---

Estilo Mibanco: fondo blanco, verde #009330 como color principal, amarillo #FFCE00 solo para lo crítico (prod, gates, seguridad y fallas), texto #1F2A24 / #5A635E, tipografía Source Sans 3, esquinas rectas y sin sombras. Todos los íconos van en verde.

[Descargar `platform-devsecops.drawio`](pathname:///diagrams/platform-devsecops.drawio) y abrirlo con draw.io / diagrams.net (web, desktop o extensión de VS Code). Todo es editable: contenedores plegables, tarjetas y conectores anclados.

| Página | Contenido |
|---|---|
| 1 · Arquitectura general | Repos de servicio (incluida library), gobierno GitHub, platform-workflows (orquestadores, job validation, modelo de release con sign-off de QA, workflows de dominio, library, autoservicio `workflows-self-service-*`, Port), platform-actions (dominios + `domains/`), repos de soporte (chart `microservice-base` 1.2.0), herramientas, ambientes y ciclo de vida por familia |
| 2 · Estrategia de branching | TBD y GitFlow: ramas, merges y tags; paso a paso con el evento que dispara cada etapa (corte manual de `release/X.Y.Z` → `workflow-qa.yml`); a dónde va el PR de un fix según la situación; y el ciclo de vida de los feature flags |
| 3 · Flujo TBD | Workflows, orquestadores, jobs y ambientes por etapa + feedback del modelo + cherry-pick automático desde el pipeline de dev (fix en main → release/X.Y.Z) |
| 4 · Flujo GitFlow | Ídem con develop, release, main, workflow-prod.yml manual con el tag certificado por QA, hotfix y back-merge + feedback |
| 5 · Análisis de PR | validation (ejecutor, cambios, gitleaks) + pr-lint → siempre / solo CI / app por familia → PR gate |
| 6 · Despliegue por familia | AKS (GitOps + canary), Functions (slots + swap), mobile (tiendas) con falla y rollback |
| 7 · Guía de diseño | Paleta, formas, conectores, capas, grilla, cómo extender y catálogo de íconos |
| 8 · Mobile Chaos Platform | Arquitectura lógica en 4 capas (CI/CD, Chaos Orchestrator con Policy Engine, motor blackbox y motor whitebox con `mobile-chaos-sdk`, Kobiton Cloud con UiAutomator2 y XCUITest), lo implementado (`chaos-mobile.yml` → `mobile-experiment` → suite `chaos`, experimentos CE-001…CE-104), reglas de seguridad y hoja de ruta |

Capas por página: *Estructura*, *Flujos* y *Notas* (Ver → Capas).

## Íconos

Cada tarjeta y contenedor reconocido lleva un ícono profesional como **figura propia** (hija de la tarjeta: se mueve con ella; clic sobre el ícono para seleccionarlo, redimensionarlo o borrarlo).

| Tipo | Origen | Cómo cambiar el color |
|---|---|---|
| Logos de marca (GitHub, SonarQube, Trivy, Kubernetes, Argo, Helm, Java, Go, Python, Android, Apple, Firebase…) | [Simple Icons](https://simpleicons.org) (CC0), como stencil vectorial de draw.io | Formato → **Relleno** |
| Conceptos y servicios de Azure (seguridad, deploy, rollback, tag, AKS, Functions, APIM, ACR, Entra ID…) | [Lucide](https://lucide.dev) (ISC), como stencil vectorial | Formato → **Línea** (color y grosor) |

El dibujo de un stencil se edita con *Editar → Editar forma*. En el generador, `src/icons.py` asigna los íconos por título (`RULES` para tarjetas, `CONTAINERS` para contenedores); `icon="nombre"` en `Page.vertex` fuerza uno e `icon=False` lo quita. Los trazos usados están en `src/icons/icons.json` (se regeneran con `src/vendor_icons.py` al agregar íconos al catálogo).

El generador está en `docs/diagrams/src/` del workspace de plataforma (`python3 src/build.py platform-devsecops.drawio`). Tras editar a mano, el `.drawio` es la fuente de verdad; el generador sirve para rehacer el diseño base. `render.py` produce vistas previas PNG con mxGraph + Playwright (opcional).
