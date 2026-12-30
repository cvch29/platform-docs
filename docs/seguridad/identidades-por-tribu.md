---
title: "Identidades por vertical, squad o team y technology"
sidebar_label: "Identidades por vertical"
sidebar_position: 7
sidebar_class_name: badge-new
---

Los pipelines de las aplicaciones entran a Azure con una identidad por **vertical + squad o team + technology + ambiente**. La eligen las custom properties del repo (`cp_vertical`, `cp_squad` o `cp_team`, `cp_technology`), no un secret por repo: una federated credential cubre todos los repos con la misma combinación.

:::tip Modelo de propiedad
Qué propiedades tiene un repo y cómo se fijan: [Custom properties](/modelo/custom-properties).
:::

## Modelo

| Pieza | Valor |
|---|---|
| Identidad | `id-gh-<vertical>-<squad o team>-<technology>-<env>` en `rg-tribus-<env>`. Ej. `id-gh-tribu-canales-digitales-cash-android-dev` |
| Subject | `repository_owner_id:<org id>:repo_property_cp_vertical:<vertical>:repo_property_cp_squad:<squad>:repo_property_cp_technology:<technology>:environment:<env>`. Con team, `repo_property_cp_team:<team>` en lugar de `cp_squad` |
| Key Vault | `kv-<codigo de la vertical>-<key_vault de la technology>-<env>` (`prd` en prod), con private endpoint. `codigo` sale de `catalog/verticales.json` (ej. `cdig`, `ctra`, `coeia`) y `key_vault` de `catalog/tecnologias.json` (`ms`, `fun`, `api`, `android`, `ios`, `rn`). Ej. `kv-cdig-android-dev` |
| Permisos | `grants` de la technology en `catalog/tecnologias.json`; `key-vault-secrets` apunta al Key Vault de la vertical y su technology |
| Client ID | variable de organización `AZURE_GH_IDENTITIES`, clave `<vertical>/<squad o team>/<technology>/<env>` |

| Technology | Key Vault | Permisos |
|---|---|---|
| `java` · `nodejs` · `golang` | `ms` | Key Vault Secrets User, AcrPush, AKS Cluster User |
| `python` | `fun` | Key Vault Secrets User, Website Contributor sobre las Function Apps |
| `openapi` | `api` | Key Vault Secrets User, API Management Service Contributor |
| `android` · `ios` · `react-native` | `android` · `ios` · `rn` | Key Vault Secrets User |

:::warning Aislamiento de secretos
Dentro de una vertical, todos sus squads y teams con technologies del mismo Key Vault ven los mismos secretos (ej. los backends `java`, `nodejs` y `golang` comparten `kv-<codigo>-ms-<env>`). La identidad separa por squad o team el acceso a AKS, ACR, APIM y Functions; los secretos se separan por vertical y Key Vault.
:::

## Requisito único en la organización

