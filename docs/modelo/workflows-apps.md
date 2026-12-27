---
title: "Workflows de las aplicaciones"
sidebar_label: "Workflows de las apps"
sidebar_position: 4
sidebar_class_name: badge-new
---

Cada repo de aplicación tiene hasta cinco workflows cortos que solo llaman a su orquestador de `platform-workflows`. Toda la lógica, la configuración y los secretos viven en la plataforma; el repo declara lo mínimo.

Diagramas de los flujos: [TBD](pathname:///img/diagramas/3-flujo-tbd.png), [GitFlow](pathname:///img/diagramas/4-flujo-gitflow.png), [análisis de PR](pathname:///img/diagramas/5-analisis-de-pr.png) y [despliegue por dominio](pathname:///img/diagramas/6-despliegue-por-dominio.png). Todos en [Diagramas](/empezar/diagramas).

## Los cinco workflows

| Archivo | Evento | Orquestador | Qué hace |
|---|---|---|---|
| `workflow-pr.yml` | `pull_request` a la rama de integración y a `release/**` (GitFlow también `hotfix/**`), nocturno (`schedule`) y manual | `workflow-<dominio>-pr` | Validación, PR lint, calidad, seguridad y PR gate |
| `workflow-dev.yml` | `push` a la rama de integración y manual | `workflow-<dominio>-dev` | Build y despliegue en dev |
| `workflow-qa.yml` | `push` a `release/**` (GitFlow también `hotfix/**`) y manual | `workflow-<dominio>-qa` | rc, despliegue en qa, gates y sign-off de QA |
| `workflow-prod.yml` | Manual con `release-tag: vX.Y.Z` | `workflow-<dominio>-prod` | Build del tag certificado, aprobación, despliegue y Release |
| `workflow-rollback.yml` | Manual con motivo | `workflow-<dominio>-rollback` | Vuelve a la versión anterior (las librerías no tienen) |

La rama de integración es `main` en TBD y `develop` en GitFlow. `shared-validation` comprueba la rama contra la propiedad `branching` del repo.

## Plantilla

```yaml title=".github/workflows/workflow-dev.yml"
name: dev

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: dev-${{ github.repository }}
  cancel-in-progress: false

jobs:
  pipeline:
    name: Dev
    permissions:
      contents: read
      pull-requests: read
      actions: read
      id-token: write
      attestations: write
    uses: cvch29/platform-workflows/.github/workflows/workflow-mobile-android-dev.yml@main
    secrets: inherit # zizmor: ignore[secrets-inherit] config central en shared-validation (decisión de plataforma)
```

## Reglas

- **Sin inputs nuevos en las apps.** Lo que se puede deducir del contexto (nombre del repo, custom properties, variables) lo deduce la plataforma. Un input nuevo obliga a tocar todos los repos.
- **`secrets: inherit`.** Es la única excepción a los secretos explícitos: los orquestadores reparten a cada job solo los secretos que necesita.
- **Permisos exactos.** El job `pipeline` concede exactamente lo que pide su orquestador (tabla de abajo). Si concede menos, el run falla con *The nested job is requesting X, but is only allowed Y*; si concede más, es privilegio de sobra.
- **Siempre `@main`.** Los orquestadores se versionan en la rama principal de `platform-workflows`.
- **Sin `dominio` ni `stack` como inputs.** Salen de las custom properties.

## Permisos e inputs requeridos por orquestador

Generada desde los orquestadores. *Inputs* es el total de inputs que acepta (los demás son opcionales con valor por defecto).

| Orquestador | Permisos que debe conceder el caller | Inputs requeridos | Inputs |
|---|---|---|---|
| `backend-api-dev` | contents: read, actions: read, pull-requests: read, id-token: write | — | 4 |
| `backend-api-pr` | contents: read, actions: read, pull-requests: write | — | 6 |
| `backend-api-prod` | contents: read, actions: read, pull-requests: read, id-token: write | — | 7 |
| `backend-api-qa` | contents: read, actions: read, pull-requests: read, id-token: write | — | 4 |
| `backend-api-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, target-version, reason | 7 |
| `backend-fun-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 7 |
| `backend-fun-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-fun-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: read | — | 7 |
| `backend-fun-qa` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | k6-script | 10 |
| `backend-fun-rollback` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: read | environment, reason | 5 |
| `backend-ms-aks-dev` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 9 |
| `backend-ms-aks-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-ms-aks-prod` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 12 |
| `backend-ms-aks-qa` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace, k6-script, qa-base-url | 15 |
| `backend-ms-aks-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, reason, namespace | 7 |
| `backend-ms-ocp-dev` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 9 |
| `backend-ms-ocp-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-ms-ocp-prod` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 10 |
| `backend-ms-ocp-qa` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace, qa-base-url | 10 |
| `backend-ms-ocp-rollback` | contents: read, actions: read, pull-requests: read | environment, target-version, reason, namespace | 7 |
| `library-dev` | contents: read, actions: read, pull-requests: read, packages: write, id-token: write, attestations: write | — | 7 |
| `library-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 11 |
| `library-prod` | contents: read, actions: read, pull-requests: read, packages: write, id-token: write, attestations: write | — | 8 |
| `library-qa` | contents: read, actions: read, pull-requests: read, packages: write, id-token: write, attestations: write | — | 6 |
| `mobile-android-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 6 |
| `mobile-android-pr` | contents: write, actions: read, pull-requests: write, security-events: write | — | 5 |
| `mobile-android-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 12 |
| `mobile-android-qa` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | kobiton-suite | 12 |
| `mobile-android-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | version, reason | 4 |
| `mobile-ios-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 7 |
| `mobile-ios-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 7 |
| `mobile-ios-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 12 |
| `mobile-ios-qa` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | kobiton-suite | 13 |
| `mobile-ios-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | version, reason | 4 |
| `mobile-react-native-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 10 |
| `mobile-react-native-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 5 |
| `mobile-react-native-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 16 |
| `mobile-react-native-qa` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | kobiton-suite | 15 |
| `mobile-react-native-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | platform, version, reason | 6 |

## Errores comunes

| Mensaje | Causa | Solución |
|---|---|---|
| `Unexpected input(s) 'x'` | El caller pasa un input que el orquestador ya no acepta | Quitarlo del caller |
| `The nested job '…' is requesting 'id-token: write', but is only allowed 'none'` | Al caller le falta un permiso | Agregarlo según la tabla |
| `require-owner debe ser true\|false` o `Unexpected input(s) 'tribu'` | Se pusheó `platform-actions` sin `platform-workflows` | Pushear `platform-workflows` |
| `the claim 'repo_property_…' cannot be null or empty` | La plantilla del subject pide una propiedad que el repo no tiene | Fijar la propiedad o cambiar la plantilla (`github-identity` → `subject`) |
| `El repo es dominio X (custom property) y está llamando a un workflow de Y` | El repo llama al orquestador de otro dominio | Corregir el caller o la custom property `dominio` |
| `AADSTS700213` | El subject del token no coincide con ninguna federated credential | Aplicar infra antes que el subject, o revisar las custom properties |

Relacionado: [Custom properties](./custom-properties), [Auditoría de workflows y actions](./auditoria).
