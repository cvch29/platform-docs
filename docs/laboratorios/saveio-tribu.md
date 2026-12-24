---
title: "saveio-android · claim tribu"
sidebar_label: "saveio · tribu"
sidebar_position: 3
---

## 10.4 Línea base: token sin cambios

Primer run, sin credencial. Claims observadas:

```json
{
  "sub": "repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev",
  "aud": "api://AzureADTokenExchange",
  "repository": "cvch29/app-saveio-android",
  "repository_id": "1505044631",
  "repository_owner_id": "192062919",
  "environment": "lab-dev",
  "job_workflow_ref": "cvch29/app-saveio-android/.github/workflows/oidc-lab.yml@refs/heads/oidc-lab"
}
```

Error de Azure, esperado:

```
AADSTS700213: No matching federated identity record found for presented assertion subject
'repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev'.
```

Hallazgo: el repo ya usa el **formato de subject con IDs inmutables** (`repo:<org>@<owner_id>/<repo>@<repo_id>:…`) aunque la casilla «Use immutable subject claim» de la organización está desmarcada. Las credenciales se crean siempre con el `sub` que muestra el log, no con el que se supone.

Credencial de línea base:

```bash
az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n saveio-default \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev"
```

Re-run: **Login: success**.

## 10.5 Incluir `tribu` en el token (organización)

Se hizo desde la UI: Organization → **Settings** → **Actions** → **OIDC** («OIDC configuration»), sección **Custom property claims** → seleccionar `tribu` → **Save custom property claims**. Equivale a:

```bash
curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/cvch29/actions/oidc/customization/properties/repo" -d '{"custom_property_name":"tribu"}'
```

La misma página tiene arriba la sección **Subject claim**: es la plantilla de **toda la organización**. No se toca ni se guarda (cambiaría el `sub` de todos los repos). El texto `repo, context, ref` que muestra el campo es un ejemplo, no la plantilla activa: si lo fuera, el `sub` observado incluiría `ref:`.

Re-run: aparece la claim y el `sub` no cambia; el login sigue en success.

```json
{
  "sub": "repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev",
  "repo_property_tribu": "canales"
}
```

## 10.6 Plantilla de subject solo en el repo

```bash
curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/cvch29/app-saveio-android/actions/oidc/customization/sub" \
  -d '{"use_default":false,"include_claim_keys":["repository_owner_id","repo_property_tribu","context"]}'
curl -sS "${API[@]}" "https://api.github.com/repos/cvch29/app-saveio-android/actions/oidc/customization/sub"
```

Re-run: `sub` nuevo, sin el nombre del repo; el login falla con `AADSTS700213` (esperado, `saveio-default` tiene el subject viejo).

```json
{
  "sub": "repository_owner_id:192062919:repo_property_tribu:canales:environment:lab-dev",
  "repository": "cvch29/app-saveio-android",
  "repository_owner_id": "192062919",
  "environment": "lab-dev",
  "repo_property_tribu": "canales"
}
```

Formato confirmado: `<clave>:<valor>` por cada clave de `include_claim_keys`, en el mismo orden, unidos con `:`; `context` aporta `environment:<nombre>`.

## 10.7 Credencial por tribu

```bash
az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n canales-lab-dev \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "repository_owner_id:192062919:repo_property_tribu:canales:environment:lab-dev"
```

Re-run: **Login: success**. La credencial no menciona ningún repo: cualquier repo de la organización con `tribu = canales`, la misma plantilla y un job en el environment `lab-dev` obtiene esta identidad.
