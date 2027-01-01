---
title: "Laboratorio: sandbox de build y deploy en Azure"
sidebar_label: "Sandbox build y deploy"
sidebar_position: 7
description: "Paso a paso para levantar un ACR, un service principal, un AKS y un Key Vault propios con los scripts de build-sandbox, desplegar un microservicio con Helm y ver el canary, y borrarlo todo."
---

Guía para probar de punta a punta el pipeline de un microservicio (`backend-ms-aks-build` → `backend-ms-aks-deploy`) en recursos de Azure propios, sin tocar los ambientes compartidos. Los scripts están en `platform-infrastructure/scripts/build-sandbox/`.

```mermaid
flowchart LR
  GH["GitHub Actions<br/>build y deploy"] -->|AcrPush| ACR[("ACR<br/>acrsandbox…")]
  GH -->|helm upgrade<br/>kubelogin| AKS["AKS aks-sandbox-dev<br/>NGINX + Argo Rollouts"]
  AKS -->|AcrPull| ACR
  AKS -->|CSI · Secrets User| KV[("Key Vault<br/>kv-ncd-backend-dev")]
  USER["curl"] -->|Host: servicio| AKS
```

| Script | Crea | Cuándo |
|---|---|---|
| `create.sh` | Resource group `rg-build-sandbox`, ACR y service principal `sp-build-sandbox` (AcrPush + Reader sobre el ACR) | Paso 1: basta para probar solo el build |
| `create-aks.sh` | AKS `aks-sandbox-dev` (2 nodos) en el mismo grupo, con AcrPull sobre el ACR, NGINX gestionado, CSI, Cilium y Argo Rollouts | Paso 2: para probar el deploy |
| `create-kv.sh` | Key Vault `kv-ncd-backend-dev` con acceso de lectura para el addon CSI del AKS, y secretos opcionales | Paso 3: si el servicio monta secretos |
| `destroy.sh` | Borra todo lo anterior y las credenciales locales | Al terminar |

Los cuatro son **vista previa por defecto**: sin `--apply` solo imprimen los comandos.

## 0. Requisitos

- Azure CLI con sesión iniciada (`az login`) en la suscripción del sandbox, con permiso para crear app registrations en Entra ID y asignar roles (Owner, o Contributor + User Access Administrator).
- `jq`, `helm` y `kubelogin` (`az aks install-cli` instala `kubectl` y `kubelogin`).
- Opcional: CLI de Vault con `VAULT_ADDR` y `vault login`, para guardar el service principal directo en Vault.
- Un nombre de ACR libre en Azure: 5 a 50 letras minúsculas y números (ej. `acrsandbox<tus-iniciales>`).

```bash
cd platform-infrastructure/scripts/build-sandbox
SUB=<id-de-la-suscripción>
ACR=acrsandbox<sufijo>
```

## 1. ACR y service principal

```bash
./create.sh --subscription "$SUB" --acr "$ACR"            # revisa los comandos
./create.sh --subscription "$SUB" --acr "$ACR" --apply    # los ejecuta
```

Opciones: `--resource-group` (`rg-build-sandbox`), `--location` (`eastus2`), `--sp-name` (`sp-build-sandbox`), `--sku` (`Basic`), `--years` (vigencia del secreto: 1 o 2) y `--vault-path`.

Las credenciales quedan en `~/.config/platform-build-sandbox/sp-build-sandbox/` (`client_id`, `client_secret`, `tenant_id`, `subscription_id`, permisos 600). El script no imprime el secreto. Volver a ejecutar `--apply` reutiliza el ACR pero **rota** el secreto: actualiza Vault después.

**Guardar el service principal en Vault.** El pipeline hace login a Azure con él (`SECRETS_PROVIDER=hv`). Con `--vault-path <mount>/<ruta>` el script ya lo guarda. Si no, imprime un `vault kv put <ruta> client_id=@… client_secret=@…` que lee los archivos sin dejar el secreto en el historial. La ruta debe coincidir con `vault.path` del archivo de `platform-workflows/secrets-hv` que usa la app (ej. `backend-ms-tribu-canales-digitales-java.yml` → `desarrollo/apps-integradas/canales-digitales/backend/java`).

