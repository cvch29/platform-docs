---
title: "Inventario de identidades y federated credentials"
sidebar_label: "Identidades"
sidebar_position: 2
---

## Identidades de pipelines (stack `identities`)

Grupo de recursos `rg-identities-<env>`, nombre `id-<clave>-<env>`. Roles por clave en `stacks/identities/main.tf`:

| Grant | Rol | Scope |
|---|---|---|
| `registry-push` | AcrPush | ACR |
| `aks-user` | Azure Kubernetes Service Cluster User Role | AKS del ambiente |
| `aks-deploy` | Azure Kubernetes Service RBAC Admin | AKS del ambiente |
| `aks-admin` | Azure Kubernetes Service RBAC Cluster Admin | AKS del ambiente |
| `functions` | Website Contributor | grupo de las Functions |
| `apim` | API Management Service Contributor | APIM |

| Ambiente | Identidades declaradas hoy |
|---|---|
| shared | `ci` = registry-push |
| dev | `deploy` = aks-user, aks-deploy, functions, apim · **`tools` = aks-user, aks-admin** |
| qa | `deploy` = aks-user, functions, apim |
| prod | `deploy` = aks-user, functions, apim |
| tools | — (sin stack `identities`) |

**Pendiente:** `id-tools-qa`, `id-tools-prod` e `id-tools-tools` no existen. Antes de operar herramientas en esos AKS hay que agregar `tools = ["aks-user", "aks-admin"]` en el bloque `identities` de `environments/<env>/terraform.tfvars` (y crear el stack `identities` en `tools`), o crearlas a mano.

## Quién crea cada federated credential

| Identidad | Federated credentials | Cómo se crean |
|---|---|---|
| `id-infra-plan-<env>`, `id-infra-apply-<env>` | `repo:cvch29/platform-infrastructure:environment:infra-<env>-plan` / `infra-<env>` | `scripts/bootstrap.sh` (opción `--repo-subject` para el formato con IDs) |
| `id-deploy-<env>`, `id-ci-shared` | Por repo de servicio: `…:environment:dev`, `…:environment:qa`, `…:environment:prod` y ramas de CI | Self-service `azure-federated-credentials` de `platform-selfservice` (Terraform, `terraform/azure/federated-credentials`). Formato con IDs por defecto; `OIDC_SUBJECT_IDS=false` para nombres |
| `id-tools-<env>` | `repo:cvch29/platform-charts:environment:platform-tools-<env>` y `repo:cvch29/platform-workflows:environment:platform-tools-<env>` | **A mano** ([ver Configuración manual](./configuracion-manual.md)). El stack `identities` no las declara aunque el módulo `managed-identity` acepta `federated_credentials` |
| `id-wl-<servicio>-<env>` (stack `workload-identities`) | `system:serviceaccount:<namespace>:<servicio>` con issuer = OIDC del AKS | Terraform. No es OIDC de GitHub: es Workload Identity de los pods |
