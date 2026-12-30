---
title: "Manual de upgrade de herramientas"
sidebar_label: "Manual de upgrade"
sidebar_position: 8
sidebar_class_name: badge-new
description: "Procedimiento para actualizar una herramienta de AKS: preparación, PR, diff, upgrade por clúster, verificación, rollback y notas por herramienta."
---

Procedimiento para subir la versión de una herramienta (Istio, Argo CD, Prometheus, Kyverno…) en los clústeres AKS. Aplica con `toolsManager: helm`, el modo actual. Al final está la variante con Argo CD.

Versiones actuales y pendientes: [Versiones](./versiones.mdx).

## Resumen

```mermaid
flowchart LR
  A["1 · Leer notas<br/>y elegir versión"] --> B["2 · PR en<br/>platform-charts"]
  B --> C["3 · diff en dev"]
  C --> D["4 · upgrade dev"]
  D --> E["5 · verificar<br/>diagnose"]
  E -->|OK| F["6 · repetir en<br/>qa → tools → prod"]
  E -->|falla| R["rollback"]
  F --> G["7 · registrar"]
```

## 1. Preparación

1. Abre [Versiones](./versiones.mdx) y elige la versión destino. Por defecto, la última **patch** de tu minor actual o la siguiente **minor**. Un salto major se planifica aparte.
2. Lee las notas de todas las versiones entre la actual y la destino (enlaces *Releases* y *Guía de upgrade* de la tabla). Busca:
   - cambios en los **values** que usamos (`tools/<tool>/values.yaml` y `values-<env>.yaml`);
   - cambios de **CRDs** y si Helm los aplica;
   - versiones de **Kubernetes** soportadas (AKS actual).
3. Revisa las notas por herramienta de este manual.
4. Avisa en el canal del equipo la ventana, sobre todo para Istio, Argo Rollouts, Kyverno y ARC (afectan despliegues de aplicaciones y pipelines).

| Salto | Riesgo | Cómo |
|---|---|---|
| Patch (`1.32.1` → `1.32.2`) | Bajo | Puede ir directo a todos los clústeres, uno por uno |
| Minor (`2.43` → `2.44`) | Medio | Dev primero, observar al menos un día |
| Major (`94` → `96`) | Alto | Plan propio: dev, pruebas de humo de la herramienta y de las apps, aprobación en el Dependency Dashboard de Renovate |

## 2. PR en `platform-charts`

Renovate suele abrir el PR solo (`platform tools <dependencia>`). Si lo haces a mano:

1. En `tools/<tool>/Chart.yaml`, cambia `dependencies[].version`.
2. Si el chart trae los paquetes en `tools/<tool>/charts/*.tgz` (por ejemplo `istiod`), reemplaza el `.tgz` y el `Chart.lock` con `helm dependency update tools/<tool>`.
3. Ajusta `values.yaml` si las notas lo piden.
4. `ci-lint` renderiza el chart y el catálogo en el PR: debe pasar.

Mientras todos los clústeres siguen `main`, **no hagas merge hasta tener la ventana**: con `manager: helm` el merge no cambia nada en los clústeres, pero queda como la versión que instalará cualquier `install` o `upgrade`.

:::tip Probar antes del merge

Los `tool-*` usan el chart de la rama desde la que se ejecutan. Puedes correr `diff` (y `upgrade` en dev) desde la rama del PR, y hacer merge cuando dev quede bien.

:::

## 3. diff en dev

Actions → `tool-<tecnología>` → **Run workflow**:

| Input | Valor |
|---|---|
| Branch | La del PR o `main` |
| `cluster` | `aks-platform-dev` |
| `component` | El componente (o `all`) |
| `command` | `diff` |

Revisa el resumen: objetos que cambian y diff completo. Esperado: imágenes, etiquetas de versión y lo que anuncian las notas. Si aparece algo inesperado (un Service que se borra, un CRD que cambia de forma), para y revisa.

## 4. upgrade en dev

Mismo workflow con `command: upgrade`. El workflow:

1. Comprueba que Argo CD no gestione la herramienta (protección del modo Helm).
2. Ejecuta `helm upgrade --install --take-ownership --force-conflicts --wait=legacy --timeout 15m --history-max 10`.
3. Muestra el historial del release y el diagnóstico.

`upgrade` falla si la herramienta no es un release de Helm en ese clúster: evita instalar de cero por error. En ese caso corresponde `adopt` (ver [Adopción con Helm](./adopcion.md)).

## 5. Verificar

1. `tool-<tecnología>` con `command: diagnose`: pods listos, eventos, versión del release.
2. Comprobaciones por herramienta:

| Herramienta | Comprobación |
|---|---|
| Istio | `tools-diagnose` con la validación de Istio (prueba de tráfico por el gateway). Reiniciar los workloads con sidecar y comprobar que toman el proxy nuevo |
| Argo CD | UI accesible, Applications `Synced` y `Healthy`, sin errores en `argocd-repo-server` |
| Argo Rollouts | Un despliegue de prueba de una app en dev completa los pasos del canary |
| kube-prometheus-stack | Targets `up`, Grafana con datos, alertas sin ruido nuevo |
| Kyverno | Políticas `Ready`; un despliegue de app en dev pasa la admisión |
| k6 / Litmus | Una prueba corta o un experimento de humo |
| SonarQube / Nexus | UI accesible y un análisis o un build reales |
| ARC | Un job de prueba toma un runner del scale set |

3. Observa un día en dev para minor y major.

## 6. qa, tools y prod

Repite los pasos 3 a 5 en cada clúster, de a uno: `aks-platform-qa`, `aks-platform-tools`, `aks-platform-prod`. En prod el workflow pide aprobación del environment `platform-tools-prod`.

## 7. Registrar

- Merge del PR, si no lo hiciste antes.
- Opcional: `tools-release` para fijar el conjunto probado como `tools-vX.Y.Z`.
- La página de [Versiones](./versiones.mdx) se actualiza sola en la siguiente publicación.

## Rollback

`tool-<tecnología>` con `command: rollback`:

- Sin `revision`, vuelve a la revisión anterior del release.
- Con `revision`, a esa revisión (un solo componente). El historial se ve en el resumen antes y después.

Limitaciones:

- Helm no revierte **CRDs**. Si la versión nueva los cambió, revisa la guía oficial antes de volver atrás.
- SonarQube y Nexus migran su base de datos al arrancar: volver atrás requiere restaurar el respaldo.

## Notas por herramienta

### Istio

- Cuatro componentes en la **misma versión**: `istio-base`, `istio-cni`, `istiod`, `istio-ingress`.
- Orden: `istio-base` → `istio-cni` → `istiod` → `istio-ingress` (`component: all` ya respeta el orden).
- De a **una minor** por vez (`1.31` → `1.32`, nunca `1.30` → `1.32`).
- Tras `istiod`, reinicia los workloads con sidecar para que usen el proxy nuevo.
- `webhookDrift` sigue aplicando: istiod reescribe sus webhooks tras el upgrade.

### Argo CD

- El chart actualiza los CRDs.
- De a una minor de Argo CD y con la guía de cada salto.
- Hoy gestiona solo las aplicaciones (`platform-apps-<env>`); un fallo de Argo CD no afecta a las herramientas en modo Helm, pero sí a los despliegues de apps.

### Argo Rollouts

- Evita upgrades con despliegues de apps en curso: el controlador nuevo retoma los Rollouts, pero un paso en pausa puede reiniciar su conteo.

### kube-prometheus-stack

- Helm **no actualiza CRDs**. En cada major, aplica antes los CRDs del prometheus-operator nuevo (sección *Upgrading Chart* del README del chart).
- Hoy está deshabilitado (`gitops/values.yaml`): el análisis canary de las apps usa Dynatrace ([Observabilidad](./observabilidad.md)). Si se vuelve a activar, el análisis solo lo consulta si se restauran las métricas comentadas del chart.

### Kyverno y kyverno-policies

- Actualiza primero `kyverno` y después `kyverno-policies`.
- Si los pods de Kyverno no arrancan, los webhooks pueden bloquear la creación de pods. Ten a mano `rollback`.

### SonarQube y Nexus

- Respaldo de la base de datos (y de los blob stores en Nexus) antes del upgrade.
- Ventana sin análisis ni builds.
- SonarQube: no saltar versiones LTA.

### ARC

- Controlador y scale sets en la **misma versión**.
- Helm no actualiza los CRDs de ARC: la guía oficial indica desinstalar los scale sets y el controlador y volver a instalarlos con la nueva versión. Hazlo sin jobs en ejecución.

## Variante con Argo CD

Con `manager: argocd` para esa herramienta (o `toolsManager: argocd`):

1. El merge en `main` es el upgrade: dev, qa y tools lo aplican solos (auto-sync).
2. En prod (`autoSync: false`), la Application queda `OutOfSync` hasta que alguien la sincroniza en la UI de Argo CD.
3. Para avanzar clúster por clúster, fija `chartsRevision: tools-vX.Y.Z` en `gitops/values-<clúster>.yaml` o `tools.<tool>.revision` para una herramienta.

Detalle en [Helm o Argo CD](./helm-o-argocd.md).
