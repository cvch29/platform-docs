---
title: "Config y secretos"
sidebar_label: "Config y secretos"
sidebar_position: 4
description: "Variables de entorno con config (ConfigMap), archivos con configFiles y secretos de Azure Key Vault o HashiCorp Vault con secrets (CSI driver)."
---

Dos formas de pasar variables de entorno a la aplicación: `config` para lo que no es sensible y `secrets` para lo que sí. Si la aplicación lee archivos, `configFiles` monta archivos no sensibles y `secrets[].file` monta un secreto como archivo.

:::tip Variables y secretos del pipeline
Esta página es para la app en ejecución (Helm). Las variables y secretos que usan los builds (`env-vars/`, `secrets-hv/`, `secrets-kv/` por capas) están en [Variables y secretos de los pipelines](/modelo/config-pipelines).
:::

| | `config` | `secrets` |
|---|---|---|
| Dónde vive el valor | En el repo del servicio (`helm/values-<env>.yaml`) | En el Azure Key Vault (`keyVaultSecret`) o en HashiCorp Vault (`vault`) del ambiente |
| Objeto que crea | ConfigMap `<service.name>-config` | SecretProviderClass + Secret `<service.name>-secrets` (Key Vault) o `<service.name>-secrets-hv` (HashiCorp Vault) |
| Cómo llega al contenedor | `envFrom` (todas las claves) | `env` con `secretKeyRef`, una por secreto |
| Reinicia los pods al cambiar | Sí (checksum) | Sí, si cambia la lista. Un cambio de valor en el vault no |

## config

```yaml
config:
  APP_ENV: prod
  SPRING_PROFILES_ACTIVE: prod
  HTTP_TIMEOUT_MS: 3000
  FEATURE_X_ENABLED: true
```

Reglas:

- Nombres en mayúsculas con guion bajo: `^[A-Z][A-Z0-9_]{0,99}$`.
- Valores texto, número o booleano. Todos llegan como texto (`3000` → `"3000"`, `true` → `"true"`).
- **Prohibido** cualquier nombre que contenga `PASSWORD`, `PASSWD`, `SECRET`, `TOKEN`, `CREDENTIAL`, `PRIVATE_KEY`, `API_KEY` o `CONNECTION_STRING`: el schema lo rechaza. Esos van en `secrets`.
- Un nombre no puede estar a la vez en `config` y en `secrets`.

Como `config` es un mapa, `values-prod.yaml` puede agregar o cambiar claves sobre las de `values.yaml` sin repetir todas.

## secrets

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
  - env: MTLS_CA
    keyVaultSecret: mtls-ca
    prefix: shared
```

Cada elemento conecta una variable de entorno con un secreto de Key Vault (`keyVaultSecret`) o de HashiCorp Vault (`vault`, ver [más abajo](#hashicorp-vault)). Cuál de los dos se usa lo decide el ambiente ([driver](#driver-kv-o-hv)):

| Clave | Regla |
|---|---|
| `env` | Nombre de la variable: `^[A-Z][A-Z0-9_]{0,99}$` |
| `keyVaultSecret` | Nombre del secreto en Key Vault sin prefijo: letras, números y guiones, hasta 127 caracteres |
| `prefix` | Opcional. Ver tabla de prefijos |
| `provider` | Opcional. `kv` o `hv`: fuerza el driver de este secreto. Ver [Driver](#driver-kv-o-hv) |
| `file` | Opcional. Monta además el secreto como archivo. Ver [Archivos](#archivos) |

### Cómo funciona

```mermaid
flowchart LR
  KV[("Azure Key Vault<br/>del ambiente")] -->|workload identity| CSI["CSI driver<br/>SecretProviderClass"]
  CSI -->|monta /mnt/secrets-store| POD["Pod"]
  CSI -->|sincroniza| SEC["Secret<br/>#60;servicio#62;-secrets"]
  SEC -->|secretKeyRef| ENV["Variables de entorno"]
  ENV --> POD
