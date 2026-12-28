FROM maven:3-eclipse-temurin-25 AS build
WORKDIR /app
COPY proto ./proto
COPY services/inventory/pom.xml ./services/inventory/
COPY services/inventory/src ./services/inventory/src
RUN --mount=type=cache,target=/root/.m2 \
  mvn -B -ntp -f services/inventory/pom.xml package -Dmaven.test.skip=true

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
COPY --from=build /app/services/inventory/target/inventory-0.0.1-SNAPSHOT.jar inventory.jar
RUN adduser -D inventory
USER inventory
EXPOSE 9090
CMD ["java", "-jar", "inventory.jar"]
