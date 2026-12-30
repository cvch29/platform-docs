---
title: "OIDC con custom properties"
sidebar_label: "Custom properties"
sidebar_position: 6
---

:::info Referencia actual
Esta página documenta la investigación y la prueba de OIDC con custom properties. La lista vigente de propiedades (`cp_vertical`, `cp_squad`, `cp_team`, `cp_technology`, `proyecto`, `sonar_quality_gate`) y sus claims está en [Custom properties del repo](/modelo/custom-properties).
:::

## Qué ofrece hoy cada lado

**GitHub**

- Las custom properties de repositorio definidas a nivel organización o enterprise se pueden **incluir como claims** del token OIDC, con prefijo `repo_property_` (ej. `repo_property_tribu`). Disponible desde el 12-03-2026; ni el changelog ni la documentación lo marcan como preview.
- La inclusión la eligen los admins de la organización o del enterprise: por API (`POST /orgs/{org}/actions/oidc/customization/properties/repo`) o desde la página de configuración de OIDC en los settings de Actions. **Solo esa página está en public preview**; la API no.
- El **subject** se puede personalizar con una plantilla de claims (`include_claim_keys`) a nivel organización o repo, usando el nombre completo de la claim. Ejemplo de la documentación: `"include_claim_keys": ["repo_property_workspace_id"]` produce `"sub": "repo_property_workspace_id:ws-abc123"`.
- No está documentado en qué planes está disponible (la documentación habla de admins de organización y enterprise). Confirmarlo en la prueba.
- Las custom properties de la organización ya existen: `cp_vertical`, `cp_squad`, `cp_team`, `cp_technology` (listas cerradas) y `proyecto` (texto), **editables solo por la organización** (`github-org-custom-properties`). Esto importa: si un squad pudiera cambiar su propia `cp_vertical`, podría obtener acceso de otra vertical.

**Entra ID**

- **Federated credential clásica**: coincidencia exacta del subject. Funciona con cualquier subject personalizado.
- **Flexible federated identity credentials** (preview): una expresión de coincidencia sobre claims, con comodines, en lugar de un subject fijo. Para GitHub exige combinar `sub` con una claim inmutable (`repository_id` o `repository_owner_id`). Se gestiona solo con Microsoft Graph o el portal. La documentación es inconsistente sobre si aplica a managed identities o solo a app registrations: **verificarlo es el primer paso de la prueba**.

## Opciones a comparar

| Opción | Subject / coincidencia | Credenciales en Azure | Mínimo privilegio | Riesgos y requisitos |
|---|---|---|---|---|
| **A. Actual** | `repo:<org>[@id]/<repo>[@id]:environment:<env>` exacto | 1 por repo y environment (límite 20 por identidad) | Por identidad compartida | Escala mal; self-service por cada repo |
| **B. Subject con custom property** | Plantilla de org, ej. `include_claim_keys: ["repository_owner_id", "repo_property_tribu", "context"]` → `repository_owner_id:<id>:repo_property_tribu:pagos:environment:dev` | 1 por tribu y environment | Por tribu (con identidades por tribu) | Cambiar la plantilla de org afecta a **todos** los repos de la org: los subjects actuales dejan de coincidir. Se puede aplicar repo por repo (`use_default: false`) durante la transición |
| **C. Flexible FIC** | Expresión, ej. `claims['sub'] matches 'repo:cvch29/*:environment:dev' and claims['repository_owner_id'] eq '<id>'`, o con `repo_property_tribu` | 1 por patrón | Por patrón | Preview; soporte en managed identity por confirmar; sin soporte en el provider de Terraform (a confirmar); más fácil equivocarse con comodines amplios |
| **D. B o C + identidades por tribu** | Como B o C | `id-deploy-<tribu>-<env>` con roles solo sobre los recursos de la tribu | El mejor | Más identidades y roles que mantener; mapear recursos por tribu |
| **E. Restringir al workflow central** | Incluir `job_workflow_ref` en el subject (o en la expresión) para aceptar solo los reutilizables de `platform-workflows@main` | Igual que B o C | Además impide que un repo use la identidad con un workflow propio | Se combina con B, C o D |

## Plan de prueba sugerido

Guía práctica con comandos y workflow de la opción B (y E opcional): [oidc-lab-custom-properties.md](../laboratorios/oidc-custom-properties.md).

