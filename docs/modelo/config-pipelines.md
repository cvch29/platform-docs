---
title: "Variables y secretos de los pipelines"
sidebar_label: "Variables y secretos"
sidebar_position: 5.5
sidebar_class_name: badge-new
---

Los builds de mobile, microservicios y Functions cargan sus variables y secretos desde archivos YAML versionados en `platform-workflows`, antes de compilar. Los archivos se organizan en tres capas, de lo general a lo específico, y la app no declara nada nuevo: la capa intermedia sale de las custom properties del repo.

| Carpeta | Qué carga | Action |
|---|---|---|
| `env-vars/` | Variables no secretas por ambiente | `shared/platform-config` → `load-vars` |
| `secrets-hv/` | Secretos de HashiCorp Vault (AppRole) | `shared/platform-secrets-hv` → `secrets-hv-plan` → `load-secrets` |
| `secrets-kv/` | Secretos de Azure Key Vault (OIDC o service principal) | `shared/platform-secrets-kv` → `load-secrets-kv` |

El ambiente sale del pipeline: dev → `desarrollo`, qa → `calidad`, prod → `produccion`. Los secretos se cargan según la variable `SECRETS_PROVIDER` del repo o de la organización (`hv`, `kv` o `none`; por defecto `hv`).

### Login a Azure según `SECRETS_PROVIDER`

| `SECRETS_PROVIDER` | Secretos de la app | Login a Azure de los pipelines de apps |
|---|---|---|
| `hv` (por defecto) | HashiCorp Vault | Service principal con `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID` y `AZURE_SUBSCRIPTION_ID` leídos de Vault |
| `kv` | Azure Key Vault | OIDC (`AZURE_CLIENT_ID_<X>` o la identidad de la vertical en `AZURE_GH_IDENTITIES`) |
| `none` | Ninguno | OIDC |

- El service principal se declara en `secrets-hv/backend-ms.yml`, `backend-fun.yml` y `backend-api.yml`, en el path `apps-integradas/plataforma/azure` del mount de cada ambiente (keys `client_id`, `client_secret`, `tenant_id`, `subscription_id`). Una capa más específica puede reemplazarlo para una vertical o una app.
- Un solo service principal por ambiente con los permisos que necesitan los pipelines (push a ACR, AKS, Functions, APIM). Con `hv` no hacen falta `AZURE_CLIENT_ID_CI/DEV/QA` ni `AZURE_CLIENT_SECRET_*`.
- Los jobs que no cargan secretos (deploy, pruebas, chaos) leen solo para el login los secretos de plataforma con `shared/platform-azure-login`.
- Si falta alguno de los cuatro valores, el login falla con el nombre de los que faltan.
- Los workflows de plataforma y autoservicio no cambian: siguen con `AZURE_AUTH_TYPE`.

## Capas

| Orden | Archivo | Para qué | Ejemplo |
|---|---|---|---|
| 1 | `<tipo>.yml` | Lo común a todas las apps del tipo | `secrets-kv/mobile-android.yml` |
| 2 | `<tipo>-<vertical>-<technology>.yml` | Lo común a una vertical y una technology | `secrets-kv/backend-ms-tribu-canales-tradicionales-java.yml` |
| 3 | `apps/<app-config>.yml` | Lo propio de una app | `secrets-kv/apps/ms-products-tbd.yml` |

- **Gana la capa más específica.** Si una variable o un `env` se repite, vale el de la capa de más abajo.
- **Todas son opcionales.** Las que no existen se omiten; si no existe ninguna, el job sigue sin cargar nada.
- **`<tipo>`** es el del workflow (`mobile-android`, `mobile-ios`, `backend-ms`, `backend-fun`).
- **`<vertical>` y `<technology>`** son las custom properties `cp_vertical` y `cp_technology` del repo. Si faltan o no son válidas, se omite la capa 2 con un warning.
- **`<app-config>`** es por defecto el nombre del repo. Dos apps pueden compartir uno (`app-android` y `app-ios` usan `products-cart`).
- **La capa 3 nace con el repo.** `github-repo-create` y `github-repo-adopt` abren un PR con los tres `apps/<repo>.yml` vacíos (`backend-ms`, `backend-fun` y `mobile`); el equipo los completa en ese PR o en uno posterior.

```text
backend-ms.yml  →  backend-ms-tribu-canales-tradicionales-java.yml  →  apps/ms-products-tbd.yml
   general                  vertical + technology                         app (gana)
```

## Variables (`env-vars/`)

