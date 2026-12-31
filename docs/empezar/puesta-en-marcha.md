---
title: "Puesta en marcha"
sidebar_label: "Puesta en marcha"
sidebar_position: 2
---

Pasos para dejar la plataforma operativa en una organización nueva: placeholders, tags, variables y secretos de organización, environments, OIDC, GitHub App y protección de ramas.

1. Reemplazar placeholders: `mi-org`, `miacr.azurecr.io`, `mi-dominio.internal`, `<TENANT_ID>`, `<CLIENT_ID>`, ids de apps móviles.
2. Publicar tags inmutables: `platform-workflows` **main**, `platform-actions` **v3.0.0**, `platform-charts` **v2.2.0** (+ `microservice-base-1.2.0`), `platform-testing-automation` **main**, `platform-chaos-engineering` **main**, `mobile-chaos-sdk` **main**.
3. `platform-workflows` y `platform-actions`: Settings → Actions → Access → "Accessible from repositories in the organization".
4. Variables y secretos **de organización** (con acceso a los repos de servicio). Los consume `shared-validation.yml`; los repos de servicio no declaran nada.

| Tipo | Nombre | Familias |
|---|---|---|
| vars | `SONAR_HOST_URL` (https; `SONAR_ALLOW_HTTP=true` acepta http de forma temporal, con warning en cada análisis), `PLATFORM_APP_CLIENT_ID`, `PLATFORM_CHARTS_REF`, `PLATFORM_TESTING_REF`, `PLATFORM_CHAOS_REF` | todas |
| vars | `RUNNER_LINUX` (default `ubuntu-24.04`), `PLATFORM_ADMIN_TEAM` (default `devsecops-glb`), `PLATFORM_OPERATOR_TEAM` (default `operator-glb`), `PIPELINE_TRUSTED_BOTS` (default `renovate[bot],dependabot[bot]`) | todas |
| vars | `ARTIFACT_PROVIDER` (`nexus` \| `jfrog` \| `azure-artifacts`; vacía = repos públicos), `ARTIFACT_URL` (https; `ARTIFACT_ALLOW_HTTP=true` acepta http de forma temporal en Nexus y JFrog, con warning), `ARTIFACT_REPOSITORY` (repositorio o feed, acepta `{type}`; cada workflow pasa su `technology`) | builds, quality y security de backend, librerías y mobile |
| vars | `ARTIFACT_PUBLISH` (`github` por defecto \| `nexus`): destino de las librerías maven, gradle y npm. Con `nexus` exige `ARTIFACT_PROVIDER=nexus` y publica en `ARTIFACT_PUBLISH_REPOSITORY` (maven, gradle) o `ARTIFACT_NPM_PUBLISH_REPOSITORY` (npm, ej. `npm-hosted`) | librerías maven · gradle · npm |
| vars | `DEPLOY_MODE` (`helm` por defecto \| `gitops`): quién despliega los microservicios en AKS. `helm`: el pipeline hace `helm upgrade` (Argo Rollouts sigue manejando el canary) · `gitops`: Argo CD sincroniza. A nivel de organización vale para todos; una variable del repo lo cambia para ese servicio | `backend-ms-aks-deploy` |
| vars | `ARTIFACT_PUBLISH_REPOSITORY` (Maven hosted de las librerías, ej. `maven-releases`), `ARTIFACT_RAW_REPOSITORY` (raw hosted de los XCFramework iOS, ej. `ios-binaries`), `IOS_SPECS_REPOSITORY` (repo de Specs de CocoaPods; default `platform-ios-specs`) | librerías android · ios |
| secrets | `ARTIFACT_USERNAME`, `ARTIFACT_PASSWORD` (Azure Artifacts: PAT con Packaging Read). También pueden venir de `secrets-hv` / `secrets-kv` con esos nombres de variable | ídem |
| vars | `ACR_LOGIN_SERVER`, `ACR_LOGIN_SERVER_PROD` (vacía = el mismo ACR), `AKS_RESOURCE_GROUP_{DEV,QA,PROD}`, `AKS_CLUSTER_NAME_{DEV,QA,PROD}` (en la org = AKS por defecto; un microservicio que despliega en otro AKS define las suyas en el repo, que tienen prioridad) | backend-ms |
| vars | `FUNC_RESOURCE_GROUP_{DEV,QA,PROD}`, `APIM_RESOURCE_GROUP`, `APIM_NAME_PREFIX` | backend-fun / APIs |
| vars | `GCP_WIF_PROVIDER`, `GCP_FIREBASE_SERVICE_ACCOUNT` (roles App Distribution Admin y, si la app incluye Crashlytics, Firebase Crashlytics Admin), `MACOS_RUNNER` | mobile |
| vars | `DYNATRACE_URL`; iOS: `DYNATRACE_DSSCLIENT_URL` + `DYNATRACE_DSSCLIENT_SHA256` (DTXDssClient en el repositorio interno) | mobile (si la app define `DYNATRACE_APP_ID`) |
| vars (repo de la app) | `DYNATRACE_APP_ID`, `FIREBASE_APP_ID_ANDROID`, `FIREBASE_APP_ID_IOS`: identificadores propios de cada app; sin `DYNATRACE_APP_ID` no se suben símbolos a Dynatrace | mobile |
| secrets | `SONAR_TOKEN`, `PLATFORM_APP_PRIVATE_KEY` | todas |
| secrets | `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID_NONPROD`, `AZURE_CLIENT_ID_{CI,DEV,QA}` | backend-ms / backend-fun |
| secrets | `AZURE_CLIENT_ID_CI_PROD` (AcrPush en el ACR de prod), `AZURE_SUBSCRIPTION_ID_PROD` | backend-ms (build en prod) |
| secrets | `PLAY_SERVICE_ACCOUNT_JSON` (el keystore y sus passwords van en los secretos de plataforma) | android / RN |
| secrets | `IOS_DIST_CERT_P12_BASE64`, `IOS_DIST_CERT_PASSWORD`, `IOS_ADHOC_PROFILE_BASE64`, `IOS_APPSTORE_PROFILE_BASE64`, `APPSTORE_API_KEY_ID`, `APPSTORE_API_ISSUER_ID`, `APPSTORE_API_KEY_P8_BASE64` | ios / RN |
| secrets | `KOBITON_USERNAME`, `KOBITON_API_KEY` | mobile (subida en dev/qa y E2E) |
| secrets | `DYNATRACE_API_TOKEN` (scope `DssFileManagement`) | mobile (si la app define `DYNATRACE_APP_ID`) |
| vars (repo del servicio) | `DAST_ENGINE` (`zap` \| `fortify-sc-dast` \| `fortify-fod`; sin definir = sin DAST); ScanCentral DAST: `FORTIFY_SSC_URL`, `FORTIFY_SCDAST_SETTINGS` (CI/CD token de los scan settings del servicio), `FORTIFY_SCDAST_POLICY` opcional; FoD: `FORTIFY_FOD_URL`, `FORTIFY_FOD_CLIENT_ID`, `FORTIFY_FOD_RELEASE` | DAST (backend-ms / backend-fun / APIs) |
| secrets | `FORTIFY_SSC_TOKEN` (CIToken de SSC) o `FORTIFY_FOD_CLIENT_SECRET` | DAST con Fortify |
| vars | `JIRA_BASE_URL` (sin definir = sin Jira), `JIRA_USER_EMAIL` (solo Jira Cloud), `JIRA_PROJECT_KEYS` (p. ej. `PAY,ORD`), `JIRA_TRANSITION_QA`, `JIRA_TRANSITION_PROD` (nombre de la transición o del estado destino) | todas (validación en PR, sign-off de QA y publicación en prod) |
| secrets | `JIRA_API_TOKEN` (API token de Cloud o PAT de Data Center) | todas, si hay Jira |
| vars | `IVANTI_BASE_URL` (sin definir = sin gestión de cambios), `IVANTI_WAIT_APPROVAL` (`true` = esperar al CAB), `IVANTI_APPROVAL_TIMEOUT` (min), `IVANTI_CHANGE_FIELDS` / `IVANTI_CLOSE_FIELDS` (plantillas JSON con los campos del tenant), `IVANTI_APPROVED_STATUSES`, `IVANTI_REJECTED_STATUSES`, `IVANTI_{SUCCESS,FAILURE,CANCELLED}_STATUS` | todas (prod) |
| secrets | `IVANTI_API_KEY` (REST API key con alta y edición de cambios) | todas, si hay Ivanti |
| secrets | `TEAMS_WEBHOOK_URL` (webhook de Workflows del canal de releases; sin definir = sin aviso) | todas (QA sign-off, prod, fallos de prod) y reportes programados |
| vars | `DYNATRACE_URL`, `DYNATRACE_ENTITY_SELECTOR` (opcional, con `{{service}}` y `{{environment}}`) + secret `DYNATRACE_API_TOKEN` (`events.ingest`, `problems.read`) | backend-ms (evento de despliegue; paso comentado en el laboratorio) |
| vars / secrets (platform-selfservice) | `CREDENTIALS_EXPIRY_DATES`, `CREDENTIALS_WARN_DAYS`, `SCORECARD_TOKEN` (opcional) | reportes de vencimientos y Scorecard |
| vars | `ANDROID_MIN_TARGET_SDK` (default 35) | android / RN (store-compliance) |
| vars (organización) | `DEPLOY_FREEZE` (JSON; la administra `platform-deploy-freeze`) | todas (prod) |
| vars | `PACT_BROKER_URL` (organización) + `PACT_ENABLED=true` (repo) + secret `PACT_BROKER_TOKEN` | backend-ms (contratos Pact) |
| vars | `LICENSE_GATE` (`true` = una licencia prohibida falla el PR; sin definir = solo avisa) | todas |
| secrets | `PLAY_SERVICE_ACCOUNT_JSON` debe ser secret de repo u organización | android / RN |
| vars (platform-selfservice) | `SELFSERVICE_AZURE_IDENTITIES` (JSON `{"dev","qa","prod","ci"}` con IDs de user-assigned identities), `FUNC_SERVICE_PLAN_{DEV,QA,PROD}`, `SECURITY_ALERTS_SLA` | autoservicio de Azure y reportes |
| secrets (**environment `prod`** de cada repo) | `AZURE_CLIENT_ID`, `AZURE_SUBSCRIPTION_ID`; en móvil, las credenciales de tienda pueden moverse aquí | prod |

