---
title: "Build Java con Maven Wrapper"
sidebar_label: "Build Java (Maven Wrapper)"
sidebar_position: 6.9
description: "Estándar del Maven Wrapper en los repos Java: qué archivos versionar, cómo apuntarlo a Nexus, cómo elige Maven el pipeline y qué significan sus avisos."
---

Los repos Java compilan con el **Maven Wrapper** (`./mvnw`): el repo fija la versión de Maven y el build usa la misma en tu máquina y en el pipeline, sin depender de lo que tenga instalado el runner. Es lo que generan Spring Initializr y Quarkus.

## Qué versionar

| Archivo | Para qué |
|---|---|
| `mvnw` | Script del wrapper (Linux y macOS) |
| `mvnw.cmd` | Script del wrapper (Windows) |
| `.mvn/wrapper/maven-wrapper.properties` | Versión de Maven y de dónde se descarga (`distributionUrl`). **Sin este archivo `mvnw` no funciona** |

No versiones `.mvn/wrapper/maven-wrapper.jar`: el wrapper lo descarga solo. Con el wrapper 3.3 en modo `only-script` ya no se usa.

Para generarlo o actualizarlo, en una máquina con Maven:

```bash
mvn wrapper:wrapper -Dmaven=3.9.9 -Dtype=only-script
git add mvnw mvnw.cmd .mvn/wrapper/maven-wrapper.properties
```

Si el `.gitignore` excluye `.mvn/`, agrega la excepción `!.mvn/wrapper/maven-wrapper.properties`.

## Descargar Maven desde Nexus

Por defecto `distributionUrl` apunta a `repo.maven.apache.org`. Si los runners no tienen salida a internet, o para que todo pase por el mirror, apúntalo al grupo Maven de Nexus:

```properties title=".mvn/wrapper/maven-wrapper.properties"
distributionUrl=https://<nexus>/repository/maven-group/org/apache/maven/apache-maven/3.9.9/apache-maven-3.9.9-bin.zip
```

## Cómo elige Maven el pipeline

Las actions que llaman a Maven (build y tests, metadata del proyecto, versión y publicación de librerías, Checkstyle, SonarQube, CodeQL y Karate) eligen así:

1. Si el repo tiene `mvnw` **y** `.mvn/wrapper/maven-wrapper.properties`: `./mvnw`.
2. Si no: el `mvn` instalado en el runner.
3. Si tampoco hay `mvn`: el job falla con *No hay Maven*.

`java/setup` guarda en caché la distribución que descarga el wrapper (`~/.m2/wrapper`), con la misma regla que la caché de dependencias: escribe solo el build de dev en `main`, lee en el resto y no la usa en prod ni en tags. La key cambia cuando cambia el properties, así que subir la versión de Maven descarga la nueva una sola vez.

## Avisos del build

| Aviso | Qué pasa | Qué hacer |
|---|---|---|
| `mvnw sin .mvn/wrapper/maven-wrapper.properties: no funciona y se usa el mvn del runner` | El repo tiene el script pero no el properties: `mvnw` fallaría | Versionar el properties (ver [Qué versionar](#qué-versionar)) |
| `El repo no tiene Maven Wrapper: se usa el mvn del runner` | El build usa la versión de Maven del runner | Agregar el wrapper completo |
| `No hay Maven: agrega el Maven Wrapper al repo …` (error) | Ni wrapper completo ni `mvn` en el runner | Agregar el wrapper completo |

Los avisos no hacen fallar el job: mientras el repo no tenga el wrapper completo, el build sigue con el `mvn` del runner.
