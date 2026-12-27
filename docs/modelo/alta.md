---
title: "Alta de unidades, equipos, repos e identidades"
sidebar_label: "Alta paso a paso"
sidebar_position: 3
sidebar_class_name: badge-new
---

Recorrido completo desde una unidad nueva hasta el primer despliegue con identidad propia. Cada paso indica dónde se ejecuta y quién puede hacerlo.

```mermaid
flowchart LR
  A[Unidad en catálogo<br/>y custom property] --> B[Equipos por rol<br/>github-team-create]
  B --> C[Repo<br/>github-repo-create]
  C --> D[Identidad<br/>github-identity alta]
  D --> E[Apply infra-env]
  E --> F[Subject OIDC<br/>github-identity subject]
  F --> G[Primer pipeline]
```

[![Alta de punta a punta en 8 pasos](/img/diagramas/11-alta-de-punta-a-punta.png)](pathname:///img/diagramas/11-alta-de-punta-a-punta.png)

## 1. Unidad (solo si es nueva)

**Quién:** plataforma. **Dónde:** PRs a `platform-infrastructure` y `platform-actions`.

1. Agregar la unidad a `catalog/unidades.json` con `tipo`, un `codigo` único de 2 a 5 letras, sus `equipos` y, si lo tiene, el `secrets_officer_group`.
2. Agregar el valor a la lista de `unidad` en `self-service/github-org-custom-properties/src/plan.ts` y ejecutar `github-org-custom-properties` (primero con `dry-run`).
3. Agregarla a las opciones `unidad` de los formularios de `platform-selfservice` (`github-repo-create`, `github-repo-adopt`, `github-team-create`, `github-team-members`) y de `platform-infrastructure` (`github-identity`).

## 2. Equipos de GitHub de la unidad

**Quién:** plataforma. **Dónde:** `platform-selfservice` → Actions → `github-team-create`.

Se ejecuta tres veces, una por rol:

| Input | Valor |
|---|---|
| `unidad` | `canales-digitales` |
| `team-role` | `dev`, luego `dev-lt`, luego `qa` |
| `description` | ej. `Desarrolladores de Canales Digitales` |
| `members` | logins de GitHub ya miembros de la organización |

Altas y bajas de personas después: `github-team-members`.

## 3. Equipo (squad o equipo del CoE)

**Quién:** plataforma. **Dónde:** PR a `platform-infrastructure/catalog/unidades.json`.

Agregar el equipo a la lista `equipos` de su unidad. Solo hace falta si va a pedir identidad de Azure (microservicios, Functions, APIs, apps móviles).

## 4. Repositorio

**Quién:** miembro de la unidad. **Dónde:** `platform-selfservice` → Actions → `github-repo-create`.

| Input | Ejemplo | Notas |
|---|---|---|
| `unidad` | `canales-digitales` | Lista cerrada |
| `equipo` | `squad-onboarding` | kebab-case |
| `proyecto` | `migracion-sap` | Opcional |
| `dominio` | `mobile` | Define el prefijo del repo |
| `stack` | `ios` | Debe ser válido para el dominio |
| `name` | `onboarding-ios` | Sin prefijo: el self-service agrega el del dominio y queda `app-onboarding-ios` |
| `branching-strategy` | `tbd` | `gitflow` no aplica a librerías |

El self-service fija las custom properties y los topics, da los permisos por rol, genera el CODEOWNERS, aplica rulesets y crea los environments `dev`, `qa`, `release-approval`, `prod` y `prod-approval`.

Un repo que ya existe y no tiene dueño se regulariza con `github-repo-adopt` (solo plataforma). Nunca reasigna un repo que ya es de otra unidad o equipo.

## 5. Identidad de Azure

**Quién:** plataforma. **Dónde:** `platform-infrastructure` → Actions → `github-identity`.

| Input | Valor |
|---|---|
| `unidad` | `canales-digitales` |
| `equipo` | `squad-onboarding` |
| `dominio` | `mobile` |
| `stack` | `ios` (solo en dominios con identidad por stack; vacío en `backend-*`) |
| `ambientes` | `dev`, `dev,qa` o `dev,qa,prod` |
| `accion` | `alta` |

Abre un PR que agrega la combinación a `environments/<env>/tribus/registro.json` y muestra qué repos la usarán y qué subject tendrán.

## 6. Apply de infraestructura

**Quién:** plataforma. **Dónde:** merge del PR anterior → `infra-<env>` con `apply`.

Crea la identidad `id-gh-…`, sus federated credentials (una por stack), el Key Vault de la unidad y el dominio si es el primero, los permisos del dominio y publica el client ID en la variable de organización `AZURE_GH_IDENTITIES`.

## 7. Plantilla del subject OIDC

**Quién:** plataforma. **Dónde:** `github-identity` con `accion: subject`.

1. `subject: dry-run`: lista los repos y la plantilla que recibirían.
2. `subject: aplicar`: cambia la plantilla de esos repos a `repository_owner_id, repo_property_unidad, repo_property_equipo, repo_property_dominio, repo_property_stack, environment`.

:::warning Orden
Aplica el subject solo después del paso 6. Si lo cambias antes, GitHub emite el token nuevo pero Azure todavía no tiene la federated credential y el login falla con `AADSTS700213`.
:::

## 8. Primer pipeline

Push a la rama de dev. En el job `validation` deberías ver el summary de custom properties y en el login a Azure la clave `<unidad>/<equipo>/<dominio>/<stack>/<env>`.

## Baja

| Qué | Cómo |
|---|---|
| Identidad | `github-identity` con `accion: baja`. La última identidad de una unidad en un ambiente no se puede borrar así: dejaría su Key Vault sin uso y el stack lo protege con `prevent_destroy` |
| Repo | `github-repo-archive` |
| Persona | `github-team-members` con `remove` |
