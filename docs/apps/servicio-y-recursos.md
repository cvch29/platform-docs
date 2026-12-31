---
title: "Servicio, imagen y recursos"
sidebar_label: "Servicio, imagen y recursos"
sidebar_position: 3
description: "service, image, resources y health: nombre, puerto, versión de la imagen, CPU y memoria, y probes."
---

Los cuatro bloques obligatorios del contrato. Sin ellos el schema rechaza el despliegue.

## service

```yaml
service:
  port: 8080
```

| Clave | Regla | Notas |
|---|---|---|
| `name` | No se escribe en los values: lo pone el pipeline | Es el `service-name` del caller (o el nombre del repo si no se pasa). Es el nombre del release, de la imagen y de todos los objetos: Rollout, Service, ServiceAccount, `<name>-config`, `<name>-secrets`, HPA, PDB. Si un values trae otro `service.name`, el pipeline falla antes de desplegar |
| `port` | 1 a 65535 | Puerto en el que escucha la aplicación dentro del contenedor. El Service expone el mismo puerto con nombre `http` |

Desde otro servicio del clúster se llama con `http://<service.name>.<namespace>.svc.cluster.local:<port>`.

## image

```yaml
image:
  tag: v1.4.2
```

La imagen final es `<platform.registry>/<service.name>:<image.tag>`, por ejemplo `acrcvch29.azurecr.io/ms-orders:v1.4.2`.

| Clave | Quién | Regla |
|---|---|---|
| `tag` | **El pipeline**, en el GitOps del ambiente | `vX.Y.Z-dev.N` o `vX.Y.Z-rc.N` en dev, `vX.Y.Z-rc.N` en qa, `vX.Y.Z` en prod. Nunca `latest` ni vacío |
| `name` | Solo ambientes efímeros de PR | Cuando `service.name` es `<name>-pr-<n>`, apunta a la imagen del servicio base. En cualquier otro caso el chart falla |

:::info No pongas `image.tag` en `helm/values-*.yml`

El pipeline escribe el tag en `platform-gitops-aks` en cada despliegue y esa capa gana. Un tag en el repo del servicio no tiene efecto y confunde.

:::

Kyverno, además, exige que la imagen venga del ACR corporativo y que esté firmada con Cosign y tenga SBOM atestado por el job `build` de `platform-workflows`. Una imagen construida a mano no arranca.

## resources

```yaml
resources:
  requests:
    cpu: 100m
    memory: 256Mi
  limits:
    cpu: 500m
    memory: 512Mi
```

`requests` y `limits` son obligatorios, cada uno con `cpu` y `memory` (los exige el schema y Kyverno).

| Valor por defecto | CPU | Memoria |
|---|---|---|
| `requests` | `100m` | `256Mi` |
| `limits` | `500m` | `512Mi` |

Cómo elegirlos:

- **`requests.cpu`** es la base del HPA: con el objetivo por defecto de 70 %, el HPA escala cuando el uso medio supera el 70 % del request. Un request muy bajo escala de más; uno muy alto no escala nunca.
- **`limits.memory`** es un corte duro: si el proceso lo supera, Kubernetes lo reinicia (`OOMKilled`). En Java, deja margen sobre el heap (`-XX:MaxRAMPercentage` alrededor de 75 %).
- Define `resources` en `values-<env>.yml`: prod suele necesitar más que dev.
- `cpu` acepta texto (`500m`, `"1"`) o número (`1`). `memory` siempre texto (`512Mi`, `1Gi`).

## health

```yaml
health:
  liveness: /actuator/health/liveness
  readiness: /actuator/health/readiness
  startupTimeoutSeconds: 90
  startupProbe:
    initialDelaySeconds: 15
    periodSeconds: 3
    timeoutSeconds: 2
  livenessProbe:
    initialDelaySeconds: 0
    failureThreshold: 3
```

El chart crea tres probes HTTP sobre el puerto `http`:

| Probe | Ruta | Para qué | Configuración |
|---|---|---|---|
| startup | `health.liveness` | Da tiempo a arrancar antes de activar liveness | `health.startupProbe.*` y `startupTimeoutSeconds` (por defecto 60, entre 10 y 600) |
| liveness | `health.liveness` | Reinicia el contenedor si deja de responder | `health.livenessProbe.*` |
| readiness | `health.readiness` | Saca el pod del balanceo mientras falle | `health.readinessProbe.*` |

Valores por defecto de los ajustes finos:

| Ajuste | startup | liveness | readiness | Rango |
|---|---|---|---|---|
| `initialDelaySeconds` | 0 | 0 | 0 | 0 a 600 |
| `periodSeconds` | 5 | 10 | 5 | 1 a 300 (startup: 1 a 60) |
| `timeoutSeconds` | 1 | 2 | 2 | 1 a 60 |
| `failureThreshold` | calculado | 3 | 3 | 1 a 30 |

En la startup probe, `failureThreshold` no se configura: el chart lo calcula como `startupTimeoutSeconds / periodSeconds`, redondeado hacia arriba. Así `startupTimeoutSeconds` sigue siendo el tope de arranque aunque cambies el período (90 s cada 3 s = 30 intentos). `initialDelaySeconds` se suma a ese tope.

Rutas por tecnología:

| Stack | liveness | readiness |
|---|---|---|
| Java · Spring Boot (actuator) | `/actuator/health/liveness` (por defecto) | `/actuator/health/readiness` (por defecto) |
| Node.js · Go | La ruta que exponga la app, por ejemplo `/health/live` | Por ejemplo `/health/ready` |

:::tip Arranque lento

Si la app tarda en arrancar, sube `startupTimeoutSeconds` en lugar de `livenessProbe.initialDelaySeconds`: la startup probe solo espera lo necesario, y después liveness reacciona rápido.

Si ves *Startup probe failed … connection refused* en los eventos de cada arranque, la app todavía no abrió el puerto en los primeros intentos. Es inofensivo mientras el pod llegue a Ready, pero ensucia los eventos y las alertas. Pon `startupProbe.initialDelaySeconds` cerca del tiempo de arranque normal (Spring Boot con JPA: 10 a 20 s) y un `periodSeconds` corto (2 o 3 s), para detectar el arranque apenas ocurre. `ms-products-tbd` usa 15 s, 3 s y `timeoutSeconds: 2`.

:::

Las rutas deben empezar con `/`, responder sin autenticación y no depender de servicios externos en liveness (si la base de datos cae, reiniciar el pod no lo arregla).