5. Environments en cada servicio: `dev`, `qa`, `release` (sign-off de QA: reviewers `<vertical>-qa`; crea el tag final), `prod` (reviewers `operator-glb`, deployment refs: `main` y tags `v*`). `validation` falla si falta el del ambiente destino (`github-repo-create` de `platform-selfservice` los crea).
   Custom properties `cp_vertical`, `cp_squad` o `cp_team` y `cp_technology` en cada repo, y nombre con prefijo de dominio (`ms-`, `fun-`, `api-`, `app-`, `lib-`…): definen quién puede ejecutar manual, prod y rollback, qué orquestador le corresponde y qué identidad de Azure usa. La GitHub App de plataforma necesita además **Members: read** (organización) y **Custom properties: read** (repositorio). Detalle en [Propiedad](/modelo/propiedad) y [Custom properties del repo](/modelo/custom-properties); el orden completo de alta está en [Alta](/modelo/alta).
6. Azure OIDC: federated credentials por rama/ambiente (`main`, `release/*`, tags `v*`, `environment:prod`). La identidad de qa/dev de Functions necesita `listKeys` sobre la Function App (llave de función para Karate).
7. GitHub App de plataforma: contents read en repos de plataforma, contents write en `platform-gitops-aks`. Se crea como código con `platform-selfservice/github-apps/create-app.py --app platform --owner <org>`, que guarda `PLATFORM_APP_ID` (variable) y `PLATFORM_APP_PRIVATE_KEY` (secret) sin copiar y pegar.
8. Branch protection: check requerido **`PR / PR gate`** con **"Require branches to be up to date"** (strict: dev/release no vuelven a probar), CODEOWNERS, commits firmados. Los repos creados con `platform-selfservice` ya lo traen. Topics de repo para Port: `stack-<stack>`.

