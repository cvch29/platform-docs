---
title: "Verticales, squads, teams y proyectos"
sidebar_label: "Verticales y squads"
sidebar_position: 1
sidebar_class_name: badge-new
---

Todo repositorio de la organización tiene un dueño, que se declara en dos niveles fijos: la **vertical** y el **squad o team**. Ese par, junto con la **technology**, decide quién puede ejecutar y aprobar sus pipelines, qué identidad de Azure usan y qué Key Vault leen. El **proyecto** es opcional y solo informativo.

[![Modelo de propiedad: verticales, teams por rol, squads y proyectos](/img/diagramas/9-modelo-de-propiedad.png)](pathname:///img/diagramas/9-modelo-de-propiedad.png)

## Los niveles

| Nivel | Custom property | Qué es | Ejemplos | Interviene en |
|---|---|---|---|---|
| Vertical | `cp_vertical` (lista cerrada) | Tribu de negocio o CoE | `tribu-canales-digitales`, `tribu-datos`, `coe-cloud` | Equipos de GitHub, aprobaciones, identidad de Azure, Key Vault, allowlist de build, capa de configuración |
| Squad | `cp_squad` (lista cerrada) | Squad de una tribu | `cash`, `bifrost`, `wetransfer` | Identidad de Azure, reportes de propiedad |
| Team | `cp_team` (lista cerrada) | Equipo de un CoE o transversal | `apificacion` | Identidad de Azure, reportes de propiedad |
| Proyecto | `proyecto` (texto, opcional) | Iniciativa temporal a la que pertenece el repo | `migracion-sap` | Solo reportes y el summary del pipeline |

Un repo tiene `cp_squad` o `cp_team`, nunca los dos. La technology (`cp_technology`) y el dominio (prefijo del repo) se explican en [Custom properties](./custom-properties).

:::info Por qué el proyecto no decide nada
Los proyectos terminan y los repos siguen. Si el dueño fuera el proyecto, al cerrarlo habría que rehacer identidades, Key Vault y permisos. El dueño estable es el squad o team; el proyecto es una etiqueta.
:::

## Verticales actuales

Las define `platform-infrastructure/catalog/verticales.json` y la lista de valores permitidos de la custom property `cp_vertical`.

| Vertical | Código | Nivel 2 |
|---|---|---|
| `tribu-canales-digitales` | `cdig` | Squads |
| `tribu-canales-tradicionales` | `ctra` | Squads |
| `tribu-datos` | `dat` | Squads |
| `coe-ing-ia` | `coeia` | Teams |
| `coe-cloud` | `coecl` | Teams |

- **`codigo`** es el nombre corto (2 a 5 caracteres, sin guiones) que va en el nombre del Key Vault, porque un Key Vault admite como máximo 24 caracteres: `kv-cdig-android-prd`.
- **`squads`** y **`teams`** son los que pueden pedir una identidad de Azure en esa vertical. Uno que no está en la lista no puede pedirla.
- **`secrets_officer_group`** (opcional) es el grupo de Entra ID que administra los secretos de los Key Vault de la vertical. Sin él, solo DevSecOps los administra.
- El tipo (`tribu` o `coe`) sale del prefijo del nombre de la vertical y se usa en los tags de Azure.

```json title="platform-infrastructure/catalog/verticales.json"
{
  "tribu-canales-digitales": {
    "codigo": "cdig",
    "squads": ["cash"],
    "teams": [],
    "secrets_officer_group": "74f6e75b-45f4-47ff-ba18-733fd6f2c532"
  },
  "coe-cloud": { "codigo": "coecl", "squads": [], "teams": ["apificacion"] }
}
```

## Equipos de GitHub: planos, por vertical y rol

No hay equipos por squad ni jerarquías. Cada vertical tiene tres equipos por rol, y hay tres equipos globales de plataforma.

| Equipo | Quién | Permiso en los repos de la vertical | Además |
|---|---|---|---|
| `<vertical>-dev` | Desarrolladores | write | Puede ejecutar manualmente, prod y rollback de los repos de su vertical |
| `<vertical>-dev-lt` | Líderes técnicos | write | Dueño de `*` en CODEOWNERS: su aprobación es obligatoria en los PRs |
| `<vertical>-qa` | QA | write | Reviewer del environment `release-approval` (sign-off de QA, crea el tag final) |
| `security-glb` | Seguridad | write | Su aprobación cuenta en los PRs |
| `operator-glb` | Operación | read | Reviewer de `prod-approval`; puede ejecutar prod y rollback de cualquier repo |
| `devsecops-glb` | Plataforma | admin | Dueño de `.github/`, `Dockerfile`, `helm/` y `renovate.json` en CODEOWNERS; bypass de merge de PR |

Ej. `tribu-canales-digitales-dev`. Los nombres de los equipos globales se pueden cambiar con las variables de organización `PLATFORM_ADMIN_TEAM`, `PLATFORM_SECURITY_TEAM` y `PLATFORM_OPERATOR_TEAM`.

:::warning Alcance del rol
Quien está en `<vertical>-dev` actúa sobre **todos** los repos de la vertical, no solo los de su squad. La separación por squad o team existe en la identidad de Azure (acceso a AKS, ACR, APIM y Functions), no en los permisos de GitHub.
:::

## Quién puede hacer qué

| Acción | Quién |
|---|---|
| Push a una rama y abrir PR | Cualquiera con write en el repo |
| Aprobar un PR | `<vertical>-dev-lt` (CODEOWNERS) y, si la variable `PLATFORM_REQUIRED_REVIEWERS` lo pide, otros equipos (ej. `{vertical}-qa`, `security-glb`) |
| Ejecutar un workflow manualmente (`workflow_dispatch`) | `<vertical>-dev`, `-dev-lt` o `-qa`, `operator-glb` o `devsecops-glb` |
| Ejecutar prod o rollback | Igual que el anterior; los bots nunca |
| Sign-off de QA (`release-approval`) | `<vertical>-qa` o `devsecops-glb` |
| Aprobar prod (`prod-approval`) | `operator-glb` o `devsecops-glb` |
| Cambiar la vertical, el squad o el team de un repo | Solo el self-service (las custom properties las editan actores de la organización, no los admins del repo) |

La validación la hace `shared/actor-validate` en el job `validation` de cada pipeline, con la vertical que lee `shared/repo-properties`. Si el repo no declara `cp_vertical`, se exige maintain o admin.

## Ejemplos completos

### Squad de una tribu: app iOS

```text
cp_vertical=tribu-canales-digitales  cp_squad=cash  cp_technology=ios
```

| Pieza | Valor |
|---|---|
| Repo | `app-cash-ios` (prefijo `app-` → dominio `mobile`) |
| Equipos con acceso | `tribu-canales-digitales-dev`, `-dev-lt`, `-qa` + globales |
| Identidad de dev | `id-gh-tribu-canales-digitales-cash-ios-dev` |
| Key Vault de dev | `kv-cdig-ios-dev` |
| Clave en `AZURE_GH_IDENTITIES` | `tribu-canales-digitales/cash/ios/dev` |

### Team de un CoE: API

```text
cp_vertical=coe-cloud  cp_team=apificacion  cp_technology=openapi
```

| Pieza | Valor |
|---|---|
| Repo | `api-clientes` (prefijo `api-` → dominio `backend-api`) |
| Identidad de dev | `id-gh-coe-cloud-apificacion-openapi-dev` |
| Key Vault de dev | `kv-coecl-api-dev` |
| Clave en `AZURE_GH_IDENTITIES` | `coe-cloud/apificacion/openapi/dev` |

### Librería con proyecto

```text
cp_vertical=coe-ing-ia  cp_team=…  proyecto=framework-resiliencia  cp_technology=maven
```

Las librerías (`lib-`) no tienen identidad de Azure. El summary muestra `proyecto: framework-resiliencia`; al terminar el proyecto, el repo sigue siendo del mismo team.

## Cómo se agrega

| Qué | Cómo |
|---|---|
| Una vertical nueva | PR a `catalog/verticales.json` (`codigo` único, `squads`, `teams`, `secrets_officer_group`) y agregar el valor a `cp_vertical` en `github-org-custom-properties` (`platform-actions/self-service/github-org-custom-properties/src/plan.ts`). Después, crear sus tres equipos con `github-team-create` |
| Un squad o team nuevo | PR a `catalog/verticales.json` (lista `squads` o `teams`) y agregar el valor a `cp_squad` o `cp_team` en `plan.ts` y a las opciones de `github-repo-create` / `github-repo-adopt`. No hace falta crear equipos de GitHub: son por vertical |
| Un proyecto | Nada: se escribe en el campo `proyecto` del repo |
| Personas en un equipo | `github-team-members` (`add` / `remove`) en `platform-selfservice` |

## Preguntas frecuentes

**¿Un repo puede ser de dos verticales?** No. Si dos verticales comparten un componente, el dueño es una y la otra pide acceso con `github-repo-access`.

**¿Qué pasa si un squad cambia de vertical?** Se mueve en `catalog/verticales.json`, se readoptan sus repos con `github-repo-adopt` (o se cambia `cp_vertical` por API) y se pide la identidad nueva con `github-identity`. La identidad vieja se da de baja después.

**¿Por qué los nombres de Terraform siguen diciendo `tribus`?** La carpeta `stacks/tribus`, la capa `tribus` y el resource group `rg-tribus-<env>` conservan el nombre a propósito: renombrarlos movería o recrearía el state de Terraform. Por dentro todo usa vertical, squad o team y technology.

Relacionado: [Custom properties](./custom-properties), [Identidades por vertical](../seguridad/identidades-por-tribu), [Alta de repos e identidades](./alta).