Usar un repo de prueba y una identidad de prueba (`id-oidc-lab-dev`) sin roles, o solo con *Reader* sobre un grupo vacío, para no afectar las credenciales actuales.

1. **Claims disponibles.** En el repo de prueba, un workflow con `permissions: id-token: write` que pide el token y muestra solo el payload decodificado (nunca el token completo; ver 8.4). Anotar `sub`, `repository_id`, `repository_owner_id`, `job_workflow_ref` y si aparecen las `repo_property_*`.
2. **Incluir custom properties.** Como admin de la organización, incluir `tribu` (y, si sirve, `squad`) en el token, por API (`POST /orgs/cvch29/actions/oidc/customization/properties/repo`) o desde la página de settings (preview). Repetir el paso 1 y confirmar las claims `repo_property_tribu`.
3. **Opción B en un solo repo.** Plantilla de subject a nivel **repo** (`PUT /repos/{owner}/{repo}/actions/oidc/customization/sub` con `use_default: false` e `include_claim_keys`), sin tocar la de la organización. Repetir el paso 1 y anotar el `sub` resultante.
4. **Credencial clásica con ese subject** en `id-oidc-lab-dev` y login con `azure-login`. Resultado esperado: OK.
5. **Prueba negativa.** Cambiar la `tribu` del repo de prueba (solo la organización puede hacerlo) y confirmar que el login falla (`AADSTS700213`).
6. **Opción C.** Crear una flexible FIC con Graph sobre `id-oidc-lab-dev`. Si Azure la rechaza para managed identity, repetir con una app registration de prueba. Probar una expresión con comodín y `repository_owner_id`, y una con `repo_property_tribu`.
7. **Opción E.** Agregar `job_workflow_ref` a la plantilla del paso 3 y confirmar que solo un workflow reutilizable de `platform-workflows` obtiene acceso.
8. **Registrar resultados** en una tabla por opción: funciona o no, formato exacto del subject, cómo se gestiona (Terraform, Graph, portal), impacto en los repos existentes y plan de migración.

## Ver las claims del token sin exponerlo

```yaml
permissions:
  id-token: write
  contents: read
steps:
  - name: Claims OIDC
    run: |
      set -euo pipefail
      T=$(curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=api://AzureADTokenExchange" | jq -r .value)
      P=$(cut -d. -f2 <<< "$T" | tr '_-' '/+')
      while (( ${#P} % 4 )); do P+="="; done
      base64 -d <<< "$P" | jq '{sub, aud, repository, repository_id, repository_owner_id, environment, job_workflow_ref} + with_entries(select(.key | startswith("repo_property_")))'
```

Solo se imprime el payload (claims públicas del token), nunca el token ni la firma. El token vence en minutos y solo sirve para la audiencia pedida, pero igual no se muestra.

## Criterios para decidir

- ¿Elimina el límite de 20 credenciales por identidad para el crecimiento esperado de repos?
- ¿Se puede gestionar como código (Terraform o self-service) y auditar?
- ¿Quién puede cambiar las claims de las que depende el acceso? (Las custom properties deben seguir siendo editables solo por la organización.)
- ¿Qué pasa con los repos existentes durante la migración? (Plantilla por repo primero, organización al final.)
- ¿Está en preview alguna pieza crítica? Si es así, ¿qué plan de salida hay?

## Resultado de la primera prueba (24-12-2026)

Opción B probada en `app-saveio-android` (tribu `canales`): la claim `repo_property_tribu` aparece en el token, la plantilla por repo genera `repository_owner_id:192062919:repo_property_tribu:canales:environment:lab-dev` y una federated credential con ese subject permite el login sin mencionar el repo. Opción E también probada: con `job_workflow_ref` en el `sub`, solo el workflow reutilizable de `platform-workflows` obtiene la identidad; un workflow propio del repo con la misma tribu y environment es rechazado (`AADSTS700213`). Con `tribu` + `squad` en el `sub` (más `job_workflow_ref`), una credencial por squad da acceso solo desde el workflow central (sección 10.13 del laboratorio). Pendientes: otro squad, texto libre y `squad` vacío (10.13, pasos 6 a 8), prueba negativa de tribu, restricción de ramas del environment (control A), segundo repo de la misma tribu y reversión. Detalle completo en [oidc-lab-custom-properties.md](../laboratorios/saveio-preparacion.md). Las propiedades de esa prueba (`tribu`, `squad`) se reemplazaron por `cp_vertical`, `cp_squad` o `cp_team` y `cp_technology`.
