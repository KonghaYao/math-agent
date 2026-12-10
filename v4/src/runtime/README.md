# Runtime replay and recovery (offline)

V4 keeps only the offline replay and recovery helpers. The loopback relay, supervisor/server, worker, session databases and Codex-host dispatch from the V3 archive are historical material under `.archive/versions/v3/runtime/`. They are not part of the V4 core and are not started here.

## Offline checks

Run from `v4/` with Node 22.18+ (Node 24 recommended). Install the SDK once:

```sh
cd v4
npm install
node --test tests/runtime/replay.test.ts
node src/runtime/replay.ts fixtures/runtime/smoke
```

The smoke fixture contains one two-turn echo route and six simultaneous identical prompts on six routes. A local operator echoed the payloads; no researcher or math score is attributable to these seven native sessions. The tests also check altered answers, pending routes, swapped wire identifiers, damaged proofs and missing history.

`replay.ts` validates the exact request and answer, versioned transport records, ordered projected messages, session/turn IDs, proof chain and saved audit metadata. It cannot query a closed deployment, recheck private provider requests, authenticate an unsigned archive, or detect wholesale rewriting or removal of all records for a seat. Retain a separately trusted manifest. Private provider requests remain outside the operator archive because they include system text. No private thought content is needed.

## Recovery helper

`recovery.ts` exports the pure `requireCurrentWire` check used by offline tests. It quarantines a pending wire ID that survives a restart rather than treating it as a live request; transport and native checks still apply. Historical Case 29 manual recovery and restart evidence remain archived; V4 contains no live restart script or supervisor.

## Not in v4 core

- No relay, gateway, PostgreSQL session databases or key/queue management.
- No Codex-host dispatch, host receipts or live Mini runner.
- The archived scripts are reference material only; do not publish private state or treat archived transport receipts as independent attestation.
