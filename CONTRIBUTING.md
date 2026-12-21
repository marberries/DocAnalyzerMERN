# Contributing

## Requirements

- Node.js `22` (see `.nvmrc`)
- MongoDB connection string in `.env` (`MONGO_URI`)

## Local Checks

Run these checks before opening a pull request:

```bash
npm run check-env
node scripts/checkSyntax.js
npm test
```

## Guidelines

- Keep commits small and focused on one logical change.
- Never commit `.env`, `backups/`, or uploaded files inside `uploads/`.
- Update `docs/` or `CHANGELOG.md` when API routes or environment variables change.