## Mirror Nexus y GitHub Packages

Nexus es el mirror de todo lo externo: con `ARTIFACT_PROVIDER=nexus`, Maven, Gradle, npm, pip y Go resuelven por Nexus (`ARTIFACT_REPOSITORY`, ej. `{type}-group`) y el step previo `clean-dependency-config` quita del repo cualquier otro repositorio (también con `provider: none`). Los paquetes internos publicados en GitHub Packages **no pasan por Nexus**: se descargan directo de GitHub con `setup-github-packages`, que va después de `setup-artifact-registry` y se suma a lo que dejó, cuando existe el secret de organización `GH_PACKAGES_TOKEN`:

| Ecosistema | Configuración que agrega `setup-github-packages` |
|---|---|
| Maven | `~/.m2/settings.xml`: mirror `*,!github` hacia Nexus y repositorio `github` = `https://maven.pkg.github.com/<org>/*` (después de Nexus, con releases y snapshots), como repositorio y como pluginRepository, para que también resuelva plugins y sus dependencias. Si algún `pom.xml` del repo declara su propio repositorio de GitHub Packages (ej. `gh-mibanco-repo-interno`), `clean-dependency-config` lo quita del pom y anota su id, y `setup-github-packages` agrega un mirror `github` que manda ese id al comodín. Así también se cubren los parents que declaran ese repositorio y Maven no consulta la URL del repo, que pide acceso al repo además del paquete |
| Gradle | init script propio (`~/.gradle/init.d/platform-github-packages.gradle`): repositorio `githubPackages` (mismo URL) después del registro |
| npm | `~/.npmrc`: `@<org>:registry=https://npm.pkg.github.com/` con el token; el resto por Nexus |