```

1. El ServiceAccount del servicio lleva la anotación `azure.workload.identity/client-id` con `platform.keyVault.clientId`, y el pod la etiqueta `azure.workload.identity/use: "true"`.
2. El CSI driver lee los secretos de `platform.keyVault.name` con esa identidad y los monta en `/mnt/secrets-store`.
3. Los copia a un Secret de Kubernetes `<service.name>-secrets`, del que salen las variables de entorno.

Requisitos que pone DevSecOps en el GitOps del ambiente: `platform.keyVault.name`, `tenantId` y `clientId`. Sin ellos (si el driver es `kv`) el chart falla con *secrets con driver kv requieren platform.keyVault.name, tenantId y clientId*.

### Prefijos

El nombre real del secreto en Key Vault se arma así:

| `prefix` en el secreto | `platform.keyVault.prefix` | Nombre buscado en Key Vault |
|---|---|---|
| No se indica | vacío | `db-password` |
| No se indica | `ms-orders` | `ms-orders--db-password` |
| `shared` | cualquiera | `shared--db-password` |
| `""` (vacío explícito) | cualquiera | `db-password` |

El prefijo permite que varios servicios compartan un Key Vault sin chocar (`ms-orders--db-password`, `ms-products--db-password`) y que un secreto común use otro prefijo (`shared--mtls-ca`).

### Buenas prácticas

- El secreto debe existir en el Key Vault **de cada ambiente** con el nombre final. Si falta, el pod queda en `ContainerCreating` con un error de montaje del CSI.
- Define `secrets` en `values-<env>.yaml` si cambian por ambiente. Recuerda que la lista de un archivo reemplaza a la del anterior.
- Al cambiar el valor de un secreto en Key Vault, los pods no se enteran solos: haz un nuevo despliegue o reinicia el Rollout.
- No imprimas las variables en logs. La plataforma no puede ocultarlas una vez dentro de la aplicación.

## Driver: kv o hv

DevSecOps elige el driver de cada ambiente en el GitOps (`platform-gitops-aks/envs/<env>/<servicio>/values.yaml`):

```yaml
platform:
  secretsProvider: hv   # kv (por defecto) = Azure Key Vault · hv = HashiCorp Vault
```

| Driver del secreto | Usa | Requiere en el GitOps |
|---|---|---|
| `kv` | `keyVaultSecret` | `platform.keyVault` |
| `hv` | `vault` | `platform.vault` |

- El driver de un secreto es su `provider` si lo declara; si no, `platform.secretsProvider` del ambiente.
- Un secreto puede declarar `keyVaultSecret` y `vault` a la vez: así el mismo `values.yaml` sirve en un ambiente `kv` y en otro `hv`, o para migrar de uno a otro sin tocar el repo del servicio.
- Si el driver elegido no tiene su clave (ej. ambiente `hv` y el secreto solo tiene `keyVaultSecret`), el chart falla con *secrets: X usa HashiCorp Vault (platform.secretsProvider: hv) y no declara vault*.
- `provider` sirve para mezclar: un secreto compartido que solo está en Key Vault (`provider: kv`) en un servicio de un ambiente `hv`.

## HashiCorp Vault

En un ambiente `hv` (o con `provider: hv`), el secreto se lee de HashiCorp Vault con `vault`:

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
    vault:
      path: apps/ms-orders
      key: db-password
  - env: EVH_AUDIT
    vault:
      path: apps-integradas/canales/ncd/servicios-azure/evhns
      key: evhaudit
  - env: CAGW_LOGIN
    vault:
      path: apps-integradas/canales/ncd/servicios-onpremise
      key: login
      mount: calidad
```

| Clave | Regla |
|---|---|
| `vault.path` | Ruta del secreto dentro del mount, sin `/data/`. Letras, números, `_`, `.` y `-`, niveles separados por `/` |
| `vault.key` | Key dentro del secreto |
| `vault.mount` | Opcional. Mount KV v2; si no se indica, el del ambiente (`platform.vault.kvMount`, ej. `desarrollo`) |

El chart lee `<mount>/data/<path>` (KV v2) y toma la `key`.

```mermaid
flowchart LR
  HV[("HashiCorp Vault")] -->|auth Kubernetes<br/>ServiceAccount del servicio| CSI["CSI driver + provider vault<br/>SecretProviderClass -hv"]
  CSI -->|monta /mnt/secrets-store-hv| POD["Pod"]
  CSI -->|sincroniza| SEC["Secret<br/>#60;servicio#62;-secrets-hv"]
  SEC -->|secretKeyRef| ENV["Variables de entorno"]
  ENV --> POD
```

1. El provider de Vault del clúster se autentica en Vault con el token del ServiceAccount `<service.name>`, usando el auth method Kubernetes (`platform.vault.kubernetesMountPath`) y el rol `platform.vault.roleName`.
2. Lee cada secreto y lo monta en `/mnt/secrets-store-hv/<ENV>`.
3. Lo copia al Secret `<service.name>-secrets-hv`, del que salen las variables de entorno.

