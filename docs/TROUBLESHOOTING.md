# Troubleshooting

## Missing MONGO_URI

Copy `.env.example` to `.env`, set `MONGO_URI`, and verify with:

```bash
npm run check-env
```

## HTTP 403 on DELETE /api/clearAll

`DISABLE_CLEAR_ALL=true` intentionally blocks bulk archive deletion with HTTP `403`. Disable it only in isolated local development environments.

## CORS Errors in Browser

If `CORS_ORIGIN` is set, include every allowed frontend origin as a comma-separated list without trailing slashes. Leave `CORS_ORIGIN` empty to allow all origins locally.

## Verifying a Running Server

```bash
npm run check-health
```

## Recovering Data from Backup

```bash
npm run restore-db
```

Pass `--replace` only when you intentionally want to overwrite existing collections.