Cada archivo tiene `defaults` (todos los ambientes) y `environments.<ambiente>`, que pisa a `defaults`. Las capas se aplican en orden.

```yaml title="env-vars/mobile-ios-tribu-canales-digitales-ios.yml"
apiVersion: platform/v1
defaults:
  REALM_PATH:
    value: canales-digitales
  MIN_IOS_VERSION:
    value: "15.0"
environments:
  desarrollo:
    APNS_ENVIRONMENT:
      value: development
  produccion:
    APNS_ENVIRONMENT:
      value: production
```

Con `env-vars/apps/products-cart.yml` definiendo `MIN_IOS_VERSION: "16.0"`, el build de iOS de `tribu-canales-digitales` en `calidad` queda así:

| Variable | Valor | Capa |
|---|---|---|
| `AM_URL`, `API_URL`, `APPLE_APP_ID` | los de la base | `mobile-ios.yml` |
| `REALM_PATH` | `canales-digitales` (la base dice `alpha`) | vertical + technology |
| `APNS_ENVIRONMENT` | `production` | vertical + technology |
| `MIN_IOS_VERSION` | `16.0` | app |

Lo sensible no va aquí: va en `secrets-hv/` o `secrets-kv/`.

## Secretos de Azure Key Vault (`secrets-kv/`)

Cada secreto declara `env` (la variable), `key` (el secreto) y, opcional, `output` (`type: text | file`, `filename`, `decoding: base64`, `quoted`). El nombre leído es `<prefix>--<key>`.

| Dónde se declara el Key Vault | Alcance |
|---|---|
| `keyvault.names.<ambiente>` o `keyvault.name` del archivo | Los secretos del archivo y los de las capas siguientes que no declaren otro |
| `keyvault.names.<ambiente>` o `keyvault.name` de un secreto | Solo ese secreto |
| Ninguno | El Key Vault de la identidad de la vertical (`identities`); si tampoco hay, falla |

`keyvault.prefix` del archivo vale para sus secretos y los siguientes; `prefix` en un secreto lo cambia solo para él (`""` = sin prefijo).

```yaml title="secrets-kv/backend-ms-tribu-canales-tradicionales-java.yml"
apiVersion: platform/v1
type: backend-ms
keyvault:
  names:
    desarrollo: kv-ctra-java-dev
    calidad: kv-ctra-java-qa
    produccion: kv-ctra-java-prd
  prefix: java
secrets:
  - env: SONAR_TOKEN
    key: sonar-token
  - env: SIGNING_CERT
    key: signing-cert
    prefix: firma
    keyvault:
      names:
        desarrollo: kv-ctra-firma-dev
        calidad: kv-ctra-firma-qa
        produccion: kv-ctra-firma-prd
    output:
      type: file
      filename: certs/signing.p12
      decoding: base64
```

Resultado para `ms-products-tbd` en `calidad` (base + este archivo + `apps/ms-products-tbd.yml`):

| Key Vault | Secretos | Por qué |
|---|---|---|
| `kv-ncd-backend-qa` | `GOPRIVATE_TOKEN`, `PACT_BROKER_TOKEN` | Base `backend-ms.yml` |
| `kv-ctra-java-qa` | `SONAR_TOKEN`, `MAVEN_SETTINGS`, `TEST_DB_PASSWORD`, `KAFKA_TRUSTSTORE`… | Capa vertical + technology; la app lo hereda |
| `kv-ctra-firma-qa` | `SIGNING_CERT` | `keyvault` del secreto |
| `kv-ncd-shared-qa` | `MTLS_CA_BUNDLE` | `keyvault` del secreto en la app |

Máximo **6 Key Vaults** por build. La identidad necesita *Key Vault Secrets User* en cada uno.

## Secretos de HashiCorp Vault (`secrets-hv/`)

Mismo formato de secretos que Key Vault (`env`, `key`, `output`). El origen es un path de Vault:

| Dónde se declara el path | Alcance |
|---|---|
| `vault.path` del archivo | Los secretos del archivo y los de las capas siguientes que no declaren otro |
| `path` de un secreto | Solo ese secreto |
| Ninguno | Falla: algún archivo anterior tiene que declarar `vault.path` |

```yaml title="secrets-hv/apps/ms-products-tbd.yml"
apiVersion: platform/v1
vault:
  path: apps-integradas/canales-digitales/backend/ms-products-tbd
secrets:
  - env: TEST_DB_PASSWORD
    key: test_db_password
  - env: MTLS_CA_BUNDLE
    key: mtls_ca_bundle
    path: apps-integradas/compartido/certificados
    output:
      type: file
      filename: certs/ca-bundle.pem
      decoding: base64
```

