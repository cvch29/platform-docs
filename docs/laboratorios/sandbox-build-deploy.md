---
title: "Laboratorio: sandbox de build y deploy en Azure"
sidebar_label: "Sandbox build y deploy"
sidebar_position: 7
description: "Paso a paso para levantar un ACR, un service principal y un AKS propios con los scripts de build-sandbox, desplegar un microservicio con Helm y ver el canary, y borrarlo todo."
---

Guía para probar de punta a punta el pipeline de un microservicio (`backend-ms-aks-build` → `backend-ms-aks-deploy`) en recursos de Azure propios, sin tocar los ambientes compartidos. Los scripts están en `platform-infrastructure/scripts/build-sandbox/`.

```mermaid
flowchart LR
  GH["GitHub Actions<br/>build y deploy"] -->|AcrPush| ACR[("ACR<br/>acrsandbox…")]
  GH -->|helm upgrade<br/>kubelogin| AKS["AKS aks-sandbox-dev<br/>NGINX + Argo Rollouts"]
  AKS -->|AcrPull| ACR
  USER["curl"] -->|Host: servicio| AKS
```

| Script | Crea | Cuándo |
|---|---|---|
| `create.sh` | Resource group `rg-build-sandbox`, ACR y service principal `sp-build-sandbox` (AcrPush + Reader sobre el ACR) | Paso 1: basta para probar solo el build |
| `create-aks.sh` | AKS `aks-sandbox-dev` en el mismo grupo, con AcrPull sobre el ACR, NGINX gestionado, CSI, Cilium y Argo Rollouts | Paso 2: para probar el deploy |
| `destroy.sh` | Borra todo lo anterior y las credenciales locales | Al terminar |

Los tres son **vista previa por defecto**: sin `--apply` solo imprimen los comandos.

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
./create-aks.sh --subscription "$SUB" --acr "$ACR" --nodes 2            # revisa los comandos
./create-aks.sh --subscription "$SUB" --acr "$ACR" --nodes 2 --apply    # los ejecuta (5 a 10 minutos)
```

Usa **`--nodes 2`**. Con un nodo de 2 vCPU, los add-ons de AKS ocupan casi toda la CPU y, durante un canary (pod estable + pod nuevo), el pod nuevo queda `Pending` con *Insufficient cpu*. Alternativa: un nodo más grande con `--node-size Standard_D4as_v6`.

Opciones: `--cluster` (`aks-sandbox-dev`), `--node-size` (`Standard_D2as_v6`), `--nodes` (1 a 5), `--location`, `--resource-group`, `--sp-name` y `--skip-rollouts`.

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

## 3. Variables de GitHub

En la organización o en el repo de la app:

| Variable | Valor |
|---|---|
| `ACR_LOGIN_SERVER` | `<acr>.azurecr.io` (paso 1) |
| `AKS_RESOURCE_GROUP_DEV` | `rg-build-sandbox` |
| `AKS_CLUSTER_NAME_DEV` | `aks-sandbox-dev` |
| `DEPLOY_MODE` | `helm` |

## 4. Values del servicio

Lo del **clúster sandbox** va en el GitOps del ambiente; lo del **servicio**, en su repo. Ver [orden de los values](../apps/index.mdx#de-dónde-salen-los-values).

`platform-gitops-aks/envs/dev/<servicio>/app.yaml`:

```yaml
deployer: helm
```

`platform-gitops-aks/envs/dev/<servicio>/values.yaml` (además de `image.tag`, que escribe el pipeline):

```yaml
traffic:
  provider: nginx              # el sandbox no tiene Istio
rollout:
  analysisEnabled: false       # el sandbox no tiene Prometheus: el análisis abortaría el canary
secrets: []                    # el AKS no llega al Vault de la LAN; o usa el driver kv con un Key Vault
platform:
  registry: <acr>.azurecr.io   # la política Kyverno del clúster solo acepta este registry
```

`<servicio>/helm/values-dev.yaml` (repo de la app), para ver el canary paso a paso:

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

## 5. Desplegar y ver el canary

Haz un commit en la app para generar una versión nueva (`-dev.N`). El job de deploy (`helm-deploy`) imprime en cada ciclo:

```text
paso 1/6 setWeight 25 | stable 75% v1.2.4-dev.50 | canary 25% v1.2.4-dev.51 | pods nuevos 1 (1/1 listos) | pausa - | análisis -
paso 2/6 pause 1m     | stable 75% v1.2.4-dev.50 | canary 25% v1.2.4-dev.51 | pods nuevos 1 (1/1 listos) | pausa quedan 42s de 1m | análisis -
...
paso completo         | stable 100% v1.2.4-dev.51 | canary - | pods nuevos 1 | pausa - | análisis -
```

El resumen del job muestra la tabla *Progreso del rollout*. Si el pod nuevo no llega a Ready, la línea dice por qué (`CrashLoopBackOff`, `ImagePullBackOff`, `Unschedulable`…) y, al abortar, el job imprime los eventos y los últimos logs del pod, y vuelve con `helm rollback` a la última revisión con otra imagen.

Un **rerun** de la misma versión solo muestra `paso completo`: la plantilla del pod no cambia y Argo Rollouts no tiene nada que desplegar. Cada prueba del canary necesita una versión nueva.

## 6. Probar el servicio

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
| Pod nuevo `Pending`, evento `Insufficient cpu`, Rollout `RolloutAborted … timed out progressing` | Un solo nodo de 2 vCPU | `az aks nodepool scale -g rg-build-sandbox --cluster-name aks-sandbox-dev -n nodepool1 --node-count 2` |
| Kyverno `platform-images`: *Las imágenes deben venir del ACR corporativo* | El registry del sandbox no está en la política | `ACR_LOGIN_SERVER` en GitHub (build) y `platform.registry` en el GitOps (deploy) |
| `helm lint`: *additional properties 'analysisEnabled' not allowed* | El chart de `main` de `platform-charts` aún no tiene la clave | Publica primero `platform-charts` y luego el GitOps |
| Rollout `Degraded` en el primer ciclo, `pods nuevos 0` | Quedó abortado por un intento anterior con la misma imagen | El deploy lo reintenta solo una vez por job (`status.abort: false`) |
| `conflict with "rollouts-controller" using v1: .spec.selector` | Server-side apply de Helm 4 contra el selector que maneja Argo Rollouts | `helm-deploy` usa `--server-side=false`; actualiza `platform-actions` |
| Pod en `ContainerCreating` con error de montaje del CSI | El chart intenta montar secretos de un Vault o Key Vault inaccesible | `secrets: []` en el GitOps del sandbox, o driver `kv` con un Key Vault propio |

## Volver al AKS real

1. Variables de GitHub: `ACR_LOGIN_SERVER`, `AKS_RESOURCE_GROUP_DEV`, `AKS_CLUSTER_NAME_DEV` y `DEPLOY_MODE` con los valores del ambiente compartido (o bórralas del repo si las pusiste ahí).
2. GitOps del servicio: quita `traffic.provider`, `rollout.analysisEnabled`, `secrets: []` y `platform.registry`.
3. Los pasos del canary de `values-dev.yaml` pueden quedarse: son del servicio.

## Borrar

```bash
./destroy.sh --subscription "$SUB"            # revisa los comandos
./destroy.sh --subscription "$SUB" --apply    # borra
```

Borra el app registration del service principal, el resource group con el ACR y el AKS (Azure borra también el grupo de nodos `MC_…`) y las carpetas locales de credenciales y kubeconfig. Opciones: `--resource-group`, `--sp-name` y `--cluster`. El secreto de Vault y las variables de GitHub se quitan a mano.
