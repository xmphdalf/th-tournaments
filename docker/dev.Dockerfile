# Dev image for `make up` (compose.yaml); the production image is the root Dockerfile. The source is mounted at runtime;
# the image only holds Node and a warm node_modules.
FROM node:22-bookworm-slim

# Prisma's migration engine needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund \
  && sha256sum package-lock.json | cut -d' ' -f1 > node_modules/.lock-hash

ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
ENTRYPOINT ["sh", "docker/dev-entrypoint.sh"]
