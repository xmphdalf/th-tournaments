---
paths:
  - "src/app/**"
  - "src/lib/**"
  - "prisma/**"
---

# Roles, permissions and data

- Roles: **Viewer** (any signed-in techholding.co user), **Player** (registered in the tournament), **Scorer** (assigned to matches), **Admin**. A person can be Player + Scorer, or Admin + Player. Enforce on the server in every route handler / server action; hiding a button is not security.
- Sign-in: Google work accounts on `ALLOWED_EMAIL_DOMAIN` only. A registration is linked to a user by work email (lower-cased).
- Registrations come in as the Google Form CSV on the New tournament page. Import is **idempotent**: re-uploading the same file must not duplicate people; the latest submission per email wins.
- Schema changes go through `prisma migrate dev` with a descriptive name. Never edit an applied migration.
- Never log or expose phone numbers outside Admin screens.
