### 3. Refusals and outcomes are typed per law and per program `[mH]`

About 20 sites. Severity WRONG (control flow that string-matches law names and relations), SEC (messages leaked into 500s; an outage read as "no key") and ERG.

**What it unifies.**
- A write's error channel is one wide `CallError`. Callers either `orDie` it, or match on `law.kind`, `law.relation === \`${flow}Result\`` and similar strings to tell a lost race, a duplicate or a closed sitting apart.
- 4b2208512 deleted `RelationLaws.named`/`ArmRefusal` and put nothing in their place.
- `unchanged` carries no reason.
- `verify` has no arm for "unavailable".
- Retrying transients was moved out of grizzle (`settled` was removed), so every consumer writes its own.

**Fix.**
- The `refused` error of each served member is the union of its laws' declared names, as a tagged union generated into the served file, with the witness key typed.
- `unchanged` says which facts already stood.
- `Verify` gets `Unavailable`.
- One documented transient-retry combinator in the runtime, or a typed `transient` arm that callers `Effect.retry` on, so den's `settled` is the only copy.

Status R. The absence of a per-law refusal type is V: no named-refusal export in engine `public/errors.ts`.

Members:
- metis:
  - `delivery/src/live.ts:705-725,731` (standing read-back to explain a refusal; "a defect until the ledger's named refusals are mapped") and `:745-760,806` (`unchanged` explained by an extra read);
  - `live.ts:216,715` plus about 30 `Effect.orDie` around `open`/`once`;
  - `syscall-handlers/src/offpath.ts:98-115,168` (`law.kind==="key" && law.side.relation==="PersonEmail"`; created vs updated by `relation==="Person" && added>0n`);
  - `syscall-handlers/src/auth.ts:159-176` (`Effect.option(settled(…))` turns an outage into "no key", SEC);
  - `syscall-handlers/src/failure.ts:6`, `catalog.ts:31` (×2) (`CallError` turned into a 500 carrying `failure.message`, SEC);
  - `nextjs-app/src/server/ops.ts:71-80` (`verify` cannot say "unavailable");
  - `vendor/den/.../settled.ts`, imported in 7 places.
- den:
  - `runtime/ledger.ts:23-42`, `turn.ts:317-333`, `seats.ts:84,120` (string-matched laws decide a lost race, WRONG);
  - `runtime/settled.ts:38-43` (den's own retry).
- qti-pie:
  - [q#10] `ledger/src/grading/shell.ts:28-93` and `pantry/src/import/refusal.ts` `lawsOfRefusal`: stale-law classification written twice and read two ways (`some`/`above`/`every`), because grizzle's flattening `namedLaws` is private (`adapter/errors/failures.ts:823`). Export `namedLaws(refused)` and `refusedBy(refused, law)`, and LAW-NAME-TYPED (open-work);
  - `pantry/src/import/refusal.ts:60-300` (re-shapes `BrokenLaws`/`RefusedLaw`);
  - `pantry/src/package/refusal-origin.ts:87` (a law kept as `Formatter.format` text; owner ruling 2026-11-08: no `Law` codec).
- edullm:
  - `data-infrastructure/src/local-postgres/qti-publish.ts:194,209,266` (`catchIf(e => "kind" in e && e.kind==="refused")`);
  - `qti-app/src/server/calls.ts:21-28` (`committed`, which kills on refused/outsideWorld);
  - `qti-database/src/publication.ts:98,122` (attempts counted with a `Ref` around `settled`);
  - `qti-database/src/app.ts:73` (callers retry 40001).

