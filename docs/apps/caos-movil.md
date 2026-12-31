---
title: "Pruebas de caos en apps móviles"
sidebar_label: "Caos móvil"
sidebar_position: 6.8
description: "Cómo corren los experimentos de caos sobre la app en dispositivos reales de Kobiton, qué valida cada fallo y qué hacer cuando un experimento falla."
---

En el release a qa, después del E2E en Kobiton, el pipeline somete la app a fallos controlados en dispositivos reales: la manda a segundo plano, la reinicia, corta la red o hace fallar la API. Cada experimento comprueba una hipótesis de estado estable: la app no se cae, conserva lo que el usuario estaba haciendo, avisa cuando algo falla y se recupera cuando el fallo termina.

| | |
|---|---|
| Orquestadores | `workflow-mobile-android-qa`, `workflow-mobile-ios-qa`, `workflow-mobile-react-native-qa` |
| Workflow | `chaos-mobile` |
| Action | `chaos-engineering/mobile-experiment` |
| Dónde viven los experimentos | `platform-chaos-engineering/mobile-experiments/<app>/` |
| Perfil de la app | `platform-chaos-engineering/mobile-apps/<app>.yaml` |
| Reglas | Chaos Policy Engine (`platform-chaos-engineering/policy/policy-engine.mjs`) |
| Suite que lo ejecuta | `platform-testing-automation/mobile`, suite `chaos` de WebdriverIO |
| Dónde corre | Dispositivos reales de Kobiton, con el mismo pool que el E2E |

## Cuándo corren

El job `chaos-<plataforma>` corre en el release a qa cuando se cumplen tres condiciones:

- el distribute a Kobiton (`deploy-<plataforma>`) terminó bien;
- el repo indica `chaos-experiments` en su `workflow-qa.yml`;
- la lista no está vacía.

Corre después del E2E aunque el E2E falle, para que el resultado del caos siempre quede a la vista.

| Input del orquestador | Default | Qué hace |
|---|---|---|
| `chaos-experiments` | `[]` | Lista JSON de rutas `mobile-experiments/<app>/<archivo>.yaml`. Vacía = sin caos |
| `chaos-blocking` | `false` | `true`: un experimento en `Fail` o `Error` bloquea los gates de qa. `false`: solo avisa |
| `chaos-sdk` | `false` | Solo nativas (Android, iOS). `true` compila además el build `chaos` con el Chaos SDK y lo sube a Kobiton para los experimentos whitebox |

Ejemplo (`app-android/.github/workflows/workflow-qa.yml`):

```yaml
    with:
      chaos-sdk: "true"
      chaos-experiments: '["mobile-experiments/products-cart/ce-001-app-background.yaml","mobile-experiments/products-cart/ce-101-network-latency.yaml"]'
```

Los experimentos corren de uno en uno (`max-parallel: 1`) y un fallo no cancela los demás (`fail-fast: false`). Cada uno tiene 45 minutos de límite. Al final, el job `Chaos · resumen <plataforma>` junta los resultados.

:::info No bloquea por defecto
Con `chaos-blocking: false`, un experimento en `Fail` deja un warning en el resumen, pero el release sigue. Los gates de qa aceptan que `chaos-<plataforma>` termine en `success` o en `skipped`. Pasa a `true` cuando la app tenga sus experimentos estables durante varios releases.
:::

## Blackbox y whitebox

| | Blackbox | Whitebox |
|---|---|---|
| Cómo se inyecta el fallo | Comandos Appium sobre el dispositivo | Una política firmada (HMAC) que activa el Chaos SDK (`mobile-chaos-sdk`) dentro de la app |
| Fallos | `app_background`, `app_restart`, `screen_rotation`, `screen_lock` | `network_latency`, `network_offline`, `network_packet_loss`, `api_error`, `api_timeout`, `storage_write_failure`, `storage_read_corruption` |
| Build | El mismo que se distribuyó a qa | El build `chaos`: variante de testing con el SDK (`kobiton-app-chaos`) |
| Requisitos | Solo los secrets de Kobiton | `chaos-sdk: "true"` en el repo y el secret `CHAOS_SDK_KEY` |
| Plataformas | Android, iOS y React Native | Android e iOS nativas. React Native no tiene integración con el SDK |

El SDK nunca llega al build de release. El job de package compila el build `chaos` aparte, y el paso **Chaos SDK guard** falla si encuentra clases de `mobile-chaos-sdk` en el build release. El build `chaos` solo se sube a Kobiton en qa.

`CHAOS_SDK_KEY` es la llave HMAC con la que la suite firma la política y con la que el SDK la verifica. Es un secret de la organización o del repo: hexadecimal de al menos 64 caracteres, sin espacios ni saltos de línea. Se genera con `openssl rand -hex 32`. Sin una llave válida el SDK ignora la política, así que nunca se activa por accidente.

