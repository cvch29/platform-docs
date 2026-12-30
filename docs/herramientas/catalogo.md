---
title: "Catálogo gitops/"
sidebar_label: "Catálogo gitops/"
sidebar_position: 3
---

```
gitops/
  Chart.yaml                  name: platform-tools
  values.yaml                 valores comunes y lista de herramientas
  values-dev.yaml             overrides del clúster dev
  values-qa.yaml
  values-prod.yaml
  values-tools.yaml
  templates/project.yaml      AppProject platform-<clúster> (+ ventana deny para las herramientas con manager helm)
  templates/applications.yaml Application <tool>-<clúster> por herramienta habilitada
  bootstrap/root-app.yaml     Application raíz platform-tools-ENV
```

## Valores globales

| Valor | Por defecto | Significado |
|---|---|---|
| `cluster.name` | `dev` | Sufijo de las Applications y del proyecto; también elige `values-<clúster>.yaml` de cada herramienta |
| `cluster.server` | `https://kubernetes.default.svc` | Destino de las Applications |
| `chartsRepoURL` | `https://github.com/cvch29/platform-charts.git` | Repo de los charts |
| `chartsRevision` | `main` | Rama o tag de los charts. Hoy `main` en los 4 clústeres |
| `autoSync` | `true` (`false` en prod) | Auto-sync de las herramientas con `manager: argocd` |
| `toolsManager` | `helm` | Quién gestiona las herramientas del clúster: `helm` o `argocd` ([ver Helm o Argo CD](./helm-o-argocd.md)) |
| `extraSourceRepos` | `platform-chaos-engineering` | Repos extra permitidos en el AppProject |

## Valores por herramienta (`tools.<tool>.*`)

| Valor | Uso |
|---|---|
| `enabled` | Si se genera la Application |
| `namespace` | Namespace destino |
| `wave` | Sync wave (orden de instalación con Argo CD) |
| `injection` | Etiqueta `istio-injection: enabled` en el namespace |
| `options` | Lista de archivos extra `tools/<tool>/values-<opción>.yaml` (ej. `argo-cd: { options: [rollout-extension] }`). La usan Argo CD y también los workflows con Helm |
| `revision` | Rama o tag solo para esa herramienta (adelantar o congelar) |
| `manager` | `helm` o `argocd` solo para esa herramienta; si falta, `toolsManager` |
| `webhookDrift` | Ignora los cambios que istiod y AKS hacen en caliente a los webhooks ([ver Drift de webhooks](./webhook-drift.md)). Activo en `istio-base` e `istiod` |

## Qué difiere por clúster

| Clúster | Overrides |
|---|---|
| dev | `kyverno` y `kyverno-policies` deshabilitados; `k6-operator` y `litmus` habilitados (temporal, mientras no hay AKS de qa) |
| qa | `k6-operator` y `litmus` habilitados |
| prod | `autoSync: false` |
| tools | `argo-rollouts` deshabilitado; `sonarqube` y `nexus` habilitados |

Para ver lo que genera un clúster: `helm template t gitops -f gitops/values-<clúster>.yaml`. `ci-lint` lo renderiza en cada PR, en los dos modos (`toolsManager=helm` y `argocd`), y comprueba que exista `tools/<tool>/Chart.yaml`.
