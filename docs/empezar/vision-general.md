---
title: "Visión general"
sidebar_label: "Visión general"
sidebar_position: 1
---

Una sola plataforma de CI/CD para cuatro familias de componentes. Los repos de servicio **solo** tienen código, empaquetado de runtime y workflows "caller" de pocas líneas; toda la orquestación vive en `platform-workflows`, toda la lógica en `platform-actions`, todo el estado de despliegue AKS en `platform-gitops-aks` (GitOps) y los charts en `platform-charts`.

Diagramas editables en [Diagramas](./diagramas.md).

## Repositorios

| Repositorio | Familia · stack | Estrategia | Destino |
|---|---|---|---|
| `ms-products-tbd` | backend-ms · Java 17 + Maven | TBD | AKS (Argo CD + Rollouts canary) |
| `lib-commons-java` | library · Java 17 + Maven | TBD | GitHub Packages (Maven) |
| `ms-products-gitflow` | backend-ms · Java 17 + Maven | TBD (el nombre es histórico) | AKS |
| `ms-orders-nodejs` | backend-ms · Node.js 24 + TypeScript (Fastify) | TBD | AKS |
| `ms-inventory-golang` | backend-ms · Go (net/http, binario estático) | TBD | AKS |
| `fn-notifications-python` | backend-fun · Python 3.12 (Azure Functions v2) | TBD | Function App (slot staging + swap) |
| `app-android` | mobile · Kotlin nativo (AGP 9) | TBD | Firebase App Distribution → Google Play |
| `app-ios` | mobile · Swift nativo (XcodeGen) | TBD | Firebase App Distribution → TestFlight → App Store |
| `app-react-native` | mobile · React Native (Expo SDK 54, prebuild) | TBD | Android + iOS (mismos canales) |
| `platform-workflows` | Orquestadores `workflow-{backend-ms-aks,backend-ms-ocp,backend-ms-appservice,backend-fun,mobile-android,mobile-ios,mobile-react-native,library}-*` + workflows por dominio + `shared-validation` + modelo Port | — | — |
| `platform-actions` | 88 composite actions por dominio (incluye `self-service/` y `domains/backend-ms|backend-fun|backend-api|mobile|library`) | — | — |
| `platform-selfservice` | Autoservicio por vertical y squad o team: equipos, miembros, repos (golden path + gobierno), acceso, archivado, reinicio y diagnóstico en AKS, reinicio de Functions, reporte de propiedad; acciones de Port. Solo callers: la lógica está en `platform-workflows/workflows-self-service-*.yml` | — | — |
| `platform-charts` | Chart `microservice-base` y umbrella charts de herramientas: Argo CD, Rollouts, Istio, Kyverno, Nexus, SonarQube, k6-operator, Litmus | — | — |
| `platform-gitops-aks` | GitOps de AKS que reconcilia Argo CD: `envs/<env>/<svc>` (versión desplegada), app-of-apps, AppProjects, namespaces y cuotas | — | AKS |
| `platform-terraform-modules` | Módulos de Terraform de Azure versionados (AKS, APIM, Key Vault, ACR, red, PostgreSQL, Service Bus…), con Terratest | — | — |
| `platform-infrastructure` | Infraestructura por ambiente con Terragrunt (`stacks/` × `environments/`) y su despliegue: plan en el PR, apply con aprobación `shared → dev → qa → prod`, políticas OPA, Checkov, Infracost y drift diario | — | Azure |
| `platform-runner-images` | Imágenes de los runners propios (ARC): `base`, `backend`, `mobile` e `infra`. Se instalan con `platform-charts/tools/arc-*` | — | ACR |
| `platform-testing-automation` | Karate (`@smoke`, `@regression`), k6, E2E móvil WebdriverIO + Appium en Kobiton | — | — |
| `platform-chaos-engineering` | Plantillas Litmus genéricas para APIs en AKS y experimentos móviles YAML (blackbox y whitebox) con su Chaos Policy Engine | — | — |
| `mobile-chaos-sdk` | Chaos SDK para builds de testing (Android Kotlin y Swift Package de iOS): fallos de red, API y almacenamiento activados por una política firmada, con kill switch | — | — |

`backend-api` no es un tipo de repo: son las actions de contrato (Spectral, oasdiff) y publicación en APIM que usan los microservicios y las funciones que exponen `api/openapi.yml`.

## Principios

