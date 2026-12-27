---
title: "Unidades, equipos y proyectos"
sidebar_label: "Unidades y equipos"
sidebar_position: 1
sidebar_class_name: badge-new
---

Todo repositorio de la organización tiene un dueño, que se declara en dos niveles fijos: la **unidad** y el **equipo**. Ese par decide quién puede ejecutar y aprobar sus pipelines, qué identidad de Azure usan y qué Key Vault leen. El **proyecto** es opcional y solo informativo.

[![Modelo de propiedad: unidades, teams por rol, equipos y proyectos](/img/diagramas/9-modelo-de-propiedad.png)](pathname:///img/diagramas/9-modelo-de-propiedad.png)

## Los tres niveles

| Nivel | Custom property | Qué es | Ejemplos | Interviene en |
|---|---|---|---|---|
| Unidad | `unidad` (lista cerrada) | Tribu de negocio o el CoE de ingeniería de software | `canales-digitales`, `canales-tradicionales`, `coe-ingenieria` | Equipos de GitHub, aprobaciones, identidad de Azure, Key Vault, allowlist de build |
| Equipo | `equipo` (texto, kebab-case) | Squad de una tribu o equipo del CoE | `squad-onboarding`, `squad-agencias`, `arquitectura` | Identidad de Azure, reportes de propiedad, revisión de que el repo no se reasigne |
| Proyecto | `proyecto` (texto, opcional) | Iniciativa temporal a la que pertenece el repo | `migracion-sap` | Solo reportes y el summary del pipeline |

:::info Por qué el proyecto no decide nada
Los proyectos terminan y los repos siguen. Si el dueño fuera el proyecto, al cerrarlo habría que rehacer identidades, Key Vault y permisos. El dueño estable es el equipo; el proyecto es una etiqueta.
:::

## Unidades actuales

Las define `platform-infrastructure/catalog/unidades.json` y la lista de valores permitidos de la custom property `unidad`.

| Unidad | Tipo | Código | Nivel 2 | Etiquetas en el summary |
|---|---|---|---|---|
| `canales-digitales` | `tribu` | `cdig` | Squads | Unidad: canales-digitales · Equipo: squad-… |
| `canales-tradicionales` | `tribu` | `ctra` | Squads | Unidad: canales-tradicionales · Equipo: squad-… |
| `coe-ingenieria` | `coe` | `coe` | Equipos del CoE | Unidad: coe-ingenieria · Equipo: … |

- **`tipo`** distingue una tribu de negocio de un CoE. Hoy se usa en los tags de Azure (identidades y Key Vault) y en reportes.
- **`codigo`** es el nombre corto (2 a 5 caracteres, sin guiones) que va en el nombre del Key Vault, porque un Key Vault admite como máximo 24 caracteres: `kv-cdig-android-prd`.
- **`equipos`** son los squads o equipos que pueden pedir una identidad de Azure. Un equipo que no está en la lista no puede pedirla.
- **`secrets_officer_group`** (opcional) es el grupo de Entra ID que administra los secretos de los Key Vault de la unidad. Sin él, solo DevSecOps los administra.

```json title="platform-infrastructure/catalog/unidades.json"
{
  "canales-digitales": {
    "tipo": "tribu",
    "codigo": "cdig",
    "equipos": ["squad-test"],
    "secrets_officer_group": "74f6e75b-45f4-47ff-ba18-733fd6f2c532"
  },
  "canales-tradicionales": { "tipo": "tribu", "codigo": "ctra", "equipos": [] },
  "coe-ingenieria": { "tipo": "coe", "codigo": "coe", "equipos": [] }
}
```

## Equipos de GitHub: planos, por unidad y rol

No hay equipos por squad ni jerarquías. Cada unidad tiene tres equipos por rol, y hay tres equipos globales de plataforma.

| Equipo | Quién | Permiso en los repos de la unidad | Además |
|---|---|---|---|
| `<unidad>-dev` | Desarrolladores | write | Puede ejecutar manualmente, prod y rollback de los repos de su unidad |
| `<unidad>-dev-lt` | Líderes técnicos | write | Dueño de `*` en CODEOWNERS: su aprobación es obligatoria en los PRs |
| `<unidad>-qa` | QA | write | Reviewer del environment `release-approval` (sign-off de QA, crea el tag final) |
| `security-glb` | Seguridad | write | Su aprobación cuenta en los PRs |
| `operator-glb` | Operación | read | Reviewer de `prod-approval`; puede ejecutar prod y rollback de cualquier repo |
| `devsecops-glb` | Plataforma | admin | Dueño de `.github/`, `Dockerfile`, `helm/` y `renovate.json` en CODEOWNERS; bypass de merge de PR |

Los nombres de los equipos globales se pueden cambiar con las variables de organización `PLATFORM_ADMIN_TEAM`, `PLATFORM_SECURITY_TEAM` y `PLATFORM_OPERATOR_TEAM`.

:::warning Alcance del rol
Quien está en `<unidad>-dev` actúa sobre **todos** los repos de la unidad, no solo los de su squad. La separación por equipo existe en la identidad de Azure (acceso a AKS, ACR, APIM y Functions), no en los permisos de GitHub.
:::

## Quién puede hacer qué

| Acción | Quién |
|---|---|
| Push a una rama y abrir PR | Cualquiera con write en el repo |
| Aprobar un PR | `<unidad>-dev-lt` (CODEOWNERS) y, si la variable `PLATFORM_REQUIRED_REVIEWERS` lo pide, otros equipos (ej. `{unidad}-qa`, `security-glb`) |
| Ejecutar un workflow manualmente (`workflow_dispatch`) | `<unidad>-dev`, `-dev-lt` o `-qa`, `operator-glb` o `devsecops-glb` |
| Ejecutar prod o rollback | Igual que el anterior; los bots nunca |
| Sign-off de QA (`release-approval`) | `<unidad>-qa` o `devsecops-glb` |
| Aprobar prod (`prod-approval`) | `operator-glb` o `devsecops-glb` |
| Cambiar la unidad o el equipo de un repo | Solo el self-service (las custom properties las editan actores de la organización, no los admins del repo) |

La validación la hace `shared/actor-validate` en el job `validation` de cada pipeline, con la unidad que lee `shared/repo-properties`. Si el repo no declara unidad, se exige maintain o admin.

## Ejemplos completos

### Squad de una tribu: app iOS de Canales Digitales

```text
unidad=canales-digitales  equipo=squad-onboarding  dominio=mobile  stack=ios  branching=tbd
```

| Pieza | Valor |
|---|---|
| Repo | `app-onboarding-ios` |
| Equipos con acceso | `canales-digitales-dev`, `-dev-lt`, `-qa` + globales |
| Identidad de dev | `id-gh-canales-digitales-squad-onboarding-mobile-ios-dev` |
| Key Vault de dev | `kv-cdig-ios-dev` |
| Clave en `AZURE_GH_IDENTITIES` | `canales-digitales/squad-onboarding/mobile/ios/dev` |

### Squad de otra tribu: microservicio de Canales Tradicionales

```text
unidad=canales-tradicionales  equipo=squad-agencias  dominio=backend-ms  stack=java  branching=gitflow
```

| Pieza | Valor |
|---|---|
| Repo | `ms-agencias` |
| Identidad de dev | `id-gh-canales-tradicionales-squad-agencias-backend-ms-dev` (una para todos los stacks de `backend-ms`) |
| Key Vault de dev | `kv-ctra-ms-dev` |

### Equipo del CoE con proyecto

```text
unidad=coe-ingenieria  equipo=arquitectura  proyecto=framework-resiliencia  dominio=library  stack=maven
```

Las librerías no tienen identidad de Azure. El summary muestra `Proyecto: framework-resiliencia`; al terminar el proyecto, el repo sigue siendo de `coe-ingenieria/arquitectura`.

## Cómo se agrega

| Qué | Cómo |
|---|---|
| Una unidad nueva | PR a `catalog/unidades.json` (`tipo`, `codigo` único, `equipos`, `secrets_officer_group`) y agregar el valor a la custom property `unidad` en `github-org-custom-properties` (`platform-actions/self-service/github-org-custom-properties/src/plan.ts`). Después, crear sus tres equipos con `github-team-create` |
| Un equipo nuevo en una unidad | PR a `catalog/unidades.json` (lista `equipos`). No hace falta crear equipos de GitHub: los equipos son por unidad |
| Un proyecto | Nada: se escribe en el campo `proyecto` al crear o adoptar el repo |
| Personas en un equipo | `github-team-members` (`add` / `remove`) en `platform-selfservice` |

## Preguntas frecuentes

**¿Un repo puede ser de dos unidades?** No. Si dos unidades comparten un componente, el dueño es una y la otra pide acceso con `github-repo-access`.

**¿Qué pasa si un equipo cambia de unidad?** Se mueve en `catalog/unidades.json`, se readoptan sus repos con `github-repo-adopt` y se pide la identidad nueva con `github-identity`. La identidad vieja se da de baja después.

**¿Por qué los nombres de Terraform siguen diciendo `tribus`?** La carpeta `stacks/tribus`, la capa `tribus` y el resource group `rg-tribus-<env>` conservan el nombre a propósito: renombrarlos movería o recrearía el state de Terraform. Por dentro todo usa unidad y equipo.

Relacionado: [Custom properties](./custom-properties), [Identidades por unidad](../seguridad/identidades-por-tribu), [Alta de repos e identidades](./alta).
