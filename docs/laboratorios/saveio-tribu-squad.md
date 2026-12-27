---
title: "saveio-android · tribu y squad"
sidebar_label: "saveio · tribu y squad"
sidebar_position: 6
---

## 10.12 Más de una custom property en el `sub`

Se pueden incluir varias: cada una se agrega en **Custom property claims** de la organización (o con un `POST` por property) y se lista en `include_claim_keys` en el orden deseado.

Ejemplo con `tribu` y `squad`:

```bash
curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/cvch29/actions/oidc/customization/properties/repo" -d '{"custom_property_name":"squad"}'
curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/cvch29/app-saveio-android/actions/oidc/customization/sub" \
  -d '{"use_default":false,"include_claim_keys":["repository_owner_id","repo_property_tribu","repo_property_squad","context","job_workflow_ref"]}'
```

`sub` esperado (confirmar en el log):

```
repository_owner_id:192062919:repo_property_tribu:canales:repo_property_squad:<squad>:environment:lab-dev:job_workflow_ref:cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab
```

Qué cambia según las properties que se usen:

| Combinación | Una credencial por | Granularidad | Credenciales por identidad |
|---|---|---|---|
| `tribu` | tribu × environment | Toda la tribu comparte acceso | Pocas |
| `tribu` + `squad` | squad × environment | Cada squad, solo lo suyo | Una por squad: con muchos squads vuelve el límite de 20 por identidad, salvo que cada squad tenga su identidad |
| `tribu` + `dominio` (o `stack`) | tribu × dominio × environment | Ej. separar `mobile` de `backend` dentro de una tribu | Intermedio |

Cuidados:

- **El orden de `include_claim_keys` es el orden del `sub`**. Cambiarlo cambia el `sub` y rompe las credenciales.
- **Texto libre vs. lista cerrada**: `tribu` y `squad` son de texto libre; un error de tipeo (`Canales`, `canales `) produce otro `sub` y el login falla. `dominio`, `stack` y `branching` son listas cerradas y no tienen ese riesgo. Si se usa `squad` en el `sub`, conviene convertirla en lista cerrada o validarla en el self-service.
- **Repo sin valor**: no está documentado qué pasa con el `sub` si el repo no tiene valor en una property incluida (si la clave se omite o queda vacía). Probarlo antes de adoptarlo: un repo sin `squad` podría coincidir con otra credencial o con ninguna.
- **Quién edita las properties**: todas las que formen parte del `sub` deben ser editables solo por la organización.
- **Longitud**: cada property y `job_workflow_ref` alargan el `sub`. Las federated credentials de Entra tienen un límite de longitud del subject: comprobarlo con la combinación final.
- **Nombres de claim**: solo letras, números y guion bajo (`repo_property_<nombre>`). Una property con guion en el nombre no se puede usar en la plantilla.

