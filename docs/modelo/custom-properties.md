---
title: "Custom properties de los repositorios"
sidebar_label: "Custom properties"
sidebar_position: 2
sidebar_class_name: badge-new
---

Las custom properties son la única fuente de verdad de un repo: quién es su dueño, qué tipo de componente es y cómo trabaja. Los pipelines las leen en cada ejecución; los repos de las apps no repiten esos datos como inputs.

## Referencia

| Propiedad | Tipo | Valores | Obligatoria | Grupo en el summary | Claim OIDC |
|---|---|---|---|---|---|
| `unidad` | single select | `canales-digitales` · `canales-tradicionales` · `coe-ingenieria` | Sí | Ownership | `repo_property_unidad` |
| `equipo` | texto (kebab-case) | squad o equipo del CoE | Sí | Ownership | `repo_property_equipo` |
| `proyecto` | texto (kebab-case) | iniciativa temporal | No | Ownership (solo si tiene valor) | No |
| `dominio` | single select | `backend-ms` · `backend-fun` · `backend-api` · `mobile` · `library` · `infra` | Sí | Componente | `repo_property_dominio` |
| `stack` | single select | `java` · `nodejs` · `golang` · `python` · `android` · `ios` · `react-native` · `maven` · `gradle` · `npm` · `openapi` · `terraform` · `none` | Sí | Componente | `repo_property_stack` |
| `branching` | single select | `tbd` · `gitflow` (librerías: solo `tbd`) | Sí | Flujo | No |
| `sonar_quality_gate` | single select | Quality Gates de SonarQube (ej. `QG-Mobile`, `QG_Backend`) | No | Calidad | No |

Todas se definen con `values_editable_by: org_actors`: solo el self-service las cambia, no los administradores del repo. Así nadie puede cambiarse de dueño ni de identidad por su cuenta.

[![Dominios, stacks y quién lee las custom properties](/img/diagramas/10-dominios-stacks-y-custom-properties.png)](pathname:///img/diagramas/10-dominios-stacks-y-custom-properties.png)

## Combinaciones válidas de dominio y stack

| Dominio | Stacks | Prefijo del repo | Orquestadores | Identidad de Azure |
|---|---|---|---|---|
| `backend-ms` | `java` · `nodejs` · `golang` | `ms-` | `workflow-backend-ms-aks-*` · `workflow-backend-ms-ocp-*` | Una para todos los stacks (Key Vault `ms`) |
| `backend-fun` | `python` | `fn-` | `workflow-backend-fun-*` | Una (Key Vault `fun`) |
| `backend-api` | `openapi` | `api-` | `workflow-backend-api-*` | Una (Key Vault `api`) |
| `mobile` | `android` · `ios` · `react-native` | `app-` | `workflow-mobile-<stack>-*` | Una por stack (Key Vault `android`, `ios`, `rn`) |
| `library` | `maven` · `gradle` · `npm` · `android` · `ios` | `lib-` | `workflow-library-*` | No usa |
| `infra` | `terraform` · `none` | `iac-` | Workflows propios del repo | No usa |

`shared-validation` comprueba en cada run que el `dominio` del repo coincida con el orquestador llamado y que el `stack` sea válido para ese dominio. Si no, el pipeline falla en el job `validation` con el motivo.

## Quién las usa

| Consumidor | Qué lee | Para qué |
|---|---|---|
| `shared/repo-properties` | Todas | Las muestra en el summary agrupadas y las expone como outputs del job `validation` |
| `shared-validation` | `dominio`, `stack`, `branching` | Valida el orquestador, elige la estrategia de ramas y pasa el stack a los jobs |
| `shared/actor-validate` | `unidad` | Exige que quien ejecuta manual, prod o rollback esté en un equipo de la unidad |
| `shared/build-task` | `unidad` | Allowlist de tasks de build por unidad |
| Token OIDC de GitHub | `unidad`, `equipo`, `dominio`, `stack` | Subject de la federated credential: elige la identidad de Azure |
| `shared/azure-login` | Claims del token | Arma la clave `<unidad>/<equipo>/<dominio>/<stack>/<env>` y busca el client ID en `AZURE_GH_IDENTITIES` |
| `quality/sonar-scan` | `sonar_quality_gate` | Asigna el Quality Gate al proyecto de SonarQube |
| Reportes de self-service | `unidad`, `equipo`, `dominio`, `stack` | Propiedad, alertas de seguridad por equipo, reporte de flota |

## Así se ve en el pipeline

El primer paso de cada job `validation` publica una tabla como esta:

| Grupo | Propiedad | Valor |
|---|---|---|
| Ownership | unidad | canales-digitales |
| | equipo | squad-test |
| Componente | dominio | mobile |
| | stack | android |
| Flujo | branching | tbd |
| Calidad | sonar_quality_gate | QG-Mobile |

Las propiedades que no son de plataforma aparecen al final, en **Otras**. El prefijo `property_` se quita de las etiquetas si alguna lo tiene.

## Cómo se fijan

| Momento | Herramienta |
|---|---|
| Repo nuevo | `github-repo-create` (platform-selfservice): pide unidad, equipo, proyecto, dominio, stack y ramas |
| Repo existente sin dueño | `github-repo-adopt` (solo plataforma) |
| Esquema de la organización | `github-org-custom-properties`: crea las propiedades y agrega valores; nunca quita valores ni propiedades |
| Cambio puntual o masivo | API `PATCH /orgs/{org}/properties/values` con un token de la organización |

```sh
curl -sS -X PATCH "${API[@]}" "https://api.github.com/orgs/${ORG}/properties/values" \
  -d '{"repository_names":["app-saveio-android"],"properties":[{"property_name":"unidad","value":"canales-digitales"},{"property_name":"equipo","value":"squad-test"}]}'
```

## Habilitarlas en el token OIDC

Para que una propiedad llegue como claim al token, un admin de la organización tiene que incluirla una vez:

```sh
curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" \
  -d '{"custom_property_name":"unidad"}'
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
```

Se repite con `equipo`, `dominio` y `stack`. Sin este paso, GitHub rechaza la plantilla del subject con *The following repository properties are not opted-in for OIDC token inclusion*. Incluir una propiedad no cambia el `sub` de ningún repo: eso lo hace la plantilla por repo (`github-identity`, acción `subject`).

:::danger Si una propiedad del subject queda vacía
Con la plantilla aplicada, si al repo le falta una de las propiedades del subject GitHub no emite el token: *the claim 'repo_property_…' cannot be null or empty*. Antes de borrar o renombrar una propiedad, cambia la plantilla de los repos que la usan.
:::

## Propiedades retiradas

| Antes | Ahora |
|---|---|
| `tribu` | `unidad` |
| `squad` | `equipo` |
| `family` | `dominio` |
| `dominio=mobile-android` / `mobile-ios` | `dominio=mobile` + `stack=android` / `ios` |
| `property_sonar_quality_gate` | `sonar_quality_gate` |
| `property_quality_gate` | Sin uso (borrar) |

Ver el [runbook de migración](./migracion).
