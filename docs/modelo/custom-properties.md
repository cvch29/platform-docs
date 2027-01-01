---
title: "Custom properties de los repositorios"
sidebar_label: "Custom properties"
sidebar_position: 2
sidebar_class_name: badge-new
---

Las custom properties son la única fuente de verdad de un repo: quién es su dueño y con qué tecnología se construye. Los pipelines las leen en cada ejecución; los repos de las apps no repiten esos datos como inputs. El dominio no es una propiedad: sale del prefijo del nombre del repo.

## Referencia

| Propiedad | Tipo | Valores | Obligatoria | Grupo en el summary | Claim OIDC |
|---|---|---|---|---|---|
| `cp_vertical` | single select | `tribu-canales-digitales` · `tribu-canales-tradicionales` · `tribu-datos` · `coe-ing-ia` · `coe-cloud` | Sí | Ownership | `repo_property_cp_vertical` |
| `cp_squad` | single select | `cash` · `bifrost` · `wetransfer` · `intiverso` · `urpipro` | Una de las dos | Ownership | `repo_property_cp_squad` |
| `cp_team` | single select | `apificacion` | Una de las dos | Ownership | `repo_property_cp_team` |
| `cp_technology` | single select | `java` · `nodejs` · `golang` · `python` · `android` · `ios` · `react-native` · `maven` · `gradle` · `npm` · `openapi` · `terraform` · `none` | Sí | Componente | `repo_property_cp_technology` |
| `cp_sonar_quality_gate` | single select | Quality Gates de SonarQube (`QG-Mobile`, `QG-Backend`, `QG-Library`, `QG-API`) | No | Calidad | No |

`cp_squad` y `cp_team` son excluyentes: un repo pertenece a un squad o a un team, nunca a los dos. Si tiene ambas, `shared/repo-properties` lo advierte y la identidad de Azure no se resuelve.

Todas se definen con `values_editable_by: org_actors`: solo el self-service las cambia, no los administradores del repo. Así nadie puede cambiarse de dueño ni de identidad por su cuenta.

