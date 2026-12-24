---
title: "Configuración manual paso a paso: id-tools-<env>"
sidebar_label: "Configuración manual"
sidebar_position: 3
---

Ejemplo para `dev`; para otro ambiente se cambia `dev` en todos los nombres. Todo se ejecuta con una cuenta con permisos sobre la suscripción y el grupo `rg-identities-<env>`.

## La identidad y sus roles (Terraform)

En el bloque `identities` de `environments/dev/terraform.tfvars`:

```hcl
identities = {
  deploy = ["aks-user", "aks-deploy", "functions", "apim"]
  tools  = ["aks-user", "aks-admin"]
}
```

`infra-dev` con `stack: identities` y `command: apply` crea `id-tools-dev` en `rg-identities-dev` con *Cluster User Role* y *RBAC Cluster Admin* sobre el AKS de dev. Outputs: `client_ids.tools`, `principal_ids.tools`.

## Datos de la identidad

```bash
az identity show -g rg-identities-dev -n id-tools-dev --query "{clientId:clientId, principalId:principalId, tenantId:tenantId}" -o table
az account show --query "{subscription:id, tenant:tenantId}" -o table
```

## Federated credential para `platform-charts`

Usada por `tools-install`, `tools-diagnose` y los `tool-*`:

```bash
az identity federated-credential create -g rg-identities-dev --identity-name id-tools-dev \
  -n gh-platform-charts-platform-tools-dev \
  --issuer https://token.actions.githubusercontent.com \
  --subject repo:cvch29/platform-charts:environment:platform-tools-dev \
  --audiences api://AzureADTokenExchange
```

## Federated credential para `platform-workflows`

Usada por `platform-tools-bootstrap` y `platform-tools-terraform`:

```bash
az identity federated-credential create -g rg-identities-dev --identity-name id-tools-dev \
  -n gh-platform-workflows-platform-tools-dev \
  --issuer https://token.actions.githubusercontent.com \
  --subject repo:cvch29/platform-workflows:environment:platform-tools-dev \
  --audiences api://AzureADTokenExchange
```

Para `platform-tools-terraform` la identidad necesita además *Storage Blob Data Contributor* sobre el contenedor del state.

Si el token llega con IDs ([ver Cómo funciona el login](./oidc-login.md)), el subject es `repo:cvch29@<owner_id>/platform-charts@<repo_id>:environment:platform-tools-dev`. Los IDs se obtienen con `gh api repos/cvch29/platform-charts --jq '.owner.id, .id'` o desde la UI.

## Environment en GitHub

En cada repo (`platform-charts` y `platform-workflows`) → Settings → Environments → `platform-tools-dev`:

| Tipo | Nombre | Valor |
|---|---|---|
| secret | `AZURE_CLIENT_ID` | `clientId` de 3.2 |
| secret | `AZURE_TENANT_ID` | tenant |
| secret | `AZURE_SUBSCRIPTION_ID` | suscripción del AKS |
| protección (prod) | Required reviewers | equipo de plataforma |
| protección (opcional) | Deployment branches | `main` |

En `platform-charts`, la variable de repo `AKS_RESOURCE_GROUP_<ENV>` solo hace falta si el grupo del AKS no es `rg-aks-<env>`.

## Prueba

`platform-charts` → Actions → `tool-istio` (o cualquier `tool-*`) → `cluster: aks-platform-dev`, `command: diagnose`. En el log:

- `Azure login · OIDC` termina sin error.
- `AKS credentials` imprime `Conectado a aks-platform-dev`.
