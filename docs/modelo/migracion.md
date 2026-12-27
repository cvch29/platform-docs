---
title: "Migración a unidad, equipo, dominio y stack"
sidebar_label: "Runbook de migración"
sidebar_position: 6
sidebar_class_name: badge-new
---

Pasos para llevar una organización del modelo anterior (`tribu`, `squad`, `family`, `dominio=mobile-android`) al actual (`unidad`, `equipo`, `proyecto`, `dominio` + `stack`). El orden importa: cada paso deja todo funcionando para el siguiente.

Los comandos usan estas variables en tu terminal (el token lo exportas tú; nunca lo pegues en un archivo):

```sh
ORG=cvch29
API=(-H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2026-03-10")
```

## 1. Custom properties nuevas

Ejecutar `github-org-custom-properties` (primero `dry-run: true`). Crea `unidad`, `equipo`, `proyecto` y `stack`, y agrega los valores nuevos de `dominio` (`mobile`, `library`, `infra`…). No borra nada.

## 2. Incluirlas en el token OIDC

```sh
for p in unidad equipo dominio stack; do
  curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" \
    -d "{\"custom_property_name\":\"${p}\"}"
done
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
```

## 3. Equipos por unidad

`github-team-create` para `<unidad>-dev`, `-dev-lt` y `-qa` de cada unidad. Mueve a las personas desde los equipos viejos (`canales-dev`…).

## 4. Valores en cada repo

`github-repo-adopt` por repo (también regenera CODEOWNERS y permisos con los equipos nuevos), o por API:

```sh
curl -sS -X PATCH "${API[@]}" "https://api.github.com/orgs/${ORG}/properties/values" \
  -d '{"repository_names":["app-saveio-android"],"properties":[
        {"property_name":"unidad","value":"canales-digitales"},
        {"property_name":"equipo","value":"squad-test"},
        {"property_name":"dominio","value":"mobile"},
        {"property_name":"stack","value":"android"}]}'
```

## 5. Variable `PLATFORM_REQUIRED_REVIEWERS`

Si la usas, reemplaza `{tribu}` por `{unidad}` (ej. `{unidad}-dev-lt:1:**/*;{unidad}-qa:1:**/*`). Con el valor viejo, `shared-config` falla la validación.

## 6. Push de la plataforma, seguido

1. `platform-actions`
2. `platform-workflows`, `platform-selfservice`, `platform-infrastructure`, `platform-docs`
3. Repos de apps

Entre el push de `platform-actions` y el de `platform-workflows`, los pipelines fallan con *Unexpected input(s) 'tribu', 'require-squad'*: pushea los dos juntos.

## 7. Infraestructura de cada ambiente

En `environments/<env>/tribus`:

1. El Key Vault cambia de nombre (`kv-canales-android-dev` → `kv-cdig-android-dev`) y el módulo tiene `prevent_destroy`. Sácalo del state antes del apply:

   ```sh
   terragrunt state rm 'module.key_vault["canales-android"]'
   ```

2. `infra-<env>` con `apply`. Crea la identidad con su nombre nuevo (`id-gh-canales-digitales-squad-test-mobile-android-dev`), su federated credential con el subject nuevo y el Key Vault nuevo, y publica la clave en `AZURE_GH_IDENTITIES`. La identidad vieja se borra (tiene client ID nuevo).
3. Copia los secretos del Key Vault viejo al nuevo y borra el viejo a mano en Azure.

## 8. Plantilla del subject en los repos

`github-identity` con `accion: subject`, primero `dry-run` y después `aplicar`, para cada combinación. La plantilla queda en:

```text
repository_owner_id, repo_property_unidad, repo_property_equipo, repo_property_dominio, repo_property_stack, environment
```

## 9. Limpieza

- Borrar las custom properties `tribu`, `squad`, `family`, `property_quality_gate` y, si ya migraste el Quality Gate, `property_sonar_quality_gate`.
- Quitar de `dominio` los valores `mobile-android` y `mobile-ios` cuando ningún repo los use.
- Quitar `tribu` y `squad` del opt-in OIDC:

  ```sh
  curl -sS -X DELETE "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo/tribu"
  curl -sS -X DELETE "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo/squad"
  ```

- Borrar los equipos viejos (`canales-dev`, `canales-dev-lt`, `canales-qa`).

## Comprobación

| Dónde | Qué ver |
|---|---|
| Summary del job `validation` | Ownership con `unidad` y `equipo`, Componente con `dominio` y `stack` |
| Log de `azure-login` | Clave `<unidad>/<equipo>/<dominio>/<stack>/<env>` resuelta |
| `GET /repos/{org}/{repo}/actions/oidc/customization/sub` | `include_claim_keys` con las seis claves nuevas |
| Azure | Identidad `id-gh-<unidad>-…` con tags `unidad`, `equipo`, `tipo`, `dominio`, `stacks` |
