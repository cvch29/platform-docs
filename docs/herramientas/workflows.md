---
title: "Workflows"
sidebar_label: "Workflows"
sidebar_position: 6
---

## Inventario

| Workflow | Uso |
|---|---|
| `tool-argo-cd`, `tool-istio`, `tool-argo-rollouts`, `tool-monitoring`, `tool-kyverno`, `tool-k6`, `tool-litmus`, `tool-sonarqube`, `tool-nexus`, `tool-arc` | Operar una tecnología en un AKS. Todos llaman a `tool-run.yml` |
| `tool-run.yml` | Reutilizable (`workflow_call`): validación, resolución del clúster, aprobación, ejecución, diagnóstico y resumen |
| `tools-install` | Instalar varias tecnologías de una vez en un clúster nuevo, aplicar las raíces de Argo CD (`gitops-root`) y crear la credencial de repos de Argo CD |
| `tools-diagnose` | Estado general del clúster, una Application concreta, un namespace y la validación de Istio con prueba de tráfico |
| `tools-release` | Publica el tag inmutable `tools-vX.Y.Z` (hoy no se usa) |
| `ci-lint` | Lint y render de charts y del catálogo en cada PR |

## Tecnologías y componentes

| Workflow | Componentes (`component`) | Inputs propios |
|---|---|---|
| `tool-argo-cd` | `argo-cd` | `rollout-extension` |
| `tool-istio` | `all`, `istio-base`, `istio-cni`, `istiod`, `istio-ingress` | `self-signed-tls`, `host`, `path` |
| `tool-argo-rollouts` | `argo-rollouts` | — |
| `tool-monitoring` | `kube-prometheus-stack` (deshabilitado desde el 30-12-2026: ver [Observabilidad](./observabilidad.md)) | — |
| `tool-kyverno` | `all`, `kyverno`, `kyverno-policies` | — |
| `tool-k6` | `k6-operator` | — |
| `tool-litmus` | `litmus` | — |
| `tool-sonarqube` | `sonarqube` | — |
| `tool-nexus` | `nexus` | — |
| `tool-arc` | `all`, `arc-controller`, `arc-runners`, `arc-runners-docker` | — |

`all` instala en orden de dependencias; `uninstall` y `rollback` van en orden inverso.

## Comandos

| `command` | Qué hace | Detalles |
|---|---|---|
| `diagnose` (por defecto) | Solo lectura | Sección «Diagnósticos» |
| `diff` | Qué cambiaría en el clúster con el chart de esta rama | `helm template … \| kubectl diff --server-side --force-conflicts`; lista de objetos que cambian y diff completo (hasta 400 líneas). Los Secrets salen enmascarados por `kubectl diff`. Si el namespace no existe, muestra qué se crearía |
| `template` | Renderiza sin conectarse al clúster | Cuenta de objetos por tipo |
| `install` | Instala o repara (idempotente) | `helm upgrade --install --take-ownership --force-conflicts --wait=legacy --timeout 15m --history-max 10`. Crea el namespace, pone `istio-injection` si corresponde y verifica los secrets previos |
| `upgrade` | Actualiza un release que ya existe | Falla si la herramienta no es un release de Helm (evita instalar de cero por error en otro clúster) |
| `adopt` | Convierte en release de Helm lo que instaló Argo CD o se aplicó a mano | No reinstala: toma la propiedad de los recursos (`--take-ownership`). Si ya es release, avisa y no hace nada. Lista los recursos adoptados |
| `rollback` | Vuelve a la revisión anterior, o a `revision` | Con `revision`, un solo componente. Muestra el historial antes y después |
| `uninstall` | Desinstala | Exige escribir el nombre del clúster en `confirm`. Los CRDs quedan |

Todos los comandos que modifican el clúster pasan antes por la protección de Argo CD ([ver Helm o Argo CD](./helm-o-argocd.md)).

## A qué clúster van: input `cluster`

`tools-install`, `tools-diagnose` y los `tool-*` reciben el **nombre del AKS** en `cluster`. El ambiente se deduce del sufijo:

| `cluster` | Ambiente | Resultado |
|---|---|---|
| `aks-platform-dev` | dev | OK |
| `aks-platform-dev-01` | dev | OK |
| `aks-platform-prod-eastus2` | prod | OK |
| `aks-platform-tools` | tools | OK |
| `aks-platform` | — | Rechazado: sin ambiente |
| `aks-qa-dev` | — | Rechazado: dos ambientes |
| `aks;rm` | — | Rechazado: nombre inválido |

Regla: el nombre termina en `-dev`, `-qa`, `-prod` o `-tools`, opcionalmente seguido de `-<sufijo>` (`[a-z0-9]+`).

Con el ambiente se eligen:

- El environment de GitHub `platform-tools-<ambiente>`: identidad de Azure (secretos) y aprobación (prod).
- El catálogo `gitops/values-<ambiente>.yaml` (opciones de cada herramienta y nombre de las Applications `<tool>-<ambiente>`).
- Los `tools/<tool>/values-<ambiente>.yaml`.

`resource-group` es opcional: vacío = variable `AKS_RESOURCE_GROUP_<AMBIENTE>` o, si no existe, `rg-aks-<ambiente>`.

