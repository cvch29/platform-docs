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
| Dónde vive el valor | En el repo del servicio (`helm/values-<env>.yml`) | En el Azure Key Vault (`keyVaultSecret`) o en HashiCorp Vault (`vault`) del ambiente |
| Objeto que crea | ConfigMap `<service.name>-config` | SecretProviderClass + Secret `<service.name>-secrets-<hash>` (Key Vault) o `<service.name>-secrets-hv-<hash>` (HashiCorp Vault) |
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

- Nombres en mayúsculas con guion bajo o camelCase: `^[A-Za-z_][A-Za-z0-9_]{0,99}$` (camelCase desde el chart 1.13.3, para apps que leen variables como `UrlRestClient`).
- Valores texto, número o booleano. Todos llegan como texto (`3000` → `"3000"`, `true` → `"true"`).
- **Prohibido** cualquier nombre que contenga `PASSWORD`, `PASSWD`, `SECRET`, `TOKEN`, `CREDENTIAL`, `PRIVATE_KEY`, `API_KEY` o `CONNECTION_STRING`, en mayúsculas o minúsculas (`dbPassword` también): el chart lo rechaza. Esos van en `secrets`.
- Un nombre no puede estar a la vez en `config` y en `secrets`.

Cada `values-<env>.yml` declara su `config` completo: no hay un `values.yaml` común del que herede claves.

El chart crea un ConfigMap propio por servicio (`<servicio>-config`). Si un servicio migrado todavía depende de un ConfigMap compartido que ya existe en el namespace, DevSecOps puede inyectarlo mientras se migra, en el GitOps del servicio:

```yaml
# platform-gitops-aks/envs/dev/<servicio>/values.yml
platform:
  envFromConfigMaps:
    - configmap-application-mobilebanking
```

- Se inyectan en orden y antes de `<servicio>-config`: si una variable está en los dos, gana la del `config` del servicio.
- El ConfigMap debe existir: si falta, el pod queda en `CreateContainerConfigError`.
- Es temporal. Copia al `config` del servicio solo las variables que usa y quita `envFromConfigMaps`, así un cambio en el ConfigMap compartido no afecta a otros servicios.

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
  KV[("Azure Key Vault<br/>del servicio")] -->|workload identity| CSI["CSI driver<br/>SecretProviderClass"]
  CSI -->|monta /mnt/secrets-store| POD["Pod"]
  CSI -->|sincroniza| SEC["Secret<br/>#60;servicio#62;-secrets"]
  SEC -->|secretKeyRef| ENV["Variables de entorno"]
  ENV --> POD
```

1. El ServiceAccount del servicio lleva la anotación `azure.workload.identity/client-id` con `platform.keyVault.clientId`, y el pod la etiqueta `azure.workload.identity/use: "true"`.
2. El CSI driver lee los secretos de `platform.keyVault.name` con esa identidad y los monta en `/mnt/secrets-store`.
3. Los copia a un Secret de Kubernetes `<service.name>-secrets-<hash>`, del que salen las variables de entorno.

`<hash>` cambia cuando cambia la lista de `secrets` (o el Key Vault, el tenant o el prefijo). Así, al agregar un secreto, el driver crea un Secret nuevo con todas las claves y el pod arranca sin borrar nada a mano; el Secret anterior se elimina cuando ya no lo monta ningún pod. Un cambio de valor en el Key Vault no cambia el nombre: llega con la rotación del add-on (`az aks addon update … --enable-secret-rotation`) y, para variables de entorno, con un reinicio del pod.

Requisitos que pone DevSecOps en el `values.yml` del servicio en GitOps (`envs/<env>/<servicio>/values.yml`): `platform.keyVault.name`, `tenantId` y `clientId`. Sin ellos (si el driver es `kv`) el chart falla con *secrets con driver kv requieren platform.keyVault.name, tenantId y clientId*.

### Key Vault por servicio

`platform.keyVault` se define **por servicio y por ambiente**, en `platform-gitops-aks/envs/<env>/<servicio>/values.yml`. No va en `envs/<env>/_platform.yml`, porque los servicios de un mismo ambiente pueden leer de Key Vaults distintos y con identidades distintas.

| Dónde | Qué va | Quién |
|---|---|---|
| `helm/values-<env>.yml` (repo del servicio) | `secrets`: qué variables necesita y el nombre de cada secreto (`keyVaultSecret`) | Equipo del servicio |
| `envs/<env>/<servicio>/values.yml` (GitOps) | `platform.keyVault`: de qué Key Vault leer, con qué identidad y, si aplica, el `prefix` | DevSecOps |
| `envs/<env>/_platform.yml` (GitOps) | Nada de Key Vault | — |

```yaml title="envs/dev/ms-products-tbd/values.yml"
image:
  tag: v1.2.4-dev.64
