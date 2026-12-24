---
title: "saveio-android · preparación"
sidebar_label: "saveio · preparación"
sidebar_position: 2
---

La prueba se hizo en un repo real, `cvch29/app-saveio-android` (tribu `canales`), en lugar de los repos de laboratorio. Esta sección registra el procedimiento tal como se ejecutó, los valores observados y lo que queda por hacer.

## 10.1 Riesgos del repo real y cómo se acotaron

| Pieza de saveio-android | Usa el token OIDC | Riesgo mientras la plantilla del repo está cambiada |
|---|---|---|
| `workflow-dev` (push a `main`) | Sí: GCP Workload Identity Federation (Firebase App Distribution) y atestaciones. Azure no: `secrets-provider` por defecto es `hv` | Si el WIF de GCP filtra por `sub`, la distribución falla |
| `workflow-pr` (PR y nocturno 05:25 UTC) | Sí, en algunos jobs | Ídem |
| `workflow-qa` (push a `release/**`) y `workflow-prod` | Sí | Ídem |

Medidas: todo en una rama `oidc-lab` que no se mergea (no dispara ningún pipeline del repo), environment nuevo `lab-dev`, identidad de laboratorio sin permisos útiles y ventana corta sin merges a `main` ni `release/**`, lejos de las 05:25 UTC. La plantilla se revierte el mismo día (10.8).

## 10.2 Azure

```bash
az group create -n rg-oidc-lab -l eastus2 -o none
az identity create -g rg-oidc-lab -n id-oidc-lab-dev -o none
PID=$(az identity show -g rg-oidc-lab -n id-oidc-lab-dev --query principalId -o tsv)
RG_ID=$(az group show -n rg-oidc-lab --query id -o tsv)
az role assignment create --assignee-object-id "${PID}" --assignee-principal-type ServicePrincipal --role Reader --scope "${RG_ID}" -o none
```

Sin el rol *Reader*, el intercambio OIDC funciona pero `azure/login` falla con «No subscriptions found».

| Dato | Valor |
|---|---|
| Identidad | `id-oidc-lab-dev` en `rg-oidc-lab` |
| `AZURE_CLIENT_ID` | client ID de `id-oidc-lab-dev` (`az identity show -g rg-oidc-lab -n id-oidc-lab-dev --query clientId -o tsv`) |
| `AZURE_TENANT_ID` | `349ca186-6d72-4e21-9798-0707d7bf127c` |
| `AZURE_SUBSCRIPTION_ID` | suscripción de dev (`az account show --query id -o tsv`) |

## 10.3 GitHub: environment y workflow

1. saveio-android → Settings → Environments → `lab-dev` (sin reviewers) con los tres secrets de [10.2](#102-azure).
2. Rama `oidc-lab` con `.github/workflows/oidc-lab.yml`. Se dispara con **push a la rama** porque `workflow_dispatch` solo aparece en la UI para workflows de la rama por defecto, y mergear a `main` habría disparado `workflow-dev`. Para repetir: **Re-run jobs**.

```yaml
name: oidc-lab

on:
  push:
    branches: [oidc-lab]

permissions:
  contents: read

jobs:
  lab:
    runs-on: ubuntu-24.04
    environment: lab-dev
    permissions:
      contents: read
      id-token: write
    steps:
      - name: Claims OIDC
        run: |
          set -euo pipefail
          T=$(curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=api://AzureADTokenExchange" | jq -r .value)
          P=$(cut -d. -f2 <<< "$T" | tr '_-' '/+')
          while (( ${#P} % 4 )); do P+="="; done
          base64 -d <<< "$P" | jq '{sub, aud, repository, repository_id, repository_owner_id, environment, job_workflow_ref} + with_entries(select(.key | startswith("repo_property_")))'

      - name: Azure login
        id: login
        continue-on-error: true
        uses: azure/login@a641126d1b8aa4d1fa005f4f92df94a3a4c4c906 # v3.1.0
        with:
          client-id: ${{ secrets.AZURE_CLIENT_ID }}
          tenant-id: ${{ secrets.AZURE_TENANT_ID }}
          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}

      - name: Resultado
        env:
          OUTCOME: ${{ steps.login.outcome }}
        run: |
          echo "### Login: $OUTCOME" >> "$GITHUB_STEP_SUMMARY"
          [[ "$OUTCOME" != success ]] || az account show --query "{subscription:id, identity:user.name}" -o table
```

`azure/login` también imprime el subject que presenta («Federated token details: subject claim …»), útil para comparar con la federated credential.
