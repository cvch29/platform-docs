---
title: "Pruebas de carga (k6) y de caos (Litmus)"
sidebar_label: "Carga y caos"
sidebar_position: 6.7
description: "Cómo corren k6 y Litmus sobre el microservicio desplegado, qué valida cada experimento y qué cambió al pasar de Prometheus a Dynatrace."
---

Después de la regresión, el pipeline somete el microservicio a carga con k6 y a fallas controladas con Litmus. Las dos pruebas corren dentro del AKS, contra el Service interno: no necesitan una URL publicada.

| | Carga (k6) | Caos (Litmus) |
|---|---|---|
| Workflow | `testing-backend-ms-performance` | `chaos-backend-ms` |
| Action | `testing-automation/k6-performance` | `chaos-engineering/litmus-experiment` |
| Dónde viven las pruebas | `platform-testing-automation/performance/<servicio>/` | `platform-chaos-engineering/experiments/web-api/` |
| Qué corre en el clúster | Un `TestRun` de k6-operator en el namespace `k6` | Un `ChaosEngine` por experimento en el namespace `litmus` |

## Cuándo corren

| Ambiente | Jobs | Perfil de k6 | Notas |
|---|---|---|---|
| qa | `performance-qa` → `chaos-qa`, después de `regression-qa` | `k6-profile` del caller (por defecto `load`) | En un hotfix, k6 no corre salvo `run-performance-on-hotfix: true` |
| dev (temporal) | `performance-dev` → `chaos-dev`, después de `regression-dev` | `smoke` | Mientras no haya AKS de qa. `chaos-dev` corre aunque falle k6, si el deploy salió bien |

Los dos workflows reciben el input `environment` (`dev` o `qa`, por defecto `qa`), que elige la configuración y los secretos del ambiente: en Vault y Key Vault, `dev` → `desarrollo` y `qa` → `calidad`.

## Carga con k6

El script es `performance/<servicio>/load-test.js`. En qa lo pasa el caller con `k6-script`. En dev, si no viene, el orquestador lo arma con el nombre del servicio. El perfil llega al script como `K6_PROFILE`:

| Perfil | Carga (script de `ms-products`) | Duración |
|---|---|---|
| `smoke` | 2 usuarios virtuales constantes | 1 min |
| `load` | Sube a 50 peticiones/s y se mantiene | 8 min |
| `stress` | Escalones de 100, 200 y 300 peticiones/s | 10 min |
| `spike` | Salto de 10 a 400 peticiones/s durante 20 s | 2 min 20 s |

Qué hace fallar el job:

- **Thresholds del script incumplidos.** Los evalúa k6 en cada runner: el runner termina con código 99 y el log lo indica (*99 = thresholds incumplidos*). En `ms-products`: errores HTTP < 1 %, p95 < 500 ms, p99 < 1 s y checks > 99 %.
- **El TestRun termina en `error`** o no termina en `timeout-seconds` (1500 s por defecto).

El summary del job muestra el resultado en dos niveles:

- **Tabla por runner.** Código de salida, requests, req/s, porcentaje de fallidas, p(95), checks, iteraciones y VUs máximos.
- **Thresholds.** Cada umbral con su valor real y si cumple. Ahí ves cuál provocó el código 99.
- **Checks fallidos.** Nombre del check y proporción de aciertos.
- **Resumen completo de k6** de cada runner, en un bloque plegado.

El log del step conserva las últimas 80 líneas de cada runner.

:::info Sin Prometheus (30-12-2026)

k6 ya no envía métricas a Prometheus (`--out experimental-prometheus-rw`). La salida y sus variables `K6_PROMETHEUS_RW_*` quedan comentadas en `k6-performance/action.yml` como ejemplo. El resultado no cambia: los thresholds siempre los evaluó k6. El tráfico de la prueba se ve en Dynatrace como tráfico del servicio.

:::

## Caos con Litmus

Los experimentos corren de a uno (`max-parallel: 1`), y cada uno afecta al 50 % de los pods del servicio (`PODS_AFFECTED_PERC`). La lista sale de `chaos-experiments`; por defecto son `pod-delete`, `pod-cpu-hog` y `pod-network-latency`. Con `fail-fast`, si uno falla los siguientes se cancelan.

Cada experimento es una hipótesis: *el servicio sigue respondiendo aunque pase X*. Mientras dura la falla, el chequeo continuo (`httpProbe` **api-disponible**) llama a `http://<servicio>.<namespace>.svc.cluster.local:<puerto><probe-path>` y espera un 200. Si una llamada falla en sus 3 intentos, la hipótesis no se cumple, el `ChaosResult` queda en `Fail` y el job falla con *Hipótesis de estado estable no se cumplió (verdict=Fail)*.

