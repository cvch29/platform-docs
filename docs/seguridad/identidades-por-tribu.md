---
title: "Identidades por unidad, equipo y dominio"
sidebar_label: "Identidades por unidad"
sidebar_position: 7
sidebar_class_name: badge-new
---

Los pipelines de las aplicaciones entran a Azure con una identidad por **unidad + equipo + dominio + ambiente** (y por stack en los dominios que lo separan, como `mobile`). La eligen las custom properties del repo, no un secret por repo: una federated credential por stack cubre todos los repos con la misma combinación.

:::tip Modelo de propiedad
Qué es una unidad, un equipo y un proyecto, y cómo se dan de alta de punta a punta: [Propiedad](/modelo/propiedad) y [Alta de una unidad, equipo y repo](/modelo/alta).
:::

## Modelo

| Pieza | Valor |
|---|---|
| Identidad | `id-gh-<unidad>-<equipo>-<dominio>[-<stack>]-<env>` en `rg-tribus-<env>`. El stack va en el nombre solo en los dominios con una identidad por stack (`mobile`: `id-gh-canales-squad-test-mobile-android-dev`) |
| Subject | `repository_owner_id:<org>:repo_property_unidad:<unidad>:repo_property_equipo:<equipo>:repo_property_dominio:<dominio>:repo_property_stack:<stack>:environment:<env>` |
| Key Vault | `kv-<codigo de la unidad>-<código>-<env>` (`prd` en prod), uno por unidad, dominio y ambiente, con private endpoint. `codigo` sale de `catalog/unidades.json` (ej. `cdig`, `ctra`, `coe`) y el código del dominio de `catalog/dominios.json`: `key_vault` del dominio (`ms`, `api`, `fun`) o, en los dominios con `key_vault_por_stack`, el del stack (`mobile`: `android`, `ios`, `rn`). Ej. `kv-cdig-android-dev` |
| Permisos | los del dominio en `catalog/dominios.json`; `key-vault-secrets` apunta al Key Vault de la unidad y su dominio |
| Client ID | variable de organización `AZURE_GH_IDENTITIES`, clave `<unidad>/<equipo>/<dominio>/<stack>/<env>` (una por cada stack que cubre la identidad) |

| Dominio | Permisos |
|---|---|
| `mobile` (una identidad por stack: `android`, `ios`, `react-native`) | Key Vault Secrets User sobre el Key Vault de la unidad y su stack |
| `backend-ms` | Key Vault Secrets User, AcrPush, AKS Cluster User |
| `backend-api` | Key Vault Secrets User, API Management Service Contributor |
| `backend-fun` | Key Vault Secrets User, Website Contributor sobre las Function Apps |

:::warning Aislamiento de secretos
Dentro de una unidad, todos sus equipos y dominios ven los mismos secretos. La identidad separa por equipo y dominio el acceso a AKS, ACR, APIM y Functions; los secretos solo se separan por unidad.
:::

## Requisito único en la organización

Las custom properties `unidad`, `equipo`, `dominio` y `stack` tienen que estar habilitadas para el token OIDC en la configuración de Actions OIDC de la organización (lo hace un admin de la org, una sola vez). Sin eso, GitHub rechaza la plantilla del subject con *The following repository properties are not opted-in for OIDC token inclusion*. La API equivalente es `POST /orgs/{org}/actions/oidc/customization/properties/repo` con `{"custom_property_name": "<propiedad>"}` (permiso *Administration* de la organización).

## Pedir una identidad

En `platform-infrastructure`, **Actions → github-identity → Run workflow**:

| Input | Ejemplo |
|---|---|
| `unidad` | `canales-digitales` |
| `equipo` | `squad-test` |
| `dominio` | `mobile` |
| `stack` | `android` (solo en dominios con una identidad por stack; vacío en los demás) |
| `ambientes` | `dev` |
| `accion` | `alta` |

Con `accion: alta` el workflow abre el PR y muestra, en modo `dry-run`, qué repos cambiarían de subject. No cambia nada en los repos.

