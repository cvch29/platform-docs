---
title: "Pruebas funcionales (Karate)"
sidebar_label: "Pruebas funcionales"
sidebar_position: 6.5
description: "Smoke y regresión con Karate: dónde viven las pruebas, la suite común por tecnología y qué hace fallar el job."
---

Después de cada despliegue, el pipeline prueba el servicio con llamadas HTTP reales (pruebas funcionales de API, caja negra). Las pruebas no están en el repo del servicio: viven en `platform-testing-automation` y las corre la action `testing-automation/karate-tests`.

Las pruebas de seguridad sobre el servicio desplegado (OWASP ZAP) están en [DAST](./dast.md).

## Smoke y regresión

| Etiqueta | Cuándo corre | Ambientes | Qué puede hacer |
|---|---|---|---|
| `@smoke` | Step *Smoke test* del job de deploy, después de *Deploy checks* | dev, qa y prod | Solo leer. Rápido (menos de 1 minuto) |
| `@regression` | Workflow `testing-backend-ms-regression` o `testing-backend-fun-regression`, después del deploy | dev y qa | Crear datos de prueba y borrarlos al terminar cada escenario. La action y `karate-config.js` la rechazan en prod |

Si una prueba falla, el job queda en rojo. No revierte la versión: el rollback automático solo lo hacen el análisis del canary o `helm rollback` cuando el deploy no termina.

## Qué carpetas se corren

Cada corrida junta dos fuentes de `src/test/resources/services/` de `platform-testing-automation`:

| Fuente | Carpeta | De dónde sale |
|---|---|---|
| **Suite común** | `common/<dominio>-<technology>` | El dominio sale del prefijo del repo (`ms-` → `backend-ms`, `fun-` → `backend-fun`…) y la technology de la custom property `cp_technology` |
| **Suites del servicio** | `<test-suite>`, separadas por coma | El input `test-suite` del orquestador. Vacío = la carpeta con el nombre del servicio |

Ejemplo con `ms-products-tbd` (prefijo `ms-`, `cp_technology: java`, `test-suite: ms-products,ms-products-tbd`):

```text
services/common/backend-ms-java   ← suite común
services/ms-products              ← suite compartida con ms-products
services/ms-products-tbd          ← lo propio del servicio
```

Con `@smoke` corren 2 escenarios de la común, 2 de `ms-products` y 3 de `ms-products-tbd`.

## Suite común por tecnología

La suite común da a todos los repos de un mismo dominio y technology un smoke mínimo, aunque el equipo todavía no haya escrito pruebas propias. Hoy existe una:

| Carpeta | Para | Escenarios `@smoke` |
|---|---|---|
| `common/backend-ms-java` | Microservicios Java (Spring Boot) | `GET /actuator/health/readiness` y `GET /actuator/health/liveness` responden 200 con `status == 'UP'` |

Reglas:

- **Solo `@smoke` y solo lectura.** La suite común corre en todos los ambientes, prod incluido.
- **Nada específico de un servicio.** Solo endpoints que todos los repos de ese dominio y technology exponen igual.
- **Las carpetas de los servicios no la repiten.** El health de Actuator ya está en la común: `ms-products/health.feature` solo valida el catálogo y el contrato OpenAPI.
- **Sin suite común para el dominio y la technology,** solo corren las carpetas del servicio y el log muestra un aviso, por ejemplo *No hay suite común para backend-fun-nodejs*.
- **Para desactivarla en un caso puntual,** la action acepta `common-suite: none`. Los orquestadores de apps no lo exponen.

### Agregar una suite común

1. Crea `src/test/resources/services/common/<dominio>-<technology>/` en `platform-testing-automation`, por ejemplo `common/backend-ms-nodejs`.
2. Agrega features con la etiqueta `@smoke` que solo lean y que sirvan a cualquier repo de ese tipo (health, versión, contrato).
3. Quita esos mismos escenarios de las carpetas de los servicios, para que no corran dos veces.
4. Publica el cambio. Los pipelines usan la rama o el tag de la variable `PLATFORM_TESTING_REF` (por defecto `main`).

## Qué hace fallar el job

| Situación | Resultado |
|---|---|
| Un escenario falla | El step *Smoke test* (o *Karate tests*) falla. El resumen del job lista los features con fallas y los reportes quedan como artifact por 14 días |
| La carpeta del servicio no existe, pero hay suite común | Corre solo la común y el log avisa: *No existe services/ms-x en platform-testing-automation: crea la carpeta con las pruebas @smoke del servicio* |
| Ni carpeta del servicio ni suite común | Falla antes de correr Maven: *No hay pruebas para correr* |
| Corrió pero no ejecutó ningún escenario con la etiqueta pedida | Falla: *No se ejecutó ningún escenario @smoke en services/…*. Pasa con un servicio que solo tiene la suite común y corre `@regression`, porque la común no tiene escenarios de regresión |
| El port-forward no responde en 60 s | Falla antes de correr Maven. El servicio no está accesible en el clúster: revisa *Deploy checks* |

Antes de esta regla, un servicio sin carpeta de pruebas pasaba el smoke en verde con 0 escenarios.

## Agregar las pruebas de un servicio nuevo

1. Crea `src/test/resources/services/<servicio>/` en `platform-testing-automation`.
2. Agrega al menos un feature `@smoke` de solo lectura con los endpoints principales del servicio. El health ya lo cubre la suite común, si existe para su tecnología.
3. Agrega features `@regression` que creen sus datos con `runId` y los borren en `configure afterScenario`, aunque el escenario falle a mitad.
4. Valida campos con `match ... contains`, no la respuesta exacta: un campo nuevo no debe romper el smoke.
5. Si el servicio comparte pruebas con otro, configura `test-suite` en su orquestador con las carpetas separadas por coma.

Relacionado: [Estrategia de despliegue](./despliegue.md#verificación-post-deploy), [Custom properties](../modelo/custom-properties).