`probe-path` es la ruta de readiness del perfil del servicio (`/actuator/health/readiness` en Spring Boot, `/q/health/ready` en Quarkus, o la de su `application.properties`). El caller puede pasar un endpoint de negocio con `chaos-probe-path`, por ejemplo `/api/v1/products`: así la prueba también cubre la base de datos y las dependencias, no solo el health.

### Qué hace cada experimento

#### pod-delete

| | |
|---|---|
| **Falla que inyecta** | Borra el 50 % de los pods cada 15 s durante 60 s, sin forzar (`FORCE: false`): cada pod recibe `SIGTERM` y tiene su tiempo de gracia |
| **Qué simula** | Un nodo que se cae, un desalojo por presión de recursos o un despliegue que reemplaza pods |
| **Qué valida** | **api-disponible**: el endpoint responde 200 cada 2 s durante todo el experimento. **replicas-recuperadas**: al terminar, el Rollout sigue presente |
| **Pasa cuando** | Siempre hay al menos un pod listo atendiendo, y los pods nuevos arrancan y pasan el readiness antes de que borren el siguiente |

| Cuándo falla | Qué hacer |
|---|---|
| El servicio tiene 1 réplica: al borrarla no queda nadie que responda | Al menos 2 réplicas. El chart usa 2 por defecto; revisa el mínimo del HPA en el GitOps del ambiente |
| El pod tarda más de 15 s en arrancar y pasar el readiness, y se borra el siguiente antes de que el primero esté listo | Baja el tiempo de arranque (lazy init, menos trabajo en el startup) o sube las réplicas. Mira `health.startupTimeoutSeconds` y los eventos *Startup probe failed* |
| El servicio no termina con gracia: corta pedidos en curso al recibir `SIGTERM` | Apagado ordenado: Spring Boot con `server.shutdown=graceful`, Quarkus con `quarkus.shutdown.timeout`. El chart da 40 s de gracia y un `preStop` de 10 s para que el Service deje de mandarle tráfico antes del `SIGTERM` |
| El readiness sigue en 200 mientras el pod se apaga y el Service le manda tráfico | El readiness debe pasar a `DOWN` en cuanto empieza el apagado. Spring Boot lo hace solo con el apagado ordenado; en Quarkus, con `quarkus.shutdown.delay-enabled=true` |
| **replicas-recuperadas** falla: el Rollout no existe | El `service-name` del caller no coincide con el nombre del Rollout |

#### pod-cpu-hog

| | |
|---|---|
| **Falla que inyecta** | Ocupa 1 core al 100 % dentro del contenedor `app` durante 120 s, en el 50 % de los pods |
| **Qué simula** | Un proceso que se come la CPU (un bucle, una regex costosa, un GC agresivo) o un vecino ruidoso en el nodo |
| **Qué valida** | **api-disponible**: el endpoint responde 200 cada 3 s, con 3 s de timeout por llamada |
| **Pasa cuando** | Con la CPU saturada, el servicio sigue respondiendo en menos de 3 s, o el Service deja de mandarle tráfico a los pods afectados y los sanos atienden |

| Cuándo falla | Qué hacer |
|---|---|
| El límite de CPU (`resources.limits.cpu`) es de 1 core o menos: el estrés usa todo el límite y la app queda sin CPU | Sube el límite de CPU o define solo `requests.cpu` sin límite, para que pueda usar CPU libre del nodo |
| El readiness tarda más de 3 s con la CPU ocupada: el chequeo da timeout | Readiness liviano, sin consultas pesadas. Si `chaos-probe-path` apunta a un endpoint de negocio costoso, usa uno más liviano |
| El liveness también da timeout y Kubernetes reinicia el pod | Que el liveness no dependa de recursos externos y que su `timeoutSeconds` tenga margen |
| Los pods sanos no alcanzan para todo el tráfico | Más réplicas o el HPA por CPU con un mínimo mayor |

#### pod-network-latency

| | |
|---|---|
| **Falla que inyecta** | Agrega 300 ms ± 50 ms de latencia a todo el tráfico que sale de `eth0` del 50 % de los pods, durante 90 s |
| **Qué simula** | Una red lenta o congestionada entre zonas, o una dependencia que responde despacio |
| **Qué valida** | **api-disponible**: el endpoint responde 200 cada 3 s, con 3 s de timeout por llamada |
| **Pasa cuando** | Cada respuesta del pod afectado suma unos 300 ms y sigue por debajo de 3 s |

