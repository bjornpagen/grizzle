# Verdicts: dup-live
Status: stop | Cost: $2.27 (sum across all attempts)

First call ended length with 2,169 chars ($1.19); cont-1 finished it (stop, $1.08); combined.md is both. Checked against grizzle origin/main 7f53010b.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | An invalidated slot is never dropped, so the leader cannot make it again as slotInvalidated promises (`packages/grizzle/src/adapter/live/leader.ts :: SlotCheck, candidacy; packages/engine/src/program/live.ts :: slotPosition`) | PROVED | engine program/live.ts slotPosition filters `coalesce(invalidation_reason, '') = ''`, so an invalidated slot that still stands reads as `absent`; leader.ts SlotCheck has only stands \| absent and candidacy then runs `replication.run(running.createSlot)`, which its own header says 'fails where an invalidated one still stands'; no drop of a slot appears in leader.ts (grep), dropLiveSlot exists only in physical/ddl/live.ts for migrations. engine live/events.ts unavailableCauses: 'slotInvalidated: ... its live leader makes it again' (retry safe). So every candidacy fails the same way after an invalidation. | Land |
| 2 | Releasing LiveSource.layer ends live reads as failed (LeaderDied) rather than layerReleased (`packages/grizzle/src/adapter/live/listen.ts :: leading, endedBy; packages/grizzle/src/adapter/live/subscriptions.ts :: makeSubscriptions`) | PROVED | listen.ts leading reports every exit of the candidacy, an interruption included, as `sink.lost(new LeaderFailed({ reason: endedBy(exit) }))`, endedBy turning an interrupt-only cause into LeaderDied; call-error.ts leaderCallError maps LeaderDied to `messageErrors.failed` (retry never). The candidacy is forked into the same layer scope (listen.ts:188 `leading(leader, candidacy(candidate), layer)`) after the generation's run (subscriptions.ts generationNow forkIn layer), so at release it is interrupted first and the generation is already lost when run's ensuring sends sourceClosed (layerReleased, retry safe). The register-after-release hang and the fanoutSource.open hang were not established and are not part of this verdict. | Land |
| 3 | A live read's run failure or token expiry does not end its subscription (`packages/grizzle/src/adapter/live/subscriptions.ts :: register (once, live, next)`) | PROVED | When rerun returns `{ kind: 'ended' }` (a failed read or `expired` from expiring), `once` returns `eventsOf(ran)` (error then end) and `live` ends its paginate, but neither calls endSubscription: subscription.state stays clean or marked, the subscription stays in generation.index, `state` reports clean, and a later `turn` while marked runs the read again and emits events after the answer's end. The other parts (expiry not applied while awaiting generation.opened, the opening/provisional initial, handout of initial) were not established. | Land |
| 4 | The same cause has a different retry class on the listener and the leader paths (`packages/grizzle/src/adapter/live/call-error.ts :: leaderCallError, watchReading, serverCallError`) | PROVED | call-error.ts watchReading maps the listener's SecretUnreadable, InputTooLarge and UnreadableAnswer to failed (retry never, 'which meet the same refusal again'), while leaderCallError maps the leader's SecretUnreadable, InputTooLarge, UnreadableAnswer, MessageUnreadable, ChangesUnroutable to unavailable('leaderFailed') (retry safe); its own doc gives DriverFailure 'which every candidacy meets again' failed by that rule. ServerError is failed in the read and apply readings (lines 122, 154) and unavailable(otherSqlstate) for a SQLSTATE outside serverCauses on the watch path (serverCallError). | Land |
| 5 | An authenticated batch that does not parse is dropped as if forged (`packages/engine/src/live/notify.ts :: openPayload; packages/grizzle/src/adapter/live/listen.ts :: fanoutSource`) | PROVED | notify.ts openPayload returns the same LiveTextRefused for a payload that fails base64 or the seal and for one whose seal held but whose text batchNotifications refuses (it defects only on invalid UTF-8); listen.ts fanoutSource does `if (!opened.ok) { return }`, so a batch sealed under the installation's secret and malformed is silently lost with every key in it. | Land |
| 6 | 32-bit pgoutput xids compared with 64-bit snapshot ids across wraparound (`packages/grizzle/src/adapter/live/pgoutput.ts :: messageOf; packages/engine/src/live/replication.ts :: placement`) | DISPROVED | engine live/replication.ts placement lifts the 32-bit id to the full id nearest the horizon: `snapshot.horizon + BigInt.asIntN(32, BigInt(xid) - snapshot.horizon)`, as transam.h's TransactionIdPrecedes, before comparing. | Drop |
| 7 | Keyed routing assumes bind text equals walsender output text; schema dropped (`packages/grizzle/src/adapter/live/router.ts :: routeKeys; packages/grizzle/src/adapter/live/changes.ts`) | DISPROVED | engine ir/scalar.ts `routable` is exactly that table: a carrier routes only where PostgreSQL's ::text under any session settings is the codec's canonical text (numeric, float, money, date, inet... are false), and logical/routes.ts admits routes only on routable carriers. Every published table is in the installation's one schema (physical/ddl/live.ts publishedTables over b.names.relation, the publication and secret in b.schema), so the bare name identifies it. | Drop |
| 8 | FULL-identity tables published whole omit stored generated columns (`packages/engine/src/physical/ddl/live.ts :: publishedTables`) | DISPROVED | engine sql/print.ts createPublication always prints `WITH (publish_generated_columns = stored)`, and generated fields are `GENERATED ALWAYS AS (...) STORED` (physical/ddl/tables.ts). | Drop |
| 9 | LiveSource.layer accepts a login with no live source (unsourced) (`packages/grizzle/src/adapter/pool/live.ts :: makeLiveSource; packages/grizzle/src/adapter/live/subscriptions.ts :: unsourced`) | OPEN | makeLiveSource returns `unsourced` for `source.kind === 'none'`, documented: 'so a generic program may provide it where no layer needs it'; a LiveSource built over a login that serves no read, provided beside a read-serving DbLayer of the same base, fails each live read at runtime (Unsourced, failed). The tables part is refuted: servedLiveOf builds the installation's one live source (engine program/live.ts), so its tables are installation-wide. Options: (a) Keep unsourced: a generic program can always provide LiveSource.layer; cost: a mis-wired login is found only at the first live read, as a failed call. (b) Refuse a login whose served file holds no live source, in LiveSource.layer's type and at its config stage, deleting unsourced; cost: a program generic over logins must decide whether to provide the layer, by the login's type. | Owner decision |
| 10 | Each candidacy opens its ordinary session before waiting on the advisory lock (`packages/grizzle/src/adapter/live/leader.ts :: candidacy`) | PROVED | candidacy: `const replication = yield* connectReplication(connection); const session = yield* connectSession(connection); yield* replication.run(running.source.lock)`, so every standby process holds an idle backend (and is exposed to idle_session_timeout) for as long as it waits for leadership. The shared-session part (streamed's ServerError recovery running beside rounds on leading.session inside deadlined) was not established: it depends on wire/session.ts's handling of statements from two fibers. | Land |
| 11 | grantReplicationRight reports any failure as DecoderUnreplicated; grants as two booleans (`packages/grizzle/src/adapter/migrate/live.ts :: grantReplicationRight, ReplicationGrants`) | PROVED | grantReplicationRight: `Effect.mapError(session.apart([...]), () => refused)` turns a lost connection or any server error into DecoderUnreplicated, discarding it; ReplicationGrants is `{ attribute: boolean; membership: boolean }` read as attribute ? 'attribute' : 'rdsReplication' or refused when neither. decoderRole's over-long fallback is documented ('or the name past the longest one') and the CLI's withinBound refuses such a prefix first, so that part is dropped. | Land |
| 12 | pgoutput's old image is a boolean plus an optional (`packages/grizzle/src/adapter/live/pgoutput.ts :: OldImage, Message; packages/grizzle/src/adapter/live/changes.ts :: sidesOf, replacedOf`) | PROVED | pgoutput.ts OldImage is `{ whole: boolean; tuple }` and update's `previous: OldImage \| undefined`, three wire tags (O, K, none) as a flag and an absence, so changes.ts branches on `message.previous === undefined` and then `previous.whole`. The negative-count and reply-flag parts are dropped: the stream is PostgreSQL's answer to grizzle's own START_REPLICATION, read as trusted. | Land |

## 1. An invalidated slot is never dropped, so the leader cannot make it again as slotInvalidated promises

Evidence: engine program/live.ts slotPosition filters `coalesce(invalidation_reason, '') = ''`, so an invalidated slot that still stands reads as `absent`; leader.ts SlotCheck has only stands | absent and candidacy then runs `replication.run(running.createSlot)`, which its own header says 'fails where an invalidated one still stands'; no drop of a slot appears in leader.ts (grep), dropLiveSlot exists only in physical/ddl/live.ts for migrations. engine live/events.ts unavailableCauses: 'slotInvalidated: ... its live leader makes it again' (retry safe). So every candidacy fails the same way after an invalidation.

Proposed fix: Make the slot check answer stands | invalidated | absent and give the served live source a drop command for its own slot, so an invalidated slot is fanned out as invalidated, dropped and made again; the absent arm no longer hides a standing invalidated slot.

Files: `packages/grizzle/src/adapter/live/leader.ts`, `packages/engine/src/program/live.ts`, `packages/engine/src/live/replication.ts`

## 2. Releasing LiveSource.layer ends live reads as failed (LeaderDied) rather than layerReleased

Evidence: listen.ts leading reports every exit of the candidacy, an interruption included, as `sink.lost(new LeaderFailed({ reason: endedBy(exit) }))`, endedBy turning an interrupt-only cause into LeaderDied; call-error.ts leaderCallError maps LeaderDied to `messageErrors.failed` (retry never). The candidacy is forked into the same layer scope (listen.ts:188 `leading(leader, candidacy(candidate), layer)`) after the generation's run (subscriptions.ts generationNow forkIn layer), so at release it is interrupted first and the generation is already lost when run's ensuring sends sourceClosed (layerReleased, retry safe). The register-after-release hang and the fanoutSource.open hang were not established and are not part of this verdict.

Proposed fix: Make the candidacy's end a closed union (failed with a LeaderReason | interrupted) and have an interrupted candidacy release the leadership without losing the sink, so the layer's own close is the one loss and reads end as layerReleased.

Files: `packages/grizzle/src/adapter/live/listen.ts`, `packages/grizzle/src/adapter/live/subscriptions.ts`

## 3. A live read's run failure or token expiry does not end its subscription

Evidence: When rerun returns `{ kind: 'ended' }` (a failed read or `expired` from expiring), `once` returns `eventsOf(ran)` (error then end) and `live` ends its paginate, but neither calls endSubscription: subscription.state stays clean or marked, the subscription stays in generation.index, `state` reports clean, and a later `turn` while marked runs the read again and emits events after the answer's end. The other parts (expiry not applied while awaiting generation.opened, the opening/provisional initial, handout of initial) were not established.

Proposed fix: Route every terminal turn (failed run, expiry) through endSubscription so the subscription's state becomes ended once, which once, next and state then read; delete the paths that return an end without it.

Files: `packages/grizzle/src/adapter/live/subscriptions.ts`

## 4. The same cause has a different retry class on the listener and the leader paths

Evidence: call-error.ts watchReading maps the listener's SecretUnreadable, InputTooLarge and UnreadableAnswer to failed (retry never, 'which meet the same refusal again'), while leaderCallError maps the leader's SecretUnreadable, InputTooLarge, UnreadableAnswer, MessageUnreadable, ChangesUnroutable to unavailable('leaderFailed') (retry safe); its own doc gives DriverFailure 'which every candidacy meets again' failed by that rule. ServerError is failed in the read and apply readings (lines 122, 154) and unavailable(otherSqlstate) for a SQLSTATE outside serverCauses on the watch path (serverCallError).

Proposed fix: One reading per cause tag shared by the read, apply, watch and leader paths (a cause met again by the next attempt is failed, one that may pass is unavailable), so leaderCallError and sourceCallError index that table instead of choosing per path.

Files: `packages/grizzle/src/adapter/live/call-error.ts`

## 5. An authenticated batch that does not parse is dropped as if forged

Evidence: notify.ts openPayload returns the same LiveTextRefused for a payload that fails base64 or the seal and for one whose seal held but whose text batchNotifications refuses (it defects only on invalid UTF-8); listen.ts fanoutSource does `if (!opened.ok) { return }`, so a batch sealed under the installation's secret and malformed is silently lost with every key in it.

Proposed fix: openPayload refuses only an unauthenticated payload; a sealed batch is grizzle's own text, so one that does not parse is a defect like its invalid UTF-8 (or a source loss), never a dropped notification.

Files: `packages/engine/src/live/notify.ts`, `packages/grizzle/src/adapter/live/listen.ts`

## 10. Each candidacy opens its ordinary session before waiting on the advisory lock

Evidence: candidacy: `const replication = yield* connectReplication(connection); const session = yield* connectSession(connection); yield* replication.run(running.source.lock)`, so every standby process holds an idle backend (and is exposed to idle_session_timeout) for as long as it waits for leadership. The shared-session part (streamed's ServerError recovery running beside rounds on leading.session inside deadlined) was not established: it depends on wire/session.ts's handling of statements from two fibers.

Proposed fix: Connect the ordinary session only once the replication connection holds the lock, so a waiting candidacy holds one connection.

Files: `packages/grizzle/src/adapter/live/leader.ts`

## 11. grantReplicationRight reports any failure as DecoderUnreplicated; grants as two booleans

Evidence: grantReplicationRight: `Effect.mapError(session.apart([...]), () => refused)` turns a lost connection or any server error into DecoderUnreplicated, discarding it; ReplicationGrants is `{ attribute: boolean; membership: boolean }` read as attribute ? 'attribute' : 'rdsReplication' or refused when neither. decoderRole's over-long fallback is documented ('or the name past the longest one') and the CLI's withinBound refuses such a prefix first, so that part is dropped.

Proposed fix: Let session failures pass through as themselves, DecoderUnreplicated only for the block's privilege refusal, and survey the grant as one choice (attribute | rdsReplication | none).

Files: `packages/grizzle/src/adapter/migrate/live.ts`

## 12. pgoutput's old image is a boolean plus an optional

Evidence: pgoutput.ts OldImage is `{ whole: boolean; tuple }` and update's `previous: OldImage | undefined`, three wire tags (O, K, none) as a flag and an absence, so changes.ts branches on `message.previous === undefined` and then `previous.whole`. The negative-count and reply-flag parts are dropped: the stream is PostgreSQL's answer to grizzle's own START_REPLICATION, read as trusted.

Proposed fix: Make the old image a tagged union (whole | key) and an update's previous a variant (unchangedKey | image), so changes.ts dispatches once by tag; delete the boolean and the undefined check.

Files: `packages/grizzle/src/adapter/live/pgoutput.ts`, `packages/grizzle/src/adapter/live/changes.ts`