- **Build una vez, en el runner.** Ningún `Dockerfile` compila: Java (el jar ejecutable, de Spring Boot o uber-jar, o `quarkus-app` de Quarkus, detectado solo en `target/extracted`), Node (`.dist` con dependencias de producción) y Go (binario estático) se construyen en `backend-ms-{aks|ocp}-build.yml` (pruebas y Sonar van aparte, en el PR, con `quality-backend-ms.yml`; en dev/release solo se empaqueta, igual que el zip de Functions y los binarios móviles); el Dockerfile solo copia sobre distroless no-root. Functions y móviles publican el zip / binario como asset del GitHub Release.
- **QA certifica el commit; prod compila ese tag** (microservicios y móvil). El tag final `vX.Y.Z` apunta al mismo commit del último `vX.Y.Z-rc.N` que pasó los gates. **Microservicios (AKS y OCP) compilan en prod**: el acceso está segmentado por ambiente y prod no puede traer la imagen de qa, así que `workflow-*-prod` compila el tag `vX.Y.Z`, publica la imagen en el ACR de prod (`ACR_LOGIN_SERVER_PROD`) con las credenciales de prod (`AZURE_CLIENT_ID_CI_PROD`, `AZURE_SUBSCRIPTION_ID_PROD`) y despliega esa imagen. Functions siguen promoviendo el zip del rc. **Móvil compila en prod**: la configuración y los secretos quedan dentro del binario, así que prod compila el mismo commit (tag certificado), con un `versionCode` nuevo y los secretos de prod (Vault / Key Vault), y reemplaza los binarios y `SHA256SUMS-<plataforma>` del Release final; el rollback de Android lee el `versionCode` y el `applicationId` de ese APK. El task de build de cada ambiente solo se valida contra la allowlist de DevSecOps.
- **Versión certificada = tag final.** El tag `vX.Y.Z` lo crea solo el **sign-off de QA** al final de `workflow-qa.yml` (gates en verde + aprobación del environment `release`). `workflow-prod.yml` (todas las familias, TBD) solo despliega esos tags y publica el Release (Latest) tras verificar prod.
- **Versiones desde `CHANGELOG.md`.** dev = `vX.Y.Z-dev.N` (sin tag git), qa = `vX.Y.Z-rc.N`, prod = `vX.Y.Z`; build number móvil secuencial: último tag `build/N` + 1 (apps ya publicadas: crear una vez el tag `build/<último publicado>`); lo consumen los builds que suben a Play o TestFlight (qa, prod y feat de iOS/React Native); al reservar se borran los `build/N` anteriores y queda solo el último.
- **Un job `validation` al inicio de todo pipeline.** Los callers usan `secrets: inherit`; `shared-validation.yml` valida etapa, evento y rama, resuelve ambiente destino, runner y versión (dev `-dev.N`, release `-rc.N`, prod: readiness de la versión certificada `vX.Y.Z`), lee las variables (Sonar, Nexus, ACR, AKS, Functions, APIM, Firebase) con valores por defecto, comprueba los secretos requeridos por familia, **valida al ejecutor** y que exista el **GitHub Environment** destino, y expone outputs para todos los jobs. Dentro de la plataforma los secretos se pasan **explícitos** a cada workflow de dominio.
- **Un job `build` con build, IaC e imagen.** En backend-ms un solo job compila, valida Helm por ambiente + Kyverno + Hadolint, construye la imagen runtime con el binario recién compilado (sin artifact intermedio), la escanea con Trivy y, en dev/release, la publica con SBOM y firma.
- **Ejecutor.** push: permiso de escritura en el repo (lo da el push). Manual (`workflow_dispatch`), prod y rollback: miembro de un equipo de la vertical dueña (custom property `cp_vertical` del repo → `<vertical>-dev`, `-dev-lt` o `-qa`), de `operator-glb` o del equipo de plataforma. Bots solo los de `PIPELINE_TRUSTED_BOTS` o el de la App de pipelines, y nunca en prod/rollback. `schedule` (nocturno) no tiene ejecutor humano.
- **Values de Helm por ambiente.** `helm/values-{dev,qa,prod}.yml`, uno completo por ambiente y sin `values.yaml` base (`service`, `health`, recursos, canary, `config` → ConfigMap, `secrets` → Azure Key Vault por CSI, `ingress` → host y paths) en el servicio; `platform-gitops-aks/envs/<env>` solo tiene `image.tag` y `platform.*` (dominio de ingress, Key Vault, HPA…).
- **Verificar en el PR, empaquetar en el pipeline.** Pruebas, Sonar, CodeQL/SCA y gitleaks corren en `workflow-<familia>-pr` (`backend-ms-aks` · `backend-ms-ocp` · `backend-fun` · `mobile-android` · `mobile-ios` · `mobile-react-native`): en cada PR (al día con la rama base), cada noche sobre la rama por defecto y a demanda. Los pipelines `dev` / `release` de todas las familias no las repiten.
- **PR barato cuando solo cambia CI.** `validation` clasifica el PR: si solo toca `.github/**` corren `validation` (con gitleaks y lint de workflows) y `pr-lint`; el `build` y el análisis completo corren solo si cambia la app (incluido `CHANGELOG.md`).