Requisitos que pone DevSecOps:

- El provider `vault-csi-provider` instalado en el clúster (`tools-install` → `vault-csi`).
- `platform.secretsProvider: hv` en el GitOps del ambiente (o `provider: hv` en cada secreto).
- En el GitOps del ambiente, `platform.vault.address`, `roleName`, `kubernetesMountPath` y `kvMount`. Sin `address` o `roleName` el chart falla con *secrets con driver hv requieren platform.vault.address y roleName*.
- En Vault, el rol debe permitir el ServiceAccount `<service.name>` en el namespace del servicio y tener una policy de lectura sobre las rutas que el servicio usa.

Si el rol no tiene permiso o el secreto no existe, el pod queda en `ContainerCreating` con un error de montaje y el rollout no avanza; la versión estable sigue atendiendo.

## Ejemplos completos

Un servicio `ms-orders` en el namespace `orders` que necesita `DB_PASSWORD` y `API_KEY`, en sus dos variantes. Los valores entre `<>` son de ejemplo.

### Con Azure Key Vault (`kv`)

**1. Repo del servicio:** `helm/values-dev.yaml`

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
  - env: API_KEY
    keyVaultSecret: api-key
```

**2. GitOps del ambiente:** `platform-gitops-aks/envs/dev/ms-orders/values.yaml` (DevSecOps)

```yaml
platform:
  secretsProvider: kv
  keyVault:
    name: kv-backend-dev
    tenantId: 00000000-0000-0000-0000-000000000000
    clientId: 11111111-1111-1111-1111-111111111111
    prefix: ms-orders
```

Con `prefix: ms-orders`, el chart busca `ms-orders--db-password` y `ms-orders--api-key` en `kv-backend-dev`.

**3. En Azure** (DevSecOps, una vez por servicio y ambiente):

```bash
# Secretos con el nombre final
az keyvault secret set --vault-name kv-backend-dev --name ms-orders--db-password --value '<valor>'
az keyvault secret set --vault-name kv-backend-dev --name ms-orders--api-key --value '<valor>'

# Identidad del servicio y su credencial federada con el ServiceAccount
az identity create -g <rg> -n id-ms-orders-dev
ISSUER=$(az aks show -g <rg-aks> -n <aks> --query oidcIssuerProfile.issuerUrl -o tsv)
az identity federated-credential create -g <rg> --identity-name id-ms-orders-dev --name ms-orders-dev \
  --issuer "$ISSUER" --subject system:serviceaccount:orders:ms-orders --audiences api://AzureADTokenExchange

# Solo lectura de secretos, y solo en ese Key Vault (Key Vault en modo RBAC)
az role assignment create --role "Key Vault Secrets User" \
  --assignee "$(az identity show -g <rg> -n id-ms-orders-dev --query clientId -o tsv)" \
  --scope "$(az keyvault show -n kv-backend-dev --query id -o tsv)"
```

El `clientId` de `id-ms-orders-dev` es el que va en `platform.keyVault.clientId`.

**Qué genera el chart:** ServiceAccount `ms-orders` con la anotación `azure.workload.identity/client-id`, `SecretProviderClass` `ms-orders`, Secret `ms-orders-secrets` y las variables `DB_PASSWORD` y `API_KEY` en el pod. Los archivos quedan en `/mnt/secrets-store/DB_PASSWORD` y `/mnt/secrets-store/API_KEY`.

### Con HashiCorp Vault (`hv`)

**1. Repo del servicio:** `helm/values-dev.yaml`

```yaml
secrets:
  - env: DB_PASSWORD
    vault:
      path: apps/ms-orders
      key: db-password
  - env: API_KEY
    vault:
      path: apps/ms-orders
      key: api-key
```

**2. GitOps del ambiente:** `platform-gitops-aks/envs/dev/ms-orders/values.yaml` (DevSecOps)

```yaml
platform:
  secretsProvider: hv
  vault:
    address: https://vault.mi-dominio.internal:8200
    roleName: ms-orders
    kubernetesMountPath: kubernetes
    kvMount: desarrollo
```

El chart lee `desarrollo/data/apps/ms-orders` y toma las keys `db-password` y `api-key`.

**3. En Vault** (DevSecOps, una vez por servicio y ambiente):

```bash
# Secreto KV v2 con las dos keys
vault kv put -mount=desarrollo apps/ms-orders db-password='<valor>' api-key='<valor>'

