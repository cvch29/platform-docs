---
title: "Estructura de platform-actions"
sidebar_label: "Estructura de actions"
sidebar_position: 5
sidebar_class_name: badge-new
---

`platform-actions` agrupa sus actions por la pregunta que responden. Una carpeta = una responsabilidad. Las rutas forman parte del contrato: los workflows las usan como `cvch29/platform-actions/<carpeta>/<action>@main`.

## Carpetas

| Carpeta | Pregunta que responde | Actions |
|---|---|---|
| `shared/` | ¿Qué necesita cualquier pipeline, sea del dominio que sea? | Acceso (`azure-login`, `hashicorp-vault-login`, `aks-connect`, `clean-dependency-config`, `setup-artifact-registry`, `setup-github-packages`, `dependency-cache`), control del pipeline (`actor-validate`, `repo-properties`, `service-profile`, `build-task`, `changed-files`), configuración y secretos (`platform-config`, `platform-secrets-hv`, `platform-secrets-kv`, `load-secrets-hv`, `load-secrets-kv`, `load-vars`), utilidades (`github-api`, `notify-teams`) y `resolve/*` (sin uso, se conserva) |
| `quality/` | ¿El cambio cumple las reglas de calidad? | `pr-governance`, `commit-lint`, `pr-gate`, `sonar-scan`, `code-lint`, `workflow-lint`, `test-report`, `flaky-tests`, `tflint`, `terraform-docs` |
| `security/` | ¿Es seguro? | SAST (`codeql-scan`, `codeql-stack`, `mobile-sast`), SCA y licencias (`sca-scan`, `license-check`), secretos (`secrets-scan`), contenedor y configuración (`container-scan`, `iac-scan`, `hadolint-config`, `checkov-scan`), supply chain (`sbom-sign`, `sbom-monitor`, `artifact-attest`, `artifact-verify`, `image-verify`), DAST (`dast-zap`, `dast-fortify-fod`, `dast-fortify-sc`), `scorecard` |
| `release/` | ¿Qué versión es y cómo se libera? | `version-resolve`, `release-cut`, `release-tag`, `release-readiness`, `release-publish`, `tbd-cherry-pick` |
| `delivery/` | ¿Cómo se empaqueta y despliega? | `container-build`, `helm-validate`, `helm-deploy`, `gitops-diff`, `gitops-promote`, `gitops-history`, `deploy-verify`, `deploy-checks`, `deploy-freeze-check`, `deploy-freeze-window` |
| `iac/` | ¿Cómo se planifica y aplica la infraestructura? | `terraform`, `terraform-validate`, `terraform-policy`, `terraform-cost`, `terraform-cost-comment`, `terragrunt`, `terragrunt-setup`, `terragrunt-validate` |
| `change-management/` | ¿Qué cambio y qué tickets acompañan al despliegue? | `ivanti-change-open`, `ivanti-change-approval`, `ivanti-change-close`, `jira-sync` |
| `observability/` | ¿Qué se informa después del despliegue? | `dynatrace-deployment`, `dora-metrics` |
| `testing-automation/` | ¿Funciona? | `karate-tests`, `newman-tests`, `k6-performance`, `kobiton-appium`, `e2e-mocks`, `contract-publish`, `contract-deploy` |
| `chaos-engineering/` | ¿Resiste fallas? | `litmus-experiment`, `mobile-experiment` |
| `platform-engineering/` | Herramientas de la propia plataforma | `js-actions-build`, `js-actions-publish`, `port-report` |
| `self-service/` | Operaciones que piden los equipos en `platform-selfservice` | Repos, equipos, accesos, identidades, AKS, Functions, GitOps, reportes |
| `domains/<dominio>/<stack>/` | Lo específico de una tecnología | Build, pruebas, empaquetado y distribución de cada stack |

`domains/` replica los dominios de las custom properties: `backend-ms/{java,nodejs,golang}`, `backend-fun/{python,azure-functions}`, `backend-api`, `library`, `mobile/{android,ios,react-native}/{config,package,distribute}` (cada plataforma con todas sus actions, agrupadas por fase: preparar, empaquetar y distribuir; react-native no tiene `distribute/` porque el binario lo hacen android e ios).

