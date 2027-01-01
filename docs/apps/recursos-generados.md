---
title: "Recursos generados y seguridad"
sidebar_label: "Recursos generados"
sidebar_position: 8
description: "Qué objetos de Kubernetes crea el chart según los values, la seguridad que aplica siempre y las políticas de Kyverno."
---

## Objetos que crea

| Objeto | Nombre | Cuándo |
|---|---|---|
| ServiceAccount | `<servicio>` | Siempre. Con `secrets`, anotado con la workload identity |
| Service | `<servicio>` | Siempre (ClusterIP, puerto `http`) |
| Service | `<servicio>-preview` | `rollout.strategy: bluegreen` |
| Service | `<servicio>-canary` | Canary con `traffic.provider: nginx` |
| Rollout | `<servicio>` | `platform.rollouts.enabled` distinto de `false` |
| Deployment | `<servicio>` | `platform.rollouts.enabled: false` |
| ConfigMap | `<servicio>-config` | Hay `config` |
| SecretProviderClass | `<servicio>` | Hay `secrets` |
| Secret | `<servicio>-secrets-<hash>` (Key Vault) · `<servicio>-secrets-hv-<hash>` (HashiCorp Vault) | Hay `secrets` (lo crea el CSI driver al montar; el hash cambia con la lista de secretos) |
| AnalysisTemplate | `<servicio>-slo` | Canary con tráfico o blue-green |
| HorizontalPodAutoscaler | `<servicio>` | `platform.autoscaling.enabled` |
| PodDisruptionBudget | `<servicio>` | Réplica mínima mayor que 1 |
| NetworkPolicy | `<servicio>` | `platform.networkPolicy.enabled` |
| DestinationRule, VirtualService | `<servicio>` | `traffic.provider: istio` |
| Ingress | `<servicio>` | `traffic.provider: nginx` y hay host |

Etiquetas en todos: `app.kubernetes.io/name`, `instance`, `version` (tag), `part-of`, `managed-by`, `helm.sh/chart` y `platform.mi-org.io/team`.

## Lo que el chart fija siempre

No se configuran por values: son el estándar de seguridad y operación de la plataforma.

| Área | Configuración | Qué implica para la app |
|---|---|---|
| Usuario | `runAsNonRoot`, UID y GID `65532` | La imagen debe funcionar sin root (las bases distroless de la plataforma ya lo hacen) |
| Sistema de archivos | `readOnlyRootFilesystem: true`, `/tmp` como emptyDir (`platform.tmpSizeLimit`) | Solo se puede escribir en `/tmp` |
| Privilegios | `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, `seccompProfile: RuntimeDefault` | Sin capacidades especiales |
| Token de Kubernetes | `automountServiceAccountToken: false` | La app no habla con la API de Kubernetes |
| Variables de servicio | `enableServiceLinks: false` | No se inyectan variables `*_SERVICE_HOST` |
| Apagado | `preStop` de 10 s y `terminationGracePeriodSeconds: 40` | El pod deja de recibir tráfico antes de recibir SIGTERM; la app tiene hasta 30 s para terminar |
| Distribución | `topologySpreadConstraints` por zona | Réplicas repartidas entre zonas cuando es posible |
| Istio | `holdApplicationUntilProxyStarts: true` | La app arranca cuando el sidecar ya está listo |
| Historial | `revisionHistoryLimit: 3` | — |

## NetworkPolicy

Con `platform.networkPolicy.enabled: true` (por defecto):

| Dirección | Permitido |
|---|---|
| Entrada | Pods del mismo namespace y de `platform.networkPolicy.allowedNamespaces` |
| Salida | DNS (`kube-system`, puerto 53), istiod (`istio-system`, 15012 y 15017), pods del mismo namespace y lo que declare `platform.networkPolicy.egress` |

:::warning Salida restringida

Con la NetworkPolicy activa, el pod **no** puede llamar a otro namespace, a bases de datos administradas ni a servicios externos salvo que DevSecOps lo permita en el GitOps del servicio (desde el chart 1.13.4):

```yaml
platform:
  networkPolicy:
    egress:
      - cidr: 10.203.0.0/16          # private endpoints de APIM, Redis, Event Hub…
        ports: [443, 6380]
      - cidr: 0.0.0.0/0              # salida a internet, solo si hace falta
        except: [169.254.169.254/32]
        ports: [443]
      - namespace: mbk-backend       # otro namespace del clúster
