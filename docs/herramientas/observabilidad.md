---
title: "Observabilidad: de Prometheus a Dynatrace"
sidebar_label: "Observabilidad (Dynatrace)"
sidebar_position: 6.5
description: "Qué cambió al dejar Prometheus y Grafana, qué quedó comentado como ejemplo y cómo activar Dynatrace en el análisis del canary."
---

Desde el 30-12-2026 la observabilidad de la plataforma es **Dynatrace**. Los clústeres no tienen Prometheus ni Grafana: `kube-prometheus-stack` queda deshabilitado y todo lo que lo consultaba pasa a Dynatrace o deja de depender de métricas externas.

Lo que usaba Prometheus no se borró: queda **comentado como ejemplo** en el mismo archivo, por si algún clúster vuelve a tenerlo.

## Qué cambió

| Componente | Antes | Ahora | Ejemplo comentado en |
|---|---|---|---|
| Análisis del canary y del blue-green (chart `microservice-base` 1.11.0) | Tasa de éxito y p95 de Istio o NGINX en Prometheus, siempre activo | Tasa de errores y p95 del servicio en Dynatrace, solo con `platform.analysis.dynatrace.enabled: true`. Sin Dynatrace no se crea el AnalysisTemplate | `platform-charts/charts/microservice-base/templates/analysistemplate.yaml` (bloque `{{/* */}}`) y `values.yaml` (`prometheusAddress`, `successRate`) |
| Pruebas de carga (`testing-automation/k6-performance`) | Métricas a Prometheus por remote write | Sin envío de métricas. Los thresholds los evalúa k6, como antes | `k6-performance/action.yml` (`--out experimental-prometheus-rw` y `K6_PROMETHEUS_RW_*`) |
| Caos (`platform-chaos-engineering/experiments/web-api`) | `promProbe` de tasa de éxito y p95 al final de cada experimento | Solo el `httpProbe` continuo y, en `pod-delete`, el `k8sProbe` del Rollout | Los tres YAML con `promProbe` (`pod-delete`, `pod-cpu-hog`, `pod-network-latency`) |
| Herramientas del clúster (`platform-charts/gitops/values.yaml`) | `kube-prometheus-stack: { enabled: true }` | `enabled: false` | La línea original, comentada encima |
| ServiceMonitors de Argo CD y Argo Rollouts (`tools/argo-cd`, `tools/argo-rollouts`) | `serviceMonitor: { enabled: true }` | `enabled: false`: sin los CRDs de Prometheus el sync fallaría | La línea original, comentada encima |
| Diagnóstico (`self-service/aks-diagnostics`) | "usar el observability stack (Grafana/Log Analytics)" | "usar Dynatrace o Log Analytics" | — |

Lo que no cambió:

- `kube-prometheus-stack` sigue en `platform-charts/tools/`, y `tools-install` y `tool-monitoring` lo pueden instalar a mano.
- `istiod` mantiene `enablePrometheusMerge`, que no requiere Prometheus.
- Los umbrales `successRate` de `platform-gitops-aks/envs/prod/*/values.yml` ya no tienen efecto; se pueden quitar.

## Activar Dynatrace en el análisis del canary

Lo configura DevSecOps por ambiente. Sin estos pasos el canary avanza solo con sus pausas y el blue-green promueve sin análisis.

1. **Token de API** de Dynatrace con el scope `metrics.read`.
2. **Secret en el namespace de cada servicio**, con la clave `token`:

   ```bash
   kubectl -n <namespace> create secret generic dynatrace-api --from-literal=token='<token>'
   ```

   El nombre se cambia con `platform.analysis.dynatrace.secretName`.
3. **URL del tenant** en `platform-gitops-aks/envs/<env>/_platform.yml`:

   ```yaml
   platform:
     analysis:
       dynatrace:
         enabled: true
         url: https://<tenant>.live.dynatrace.com
   ```

   Sin `url`, el chart falla con *platform.analysis.dynatrace.url es obligatorio*; con http, con *debe ser https*.
4. **Etiqueta del servicio en Dynatrace**: el selector por defecto es `type(SERVICE),tag("service:<servicio>")`. Si los servicios se etiquetan distinto, definir `platform.analysis.dynatrace.entitySelector`.
5. **Quitar `rollout.analysisEnabled: false`** del ambiente si estaba puesto (hoy dev lo tiene en `_platform.yml`). Con `false` no hay análisis aunque Dynatrace esté activo.

### Qué mide

| Métrica | Métrica de Dynatrace | Falla si | Parámetro |
|---|---|---|---|
| Tasa de errores del servidor | `builtin:service.errors.server.rate` | supera `maxErrorRatePercent` (1 %) | `platform.analysis.dynatrace.maxErrorRatePercent` |
| Latencia p95 | `builtin:service.response.time:percentile(95)` | supera `latencyP95Ms` (500 ms) | `platform.analysis.latencyP95Ms` |

Las consultas van a `/api/v2/metrics/query` con los últimos 5 minutos, `count` veces (5) cada `interval` (1m). Con más de `failureLimit` (1) mediciones fallidas, Argo Rollouts aborta y vuelve a la versión estable.

:::note Diferencia con Prometheus

Prometheus separaba las métricas por versión (label `destination_version` de Istio o el Service `-canary` de NGINX). Dynatrace mide el servicio completo, así que durante el canary mezcla el tráfico de la versión nueva y de la estable: un error que solo afecta al canary pesa en proporción a su `setWeight`. Para separar por versión, Dynatrace tiene que etiquetar los pods por versión y el `entitySelector` filtrar por esa etiqueta.

:::

## Volver a usar Prometheus en un clúster

1. En `platform-charts/gitops/values-<clúster>.yaml`: `kube-prometheus-stack: { enabled: true }`, o instalarlo con `tools-install` (casilla Prometheus).
2. En `tools/argo-cd` y `tools/argo-rollouts`: restaurar las líneas comentadas de `serviceMonitor` (`tools.sh` ya apaga el de Argo Rollouts si el CRD no existe).
3. Según lo que se quiera medir, descomentar los ejemplos de la tabla de arriba: métricas del AnalysisTemplate, salida de k6 o `promProbe` de los experimentos.

## Páginas relacionadas

- [Análisis automático del canary](../apps/despliegue.md#análisis-automático), para los equipos de apps.
- [Carga y caos](../apps/carga-y-caos.md): k6 y Litmus sin Prometheus.
- [Valores de plataforma: análisis del canary](../apps/platform.md#análisis-del-canary).
