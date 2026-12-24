---
title: "Controles: quién puede obtener el token"
sidebar_label: "Controles del token"
sidebar_position: 8
---

GitHub ejecuta un workflow desde la rama donde ocurre el evento, no solo desde `main`:

| Disparador | De dónde lee GitHub el workflow |
|---|---|
| `push` | Del commit subido, en cualquier rama que cumpla el filtro `branches:` |
| `pull_request` | Del commit de merge del PR (la rama del PR) |
| `workflow_dispatch` | De la rama elegida al ejecutarlo; el botón solo aparece si el workflow existe en la rama por defecto |
| `schedule` | Solo de la rama por defecto |

Consecuencia: **cualquier persona con escritura en un repo puede subir una rama con un workflow propio y pedir un token OIDC**. Si ese job usa un environment sin restricciones, el token sale con `environment:<nombre>` y coincide con las federated credentials de ese environment. Con el modelo por tribu el alcance crece: cualquier repo de la tribu podría hacerlo. Se comprobó en el laboratorio: el workflow `oidc-lab` corrió y obtuvo la identidad desde la rama `oidc-lab`, porque `lab-dev` no tiene reglas.

Controles, de más débil a más fuerte (se combinan):

| Control | Qué impide | Dónde |
|---|---|---|
| Environment con **Deployment branches and tags** (ej. `dev` solo `main`, `qa` solo `release/**`, `prod` solo tags `v*`) | Que un job de otra rama use el environment: no recibe sus secrets ni un token con `environment:<nombre>` | Settings → Environments del repo (o self-service `github-repo-environments`) |
| **Required reviewers** en el environment | Que un job use el environment sin aprobación | Ídem; obligatorio en prod |
| **Rulesets / CODEOWNERS** sobre `.github/workflows/**` | Que se cambien los workflows de `main` sin revisión de plataforma | Rulesets de la organización |
| **`job_workflow_ref` en el `sub`** (opción E) | Que un workflow propio del repo obtenga la identidad, aunque use el environment correcto: solo coincide el token pedido por un workflow reutilizable concreto de `platform-workflows` en una referencia concreta (`@refs/heads/main` o un tag) | Plantilla de subject + federated credential |

Recomendación para el modelo por tribu: environments con ramas permitidas y reviewers en prod, rulesets sobre los workflows y `job_workflow_ref` en el `sub`. Con las tres capas, el token que da acceso solo se obtiene desde un workflow central aprobado, en una rama aprobada y, en prod, con aprobación humana.

Pruebas: [laboratorio, sección 10.11](../laboratorios/saveio-controles.md).
