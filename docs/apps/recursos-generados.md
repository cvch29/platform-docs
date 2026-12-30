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
| Secret | `<servicio>-secrets` | Hay `secrets` (lo crea el CSI driver al montar) |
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
| Salida | DNS (`kube-system`, puerto 53), istiod (`istio-system`, 15012 y 15017) y pods del mismo namespace |

:::warning Salida restringida

Con la NetworkPolicy activa, el pod **no** puede llamar a otro namespace, a bases de datos administradas ni a servicios externos. El chart no tiene hoy una lista de salida configurable: si tu servicio lo necesita, pídelo a DevSecOps antes de desplegar.

:::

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