```mermaid
flowchart LR
  A[github-identity] --> B{Catálogo y custom property dominio}
  B -- inválido --> X[Falla con el motivo]
  B -- válido --> C[PR con registro.json]
  C --> D[Plan de unidades en el PR]
  D --> E[Merge]
  E --> F[infra-env aplica con aprobación]
  F --> G[AZURE_GH_IDENTITIES actualizada]
  G --> H[github-identity con accion: subject y subject: aplicar]
```

1. El workflow valida la combinación contra `catalog/unidades.json` (el equipo debe ser de la unidad) y `catalog/dominios.json`, comprueba que el dominio sea un valor permitido de la custom property y lista los repos que hoy la tienen.
2. Abre un PR con `environments/<env>/tribus/registro.json`. El PR planifica el stack `unidades`.
3. Al hacer merge, `infra-<env>` crea la identidad (y el Key Vault de la unidad si es la primera) y publica el client ID en `AZURE_GH_IDENTITIES`.
4. Con la identidad ya creada y publicada, vuelve a ejecutar `github-identity` con `accion: subject` y `subject: aplicar` para que el token de esos repos tenga el subject nuevo. Esa ejecución no abre PR ni toca el registro; con `subject: dry-run` solo muestra qué repos cambiarían.

:::danger Cambiar la plantilla del subject corta el login actual
Desde ese momento, las federated credentials con el subject por defecto (`repo:<org>/<repo>:environment:<env>`) dejan de servirle al repo. Hazlo cuando la identidad nueva ya exista y el Key Vault de la unidad tenga los secretos.
:::

## En los pipelines

Los workflows de build, deploy y empaquetado pasan `identities: ${{ vars.AZURE_GH_IDENTITIES }}` a `shared/azure-login` y `shared/platform-secrets-kv`:

- `azure-login` pide el token OIDC, lee `repo_property_unidad`, `repo_property_equipo`, `repo_property_dominio`, `repo_property_stack` y `environment` y busca esa clave en la variable.
- Si la encuentra, hace login con esa identidad y entrega el Key Vault de la unidad; `load-secrets-kv` lee de ahí en vez del Key Vault de `secrets-kv/<tipo>.yml`.
- Si el repo no tiene las propiedades o la combinación no está registrada, usa `AZURE_CLIENT_ID` como hasta ahora.

Los workflows de chaos y de pruebas de carga y regresión siguen con su identidad propia, que tiene permisos sobre los namespaces `litmus` y `k6`. Un repo que los use necesita esas credenciales con el subject nuevo antes de cambiar su plantilla.

## Reglas y límites

| Regla | Por qué |
|---|---|
| `codigo` de la unidad en minúscula, sin guiones, de 2 a 5 caracteres | `kv-<codigo>-android-prd` no puede pasar de 24 caracteres |
| No se da de baja la última identidad de una unidad en un ambiente | El Key Vault tiene `prevent_destroy` y la protección de purga reserva su nombre 90 días |
| Unidades y equipos nuevos: PR a `catalog/unidades.json` (`tipo` tribu o coe, `codigo` corto, `equipos`, `secrets_officer_group` opcional) y, si es una unidad nueva, al valor permitido de la custom property `unidad` | El equipo tiene que pertenecer a la unidad; las custom properties no lo garantizan. `proyecto` es informativo y no entra en la identidad |
| Dominio nuevo: `catalog/dominios.json` y valores permitidos de la custom property | `workflows-self-service-github-org-custom-properties` agrega el valor sin quitar los existentes |
| Solo los actores de la organización editan las custom properties | Quien cambia `unidad`, `equipo`, `dominio` o `stack` de un repo cambia sus accesos en Azure |

## Pruebas del piloto

| Prueba | Resultado esperado |
|---|---|
| Login desde un repo con la combinación registrada | OK, con la identidad `id-gh-…` |
| Cambiar el `equipo` del repo a otro | Falla con `AADSTS700213` |
| Repo sin `dominio` | Usa `AZURE_CLIENT_ID` (o falla si no lo tiene) |
| Plantilla con las claves en otro orden | Falla con `AADSTS700213` |
| Leer un secreto del Key Vault de otra unidad | 403 |
