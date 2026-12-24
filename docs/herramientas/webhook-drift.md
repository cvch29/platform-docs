---
title: "Drift de webhooks de Istio en AKS (webhookDrift)"
sidebar_label: "Drift de webhooks"
sidebar_position: 4
---

Síntoma observado en dev: `istio-base-dev` e `istiod-dev` quedaban **OutOfSync** de forma permanente, aun con auto-sync.

Recursos afectados:

```
istio-base-dev  ValidatingWebhookConfiguration/istiod-default-validator
istiod-dev      MutatingWebhookConfiguration/istio-sidecar-injector
istiod-dev      ValidatingWebhookConfiguration/istio-validator-istio-system
```

Dos causas independientes:

1. **istiod** reescribe en caliente sus webhooks: inyecta el `caBundle` y pasa `failurePolicy` a `Fail` cuando está listo.
2. **AKS** (admissions enforcer) agrega a cada webhook dos condiciones al `namespaceSelector` para que nunca afecten a sus namespaces de sistema:

   ```yaml
   - key: control-plane
     operator: NotIn
     values: ["true"]
   - key: kubernetes.azure.com/managedby
     operator: NotIn
     values: ["aks"]
   ```

Cómo se encontró la segunda causa: se guardó el webhook en vivo sin `managedFields` ni `caBundle` y se comparó con `helm template` del chart. La única diferencia real eran esas dos condiciones; `matchPolicy` y `timeoutSeconds` son valores por defecto de Kubernetes que Argo CD ya normaliza.

```bash
kubectl get mutatingwebhookconfiguration istio-sidecar-injector -o json \
  | jq 'del(.metadata.managedFields, .metadata.resourceVersion, .metadata.uid, .metadata.creationTimestamp, .metadata.generation, .webhooks[].clientConfig.caBundle)' > /tmp/live-full.json
helm template istiod tools/istiod -n istio-system -f tools/istiod/values.yaml -f tools/istiod/values-dev.yaml \
  --show-only charts/istiod/templates/mutatingwebhook.yaml
```

Solución en `gitops/templates/applications.yaml`, solo para las herramientas con `webhookDrift: true`:

```yaml
ignoreDifferences:
  - group: admissionregistration.k8s.io
    kind: ValidatingWebhookConfiguration
    jqPathExpressions:
      - .webhooks[]?.clientConfig.caBundle
      - .webhooks[]?.failurePolicy
      - .webhooks[]?.namespaceSelector.matchExpressions[]? | select(.key == "control-plane" or .key == "kubernetes.azure.com/managedby")
  - group: admissionregistration.k8s.io
    kind: MutatingWebhookConfiguration
    jqPathExpressions:
      - .webhooks[]?.clientConfig.caBundle
      - .webhooks[]?.namespaceSelector.matchExpressions[]? | select(.key == "control-plane" or .key == "kubernetes.azure.com/managedby")
syncPolicy:
  syncOptions:
    - RespectIgnoreDifferences=true
```

- Se ignoran **solo** esas dos condiciones, no el selector completo: cualquier otro cambio del selector se sigue detectando.
- `RespectIgnoreDifferences=true` evita que un sync quite lo que agregan istiod o AKS y entre en un ciclo.
- Probado contra el objeto en vivo con `jq 'del(<expresión>)'`: quedan exactamente las condiciones del chart.