**GitHub.** Variable `ACR_LOGIN_SERVER=<acr>.azurecr.io` en la organización o en el repo de la app. El build la usa para publicar la imagen y para que la política Kyverno de registros (en `helm-validate`) acepte ese ACR.

**Probar el build.** Ejecuta el pipeline de dev de la app. El job `build` publica `<acr>.azurecr.io/<servicio>:<versión>`, la firma con Cosign y adjunta el SBOM. Para comprobarlo:

```bash
az acr repository show-tags -n "$ACR" --repository <servicio> -o table
```

## 2. AKS

```bash
./create-aks.sh --subscription "$SUB" --acr "$ACR"            # revisa los comandos
./create-aks.sh --subscription "$SUB" --acr "$ACR" --apply    # los ejecuta (5 a 10 minutos)
```

Crea **2 nodos** por defecto. Con un nodo de 2 vCPU, los add-ons de AKS ocupan casi toda la CPU y, durante un canary (pod estable + pod nuevo), el pod nuevo queda `Pending` con *Insufficient cpu*. Para otra cantidad usa `--nodes`, o un nodo más grande con `--node-size Standard_D4as_v6`. Dos nodos `Standard_D2as_v6` usan 4 vCPU de la cuota regional de la serie Dasv6.

Si el AKS ya existe, el script lo reutiliza y **escala** su grupo de nodos de sistema a `--nodes`: `--nodes 2 --apply` pasa un clúster de 1 nodo a 2, y `--nodes 1` lo baja para ahorrar.

Opciones: `--cluster` (`aks-sandbox-dev`), `--node-size` (`Standard_D2as_v6`), `--nodes` (1 a 5, 2 por defecto), `--location`, `--resource-group`, `--sp-name` y `--skip-rollouts`.

Qué deja:

| Pieza | Para qué |
|---|---|
| AKS tier free, Entra ID + Azure RBAC, sin cuentas locales | Igual que los AKS reales: `aks-connect` entra con kubelogin |
| `--attach-acr` | Los nodos descargan la imagen del ACR con AcrPull |
| App routing (NGINX gestionado) | Ingress con `ingressClassName: webapprouting.kubernetes.azure.com` |
| Secrets Store CSI + workload identity | Secretos de Key Vault (driver `kv`) |
| Cilium | Aplica las NetworkPolicy del chart |
| Argo Rollouts 2.43.12 (namespace `argo-rollouts`) | El chart despliega un `Rollout`: sin el CRD el deploy falla |
| Roles | `sp-build-sandbox` y tu usuario: Cluster User Role + RBAC Cluster Admin |

El kubeconfig queda en `~/.config/platform-build-sandbox/aks-sandbox-dev/kubeconfig`, sin tocar `~/.kube/config`:

```bash
export KUBECONFIG=~/.config/platform-build-sandbox/aks-sandbox-dev/kubeconfig
kubectl get nodes
```

Si el script dice *Sin acceso al clúster todavía*, el rol RBAC tarda en propagarse: vuelve a ejecutar con `--apply` en unos minutos.

## 3. Key Vault

El chart monta los `secrets` del servicio con el driver CSI de Key Vault. Usa la identidad del addon `azure-keyvault-secrets-provider` del AKS y el bloque `platform.keyVault` del `values.yml` del servicio en GitOps. Sin Key Vault, o con una identidad que no existe, el pod queda en `ContainerCreating`.

```bash
./create-kv.sh --subscription "$SUB"                                          # revisa los comandos
./create-kv.sh --subscription "$SUB" --apply --secret products-test-secret --workload products/ms-products-tbd --allow-ip <tu-ip-pública>
```

| Pieza | Para qué |
|---|---|
| Key Vault `kv-ncd-backend-dev` (RBAC, soft delete de 7 días) | Origen de cada `secrets[].keyVaultSecret` de los values del servicio |
| **Key Vault Secrets User** para la identidad del addon CSI | El `SecretProviderClass` lee los secretos |
| **Key Vault Secrets Officer** para tu usuario | Cargar y rotar secretos |