Las custom properties `cp_vertical`, `cp_squad`, `cp_team` y `cp_technology` tienen que estar habilitadas para el token OIDC en la configuración de Actions OIDC de la organización (lo hace un admin de la org, una sola vez). Sin eso, GitHub rechaza la plantilla del subject con *The following repository properties are not opted-in for OIDC token inclusion*. Los comandos están en [Custom properties](/modelo/custom-properties#habilitarlas-en-el-token-oidc).

## Pedir una identidad

En `platform-infrastructure`, **Actions → github-identity → Run workflow**:

| Input | Ejemplo |
|---|---|
| `vertical` | `tribu-canales-digitales` |
| `squad` | `cash` (vacío si el repo usa team) |
| `team` | vacío (o `apificacion` si el repo usa team) |
| `technology` | `android` |
| `ambientes` | `dev` |
| `accion` | `alta` |

Squad y team son excluyentes: el workflow falla si vienen los dos o ninguno. Con `accion: alta` abre el PR y muestra, en modo `dry-run`, qué repos cambiarían de subject. No cambia nada en los repos.

```mermaid
flowchart LR
  A[github-identity] --> B{Catálogos y custom properties}
  B -- inválido --> X[Falla con el motivo]
  B -- válido --> C[PR con registro.json]
  C --> D[Plan del stack tribus en el PR]
  D --> E[Merge]
  E --> F[infra-env aplica con aprobación]
  F --> G[AZURE_GH_IDENTITIES actualizada]
  G --> H[github-identity con accion: subject y subject: aplicar]
```

1. El workflow valida la combinación contra `catalog/verticales.json` (el squad o team debe ser de la vertical) y `catalog/tecnologias.json`, comprueba que los valores estén permitidos en las custom properties y lista los repos que hoy tienen esa combinación.
2. Abre un PR con `environments/<env>/tribus/registro.json`. El PR planifica el stack `tribus`.
3. Al hacer merge, `infra-<env>` crea la identidad (y el Key Vault de la vertical si es el primero de esa technology) y publica el client ID en `AZURE_GH_IDENTITIES`.
4. Con la identidad ya creada y publicada, vuelve a ejecutar `github-identity` con `accion: subject` y `subject: aplicar` para que el token de esos repos tenga el subject nuevo. Esa ejecución no abre PR ni toca el registro; con `subject: dry-run` solo muestra qué repos cambiarían.

Una entrada del registro:

```json
[
  { "vertical": "tribu-canales-digitales", "squad": "cash", "technology": "android" },
  { "vertical": "coe-cloud", "team": "apificacion", "technology": "openapi" }
]
```

:::danger Cambiar la plantilla del subject corta el login actual
Desde ese momento, las federated credentials con el subject anterior dejan de servirle al repo. Hazlo cuando la identidad nueva ya exista y el Key Vault de la vertical tenga los secretos.
:::

## En los pipelines

Los workflows de build, deploy y empaquetado pasan `identities: ${{ vars.AZURE_GH_IDENTITIES }}` a `shared/azure-login` y `shared/platform-secrets-kv`:

- `azure-login` pide el token OIDC, lee `repo_property_cp_vertical`, `repo_property_cp_squad` (o `repo_property_cp_team`), `repo_property_cp_technology` y `environment` y busca esa clave en la variable.
- Si la encuentra, hace login con esa identidad y entrega el Key Vault de la vertical; `load-secrets-kv` lee de ahí en vez del Key Vault de `secrets-kv/<tipo>.yml`.
- Si el repo no tiene las propiedades o la combinación no está registrada, usa `AZURE_CLIENT_ID` como hasta ahora.

Los workflows de chaos y de pruebas de carga y regresión siguen con su identidad propia, que tiene permisos sobre los namespaces `litmus` y `k6`. Un repo que los use necesita esas credenciales con el subject nuevo antes de cambiar su plantilla.

## Reglas y límites

| Regla | Por qué |
|---|---|
| `codigo` de la vertical en minúscula, sin guiones, de 2 a 5 caracteres | `kv-<codigo>-android-prd` no puede pasar de 24 caracteres |
| No se da de baja la última identidad de una vertical en un ambiente | El Key Vault tiene `prevent_destroy` y la protección de purga reserva su nombre 90 días |
| Verticales, squads y teams nuevos: PR a `catalog/verticales.json` (`codigo` corto, `squads`, `teams`, `secrets_officer_group` opcional) y al valor permitido de `cp_vertical`, `cp_squad` o `cp_team` | El squad o team tiene que pertenecer a la vertical; las custom properties no lo garantizan. `proyecto` es informativo y no entra en la identidad |
| Technology nueva: `catalog/tecnologias.json` (`key_vault`, `grants`) y valor permitido de `cp_technology` | `workflows-self-service-github-org-custom-properties` agrega el valor sin quitar los existentes |
| Solo los actores de la organización editan las custom properties | Quien cambia `cp_vertical`, `cp_squad`, `cp_team` o `cp_technology` de un repo cambia sus accesos en Azure |

## Pruebas del piloto

| Prueba | Resultado esperado |
|---|---|
| Login desde un repo con la combinación registrada | OK, con la identidad `id-gh-…` |
| Cambiar el `cp_squad` del repo a otro | Falla con `AADSTS700213` |
| Repo sin `cp_technology` | Usa `AZURE_CLIENT_ID` (o falla si no lo tiene) |
| Repo con `cp_squad` y `cp_team` | `repo-properties` advierte y no se resuelve identidad |
| Plantilla con las claves en otro orden | Falla con `AADSTS700213` |
| Leer un secreto del Key Vault de otra vertical | 403 |
