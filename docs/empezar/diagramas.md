---
title: "Diagramas"
sidebar_label: "Diagramas"
sidebar_position: 3
---

Estilo Mibanco: fondo blanco, verde #009330 como color principal, amarillo #FFCE00 solo para lo crítico (prod, gates, seguridad y fallas), texto #1F2A24 / #5A635E, tipografía Source Sans 3, esquinas rectas y sin sombras. Todos los íconos van en verde.

[Descargar `platform-devsecops.drawio`](pathname:///diagrams/platform-devsecops.drawio) y abrirlo con draw.io / diagrams.net (web, desktop o extensión de VS Code). Todo es editable: contenedores plegables, tarjetas y conectores anclados.

## Páginas

Haz clic en una imagen para verla en tamaño completo.

### 1 · Arquitectura general

Repos de servicio, gobierno de GitHub, platform-workflows (orquestadores, job validation, modelo de release con sign-off de QA, workflows de dominio, autoservicio), platform-actions por categoría (shared, quality, security, release, delivery, iac, change-management, observability, testing-automation, chaos-engineering, self-service, platform-engineering y `domains/`), repos de soporte, herramientas, ambientes y ciclo de vida por dominio.

[![1 · Arquitectura general](/img/diagramas/1-arquitectura-general.png)](pathname:///img/diagramas/1-arquitectura-general.png)

### 2 · Estrategia de branching

Ramas, merges y tags (la parte de GitFlow es histórica: ya no se soporta); el evento que dispara cada etapa; a dónde va el PR de un fix; ciclo de vida de los feature flags.

[![2 · Estrategia de branching](/img/diagramas/2-estrategia-de-branching.png)](pathname:///img/diagramas/2-estrategia-de-branching.png)

### 3 · Flujo TBD

Workflows, orquestadores, jobs y ambientes por etapa, feedback del modelo y cherry-pick automático (fix en main → release/X.Y.Z).

[![3 · Flujo TBD](/img/diagramas/3-flujo-tbd.png)](pathname:///img/diagramas/3-flujo-tbd.png)

### 4 · Flujo GitFlow

Histórico: GitFlow ya no se soporta. develop, release, main, `workflow-prod.yml` manual con el tag certificado por QA, hotfix y back-merge.

[![4 · Flujo GitFlow](/img/diagramas/4-flujo-gitflow.png)](pathname:///img/diagramas/4-flujo-gitflow.png)

### 5 · Análisis de PR

validation (ejecutor, cambios, gitleaks) + pr-lint → siempre / solo CI / app por dominio → PR gate.

[![5 · Análisis de PR](/img/diagramas/5-analisis-de-pr.png)](pathname:///img/diagramas/5-analisis-de-pr.png)

### 6 · Despliegue por dominio

AKS (GitOps + canary), Functions (slots + swap) y mobile (tiendas), con falla y rollback.

[![6 · Despliegue por dominio](/img/diagramas/6-despliegue-por-dominio.png)](pathname:///img/diagramas/6-despliegue-por-dominio.png)

### 7 · Guía de diseño y extensión

Paleta, formas, conectores, capas, cómo extender y catálogo de íconos.

[![7 · Guía de diseño y extensión](/img/diagramas/7-guia-de-diseno-y-extension.png)](pathname:///img/diagramas/7-guia-de-diseno-y-extension.png)

### 8 · Mobile Chaos Platform

Arquitectura en 4 capas (CI/CD, Chaos Orchestrator, motores blackbox y whitebox con `mobile-chaos-sdk`, Kobiton Cloud), lo implementado y la hoja de ruta.

[![8 · Mobile Chaos Platform](/img/diagramas/8-mobile-chaos-platform.png)](pathname:///img/diagramas/8-mobile-chaos-platform.png)

### 9 · Modelo de propiedad

Unidades (tribus de negocio y CoE), teams por rol, equipos y proyectos, y quién puede hacer qué. Detalle en [Propiedad](/modelo/propiedad).

[![9 · Modelo de propiedad](/img/diagramas/9-modelo-de-propiedad.png)](pathname:///img/diagramas/9-modelo-de-propiedad.png)

### 10 · Dominios, stacks y custom properties

Matriz de dominios (stacks, prefijo, orquestadores, identidad de Azure), quién lee cada custom property y los nombres que salen de ellas. Detalle en [Custom properties del repo](/modelo/custom-properties).

[![10 · Dominios, stacks y custom properties](/img/diagramas/10-dominios-stacks-y-custom-properties.png)](pathname:///img/diagramas/10-dominios-stacks-y-custom-properties.png)

### 11 · Alta de punta a punta

Los 8 pasos de la vertical al primer pipeline, errores típicos y bajas. Detalle en [Alta](/modelo/alta).

[![11 · Alta de punta a punta](/img/diagramas/11-alta-de-punta-a-punta.png)](pathname:///img/diagramas/11-alta-de-punta-a-punta.png)

Capas por página: *Estructura*, *Flujos* y *Notas* (Ver → Capas).

## Íconos

Cada tarjeta y contenedor reconocido lleva un ícono profesional como **figura propia** (hija de la tarjeta: se mueve con ella; clic sobre el ícono para seleccionarlo, redimensionarlo o borrarlo).

| Tipo | Origen | Cómo cambiar el color |
|---|---|---|
| Logos de marca (GitHub, SonarQube, Trivy, Kubernetes, Argo, Helm, Java, Go, Python, Android, Apple, Firebase…) | [Simple Icons](https://simpleicons.org) (CC0), como stencil vectorial de draw.io | Formato → **Relleno** |
| Conceptos y servicios de Azure (seguridad, deploy, rollback, tag, AKS, Functions, APIM, ACR, Entra ID…) | [Lucide](https://lucide.dev) (ISC), como stencil vectorial | Formato → **Línea** (color y grosor) |

El dibujo de un stencil se edita con *Editar → Editar forma*. En el generador, `src/icons.py` asigna los íconos por título (`RULES` para tarjetas, `CONTAINERS` para contenedores); `icon="nombre"` en `Page.vertex` fuerza uno e `icon=False` lo quita. Los trazos usados están en `src/icons/icons.json` (se regeneran con `src/vendor_icons.py` al agregar íconos al catálogo).

El generador está en `docs/diagrams/src/` del workspace de plataforma (`python3 src/build.py platform-devsecops.drawio`). Tras editar a mano, el `.drawio` es la fuente de verdad; el generador sirve para rehacer el diseño base. Las imágenes de esta página se generan desde el `.drawio` con el visor oficial de draw.io en Chrome headless y se guardan en `static/img/diagramas/`; al cambiar el diagrama hay que volver a generarlas.