| Cuándo falla | Qué hacer |
|---|---|
| El endpoint hace varias llamadas en serie a la base o a otros servicios: cada una suma 300 ms y el total pasa de 3 s | Menos llamadas en serie, llamadas en paralelo o caché. Si `chaos-probe-path` es un endpoint de negocio, el problema está en ese flujo |
| El cliente HTTP o el pool de la base tiene timeouts cortos (menos de 300 ms) y falla en vez de esperar | Timeouts con margen sobre la latencia normal, reintentos con backoff y circuit breaker |
| El readiness consulta dependencias externas y se cae con la latencia | Que el readiness solo revise lo indispensable para atender |

#### pod-memory-hog (no está en la lista por defecto)

| | |
|---|---|
| **Falla que inyecta** | Consume 400 MB extra dentro del contenedor `app` durante 90 s, en el 50 % de los pods |
| **Qué simula** | Una fuga de memoria o un pico de consumo |
| **Qué valida** | **api-disponible**: el endpoint responde 200 cada 3 s |
| **Cómo activarlo** | Agrega `experiments/web-api/pod-memory-hog.yaml` a `chaos-experiments` |

| Cuándo falla | Qué hacer |
|---|---|
| El límite de memoria menos el consumo normal deja menos de 400 MB libres: el contenedor llega al límite y lo mata `OOMKilled` | Sube `resources.limits.memory`, o ajusta el heap: en la JVM, `-XX:MaxRAMPercentage` deja espacio fuera del heap |
| La app se pone lenta por el GC con poca memoria libre y el chequeo da timeout | Revisa el heap y el GC, o sube el límite |

### Cuando falla la infraestructura, no el servicio

Algunos errores no dicen nada del servicio: el experimento ni siquiera llegó a inyectar la falla.

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `Timeout del experimento` y el log repite `engine=initialized` | El runner o el pod del experimento no arrancan en `litmus` (imagen, cuota, nodo sin espacio) | `kubectl -n litmus get pods` y los eventos del namespace. La action detiene el `ChaosEngine` al vencer el timeout |
| `verdict=Awaited` o `Stopped` | El experimento se cortó antes de terminar | Los logs del pod del experimento: `kubectl -n litmus logs -l job-name --tail=100` |
| `pod-cpu-hog`, `pod-network-latency` o `pod-memory-hog` fallan con errores de `containerd` o del socket | El pod helper no llega a `/run/containerd/containerd.sock` en el nodo | Revisa `SOCKET_PATH` y `CONTAINER_RUNTIME` en la plantilla contra el runtime de los nodos |
| `pod-network-latency` falla con `operation not permitted` o errores de `tc` | El helper necesita privilegios `NET_ADMIN` y el namespace no los permite | El helper corre en `litmus`, que no debe tener Pod Security `restricted`. Revisa los eventos del namespace |
| `forbidden` en los logs del experimento | El namespace del servicio no está en `chaos.targetNamespaces` del chart de Litmus | Agrégalo en `platform-charts/tools/litmus/values.yaml` (o `values-<clúster>.yaml`) |
| `strict decoding error: unknown field ...` al crear el `ChaosEngine` | La plantilla usa un campo que el CRD de la versión de Litmus instalada no acepta | Corrige la plantilla en `platform-chaos-engineering` y sube el cambio: el job lee la ref de `PLATFORM_CHAOS_REF` (por defecto `main`) |

### Cómo leer el resultado

El summary del job muestra, por experimento:

- **Tabla del experimento.** Servicio y namespace, veredicto, fase, porcentaje de probes exitosos, duración y parámetros (`TOTAL_CHAOS_DURATION`, `CPU_CORES`…). Si no pasó, también el paso fallido y el error.
- **Probes.** Cada probe con su tipo, modo, resultado y descripción: ahí está qué respondió el endpoint.
- **Objetivos.** Los recursos afectados.
- **El `ChaosResult` completo**, en un bloque plegado.

El log del step imprime el mismo `status`:

```yaml
experimentStatus:
  phase: Completed
  probeSuccessPercentage: "100"
  verdict: Pass
probeStatuses:
  - name: api-disponible
    status:
      description: '... did respond with correct status code ...'
      verdict: Passed
```

- `verdict: Pass` y `probeSuccessPercentage: "100"`: el servicio resistió.
- `verdict: Fail`: abre `probeStatuses` y busca el probe con `verdict: Failed`. Su `description` dice qué respondió el endpoint (código, timeout o conexión rechazada). Con eso y la tabla del experimento, ubicas la causa.
- Para ver qué pasó en el servicio durante la falla: los eventos y reinicios del namespace (`kubectl -n <namespace> get events --sort-by=.lastTimestamp`) y los logs de los pods en Dynatrace.

:::info Sin Prometheus (30-12-2026)

