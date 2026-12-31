---
title: "Exposición: Istio, NGINX e ingress"
sidebar_label: "Exposición"
sidebar_position: 5
description: "traffic e ingress: cómo se publica el servicio, rutas, rewrite, CORS y diferencias entre Istio y NGINX."
---

## traffic

```yaml
traffic:
  provider: istio
```

| `provider` | Qué crea | Cuándo usarlo |
|---|---|---|
| `istio` (por defecto) | DestinationRule y VirtualService. Sidecar de Istio en el pod, mTLS entre servicios | Opción estándar |
| `nginx` | Ingress de Application Routing de AKS (`webapprouting.kubernetes.azure.com`) | Servicios fuera de la malla |

| Función | Istio | NGINX |
|---|---|---|
| Canary con reparto de tráfico | Sí (subsets) | Sí (Service `-canary`) |
| Blue-green | Sí | Sí |
| `ingress.paths[].rewrite` | Sí | No: el chart falla |
| `ingress.cors` | Sí | No: el chart falla |
| mTLS entre servicios | Sí (`ISTIO_MUTUAL`) | No |
| Timeout y reintentos | `platform.istio.timeout` y `retries` | Los del controlador |

`traffic.host` es **legado**: solo se usa si el servicio no tiene `ingress.enabled`. Usa `ingress.host`.

## ingress

Sin `ingress`, el servicio solo es accesible dentro del clúster. Para publicarlo:

```yaml
ingress:
  enabled: true
  host: ms-orders.dev.mi-dominio.internal
  paths:
    - path: /orders
    - path: /actuator/health
      pathType: Exact
```

| Clave | Regla | Por defecto |
|---|---|---|
| `enabled` | `true` publica el servicio | — |
| `host` | Obligatorio con `enabled: true`. Hostname DNS válido; si el servicio tiene `platform.ingress.domain`, debe terminar en ese dominio | — |
| `paths[].path` | Empieza con `/` | Sin `paths`: todo (`/`, `Prefix`) |
| `paths[].pathType` | `Prefix` o `Exact` | `Prefix` |
| `paths[].rewrite` | Solo Istio | — |

Dominios de ejemplo (`platform.ingress.domain`, opcional, en el `values.yml` del servicio en GitOps):

| Ambiente | Dominio | Ejemplo de `host` |
|---|---|---|
| dev | `dev.mi-dominio.internal` | `ms-orders.dev.mi-dominio.internal` |
| prod | `mi-dominio.internal` | `ms-orders.mi-dominio.internal` |

El dominio no está fijo en el chart ni en el ambiente: un ambiente puede tener varios dominios, así que cada servicio define el suyo en `envs/<env>/<servicio>/values.yml` de GitOps. Si lo deja vacío, el chart no restringe el dominio. El `host` tiene que ser un hostname DNS válido: minúsculas, números, guiones y puntos. El guion bajo (`_`) no se acepta, así que no uses el nombre del repo si lo tiene.

Varios servicios pueden compartir un host y separarse por `paths`. Por ejemplo, con `platform.ingress.domain: domibco.com.pe`:

```yaml
ingress:
  enabled: true
  host: nginxhomebankingdev.domibco.com.pe
  paths:
    - path: /movimientos-pasivos
```

:::warning `enabled` es la llave

El chart solo mira `ingress.host` si existe `ingress.enabled`. Un bloque `ingress: { host: ... }` sin `enabled` se ignora y se usa `traffic.host`. Pon siempre `enabled: true`.

:::

### rewrite (solo Istio)

```yaml
ingress:
  enabled: true
  host: ms-products.dev.mi-dominio.internal
  paths:
    - path: /products
      rewrite: /api/v1/products
```

Una petición a `https://ms-products.dev.mi-dominio.internal/products/42` llega al servicio como `/api/v1/products/42`. El tráfico interno (malla) no pasa por el rewrite.

### CORS (solo Istio)

```yaml
ingress:
  enabled: true
  host: ms-products.dev.mi-dominio.internal
  cors:
    allowOrigins: [https://app.dev.mi-dominio.internal]
    allowMethods: [GET, POST, OPTIONS]
    allowHeaders: [Authorization, Content-Type]
    exposeHeaders: [X-Request-Id]
    maxAge: 1h
    allowCredentials: false
```

| Clave | Regla |
|---|---|
| `allowOrigins` | Obligatorio. `https://host[:puerto]`, `http://…` o `*` |
| `allowMethods` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `HEAD` |
| `allowHeaders`, `exposeHeaders` | Nombres de cabecera |
| `maxAge` | `30s`, `10m`, `1h` |
| `allowCredentials` | Por defecto `false`. Con `true`, `allowOrigins` no puede incluir `*` |

La política CORS se aplica solo en el gateway (tráfico externo).

## Qué crea con Istio

- **DestinationRule**: mTLS `ISTIO_MUTUAL`, pool de conexiones (1000 peticiones HTTP/2 simultáneas, 100 por conexión) y outlier detection (expulsa un pod tras 5 errores 5xx seguidos, 30 s). Con canary, subsets `stable` y `canary`.
- **VirtualService**: host interno `<servicio>.<namespace>.svc.cluster.local` y, si hay `ingress`, el host público por el gateway `platform.istio.gateway` (`istio-ingress/internal-gateway`). Timeout `platform.istio.timeout` (10 s) y `platform.istio.retries` (2) reintentos de 3 s ante `gateway-error`, `connect-failure` y `refused-stream`.

## Qué crea con NGINX

- **Ingress** con clase `platform.nginx.ingressClassName`, TLS con el secret `platform.nginx.tlsSecretName` (wildcard del dominio) y una regla por cada `paths[]`.
- Con canary, un Service extra `<servicio>-canary` que Argo Rollouts usa para repartir el tráfico.