`GH_PACKAGES_TOKEN` es un PAT (classic) con `read:packages` de un usuario con lectura en los repos de las librerías (GitHub Packages Maven no acepta tokens fine-grained y el `GITHUB_TOKEN` de un repo no lee paquetes Maven de otro). Los workflows se lo pasan a `setup-github-packages` (input `token`) en todos los jobs que configuran Maven, Gradle o npm. Sin el secret, solo se usa Nexus. Con `ARTIFACT_PROVIDER=none`, `setup-github-packages` deja Central + GitHub Packages (perfil `platform-github`).

Dónde se publica cada librería maven, gradle, npm o android lo decide `ARTIFACT_PUBLISH`: `github` (por defecto) o `nexus` (`maven-releases` / `npm-hosted`); ios siempre usa el raw hosted del registro. Con `github`, el paquete npm debe tener el scope del owner (`@<org>/<paquete>`). dev solo empaqueta (`-dev.N` no se publica); qa publica `-rc.N`, que es release, así que el repositorio hosted no necesita snapshots.

## Sobre `secrets: inherit`

Se usa a pedido, **solo** en dos saltos: caller del servicio → orquestador y orquestador → `shared-validation`. Contradice la regla 2.2 del checklist DevSecOps ("pasar solo los secretos necesarios"), por lo que queda mitigado así:

- Los workflows de dominio (build, deploy, release, testing, distribute) **no** heredan: reciben solo los secretos que declaran.
- Los secretos de producción son de **environment** `prod` (no de repo/org) y solo los lee un job con `environment: prod` y aprobación.
- `shared-validation` comprueba los secretos que requiere el dominio del repo, en un step común y uno por dominio ([Configuración por dominio](/repos/platform-workflows#configuración-por-dominio)); por ahora avisa con un warning sin bloquear, y nunca imprime valores.
- Los orquestadores están fijados a tag inmutable (`@main`) y protegidos por CODEOWNERS de DevSecOps; zizmor exige `ref-pin` en `cvch29/*` y `hash-pin` en terceros.
- Cada línea `secrets: inherit` lleva `# zizmor: ignore[secrets-inherit]`: la excepción queda explícita y auditable, y la regla sigue bloqueando cualquier otro uso que aparezca en un PR.

Si el checklist se aplica estrictamente, basta cambiar los callers a secretos explícitos: los orquestadores ya declaran todo lo que usan por salto.

## Qué no se pudo ejecutar aquí

Validado: actionlint, yamllint, zizmor, chequeo cruzado de refs/inputs, esquema de values, Spectral sobre los OpenAPI, tests y runtime de Node, Go y Python, typecheck/lint/tests de React Native, typecheck de la suite E2E. No ejecutado (sin red a Maven Central/Google/Apple/Helm): build de Java, Android, iOS y `helm template`. A validar en el primer run real: APIs de Kobiton, fastlane/Spaceship, Firebase WIF, digests de imágenes base (Renovate `pinDigests`) y la integración de Fortify si reemplaza a ZAP.