## Qué hace cada experimento

Antes de ejecutar, la action resuelve el experimento con el Policy Engine: valida las reglas, lo combina con el perfil de la app (`mobile-apps/<app>.yaml`) y produce los ids de pantalla que usa la suite. El perfil define:

| Campo | Para qué sirve | Ejemplo (`products-cart`) |
|---|---|---|
| `ui.ready` | Elemento que indica que la app está lista | `cart-total` |
| `ui.state` | Elemento cuyo texto representa el estado que no debe perderse | `cart-total` |
| `ui.setup` | Toques previos para llegar al estado a observar | `[add-item]` |
| `ui.operation` | La operación a repetir (`tap`) y los valores esperados antes (`initial`) y después de una vez (`after_one`) | `add-item`, `0.00`, `199.90` |
| `ui.feedback` | Elemento que la app muestra cuando algo falla | `cart-error` |
| `ui.whitebox` | Ids propios para whitebox y `fill` con datos inventados | (SaveIO) correo y contraseña ficticios |

### Blackbox

1. **Estado inicial.** La suite espera `ui.ready`, ejecuta `ui.setup` y guarda el texto de `ui.state` como línea base.
2. **Fallo × repeticiones.** En cada repetición inyecta el fallo durante `duration_seconds` y, al volver, comprueba que la app sigue en primer plano y que `ui.state` no cambió.
3. **Recuperación.** Toca `ui.operation.tap` y exige que `ui.state` cambie.

| Fallo | Qué simula | Qué suele romper |
|---|---|---|
| `app_background` | El usuario cambia de app y vuelve | Estado en memoria que no se guarda; pantallas que se recrean vacías |
| `app_restart` | El sistema o el usuario cierra la app y la vuelve a abrir | Datos que no se persisten; arranques que fallan sin red o sin caché |
| `screen_rotation` | Giro del dispositivo | Activities o vistas que se recrean y pierden el estado (solo apps que rotan) |
| `screen_lock` | Bloqueo y desbloqueo de pantalla | Sesiones que expiran sin aviso; recursos que no se liberan o no se reanudan |

### Whitebox

En cada repetición:

1. La suite abre la app con la política firmada, y el SDK activa el fallo.
2. Prepara la pantalla (`setup` y `fill`) y ejecuta la operación una sola vez.
3. Espera el aviso (`ui.feedback`) mientras dura el fallo.
4. Comprueba que la operación no se duplicó.
5. Reabre la app con el kill switch, que apaga el SDK, y repite la operación para comprobar que funciona.

| Fallo | Qué simula | Parámetros |
|---|---|---|
| `network_latency` | Red lenta | `delay_ms` 1-30000 (obligatorio), `jitter_ms` 0-10000 |
| `network_offline` | Sin conexión | ninguno |
| `network_packet_loss` | Red inestable | `loss_percent` 1-100 |
| `api_error` | El backend responde con error | `status` 400-599 (obligatorio), `path_pattern`, `percentage` 1-100 |
| `api_timeout` | El backend no responde a tiempo | `timeout_ms` 1-60000 (obligatorio), `path_pattern` |
| `storage_write_failure` | No se puede escribir en el almacenamiento local | `key_pattern` |
| `storage_read_corruption` | Lo leído del almacenamiento está corrupto | `key_pattern` |

## Qué valida cada assertion, cuándo falla y qué hacer

El error de cada paso aparece en la tabla del resumen con el nombre de la assertion al inicio, por ejemplo `state_preserved: "199.90" → "0.00"`.

### `app_not_crashed`

Obligatoria en todos los experimentos. Comprueba que la app sigue en primer plano después de cada fallo.

| Cuándo falla | Qué hacer |
|---|---|
| La app se cerró: crash, ANR o excepción no controlada | Revisa Crashlytics y el video de la sesión en Kobiton (el nombre de la sesión empieza con `chaos <id>`). Corrige el manejo del caso: excepción de red sin `catch`, null tras recrear la vista |
| `app_restart` o un `app_background` largo y la app no volvió | Comprueba que la app arranca bien sin caché ni sesión |

### `state_preserved` (blackbox)

Comprueba que `ui.state` muestra lo mismo antes y después del fallo.

| Cuándo falla | Qué hacer |
|---|---|
| El valor volvió al inicial tras rotar o volver de segundo plano | Guarda el estado (`ViewModel` + `SavedStateHandle`, `rememberSaveable`, `@SceneStorage`, persistencia local) |
| Falla solo en `app_restart` o en fondos largos | Es esperable si el estado no se persiste: el sistema puede liberar el proceso. Persiste el estado o quita `state_preserved` de ese experimento (así están CE-302 y CE-305) |

### `user_feedback_visible` (whitebox)

Comprueba que `ui.feedback` aparece mientras dura el fallo.

