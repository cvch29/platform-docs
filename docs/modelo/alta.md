---
title: "Alta de verticales, squads, repos e identidades"
sidebar_label: "Alta paso a paso"
sidebar_position: 3
sidebar_class_name: badge-new
---

Recorrido completo desde una vertical nueva hasta el primer despliegue con identidad propia. Cada paso indica dónde se ejecuta y quién puede hacerlo.

```mermaid
flowchart LR
  A[Vertical, squad o team<br/>en catálogo y custom property] --> B[Equipos por rol]
  B --> C[Repo con prefijo<br/>y custom properties]
  C --> D[Identidad<br/>github-identity alta]
  D --> E[Apply infra-env]
  E --> F[Subject OIDC<br/>github-identity subject]
  F --> G[Primer pipeline]
```

[![Alta de punta a punta en 8 pasos](/img/diagramas/11-alta-de-punta-a-punta.png)](pathname:///img/diagramas/11-alta-de-punta-a-punta.png)

## 1. Vertical (solo si es nueva)

**Quién:** plataforma. **Dónde:** PRs a `platform-infrastructure` y `platform-actions`.

1. Agregar la vertical a `catalog/verticales.json` con un `codigo` único de 2 a 5 letras, sus `squads` o `teams` y, si lo tiene, el `secrets_officer_group`.
2. Agregar el valor a `cp_vertical` en `self-service/github-org-custom-properties/src/plan.ts` y ejecutar `github-org-custom-properties` (primero con `dry-run`).
3. Agregarla a las opciones `vertical` de `github-identity` en `platform-infrastructure`.

## 2. Equipos de GitHub de la vertical

**Quién:** plataforma. **Dónde:** `platform-selfservice` → Actions → `github-team-create`.

Se ejecuta tres veces, una por rol:

| Input | Valor |
|---|---|
| `vertical` | `tribu-canales-digitales` |
| `team-role` | `dev`, luego `dev-lt`, luego `qa` |
| `description` | ej. `Desarrolladores de Canales Digitales` |
| `members` | logins de GitHub ya miembros de la organización |

Crea `tribu-canales-digitales-dev`, `-dev-lt` y `-qa`. Altas y bajas de personas después: `github-team-members`.

## 3. Squad o team

**Quién:** plataforma. **Dónde:** PR a `platform-infrastructure/catalog/verticales.json` y a `plan.ts`.

Agregarlo a la lista `squads` o `teams` de su vertical y al valor permitido de `cp_squad` o `cp_team` (y a las opciones `squad` o `team` de `github-repo-create`, `github-repo-adopt` y la acción de Port `create-repository`). Solo hace falta en el catálogo si va a pedir identidad de Azure (microservicios, Functions, APIs, apps móviles).

## 4. Repositorio

**Quién:** plataforma. **Dónde:** `platform-selfservice` → Actions → `github-repo-create`.

| Input | Ejemplo | Notas |
|---|---|---|
| `vertical` | `tribu-canales-digitales` | `cp_vertical` |
| `squad` / `team` | `cash` / `ninguno` | Excluyentes: uno de los dos en `ninguno` |
| `dominio` | `mobile` | Define el prefijo: `ms-`, `fun-`, `api-`, `app-`, `lib-`, `iac-` |
| `technology` | `ios` | `cp_technology`, válida para el dominio |
| `name` | `cash-ios` | Sin prefijo: queda `app-cash-ios` |

El self-service fija las custom properties y los topics, da los permisos por rol, genera el CODEOWNERS, aplica rulesets y crea los environments `dev`, `qa`, `release-approval`, `security-approval`, `prod` y `prod-approval`.

Un repo que ya existe y no tiene dueño se regulariza con `github-repo-adopt` (solo plataforma): mismos inputs salvo `dominio` y `name`, porque el dominio sale del nombre actual. Nunca reasigna un repo que ya es de otra vertical, squad o team.

:::warning CODEOWNERS no válido: *Unknown owner … make sure the team exists, is publicly visible, and has write access*
`github-repo-protect` valida el CODEOWNERS antes de proteger la rama, y GitHub lo rechaza si el equipo `<vertical>-dev-lt` no existe, es secreto o no tiene write en el repo. Revisa el paso 2 y vuelve a ejecutar `github-repo-create` o `github-repo-adopt`, que dan `push` a los tres equipos de la vertical.

Hasta el 30-12-2026 había un bug: la limpieza de equipos jerárquicos antiguos (`tribu-*`/`squad-*`) también retiraba el acceso de los equipos de verticales con prefijo `tribu-` (`tribu-canales-digitales-dev`, `-dev-lt`, `-qa`) justo después de darlo, aunque los equipos existieran y tuvieran miembros. Ahora solo se retiran los que no terminan en `-dev`, `-dev-lt` o `-qa`. Los repos adoptados antes del fix recuperan el acceso al volver a ejecutar `github-repo-adopt`; `github-ownership-report` ya no marca esos equipos como antiguos.
:::

En los dominios `backend-ms`, `backend-fun` y `mobile`, los dos abren además un PR en `platform-workflows` con `env-vars/apps/<repo>.yml`, `secrets-hv/apps/<repo>.yml` y `secrets-kv/apps/<repo>.yml` vacíos (el de Key Vault con `prefix: <repo>`), para que el equipo complete sus variables y secretos (ver [Variables y secretos de los pipelines](/modelo/config-pipelines)).

## 5. Identidad de Azure

**Quién:** plataforma. **Dónde:** `platform-infrastructure` → Actions → `github-identity`.

| Input | Valor |
|---|---|
| `vertical` | `tribu-canales-digitales` |
| `squad` | `cash` (vacío si usa team) |
| `team` | vacío (o el team) |
| `technology` | `ios` |
| `ambientes` | `dev`, `dev,qa` o `dev,qa,prod` |
| `accion` | `alta` |

Abre un PR que agrega la combinación a `environments/<env>/tribus/registro.json` y muestra qué repos la usarán y qué subject tendrán.

## 6. Apply de infraestructura

**Quién:** plataforma. **Dónde:** merge del PR anterior → `infra-<env>` con `apply`.

Crea la identidad `id-gh-…`, su federated credential, el Key Vault de la vertical para esa technology si es el primero, los permisos de la technology y publica el client ID en la variable de organización `AZURE_GH_IDENTITIES`.

## 7. Plantilla del subject OIDC

**Quién:** plataforma. **Dónde:** `github-identity` con `accion: subject`.

1. `subject: dry-run`: lista los repos y la plantilla que recibirían.
2. `subject: aplicar`: cambia la plantilla de esos repos a `repository_owner_id, repo_property_cp_vertical, repo_property_cp_squad (o cp_team), repo_property_cp_technology, environment`.

:::warning Orden
Aplica el subject solo después del paso 6. Si lo cambias antes, GitHub emite el token nuevo pero Azure todavía no tiene la federated credential y el login falla con `AADSTS700213`.
:::

## 8. Primer pipeline

Push a la rama de dev. En el job `validation` deberías ver el summary de custom properties con el dominio derivado del prefijo, y en el login a Azure la clave `<vertical>/<squad o team>/<technology>/<env>`.

## Baja

| Qué | Cómo |
|---|---|
| Identidad | `github-identity` con `accion: baja`. La última identidad de una vertical en un ambiente no se puede borrar así: dejaría su Key Vault sin uso y el stack lo protege con `prevent_destroy` |
| Repo | `github-repo-archive` |
| Persona | `github-team-members` con `remove` |
