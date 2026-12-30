---
title: "OIDC de GitHub Actions hacia Azure"
sidebar_label: "Cómo funciona el login"
sidebar_position: 1
---

Documento de referencia del equipo DevSecOps. Explica cómo entran los workflows a Azure sin secretos, qué identidades y federated credentials existen, cómo se configuraron a mano las de herramientas (paso a paso), cómo verificarlas y diagnosticarlas, y las opciones a probar con custom properties de repositorio.

Estado al 24-12-2026. La operación de herramientas que usa este login está en [Herramientas · modelo de operación](../herramientas/modelo.md).

## Cómo funciona el login

```
workflow (job con environment: platform-tools-dev, permissions: id-token: write)
   │ 1. GitHub emite un token OIDC firmado (issuer https://token.actions.githubusercontent.com)
   │    sub = repo:cvch29/platform-charts:environment:platform-tools-dev
   │    aud = api://AzureADTokenExchange
   ▼
azure-login (platform-actions/shared/azure-login → azure/login, auth-type oidc)
   │ 2. Presenta el token a Entra ID con el client ID de la identidad (secret AZURE_CLIENT_ID del environment)
   ▼
Entra ID
   │ 3. Busca en esa identidad una federated credential con el mismo issuer, subject y audience
   │ 4. Si coincide, entrega un access token de la identidad (sin secretos guardados en GitHub)
   ▼
aks-connect (platform-actions/shared/aks-connect)
   │ 5. az aks get-credentials (requiere Azure Kubernetes Service Cluster User Role)
   │ 6. kubelogin convert-kubeconfig -l azurecli
   ▼
kubectl / helm con los permisos de Kubernetes de la identidad
     (Azure Kubernetes Service RBAC Cluster Admin en el AKS)
```

Puntos clave:

- **El subject lo define el environment del job**, no el workflow. En un workflow reutilizable (`workflow_call`, como `tool-run.yml`), el token sale del run del repo que llama y el subject usa el environment del job del reutilizable. Para `platform-charts` sigue siendo `repo:cvch29/platform-charts:environment:platform-tools-<env>`.
- **Sin environment**, el subject es por rama o evento (`…:ref:refs/heads/main`, `…:pull_request`). Los workflows de herramientas siempre usan environment.
- **Formato con IDs inmutables**: según la configuración de la organización o del repo, el subject puede venir como `repo:cvch29@<owner_id>/platform-charts@<repo_id>:environment:…`. La federated credential debe tener exactamente ese formato. El subject real aparece en el log del step de Azure login cuando falla, y en las claims del token (sección 8.4).
- **Modo alternativo**: en los workflows de plataforma, `AZURE_AUTH_TYPE=service-principal` usa client secret (`AZURE_CLIENT_SECRET`). No se usa en herramientas. En los pipelines de apps el modo lo decide `SECRETS_PROVIDER`: `hv` entra con el service principal de Vault y `kv` con OIDC (ver [Variables y secretos de los pipelines](/modelo/config-pipelines)).
