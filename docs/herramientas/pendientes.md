---
title: "Pendientes y opciones abiertas"
sidebar_label: "Pendientes"
sidebar_position: 10
---

| Tema | Opciones | Recomendación |
|---|---|---|
| `deploy-verify` con hub | (a) dos conexiones: AKS del ambiente para el Rollout y hub para la Application; (b) solo hub, vía API de Argo CD | (b): una sola conexión y el hub ya conoce el estado de Rollouts y recursos |
| Credencial de repos de Argo CD | GitHub App de plataforma como `repo-creds` por prefijo `https://github.com/cvch29` (variables `PLATFORM_APP_ID`, `PLATFORM_APP_INSTALLATION_ID`, secret `PLATFORM_APP_PRIVATE_KEY`, App instalada en los repos) y `tools-install` con `gitops-root` | Hacerlo antes de crear repos privados o privatizar los actuales |
| Federated credentials de `id-tools-<env>` | Seguir a mano (actual) o gestionarlas en el stack `identities` (el módulo `managed-identity` ya acepta `federated_credentials`) | Decidir después de la prueba con custom properties |
| Versionado de herramientas | `main` en todos (actual) o tags `tools-vX.Y.Z` por clúster con `tools-release` | Revisar cuando haya qa y prod reales |
| Varios AKS por ambiente con Argo CD | Un catálogo por AKS (`cluster.name` por AKS) | Solo si se vuelve a `manager: argocd` |
| Workflows de platform-workflows (`platform-tools-bootstrap`, `platform-tools-terraform`) | Mantener `environment` o pasar a `cluster` como en este repo | Pendiente de decisión |
| `deployer: pending` en los 3 servicios de dev sin desplegar | Agregarlo para que no aparezcan en Argo CD hasta su primer despliegue | Se dejaron como están por decisión |