Los chequeos finales que consultaban Prometheus (`promProbe`: tasa de éxito ≥ 99 % en `pod-delete`, ≥ 98 % en `pod-network-latency` y p95 ≤ 800 ms en `pod-cpu-hog`) quedan comentados en las plantillas como ejemplo. Sin Prometheus esos chequeos fallaban siempre y el experimento quedaba en `Fail` aunque el servicio resistiera.

:::

### Checkout de los experimentos

El workflow descarga `platform-chaos-engineering` en `.chaos` (step *Checkout experiments*, con la ref de `chaos-ref`) antes de llamar a la action. La action recibe la carpeta en `experiments-dir` y falla con *falta el checkout de platform-chaos-engineering* si no encuentra el experimento. Lo mismo hace el chaos móvil (`chaos-mobile` con `mobile-experiment`).

## Varios AKS

k6-operator y Litmus se instalan **en cada AKS que aloje servicios a los que se les hagan pruebas de carga o caos**. No hace falta en todos los clústeres ni en prod.

Una sola instalación no alcanza para los demás clústeres:

- **k6**: los runners del `TestRun` llaman al servicio por DNS interno (`http://<servicio>.<namespace>.svc.cluster.local`), que solo existe dentro de su clúster. Llegar desde otro clúster obliga a pasar por un ingress, y la prueba mediría también el ingress y la red entre clústeres.
- **Litmus**: borra pods, satura CPU y agrega latencia de red en los pods del servicio. El operador y los pods de cada experimento tienen que estar en el mismo clúster que el servicio.

Sin pruebas en curso, cada herramienta es un controlador chico (k6-operator, chaos-operator y sus CRD). Los runners de k6 y los pods de los experimentos solo existen mientras corre la prueba.

### Habilitarlas en un clúster

El chart `gitops` de `platform-charts` crea una Application de Argo CD por herramienta y por clúster. Para un clúster nuevo, por ejemplo `dev-pagos`:

1. Crear `gitops/values-dev-pagos.yaml`:

   ```yaml
   cluster:
     name: dev-pagos
   tools:
     k6-operator: { enabled: true }
     litmus: { enabled: true }
   ```

2. Si Litmus debe atacar otros namespaces, crear `tools/litmus/values-dev-pagos.yaml` con `chaos.targetNamespaces`. Sin ese archivo se usa la lista de `tools/litmus/values.yaml`.
3. Aplicar `gitops/bootstrap/root-app.yaml` en el clúster, con `ENV` reemplazado por `dev-pagos`. Desde ahí, Argo CD instala y mantiene lo habilitado.

En un sandbox sin Argo CD, `platform-infrastructure/scripts/build-sandbox/create-testing-tools.sh --cluster <nombre> --target-namespace <ns>` hace la misma instalación, una vez por clúster.

### A qué clúster va cada pipeline

Los jobs de carga y caos se conectan al clúster de `aks-cluster-name-<ambiente>` (variable `AKS_CLUSTER_NAME_<AMBIENTE>`) y prueban el servicio ahí. Si los servicios de un ambiente están en varios AKS, define la variable a nivel de repo para que cada pipeline use el clúster de su servicio. Si ese clúster no tiene las herramientas, el job falla con `namespaces "k6" not found` (o `litmus`).

No conviene un clúster central de pruebas que ataque a los demás por ingress: en carga mezcla la latencia de la red con la del servicio, y el caos no funciona desde afuera.

## Problemas frecuentes

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| `terminó con código 99` en k6 | Thresholds del script incumplidos | La tabla Thresholds del summary del job: qué métrica superó el umbral y con qué valor |
| `script debe estar bajo performance/` o el TestRun no encuentra el script | No existe `performance/<servicio>/load-test.js` | Crear la carpeta del servicio en `platform-testing-automation` o pasar `k6-script` |
| `namespaces "k6" not found` (o `litmus`) | k6-operator o LitmusChaos no está instalado en el clúster | `tools.k6-operator` y `tools.litmus` en `platform-charts/gitops/values-<clúster>.yaml`, y que Argo CD los haya sincronizado |
| `Timeout del TestRun` | El perfil dura más que `timeout-seconds` o k6-operator no levantó los runners | `kubectl -n k6 get testrun,pods` y la cuota del namespace |
| `verdict=Fail` en `pod-delete` | El servicio no respondió 200 mientras se borraban pods | Réplicas (≥ 2), readiness y PDB del servicio |
| `verdict=Fail` en `pod-network-latency` | El endpoint no tolera 300 ms extra | Timeouts del cliente y del endpoint de `probe-path` |
| `No existe .chaos/experiments/...` | El experimento de `chaos-experiments` no existe en la ref de `chaos-ref` | El nombre del archivo y la ref |
