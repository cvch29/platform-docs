---
title: "DAST (pruebas de seguridad dinámicas)"
sidebar_label: "DAST"
sidebar_position: 6.6
description: "Cómo corre el DAST con OWASP ZAP sobre el servicio desplegado, cuánto puede durar y qué hacer si parece detenido."
---

El DAST ataca el servicio ya desplegado con OWASP ZAP, igual que lo haría alguien desde afuera: lee el OpenAPI, llama a cada operación y prueba inyecciones (SQL, comandos, XSS). Lo corre el workflow `security-dast` con la action `security/dast-zap`.

## Cuándo corre

| Ambiente | Job | Cómo llega al servicio |
|---|---|---|
| qa | `dast-qa`, después del deploy de qa | URL `qa-base-url` del caller |
| dev (desactivado) | Hoy no corre: el orquestador de dev no tiene el job `dast-dev` | `kubectl port-forward` al Service, en `http://127.0.0.1:18081`, cuando se vuelva a activar |

- **Sin la variable `DAST_ENGINE`** el job no escanea. Para ZAP: `DAST_ENGINE=zap`.
- **El port-forward solo admite el API scan.** De dónde sale el OpenAPI: ver [Qué OpenAPI usa ZAP](#qué-openapi-usa-zap).
- **El DAST en dev está desactivado por ahora.** El modo port-forward sigue en `security-dast`; para volver a activarlo se agrega `dast_pf_job` al orquestador de dev en `generate-orchestrators.py`.

## Qué OpenAPI usa ZAP

ZAP necesita el contrato para saber qué operaciones atacar. Lo busca en este orden:

1. **El que publica el servicio desplegado.** La ruta sale del perfil del servicio (`openapi-path`, calculado en `validation` desde el repo): `/v3/api-docs` en Spring Boot con springdoc, `/q/openapi` en Quarkus, o la que fijen `springdoc.api-docs.path`, `quarkus.smallrye-openapi.path` y el `context-path` o `root-path`. Node.js y Go no tienen ruta publicada y pasan directo al archivo del repo. Se acepta si responde 200 y el contenido tiene `openapi:` o `swagger:`.
2. **El del repo**, si el servicio no lo publica: el `openapi-path` del caller (el mismo que se publica en APIM, por ejemplo `api/openapi.yml`) o, si está vacío, el que encontró el perfil: `api/openapi.yml` o `.json`. Se toma del commit del run y ZAP lo usa contra la URL del servicio (`-O`), sin importar los `servers` del archivo. El log lo avisa: *El servicio no publica el OpenAPI en … : ZAP usa api/openapi.yml del repo*.
3. **Ninguno:** el job falla con *El servicio no publica el OpenAPI en … y el repo no tiene api/openapi.yml*.

| Stack | OpenAPI que usa |
|---|---|
| Java Spring Boot con springdoc | `/v3/api-docs` del servicio |
| Java Quarkus con `quarkus-smallrye-openapi` | `/q/openapi` del servicio |
| Node.js, Go, Python u otro que no lo publique | `api/openapi.yml` del repo |

El publicado refleja lo que realmente corre. El del repo puede quedar desactualizado si el equipo no lo mantiene junto con el código.

## Límite de tiempo y concurrencia

El API scan tiene tres partes: importa las URLs del OpenAPI (`Number of Imported URLs: N`), hace el escaneo pasivo y después el activo, que es el que más tarda. ZAP genera variantes de cada URL con parámetros: un OpenAPI de 13 URLs termina en unas 200, y a cada una le aplica unas 50 reglas activas. Las más lentas son las *Time Based* (SQL Injection y OS Command), que inyectan pausas y esperan la respuesta.

| Límite | qa | dev (desactivado) | Qué pasa al cumplirse |
|---|---|---|---|
| Escaneo activo completo (`zap-max-minutes`) | 20 min | 10 min | ZAP corta el escaneo y entrega el reporte con lo que encontró hasta ese momento |
| Conexiones simultáneas (`zap-threads`) | 2 | 5 | — (más conexiones, más rápido y más carga sobre el pod) |
| Cada regla de ataque | `max-minutes / 4` (5 min) | 2 min | ZAP pasa a la siguiente regla |
| Cada request | 15 s | 15 s | La request se da por fallida y ZAP sigue |
| Espera del escaneo pasivo | 10 min | 10 min | ZAP pasa al escaneo activo |
| Contenedor de ZAP | 35 min | 25 min (`max-minutes` + 15) | Se detiene el contenedor y el step falla con *ZAP no terminó en N min* |

`zap-max-minutes` (1-120) y `zap-threads` (1-10) son inputs del workflow `security-dast`, que los pasa a la action como `max-minutes` y `threads`. Los fija el orquestador, no el repo del servicio. El job completo tiene `timeout-minutes: 180`.

Referencia: en `ms-products-tbd` (13 URLs del OpenAPI, 206 con variantes), con 2 conexiones y sin cortar por límite, el escaneo activo tardó 16 minutos.

### Avance en el log

Mientras ZAP escanea, el log muestra una línea por minuto con el estado del objetivo:

```text
ZAP API scan sobre http://127.0.0.1:18081/v3/api-docs · escaneo activo hasta 10 min (2 min por regla) · 5 conexiones · 15 s por request
2026-12-30 19:44:07,376 Number of Imported URLs: 13
ZAP escaneando · 1 min · http://127.0.0.1:18081 responde HTTP 200
ZAP escaneando · 2 min · http://127.0.0.1:18081 responde HTTP 200
```

Si el objetivo deja de responder (`HTTP 000`), aparece un warning una sola vez: *El objetivo dejó de responder durante el escaneo (¿se cayó el port-forward o el pod?)*. Desde ese momento cada request de ZAP espera sus 15 s, y el escaneo sigue hasta cumplir el límite.

## Fortify ScanCentral DAST con la colección de Postman

Con `DAST_ENGINE=fortify-sc-dast`, el DAST de qa usa Fortify en vez de ZAP. Hay dos modos:

| Modo | Cuándo | Cómo |
|---|---|---|
| Scan settings | Sin la variable `FORTIFY_SCDAST_URL` | `fcli` inicia el escaneo con los settings del servicio (`FORTIFY_SCDAST_SETTINGS`, el CI/CD token de ScanCentral) |
| Colección de Postman | Con `FORTIFY_SCDAST_URL` y una colección en el repo | La API de ScanCentral DAST escanea las requests de la colección |

La colección es `collections/dast.postman_collection.json` si existe y, si no, `collections/smoke.postman_collection.json`, la misma del smoke con Newman. Para DAST conviene una colección propia con más endpoints y métodos de escritura: en qa sí se permiten.

Qué hace la action en modo colección:

1. Busca la aplicación y la versión en ScanCentral (`FORTIFY_SCDAST_APPLICATION`, por defecto el nombre del repo, y `FORTIFY_SCDAST_APPLICATION_VERSION`).
2. Carga el `ScanSettings.xml` base de la action con la URL de qa en los marcadores `URLBASE` y `SERVERPORT` (`host:puerto`).
3. Reemplaza `{{baseUrl}}`, `{{environment}}` y `{{serviceName}}` en una copia de la colección y la carga. No imprime la colección: puede llevar headers.
4. Crea los scan settings del run (`<repo>-<run_id>-<attempt>`), inicia el escaneo y consulta el estado cada 30 s hasta `timeout` (2 h).
5. Al completar publica los resultados en SSC. Falla si el escaneo quedó en `Interrupted`, `FailedToStart` o `Paused`, o si terminó sin requests (la colección no llegó al servicio).

| Variable o secret | Valor |
|---|---|
| `FORTIFY_SCDAST_URL` | URL https de la API de ScanCentral DAST |
| `FORTIFY_SCDAST_APPLICATION` | Aplicación en ScanCentral (vacío = nombre del repo) |
| `FORTIFY_SCDAST_APPLICATION_VERSION` | Versión de la aplicación (obligatoria) |
| `FORTIFY_SSC_TOKEN` (secret) | CIToken de SSC. Reemplaza al usuario y contraseña de WebInspect de los templates anteriores |

Diferencias con los templates de `devsecops-templates`: no lee los workflows del caller con regex, no usa usuario y contraseña, no imprime la colección transformada y verifica el certificado TLS de ScanCentral (si es de una CA interna, el runner debe confiar en ella).

ScanCentral no ejecuta los scripts `pre-request` ni `test` de Postman: si la colección usa variables que se calculan en scripts, el log lo avisa. Cada run crea unos scan settings nuevos en ScanCentral; límpialos cada cierto tiempo desde la consola.

## Qué hace fallar el job

Las reglas son de plataforma (`platform-actions/security/dast-zap/rules.tsv`). El `.zap/` del repo se ignora y deja un warning.

| Regla | Resultado |
|---|---|
| 40012 Cross Site Scripting Reflected | Falla |
| 40018 SQL Injection | Falla |
| 90019 Server Side Include | Falla |
| 90020 Remote OS Command Injection | Falla |
| 10021 X-Content-Type-Options | Warning |
| 10020 X-Frame-Options y 10038 CSP | Se ignoran: una API JSON no tiene UI |

Las excepciones se piden a DevSecOps. El reporte (`report.html` y `report.json`) queda en el artifact `zap-api-<run_id>-<attempt>` durante 30 días.

## Qué muestra el summary del job

**ZAP** (API y baseline):

- **Tabla del escaneo.** Objetivo, contrato usado (publicado o del repo), versión de ZAP, alertas por riesgo, bloqueantes y alertas ignoradas por las reglas de plataforma.
- **Tabla de alertas.** Riesgo, regla, acción (`FAIL`, `WARN` o `IGNORE`), instancias y CWE. Las bloqueantes van primero.
- **Detalle plegado de cada alerta no ignorada.** Descripción, solución, confianza, referencias y hasta 10 instancias (método, URL, parámetro y evidencia).

**Fortify ScanCentral DAST** (con colección o con settings):

- **Tabla del escaneo.** Nombre e id, objetivo, colección, aplicación y versión, estado del escaneo y de la publicación, requests, duración y enlace a los hallazgos de la versión en SSC.
- **Hallazgos por severidad**, si ScanCentral los informa.
- **Resumen del escaneo** de ScanCentral, plegado y sin tokens.

El summary también sale si el escaneo falla o no termina, con el último estado conocido.

**Fortify on Demand** es asíncrono: el summary solo confirma que el escaneo se inició, y los resultados quedan en FoD.

## Varios AKS

El DAST no instala nada en los clústeres. ZAP corre en un contenedor en el runner (`sonar-01`) y ataca el servicio desde afuera, como lo haría un usuario. Con varios AKS, lo que importa es que el escáner llegue al servicio:

| Motor | Dónde corre el escáner | Qué necesita con varios AKS |
|---|---|---|
| ZAP con URL (qa) | Runner `sonar-01` | Que el runner llegue a la `qa-base-url` del servicio, publicada por el ingress de su clúster. Cada repo pasa su propia URL |
| ZAP con port-forward (dev, desactivado) | Runner `sonar-01` | Que el runner llegue a la API del clúster del servicio. El job se conecta al clúster de `aks-cluster-name-<ambiente>`: si los servicios están en varios AKS, define `AKS_CLUSTER_NAME_<AMBIENTE>` a nivel de repo |
| Fortify ScanCentral DAST | Sensor de ScanCentral | Que el sensor llegue a la URL del servicio. Con clústeres en redes distintas, puede hacer falta un sensor por red o abrir la ruta desde el sensor |
| Fortify on Demand DAST | SaaS de Fortify | URL alcanzable desde Fortify on Demand, o FoD Connect hacia la red del clúster |

A diferencia de k6 y Litmus (ver [Carga y caos · Varios AKS](./carga-y-caos.md#varios-aks)), agregar un clúster no requiere instalar nada para el DAST. Solo hay que publicar la URL del servicio o habilitar el acceso a la API del clúster.

## Problemas frecuentes

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| El log se queda en `Number of Imported URLs: N` | El escaneo activo no imprime resultados hasta terminar | El log muestra una línea por minuto; termina en `zap-max-minutes` + 15 como máximo |
| `WARN-NEW: Unexpected Content-Type [100001]` con 404 o 405 | ZAP prueba URLs que inventa (`/api/v1`, o `id` literal en los parámetros de ruta) | Es ruido: no falla el job |
| `WARN-NEW` de `X-Content-Type-Options` o `Cross-Origin-Resource-Policy` | Faltan esos headers en las respuestas | Agregar `X-Content-Type-Options: nosniff` y `Cross-Origin-Resource-Policy: same-origin` en el servicio o en el gateway |
| `responde HTTP 000` y el warning de port-forward | Se cayó el port-forward o el pod se reinició | Los eventos y reinicios del pod en el namespace del servicio |
| *ZAP no terminó en N min* | ZAP no respetó el límite (por ejemplo, el objetivo deja las conexiones abiertas) | El reporte parcial en el artifact y el estado del servicio |
| *El servicio no publica el OpenAPI en … y el repo no tiene …* | El servicio no expone el contrato en `/v3/api-docs` ni en `/q/openapi`, y el repo no tiene `api/openapi.yml` | Publicar el contrato en el servicio o agregarlo al repo |
| *no parece un OpenAPI* | El archivo del repo no tiene `openapi:` ni `swagger:` | La ruta `openapi-path` del caller |
| *El port-forward no respondió en 60 s* | El Service o el puerto no existen, o el pod no está listo | `service-name`, `service-port` y la verificación post-deploy del deploy |
| *encontró hallazgos bloqueantes* | Una regla con `FAIL` encontró algo | `report.html` del artifact |
