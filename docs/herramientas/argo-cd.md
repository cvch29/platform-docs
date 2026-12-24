---
title: "Argo CD: raíces, nombres y proyectos"
sidebar_label: "Argo CD"
sidebar_position: 2
---

## Raíces por clúster

```
platform-tools-<clúster>   (proyecto default)  → platform-charts/gitops            (values.yaml + values-<clúster>.yaml)
  ├─ AppProject platform-<clúster>
  └─ Application <tool>-<clúster>  (una por herramienta habilitada) → platform-charts/tools/<tool>

platform-apps-<env>        (proyecto default)  → platform-gitops-aks/argocd       (values.yaml + values-<env>.yaml)
  ├─ AppProject apps-<env>          microservicios del ApplicationSet
  ├─ AppProject governance-<env>    solo ResourceQuota y LimitRange
  ├─ ApplicationSet microservices-<env>  → Applications <servicio>-<env>
  └─ Application namespace-quotas-<env>
```

Las raíces se aplican con `scripts/bootstrap.sh`, con `tools-install` (check `gitops-root`) o con `platform-tools-bootstrap` en platform-workflows. El placeholder `ENV` de `gitops/bootstrap/root-app.yaml` y de `platform-gitops-aks/bootstrap/root-app.yaml` se reemplaza con `sed "s/ENV/<env>/g"`.

## Convenciones

| Objeto | Nombre | Ejemplo |
|---|---|---|
| Application de herramienta | `<tool>-<clúster>` | `istiod-dev` |
| `releaseName` de Helm | `<tool>` (igual que antes de la migración, por eso los recursos se adoptan sin recrearse) | `istiod` |
| Proyecto de herramientas | `platform-<clúster>` | `platform-dev` |
| Proyectos de apps | `apps-<env>`, `governance-<env>` | `apps-dev` |
| Labels de las Applications de herramientas | `platform.mi-org.io/component: tool`, `tool`, `cluster`, `manager` | `manager: helm` |

## Destino de las Applications

`cluster.server` (en `gitops/values.yaml` y en `platform-gitops-aks/argocd/values.yaml`) es el API server donde se crean los recursos. Hoy es `https://kubernetes.default.svc` porque cada clúster tiene su propio Argo CD. Cuando el hub gestione los spokes será la URL del API de cada AKS.

## Qué es el auto-sync

Argo CD compara siempre Git con el clúster. El auto-sync decide si además aplica la diferencia sin intervención:

| Evento | Con auto-sync | Sin auto-sync |
|---|---|---|
| Merge en Git | Se aplica en unos minutos (Argo CD consulta el repo cada ~3 min; no hay webhook) | Queda OutOfSync hasta un sync manual |
| Cambio a mano con `kubectl` | `selfHeal: true` lo revierte | Queda; la app muestra OutOfSync |
| Recurso borrado de Git | `prune: true` lo elimina del clúster | Se elimina solo al sincronizar |

Para no esperar el ciclo de consulta: `kubectl -n argocd annotate application <app> argocd.argoproj.io/refresh=hard --overwrite`.

Situación actual:

| Qué | dev, qa, tools | prod |
|---|---|---|
| Raíces `platform-tools-*` y `platform-apps-*` | auto-sync | auto-sync |
| Herramientas con `manager: argocd` | auto-sync | sync manual (`autoSync: false`) |
| Herramientas con `manager: helm` (hoy todas) | sin sync: solo observan | sin sync: solo observan |
| Microservicios | auto-sync | sin auto-sync; el pipeline sincroniza tras la aprobación de `prod` |
