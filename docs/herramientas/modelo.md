---
title: "Modelo de operación"
sidebar_label: "Modelo de operación"
sidebar_position: 1
---

Documento de referencia del equipo DevSecOps. Describe cómo se instalan, actualizan, diagnostican y gobiernan las herramientas de los clústeres AKS (Istio, Argo CD, Argo Rollouts, Prometheus, Kyverno, k6, Litmus, SonarQube, Nexus y ARC), las decisiones tomadas y por qué, lo que ya se ejecutó en dev y lo que queda pendiente.

Estado al 24-12-2026. El login a Azure (OIDC) está documentado en [OIDC de GitHub Actions hacia Azure](../seguridad/oidc-login.md).

## Decisiones

| # | Decisión | Motivo | Estado |
|---|---|---|---|
| 1 | Un **hub de Argo CD** en un AKS `tools` dedicado que, más adelante, controlará dev, qa y prod (prod incluido) | Habrá 3 AKS, uno por ambiente; un solo punto de control y de auditoría | Diseñado. Fases 1 y 2 hechas en dev; 3 a 5 pendientes |
| 2 | `platform-gitops-aks` es **solo para aplicaciones**; el catálogo de herramientas vive en `platform-charts/gitops/` | Separar el ciclo de vida de apps (equipos de producto) del de herramientas (DevSecOps) | Hecho |
| 3 | **Sin tags por ahora**: todos los clústeres siguen `main` de `platform-charts` (`chartsRevision: main`) | Simplicidad en la etapa de adopción. `tools-release` queda disponible | Hecho |
| 4 | **Prod con control manual**: `autoSync: false` en `gitops/values-prod.yaml` | En prod un merge no debe aplicarse solo | Hecho |
| 5 | **Las herramientas se gestionan con Helm** (`toolsManager: helm`) durante la adopción; la lógica de Argo CD para herramientas se conserva y se reactiva con un valor | Control explícito de cuándo y dónde se instala cada cosa | Hecho (en todos los clústeres) |
| 6 | **Un workflow por tecnología** (`tool-<tecnología>`) con install, upgrade, adopt, diff, rollback, uninstall y diagnóstico | Operar varios AKS y tener diagnósticos propios por tecnología | Hecho, pendiente de primer uso |
| 7 | Los workflows reciben el **nombre del AKS** (`cluster`), no el ambiente | Habrá varios AKS; el nombre es lo que se conoce al operar | Hecho |

## Repositorios y responsabilidades

| Repo | Contiene | Quién lo lee |
|---|---|---|
| `platform-charts` | `charts/microservice-base` (chart base de los servicios), `tools/<herramienta>` (umbrella charts), `gitops/` (catálogo de herramientas por clúster), `scripts/` y los workflows de herramientas | Argo CD (raíz `platform-tools-<clúster>` y Applications de herramientas), workflows `tool-*`, `tools-install`, `tools-diagnose` |
| `platform-gitops-aks` | `envs/<env>/<servicio>/` (versión de cada servicio por ambiente), `argocd/` (AppProjects `apps-<env>` y `governance-<env>`, ApplicationSet, `namespace-quotas-<env>`), `tools/namespace-quotas` | Argo CD (raíz `platform-apps-<env>`), pipelines de los servicios |
| `platform-workflows` | `platform-tools-bootstrap` (Argo CD en un clúster nuevo) y `platform-tools-terraform` / `platform-tools-install` (herramientas con Terraform) | GitHub Actions |
| `platform-infrastructure` | AKS, identidades (`id-tools-<env>`, `id-deploy-<env>`…), workload identities, Key Vault | Terraform / Terragrunt |
