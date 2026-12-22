# ADR 0003: Default Restore Mode Uses Upsert

- **Status:** Accepted
- **Context:** Blindly wiping collections before restoring a backup risks unnecessary data loss during recovery tests.
- **Decision:** `scripts/restoreDb.js` defaults to `replaceOne` with `upsert: true` keyed by `_id`. Full collection replacement requires passing `--replace` explicitly.
- **Consequences:** Safer day-to-day restores while still supporting clean snapshot resets when intended.