La cola de ejecución (`concurrency`) es por AKS: `platform-tools-<nombre del AKS>`. Dos AKS del mismo ambiente pueden operarse en paralelo; dos runs sobre el mismo AKS, nunca.

Un nombre mal escrito no llega a otro clúster: la identidad del ambiente solo tiene roles sobre los AKS de ese ambiente y el run falla en `aks-connect`.

Varios AKS del mismo ambiente comparten identidad, catálogo y values. Para un AKS extra hay que darle a `id-tools-<ambiente>` los roles sobre ese AKS (ver el documento de OIDC). Limitación actual: los nombres de las Applications usan el ambiente (`<tool>-dev`), así que con Argo CD dos AKS del mismo ambiente necesitarían un catálogo por AKS (`cluster.name` distinto); con Helm no hay conflicto.

## Opciones (`options`)

Se aplican siempre las `tools.<tool>.options` del catálogo del ambiente; los checks del workflow (ej. `rollout-extension` en `tool-argo-cd`) se suman. Así un `upgrade` no pierde por olvido una opción declarada en el catálogo. El step «Options» del run muestra la lista final.

## Diagnósticos

Después de cada comando (y con `diagnose`) el run publica en el resumen:

**Común a todas las tecnologías** (`scripts/tools.sh diagnose`):

- Release de Helm: estado (sin `NOTES` ni values) e historial de las últimas 5 revisiones.
- Application de Argo CD `<tool>-<ambiente>` si existe: manager, sync, health, auto-sync y los recursos que difieren de Git.
- Namespace: deployments, daemonsets, statefulsets, jobs, services, HPA, pods, PVC y eventos Warning.
- Por cada pod no listo: eventos del `describe`, últimos logs y logs del contenedor anterior (reinicios).

**Propio de cada tecnología** (`scripts/diagnose.sh <tecnología>`):

| Tecnología | Qué revisa |
|---|---|
| Argo CD | Versión (imágenes), Applications que no están Synced/Healthy con sus condiciones, ApplicationSets, credenciales de repos (solo nombres y tipo), logs con error de controller, repo-server, applicationset-controller y server |
| Istio | Control plane, gateway (deploy, pods, svc, HPA), webhooks, namespaces con inyección, Gateways y sus certificados (subject, emisor, vencimiento, SAN), PeerAuthentication, `istioctl analyze` y `proxy-status` (istioctl de la misma versión que el chart, con checksum verificado), logs de istiod. Con `host`: VirtualServices del host, namespace y sidecars, pesos del canary y prueba HTTP (301 esperado) y HTTPS (200 esperado) por el ingress vía port-forward, certificado presentado y accesos en los logs del gateway |
| Argo Rollouts | Controller y versión, Rollouts del clúster con fase, paso y réplicas, AnalysisRuns que no terminaron bien (últimos 15), plantillas de análisis, logs con error |
| Prometheus | Prometheus y Alertmanager, cantidad de ServiceMonitors, PodMonitors y PrometheusRules, targets caídos y alertas disparadas (API de Prometheus por port-forward a `prometheus-operated`), logs del operator |
| Kyverno | Pods, webhooks gestionados por Kyverno, políticas, totales pass/fail/warn/error de los PolicyReports y las 15 políticas con más fallos, logs del admission controller |
| k6 | Operator y TestRuns |
| Litmus | Componentes, ChaosEngines y veredictos de ChaosResults |
| SonarQube | Existencia de `sonarqube-jdbc` y `sonarqube-monitoring` (nunca su contenido), `/api/system/status`, logs con error |
| Nexus | `/service/rest/v1/status` y `/status/writable`, logs con error |
| ARC | Controller, scale sets (mínimo, máximo, actuales, en ejecución, pendientes), listeners, runners efímeros por estado, logs con error |

## Requisitos

- Environment `platform-tools-<ambiente>` en `platform-charts` con `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` y `AZURE_SUBSCRIPTION_ID` de `id-tools-<ambiente>`, y reviewers en prod. Paso a paso en el documento de OIDC.
- Secrets previos en el clúster: `grafana-admin` (Prometheus fuera de dev), `sonarqube-jdbc` y `sonarqube-monitoring` (SonarQube), `wildcard-internal-tls` (gateway de Istio; si falta, aviso, y en dev/qa/tools se puede crear uno autofirmado con `self-signed-tls`).
- Solo para `tools-install` con `gitops-root`: variable `PLATFORM_APP_CLIENT_ID` y secret `PLATFORM_APP_PRIVATE_KEY`; opcional `PLATFORM_APP_ID` y `PLATFORM_APP_INSTALLATION_ID` para la credencial de repos de Argo CD.
- La variable `AKS_CLUSTER_NAME_<ENV>` ya no la usa ningún workflow de este repo.

## Uso local

Con el contexto del clúster correcto en `kubectl`:

```bash
scripts/tools.sh diff dev istiod
scripts/tools.sh adopt dev istio-base istio-cni istiod istio-ingress
REVISION=3 scripts/tools.sh rollback dev istiod
scripts/tools.sh diagnose dev argo-rollouts
scripts/diagnose.sh istio
HOST=ms-products-tbd.dev.mi-dominio.internal URL_PATH=/actuator/health/readiness scripts/diagnose.sh istio
scripts/self-signed-tls.sh dev
TOOL_OPTIONS="argo-cd/rollout-extension" scripts/tools.sh upgrade dev argo-cd
```
