---
title: "Registro: migración al modelo hub, fases 1 y 2 en dev"
sidebar_label: "Migración al hub"
sidebar_position: 10
---

## Plan del hub

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Catálogo de herramientas a `platform-charts/gitops/` con `cluster.server` como parámetro; `platform-gitops-aks` solo apps; raíces `platform-tools-<clúster>` y `platform-apps-<env>` | Hecho |
| 2 | Migración de dev a las raíces y nombres nuevos sin reinstalar nada | Hecho |
| 3 | Infraestructura del AKS `tools` | Pendiente |
| 4 | Identidad del hub (`id-argocd-hub`), red hacia los API de los spokes y registro de dev, qa y prod como clusters de Argo CD (Secrets con Workload Identity, sin tokens) | Pendiente |
| 5 | Pipelines (`deploy-verify`) contra el hub | Pendiente |

## Pasos ejecutados en dev (fase 2)

Principio: ninguna Application vieja debía borrar recursos. Por eso primero se quitaron auto-sync y finalizers; las nuevas usan el mismo `releaseName` y adoptan los recursos.

1. Push de `platform-charts` (catálogo nuevo, inerte hasta aplicar la raíz).
2. Auto-sync fuera en la raíz vieja:

   ```bash
   kubectl -n argocd patch application platform-root --type json -p '[{"op":"remove","path":"/spec/syncPolicy/automated"}]'
   ```

3. Auto-sync y finalizers fuera en las apps viejas:

   ```bash
   for a in argo-cd istio-base istio-cni argo-rollouts istiod kube-prometheus-stack istio-ingress namespace-quotas; do
     kubectl -n argocd patch application "${a}" --type merge -p '{"metadata":{"finalizers":null},"spec":{"syncPolicy":{"automated":null}}}'
   done
   ```

4. Raíz de herramientas:

   ```bash
   sed 's/ENV/dev/g' platform-charts/gitops/bootstrap/root-app.yaml | kubectl apply -f -
   ```

5. Verificación antes de borrar las apps viejas (las 7 con `FIN`, `DEL` y `AUTO` en `<none>`):

   ```bash
   kubectl -n argocd get applications argo-cd argo-rollouts istio-base istio-cni istio-ingress istiod kube-prometheus-stack \
     -o custom-columns=NAME:.metadata.name,FIN:.metadata.finalizers,DEL:.metadata.deletionTimestamp,AUTO:.spec.syncPolicy.automated
   for a in argo-cd istio-base istio-cni argo-rollouts istiod kube-prometheus-stack istio-ingress; do kubectl -n argocd delete application "${a}"; done
   ```

6. Push de `platform-gitops-aks` (solo apps).
7. Raíz de apps. El finalizer de `platform-root` se quitó primero: borrarla con finalizer habría borrado el ApplicationSet y con él las apps de los microservicios.

   ```bash
   kubectl -n argocd patch application platform-root --type merge -p '{"metadata":{"finalizers":null}}'
   kubectl -n argocd delete application namespace-quotas
   sed 's/ENV/dev/g' platform-gitops-aks/bootstrap/root-app.yaml | kubectl apply -f -
   kubectl -n argocd delete application platform-root
   ```

8. El AppProject `platform` ya no existía (`NotFound`) al intentar borrarlo.

## Validaciones

```bash
kubectl -n argocd get applications -o custom-columns=NAME:.metadata.name,PROJECT:.spec.project,SYNC:.status.sync.status,HEALTH:.status.health.status,AUTO:.spec.syncPolicy.automated.selfHeal
kubectl -n argocd get appprojects,applicationsets
kubectl -n argocd get applications -o json | jq -r '.items[] | select(.status.conditions) | .metadata.name + ": " + ([.status.conditions[].type] | join(","))'
kubectl -n istio-system get deploy istiod -o jsonpath='{.metadata.annotations.argocd\.argoproj\.io/tracking-id}{"\n"}'
```

Resultado final en dev: `platform-tools-dev`, `platform-apps-dev`, las 7 `<tool>-dev`, `namespace-quotas-dev` y `ms-products-tbd-dev` Synced/Healthy. Pendiente: commit de prueba en `ms-products-tbd` para validar el ciclo completo con `deploy-verify` desde la raíz nueva.
