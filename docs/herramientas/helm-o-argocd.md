---
title: "Quién gestiona las herramientas: Helm o Argo CD"
sidebar_label: "Helm o Argo CD"
sidebar_position: 5
---

`toolsManager` (global por clúster) y `tools.<tool>.manager` (una herramienta) deciden quién aplica cada herramienta. Hoy: **`helm` en todos los clústeres**.

| | `manager: helm` | `manager: argocd` |
|---|---|---|
| Quién instala y actualiza | Workflows `tool-<tecnología>` y `tools-install` | Argo CD, desde `main` (prod con sync manual) |
| Application `<tool>-<clúster>` | Existe solo para **observar**: sin finalizer, sin `automated`, con label `manager: helm` | Gestiona la herramienta: finalizer, prune y self-heal |
| Sync manual en la UI | **Bloqueado** por una ventana `deny` en `platform-<clúster>` (`manualSync: false`) | Permitido |
| Utilidad de la Application | La UI muestra si el clúster difiere de Git | Gestión completa |
| `scripts/tools.sh` | Permitido | Se niega con un mensaje que dice qué cambiar (excepción: `install` de `argo-cd` para el bootstrap, con aviso) |

Ventana que se genera en el AppProject cuando hay herramientas con `manager: helm`:

```yaml
syncWindows:
  - kind: deny
    schedule: "* * * * *"
    duration: 24h
    manualSync: false
    applications:
      - argo-cd-dev
      - istiod-dev
      # … solo las herramientas con manager helm
```

## Por qué el cambio de modo es seguro

- Al pasar a `helm`, la raíz `platform-tools-<clúster>` vuelve a aplicar las Applications **sin** finalizer ni `automated`. No borra ninguna Application, así que no desinstala nada.
- Las Applications siguen existiendo; si después se deshabilita una herramienta (`enabled: false`), la raíz borra su Application, pero sin finalizer: los recursos quedan.
- El finalizer `resources-finalizer.argocd.argoproj.io` es lo que haría que borrar una Application borre también sus recursos. Por eso **nunca** se borra una Application de herramienta que todavía tenga finalizer.

## Pasar de Argo CD a Helm (ya hecho)

1. `toolsManager: helm` en `gitops/values.yaml` (o `tools.<tool>.manager: helm`), por PR.
2. Esperar a que `platform-tools-<clúster>` sincronice (o refresh `hard`) y comprobar:

   ```bash
   kubectl -n argocd get applications -l platform.mi-org.io/component=tool \
     -o 'custom-columns=NAME:.metadata.name,MANAGER:.metadata.labels.platform\.mi-org\.io/manager,FIN:.metadata.finalizers,AUTO:.spec.syncPolicy.automated'
   ```

   Esperado: `MANAGER=helm`, `FIN=<none>`, `AUTO=<none>`.
3. Por cada tecnología instalada: `tool-<tecnología>` con `command: diff` y, si no hay cambios inesperados, `command: adopt` ([ver Adopción con Helm](./adopcion.md)).

## Volver a Argo CD (una herramienta o todas)

1. Con Helm, `diff` debe salir sin cambios, y las `options` del catálogo deben ser las mismas que se usaron con Helm.
2. `tools.<tool>.manager: argocd` o `toolsManager: argocd`, por PR.
3. La raíz devuelve finalizer y `automated` (en prod, sin `automated`). Argo CD vuelve a aplicar el chart y la ventana `deny` deja de incluir esa herramienta.
4. Opcional: borrar el historial de Helm, que queda como secrets `sh.helm.release.v1.<tool>.v<n>` en el namespace. No toca los recursos:

   ```bash
   kubectl -n <namespace> delete secret -l owner=helm,name=<tool>
   ```
