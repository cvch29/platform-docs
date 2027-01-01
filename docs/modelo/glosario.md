---
title: "Glosario"
sidebar_label: "Glosario"
sidebar_position: 8
---

| Término | Significado |
|---|---|
| **Vertical** | Dueño de primer nivel de un repo: tribu de negocio (`tribu-canales-digitales`, `tribu-datos`…) o CoE (`coe-ing-ia`, `coe-cloud`). Custom property `cp_vertical` |
| **Squad / Team** | Dueño de segundo nivel, excluyentes: squad de una tribu (`cp_squad`) o team de un CoE o transversal (`cp_team`) |
| **Tipo de vertical** | `tribu` o `coe`, según el prefijo del nombre de la vertical |
| **Código de vertical** | Nombre corto de 2 a 5 letras que va en el nombre del Key Vault (`cdig`, `ctra`, `coecl`), en `catalog/verticales.json` |
| **Dominio** | Tipo de componente, derivado del prefijo del repo: `ms-`/`mic-`/`ncd-mic-` → `backend-ms`, `fun-`/`fn-` → `backend-fun`, `api-` → `backend-api`, `app-` → `mobile`, `lib-` → `library`, `db-` → `database`. Coincide con las carpetas `domains/` de `platform-actions` |
| **Technology** | Tecnología del componente dentro de su dominio (`java`, `android`, `openapi`…). Custom property `cp_technology`; los pipelines la llaman stack |
| **Branching** | Estrategia de ramas: Trunk-Based Development (`main` + `release/X.Y.Z`). GitFlow ya no se soporta |
| **Orquestador** | Workflow reutilizable `workflow-<dominio>-<tipo>` de `platform-workflows` al que llama cada app |
| **Caller** | Workflow corto del repo de la app que llama al orquestador |
| **shared-validation** | Primer job de todo orquestador: lee las custom properties, valida contexto, actor, configuración y secretos, y entrega outputs al resto |
| **Equipos por rol** | `<vertical>-dev`, `<vertical>-dev-lt`, `<vertical>-qa`; sin equipos por squad |
| **Equipos globales** | `devsecops-glb` (plataforma), `security-glb` (seguridad), `operator-glb` (operación) |
| **release-approval** | Environment del sign-off de QA; crea el tag final `vX.Y.Z` |
| **security-approval** | Environment del release gate: `security-glb` acepta los hallazgos de SAST o SCA antes del sign-off de QA |
| **Security gates** | Job del release que corre en paralelo a las pruebas de qa: resume SAST, SCA y Sonar, y pide la aprobación de `security-glb` solo si SAST o SCA dejaron hallazgos |
| **Release gate** | Último job del release: sign-off de QA (acepta también el Quality Gate de Sonar) después de los gates de qa y de Security gates; crea el tag final |
| **prod-approval** | Environment de la aprobación de prod y rollback |
| **rc** | Release candidate `vX.Y.Z-rc.N`, lo que se prueba en qa |
| **Identidad de GitHub** | Managed identity `id-gh-<vertical>-<squad o team>-<technology>-<env>` con la que los pipelines entran a Azure |
| **Subject OIDC** | Texto que GitHub pone en el token y Azure compara con la federated credential: `repository_owner_id:…:repo_property_cp_vertical:…:repo_property_cp_squad|cp_team:…:repo_property_cp_technology:…:environment:<env>` |
| **AZURE_GH_IDENTITIES** | Variable de organización con el client ID y el Key Vault de cada identidad, por `<vertical>/<squad o team>/<technology>/<env>` |
| **Catálogo** | Archivos de `platform-infrastructure/catalog/` (`verticales.json`, `tecnologias.json`, `github.json`) que definen lo que se puede pedir |
| **Registro** | `environments/<env>/tribus/registro.json`: identidades pedidas en cada ambiente |
| **Self-service** | Workflows de `platform-selfservice` que ejecutan las operaciones que piden los equipos |
| **Generador** | `platform-workflows/scripts/generate-orchestrators.py`: produce los `workflow-*.yml`; no se editan a mano |
