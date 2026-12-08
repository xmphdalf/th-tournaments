FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 SCARF_ANALYTICS=false

FROM base AS build
COPY package*.json ./
RUN npm ci
COPY . .
# Generation and compilation need a well-formed URL, but never connect at build time.
RUN DATABASE_URL=postgresql://build@localhost/build npx prisma generate && DATABASE_URL=postgresql://build@localhost/build BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET="$(openssl rand -hex 32)" npm run build

FROM base
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
CMD ["npm","start"]
