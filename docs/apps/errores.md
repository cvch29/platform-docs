---
title: "Errores y validaciones"
sidebar_label: "Errores y validaciones"
sidebar_position: 10
description: "Mensajes de error del chart, del schema y de Kyverno, y problemas frecuentes en ejecución."
---

Los values se validan en tres momentos:

| Momento | Quién valida | Dónde se ve |
|---|---|---|
| PR y build | `helm lint` / `helm template` contra `values.schema.json` y las plantillas, más Kyverno CLI | Job `build` del pipeline |
| Sync de Argo CD | El mismo render del chart | Application en `Unknown` o `SyncFailed` con el mensaje |
| Admisión en el clúster | Kyverno | Evento del Rollout o ReplicaSet; pods que no se crean |

## Errores del pipeline

| Mensaje | Causa | Solución |
|---|---|---|
| `helm/<archivo> no está permitido: helm/ solo admite values-dev.yml, values-qa.yml y values-prod.yml` | Un archivo distinto en `helm/`: `values.yaml` común, extensión `.yaml`, otro ambiente o subcarpeta | Seguir [Migrar los values de un repo al formato nuevo](./index.mdx#migrar-los-values-de-un-repo-al-formato-nuevo) |
| `helm/<archivo> es un enlace simbólico: en helm/ solo van archivos` | Un enlace en `helm/` | Reemplazarlo por el archivo real |
| `Renombra <archivo>.yaml a <archivo>.yml: en helm/, api/, apim/ y e2e/ plataforma solo acepta .yml` | Job `validation`: hay un `.yaml` en una de esas carpetas, que plataforma no leería | Renombrar el archivo a `.yml` (por ejemplo `api/openapi.yml`, `e2e/e2e.yml`) y las rutas que lo nombran, como `openapi-path` en los workflows del repo |
| `Falta helm/values-<env>.yml (values del servicio por ambiente)` | Falta el archivo de un ambiente que el job renderiza (PR: dev, qa y prod) | Crear el archivo completo de ese ambiente |
| `No hay Maven: agrega el Maven Wrapper al repo (mvnw y .mvn/wrapper/maven-wrapper.properties …) o instala mvn en el runner` | El repo no tiene el wrapper completo y el runner no tiene `mvn` | Versionar el wrapper completo: [Build Java con Maven Wrapper](./build-java.md) |
| `COPY … target/extracted/…: not found` en *Build and push image* (contexto de pocos bytes) o el aviso `.dockerignore excluye target/extracted/` | El `.dockerignore` del repo (el que genera Quarkus empieza con `*` y solo deja pasar `target/quarkus-app/`) excluye la carpeta que copia el Dockerfile. `container-build` la vuelve a incluir en el job y avisa | Agregar al final del `.dockerignore` `!target/extracted/` y `!target/extracted/**` (Node y Go: `!.dist/` y `!.dist/**`) |

## Errores del chart

| Mensaje | Causa | Solución |
|---|---|---|
| `service.name es obligatorio` o `/service/name` no cumple el patrón | Se renderizó el chart sin el nombre que inyecta el pipeline | El pipeline lo pone desde `service-name` (o el nombre del repo): no lo definas en los values |
| `service.name '<a>' no coincide con el servicio '<b>'` | Un values trae un `service.name` distinto del `service-name` del caller | Quita `service.name` de `helm/values-<env>.yml` (y del `values.yml` de GitOps) |
| `image.tag es obligatorio` | El GitOps del ambiente no tiene tag | Lo escribe el pipeline: revisar el job de GitOps |
| `image.tag no puede ser latest` | Tag `latest` | Usar el tag versionado |
| `image.name "x" solo se admite en ambientes efímeros` | `image.name` en un servicio normal | Quitar `image.name` |
| `ingress.host es obligatorio con ingress.enabled: true` | Falta el host | Agregar `ingress.host` |
| `ingress.host "x" debe ser <nombre>.<dominio>` | El host no termina en `platform.ingress.domain` o tiene más de un nivel | Usar `mi-servicio.dev.mi-dominio.internal` en dev |
| `ingress.paths[].rewrite e ingress.cors solo están soportados con traffic.provider: istio` | Rewrite o CORS con NGINX | Cambiar a Istio o quitarlos |
| `ingress.cors.allowOrigins es obligatorio` | `cors` sin orígenes | Agregar `allowOrigins` |
| `allowOrigins "*" no se permite con allowCredentials: true` | Combinación insegura | Listar los orígenes |
| `variable X repetida en config/secrets` | Mismo nombre en los dos bloques | Dejarla solo en uno |
| Pod en `ContainerCreating`, `FailedMount` con *403 ForbiddenByConnection* | El firewall del Key Vault no acepta la red del AKS (sin private endpoint o IP no permitida) | Pedir a DevSecOps el private endpoint o la regla de red ([Red del Key Vault](../laboratorios/sandbox-build-deploy.md#red-del-key-vault)) |
| `secrets con driver kv requieren platform.keyVault.name, tenantId y clientId en platform-gitops-aks/envs/<env>/<servicio>/values.yml` | El servicio declara `secrets` y su `values.yml` de GitOps no tiene `platform.keyVault` | Pedirlo a DevSecOps para `envs/<env>/<servicio>/values.yml` ([Key Vault por servicio](./config-y-secretos.md#key-vault-por-servicio)) |
| `secrets con driver hv requieren platform.vault.address y roleName en platform-gitops-aks/envs/<env>/_platform.yml` | El servicio declara secretos `hv` y el ambiente no tiene `platform.vault` | Pedirlo a DevSecOps ([HashiCorp Vault](./config-y-secretos.md#hashicorp-vault)) |
| `platform.keyVault.prefix "x" inválido` | Prefijo con caracteres no permitidos | Letras, números y guiones; niveles con `--` |
| `platform.autoscaling.minReplicas > maxReplicas` | HPA mal configurado | Corregir en el GitOps |
| `platform.analysis.dynatrace.url debe ser https` | URL de Dynatrace sin https | Corregir en el GitOps |

## Errores del schema

Helm los muestra como `values don't meet the specifications of the schema(s)`, seguido de la clave:

| Ejemplo | Causa |
|---|---|
| `service-name inválido` | El `service-name` del caller (o el nombre del repo) tiene mayúsculas, guion bajo o largo fuera de 3 a 42: pasa `service-name` en el caller |
| `image.tag: Does not match pattern` | Tag sin `v` o con formato no admitido |
| `config: Additional property DB_PASSWORD is not allowed` / `property name … must not be valid` | Nombre sensible en `config` |
| `Additional property X is not allowed` | Clave desconocida (por ejemplo, un error de tipeo como `resource` en lugar de `resources`) |
| `rollout.steps.0: Must have at most 1 properties` | `setWeight` y `pause` en el mismo paso |
| `traffic.provider: must be one of the following` | Valor distinto de `istio` o `nginx` |

## Errores de Kyverno

| Mensaje | Causa |
|---|---|
| `Las imágenes deben venir del ACR corporativo` | Imagen de otro registro |
| `Imagen sin firma Cosign keyless del job build de platform-workflows` | Imagen construida fuera del pipeline |
| `Etiquetas estándar requeridas` | Falta `platform.team` en el GitOps |
| `maxReplicas no puede superar 10` | `platform.autoscaling.maxReplicas` mayor que 10 |
| `El objetivo de CPU … debe estar entre 50 y 90 %` | `targetCPUUtilizationPercentage` fuera de rango |

## Problemas frecuentes en ejecución

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| `CrashLoopBackOff` con error de escritura (`Read-only file system`) | La app escribe fuera de `/tmp` | Configurar la app para usar `/tmp` |
| `OOMKilled` | `limits.memory` bajo o heap de JVM muy grande | Subir el límite o ajustar `MaxRAMPercentage` |
| Pod reiniciado durante el arranque | Arranque más lento que `startupTimeoutSeconds` | Subir `startupTimeoutSeconds` |
| Pod `Running` pero `0/1 Ready` | Falla `health.readiness` | Probar la ruta y que no requiera autenticación |
| `ContainerCreating` con error del CSI | Secreto inexistente en Key Vault o identidad sin permiso | Nombre final con prefijo y permisos de la identidad |
| Rollout `Degraded` tras abortar | El análisis falló (5xx o latencia) | Pestaña Rollout en Argo CD y métricas de la versión nueva |
| Timeouts al llamar a otro namespace o a una base de datos | La NetworkPolicy restringe la salida | Pedir a DevSecOps la regla en `platform.networkPolicy.egress` (CIDR y puertos o namespace) |
| `admission webhook "validate.nginx.ingress.kubernetes.io" denied the request: host "…" and path "…" is already defined in ingress <ns>/<otro>` | Otro Ingress (ej. la app que se está migrando) ya publica el mismo host y path en ese NGINX. Helm revierte el release | Desplegar sin `platform.nginx.ingressClassName` de ese NGINX hasta el corte; en el corte, quitar el Ingress antiguo y desplegar el nuevo en seguida |
| `404` desde el gateway | Ruta no declarada en `ingress.paths` o host distinto | `paths` y `host` |
| El build falla al restaurar dependencias, o usa versiones que ya no están en el lockfile | Caché de GitHub Actions corrupta o desactualizada | Self-service [`github-actions-cache-clean`](../repos/platform-selfservice/index.md#limpiar-la-caché-de-github-actions), primero con `dry-run`, filtrando por `key-prefix` y `ref` |
