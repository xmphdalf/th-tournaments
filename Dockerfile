# Production image: the whole app (site, scorer and admin screens, API, /docs) on Node 22.
# Runs the same on any container host (Railway, AWS ECS or App Runner, Google Cloud Run,
# Kubernetes, a server with Docker). See docs/deploy.md.
#   docker build -t tournaments .
#   docker run --env-file .env -p 3000:3000 tournaments              # the app
#   docker run --env-file .env tournaments npm run release           # before each new version
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 SCARF_ANALYTICS=false

FROM base AS build
COPY package*.json ./
RUN npm ci
COPY . .
# Generation and compilation need a well-formed URL, but never connect at build time. Name, logo,
# colour and time zone are read when the server runs, so one image serves any installation.
RUN DATABASE_URL=postgresql://build@localhost/build npx prisma generate && DATABASE_URL=postgresql://build@localhost/build BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET="$(openssl rand -hex 32)" npm run build

FROM base
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
# Hosts that read the image's health check use the same route as their own checks.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm","start"]