[![Dominios, stacks y quién lee las custom properties](/img/diagramas/10-dominios-stacks-y-custom-properties.png)](pathname:///img/diagramas/10-dominios-stacks-y-custom-properties.png)

## Dominio por prefijo del repo

| Prefijo | Dominio | `cp_technology` válidas | Orquestadores | Identidad de Azure |
|---|---|---|---|---|
| `ms-` · `mic-` · `ncd-mic-` | `backend-ms` | `java` · `nodejs` · `golang` | `workflow-backend-ms-aks-*` · `workflow-backend-ms-ocp-*` | Una por technology (Key Vault `ms`) |
| `fun-` · `fn-` | `backend-fun` | `python` | `workflow-backend-fun-*` | Una (Key Vault `fun`) |
| `api-` | `backend-api` | `openapi` | `workflow-backend-api-*` | Una (Key Vault `api`) |
| `app-` | `mobile` | `android` · `ios` · `react-native` | `workflow-mobile-<stack>-*` | Una por technology (Key Vault `android`, `ios`, `rn`) |
| `lib-` | `library` | `maven` · `gradle` · `npm` · `android` · `ios` | `workflow-library-*` | No usa |
| `db-` | `database` | — | Todavía sin pipeline | No usa |

`shared-validation` comprueba en cada run que el prefijo del repo corresponda al orquestador llamado y que `cp_technology` sea válida para ese dominio. Si el repo no tiene un prefijo conocido, o el dominio aún no tiene pipeline, el job `validation` falla con el motivo.

## Quién las usa

| Consumidor | Qué lee | Para qué |
|---|---|---|
| `shared/repo-properties` | Todas + nombre del repo | Las muestra en el summary agrupadas y expone `vertical`, `squad`, `team`, `grupo`, `technology` y `dominio` como outputs del job `validation` |
| `shared-validation` | Prefijo del repo, `cp_technology` | Valida el orquestador y pasa el stack a los jobs |
| `shared/actor-validate` | `cp_vertical` | Exige que quien ejecuta manual, prod o rollback esté en un equipo de la vertical |
| `shared/build-task` | `cp_vertical` | Allowlist de tasks de build por vertical |
| `shared/platform-config` · `platform-secrets-kv` · `platform-secrets-hv` | `cp_vertical`, `cp_technology` + dominio | Capa de configuración `<tipo>-<vertical>-<technology>.yml` |
| Token OIDC de GitHub | `cp_vertical`, `cp_squad` o `cp_team`, `cp_technology` | Subject de la federated credential: elige la identidad de Azure |
| `shared/azure-login` | Claims del token | Arma la clave `<vertical>/<squad o team>/<technology>/<env>` y busca el client ID en `AZURE_GH_IDENTITIES` |
| `quality/sonar-scan` | `cp_sonar_quality_gate` | Asigna el Quality Gate al proyecto de SonarQube; sin valor, mantiene el actual |

## Así se ve en el pipeline

El primer paso de cada job `validation` publica una tabla como esta:

| Grupo | Propiedad | Valor |
|---|---|---|
| Ownership | cp_vertical | tribu-canales-digitales |
| | cp_squad | cash |
| Componente | cp_technology | android |
| Calidad | cp_sonar_quality_gate | QG-Mobile |

Las propiedades que no son de plataforma aparecen al final, en **Otras**. Las que faltan se muestran con `—`. El dominio no aparece porque no es una custom property: sale del prefijo del repo.

## Cómo se fijan

| Momento | Herramienta |
|---|---|
| Repo nuevo | `github-repo-create` (platform-selfservice): pide vertical, squad o team, dominio (prefijo) y technology |
| Repo existente sin dueño | `github-repo-adopt` (solo plataforma) |
| Esquema de la organización | `github-org-custom-properties`: crea las propiedades y agrega valores; nunca quita valores ni propiedades |
| Cambio puntual o masivo | API `PATCH /orgs/{org}/properties/values` con un token de la organización |

```sh
curl -sS -X PATCH "${API[@]}" "https://api.github.com/orgs/${ORG}/properties/values" \
  -d '{"repository_names":["app-saveio-android"],"properties":[{"property_name":"cp_vertical","value":"tribu-canales-digitales"},{"property_name":"cp_squad","value":"cash"},{"property_name":"cp_technology","value":"android"}]}'
```

## Habilitarlas en el token OIDC

Para que una propiedad llegue como claim al token, un admin de la organización tiene que incluirla una vez:

```sh
for p in cp_vertical cp_squad cp_team cp_technology; do
  curl -sS -X POST "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo" \
    -d "{\"custom_property_name\":\"${p}\"}"
done
curl -sS "${API[@]}" "https://api.github.com/orgs/${ORG}/actions/oidc/customization/properties/repo"
```

Sin este paso, GitHub rechaza la plantilla del subject con *The following repository properties are not opted-in for OIDC token inclusion*. Incluir una propiedad no cambia el `sub` de ningún repo: eso lo hace la plantilla por repo (`github-identity`, acción `subject`).

:::danger Si una propiedad del subject queda vacía
Con la plantilla aplicada, si al repo le falta una de las propiedades del subject GitHub no emite el token: *the claim 'repo_property_…' cannot be null or empty*. Por eso la plantilla usa `cp_squad` o `cp_team` según lo que tenga el repo. Antes de borrar o renombrar una propiedad, cambia la plantilla de los repos que la usan.
:::

## Propiedades retiradas

El cambio es un corte directo: los pipelines ya no leen las propiedades anteriores.

| Antes | Ahora |
|---|---|
| `unidad` (`canales-digitales`, …) | `cp_vertical` (`tribu-canales-digitales`, …) |
| `equipo` | `cp_squad` o `cp_team` |
| `dominio` | Prefijo del nombre del repo |
| `stack` | `cp_technology` |
| `branching` | Sin uso: todos los repos usan Trunk-Based Development |
| `sonar_quality_gate` | `cp_sonar_quality_gate` |
| `proyecto` | Sin uso: borrar |

Las propiedades anteriores se borran a mano en *Settings → Custom properties* cuando ningún repo ni plantilla de subject las use. Antes de borrar `sonar_quality_gate`, copia su valor a `cp_sonar_quality_gate` en cada repo: sin valor, `sonar-scan` deja el Quality Gate que el proyecto ya tiene en SonarQube. Ver el [runbook de migración](./migracion).
