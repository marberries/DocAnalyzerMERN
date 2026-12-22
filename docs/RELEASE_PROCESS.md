# Release Process

1. Update version in `package.json` following SemVer.
2. Add release notes under the matching heading in `CHANGELOG.md`.
3. Run local checks:

```bash
node scripts/checkSyntax.js
npm test
docker compose -f docker-compose.yml config --quiet
```

4. Commit release changes, create an annotated tag (`git tag -a vX.Y.Z -m "Release vX.Y.Z"`), and push both `main` and the tag.
5. Coordinate client version sync with `DocAnalyzerClient` when API contracts change.