traffic:
  host: ms-products-tbd.dev.mi-dominio.internal
platform:
  team: team-products
  keyVault:
    name: kv-ncd-backend-dev
    tenantId: <tenant-id>
    clientId: <client-id-de-la-identidad>
```

- **Servicio sin `secrets`:** no necesita `platform.keyVault`.
- **Dos servicios con Key Vaults distintos:** cada `values.yml` lleva su propio `name` y `clientId`. Por ejemplo, `ms-orders` lee de `kv-orders-dev` y `ms-products-tbd` de `kv-ncd-backend-dev`.
- **Dos servicios que comparten un Key Vault:** repiten el mismo `name` y `tenantId`, y separan sus secretos con `prefix` (`ms-orders--db-password`, `ms-products--db-password`). Lo recomendado es una identidad por servicio, con Key Vault Secrets User solo en ese Key Vault. Así un servicio comprometido no lee los secretos de otro Key Vault.
- **Identidad:** `clientId` es la identidad que el pod usa con workload identity. Necesita el rol **Key Vault Secrets User** sobre ese Key Vault y una **credencial federada** para `system:serviceaccount:<namespace>:<servicio>` con el OIDC issuer del AKS. Sin la credencial, el montaje falla con *No matching federated identity record found* (AADSTS70021). Con un `clientId` que no existe en el tenant, falla con *AADSTS700016*.
- **Recrear el AKS cambia el OIDC issuer.** Hay que actualizar la credencial federada de cada identidad. Si se usaba la identidad del addon del clúster, también cambia el `clientId`, que hay que corregir en cada `values.yml`. Los pods existentes conservan el `AZURE_CLIENT_ID` anterior hasta que se reinician.
- **Red:** el Key Vault tiene que aceptar conexiones desde el AKS del ambiente. En los ambientes compartidos se usa private endpoint en la VNet del clúster. En el sandbox, acceso público restringido a la IP de salida del AKS (ver [Red del Key Vault](../laboratorios/sandbox-build-deploy.md#red-del-key-vault)). Si la red lo bloquea, el montaje falla con *403 ForbiddenByConnection* aunque la identidad y el rol estén bien. Un Key Vault nuevo para un servicio necesita su private endpoint antes del primer deploy.
- **Promoción:** el `values.yml` es por ambiente, así que qa y prod tienen su propio `platform.keyVault`. Un servicio nuevo en un ambiente necesita que DevSecOps lo agregue antes del primer deploy si ese servicio monta secretos.

En el sandbox, `platform-infrastructure/scripts/build-sandbox/create-kv.sh` crea el Key Vault, asigna el rol, crea la credencial federada (`--workload <namespace>/<servicio>`) e imprime el bloque para el `values.yml` del servicio. Ver el [laboratorio](../laboratorios/sandbox-build-deploy.md#3-key-vault).

:::info Cambio del 30-12-2026: `platform.keyVault` vuelve al servicio
Por un día, `platform.keyVault` estuvo en `envs/<env>/_platform.yml`, común a todo el ambiente. Volvió al `values.yml` de cada servicio para que cada uno pueda tener su propio Key Vault. Si copiaste un `_platform.yml` en esos días:

1. Saca `platform.keyVault` de `_platform.yml`.
2. Pon el bloque en el `values.yml` de cada servicio que declara `secrets`.
3. Revisa el PR: `gitops-diff` no debe mostrar cambios en el `SecretProviderClass` ni en el ServiceAccount de esos servicios.
:::

### Validar los secretos

Después del deploy, revisa la cadena completa sin imprimir nunca un valor: el pod arranca, el CSI driver monta el `SecretProviderClass`, se crea el Secret `<servicio>-secrets-<hash>` y cada clave tiene contenido. Los comandos usan `ms-products-tbd` en `products`; cambia `NS` y `SVC`.

```bash
NS=products
SVC=ms-products-tbd
SECRET=$(kubectl -n "$NS" get secretproviderclass "$SVC" -o jsonpath='{.spec.secretObjects[0].secretName}')
```

Con HashiCorp Vault, la SecretProviderClass es `"$SVC-hv"`.

1. **Pod y eventos.** El pod debe estar `Running` y `1/1`. Si queda en `ContainerCreating`, el error del montaje está en los eventos (`FailedMount`).

   ```bash
   kubectl -n "$NS" get pods -l app.kubernetes.io/name="$SVC"
   kubectl -n "$NS" describe pod -l app.kubernetes.io/name="$SVC" | sed -n '/^Events:/,$p'
   ```

2. **Montaje del CSI.** Cada pod que montó el `SecretProviderClass` tiene un `SecretProviderClassPodStatus` con `mounted: true` y la lista de objetos leídos del Key Vault. En zsh, las columnas con `[*]` van entre comillas.

   ```bash
   kubectl -n "$NS" get secretproviderclasspodstatus \
     -o 'custom-columns=POD:.status.podName,SPC:.status.secretProviderClassName,MOUNTED:.status.mounted,OBJETOS:.status.objects[*].id'
   ```

3. **Secret sincronizado.** El Secret `$SECRET` solo existe mientras haya un pod con el volumen montado. Revisa que estén todas las claves de `secrets` y que ninguna esté vacía. Solo se imprime el largo de cada valor.

   ```bash
   kubectl -n "$NS" get secret "$SECRET" -o json \
     | node -e 'const s=JSON.parse(require("fs").readFileSync(0)).data||{};for(const[k,v]of Object.entries(s))console.log(k, Buffer.from(v,"base64").length)'
   ```

   Sin node, una clave a la vez: `kubectl -n "$NS" get secret "$SECRET" -o jsonpath='{.data.PRODUCTS_TEST_SECRET}' | base64 -d | wc -c`.

4. **Archivos en el pod.** El volumen se monta en `/mnt/secrets-store`, con un archivo por variable (el nombre es `env`, no `keyVaultSecret`). Si la imagen no tiene shell (distroless), usa un contenedor efímero que comparte el proceso del pod y lee el volumen a través de `/proc/1/root`:

   ```bash
   POD=$(kubectl -n "$NS" get pods -l app.kubernetes.io/name="$SVC" -o jsonpath='{.items[0].metadata.name}')
   kubectl -n "$NS" exec "$POD" -- ls /mnt/secrets-store
   kubectl -n "$NS" debug "$POD" -it --image=busybox:1.37 --target="$SVC" -- \
     sh -c 'for f in /proc/1/root/mnt/secrets-store/*; do echo "$(basename "$f") $(wc -c < "$f")"; done'
   ```

5. **Comparar con el Key Vault.** El largo del Secret debe coincidir con el del secreto en el Key Vault. Necesitas Key Vault Secrets User o Secrets Officer y que tu IP esté en el firewall del Key Vault.

   ```bash
   az keyvault secret show --vault-name kv-ncd-backend-dev --name products-test-secret \
     --query 'length(value)' -o tsv
   ```

6. **La app lo lee.** La variable llega al contenedor con `secretKeyRef`. Revisa que exista sin imprimirla: `kubectl -n "$NS" exec "$POD" -- sh -c 'test -n "$PRODUCTS_TEST_SECRET" && echo definida'` (solo si la imagen tiene shell).

:::warning No imprimas valores
No uses `kubectl get secret -o yaml`, `cat` sobre `/mnt/secrets-store` ni `az keyvault secret show` sin `--query`. El valor queda en el historial de la terminal y en los logs de CI. Compara largos, no contenidos.
:::

**Rotación.** Un cambio de valor en el Key Vault llega al archivo montado solo si el addon tiene la rotación activa (`--enable-secret-rotation`, por defecto cada 2 minutos). El AKS del sandbox se crea sin rotación: `az aks addon update -g rg-build-sandbox -n aks-sandbox-dev --addon azure-keyvault-secrets-provider --enable-secret-rotation`. La variable de entorno no cambia hasta que el pod se reinicia: `kubectl -n "$NS" rollout restart deployment` no aplica a un Rollout; usa `kubectl argo rollouts restart "$SVC" -n "$NS"`.

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| Pod en `ContainerCreating`, evento `FailedMount` con *AADSTS700016* | `clientId` no existe en el tenant | `platform.keyVault.clientId` del `values.yml` del servicio |
| `FailedMount` con *AADSTS70021* / *No matching federated identity record* | Falta la credencial federada o el OIDC issuer cambió | Credencial federada para `system:serviceaccount:<ns>:<servicio>` |
| `FailedMount` con *403 ForbiddenByConnection* | El firewall del Key Vault bloquea al AKS | [Red del Key Vault](../laboratorios/sandbox-build-deploy.md#red-del-key-vault) |
| `FailedMount` con *403 Forbidden* (sin *ByConnection*) | La identidad no tiene el rol | Key Vault Secrets User sobre el Key Vault |
| `FailedMount` con *SecretNotFound* | El secreto no existe o el prefijo no coincide | `keyVaultSecret` y `prefix`; el nombre real es `<prefix>--<keyVaultSecret>` |
| `CreateContainerConfigError`: *secret "…-secrets" not found* | El montaje falló antes, o el Secret aún no se sincroniza | Los pasos 1 y 2 |
| Clave con largo 0 | El secreto está vacío en el Key Vault | Paso 5 |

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
- Define `secrets` en `values-<env>.yml` si cambian por ambiente. Recuerda que la lista de un archivo reemplaza a la del anterior.
- Al cambiar el valor de un secreto en Key Vault, los pods no se enteran solos: haz un nuevo despliegue o reinicia el Rollout.
- No imprimas las variables en logs. La plataforma no puede ocultarlas una vez dentro de la aplicación.

## Driver: kv o hv

DevSecOps elige el driver de cada ambiente en el GitOps (`platform-gitops-aks/envs/<env>/<servicio>/values.yml`):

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
3. Lo copia al Secret `<service.name>-secrets-hv-<hash>`, del que salen las variables de entorno. El `<hash>` cambia con la lista de secretos `hv` o con `platform.vault.{address,kvMount,namespace}`, así que un secreto nuevo no obliga a borrar el Secret anterior.

Requisitos que pone DevSecOps:

- El provider `vault-csi-provider` instalado en el clúster (`tools-install` → `vault-csi`).
- `platform.secretsProvider: hv` en el GitOps del ambiente (o `provider: hv` en cada secreto).
- En el GitOps del ambiente, `platform.vault.address`, `roleName`, `kubernetesMountPath` y `kvMount`. Sin `address` o `roleName` el chart falla con *secrets con driver hv requieren platform.vault.address y roleName*.
- En Vault, el rol debe permitir el ServiceAccount `<service.name>` en el namespace del servicio y tener una policy de lectura sobre las rutas que el servicio usa.
- Si el rol solo permite un ServiceAccount compartido que ya existe en el namespace (ej. `sa-vault-mbk-desa` en `mbk-dev`), DevSecOps pone `platform.vault.serviceAccount: <nombre>` en el GitOps del servicio: el pod usa ese ServiceAccount y el chart no crea el suyo. No se combina con secretos `kv`.

Si el rol no tiene permiso o el secreto no existe, el pod queda en `ContainerCreating` con un error de montaje y el rollout no avanza; la versión estable sigue atendiendo.

## Ejemplos completos

Un servicio `ms-orders` en el namespace `orders` que necesita `DB_PASSWORD` y `API_KEY`, en sus dos variantes. Los valores entre `<>` son de ejemplo.

### Con Azure Key Vault (`kv`)

**1. Repo del servicio:** `helm/values-dev.yml`

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
  - env: API_KEY
    keyVaultSecret: api-key
```

