---
title: "Migración a cp_vertical, cp_squad o cp_team y cp_technology"
sidebar_label: "Runbook de migración"
sidebar_position: 6
sidebar_class_name: badge-new
---

Pasos para llevar la organización del modelo anterior (`unidad`, `equipo`, `dominio`, `stack`) al actual (`cp_vertical`, `cp_squad` o `cp_team`, `cp_technology`, y el dominio por prefijo del repo). Es un corte directo: desde el push de la plataforma, los pipelines solo leen las propiedades `cp_*`. El orden importa: cada paso deja todo listo para el siguiente.

Los comandos usan estas variables en tu terminal (el token lo exportas tú; nunca lo pegues en un archivo):

```sh
ORG=cvch29
API=(-H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2026-03-10")
```

## 1. Custom properties nuevas

Ejecutar `github-org-custom-properties` (primero `dry-run: true`). Crea `cp_vertical`, `cp_squad`, `cp_team` y `cp_technology` con sus valores permitidos. No borra nada.

## 2. Incluirlas en el token OIDC

```sh
for p in cp_vertical cp_squad cp_team cp_technology; do
  curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" \
    -d "{\"custom_property_name\":\"${p}\"}"
done
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
```

## 3. Nombre de los repos

El dominio sale del prefijo del nombre: `ms-`, `mic-` o `ncd-mic-`, `fun-` o `fn-`, `api-`, `app-`, `lib-`, `db-`. Un repo con pipeline de plataforma y sin uno de esos prefijos falla en `validation`. Renómbralo antes del push (GitHub redirige el nombre viejo, pero actualiza los remotes y las referencias en gitops).

## 4. Valores en cada repo

Con `github-repo-adopt` (solo plataforma) o por API:

```sh
curl -sS -X PATCH "${API[@]}" "https://api.github.com/orgs/${ORG}/properties/values" \
  -d '{"repository_names":["app-saveio-android"],"properties":[
        {"property_name":"cp_vertical","value":"tribu-canales-digitales"},
        {"property_name":"cp_squad","value":"cash"},
        {"property_name":"cp_technology","value":"android"}]}'
```

Un repo de un CoE usa `cp_team` en lugar de `cp_squad`. Nunca las dos.

## 5. Equipos de GitHub por vertical

`shared/actor-validate` busca los equipos `<vertical>-dev`, `-dev-lt` y `-qa` (ej. `tribu-canales-digitales-dev`). Créalos con `github-team-create` y mueve a las personas desde los equipos `<unidad>-…`. Mientras no existan, las ejecuciones manuales, prod y rollback exigen maintain o admin en el repo.

## 6. Variable `PLATFORM_REQUIRED_REVIEWERS`

Si la usas, reemplaza `{unidad}` por `{vertical}` (ej. `{vertical}-dev-lt:1:**/*;{vertical}-qa:1:**/*`). Con el valor viejo, `shared-config` falla la validación.

## 7. Push de la plataforma, seguido

1. `platform-actions`
2. `platform-workflows`, `platform-selfservice`, `platform-infrastructure`, `platform-docs`
3. Repos de apps (solo si cambian su nombre)

En `platform-workflows` se renombraron las capas de configuración a `<tipo>-<vertical>-<technology>.yml` (ej. `secrets-kv/backend-ms-tribu-canales-tradicionales-java.yml`). Si agregaste capas propias, renómbralas igual.

## 8. Infraestructura de cada ambiente

En `environments/<env>/tribus`, con el `registro.json` en el formato nuevo:

```json
[{ "vertical": "tribu-canales-digitales", "squad": "cash", "technology": "android" }]
```

1. `infra-<env>` con `plan`. Revisa que:
   - el Key Vault conserve su nombre (`kv-cdig-android-dev`: el código de la vertical es el mismo) y solo cambie de tags;
   - la identidad se reemplace (`id-gh-tribu-canales-digitales-cash-android-dev`, client ID nuevo, federated credential con el subject `cp_*`).
2. `infra-<env>` con `apply`. Publica la clave `<vertical>/<squad o team>/<technology>/<env>` en `AZURE_GH_IDENTITIES`.

Si cambias el `codigo` de una vertical, el Key Vault cambia de nombre: sácalo del state antes (`terragrunt state rm 'module.key_vault["<codigo viejo>-<kv>"]'`), copia los secretos al nuevo y borra el viejo a mano.

## 9. Plantilla del subject en los repos

`github-identity` con `accion: subject`, primero `dry-run` y después `aplicar`, para cada combinación. La plantilla queda en:

```text
repository_owner_id, repo_property_cp_vertical, repo_property_cp_squad, repo_property_cp_technology, environment
```

Con team, `repo_property_cp_team` en lugar de `repo_property_cp_squad`.

## 10. Limpieza

- Copiar el valor de `sonar_quality_gate` a `cp_sonar_quality_gate` en cada repo que lo tenga.
- Borrar a mano las custom properties `unidad`, `equipo`, `dominio`, `stack`, `proyecto` y `sonar_quality_gate` en *Settings → Custom properties*, cuando ninguna plantilla de subject las use.
- Quitarlas del opt-in OIDC:

  ```sh
  for p in unidad equipo dominio stack; do
    curl -sS -X DELETE "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo/${p}"
  done
  ```

- Borrar los equipos `<unidad>-dev`, `-dev-lt` y `-qa` viejos.

## Comprobación

| Dónde | Qué ver |
|---|---|
| Summary del job `validation` | Ownership con `cp_vertical` y `cp_squad` o `cp_team`; Componente con `cp_technology` y `dominio` |
| Log de `azure-login` | Clave `<vertical>/<squad o team>/<technology>/<env>` resuelta |
| `GET /repos/{org}/{repo}/actions/oidc/customization/sub` | `include_claim_keys` con las cinco claves nuevas |
| Azure | Identidad `id-gh-<vertical>-…` con tags `vertical`, `grupo`, `grupo_tipo`, `tipo`, `technology` |
