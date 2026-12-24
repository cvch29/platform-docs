---
title: "Config y secretos"
sidebar_label: "Config y secretos"
sidebar_position: 4
description: "Variables de entorno con config (ConfigMap) y secretos de Azure Key Vault con secrets (CSI driver)."
---

Dos formas de pasar variables de entorno a la aplicación: `config` para lo que no es sensible y `secrets` para lo que sí.

| | `config` | `secrets` |
|---|---|---|
| Dónde vive el valor | En el repo del servicio (`helm/values-<env>.yaml`) | En el Azure Key Vault del ambiente |
| Objeto que crea | ConfigMap `<service.name>-config` | SecretProviderClass + Secret `<service.name>-secrets` |
| Cómo llega al contenedor | `envFrom` (todas las claves) | `env` con `secretKeyRef`, una por secreto |
| Reinicia los pods al cambiar | Sí (checksum) | Sí, si cambia la lista. Un cambio de valor en Key Vault no |

## config

```yaml
config:
  APP_ENV: prod
  SPRING_PROFILES_ACTIVE: prod
  HTTP_TIMEOUT_MS: 3000
  FEATURE_X_ENABLED: true
```

Reglas:

- Nombres en mayúsculas con guion bajo: `^[A-Z][A-Z0-9_]{0,99}$`.
- Valores texto, número o booleano. Todos llegan como texto (`3000` → `"3000"`, `true` → `"true"`).
- **Prohibido** cualquier nombre que contenga `PASSWORD`, `PASSWD`, `SECRET`, `TOKEN`, `CREDENTIAL`, `PRIVATE_KEY`, `API_KEY` o `CONNECTION_STRING`: el schema lo rechaza. Esos van en `secrets`.
- Un nombre no puede estar a la vez en `config` y en `secrets`.

Como `config` es un mapa, `values-prod.yaml` puede agregar o cambiar claves sobre las de `values.yaml` sin repetir todas.

## secrets

```yaml
secrets:
  - env: DB_PASSWORD
    keyVaultSecret: db-password
  - env: MTLS_CA
    keyVaultSecret: mtls-ca
    prefix: shared
```

Cada elemento conecta una variable de entorno con un secreto de Key Vault:

| Clave | Regla |
|---|---|
| `env` | Nombre de la variable: `^[A-Z][A-Z0-9_]{0,99}$` |
| `keyVaultSecret` | Nombre del secreto en Key Vault sin prefijo: letras, números y guiones, hasta 127 caracteres |
| `prefix` | Opcional. Ver tabla de prefijos |

### Cómo funciona

```mermaid
flowchart LR
  KV[("Azure Key Vault<br/>del ambiente")] -->|workload identity| CSI["CSI driver<br/>SecretProviderClass"]
  CSI -->|monta /mnt/secrets-store| POD["Pod"]
  CSI -->|sincroniza| SEC["Secret<br/>#60;servicio#62;-secrets"]
  SEC -->|secretKeyRef| ENV["Variables de entorno"]
  ENV --> POD
```

1. El ServiceAccount del servicio lleva la anotación `azure.workload.identity/client-id` con `platform.keyVault.clientId`, y el pod la etiqueta `azure.workload.identity/use: "true"`.
2. El CSI driver lee los secretos de `platform.keyVault.name` con esa identidad y los monta en `/mnt/secrets-store`.
3. Los copia a un Secret de Kubernetes `<service.name>-secrets`, del que salen las variables de entorno.

Requisitos que pone DevSecOps en el GitOps del ambiente: `platform.keyVault.name`, `tenantId` y `clientId`. Sin ellos el chart falla con *secrets requiere platform.keyVault.name, tenantId y clientId*.

### Prefijos

El nombre real del secreto en Key Vault se arma así:

| `prefix` en el secreto | `platform.keyVault.prefix` | Nombre buscado en Key Vault |
|---|---|---|
| No se indica | vacío | `db-password` |
| No se indica | `ms-orders` | `ms-orders--db-password` |
| `shared` | cualquiera | `shared--db-password` |
| `""` (vacío explícito) | cualquiera | `db-password` |

El prefijo permite que varios servicios compartan un Key Vault sin chocar (`ms-orders--db-password`, `ms-products--db-password`) y que un secreto común use otro prefijo (`shared--mtls-ca`).

### Buenas prácticas

- El secreto debe existir en el Key Vault **de cada ambiente** con el nombre final. Si falta, el pod queda en `ContainerCreating` con un error de montaje del CSI.
- Define `secrets` en `values-<env>.yaml` si cambian por ambiente. Recuerda que la lista de un archivo reemplaza a la del anterior.
- Al cambiar el valor de un secreto en Key Vault, los pods no se enteran solos: haz un nuevo despliegue o reinicia el Rollout.
- No imprimas las variables en logs. La plataforma no puede ocultarlas una vez dentro de la aplicación.