| Cuándo falla | Qué hacer |
|---|---|
| La app se queda cargando o en blanco | Muestra un aviso de error o de reintento cuando la red o la API fallan, con el id del perfil |
| El aviso existe pero con otro id | Alinea el id (`testTag` expuesto como resource-id en Android, `accessibilityIdentifier` en iOS) con `ui.feedback` del perfil |
| El aviso tarda más que el fallo | Revisa los timeouts del cliente HTTP: si superan `duration_seconds`, el error llega cuando el fallo ya terminó |

### `operation_not_duplicated` (whitebox)

Comprueba que, después de una sola operación, `ui.state` vale `initial` o `after_one`, nunca el doble.

| Cuándo falla | Qué hacer |
|---|---|
| La operación se aplicó dos veces (doble cobro o doble ítem) | Revisa los reintentos automáticos: solo reintenta operaciones idempotentes, o envía una clave de idempotencia que el backend respete |
| El valor no es ninguno de los dos | El perfil puede estar desactualizado: revisa `initial` y `after_one` |

### `recovery_successful` (ambas)

Comprueba que, terminado el fallo, la operación vuelve a funcionar: en blackbox cambia `ui.state`, en whitebox `ui.state` contiene `after_one`.

| Cuándo falla | Qué hacer |
|---|---|
| La app sigue mostrando el error tras volver la red | Reintenta o refresca cuando vuelve la conectividad; no dejes el error fijo en la pantalla |
| Un circuit breaker o caché de errores sigue abierto | Revisa los tiempos de reapertura |
| El estado no cambia en blackbox | Revisa que `ui.operation.tap` siga existiendo y haga algo en la pantalla del experimento |

## Resultados

Cada experimento termina en uno de estos estados:

| Resultado | Significado |
|---|---|
| `Pass` | Todas las assertions se cumplieron en todos los dispositivos |
| `Fail` | Alguna assertion falló, o la suite no produjo reporte. Mensaje: `La hipótesis de estado estable no se cumplió en <id> (<plataforma>)` |
| `Skipped` | No aplica: el experimento no incluye la plataforma, o es whitebox y no hay build `chaos` |
| `Error` | El experimento no llegó a dar un resultado: fallo de infraestructura o de configuración (ver abajo) |

Cuando falla una repetición, la suite marca el resto como omitidas y hace el rollback: restaura el dispositivo y, en whitebox, reabre la app con el kill switch.

Dónde mirar:

- **Resumen de cada experimento:**
  - el experimento resuelto: fallo y parámetros, duración × repeticiones, assertions, build de Kobiton, pool de dispositivos y seguridad;
  - una fila por dispositivo con la versión del SO, el resultado, los pasos OK, la duración y el enlace a la sesión de Kobiton;
  - los pasos con falla, con la assertion, el error y qué revisar;
  - plegados, todos los pasos de cada dispositivo con su duración.
- **Resumen de la plataforma** (`Chaos · resumen <plataforma>`). Una fila por experimento y el conteo por resultado.
- **Artifact** `chaos-<plataforma>-<id>-<run>-<intento>`. Los reportes `reports/chaos-*.json`.
- **Kobiton.** El video y los logs de cada sesión, que empiezan con `chaos <id>`.

## Cuando falla la infraestructura, no la app

Estos errores no dicen nada de la app: corrige la causa y vuelve a correr el job.

| Error | Causa | Qué hacer |
|---|---|---|
| `No existe .chaos/policy/policy-engine.mjs` | Falló el checkout de `platform-chaos-engineering` | Revisa que la GitHub App de plataforma tenga acceso al repo y que `chaos-ref` exista |
| `No existe mobile-experiments/... en el repo de chaos` | Ruta mal escrita en `chaos-experiments`, o el experimento no está en la rama de `chaos-ref` | Corrige la ruta. Debe ser `mobile-experiments/<app>/<archivo>.yaml` |
| El Policy Engine rechaza el experimento | El YAML rompe una regla (ver abajo) | Corrígelo en `platform-chaos-engineering`. El lint del repo lo detecta antes del merge |
| `whitebox requiere sdk-key hexadecimal de al menos 32 bytes` | `CHAOS_SDK_KEY` no está disponible para el repo o tiene otro formato | Crea o corrige el secret. Nunca lo pegues en el código ni en un issue |
| `Skipped · whitebox requiere kobiton-app-chaos` | El build `chaos` no se compiló o no se subió | Activa `chaos-sdk: "true"`. Si ya está, revisa el job de package: el build `chaos` no bloquea el release, así que un error ahí solo se ve en su log |
| Sesión que no arranca o dispositivo no disponible | Pool de Kobiton ocupado o credenciales inválidas | Revisa `KOBITON_USERNAME` y `KOBITON_API_KEY` y la disponibilidad del pool. Vuelve a correr |
| `Error` en el resumen sin tabla del experimento | El job terminó antes de registrar el resultado (timeout de 45 min o cancelación) | Revisa el log del job. Reduce `duration_seconds × repetitions` si el experimento roza el límite |