# Policy de solo lectura sobre esa ruta
vault policy write ms-orders-read - <<'HCL'
path "desarrollo/data/apps/ms-orders" {
  capabilities = ["read"]
}
HCL

# Rol del auth Kubernetes: solo el ServiceAccount ms-orders del namespace orders
vault write auth/kubernetes/role/ms-orders \
  bound_service_account_names=ms-orders \
  bound_service_account_namespaces=orders \
  policies=ms-orders-read ttl=1h
```

**Qué genera el chart:** `SecretProviderClass` `ms-orders-hv`, Secret `ms-orders-secrets-hv` y las mismas variables en el pod. Los archivos quedan en `/mnt/secrets-store-hv/<ENV>`.

### Los dos a la vez (migración)

Con las dos claves en cada secreto, el mismo `values-<env>.yaml` sirve en un ambiente `kv` y en uno `hv`: el driver lo elige `platform.secretsProvider` del GitOps, sin tocar el repo del servicio.

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
    vault:
      path: apps/ms-orders
      key: db-password
  - env: MTLS_CA
    keyVaultSecret: mtls-ca
    prefix: shared
    provider: kv
```

`MTLS_CA` se lee siempre de Key Vault (`provider: kv`, `shared--mtls-ca`), aunque el ambiente sea `hv`.

### ¿Qué datos son sensibles?

| Dato | ¿Secreto? | Por qué |
|---|---|---|
| `keyVault.tenantId` | No | Identifica el tenant; se puede obtener desde el dominio de la organización |
| `keyVault.clientId` | No | Identifica la identidad, pero no prueba serla: el token solo se emite al ServiceAccount de la credencial federada (`system:serviceaccount:<namespace>:<servicio>`) |
| `keyVault.name`, `vault.address`, `vault.roleName`, `vault.path` | No | Nombres y rutas; el acceso lo controlan el RBAC de Azure y la policy de Vault |
| Valores de los secretos | **Sí** | Solo viven en Key Vault o Vault. Nunca en `values*.yaml`, `config` ni `configFiles` |

Lo que protege el acceso es que la credencial federada o el rol de Vault apunten **exactamente** al ServiceAccount y namespace del servicio (sin comodines) y que la identidad o la policy solo tengan lectura sobre lo que el servicio usa.

## Archivos

Algunas aplicaciones leen la configuración o los secretos desde archivos en una ruta fija. Para eso:

- `configFiles` monta archivos **no sensibles** desde el ConfigMap `<service.name>-files`.
- `file` en un secreto monta ese secreto como archivo, además de la variable de entorno.

```yaml
configFiles:
  - name: application.yaml
    mountPath: /deployments/config
    content: |
      quarkus:
        log:
          level: INFO

secrets:
  - env: CAGW_LOGIN
    vault:
      path: apps-integradas/canales/ncd/servicios-onpremise
      key: login
    file:
      mountPath: /mnt/cagwlogin
      name: sc-cagwlogin
```

Resultado: `/deployments/config/application.yaml` y `/mnt/cagwlogin/sc-cagwlogin`, los dos de solo lectura.

| Clave | Regla |
|---|---|
| `configFiles[].name` | Nombre del archivo: letras, números, `.`, `_` y `-` |
| `configFiles[].mountPath` | Carpeta absoluta. No se permiten `/`, `/tmp` ni `/mnt/secrets-store*` |
| `configFiles[].content` | Contenido, hasta 512 KiB. Nunca valores sensibles: van en `secrets` |
| `secrets[].file.mountPath` | Igual que `configFiles[].mountPath` |
| `secrets[].file.name` | Opcional. Nombre del archivo; si no se indica, el de `env` |

- Los archivos con el mismo `mountPath` quedan en la misma carpeta, vengan de `configFiles` o de `secrets`. Un nombre repetido en la misma carpeta hace fallar el chart.
- La carpeta montada reemplaza lo que la imagen tenga en esa ruta: no montes sobre carpetas con archivos de la aplicación.
- Todos los secretos quedan además como archivos en `/mnt/secrets-store/<ENV>` (Key Vault) o `/mnt/secrets-store-hv/<ENV>` (HashiCorp Vault). Usa `file` solo si la aplicación espera otra ruta u otro nombre.
- Un cambio en `configFiles` reinicia los pods, igual que `config`.
