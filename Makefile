.PHONY: up down ps logs config health inspect-db backup-db restore-db syntax test verify

up:
	docker compose up -d --build

down:
	docker compose down

ps:
	docker compose ps

logs:
	docker compose logs -f --tail=100

config:
	docker compose -f docker-compose.yml config --quiet

health:
	curl -sS "http://127.0.0.1:3000/api/health?checkAi=true" && echo ""

inspect-db:
	docker compose exec backend npm run inspect-db

backup-db:
	npm run backup-db

restore-db:
	npm run restore-db

syntax:
	node scripts/checkSyntax.js

test:
	npm test

verify:
	node scripts/checkSyntax.js && npm test && docker compose -f docker-compose.yml config --quiet
