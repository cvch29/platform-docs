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
| dev (temporal) | `dast-dev`, después de `deploy-dev` (microservicios AKS) | `kubectl port-forward` al Service, en `http://127.0.0.1:18081` |

- **Sin la variable `DAST_ENGINE`** el job no escanea. Para ZAP: `DAST_ENGINE=zap`.
- **El port-forward solo admite el API scan**, y ZAP lee el OpenAPI en `/v3/api-docs`.
- **El DAST en dev es temporal**, mientras no haya AKS de qa.

## Límite de tiempo

El API scan tiene tres partes: importa las URLs del OpenAPI (`Number of Imported URLs: N`), hace el escaneo pasivo y después el activo, que es el que más tarda. El escaneo activo tiene estos límites:

| Límite | Valor por defecto | Qué pasa al cumplirse |
|---|---|---|
| Escaneo activo completo | 20 min (input `max-minutes` de la action, entre 1 y 120) | ZAP corta el escaneo y entrega el reporte con lo que encontró hasta ese momento |
| Cada regla de ataque | `max-minutes / 4` (5 min) | ZAP pasa a la siguiente regla |
| Cada request | 15 s | La request se da por fallida y ZAP sigue |
| Espera del escaneo pasivo | 10 min | ZAP pasa al escaneo activo |
| Contenedor de ZAP | `max-minutes` + 15 (35 min) | Se detiene el contenedor y el step falla con *ZAP no terminó en 35 min* |

El job completo tiene `timeout-minutes: 180`, pero con estos límites un escaneo normal termina en menos de 40 minutos.

### Avance en el log

Mientras ZAP escanea, el log muestra una línea por minuto con el estado del objetivo:

```text
ZAP API scan sobre http://127.0.0.1:18081/v3/api-docs · escaneo activo hasta 20 min (5 min por regla) · 15 s por request
2026-12-30 19:44:07,376 Number of Imported URLs: 13
ZAP escaneando · 1 min · http://127.0.0.1:18081/v3/api-docs responde HTTP 200
ZAP escaneando · 2 min · http://127.0.0.1:18081/v3/api-docs responde HTTP 200
```

Si el objetivo deja de responder (`HTTP 000`), aparece un warning una sola vez: *El objetivo dejó de responder durante el escaneo (¿se cayó el port-forward o el pod?)*. Desde ese momento cada request de ZAP espera sus 15 s, y el escaneo sigue hasta cumplir el límite.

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

## Problemas frecuentes

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| El log se queda en `Number of Imported URLs: N` | Antes del límite de tiempo: el escaneo activo no imprime nada mientras corre | Con el límite, el log muestra una línea por minuto y termina en 35 min como máximo |
| `responde HTTP 000` y el warning de port-forward | Se cayó el port-forward o el pod se reinició | Los eventos y reinicios del pod en el namespace del servicio |
| *ZAP no terminó en 35 min* | ZAP no respetó el límite (por ejemplo, el objetivo deja las conexiones abiertas) | El reporte parcial en el artifact y el estado del servicio |
| *El port-forward no respondió en 60 s* | El Service o el puerto no existen, o el pod no está listo | `service-name`, `service-port` y la verificación post-deploy del deploy |
| *encontró hallazgos bloqueantes* | Una regla con `FAIL` encontró algo | `report.html` del artifact |
