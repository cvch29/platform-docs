---
title: "Estrategia de despliegue"
sidebar_label: "Estrategia de despliegue"
sidebar_position: 6
description: "rollout: canary, blue-green o actualización simple, pasos, análisis automático y rollback."
---

## Modos

| Configuración | Objeto | Cómo se despliega una versión nueva |
|---|---|---|
| `rollout.strategy: canary` (por defecto) | Argo Rollout | Reparte tráfico por pasos (`rollout.steps`) y mide la versión nueva con el análisis. Si falla, vuelve sola a la estable |
| `strategy: canary` + `canaryEnabled: false` | Argo Rollout | Reemplaza pods de a poco (25 % extra, nunca menos de los disponibles). Sin reparto de tráfico, pasos ni análisis |
| `strategy: bluegreen` | Argo Rollout | Levanta la versión completa detrás de `<servicio>-preview`, corre el análisis y, si pasa, cambia todo el tráfico de una vez |
| `platform.rollouts.enabled: false` | Deployment | RollingUpdate estándar (25 % extra, 0 no disponibles). Lo decide DevSecOps |

## canary

```yaml
rollout:
  strategy: canary
  steps:
    - setWeight: 20
    - pause: { duration: 2m }
    - setWeight: 50
    - pause: { duration: 2m }
```

Estos son los pasos por defecto. Tras el último paso, la versión nueva pasa al 100 %.

Con NGINX, Argo Rollouts crea un segundo Ingress para el canary. Su nombre lo fija Argo Rollouts como `<rollout>-<ingress estable>-canary` y no se puede configurar. Como el Rollout y el Ingress se llaman igual que el servicio, queda `ms-products-tbd-ms-products-tbd-canary`. Es esperado: no lo borres ni lo edites, Argo Rollouts lo administra y ajusta su `canary-weight` en cada paso.

| Paso | Regla |
|---|---|
| `setWeight` | 1 a 100: porcentaje de tráfico hacia la versión nueva |
| `pause.duration` | `30s`, `5m`, `1h`. El análisis sigue midiendo durante la pausa |

Cada elemento de `steps` lleva **una sola** clave (`setWeight` o `pause`).

```mermaid
sequenceDiagram
  autonumber
  participant P as Pipeline
  participant R as Argo Rollouts
  participant A as Análisis (Dynatrace)
  P->>R: image.tag nuevo (GitOps)
  R->>R: setWeight 20
  R->>A: inicia análisis (desde el paso 1)
  A-->>R: errores ≤ 1 % y p95 ≤ 500 ms
  R->>R: pause 2m · setWeight 50 · pause 2m
  alt análisis OK
    R->>R: 100 % a la versión nueva
  else análisis falla
    R->>R: aborta y vuelve 100 % a la estable
  end
```

Sugerencia por ambiente:

| Ambiente | Pasos | Por qué |
|---|---|---|
| dev | `50` → `30s` | Rápido, poco tráfico |
| qa | `20` → `2m` → `50` → `2m` (por defecto) | Coincide con las pruebas de carga y caos |
| prod | `10` → `5m` → `30` → `5m` → `60` → `5m` | Exposición gradual con tráfico real |

## bluegreen

```yaml
rollout:
  strategy: bluegreen
```

- Crea el Service `<servicio>-preview` que apunta a la versión nueva.
- Antes de promover corre el mismo análisis (`prePromotionAnalysis`).
- Promoción automática si el análisis pasa. La versión anterior se apaga 60 s después.
- `rollout.steps` no se usa.

## Análisis automático

Con canary (con tráfico) o blue-green y Dynatrace activado (`platform.analysis.dynatrace.enabled: true`), el chart crea un AnalysisTemplate `<servicio>-slo` con dos métricas de la API de Dynatrace (`/api/v2/metrics/query`, últimos 5 minutos):

| Métrica | Métrica de Dynatrace | Condición de éxito | Parámetro (`platform.analysis`) | Por defecto |
|---|---|---|---|---|
| Tasa de errores del servidor | `builtin:service.errors.server.rate` | `≤ maxErrorRatePercent` | `dynatrace.maxErrorRatePercent` | `1` % |
| Latencia p95 | `builtin:service.response.time:percentile(95)` | `≤ latencyP95Ms` | `latencyP95Ms` | `500` ms |

Cada métrica se mide `count` veces (5) cada `interval` (1m). Con más de `failureLimit` (1) mediciones fallidas, el despliegue se aborta.

Requisitos, que los define DevSecOps:

- `platform.analysis.dynatrace.url`: URL https del tenant, por ambiente en `platform-gitops-aks/envs/<env>/_platform.yml`. Sin URL, el chart falla con *platform.analysis.dynatrace.url es obligatorio*.
- Secret `dynatrace-api` en el namespace del servicio, con la clave `token` (scope `metrics.read`).
- El servicio debe estar etiquetado en Dynatrace como `service:<servicio>`, o hay que definir `dynatrace.entitySelector`.

