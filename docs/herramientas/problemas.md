---
title: "Problemas encontrados y cómo se resolvieron"
sidebar_label: "Problemas resueltos"
sidebar_position: 11
---

| Síntoma | Causa | Solución |
|---|---|---|
| Apps viejas (`istiod`, `argo-cd`…) OutOfSync después de aplicar la raíz nueva | Sus recursos ya tenían el tracking-id de las apps nuevas | Esperado. Se borraron tras confirmar que no tenían finalizer |
| `istio-base-dev` / `istiod-dev` OutOfSync permanente | istiod y AKS modifican los webhooks ([ver Drift de webhooks](./webhook-drift.md)) | `webhookDrift: true` |
| La regla nueva no aparecía en `istiod-dev` | El cambio estaba sin commitear; la raíz estaba en el último commit (`ad8e060`) | Commit y push; comparar `kubectl -n argocd get application platform-tools-dev -o jsonpath='{.status.sync.revision}'` con el último commit de `main` |
| `ms-inventory-golang-dev`, `ms-orders-nodejs-dev`: sync `Unknown`, `ComparisonError … failed to get git client` | Los repos aún no existen (HTTP 404 anónimo) | Ninguna: se corrige al crearlos. Mientras tanto es ruido aislado; cada servicio es su propia Application |
| `ms-products-gitflow-dev`: mismo error con el repo público | `sourceRevision: develop` y el repo solo tiene `main`. En gitflow, `develop` es la rama de dev (`workflow-dev.yml` despliega en push a `develop`; `workflow-prod.yml` hace back-merge a `develop`) | Crear `develop` cuando se pruebe gitflow. El primer despliegue reemplaza `sourceRevision` por el commit. Además, su imagen `v1.1.0-dev.1` no existe en el ACR |
| Argo CD sin credencial de GitHub | `tools-install` solo crea `repo-creds` si existen `PLATFORM_APP_ID` y `PLATFORM_APP_INSTALLATION_ID`; nunca se configuraron. Hoy lee los repos públicos de forma anónima | Necesario antes de hacer privado cualquier repo que lea Argo CD (sección 11) |
| `zsh: no matches found: custom-columns=…[*]…` | zsh interpreta `[*]` como glob | Poner el argumento entre comillas simples |
| `kubectl delete appproject platform` → `NotFound` | Ya se había eliminado | Ninguna |
