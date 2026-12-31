---
title: "Pruebas funcionales (Karate y Newman)"
sidebar_label: "Pruebas funcionales"
sidebar_position: 6.5
description: "Smoke y regresión con Karate, la colección de Postman del equipo con Newman, la suite común por tecnología y qué hace fallar el job."
---

Después de cada despliegue, el pipeline prueba el servicio con llamadas HTTP reales (pruebas funcionales de API, caja negra). Las pruebas no están en el repo del servicio: viven en `platform-testing-automation` y las corre la action `testing-automation/karate-tests`. Además, cada equipo puede sumar su propia colección de Postman en el repo del servicio: ver [Colección de Postman del equipo](#colección-de-postman-del-equipo-newman).

Las pruebas de seguridad sobre el servicio desplegado (OWASP ZAP) están en [DAST](./dast.md), y las de carga y caos en [Carga y caos](./carga-y-caos.md).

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
| **Suite común** (una sola) | `common/<dominio>-<technology>-quarkus`, `common/<dominio>-<technology>` o `common/<dominio>` | El dominio sale del prefijo del repo (`ms-` → `backend-ms`, `fun-` → `backend-fun`…), la technology de la custom property `cp_technology` y el framework del perfil del servicio. Ver [Cómo se elige la suite común](#cómo-se-elige-la-suite-común) |
| **Suites del servicio** | `<test-suite>`, separadas por coma | El input `test-suite` del orquestador. Vacío = la carpeta con el nombre del servicio |

Ejemplo con `ms-products-tbd` (prefijo `ms-`, `cp_technology: java`, `test-suite: ms-products,ms-products-tbd`):

```text
services/common/backend-ms-java   ← suite común
services/ms-products              ← suite compartida con ms-products
services/ms-products-tbd          ← lo propio del servicio
```

Con `@smoke` corren 2 escenarios de la común, 2 de `ms-products` y 3 de `ms-products-tbd`.

## Suites comunes

La suite común da a todos los repos un smoke mínimo, aunque el equipo todavía no haya escrito pruebas propias. Hay tres:

| Carpeta | Para | Escenarios `@smoke` |
|---|---|---|
| `common/backend-ms-java` | Microservicios Java con Spring Boot | Readiness y liveness del perfil (por defecto `/actuator/health/readiness` y `/actuator/health/liveness`) responden 200 con `status == 'UP'` |
| `common/backend-ms-java-quarkus` | Microservicios Java con Quarkus (SmallRye Health) | Readiness y liveness del perfil (por defecto `/q/health/ready` y `/q/health/live`) responden 200 con `status == 'UP'` |
| `common/backend-ms` | Cualquier otro microservicio (Node.js, Go, Java con rutas propias) | Las rutas de readiness y liveness del perfil del servicio responden 200. Si no hay ruta de liveness, ese escenario se salta |

### Cómo se elige la suite común

Corre **una sola** suite común por servicio. La elige el **perfil del servicio**, que calcula el job `validation` desde el código del repo (no desde el clúster):

| Perfil | Suite común | Rutas que usa |
|---|---|---|
| `framework: quarkus` | `common/<dominio>-<technology>-quarkus` (por ejemplo `backend-ms-java-quarkus`) | `readiness-path` y `liveness-path` del perfil: `/q/health/ready` y `/q/health/live`, o las que fije `application.properties` |
| `framework: spring` | `common/<dominio>-<technology>` (por ejemplo `backend-ms-java`) | `/actuator/health/readiness` y `/actuator/health/liveness`, o las del perfil si cambian `context-path` o `management` |
| `node`, `go` u otro | `common/<dominio>-<technology>` si existe y la technology no es `java`; si no, la genérica `common/<dominio>` | `readiness-path` y `liveness-path` del perfil (convención `/health/readiness` y `/health/liveness`) |
| Sin perfil (Functions, o con URL) | `common/<dominio>-<technology>` si existe | Las que trae esa suite |

El perfil lee `quarkus.http.root-path`, `quarkus.smallrye-health.*`, `server.servlet.context-path`, `management.endpoints.web.*` y similares de `src/main/resources/application.properties` o `.yml`. Por ejemplo, un Quarkus con `quarkus.smallrye-health.root-path=/bff-app/v1/health` prueba `/bff-app/v1/health/ready` y `/bff-app/v1/health/live`. El summary de `validation` muestra el perfil, y el log de Karate la suite elegida, por ejemplo *Suite común: services/common/backend-ms-java-quarkus*.

El servicio no necesita configurar nada. El chart debe usar las mismas rutas en sus probes (`health.readiness` y `health.liveness`), porque Kubernetes también las necesita.

Reglas:

- **Solo `@smoke` y solo lectura.** La suite común corre en todos los ambientes, prod incluido.
- **Sin aserciones de tiempo (`responseTime`).** El smoke corre justo después del deploy, con la JVM en frío y a través del port-forward: la primera llamada puede tardar segundos aunque el servicio esté bien. La latencia la mide k6 con sus thresholds.
- **Nada específico de un servicio.** Solo endpoints que todos los repos de ese tipo exponen igual.
- **Las carpetas de los servicios no la repiten.** El health ya está en la común: `ms-products/health.feature` solo valida el catálogo y el contrato OpenAPI. `ms-orders` y `ms-inventory` solo validan su listado.
- **Sin suite común que aplique,** solo corren las carpetas del servicio y el log muestra un aviso, por ejemplo *No hay suite común para backend-fun-python*.
- **Para desactivarla en un caso puntual,** la action acepta `common-suite: none`. Los orquestadores de apps no lo exponen.

### Agregar una suite común

1. Crea `src/test/resources/services/common/<dominio>-<technology>/` en `platform-testing-automation`, por ejemplo `common/backend-ms-nodejs`. Para otro framework, hace falta además reconocerlo en `lib/src/framework.ts` (perfil del servicio) y en el step *Resolve suites* de `karate-tests`.
2. Agrega features con la etiqueta `@smoke` que solo lean y que sirvan a cualquier repo de ese tipo (health, versión, contrato).
3. Quita esos mismos escenarios de las carpetas de los servicios, para que no corran dos veces.
4. Publica el cambio. Los pipelines usan la rama o el tag de la variable `PLATFORM_TESTING_REF` (por defecto `main`).

## Colección de Postman del equipo (Newman)

Además del smoke de Karate, el equipo puede probar su servicio con una colección de Postman propia. La colección vive en el repo del servicio y cambia en el mismo PR que el código.

```text
Deploy checks → Smoke test (Karate) → Smoke test · collection (Newman, si existe la colección)
```

| Tema | Regla |
|---|---|
| Ubicación | `collections/smoke.postman_collection.json` en el repo del servicio. Si no existe, el step no corre. No hay inputs en el caller |
| Formato | Colección v2.1 exportada desde Postman (*Export → Collection v2.1*) |
| Versión | La colección de la versión desplegada: el commit del run en dev, y el tag (`vX.Y.Z-rc.N` o `vX.Y.Z`) en qa, prod y rollback. El swap de un rollback de Functions en prod no corre la colección |
| Dónde corre | Deploy de microservicios en AKS y deploy de Functions (en prod, contra el slot staging antes del swap) |
| URL | La plataforma pone `{{baseUrl}}` (port-forward al Service, o la URL de la Function), `{{environment}}` (`dev`, `qa` o `prod`) y `{{serviceName}}`. Escribe las URLs como `{{baseUrl}}/api/v1/...` |
| Functions | La llave de la función llega como `{{functionKey}}`: agrega el header `x-functions-key: {{functionKey}}` en la colección (o en la auth API Key de la colección) |
| Métodos | En prod solo GET y HEAD. Como la misma colección corre en todos los ambientes, usa solo lectura |
| Secretos | No se aceptan archivos `*.postman_environment.json` ni `*.postman_globals.json` junto a la colección, ni valores de auth escritos en la colección (token, password, API key): usa variables `{{...}}` |
| Tiempos | 10 s por request y 5 min por corrida |
| Resultado | Falla si una request no responde o si falla un `pm.test`. El summary del job muestra los totales y los tiempos de respuesta, una tabla con cada request (resultado, método, ruta, código, tiempo y pruebas), las fallas con la prueba y el error, y los errores de scripts. Los reportes JUnit y JSON quedan como artifact `newman-smoke-<ambiente>-…` por 14 días |

Ejemplo: [`ms-products-tbd/collections/smoke.postman_collection.json`](https://github.com/cvch29/ms-products-tbd/blob/main/collections/smoke.postman_collection.json) con cuatro GET del catálogo:

```js
pm.test('responde 200', () => pm.response.to.have.status(200));
pm.test('resumen coherente', () => {
  const s = pm.response.json();
  pm.expect(s.lowStockProducts).to.be.at.most(s.totalProducts);
  pm.collectionVariables.set('lowStockThreshold', s.lowStockThreshold);
});
```

Para probarla en local con el servicio levantado:

```bash
npx --yes newman@6.2.3 run collections/smoke.postman_collection.json --env-var baseUrl=http://localhost:8080
```

Los scripts `pre-request` y `test` de la colección son JavaScript que corre en el runner. Newman los aísla en su sandbox, pero revísalos en el PR como cualquier código.

## Qué hace fallar el job

| Situación | Resultado |
|---|---|
| Un escenario falla | El step *Smoke test* (o *Karate tests*) falla. El summary del job muestra: totales, una tabla por feature, cada escenario con falla (archivo y línea, paso y error) y, plegados, todos los escenarios con su resultado. El reporte HTML queda como artifact por 14 días |
| La carpeta del servicio no existe, pero hay suite común | Corre solo la común y el log avisa: *No existe services/ms-x en platform-testing-automation: crea la carpeta con las pruebas @smoke del servicio* |
| Ni carpeta del servicio ni suite común | Falla antes de correr Maven: *No hay pruebas para correr* |
| Corrió pero no ejecutó ningún escenario con la etiqueta pedida | Falla: *No se ejecutó ningún escenario @smoke en services/…*. Pasa con un servicio que solo tiene la suite común y corre `@regression`, porque la común no tiene escenarios de regresión |
| El port-forward no responde en 60 s | Falla antes de correr Maven. El servicio no está accesible en el clúster: revisa *Deploy checks* |
| La colección de Postman tiene una request no GET o HEAD en prod, un archivo de environment o un valor de auth escrito | El step *Smoke test · collection* falla antes de correr Newman y dice qué request o archivo corregir |
| Falla un `pm.test` o una request de la colección | El step *Smoke test · collection* falla. En el summary, la tabla Fallas muestra la request, el código recibido, la prueba y el error |

Antes de esta regla, un servicio sin carpeta de pruebas pasaba el smoke en verde con 0 escenarios.

## Agregar las pruebas de un servicio nuevo

1. Crea `src/test/resources/services/<servicio>/` en `platform-testing-automation`.
2. Agrega al menos un feature `@smoke` de solo lectura con los endpoints principales del servicio. El health ya lo cubre la suite común, si existe para su tecnología.
3. Agrega features `@regression` que creen sus datos con `runId` y los borren en `configure afterScenario`, aunque el escenario falle a mitad.
4. Valida campos con `match ... contains`, no la respuesta exacta: un campo nuevo no debe romper el smoke.
5. Si el servicio comparte pruebas con otro, configura `test-suite` en su orquestador con las carpetas separadas por coma.

Relacionado: [Estrategia de despliegue](./despliegue.md#verificación-post-deploy), [Custom properties](../modelo/custom-properties).
