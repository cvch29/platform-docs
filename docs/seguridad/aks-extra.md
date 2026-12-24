---
title: "Agregar un AKS extra a un ambiente"
sidebar_label: "AKS extra"
sidebar_position: 4
---

Un segundo AKS de dev (ej. `aks-platform-dev-02`) **no** necesita otra federated credential ni otro environment: comparte `id-tools-dev`. Solo hay que darle los dos roles sobre ese AKS:

```bash
AKS_ID=$(az aks show -g <rg> -n aks-platform-dev-02 --query id -o tsv)
PID=$(az identity show -g rg-identities-dev -n id-tools-dev --query principalId -o tsv)
for r in "Azure Kubernetes Service Cluster User Role" "Azure Kubernetes Service RBAC Cluster Admin"; do
  az role assignment create --assignee-object-id "${PID}" --assignee-principal-type ServicePrincipal --role "${r}" --scope "${AKS_ID}"
done
```

Si ese AKS está en otro grupo, en el workflow se pasa `resource-group`. Lo durable es declararlo en Terraform (scope extra en el stack `identities`).