:::tip Volver a correr
El resumen solo cuenta los experimentos que corrieron en el mismo intento. Si vuelves a correr solo algunos, los demás aparecen como `Error` en ese resumen. Para un resumen completo, vuelve a correr todos los jobs.
:::

## Experimentos disponibles

| App | Perfil | Experimentos |
|---|---|---|
| `app-android`, `app-ios` | `products-cart` | CE-001 `app_background`, CE-002 `app_restart`, CE-003 `screen_rotation`, CE-004 `screen_lock`, CE-101 `network_latency`, CE-102 `api_error` 503, CE-103 `network_offline`. CE-104 `storage_write_failure` queda en el catálogo para apps que instrumenten el almacenamiento |
| `app-react-native` | `products-cart-rn` | CE-201 `app_background`, CE-202 `app_restart`, CE-204 `screen_lock`. Sin rotación (la app es solo vertical) y sin whitebox |
| `app-saveio-android`, `app-saveio-ios` | `saveio` | CE-301 a CE-306 (blackbox sobre la pantalla de acceso; CE-303 solo Android) y CE-311 `network_offline` en el login, solo Android |

Los parámetros de cada uno están en el [README de platform-chaos-engineering](../repos/platform-chaos-engineering/index.md).

## Agregar un experimento

1. Si la app no tiene perfil, crea `mobile-apps/<app>.yaml` con los ids de pantalla de la app (`ui.ready`, `ui.state`, `ui.operation`, `ui.feedback`).
2. Crea el experimento en `mobile-experiments/<app>/ce-NNN-<nombre>.yaml`.
3. Valida localmente (ver abajo) y abre el PR en `platform-chaos-engineering`.
4. Agrega la ruta a `chaos-experiments` en el `workflow-qa.yml` de la app.

```yaml
experiment:
  id: CE-101
  name: network_latency
  description: Simulate slow network
  mode: whitebox

target:
  platforms: [android, ios]
  app: products-cart

execution:
  duration_seconds: 60
  repetitions: 3

fault:
  type: network_latency
  parameters:
    delay_ms: 3000
    jitter_ms: 500

validation:
  assertions: [app_not_crashed, operation_not_duplicated, user_feedback_visible, recovery_successful]

safety:
  environment: calidad
  max_parallel_devices: 1
  rollback_on_failure: true
  kill_switch: true
```

Reglas del Policy Engine:

- `experiment.id` con formato `CE-NNN`, único en el repo. El archivo va en `mobile-experiments/<target.app>/`.
- El fallo debe ser de la misma modalidad que el experimento, con parámetros dentro del rango del catálogo.
- `app_not_crashed` es obligatoria, y cada assertion debe aplicar a la modalidad: `state_preserved` solo en blackbox; `user_feedback_visible` y `operation_not_duplicated` solo en whitebox.
- `duration_seconds` entre 1 y 120, `repetitions` entre 1 y 10, y su producto no puede superar 300 s.
- `safety.environment: calidad`, `max_parallel_devices` entre 1 y 3, y `rollback_on_failure` y `kill_switch` en `true`.
- `target.app` necesita un perfil en `mobile-apps/` que incluya las plataformas del experimento.
- `ui.whitebox.fill` acepta hasta 5 campos y solo datos inventados: nunca credenciales reales.

Validación local, desde `platform-chaos-engineering`:

```bash
node --test policy/policy-engine.test.mjs
yq -o=json mobile-experiments/products-cart/ce-101-network-latency.yaml > /tmp/ce.json
mkdir -p /tmp/apps && yq -o=json mobile-apps/products-cart.yaml > /tmp/apps/products-cart.json
node policy/policy-engine.mjs resolve /tmp/ce.json /tmp/apps
```

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| Todos los whitebox quedan `Skipped` | El repo no tiene `chaos-sdk: "true"`, o es React Native | Actívalo en apps nativas. En React Native usa solo blackbox |
| `state_preserved` falla solo en `app_restart` | El estado vive solo en memoria | Persiste el estado o quita la assertion de ese experimento |
| `<id> no está visible` al inicio | El id del perfil no coincide con la app, o la pantalla inicial cambió | Actualiza `mobile-apps/<app>.yaml`. En Android, expón los `testTag` como resource-id (`testTagsAsResourceId`) |
| El experimento pasa en Android y falla en iOS | Ids distintos por plataforma, o la app iOS no rota | Usa los mismos ids en ambas plataformas, o limita `target.platforms` |
| El release no avanza con un `Fail` de caos | `chaos-blocking: "true"` | Corrige la app o vuelve a `false` mientras se estabiliza |
