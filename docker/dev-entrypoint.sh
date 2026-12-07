#!/bin/sh
# Starts the app container (compose.yaml → app): keeps node_modules in step with
# package-lock.json, applies migrations, seeds an empty database, then runs `next dev`.
set -e

lock_hash=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.lock-hash 2>/dev/null)" != "$lock_hash" ]; then
  echo "package-lock.json changed, installing packages..."
  npm install --no-audit --no-fund
  echo "$lock_hash" > node_modules/.lock-hash
fi

npx prisma generate
npx prisma migrate deploy

people=$(node -e '
  const { Client } = require("pg");
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  c.connect()
    .then(() => c.query(`select count(*)::int as n from "Person"`))
    .then((r) => { console.log(r.rows[0].n); return c.end(); });
')
if [ "$people" = "0" ]; then
  echo "Empty database, loading sample data..."
  npm run db:seed
fi

exec npm run dev -- --hostname 0.0.0.0