`load-secrets` lee un solo path por ejecución, así que `secrets-hv-plan` resuelve primero qué capa gana cada `env`, agrupa los ganadores por path y genera un archivo por path. `platform-secrets-hv` llama a `load-secrets` una vez por archivo. Como los grupos no se repiten, el orden de lectura no cambia el resultado.

| Path | Secretos |
|---|---|
| `.../backend/java` | `SONAR_TOKEN`, `MAVEN_SETTINGS` |
| `.../canales-tradicionales/firma` | `SIGNING_CERT` |
| `.../backend/ms-products-tbd` | `TEST_DB_PASSWORD`, `KAFKA_TRUSTSTORE` |
| `.../compartido/certificados` | `MTLS_CA_BUNDLE` |

Máximo **6 paths** por build. El AppRole del ambiente necesita una política que lea cada path.

:::caution Cambio de comportamiento
Antes, el último `vault.path` declarado valía para todos los secretos. Ahora cada capa lee de su path. Una capa que solo agrega secretos sobre la base no debe declarar `vault.path`.
:::

## Ejemplos en platform-workflows

| Caso | Archivos |
|---|---|
| Capa vertical + technology con un segundo origen | `*-tribu-canales-tradicionales-java.yml`, `*-tribu-canales-digitales-android.yml`, `*-tribu-canales-digitales-ios.yml` en `secrets-hv/` y `secrets-kv/` |
| Capa vertical + technology de microservicios Java | `secrets-hv/backend-ms-tribu-canales-digitales-java.yml` (lo lee `ms-products-tbd`) |
| App con su propio origen y un secreto compartido | `secrets-hv/apps/ms-products-tbd.yml`, `secrets-kv/apps/ms-products-tbd.yml` |
| App con un Key Vault exclusivo | `secrets-kv/apps/products-cart.yml` |
| Variables por capa | `env-vars/*-canales-*.yml`, `env-vars/apps/ms-products-tbd.yml`, `env-vars/apps/products-cart.yml` |

Los nombres de Key Vault, los paths y las URLs de los ejemplos son ilustrativos.

## Errores comunes

| Mensaje | Causa | Solución |
|---|---|---|
| `ningún archivo declara keyvault.names.<ambiente> ni keyvault.name` | Un secreto no tiene Key Vault en su capa ni en las anteriores, ni hay identidad de la vertical | Declarar `keyvault` en la base, en la capa o en el secreto |
| `keyvault no declara names.<ambiente> ni name` | El `keyvault` de un secreto no tiene el ambiente del build | Agregar el ambiente a `names` o usar `name` |
| `ningún archivo declara vault.path y el secreto no declara path` | Falta el path en HV | Declarar `vault.path` en una capa anterior o `path` en el secreto |
| `Se resolvieron N Key Vaults` / `N paths de Vault … el máximo es 6` | Demasiados orígenes en un build | Agrupar secretos en menos Key Vaults o paths |
| `Custom properties cp_vertical (…) o cp_technology (…) vacías o inválidas` (warning) | El repo no tiene `cp_vertical` o `cp_technology` | Fijarlas con el self-service; mientras tanto, se omite la capa 2 |
| `El path <ambiente>/<path> no existe en Vault` (warning) | El path de HV no está creado en el mount del ambiente | Crearlo con `vault kv put -mount=<ambiente> <path> …`; mientras tanto, el job sigue con los demás paths y sin esas variables |
| `El AppRole no tiene permiso para leer …` (warning) | La política del AppRole del ambiente no cubre ese path | Agregar `<ambiente>/data/<path>` a la política |
| `El Key Vault <nombre> no existe (su nombre no resuelve en DNS)` (warning) | El Key Vault declarado no está creado o el nombre está mal escrito | Crearlo o corregir `keyvault.name`/`names`; mientras tanto, el job sigue con los demás Key Vaults y sin esas variables |
| `La identidad no tiene permiso para leer secretos de …` (warning) | La identidad del ambiente no tiene *Key Vault Secrets User* en ese Key Vault | Asignar el rol; el job sigue con los demás |
| `El secreto <kv>/<nombre> no existe en el Key Vault` (warning) | El secreto no está en ese Key Vault | Crearlo; mientras tanto, el job sigue sin esa variable. Con `KV_FAIL_ON_MISSING=true` el job falla |

Relacionado: [Custom properties](./custom-properties), [Identidades por vertical](../seguridad/identidades-por-tribu), [Config y secretos en runtime (Helm)](../apps/config-y-secretos).
