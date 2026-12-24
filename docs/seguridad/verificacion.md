---
title: "Verificación, errores y límites"
sidebar_label: "Verificación y errores"
sidebar_position: 5
---

## Verificación

```bash
az identity federated-credential list -g rg-identities-dev --identity-name id-tools-dev \
  --query "[].{name:name, subject:subject, issuer:issuer}" -o table
PID=$(az identity show -g rg-identities-dev -n id-tools-dev --query principalId -o tsv)
az role assignment list --assignee "${PID}" --all --query "[].{role:roleDefinitionName, scope:scope}" -o table
```

Esperado: las dos federated credentials de la [configuración manual](./configuracion-manual.md) y los dos roles sobre el AKS.

## Errores frecuentes

| Error | Causa | Solución |
|---|---|---|
| `AADSTS700213: No matching federated identity record found for presented assertion subject …` | El subject del token no coincide con ninguna federated credential (otro environment, otro repo, formato con IDs o sin IDs) | Comparar el subject del log con `federated-credential list` y crear la que falta |
| `Unable to get ACTIONS_ID_TOKEN_REQUEST_URL` | El job no tiene `permissions: id-token: write` (en un reutilizable, también el job que llama) | Agregar el permiso |
| `client-id, tenant-id y subscription-id deben ser UUID` | Falta algún secret en el environment o el job no tiene environment | Revisar el environment `platform-tools-<env>` |
| `az aks get-credentials` → `AuthorizationFailed` | Falta *Cluster User Role* en ese AKS, o el grupo o el nombre están mal | Sección 4; revisar `cluster` y `resource-group` |
| `kubectl` → `Forbidden` | Falta *RBAC Cluster Admin* (o el rol no propagó, puede tardar minutos) | Sección 4 |
| `No se puede deducir el ambiente de …` | El nombre del AKS no termina en `-dev`, `-qa`, `-prod` o `-tools` | Usar el nombre real del AKS |

## Límites del modelo actual

- **20 federated credentials por identidad** (límite de Azure). Con una credencial por repo y environment, `id-deploy-dev` admite como mucho ~20 repos de servicio (menos si se suman ramas de CI). Es la razón principal para probar otro modelo.
- **Una credencial por combinación exacta** (repo, environment): cada repo nuevo requiere correr el self-service.
- **Sin agrupación por tribu o squad**: todas las tribus comparten `id-deploy-<env>`; no hay mínimo privilegio por equipo.
- **Manuales**: las de `id-tools-<env>` no están en Terraform.
