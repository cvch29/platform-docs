---
title: "Primer uso con Helm en dev (adopción)"
sidebar_label: "Adopción con Helm"
sidebar_position: 7
---

Estado de partida: las herramientas de dev las instaló Argo CD (salvo `argo-cd`, que es release de Helm desde el bootstrap) y ya están en modo observación.

1. Verificar el modo observación ([ver Helm o Argo CD, paso 2](./helm-o-argocd.md)).
2. En este orden, con `cluster: aks-platform-dev` y `resource-group` vacío:

   | Workflow | `command` | Esperado |
   |---|---|---|
   | `tool-argo-cd` | `diff` | Sin cambios o cambios conocidos. `adopt` avisa que ya es release |
   | `tool-monitoring` | `diff`, luego `adopt` | Lista de recursos adoptados |
   | `tool-istio` | `diff`, luego `adopt` (`component: all`) | Ídem; en `diagnose`, `istioctl analyze` sin errores |
   | `tool-argo-rollouts` | `diff`, luego `adopt` | Ídem |

3. `diagnose` de cada tecnología; con `tool-istio`, `host: ms-products-tbd.dev.mi-dominio.internal` para la prueba de tráfico (HTTP 301, HTTPS 200).
4. `helm list -A` (o el diagnóstico) debe mostrar un release por herramienta.

Qué puede aparecer en `diff` y es esperable: anotaciones de tracking de Argo CD (`argocd.argoproj.io/tracking-id`) y campos que Argo CD gestionaba con server-side apply. Lo que no es esperable: cambios de imagen, réplicas o configuración que no estén en el chart. Si aparece, se investiga antes de `adopt`.

Sin probar todavía en un run real: los workflows `tool-*`, `scripts/diagnose.sh` contra un clúster y la expresión `yq` del step «Options» (si falla, se ve en ese step del primer run).
