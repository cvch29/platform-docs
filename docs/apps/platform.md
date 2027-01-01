---
title: "Valores de plataforma (platform.*)"
sidebar_label: "Valores de plataforma"
sidebar_position: 7
description: "Lo que DevSecOps define por ambiente en platform-gitops-aks: réplicas, HPA, PDB, Key Vault, análisis, Istio, NGINX y red."
---

`platform.*` lo define **DevSecOps** en `platform-gitops-aks`: lo común del ambiente en `envs/<env>/_platform.yml`, y lo propio de un servicio (su Key Vault y sus excepciones) en `envs/<env>/<servicio>/values.yml`. El equipo del servicio no lo edita, pero conviene conocerlo: explica cómo escala, qué umbrales usa el canary y a qué Key Vault accede.

```yaml title="envs/dev/_platform.yml (todo el ambiente)"
platform:
  ingress:
    domain: dev.mi-dominio.internal
  autoscaling:
    enabled: true
    minReplicas: 1
    maxReplicas: 3
  analysis:
    count: 3
```

```yaml title="envs/dev/ms-products-tbd/values.yml (el servicio)"
platform:
  team: team-products
  keyVault:
    name: kv-ncd-backend-dev
    tenantId: <tenant-id>
    clientId: <client-id-de-la-workload-identity>
  autoscaling:
    maxReplicas: 2
```

El valor final combina los dos, y el del servicio gana: `ms-products-tbd` escala de 1 a 2 réplicas y lee de `kv-ncd-backend-dev`.

## Réplicas y escalado

| Clave | Por defecto | Regla |
|---|---|---|
| `autoscaling.enabled` | `true` | Con HPA, el chart no fija réplicas |
| `autoscaling.minReplicas` | `2` | 1 a `maxReplicas` (Kyverno) |
| `autoscaling.maxReplicas` | `6` | Máximo 10 (Kyverno) |
| `autoscaling.targetCPUUtilizationPercentage` | `70` | Entre 50 y 90 (Kyverno) |
| `replicas` | `2` | Solo sin HPA |
| `pdb.minAvailable` | `1` | El PDB solo se crea si la réplica mínima es mayor que 1 |

El HPA mide CPU sobre `resources.requests.cpu` y espera 5 minutos antes de reducir réplicas. Valores típicos:

| Ambiente | min | max | PDB |
|---|---|---|---|
| dev | 1 | 2 a 3 | — |
| prod | 3 | 10 | `minAvailable: 2` |

## Key Vault

| Clave | Para qué |
|---|---|
| `keyVault.name` | Key Vault del servicio. Va en `envs/<env>/<servicio>/values.yml`, no en `_platform.yml`: cada servicio puede tener el suyo |
| `keyVault.tenantId` | Tenant de Entra ID |
| `keyVault.clientId` | Workload identity con permiso de lectura de secretos |
| `keyVault.prefix` | Prefijo por defecto de los secretos del servicio |

Obligatorios (salvo `prefix`) si el servicio usa `secrets`. Van siempre en el `values.yml` del servicio. Ver [Key Vault por servicio](./config-y-secretos.md#key-vault-por-servicio).

## Análisis del canary

| Clave | Por defecto |
|---|---|
| `analysis.latencyP95Ms` | `500` |
| `analysis.interval` | `1m` |
| `analysis.count` | `5` |
| `analysis.failureLimit` | `1` |
| `analysis.dynatrace.enabled` | `false` (sin Dynatrace no hay AnalysisTemplate) |
| `analysis.dynatrace.url` | `""` (https obligatorio si se activa) |
| `analysis.dynatrace.secretName` | `dynatrace-api` (clave `token`) |
| `analysis.dynatrace.entitySelector` | `type(SERVICE),tag("service:<servicio>")` |
| `analysis.dynatrace.maxErrorRatePercent` | `1` |

## Red y entrada

| Clave | Por defecto | Para qué |
|---|---|---|
| `ingress.domain` | `mi-dominio.internal` | Dominio del ambiente. `ingress.host` debe terminar aquí |
| `istio.gateway` | `istio-ingress/internal-gateway` | Gateway del tráfico externo |
| `istio.timeout` | `10s` | Timeout por petición |
| `istio.retries` | `2` | Reintentos |
| `nginx.ingressClassName` | `webapprouting.kubernetes.azure.com` | Clase de Ingress |
| `nginx.tlsSecretName` | `wildcard-internal-tls` | Certificado TLS |
| `networkPolicy.enabled` | `true` | NetworkPolicy del servicio |
| `networkPolicy.allowedNamespaces` | `istio-ingress`, `app-routing-system`, `monitoring`, `k6`, `litmus` | Quién puede llamar al servicio además de su namespace |
| `networkPolicy.egress` | `[]` | Salidas permitidas además de DNS, istiod y el propio namespace: `[{cidr, except?, ports?, protocol?}]` o `[{namespace, ports?}]` |
| `nodeSelector` | `{}` | Etiquetas de nodo donde corren los pods (ej. `agentpool: vmssmbkdev02`). Vacío = cualquier nodo |
| `envFromConfigMaps` | `[]` | ConfigMaps existentes que se inyectan con `envFrom` antes de `<servicio>-config` (puente temporal) |

## Otros

| Clave | Por defecto | Para qué |
|---|---|---|
| `registry` | `acrcvch29.azurecr.io` | Registro de imágenes |
| `partOf` | `mi-org-platform` | Etiqueta `app.kubernetes.io/part-of` |
| `team` | `""` | Etiqueta `platform.mi-org.io/team` (Kyverno la exige) y notificaciones |
| `rollouts.enabled` | `true` | `false` = Deployment en lugar de Rollout |
| `tmpSizeLimit` | `256Mi` | Tamaño de `/tmp` |

## Cómo pedir un cambio

Abre un PR en `platform-gitops-aks` sobre `envs/<env>/<servicio>/values.yml` para un cambio de tu servicio, o sobre `envs/<env>/_platform.yml` si aplica a todo el ambiente (o pídelo a DevSecOps) con el valor y el motivo: por ejemplo, subir `maxReplicas` por una campaña o relajar `latencyP95Ms` para un endpoint de reportes.