**2. GitOps del servicio:** `platform-gitops-aks/envs/dev/ms-orders/values.yml` (DevSecOps)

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

**Qué genera el chart:** ServiceAccount `ms-orders` con la anotación `azure.workload.identity/client-id`, `SecretProviderClass` `ms-orders`, Secret `ms-orders-secrets-<hash>` y las variables `DB_PASSWORD` y `API_KEY` en el pod. Los archivos quedan en `/mnt/secrets-store/DB_PASSWORD` y `/mnt/secrets-store/API_KEY`.

### Con HashiCorp Vault (`hv`)

**1. Repo del servicio:** `helm/values-dev.yml`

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

**2. GitOps del servicio:** `platform-gitops-aks/envs/dev/ms-orders/values.yml` (DevSecOps)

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

**Qué genera el chart:** `SecretProviderClass` `ms-orders-hv`, Secret `ms-orders-secrets-hv-<hash>` y las mismas variables en el pod. Los archivos quedan en `/mnt/secrets-store-hv/<ENV>`.

### Los dos a la vez (migración)

Con las dos claves en cada secreto, el mismo `values-<env>.yml` sirve en un ambiente `kv` y en uno `hv`: el driver lo elige `platform.secretsProvider` del GitOps, sin tocar el repo del servicio.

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
| Valores de los secretos | **Sí** | Solo viven en Key Vault o Vault. Nunca en `values-*.yml`, `config` ni `configFiles` |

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