El bloque ③ de la [arquitectura general](pathname:///img/diagramas/1-arquitectura-general.png) muestra estas carpetas con sus actions principales.

## Dónde va una action nueva

```mermaid
flowchart TD
  A[Action nueva] --> B{¿Es de una sola tecnología?}
  B -- Sí --> D[domains/&lt;dominio&gt;/&lt;stack&gt;]
  B -- No --> C{¿La pide un equipo desde platform-selfservice?}
  C -- Sí --> S[self-service]
  C -- No --> E{¿Qué responde?}
  E --> Q[quality / security / testing-automation / chaos-engineering]
  E --> R[release / delivery / iac]
  E --> M[change-management / observability]
  E --> SH[shared: solo si la usan pipelines de varios dominios y no encaja en otra]
```

`shared/` no es un cajón de sastre: si una action responde a una de las preguntas de la tabla, va en esa carpeta aunque la usen varios dominios.

## Convenciones

| Regla | Detalle |
|---|---|
| TypeScript o composite | TypeScript para lógica con la API de GitHub o decisiones con tests; composite para orquestar herramientas de línea de comandos |
| Una responsabilidad | Una action hace una cosa; la composición vive en los workflows |
| Sin GitHub CLI | Las llamadas a la API van con `@actions/github` (TypeScript) o `lib/github-api.sh` (scripts inline) |
| Actions de terceros | Solo oficiales, fijadas por SHA con la versión en comentario |
| Datos a `run` | Siempre por `env:`, nunca `${{ }}` dentro del script |
| Sin comentarios | Salvo directivas funcionales (`zizmor: ignore`, `# vX.Y.Z` de un pin) |
| `dist/` | Lo genera y commitea `js-actions-release` al fusionar; en local se construye solo la action que cambia (`pnpm build` en su carpeta) |
| Inputs | Todos documentados y usados; opcionales con un default razonable. `ci-lint` lo verifica |

## Estructura de una action TypeScript

```text
<carpeta>/<action>/
├── action.yml            inputs, outputs y runs.main: dist/index.mjs
├── package.json          @platform-actions/<action>: build, typecheck, test
├── tsconfig.json         extiende ../../tsconfig.base.json
├── src/main.ts           I/O: inputs, API, outputs, summary
├── src/<tema>.ts         lógica pura cuando la hay
├── test/*.test.ts        vitest de la lógica pura
└── dist/index.mjs        bundle (esbuild)
```

Cada carpeta con actions TypeScript está declarada en `pnpm-workspace.yaml`, y `ci-lint.yml` rechaza actions fuera de una carpeta válida. Al crear una carpeta nueva hay que agregarla en los dos.

## Reorganización de diciembre de 2026

| Antes | Ahora |
|---|---|
| `platform-engineering/terraform*`, `terragrunt*` | `iac/` |
| `platform-engineering/container-build`, `helm-*`, `gitops-*`, `deploy-*` | `delivery/` |
| `platform-engineering/ivanti-*` | `change-management/` |
| `platform-engineering/dynatrace-deployment`, `dora-metrics` | `observability/` |
| `platform-engineering/release-readiness` y `shared/version-resolve`, `release-*`, `gitflow-backmerge`, `tbd-cherry-pick` | `release/` |
| `shared/pr-gate` | `quality/pr-gate` |
| `shared/jira-sync` | `change-management/jira-sync` |
| `shared/hadolint-config` | `security/hadolint-config` |
| `shared/repo-branching`, `platform-engineering/image-promote`, `shared/azure-keyvault-secrets` | Eliminadas (sin uso) |

Sin uso pero conservadas: `platform-engineering/port-report` (referencia de Port), `testing-automation/e2e-mocks` (E2E con mocks, comentado temporalmente), `shared/resolve/*`, `security/image-verify`, `domains/backend-ms/db-migration` y `domains/mobile/{android,ios}/package/firebase-test-lab`.