## Flujo por familia

| Etapa | backend-ms (AKS) | backend-fun (Functions) | mobile |
|---|---|---|---|
| PR | `validation` (ejecutor, gitleaks, lint CI) · `pr-lint` (título, rama origen, commits) · `build` (build+tests+Sonar → Helm dev/qa/prod + Kyverno → imagen + Trivy) · CodeQL · SCA · contrato OpenAPI | `validation` · `pr-lint` · ruff/pytest/pip-audit + Sonar · CodeQL · SCA · contrato | `validation` · `pr-lint` · tests + cobertura + Sonar · CodeQL · SCA · mobsfscan |
| nocturno / manual | `workflow-<familia>-pr` completo sobre la rama por defecto (o la elegida): tests + Sonar · CodeQL · SCA · gitleaks historial · IaC · imagen + Trivy | ídem | ídem |
| dev | `validation` (`-dev.N`, env `dev`) → `build` (runtime → Helm dev → imagen firmada) → GitOps dev (Argo CD) → verificación post-deploy → smoke → regresión → k6 (`smoke`) → Litmus · DAST ZAP (port-forward). k6, Litmus y DAST en dev son temporales, mientras no hay AKS de qa | `validation` → `build` (zip) → `func-<svc>-dev` → smoke → APIM dev → regresión | `validation` → `build-android` / `build-ios` (firmados + símbolos a Dynatrace) → Firebase App Distribution (testers internos) |
| release / qa | `validation` (`-rc.N`, env `qa` + `release`) → `build` (runtime → Helm qa/prod → imagen + SBOM + Cosign) en paralelo con los análisis del PR (`quality` y `security`) → tag rc (solo si build y análisis pasan) → qa (canary + AnalysisTemplate) → verificación post-deploy → smoke → regresión → k6 → Litmus → DAST → gates → **QA sign-off** (imagen `vX.Y.Z`, mismo digest + tag final pre-release) | `build` + `quality` + `security` → rc + zip en Release → `func-<svc>-qa` → regresión → k6 → DAST → gates → **QA sign-off** (tag final + mismo zip) | `build` + `quality` + `security` → rc → Firebase QA → E2E Kobiton (Android + iOS) → gates → **QA sign-off** (tag final + mismos binarios) |
| prod (`workflow-prod.yml`, `release-tag: vX.Y.Z`) | `validation` (vertical dueña u operación, readiness de `vX.Y.Z`) → `build` del tag (imagen en el ACR de prod) → aprobación `prod` → GitOps prod → canary → verificación post-deploy → smoke → Release Latest + Port | readiness → aprobación → slot `staging` → smoke → **swap** → Release Latest | readiness → aprobación → Google Play (rollout por fases) / App Store (phased release) → Release Latest |
| rollback | `validation` (vertical dueña u operación, motivo, env) → GitOps al tag anterior (default: SemVer menor) | swap inverso o redeploy del zip del Release | `halt` del rollout en Play / pausa del phased release en App Store |

TBD: `workflow-dev.yml` en merge a `main`, `workflow-qa.yml` en `release/X.Y.Z` (qa → gates → sign-off de QA → tag `vX.Y.Z`), `workflow-prod.yml` manual con ese tag, `workflow-rollback.yml`.
GitFlow ya no se soporta: todas las familias usan TBD.
Librerías: igual que TBD; `workflow-prod.yml` publica `X.Y.Z` en GitHub Packages.

## Más detalle

- [Propiedad: verticales, squads, teams y proyectos](/modelo/propiedad)
- [Custom properties del repo](/modelo/custom-properties)
- [Workflows de las apps y permisos](/modelo/workflows-apps)
- [Estructura de platform-actions](/modelo/estructura-actions)