**Sin Dynatrace activado no se crea el AnalysisTemplate**: el canary avanza solo con sus pausas y el blue-green promueve sin análisis. Es el comportamiento por defecto del chart 1.11.0.

:::note Las métricas son del servicio completo

Dynatrace mide el servicio entero, así que durante el canary la métrica mezcla el tráfico de la versión nueva y de la estable. Un error que solo afecta al canary se nota en proporción a su peso (`setWeight`).

:::

Configuración paso a paso para DevSecOps: [Observabilidad (Dynatrace)](../herramientas/observabilidad.md). El chart guarda como ejemplo comentado (en `templates/analysistemplate.yaml`) las métricas de Prometheus que separan por versión con Istio o NGINX, por si algún clúster vuelve a tener kube-prometheus-stack.

:::note Sin tráfico, el análisis pasa

Si la versión nueva no recibe peticiones, no hay datos y la métrica se considera correcta. Por eso el pipeline corre smoke y regresión después del despliegue. En prod, el p95 suele ser más estricto (`400` ms).

:::

Los umbrales los define DevSecOps por ambiente. Si tu servicio necesita otros (por ejemplo, un endpoint lento por diseño), pídelo con el valor y el motivo.

## Verificación post-deploy

Después de `helm-deploy` o de la espera de Argo CD, el job **Deploy** corre `delivery/deploy-checks` y deja en el resumen del run la tabla de pods, con el rol de cada uno. El resultado de cada verificación queda en el log del step, y las fallas y advertencias también como anotaciones del run. Solo lee el clúster, nunca imprime valores de secretos y corre aunque el despliegue haya fallado, para que veas qué quedó mal sin entrar al clúster.

| Verificación | Falla (❌) | Revisar (⚠️) |
|---|---|---|
| Workload | Ninguna réplica lista, tag distinto al desplegado o Rollout `Degraded` | Rollout en pausa o réplicas incompletas |
| Recursos y probes | — | Faltan requests de CPU o memoria, límite de memoria, readiness o liveness |
| Rutas de probes | — | La ruta HTTP del readiness o el liveness del chart (`health.readiness`, `health.liveness`) no es la que expone el servicio según su perfil (por ejemplo `/actuator/health/readiness` en un Quarkus, que expone `/q/health/ready`). Corrige los values del chart |
| Pods | Sin pods, ninguno listo o en `CrashLoopBackOff`, `ImagePullBackOff`, `CreateContainerConfigError` | Pods sin Ready, reinicios u `OOMKilled` |
| Distribución | — | Más de un pod y todos en el mismo nodo |
| Service | Sin Service o sin endpoints listos | — |
| Ingress | — | Ingress sin dirección asignada. El ingress canary de Argo Rollouts se muestra con su peso |
| Config | — | — (informa si hay ConfigMap) |
| Secretos | Volumen CSI no montado, Secret `<servicio>-secrets-<hash>` ausente o con claves vacías | — |
| Workload identity | El `client-id` del ServiceAccount no coincide con el del `SecretProviderClass` | Pod sin la etiqueta `azure.workload.identity/use` |
| HPA | — | Sin métricas (metrics-server o `resources.requests`) |
| PDB | — | 0 interrupciones permitidas: bloquea el drenado de nodos en un upgrade del AKS |
| Namespace y cuota | — | Pod Security distinto de `restricted` o una `ResourceQuota` al 90 % o más |
| Argo CD | — | Application distinta de `Synced/Healthy` |
| Eventos | — | Eventos Warning del servicio en los últimos 15 minutos. Los *Startup probe failed* del arranque se informan aparte |

La tabla de pods indica el rol de cada uno: **canary**, *estable* o *anterior (bajando)*. Los eventos Warning del servicio quedan en un grupo plegable del log. Una **Falla** hace fallar el job y se salta el smoke test ([Pruebas funcionales](./pruebas.md)). Las advertencias no fallan el job, pero aparecen como anotaciones en el run. Para revisar los secretos a mano, ver [Validar los secretos](./config-y-secretos.md#validar-los-secretos).

## Rollback

- **Automático**: si el análisis falla, Argo Rollouts aborta y devuelve el 100 % del tráfico a la versión estable.
- **Por tiempo**: si el despliegue no progresa en 10 minutos (`progressDeadlineSeconds: 600`), se aborta.
- **Manual**: `workflow-rollback.yml` del repo del servicio vuelve el GitOps al tag anterior. Argo Rollouts guarda 2 revisiones para volver rápido (`rollbackWindow`). Argo CD lee `helm/values-<env>.yml` del servicio en el tag destino: no vuelvas a un tag anterior al formato `values-<env>.yml` (ver [Migrar los values de un repo al formato nuevo](./index.mdx#migrar-los-values-de-un-repo-al-formato-nuevo)).
