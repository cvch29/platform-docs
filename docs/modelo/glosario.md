---
title: "Glosario"
sidebar_label: "Glosario"
sidebar_position: 8
---

| Término | Significado |
|---|---|
| **Unidad** | Dueño de primer nivel de un repo: tribu de negocio (`canales-digitales`, `canales-tradicionales`) o el CoE de ingeniería (`coe-ingenieria`). Custom property `unidad` |
| **Equipo** | Dueño de segundo nivel: squad de una tribu o equipo del CoE. Custom property `equipo` |
| **Proyecto** | Iniciativa temporal, solo informativa. Custom property `proyecto` |
| **Tipo de unidad** | `tribu` o `coe`, en `catalog/unidades.json` |
| **Código de unidad** | Nombre corto de 2 a 5 letras que va en el nombre del Key Vault (`cdig`, `ctra`, `coe`) |
| **Dominio** | Tipo de componente: `backend-ms`, `backend-fun`, `backend-api`, `mobile`, `library`, `infra`. Coincide con las carpetas `domains/` de `platform-actions` |
| **Stack** | Tecnología del componente dentro de su dominio (`java`, `android`, `python`…) |
| **Branching** | Estrategia de ramas: `tbd` (trunk-based, rama `main`) o `gitflow` (`develop` + `release/*` + `hotfix/*`) |
| **Orquestador** | Workflow reutilizable `workflow-<dominio>-<tipo>` de `platform-workflows` al que llama cada app |
| **Caller** | Workflow corto del repo de la app que llama al orquestador |
| **shared-validation** | Primer job de todo orquestador: lee las custom properties, valida contexto, actor, configuración y secretos, y entrega outputs al resto |
| **Equipos por rol** | `<unidad>-dev`, `<unidad>-dev-lt`, `<unidad>-qa`; sin equipos por squad |
| **Equipos globales** | `devsecops-glb` (plataforma), `security-glb` (seguridad), `operator-glb` (operación) |
| **release-approval** | Environment del sign-off de QA; crea el tag final `vX.Y.Z` |
| **prod-approval** | Environment de la aprobación de prod y rollback |
| **rc** | Release candidate `vX.Y.Z-rc.N`, lo que se prueba en qa |
| **Identidad de GitHub** | Managed identity `id-gh-<unidad>-<equipo>-<dominio>[-<stack>]-<env>` con la que los pipelines entran a Azure |
| **Subject OIDC** | Texto que GitHub pone en el token y Azure compara con la federated credential: `repository_owner_id:…:repo_property_unidad:…:environment:<env>` |
| **AZURE_GH_IDENTITIES** | Variable de organización con el client ID y el Key Vault de cada identidad, por `<unidad>/<equipo>/<dominio>/<stack>/<env>` |
| **Catálogo** | Archivos de `platform-infrastructure/catalog/` (`unidades.json`, `dominios.json`, `github.json`) que definen lo que se puede pedir |
| **Registro** | `environments/<env>/tribus/registro.json`: identidades pedidas en cada ambiente |
| **Self-service** | Workflows de `platform-selfservice` que ejecutan las operaciones que piden los equipos |
| **Generador** | `platform-workflows/scripts/generate-orchestrators.py`: produce los `workflow-*.yml`; no se editan a mano |
