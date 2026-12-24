---
title: "saveio-android · controles"
sidebar_label: "saveio · controles"
sidebar_position: 5
---

Por qué hace falta: el workflow `oidc-lab` se ejecutó y obtuvo la identidad **desde una rama distinta de `main`**. GitHub lee el workflow del commit del evento (`push` a `oidc-lab`), y `lab-dev` no tiene reglas. Cualquiera con escritura en un repo de la tribu podría hacer lo mismo. Detalle de los controles en [oidc-github-actions.md, 8.7](../seguridad/controles.md).

## A. Restringir el environment a una rama

1. saveio-android → Settings → Environments → `lab-dev` → **Deployment branches and tags** → **Selected branches and tags** → solo `main`.
2. Re-run jobs de `oidc-lab` (rama `oidc-lab`).
3. Esperado: el job no arranca; GitHub lo rechaza por la regla del environment («Branch "oidc-lab" is not allowed to deploy to lab-dev»). No se emite token con `environment:lab-dev`.
4. Para seguir con la prueba B, cambiar la regla a `oidc-lab` (o quitarla).

## B. Opción E: solo el workflow central (`job_workflow_ref`)

Objetivo: que la identidad solo se obtenga si el token lo pide un workflow reutilizable de `platform-workflows`, no un workflow propio del repo.

1. **Workflow reutilizable** en `platform-workflows`, rama `oidc-lab`, archivo `.github/workflows/oidc-lab-reusable.yml`:

   ```yaml
   name: oidc-lab-reusable

   on:
     workflow_call:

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
             base64 -d <<< "$P" | jq '{sub, repository, environment, job_workflow_ref} + with_entries(select(.key | startswith("repo_property_")))'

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
             echo "### Login (reutilizable): $OUTCOME" >> "$GITHUB_STEP_SUMMARY"
   ```

   El environment y sus secrets son los del repo que llama (saveio-android). `platform-workflows` ya permite que otros repos de la organización usen sus workflows reutilizables.

2. **Llamada** desde saveio-android: agregar un segundo job a `oidc-lab.yml` en la rama `oidc-lab`:

   ```yaml
     central:
       permissions:
         contents: read
         id-token: write
       uses: cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@oidc-lab
       secrets: inherit
   ```

3. **Plantilla del repo** con `job_workflow_ref` al final:

   ```bash
   curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/cvch29/app-saveio-android/actions/oidc/customization/sub" \
     -d '{"use_default":false,"include_claim_keys":["repository_owner_id","repo_property_tribu","context","job_workflow_ref"]}'
   ```

4. Push a `oidc-lab` (o Re-run). Anotar el `sub` de los dos jobs:

   | Job | `job_workflow_ref` esperado |
   |---|---|
   | `lab` (workflow propio del repo) | `cvch29/app-saveio-android/.github/workflows/oidc-lab.yml@refs/heads/oidc-lab` |
   | `central` (reutilizable) | `cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab` |

5. **Credencial solo para el reutilizable**, con el `sub` exacto del job `central` (debería terminar en `:job_workflow_ref:cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab`):

   ```bash
   az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n canales-lab-dev-central \
     --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
     --subject "<sub del job central>"
   ```

6. Re-run. Esperado:

   | Job | Login |
   |---|---|
   | `central` | success |
   | `lab` | `AADSTS700213`: su `sub` lleva el workflow del propio repo y ninguna credencial lo acepta (la `canales-lab-dev` de [10.7](./saveio-tribu.md#107-credencial-por-tribu) ya no coincide porque el `sub` ahora incluye `job_workflow_ref`) |

En el modelo final la credencial apuntaría a `@refs/heads/main` (o a un tag) de los workflows reutilizables de `platform-workflows`, y la referencia que usan los repos (`uses: …@main`) debe coincidir exactamente.

## C. Revertir

Igual que [10.8](./saveio-resultados.md#108-pasos-que-cierran-la-prueba): plantilla con `{"use_default":true}`, quitar la regla o borrar `lab-dev`, borrar la rama `oidc-lab` en los dos repos y `rg-oidc-lab`.

## Resultados de los controles

| Prueba | Resultado |
|---|---|
| A. Environment restringido a `main` rechaza el job de la rama `oidc-lab` | Pendiente |
| B. `sub` del job `central` con `job_workflow_ref` | **Sí** (24-12-2026): el `sub` termina en `:job_workflow_ref:cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab` |
| B. Login OK solo desde el reutilizable | **Sí**: `central / lab` entra con `canales-lab-dev-central` |
| B. Login rechazado desde el workflow propio del repo | **Sí**: `lab` falla con `AADSTS700213` con la misma tribu y el mismo environment |

Conclusión de B: con `job_workflow_ref` en el `sub`, la identidad solo se obtiene desde el workflow central aprobado (repo, archivo y referencia exactos). Un workflow escrito en el repo de la tribu, aunque use el mismo environment, no la obtiene. En el modelo final la referencia sería `@refs/heads/main` o un tag de `platform-workflows`, y los repos deben llamar exactamente a esa referencia.
