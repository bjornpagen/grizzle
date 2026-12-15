# Neon review: ADVICE-OFF (planAdvice switch)

One round of 5 slices: generate, migrate (cut off with nothing written, then split into split-a, which needed one continuation, and split-b), served, record and config. Statuses: 4 stop, 1 length then split (split-a: length then cont-1 stop; split-b: stop). Total about $6.48.

| Slice | Finding | Verdict | Check and evidence | Disposition |
|---|---|---|---|---|
| generate 1 | builders' noAdvice placeholder leaks | DISPROVED | every createFunction is replaced from the bound map (`defined(advised.get(s))`); the drift replay reads the recorded header's advice | keep; a pre/post AST split is deferred |
| generate 2 | non-exhaustive post-pass; routines' plans | DISPROVED | the post-pass is gone after the rework; Installation.routines feeds only the planned graph | none |
| generate 3 | routineUnder("pinned") passes Unadvised; declared builder | PROVED | the type admitted it | LAND: routineAdviceUnder takes Advice (core/advice.ts) and is applied at bind and in the declared builder |
| generate 4 | `Advice \| Unadvised` is not a tagged union | OPEN | the string arm keeps pinned records' JSON unchanged; dispatch is typeof over 2 arms | kept: a tradeoff for pinned record stability |
| generate 5 | installOptions defaults to "pinned" | PROVED | the default existed | LAND: required parameter; 101 call sites state it |
| generate 6 | the roster and the type are separate | PROVED | | LAND: `PlanAdvice = (typeof planAdvices)[number]` |
| served 1 | planAdvice beside the enter text can disagree | PROVED (by hand edit only) | the served file is generated and format-sealed | DEFER |
| served 2 | Frame.advice is dead under absent | PROVED | one textParam per transaction | DEFER |
| served 3 | explain and bound paths assume advice | DISPROVED | grep: explain sets no advice; planned.ts uses enterQuery(schema, planAdvice) | none |
| served 4 | prepared names collide | DISPROVED | core/prepared.ts names by the SHA-256 of the text | none |
| served 5 | enterStatement is not BoundSql | PROVED | | DEFER |
| record 1 | split representation; the fingerprint is not tied to the switch | PROVED | | LAND: planAdvice is a record member (content, fingerprinted, snapshot.json); derived.planAdvice deleted |
| record 2 | crossing leaves derived un-crossed | DISPROVED | crossings never restate derived; the step now writes the record's planAdvice "pinned" | none |
| record 3 | truthiness of "" advice | DISPROVED | every consumer uses typeof | none |
| record 4 | constants and other routines | DISPROVED | plan-advice.test.ts: no file under absent names pg_plan_advice | none |
| record 5 | the crossed fingerprint moves | DISPROVED | the crossing keeps the stored fingerprint; generate drafts the migration, as for every crossing | none |
| config 1, split-b 1, split-a 3 | config vs committed artifacts at migrate | PROVED | | LAND: migrate and drift act by the committed snapshot's planAdvice; config only drives generate and ensure/copyDatabase; check holds the snapshot to the config |
| config 2 | Deployment docs, preload privilege | PROVED | | LAND: docs |
| config 3, split-a 1 | "names it nowhere": the survey reads loaded modules | PROVED (docs) | pg_get_loaded_modules is core PG19, callable by every role | LAND: docs worded precisely |
| config 4 | planAdvice carried on CompiledSchema | PROVED | | DEFER |
| config 5 | docs accuracy, replay asymmetry | PROVED | | LAND: docs |
| config 6 | draft-key misses planAdvice | DISPROVED | covered by the config file's bytes, as rolePrefixBytes is | none |
| config 7 | parser placement | PROVED | | LAND: parsePlanAdvice in core/advice.ts |
| split-b 2 | drift planAdvice parameter | PROVED | | LAND: drift reads snapshot.planAdvice |
| split-b 3 | drift under pinned does not check the library | PROVED (existing behaviour) | | DEFER |
| split-b 4, 5 | ensure/copyDatabase on a standing database or across a flip | PROVED (flip edges) | | DEFER: consumers regenerate |
| split-b 6 | connection parsers take an unvalidated planAdvice | PROVED | | LAND: removed; MigrationConnection holds no planAdvice |
| split-a 2 | own settings read under absent | PROVED (harmless) | | DEFER |
| split-a 4 | fileSteps emits advise steps under absent | PROVED (they are dropped by runFile) | | DEFER |
