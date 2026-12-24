---
title: "saveio-android · resultados"
sidebar_label: "saveio · resultados"
sidebar_position: 4
---

## 10.8 Pasos que cierran la prueba

1. **Prueba negativa**: cambiar temporalmente la `tribu` de saveio-android (ej. `canales-test`) → Re-run → debe fallar con `AADSTS700213` y el `sub` mostrar la otra tribu → devolver `canales` → Re-run → success.
2. **Revertir la plantilla del repo** (obligatorio, por los pipelines del repo):

   ```bash
   curl -sS -X PUT "${API[@]}" "https://api.github.com/repos/cvch29/app-saveio-android/actions/oidc/customization/sub" -d '{"use_default":true}'
   ```

   Re-run: el `sub` vuelve a `repo:cvch29@192062919/app-saveio-android@1505044631:environment:lab-dev` y entra por `saveio-default`.
3. **Limpieza**: borrar la rama `oidc-lab`, el environment `lab-dev` y `rg-oidc-lab` (`az group delete -n rg-oidc-lab --yes`), y `unset GH_TOKEN`. La inclusión de `tribu` en el token puede quedar (solo agrega una claim).

## 10.9 Resultados

| Pregunta | Resultado |
|---|---|
| ¿Aparece `repo_property_tribu` en el token? | **Sí**: `"repo_property_tribu": "canales"` |
| ¿Incluir la property cambia el `sub`? | **No** |
| `sub` con la plantilla por repo | `repository_owner_id:192062919:repo_property_tribu:canales:environment:lab-dev` |
| ¿Login con la credencial por tribu? | **Sí** |
| ¿La credencial por repo deja de servir con la plantilla? | **Sí** (`AADSTS700213`), como se esperaba |
| ¿Se puede configurar sin API? | **Sí** para la inclusión de la property (Settings → Actions → OIDC de la organización). La plantilla del repo se aplicó por API |
| ¿Falla con otra tribu? ([10.8](#108-pasos-que-cierran-la-prueba), paso 1) | Pendiente de registrar |
| ¿Vuelve todo a la normalidad al revertir? ([10.8](#108-pasos-que-cierran-la-prueba), paso 2) | Pendiente de registrar |
| ¿Funciona con un segundo repo de la misma tribu sin crear credenciales? | Pendiente (siguiente prueba) |
| ¿Funciona `job_workflow_ref` (opción E)? | **Sí** (ver [10.11 B](./saveio-controles.md#b-opción-e-solo-el-workflow-central-job_workflow_ref)) |

## 10.10 Conclusiones y siguientes pruebas

- La **opción B funciona** con piezas que no están en preview: la claim `repo_property_*` y la plantilla de subject por repo son API estables; solo la página de settings está en preview, y no es necesaria.
- Una credencial por **tribu y environment** reemplaza a una por **repo y environment**: con N repos de una tribu se pasa de N credenciales a 1 por environment, lo que elimina el límite práctico de 20 repos por identidad.
- El acceso depende de quién puede cambiar `tribu`: hoy solo la organización. Esa regla es parte del control de seguridad y debe mantenerse.
- Migrar un repo cambia su `sub`: todas sus credenciales actuales (Azure, y posiblemente el WIF de GCP de las apps móviles) dejan de coincidir. Antes de migrar repos reales hay que revisar el attribute mapping / condition del WIF de GCP.
- Siguientes pruebas: un **segundo repo** de `canales` con la misma plantilla (debe entrar sin crear credenciales), un repo de **otra tribu** (debe fallar) y la **opción E** (`job_workflow_ref`) para limitar el acceso a los workflows de `platform-workflows`.
