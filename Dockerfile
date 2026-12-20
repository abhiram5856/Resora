# Full-stack single-container build for RESORA (Java 17 + React SPA + FastAPI + Redis)
FROM maven:3.9-eclipse-temurin-17 AS java-builder
WORKDIR /build/resora-engine
COPY resora-engine/pom.xml .
RUN mvn dependency:go-offline -B
COPY resora-engine/src ./src
RUN mvn package -DskipTests -B

FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /build/resora-frontend
COPY resora-frontend/package.json resora-frontend/package-lock.json ./
RUN npm ci
COPY resora-frontend/ .
ENV VITE_API_BASE=""
RUN npm run build

FROM eclipse-temurin:17-jre-jammy
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip redis-server \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY resora-backend/requirements.txt ./resora-backend/requirements.txt
RUN pip3 install --no-cache-dir --upgrade pip \
    && pip3 install --no-cache-dir -r ./resora-backend/requirements.txt
COPY --from=java-builder /build/resora-engine/target/resora-engine.jar ./resora-engine/target/resora-engine.jar
COPY resora-engine/results ./resora-engine/results
COPY --from=frontend-builder /build/resora-frontend/dist ./resora-frontend/dist
COPY resora-backend ./resora-backend

ENV RESORA_JAR=/app/resora-engine/target/resora-engine.jar \
    RESORA_JAVA_BIN=java \
    RESORA_JAVA_OPTS="-Xms32m -Xmx160m -XX:+UseSerialGC" \
    RESORA_RESULTS_DIR=/app/resora-engine/results \
    RESORA_FRONTEND_DIST=/app/resora-frontend/dist \
    RESORA_DB_PATH=/tmp/resora.db \
    RESORA_REDIS_URL=redis://127.0.0.1:6379/0 \
    RESORA_REDIS_MAX_MB=48

WORKDIR /app/resora-backend
EXPOSE 8000
CMD ["sh", "-c", "redis-server --daemonize yes --bind 127.0.0.1 --port 6379 --dir /tmp --save \"\" --appendonly no --maxmemory 32mb --maxmemory-policy allkeys-lru && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
