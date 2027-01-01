---
title: "Auditoría de workflows y actions"
sidebar_label: "Auditoría"
sidebar_position: 7
sidebar_class_name: badge-new
---

Revisión completa de diciembre de 2026 sobre los 286 workflows de todos los repos y las 161 actions de `platform-actions`. Esta página dice qué se comprueba, qué se corrigió y qué avisos quedan a propósito.

## Qué se comprueba

| Área | Comprobación |
|---|---|
| Workflows reutilizables | Cada input y secret declarado se usa; cada `inputs.X` usado está declarado; los outputs apuntan a jobs y outputs que existen |
| Jobs | `needs` apunta a jobs que existen; `needs.X` solo se usa si X está en `needs`; `steps.<id>` existe y es anterior |
| Llamadas | Cada llamada a un workflow o action de plataforma pasa solo inputs y secrets que existen y todos los requeridos |
| Permisos | El caller concede todo lo que piden los jobs del orquestador, y nada más |
| Actions | Cada input se usa (composite: en sus steps; TypeScript: en su código) y cada output se asigna |
| Seguridad | Actions de terceros fijadas por SHA; nada de `${{ }}` dentro de `run` |
| Triggers de apps | pr, dev, qa, prod y rollback con sus eventos y las ramas de su estrategia |

## Qué se corrigió

| Dónde | Corrección |
|---|---|
| `platform-release-gate` (antes `platform-release-promote`) | Sin `registry`, secrets de Azure ni `id-token`: restos de la promoción de imagen en ACR, que ya no existe porque prod compila |
| `platform-release-publish` | Sin `registry` ni `artifact-kind` |
| Orquestadores mobile | dev sin `dynatrace-app-id` ni `crashlytics` (dev no sube símbolos); qa sin `play-rollout` (solo prod publica en Play) |
| `backend-ms-aks-build` | Usa `runs-on: ${{ inputs.runner }}` como el de OCP |
| Rollback de apps nativas | Sin el input `platform`, que tenía una sola opción |
| 42 callers de apps | Permisos ajustados exactamente a su orquestador |
| `github-oidc-subject` | Claims `repo_property_cp_vertical`, `repo_property_cp_squad` o `repo_property_cp_team` y `repo_property_cp_technology` |
| Job `iac` de `quality-backend-ms` | Renombrado a `helm` (valida el chart, no infraestructura) |

## Avisos que quedan a propósito

| Aviso | Por qué se mantiene |
|---|---|
| `openapi-path` y `api-path` sin usar en los orquestadores de `backend-ms` y `backend-fun` | APIM y el contrato de API están apagados en el generador (`APIM_ENABLED = False`, `API_CONTRACT_ENABLED = False`). Las apps los pasan; quitarlos rompería sus callers |
| `platform-client-id` y `PLATFORM_APP_PRIVATE_KEY` sin usar en `quality-mobile-*` | Los usa el E2E con mocks, comentado temporalmente |
| `service-port` y `test-suite` sin usar en `backend-ms-ocp-deploy` | El deploy a OpenShift es un esqueleto |
| 154 inputs opcionales que ningún workflow pasa | Son ajustes con default (versiones, umbrales, `working-directory`); se usan los valores por defecto |

## Actions sin uso que se conservan

| Action | Motivo |
|---|---|
| `platform-engineering/port-report` | Referencia de la integración con Port |
| `testing-automation/e2e-mocks` | E2E con mocks, comentado temporalmente |
| `shared/resolve/environment`, `runner-groups`, `vault-prefix` | En steps comentados de `shared-validation` |
| `security/image-verify` | Verificación de firma antes de promover |
| `domains/backend-ms/db-migration` | Migraciones Flyway / Liquibase |
| `domains/mobile/{android,ios}/package/firebase-test-lab` | Pruebas en Firebase Test Lab |

## Cómo repetirla

La auditoría se hizo con scripts de Node que leen los YAML con `js-yaml`. Lo mínimo para repetirla antes de un push grande:

1. `pnpm -r typecheck` y `pnpm -r test` en `platform-actions`.
2. `npx prettier --check .` en `platform-actions` (`--write` solo sobre `.ts` y `.json`; nunca sobre `action.yml`).
3. Regenerar los orquestadores (`python3 scripts/generate-orchestrators.py`) y confirmar que no cambian.
4. Para cada caller, comparar `with:` y `secrets:` con los `inputs` y `secrets` de `workflow_call` del workflow llamado.

`ci-lint.yml` de `platform-actions` ya comprueba en cada PR la estructura de carpetas y que los inputs de las actions estén documentados y usados.