```

Cada regla lleva `cidr` (con `except` opcional) o `namespace`, nunca los dos. `ports` es opcional (sin él, todos los puertos) y `protocol` es `TCP` por defecto o `UDP`. Pide a DevSecOps la regla antes de desplegar si tu servicio llama fuera de su namespace.

:::

### Por qué hay que configurarla

La NetworkPolicy funciona como lista blanca: en un clúster que las aplica (AKS con `networkPolicy` `azure`, `calico` o `cilium`), todo lo que no está permitido se bloquea. Las apps desplegadas con charts anteriores que no crean NetworkPolicy no tienen esa restricción, así que un servicio migrado al chart de plataforma puede necesitar reglas que antes no hacían falta:

| Dirección | Qué deja por defecto | Qué suele faltar | Cuándo importa |
|---|---|---|---|
| Entrada | Pods del mismo namespace y `allowedNamespaces` | El namespace del ingress controller propio (ej. `ingress-controller`) | Al publicar el Ingress: sin la regla, NGINX no llega al pod y responde 504 |
| Salida | DNS, istiod y pods del mismo namespace | APIM, Redis, Event Hub, Entra ID u otros namespaces | Desde el primer despliegue: las llamadas fallan por timeout |

Para saber si el clúster las aplica: `az aks show -g <rg> -n <aks> --query networkProfile.networkPolicy -o tsv` (vacío o `none` = no se aplican).

Dónde va cada regla:

- **`allowedNamespaces`** es igual para todos los servicios del ambiente que usan el mismo ingress controller: va una sola vez en `envs/<env>/_platform.yml`. La lista se reemplaza completa.

  ```yaml
  # platform-gitops-aks/envs/dev/_platform.yml
  platform:
    networkPolicy:
      allowedNamespaces: [ingress-controller, monitoring, k6, litmus]
  ```

  Mantén `k6` y `litmus` si el ambiente corre pruebas de carga o caos: k6-operator y las sondas de Litmus llaman al servicio desde esos namespaces.

- **`egress`** depende de a qué llama cada servicio: va en `envs/<env>/<servicio>/values.yml`.

`platform.networkPolicy.enabled: false` deja el servicio sin NetworkPolicy, como los charts anteriores. Funciona sin configurar nada, pero quita el aislamiento: úsalo solo de forma temporal.

## Políticas de Kyverno

Además del schema, Kyverno valida en el clúster:

| Política | Exige |
|---|---|
| `platform-workload-standards` | `requests` y `limits` de CPU y memoria; `readinessProbe` y `livenessProbe` HTTP |
| `platform-images` | Imágenes de un ACR aprobado (variable `registries` de la política; en el pipeline `helm-validate` suma el `ACR_LOGIN_SERVER` del build); tag `vX.Y.Z`, `vX.Y.Z-rc.N` o `vX.Y.Z-dev.N` |
| `platform-verify-images` | Firma Cosign keyless y SBOM SPDX del job `build` de `platform-workflows` |
| `platform-standard-labels` | Etiquetas `app.kubernetes.io/name`, `version`, `part-of` y `platform.mi-org.io/team` |
| `platform-pod-security` | Sin acceso al host, no root, `readOnlyRootFilesystem`, `capabilities.drop: [ALL]`, sin token automático |
| `platform-hpa-standards` | `maxReplicas` ≤ 10, `minReplicas` entre 1 y `maxReplicas`, objetivo de CPU entre 50 y 90 % |

El chart ya cumple todo esto con los valores por defecto. Las políticas protegen de cambios a mano y de imágenes que no salieron del pipeline.