- `--secret <nombre>` se puede repetir. Pide cada valor sin mostrarlo, o lo lee de la entrada estándar (`printf %s "$VALOR" | ./create-kv.sh … --secret <nombre>`). El valor pasa a `az` por un archivo temporal con permisos 600, nunca como argumento ni en el historial. Si el rol aún no se propagó, reintenta durante unos 2 minutos.
- **Nombre ocupado.** Los nombres de Key Vault son únicos en Azure, y uno borrado queda en soft delete reservando el nombre. Si el script lo encuentra eliminado en tu suscripción, lo **recupera** con sus secretos. Azure solo lo recupera en su **resource group original**: si ese grupo ya no existe (ej. `rg-platform-dev`), el script lo crea en la región original antes de recuperar. `destroy.sh` no borra ese grupo. Si el nombre es de otra suscripción, usa `--key-vault <otro>`.
- `--workload <namespace>/<serviceaccount>` (repetible) crea o actualiza la **credencial federada** de la identidad del addon para ese ServiceAccount, con el OIDC issuer del AKS. El chart usa workload identity (`azure.workload.identity/use`): sin esa credencial, el montaje falla con *No matching federated identity record found*. El ServiceAccount se llama como el servicio (ej. `products/ms-products-tbd`).
- `--allow-ip <ip o CIDR>` (repetible) permite esa IP en el firewall del Key Vault, además de la IP de salida del AKS. Ver [Red del Key Vault](#red-del-key-vault).
- Opciones: `--resource-group`, `--cluster`, `--key-vault` (`kv-ncd-backend-dev`), `--location`, `--secret`, `--workload` y `--allow-ip`.

Al final imprime el bloque para `platform-gitops-aks/envs/dev/<servicio>/values.yml` de cada servicio que use ese Key Vault. Va por servicio y no en `_platform.yml`, porque cada servicio puede tener su propio Key Vault:

```yaml
platform:
  keyVault:
    name: kv-ncd-backend-dev
    tenantId: <tenant-id>
    clientId: <client-id de la identidad del addon>
```

:::warning La identidad cambia al recrear el AKS
La identidad del addon vive en el grupo de nodos `MC_…`, que Azure borra con el clúster. Cada AKS nuevo trae otro `clientId`. Si borras y recreas el clúster, vuelve a ejecutar `create-kv.sh --apply --workload <namespace>/<servicio>`, que reasigna el rol y la credencial federada a la identidad nueva, y actualiza `clientId` en el `values.yml` de cada servicio. Los pods ya creados conservan el `AZURE_CLIENT_ID` viejo: reinícialos después del deploy (`kubectl argo rollouts restart <servicio> -n <namespace>`, o borra el pod).
:::

### Red del Key Vault

El firewall del Key Vault es independiente del RBAC: aunque la identidad tenga el rol, Azure rechaza la conexión si viene de una red no permitida. En el sandbox no hay private endpoint, así que el Key Vault queda con **acceso público restringido por IP**:

```mermaid
flowchart LR
  POD["Pod<br/>(CSI en el nodo)"] --> LB["IP de salida del AKS<br/>load balancer"]
  LB -->|IP permitida| KV[("Key Vault<br/>default-action Deny")]
  YO["Tu máquina<br/>--allow-ip"] -->|IP permitida| KV
  OTRO["Cualquier otra IP"] -.->|403 ForbiddenByConnection| KV
```

| Ajuste | Valor en el sandbox | Para qué |
|---|---|---|
| `publicNetworkAccess` | `Enabled` | Sin esto, el Key Vault solo acepta private link: el AKS del sandbox no tiene y el CSI recibe 403 |
| `networkAcls.defaultAction` | `Deny` | Todo lo que no esté en las reglas queda bloqueado |
| `networkAcls.ipRules` | IP de salida del AKS y las de `--allow-ip` | Quién puede conectarse |
| `networkAcls.bypass` | `AzureServices` | Servicios de confianza de Azure (por ejemplo, backup) |

- **IP del AKS.** El driver CSI corre en el nodo, así que llega al Key Vault con la IP de salida del clúster, no con la del pod ni con la del ingress. `create-kv.sh` la lee de `networkProfile.loadBalancerProfile.effectiveOutboundIPs`. Si el AKS sale por NAT gateway o por UDR hacia un firewall, esa lista está vacía y el script avisa: pasa la IP pública del NAT o del firewall con `--allow-ip`.
- **Tu IP.** `az keyvault secret set` y `secret list` se conectan desde tu máquina. Sin `--allow-ip <tu-ip>`, cargar secretos falla con el mismo 403. Tu IP pública cambia si cambias de red; para revisar las permitidas, usa `az keyvault network-rule list -n <kv> --query "ipRules[].value"`.
- **Recrear el AKS** cambia su IP de salida: vuelve a correr `create-kv.sh --apply`. La IP vieja queda en la lista hasta que la borres con `az keyvault network-rule remove -n <kv> --ip-address <ip>/32`.
- **Cuándo no toca la red.** Si el Key Vault ya acepta cualquier IP (`Enabled` y `Allow`), el script no agrega reglas. Si ya tiene reglas, agrega solo las que faltan.
- **Key Vault recuperado.** Vuelve con la red que tenía al borrarse. `kv-ncd-backend-dev` venía de un ambiente con private endpoint (`publicNetworkAccess: Disabled`), y por eso el CSI daba 403 aunque la identidad estuviera bien.

Para hacerlo a mano:

```bash
az keyvault update -n <kv> --public-network-access Enabled --default-action Deny --bypass AzureServices -o none
az keyvault network-rule add -n <kv> --ip-address <ip-salida-aks>/32 -o none
az keyvault network-rule add -n <kv> --ip-address <tu-ip>/32 -o none
az keyvault show -n <kv> --query "{public:properties.publicNetworkAccess, default:properties.networkAcls.defaultAction, ips:properties.networkAcls.ipRules[].value}"
```

Las reglas tardan 1 o 2 minutos en aplicarse. Después, borra el pod para que el CSI vuelva a montar.

Cómo leer el 403 del CSI:

| Mensaje | Qué falla | Arreglo |
|---|---|---|
| `ForbiddenByConnection`: *Public network access is disabled …* | Red: el Key Vault solo acepta private link | `create-kv.sh --apply` (o `az keyvault update --public-network-access Enabled …`) |
| `ForbiddenByConnection`: *Client address is not authorized …* | Red: la IP de salida no está en las reglas | `create-kv.sh --apply`, o `--allow-ip` con la IP de salida real |
| `Forbidden` sin `ForbiddenByConnection` (*does not have secrets get permission*) | RBAC: la identidad no tiene Key Vault Secrets User | `create-kv.sh --apply` y espera a que el rol se propague |

En los ambientes compartidos lo habitual es **private endpoint** en la VNet del AKS, con la zona DNS `privatelink.vaultcore.azure.net` y `publicNetworkAccess: Disabled`. Ese diseño no se arma con este script.

Para comprobarlo después del deploy:

```bash
kubectl -n <namespace> get secretproviderclass,secret
kubectl -n <namespace> describe pod <pod> | grep -A5 -i "mount"
```

El `Secret` `<servicio>-secrets-<hash>` lo crea el driver recién cuando un pod monta el volumen: sin un pod corriendo no aparece.

**Servicio sin secretos.** Desactívalos en `helm/values-<env>.yml` del servicio, nunca con `secrets: []` en GitOps ni en `_platform.yml`: una lista en GitOps reemplaza la del servicio y borra sus secretos sin que se note en el repo de la app.

### Validar los secretos

Después del primer deploy (sección 6), valida el montaje sin imprimir valores: pod `1/1`, `SecretProviderClassPodStatus` con `mounted: true`, Secret `ms-products-tbd-secrets-<hash>` con la clave `PRODUCTS_TEST_SECRET` y su largo igual al del Key Vault. Los comandos y la tabla de errores están en [Validar los secretos](../apps/config-y-secretos.md#validar-los-secretos).

## 4. Variables de GitHub

En la organización o en el repo de la app:

| Variable | Valor |
|---|---|
| `ACR_LOGIN_SERVER` | `<acr>.azurecr.io` (paso 1) |
| `AKS_RESOURCE_GROUP_DEV` | `rg-build-sandbox` |
| `AKS_CLUSTER_NAME_DEV` | `aks-sandbox-dev` |
| `DEPLOY_MODE` | `helm` |

## 5. Values del servicio

Lo del **clúster sandbox** va en el `_platform.yml` del ambiente, lo de un **servicio** en su `values.yml` de GitOps, y lo que el servicio define en su repo. Ver [orden de los values](../apps/index.mdx#de-dónde-salen-los-values).

`platform-gitops-aks/envs/dev/<servicio>/app.yml`:

```yaml
deployer: helm
```

`platform-gitops-aks/envs/dev/_platform.yml` (vale para todos los servicios de dev):

```yaml
traffic:
  provider: nginx              # el sandbox no tiene Istio
rollout:
  analysisEnabled: false       # el sandbox no tiene Dynatrace: sin análisis el canary avanza con sus pausas
platform:
  registry: <acr>.azurecr.io   # la política Kyverno del clúster solo acepta este registry
```

`platform-gitops-aks/envs/dev/<servicio>/values.yml` queda con `image.tag` (lo escribe el pipeline), `traffic.host`, `platform.team`, el Key Vault del servicio y solo las excepciones:

```yaml
image:
  tag: v1.2.4-dev.64
traffic:
  host: ms-products-tbd.dev.mi-dominio.internal
platform:
  team: team-products
  keyVault:                    # lo imprime create-kv.sh (paso 3)
    name: kv-ncd-backend-dev
    tenantId: <tenant-id>
    clientId: <client-id de la identidad del addon>
```

`<servicio>/helm/values-dev.yml` (repo de la app), para ver el canary paso a paso:

```yaml
rollout:
  steps:
    - setWeight: 25
    - pause: { duration: 1m }
    - setWeight: 50
    - pause: { duration: 1m }
    - setWeight: 75
    - pause: { duration: 1m }
ingress:
  enabled: true
  host: <servicio>.dev.mi-dominio.internal
  paths:
    - path: /
      pathType: Prefix
```

El chart toma los values de la app en el commit desplegado (`sourceRevision`): un cambio en `helm/` necesita un build nuevo, no un rerun.

## 6. Desplegar y ver el canary

Haz un commit en la app para generar una versión nueva (`-dev.N`). El job de deploy (`helm-deploy`) imprime en cada ciclo:

```text
paso 1/6 setWeight 25 | stable 75% v1.2.4-dev.50 | canary 25% v1.2.4-dev.51 | pods nuevos 1 (1/1 listos) | pausa - | análisis -
paso 2/6 pause 1m     | stable 75% v1.2.4-dev.50 | canary 25% v1.2.4-dev.51 | pods nuevos 1 (1/1 listos) | pausa quedan 42s de 1m | análisis -
...
paso completo         | stable 100% v1.2.4-dev.51 | canary - | pods nuevos 1 | pausa - | análisis -
```

El resumen del job muestra la tabla *Progreso del rollout*. Si el pod nuevo no llega a Ready, la línea dice por qué (`CrashLoopBackOff`, `ImagePullBackOff`, `Unschedulable`…) y, al abortar, el job imprime los eventos y los últimos logs del pod, y vuelve con `helm rollback` a la última revisión con otra imagen.

Un **rerun** de la misma versión solo muestra `paso completo`: la plantilla del pod no cambia y Argo Rollouts no tiene nada que desplegar. Cada prueba del canary necesita una versión nueva.

### Verificación post-deploy

Al terminar el deploy, el step **Deploy checks** (`delivery/deploy-checks`) revisa el servicio en el clúster. En el resumen del job deja solo la tabla *Pods*, con el rol de cada pod. El resultado de cada verificación queda en el log del step (una línea por verificación) y las fallas y advertencias también como anotaciones del run. Solo lee el clúster, nunca muestra valores de secretos y corre aunque el deploy haya fallado.

Resultado esperado en el log para `ms-products-tbd` en el sandbox (ejemplo):

| Verificación | Estado | Detalle |
|---|---|---|
| Workload | ✅ OK | Rollout `Healthy`, 2/2 réplicas listas, imagen `ms-products-tbd:v1.2.4-dev.65`, paso 6/6 |
| Probes | ✅ OK | startup hasta 105 s (15 s + 30 intentos cada 3 s), readiness si, liveness si |
| Pods | ✅ OK | 2/2 pods Running y Ready, 0 reinicios |
| Distribución | ✅ OK | 2 pods en 2 nodo(s) |
| Service | ✅ OK | `ms-products-tbd` (80/http) con 2 endpoint(s) listos |
| Ingress | ✅ OK | `ms-products-tbd` host `ms-products-tbd.dev.mi-dominio.internal` → IP de NGINX |
| Ingress canary | ℹ️ Info | `ms-products-tbd-ms-products-tbd-canary` peso 0% |
| Montaje ms-products-tbd | ✅ OK | azure: montado en 2 pod(s) |
| Secret ms-products-tbd-secrets | ✅ OK | 1 clave(s) con valor: PRODUCTS_TEST_SECRET (no se muestran valores) |
| Workload identity | ✅ OK | ServiceAccount `ms-products-tbd` con el client-id del `values.yml` |
| Eventos | ℹ️ Info | Fallos de startup probe durante el arranque |

Cómo leerla:

- **`fail`** (❌ en la tabla de abajo) hace fallar el job, se salta el smoke test y queda como anotación de error. **`warn`** (⚠️) solo deja una anotación de advertencia.
- **Rol de cada pod**, en la tabla *Pods*: **canary** (revisión nueva mientras el canary avanza), *estable* (la que recibe el tráfico) o *anterior (bajando)* (revisión vieja que Argo Rollouts todavía no eliminó). Los conteos de réplicas y la distribución por nodo solo consideran la revisión actual.
- **Ingress canary con nombre repetido:** Argo Rollouts lo nombra `<rollout>-<ingress>-canary` y no se puede cambiar. Es esperado.
- **Eventos de startup probe:** son normales mientras la app arranca. Si salen muchos, sube `health.startupProbe.initialDelaySeconds` en `helm/values-dev.yml`.
- **Advertencias típicas del sandbox:**
  - *Distribución*, si los dos pods quedan en el mismo nodo;
  - *PDB*, con una sola réplica: bloquea el drenado de nodos;
  - *HPA sin métricas*, en los primeros minutos después de crear el clúster.

  Ninguna impide probar el servicio.

Para practicar, provoca una falla y mira qué fila la detecta. Deshaz el cambio al terminar:

| Qué cambias | Fila que falla | Mensaje |
|---|---|---|
| Un `clientId` inexistente en `envs/dev/<servicio>/values.yml` | Montaje, Secret y Pods | Montado en 0 pods; Secret ausente; pods en `ContainerCreating` |
| Quitas la IP del AKS del firewall del Key Vault | Montaje y Secret | Evento `FailedMount` con *403 ForbiddenByConnection* |
| Un `keyVaultSecret` que no existe en `helm/values-dev.yml` | Montaje y Secret | Evento `FailedMount` con *SecretNotFound* |
| Un tag de imagen inexistente | Workload y Pods | `ImagePullBackOff`; el deploy vuelve a la versión anterior y el tag no coincide |

Para revisar los secretos a mano, ver [Validar los secretos](#validar-los-secretos).

## 7. Probar el servicio

```bash
IP=$(kubectl get svc -n app-routing-system nginx -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
curl -k -H 'Host: <servicio>.dev.mi-dominio.internal' "https://$IP/"
```

El secreto TLS `wildcard-internal-tls` no existe en el sandbox, así que NGINX responde con su certificado por defecto (`-k`). Repite el `curl` mientras avanza el canary: el porcentaje de cada paso va a la versión nueva.

Para mirar el Rollout desde tu máquina (solo lectura):

```bash
kubectl -n <namespace> get rollout <servicio>
kubectl -n <namespace> get pods -L rollouts-pod-template-hash
kubectl -n <namespace> get events --sort-by=.lastTimestamp | tail -20
```

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `The VM size of Standard_B2ms is not allowed` | La suscripción no permite la serie B en esa región | Default actual `Standard_D2as_v6`, o `--node-size` con otro tamaño permitido |
| Pod nuevo `Pending`, evento `Insufficient cpu`, Rollout `RolloutAborted … timed out progressing` | Un solo nodo de 2 vCPU | `./create-aks.sh --subscription "$SUB" --acr "$ACR" --nodes 2 --apply` (escala el clúster existente) |
| Kyverno `platform-images`: *Las imágenes deben venir del ACR corporativo* | El registry del sandbox no está en la política | `ACR_LOGIN_SERVER` en GitHub (build) y `platform.registry` en el GitOps (deploy) |
| `helm lint`: *additional properties 'analysisEnabled' not allowed* | El chart de `main` de `platform-charts` aún no tiene la clave | Publica primero `platform-charts` y luego el GitOps |
| *Deploy checks* falla en *Secret …-secrets*: *No existe* | El volumen CSI no se montó (identidad, credencial federada, red del Key Vault o nombre del secreto) | Eventos `FailedMount` en la misma tabla; ver [Validar los secretos](../apps/config-y-secretos.md#validar-los-secretos) |
| *Deploy checks* falla en *Workload*: *Se esperaba el tag …* | El deploy falló y `helm rollback` volvió a la revisión anterior | El error real está en el step *Helm deploy*, arriba en el mismo job |
| Rollout `Degraded` en el primer ciclo, `pods nuevos 0` | Quedó abortado por un intento anterior con la misma imagen | El deploy lo reintenta solo una vez por job (`status.abort: false`) |
| `conflict with "rollouts-controller" using v1: .spec.selector` | Server-side apply de Helm 4 contra el selector que maneja Argo Rollouts | `helm-deploy` usa `--server-side=false`; actualiza `platform-actions` |
| Pod en `ContainerCreating`, evento *failed to mount secrets store objects* | No existe el Key Vault de `platform.keyVault.name`, o falta el secreto | `create-kv.sh --apply --secret <nombre>` (paso 3) |
| Montaje del CSI con *No matching federated identity record found* (AADSTS70021) | La identidad del addon no tiene credencial federada para el ServiceAccount | `create-kv.sh --apply --workload <namespace>/<servicio>` |
| Montaje del CSI con *AADSTS700016 Application … was not found* o *identity not found* | `platform.keyVault.clientId` es de un AKS anterior | `create-kv.sh --apply` y el `clientId` que imprime en el `values.yml` del servicio |
| Montaje del CSI con *403 ForbiddenByConnection* | El firewall del Key Vault no acepta la IP de salida del AKS | `create-kv.sh --apply`; si recreaste el AKS, su IP cambió. Ver [Red del Key Vault](#red-del-key-vault) |
| Montaje del CSI con *403 Forbidden* (sin `ForbiddenByConnection`) | La identidad del addon no tiene Key Vault Secrets User (o el rol aún se propaga) | `create-kv.sh --apply`; espera unos minutos |
| `VaultAlreadyExists` al crear el Key Vault | El nombre está en soft delete o es de otra suscripción | `create-kv.sh` lo recupera si es tuyo; si no, `--key-vault <otro>` |
| El servicio no necesita secretos y el pod no arranca | El chart monta `secrets` de los values del servicio | Quítalos en `helm/values-<env>.yml` del servicio (no `secrets: []` en GitOps) |

## Volver al AKS real

1. Variables de GitHub: `ACR_LOGIN_SERVER`, `AKS_RESOURCE_GROUP_DEV`, `AKS_CLUSTER_NAME_DEV` y `DEPLOY_MODE` con los valores del ambiente compartido (o bórralas del repo si las pusiste ahí).
2. `envs/dev/_platform.yml`: devuelve `traffic.provider`, `rollout.analysisEnabled` y `platform.registry` a los valores del ambiente compartido. En el `values.yml` de cada servicio con secretos, cambia `platform.keyVault` al Key Vault y la identidad del ambiente compartido.
3. Los pasos del canary de `values-dev.yml` pueden quedarse: son del servicio.

## Borrar

```bash
./destroy.sh --subscription "$SUB"            # revisa los comandos
./destroy.sh --subscription "$SUB" --apply    # borra
```

Borra el app registration del service principal, el resource group con el ACR, el AKS (Azure borra también el grupo de nodos `MC_…`) y el Key Vault, y las carpetas locales de credenciales y kubeconfig. Opciones: `--resource-group`, `--sp-name` y `--cluster`. El secreto de Vault y las variables de GitHub se quitan a mano.

El Key Vault queda en **soft delete** durante 7 días con el nombre reservado. `create-kv.sh` lo recupera con sus secretos. Para liberar el nombre antes: `az keyvault purge -n kv-ncd-backend-dev`. Con **protección de purga** activa no se puede purgar hasta la fecha programada (`az keyvault show-deleted -n <nombre> --query properties.scheduledPurgeDate`): solo queda recuperarlo o usar otro nombre con `--key-vault`.
