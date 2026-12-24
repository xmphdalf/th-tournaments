# Deploying Tournaments

Tournaments is one Docker image and one Postgres database (16 or newer). It stores no files,
sends no email and runs no scheduled jobs, so any host that runs a container next to Postgres can
run it. Switching hosts is a deployment choice; the code doesn't change.

Every host needs the same three things:

1. **Run the image** built from the root `Dockerfile`, on port 3000 (or the host's `PORT`).
2. **Run `npm run release` before each new version starts**, with the same settings. It applies
   the database migrations, creates the first admin from `PILOT_ADMIN_EMAIL` and
   `PILOT_ADMIN_PASSWORD` (once; later runs keep that account as it is) and imports cricket history
   when `CRICKET_HISTORY` is set. It fails, and the deploy should stop, when the database can't
   be reached or the first admin's settings are missing.
3. **Check `GET /api/health`.** It answers 200 once the migrations have run, and 503 before.

## Settings

Set these in the host's environment. `.env.example` lists them all with notes.

| Setting | Needed | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string. Add `?sslmode=require` where the host needs TLS. |
| `BETTER_AUTH_URL` | Yes | The site's public HTTPS address, e.g. `https://play.example.com`. Also used in shared links. |
| `BETTER_AUTH_SECRET` | Yes | A long random string (`openssl rand -hex 32`). Keep it the same across deploys. |
| `PILOT_ADMIN_EMAIL`, `PILOT_ADMIN_PASSWORD` | Yes, for the release step | The first admin. The password is 8 to 128 characters. |
| `ALLOWED_EMAIL_DOMAIN` | No | Only addresses in this domain can sign in, e.g. `example.com`. Empty: any address. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Turns on Google sign-in. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL` | No | Name, sign-in line and logo. Defaults: "Tournaments" and the built-in mark. |
| `APP_BRAND_COLOR`, `APP_BRAND_COLOR_DARK`, `APP_BRAND_COLOR_TINT` | No | Brand colours as hex. |
| `APP_TIME_ZONE`, `APP_LOCALE` | No | Time zone for all dates and times (default `Asia/Kolkata`) and page language (default `en-IN`). |
| `CRICKET_HISTORY`, `CRICKET_CARDS`, `CRICKET_SCORE_NAME` | No | Content for the cricket Coming soon page. |

Name, logo, colour and time zone are read when the server starts a request, not when the image is
built, so one image serves any installation.

## Railway

`railway.toml` already holds the settings: it builds the `Dockerfile`, runs `npm run release` as
the pre-deploy command, starts with `npm start` and checks `/api/health`.

1. New project → Deploy from GitHub repo, and add a PostgreSQL database.
2. On the web service, set `DATABASE_URL` to the database's private URL (`${{Postgres.DATABASE_URL}}`),
   `BETTER_AUTH_URL` to the service's public domain, and the other settings above.
3. Deploy. Each later push to the branch the service follows deploys again, release step first.

## AWS

**ECS on Fargate with RDS** (or App Runner for a simpler setup):

1. Create an RDS for PostgreSQL instance (16 or newer) in a private subnet.
2. Build and push the image to ECR: `docker build -t tournaments . && docker tag ... && docker push ...`.
3. Create a task definition from the image: container port 3000, the settings above (secrets from
   Secrets Manager or SSM Parameter Store), and optionally the image's health check.
4. Create a second task definition, or reuse the first with the command `npm run release`, and run
   it as a one-off task (`aws ecs run-task`) before each service update. In a pipeline, run it as
   the step before `aws ecs update-service`.
5. Create the service behind an Application Load Balancer with HTTPS. Target group health check:
   `/api/health`. The ALB sends `X-Forwarded-For` and `X-Forwarded-Proto`, which the app reads.

**App Runner:** source from the ECR image, port 3000, health check path `/api/health`, and a VPC
connector to reach RDS. Run the release step as an ECS one-off task or from CI before the new
image is deployed.

## Google Cloud

**Cloud Run with Cloud SQL for PostgreSQL:**

1. Create a Cloud SQL for PostgreSQL instance (16 or newer) and a database.
2. Build the image: `gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/REPO/tournaments`.
3. Create a Cloud Run job for the release step, from the same image, with the command
   `npm,run,release`, the settings above and the Cloud SQL connection
   (`--set-cloudsql-instances`). Execute it before each deploy:
   `gcloud run jobs execute tournaments-release --wait`.
4. Deploy the service from the image with the same settings and connection. Cloud Run sets `PORT`;
   the app listens on it. With the Cloud SQL connection, `DATABASE_URL` uses the socket, e.g.
   `postgresql://USER:PASSWORD@localhost/DB?host=/cloudsql/PROJECT:REGION:INSTANCE`.
5. Map your domain to the service and set `BETTER_AUTH_URL` to it.

## Your own server (Docker Compose)

`compose.prod.yaml` runs Postgres, the release step and the app:

```bash
cp .env.example .env   # fill in the settings, plus POSTGRES_PASSWORD
docker compose -f compose.prod.yaml up -d --build
```

The release service runs to completion before the app starts. Put a reverse proxy with HTTPS
(Caddy, nginx, Traefik) in front of port 3000, and back up the `db-data` volume.

## More than one server

One server is the default everywhere above. With two or more behind a load balancer, everything
still works (sessions and data are in Postgres), but Better Auth keeps its sign-in rate limit in
each server's memory, so the limit applies per server.
