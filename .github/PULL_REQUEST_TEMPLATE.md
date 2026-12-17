# PR template — SnapTrack

## What does this PR change?

<!-- feature / fix / docs / connector / refactor / test / chore -->

## Connector checklist (delete if not adding a connector)

- [ ] Lives in `src/connectors/tier<N>/<id>.ts`, implements `MusicSourceConnector`
- [ ] Imports ONLY `connector` / `types` / `lib/*` — no other connector, no orchestrator
- [ ] Registered in `src/connectors/index.ts` (`CONNECTOR_META` + `TIER_IMPORTS`)
- [ ] `cachedSearch()` used for identical queries; `ctx.signal` respected
- [ ] CORS: `corsEnabled` truthful; JSONP only when officially supported; **no proxy
      workarounds** — non-CORS sources ship disabled with a self-hosted-proxy note
- [ ] No key material in code/log/fixtures; key (if needed) read from Settings only
- [ ] `downloadUrl` exposed only when the source explicitly permits downloads
- [ ] Meta entry matches implementation; README "bring your own API keys" row updated
- [ ] Parsing logic unit-tested; `lint + typecheck + test + build` green

## General checklist

- [ ] Conventional Commit title (`feat: ...`, `fix: ...`, `docs: ...`)
- [ ] Works in light AND dark themes — colors only via design tokens
- [ ] Keyboard accessible; ARIA labels on new controls; live regions where needed
- [ ] No secrets, no proprietary/pirated content, no new runtime env vars
- [ ] CSP unchanged or updated deliberately (documented in PR)
- [ ] Screenshots attached for UI changes (light + dark)
