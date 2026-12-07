# TH Tournaments: local commands. Run `make` to list them.
#
#   make setup && make dev   Postgres in Docker, the app on your machine (fastest reloads)
#   make up                  everything in Docker, no local Node needed

COMPOSE := docker compose
DB_VOLUME := th-tournaments_db-data

.DEFAULT_GOAL := help
.PHONY: help setup dev up down logs db migrate seed studio psql db-reset generate check test lint format

##@ Run

setup: .env ## First run: install packages, start Postgres, migrate, load sample data
	npm install
	@$(MAKE) --no-print-directory db
	npx prisma generate
	npx prisma migrate deploy
	npm run db:seed
	@echo "\nReady. Run: make dev"

dev: db ## Run the app on your machine at http://localhost:3000
	npm run dev

up: .env ## Run Postgres and the app in Docker at http://localhost:3000
	$(COMPOSE) up -d --build
	@echo "\nStarting on http://localhost:3000. First start takes a minute; follow it with: make logs"

down: ## Stop the Docker containers (data is kept)
	$(COMPOSE) down

logs: ## Follow the Docker logs
	$(COMPOSE) logs -f

##@ Database

db: ## Start Postgres in Docker and wait until it's ready
	$(COMPOSE) up -d --wait db

migrate: db ## Create and apply a migration after a schema change: make migrate name=add_venue_notes
	npx prisma migrate dev $(if $(name),--name $(name),)
	npx prisma generate

seed: db ## Load the mock sample data (Kaushik, Neha, "TH Office Games · Dec 2026")
	npm run db:seed

studio: db ## Browse the data in Prisma Studio
	npm run db:studio

psql: db ## Open a psql shell on the local database
	$(COMPOSE) exec db psql -U th -d th_tournaments

db-reset: ## Wipe the local database, then migrate and seed again
	@printf "This deletes all data in the local Docker database. Continue? [y/N] "; \
		read ans; [ "$$ans" = y ] || [ "$$ans" = Y ] || { echo "Cancelled."; exit 1; }
	$(COMPOSE) rm -sf db
	docker volume rm $(DB_VOLUME)
	@$(MAKE) --no-print-directory db
	npx prisma migrate deploy
	npm run db:seed

##@ Code

generate: ## Regenerate the Prisma client after editing prisma/schema.prisma
	npx prisma generate

check: ## Typecheck, lint and test (must pass before anything is done)
	npm run check

test: ## Run the tests
	npm test

lint: ## Lint
	npm run lint

format: ## Format everything with Prettier
	npm run format

# Copy .env.example once, with a fresh Better Auth secret. Never overwrites your .env.
.env:
	sed "s|generate-a-long-random-string|$$(openssl rand -hex 32)|" .env.example > .env
	@echo "Created .env. Add the Google OAuth keys to sign in."

help:
	@awk 'BEGIN { FS = ":.*## " } \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) } \
		/^[a-z-]+:.*## / { printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo
