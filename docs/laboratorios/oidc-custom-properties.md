---
title: "Laboratorio: OIDC con custom properties"
sidebar_label: "Guía del laboratorio"
sidebar_position: 1
---

Guía práctica para probar la opción B de [OIDC con custom properties](../seguridad/custom-properties.md#opciones-a-comparar): subject del token con la custom property `tribu` y una federated credential por tribu en Azure. Todo se hace en un repo y una identidad de laboratorio, sin tocar las credenciales actuales.

**Ejecutada el 24-12-2026 en `app-saveio-android`**: procedimiento real, valores observados y resultados en la [sección 10](./saveio-preparacion.md).

## Qué se va a demostrar

1. El token trae la claim `repo_property_tribu`.
2. Con una plantilla de subject **a nivel repo**, el `sub` deja de depender del nombre del repo y pasa a depender de la tribu.
3. Una sola federated credential (`tribu` + environment) da acceso a cualquier repo de esa tribu.
4. Un repo de otra tribu, o el mismo repo con otra tribu, **no** obtiene acceso.

## Precauciones

- **No cambiar la plantilla de subject de la organización** (`PUT /orgs/{org}/actions/oidc/customization/sub`): cambia el `sub` de todos los repos y rompe todas las federated credentials actuales. En la prueba solo se usa la plantilla por repo.
- Incluir una custom property en el token a nivel organización **agrega** una claim a todos los tokens, pero no cambia el `sub` de nadie. Es seguro.
- El token de GitHub para la API lo exportas tú en tu terminal (`GH_TOKEN`). No lo pegues en chats, issues ni archivos.
- La identidad de laboratorio solo tiene *Reader* sobre un grupo vacío.

## 0. Requisitos

| Qué | Para qué |
|---|---|
| Admin de la organización `cvch29` | Incluir la custom property en el token |
| PAT classic con `admin:org` y `repo` (o `read:org` para consultar) en `GH_TOKEN` | Llamadas a la API |
| Permisos en la suscripción de dev para crear un grupo, una identidad y un rol | Lado Azure |
| Dos repos de laboratorio, ej. `oidc-lab-a` y `oidc-lab-b` | Prueba positiva y negativa |

Variables de la terminal para los comandos de abajo:

```bash
export GH_TOKEN=<tu PAT, escrito solo en tu terminal>
ORG=cvch29
API=(-H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2026-03-10")
```

## 1. Repos de laboratorio

1. Crear `oidc-lab-a` y `oidc-lab-b` (privados), con `github-repo-create` o desde la UI.
2. Custom property `tribu`: `oidc-lab-a` = `tribu-lab-1`, `oidc-lab-b` = `tribu-lab-2` (Settings de la organización → Custom properties, o el self-service).
3. En cada repo, environment `lab-dev` (sin reviewers).
4. En cada repo, `.github/workflows/oidc-lab.yml` con el contenido de la [sección 7](#7-workflow-de-laboratorio).

## 2. Lado Azure

```bash
az group create -n rg-oidc-lab -l eastus2 -o none
az identity create -g rg-oidc-lab -n id-oidc-lab-dev -o none
PID=$(az identity show -g rg-oidc-lab -n id-oidc-lab-dev --query principalId -o tsv)
RG_ID=$(az group show -n rg-oidc-lab --query id -o tsv)
az role assignment create --assignee-object-id "${PID}" --assignee-principal-type ServicePrincipal --role Reader --scope "${RG_ID}" -o none
az identity show -g rg-oidc-lab -n id-oidc-lab-dev --query "{clientId:clientId, tenantId:tenantId}" -o table
az account show --query id -o tsv
```

En el environment `lab-dev` de **ambos** repos: secrets `AZURE_CLIENT_ID` (de la identidad), `AZURE_TENANT_ID` y `AZURE_SUBSCRIPTION_ID`.

## 3. Línea base (modelo actual)

1. Correr `oidc-lab` en `oidc-lab-a` con `login: false`. En el step «Claims OIDC», anotar `sub`: será `repo:cvch29/oidc-lab-a:environment:lab-dev` (o el formato con IDs).
2. Crear la credencial clásica con **ese** subject exacto:

   ```bash
   az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n lab-a-default \
     --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
     --subject "<sub anotado>"
   ```

3. Correr con `login: true`: debe terminar con `az account show`. En `oidc-lab-b` debe fallar con `AADSTS700213`, porque esa credencial es solo del repo A.

## 4. Incluir `tribu` en el token

```bash
curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" \
  -d '{"custom_property_name":"tribu"}'
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
```

Esperado: `201` y luego la lista con `tribu`. `422` significa que ya estaba incluida. También se puede hacer desde la página de OIDC en los settings de Actions de la organización (en public preview).

Correr `oidc-lab` con `login: false` en `oidc-lab-a`: el step «Claims OIDC» debe mostrar `"repo_property_tribu": "tribu-lab-1"`. El `sub` no cambia.

## 5. Plantilla de subject por repo

En los dos repos de laboratorio, y **solo** en ellos:

```bash
for R in oidc-lab-a oidc-lab-b; do
  curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/${ORG}/${R}/actions/oidc/customization/sub" \
    -d '{"use_default":false,"include_claim_keys":["repository_owner_id","repo_property_tribu","context"]}'
  curl -sS "${API[@]}" "https://api.github.com/repos/${ORG}/${R}/actions/oidc/customization/sub"
done
```

- `repository_owner_id` amarra el subject a la organización (ID inmutable): otro owner con una tribu del mismo nombre no coincide.
- `repo_property_tribu` es la claim de la custom property.
- `context` agrega el environment (`environment:lab-dev`).

Correr `oidc-lab` con `login: false` en `oidc-lab-a` y anotar el `sub` nuevo. Debería ser parecido a `repository_owner_id:<id>:repo_property_tribu:tribu-lab-1:environment:lab-dev`, pero **el formato que vale es el que muestre el step**.

## 6. Credencial por tribu y pruebas

```bash
az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n tribu-lab-1-lab-dev \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "<sub nuevo de oidc-lab-a>"
```

| # | Prueba | Esperado |
|---|---|---|
| 1 | `oidc-lab-a` (`tribu-lab-1`), `login: true` | OK |
| 2 | `oidc-lab-b` (`tribu-lab-2`), `login: true` | Falla `AADSTS700213` |
| 3 | Cambiar `oidc-lab-b` a `tribu-lab-1` y volver a correr | OK, sin crear otra credencial |
| 4 | Devolver `oidc-lab-b` a `tribu-lab-2` | Falla de nuevo |
| 5 | Un job sin environment en `oidc-lab-a` | Falla (el `context` es la rama, no `environment:lab-dev`) |
| 6 | Quitar la plantilla de `oidc-lab-a` ([sección 8](#8-limpieza)) y correr | Falla con la credencial de tribu; funciona con `lab-a-default` |
| 7 | Una persona sin admin de organización intenta cambiar `tribu` en un repo | No puede (la propiedad es editable solo por la organización) |

La prueba 3 es la que demuestra el beneficio: una credencial por tribu y environment, no por repo.

### Opcional: restringir al workflow central (opción E)

Repetir la [sección 5](#5-plantilla-de-subject-por-repo) con `["repository_owner_id","repo_property_tribu","context","job_workflow_ref"]` y llamar al login desde un workflow reutilizable de otro repo. El `sub` incluirá la referencia del workflow reutilizable (`<org>/<repo>/.github/workflows/<archivo>@<ref>`). Solo ese workflow coincide con la credencial.

## 7. Workflow de laboratorio

`.github/workflows/oidc-lab.yml` en cada repo de laboratorio:

```yaml
name: oidc-lab

on:
  workflow_dispatch:
    inputs:
      login:
        description: "Probar el login a Azure (false = solo mostrar las claims del token)"
        type: boolean
        default: true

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
        if: inputs.login
        uses: azure/login@a641126d1b8aa4d1fa005f4f92df94a3a4c4c906 # v3.1.0
        with:
          client-id: ${{ secrets.AZURE_CLIENT_ID }}
          tenant-id: ${{ secrets.AZURE_TENANT_ID }}
          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}

      - name: Identity
        if: inputs.login
        run: az account show --query "{subscription:id, identity:user.name}" -o table
```

Solo se imprime el payload decodificado (claims), nunca el token ni su firma.

## 8. Limpieza

```bash
for R in oidc-lab-a oidc-lab-b; do
  curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/${ORG}/${R}/actions/oidc/customization/sub" -d '{"use_default":true}'
done
curl -sS -X DELETE "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo/tribu"
az group delete -n rg-oidc-lab --yes
unset GH_TOKEN
```

Quitar la inclusión de `tribu` es opcional: si se va a adoptar la opción, conviene dejarla.

## 9. Registro de resultados

| Pregunta | Resultado |
|---|---|
| ¿Aparece `repo_property_tribu` en el token? | |
| `sub` exacto con la plantilla por repo | |
| ¿Funcionó la credencial por tribu en otro repo de la misma tribu (prueba 3)? | |
| ¿Falló con otra tribu (pruebas 2 y 4)? | |
| ¿Falló sin environment (prueba 5)? | |
| ¿Quién puede cambiar `tribu`? (prueba 7) | |
| ¿Funcionó `job_workflow_ref` (opcional)? | |
| Plan disponible (¿lo permitió la organización?) | |

Con los resultados se decide en [oidc-github-actions.md](../seguridad/custom-properties.md#criterios-para-decidir): si se adopta, el siguiente paso es diseñar la migración (plantilla por repo con el self-service, credenciales por tribu en Terraform y, al final, la plantilla de organización).
