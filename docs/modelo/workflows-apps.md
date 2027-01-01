---
title: "Workflows de las aplicaciones"
sidebar_label: "Workflows de las apps"
sidebar_position: 4
sidebar_class_name: badge-new
---

Cada repo de aplicación tiene hasta cinco workflows cortos (seis en las apps móviles, con `workflow-feat.yml`) que solo llaman a su orquestador de `platform-workflows`. Toda la lógica, la configuración y los secretos viven en la plataforma; el repo declara lo mínimo.

Diagramas de los flujos: [TBD](pathname:///img/diagramas/3-flujo-tbd.png), [análisis de PR](pathname:///img/diagramas/5-analisis-de-pr.png) y [despliegue por dominio](pathname:///img/diagramas/6-despliegue-por-dominio.png). Todos en [Diagramas](/empezar/diagramas).

## Los workflows

| Archivo | Evento | Orquestador | Qué hace |
|---|---|---|---|
| `workflow-pr.yml` | `pull_request` a `main` y a `release/**`, nocturno (`schedule`) y manual | `workflow-<dominio>-pr` | Validación, PR lint, calidad, seguridad y PR gate |
| `workflow-dev.yml` | `push` a `main` y manual | `workflow-<dominio>-dev` | Build y despliegue en dev |
| `workflow-qa.yml` | `push` a `release/**` y manual | `workflow-<dominio>-qa` | rc, despliegue en qa, gates y sign-off de QA |
| `workflow-prod.yml` | Manual con `release-tag: vX.Y.Z` | `workflow-<dominio>-prod` | Build del tag certificado, aprobación, despliegue y Release |
| `workflow-rollback.yml` | Manual con motivo | `workflow-<dominio>-rollback` | Vuelve a la versión anterior (las librerías no tienen) |
| `workflow-feat.yml` | Manual desde una rama `feat/*`, `feature/*` o `fix/*`, con destino `dev` o `qa` | `workflow-mobile-<stack>-feat` | Solo mobile: compila firmado y publica en Firebase App Distribution (Android) o TestFlight (iOS) |

Todos los repos usan Trunk-Based Development: la rama de integración es `main`. GitFlow ya no se soporta.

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
    secrets: inherit
```

## Builds de ramas feature (mobile)

Los desarrolladores de apps móviles pueden probar el APK o el IPA de su rama antes del PR, sin esperar el merge a la rama de integración.

1. En el repo, **Actions → feat → Run workflow**.
2. Elegir la rama (`feat/*`, `feature/*` o `fix/*`) y el destino: `dev` o `qa`.
3. El pipeline compila con la configuración del destino (`desarrollo` o `calidad`) y publica:
   - **Android:** Firebase App Distribution, grupo `dev-team` o `qa-team`. Nada va a Google Play ni a Kobiton.
   - **iOS:** TestFlight, solo para testers internos. Nada va a Firebase ni a Kobiton.
   - **React Native:** las dos cosas.

| Regla | Detalle |
|---|---|
| Quién puede ejecutarlo | Un miembro de un equipo de la vertical dueña, operación o plataforma (`actor-validate`) |
| Ramas | Solo `feat/*`, `feature/*` y `fix/*`. Desde otra rama, `shared-validation` falla |
| Versión | La misma X.Y.Z que dev, con etiqueta `vX.Y.Z-feat.N` en el summary y en las notas de Firebase (incluyen la rama). No crea tags ni Releases |
| Build number | El mismo número creciente de todos los pipelines: no choca con los builds de dev, qa ni prod |
| Environments | `dev` y `qa` de las apps móviles aceptan las ramas `feat/*`, `feature/*` y `fix/*` (las agrega `github-repo-environments`). `release-approval` y `prod` no |
| Qué no hace | No crea rc, no corre gates, E2E ni chaos, no hace sign-off ni llega a las tiendas |

:::caution Los secretos de dev y qa quedan al alcance de las ramas feature
Para firmar y leer la configuración, el build usa los environments `dev` y `qa`. Cualquier persona con push a una rama `feat/*` puede ejecutar código con esos secretos. Los de `prod` siguen protegidos.
:::

:::note El archivo tiene que estar en la rama
GitHub ejecuta la versión de `workflow-feat.yml` de la rama elegida. Una rama creada antes de que el archivo llegue a la rama principal tiene que actualizarse desde ella.
:::

## Build de microservicios

`backend-ms-aks-build` y `backend-ms-ocp-build` tienen un solo job `build` con los mismos steps. App Service reutiliza `backend-ms-aks-build` con `helm-checks: false`: se omiten los checkouts de charts y GitOps y *Helm checks*. La diferencia: el de AKS también valida los values GitOps de `platform-gitops-aks` y corre en `sonar-01`; el de OCP corre en el runner del input `runner`.

| Step | Cuándo corre | Qué hace |
|---|---|---|
| *Validate pre-build* | Siempre | Revisa los inputs |
| *Check build task* | Siempre | Permite o rechaza el build según la allowlist de DevSecOps: stack, ambiente, vertical y repo (`shared/build-task`) |
| *Checkout app* | Siempre | Baja el código del servicio |
| *Checkout platform config* | Si hay `app-config` | Baja `platform-workflows` (`env-vars`, `secrets-hv`, `secrets-kv`) en `.platform-config` |
| *Platform config* | Siempre | Carga las variables de `env-vars` por [capas](./config-pipelines.md#capas) |
| *Platform secrets · HashiCorp Vault* / *Key Vault* | Según `SECRETS_PROVIDER` (`hv` o `kv`) | Carga los secretos de la app. Con `hv`, también el service principal que usa el login |
| *Clean platform config* | Si hay `app-config`, aunque algo falle | Borra `.platform-config` |
| *Artifact registry* · *GitHub Packages* | Siempre | Configuran Maven con el registro de artefactos corporativo y GitHub Packages para las librerías internas |
| *Build* | Siempre | Compila y prueba (`domains/backend-ms/build`) y deja el artefacto en `dist` |
| *Upload build artifact* | Si el build dejó artefacto | Lo sube como artifact del run |
| *Checkout charts* · *Checkout GitOps* | Siempre (GitOps solo en AKS) | Bajan `platform-charts` y `platform-gitops-aks` para validar los values |
| *Helm checks* | Siempre | `helm-validate`: `helm lint --strict` y render por ambiente con las tres capas de values, más las políticas Kyverno de la plataforma |
| *Clean image context* | Siempre | Borra los checkouts de charts, GitOps y los manifiestos renderizados, para que no entren a la imagen |
| *Azure login* | Si `publish` | `platform-azure-login`: con `hv`, usa el service principal que ya cargó el step de Vault (no vuelve a leer Vault). Con `kv` o `none`, OIDC |
| *Build and push image* | Siempre | `container-build`: construye la imagen y, si `publish`, la sube al ACR del ambiente (`ACR_LOGIN_SERVER`, o `ACR_LOGIN_SERVER_PROD` en prod) |
| *SBOM and sign* | Si `publish` | Genera el SBOM (SPDX) con Syft, firma la imagen con Cosign keyless y adjunta el SBOM. Kyverno verifica la firma al admitir el pod |

Con `publish: false` (el valor por defecto del input), *Build and push image* solo construye la imagen para validar el Dockerfile: no hay login ni push.

:::info Cambios del 30-12-2026
- El step *Build image* se llama ahora **Build and push image**, en los builds de AKS y OCP. Si un ruleset, un check requerido o un script busca el step por nombre, actualízalo.
- *Azure login* ya no recibe `environment`. Con `hv` usa el service principal que dejó *Platform secrets · HashiCorp Vault* en el mismo job. Ver [Login con Vault en los workflows](./config-pipelines.md#login-con-vault-en-los-workflows).
:::

## Reglas

- **Sin inputs nuevos en las apps.** Lo que se puede deducir del contexto (nombre del repo, custom properties, variables) lo deduce la plataforma. Un input nuevo obliga a tocar todos los repos.
- **`secrets: inherit`.** Es la única excepción a los secretos explícitos: los orquestadores reparten a cada job solo los secretos que necesita.
- **Permisos exactos.** El job `pipeline` concede exactamente lo que pide su orquestador (tabla de abajo). Si concede menos, el run falla con *The nested job is requesting X, but is only allowed Y*; si concede más, es privilegio de sobra.
- **Siempre `@main`.** Los orquestadores se versionan en la rama principal de `platform-workflows`.
- **Sin `dominio` ni `stack` como inputs.** El dominio sale del prefijo del nombre del repo y el stack de la custom property `cp_technology`.

## Permisos e inputs requeridos por orquestador

Generada desde los orquestadores. *Inputs* es el total de inputs que acepta (los demás son opcionales con valor por defecto).

| Orquestador | Permisos que debe conceder el caller | Inputs requeridos | Inputs |
|---|---|---|---|
| `backend-api-dev` | contents: read, actions: read, pull-requests: read, id-token: write | — | 4 |
| `backend-api-pr` | contents: read, actions: read, pull-requests: write | — | 6 |
| `backend-api-prod` | contents: read, actions: read, pull-requests: read, id-token: write | — | 6 |
| `backend-api-qa` | contents: read, actions: read, pull-requests: read, id-token: write | — | 4 |
| `backend-api-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, target-version, reason | 7 |
| `backend-fun-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 6 |
| `backend-fun-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-fun-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: read | — | 6 |
| `backend-fun-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write, attestations: write | k6-script | 9 |
| `backend-fun-rollback` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: read | environment, reason | 5 |
| `backend-ms-aks-dev` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 12 |
| `backend-ms-aks-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-ms-aks-prod` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 10 |
| `backend-ms-aks-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write | namespace, k6-script, qa-base-url | 14 |
| `backend-ms-aks-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, reason, namespace | 7 |
| `backend-ms-appservice-dev` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | — | 4 |
| `backend-ms-appservice-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-ms-appservice-prod` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | — | 6 |
| `backend-ms-appservice-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write | — | 4 |
| `backend-ms-appservice-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, reason | 5 |
| `backend-ms-ocp-dev` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 8 |
| `backend-ms-ocp-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 6 |
| `backend-ms-ocp-prod` | contents: read, actions: read, pull-requests: read, security-events: write, id-token: write | namespace | 8 |
| `backend-ms-ocp-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write | namespace, qa-base-url | 9 |
| `backend-ms-ocp-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | environment, target-version, reason, namespace | 7 |
| `library-dev` | contents: read, actions: read, pull-requests: read | — | 6 |
| `library-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 11 |
| `library-prod` | contents: read, actions: read, pull-requests: read, packages: write, id-token: write, attestations: write | — | 8 |
| `library-qa` | contents: read, actions: read, pull-requests: write, packages: write, security-events: write, id-token: write, attestations: write | — | 6 |
| `mobile-android-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 5 |
| `mobile-android-feat` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | environment | 6 |
| `mobile-android-pr` | contents: write, actions: read, pull-requests: write, security-events: write | — | 5 |
| `mobile-android-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 10 |
| `mobile-android-qa` | contents: write, actions: read, pull-requests: write, security-events: write, id-token: write, attestations: write | kobiton-suite | 11 |
| `mobile-android-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | version, reason | 4 |
| `mobile-ios-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 6 |
| `mobile-ios-feat` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | environment | 6 |
| `mobile-ios-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 7 |
| `mobile-ios-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 10 |
| `mobile-ios-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write, attestations: write | kobiton-suite | 12 |
| `mobile-ios-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | version, reason | 4 |
| `mobile-react-native-dev` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 9 |
| `mobile-react-native-feat` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | environment | 9 |
| `mobile-react-native-pr` | contents: read, actions: read, pull-requests: write, security-events: write | — | 5 |
| `mobile-react-native-prod` | contents: read, actions: read, pull-requests: read, id-token: write, attestations: write | — | 14 |
| `mobile-react-native-qa` | contents: read, actions: read, pull-requests: write, security-events: write, id-token: write, attestations: write | kobiton-suite | 14 |
| `mobile-react-native-rollback` | contents: read, actions: read, pull-requests: read, id-token: write | platform, version, reason | 6 |

## Errores comunes

| Mensaje | Causa | Solución |
|---|---|---|
| `Unexpected input(s) 'x'` | El caller pasa un input que el orquestador ya no acepta | Quitarlo del caller |
| `The nested job '…' is requesting 'id-token: write', but is only allowed 'none'` | Al caller le falta un permiso | Agregarlo según la tabla |
| `require-owner debe ser true\|false` o `Unexpected input(s) 'tribu'` | Se pusheó `platform-actions` sin `platform-workflows` | Pushear `platform-workflows` |
| `the claim 'repo_property_…' cannot be null or empty` | La plantilla del subject pide una propiedad que el repo no tiene | Fijar la propiedad o cambiar la plantilla (`github-identity` → `subject`) |
| `El repo es dominio X (prefijo del nombre) y está llamando a un workflow de Y` | El repo llama al orquestador de otro dominio | Corregir el caller o el nombre del repo |
| `El nombre del repo no tiene un prefijo de dominio conocido` | El repo no empieza con `ms-`, `mic-`, `ncd-mic-`, `fun-`, `fn-`, `api-`, `app-` o `lib-` | Renombrar el repo |
| `AADSTS700213` | El subject del token no coincide con ninguna federated credential | Aplicar infra antes que el subject, o revisar las custom properties |

Relacionado: [Custom properties](./custom-properties), [Variables y secretos de los pipelines](./config-pipelines), [Auditoría de workflows y actions](./auditoria).