Guía paso a paso en saveio-android: [10.13](#1013-guía-tribu--squad-en-app-saveio-android).

## 10.13 Guía: `tribu` + `squad` en `app-saveio-android`

Objetivo: que el `sub` incluya la tribu **y** el squad del repo, y que una credencial por squad dé acceso solo a los repos de ese squad, siempre desde el workflow central (`job_workflow_ref`).

Parte del estado de [10.11 B](./saveio-controles.md#b-opción-e-solo-el-workflow-central-job_workflow_ref): rama `oidc-lab` en saveio-android (jobs `lab` y `central`) y en platform-workflows (`oidc-lab-reusable.yml`), environment `lab-dev`, identidad `id-oidc-lab-dev` y `tribu` incluida en el token.

Ventana de riesgo: igual que antes, desde el paso 3 hasta el paso 9 no hay merges a `main` ni `release/**` en saveio-android, y se evita el nocturno de las 05:25 UTC.

### 1. Variables y estado

```bash
export GH_TOKEN=<PAT classic con admin:org y repo; solo en tu terminal>
ORG=cvch29
REPO=app-saveio-android
API=(-H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2026-03-10")
curl -sS "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/properties/values" | jq -r '.[] | "\(.property_name)=\(.value)"'
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
curl -sS "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/actions/oidc/customization/sub"
```

- `squad` debe tener valor en saveio-android. Si está vacía: Organization → Settings → Custom properties → `squad` del repo (o el self-service). Anotar el valor exacto (mayúsculas y espacios incluidos).
- La segunda llamada muestra las properties incluidas en el token (hoy `tribu`).

### 2. Incluir `squad` en el token

UI: Organization → Settings → Actions → **OIDC** → **Custom property claims** → seleccionar también `squad` → **Save custom property claims**. No tocar la sección «Subject claim» de esa página.

API equivalente:

```bash
curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" -d '{"custom_property_name":"squad"}'
```

Re-run all jobs de `oidc-lab`: en «Claims OIDC» aparece `"repo_property_squad": "<squad>"`. El `sub` no cambia todavía y el job `central` sigue entrando.

### 3. Plantilla con `tribu` y `squad`

```bash
curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/actions/oidc/customization/sub" \
  -d '{"use_default":false,"include_claim_keys":["repository_owner_id","repo_property_tribu","repo_property_squad","context","job_workflow_ref"]}'
curl -sS "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/actions/oidc/customization/sub"
```

### 4. Leer el `sub` nuevo

Re-run all jobs. En el job `central / lab`, «Claims OIDC» debería mostrar:

```
repository_owner_id:192062919:repo_property_tribu:canales:repo_property_squad:<squad>:environment:lab-dev:job_workflow_ref:cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab
```

Los dos logins fallan con `AADSTS700213` (esperado: `canales-lab-dev-central` no incluye `squad`). Anotar el `sub` exacto.

### 5. Credencial por squad

```bash
az identity federated-credential create -g rg-oidc-lab --identity-name id-oidc-lab-dev -n canales-<squad>-lab-dev-central \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "<sub exacto del job central / lab>"
```

El nombre de la credencial solo admite letras, números, guiones y guion bajo: si el squad tiene espacios, usar otra forma en `-n` (el `--subject` va igual que en el log).

Re-run all jobs. Esperado: `central / lab` **success**, `lab` **`AADSTS700213`**.

### 6. Prueba negativa: otro squad

1. Cambiar temporalmente `squad` de saveio-android a otro valor (ej. `squad-test`).
2. Re-run all jobs: el `sub` muestra `repo_property_squad:squad-test` y `central / lab` falla con `AADSTS700213`.
3. Devolver el valor original → Re-run → `central / lab` success.

Esto demuestra que dos squads de la misma tribu no comparten acceso.

### 7. Prueba de texto libre

1. Cambiar `squad` a la misma palabra con otra mayúscula o un espacio al final (ej. `<Squad>` o `<squad> `).
2. Re-run: anotar si el `sub` cambia y si el login falla.
3. Devolver el valor original.

Si falla, queda demostrado el riesgo de usar una property de texto libre en el `sub`.

### 8. Prueba: `squad` vacío

1. Quitar el valor de `squad` en saveio-android.
2. Re-run all jobs: anotar el `sub` de `central / lab` (¿desaparece `repo_property_squad`?, ¿queda `repo_property_squad:` vacío?, ¿falla el job?) y el resultado del login.
3. Devolver el valor original → Re-run → success.

Este comportamiento no está documentado por GitHub y es necesario conocerlo antes de adoptar `squad` en el `sub`: un repo sin squad no debería coincidir con ninguna credencial.

### 9. Revertir

```bash
curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/actions/oidc/customization/sub" -d '{"use_default":true}'
curl -sS "${API[@]}" "https://api.github.com/repos/${ORG}/${REPO}/actions/oidc/customization/sub"
```

Re-run: el `sub` vuelve a `repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev` (job `lab`) y el repo queda como estaba. La inclusión de `squad` en el token puede quedar; para quitarla:

```bash
curl -sS -X DELETE "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo/squad"
```

### 10. Resultados

| Prueba | Resultado |
|---|---|
| `repo_property_squad` aparece en el token (paso 2) | **Sí** (24-12-2026) |
| `sub` exacto con `tribu` + `squad` (paso 4) | **Sí**: `repository_owner_id:192062919:repo_property_tribu:canales:repo_property_squad:<squad>:environment:lab-dev:job_workflow_ref:cvch29/platform-workflows/.github/workflows/oidc-lab-reusable.yml@refs/heads/oidc-lab` |
| Login OK con la credencial por squad desde `central` (paso 5) | **Sí** |
| Login rechazado desde el workflow propio (`lab`) (paso 5) | **Sí** (`AADSTS700213`) |
| Otro squad rechazado (paso 6) | Pendiente |
| Mayúscula o espacio cambian el `sub` (paso 7) | Pendiente |
| `sub` y login con `squad` vacío (paso 8) | Pendiente |
| Repo vuelve al estado original (paso 9) | Pendiente |
