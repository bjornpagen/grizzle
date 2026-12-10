# Verdicts: dup-served
Status: stop | Cost: $3.67 (sum across all attempts)

First call ended length with no text (call.log usd 0, though thinking is billed). Split once: split-a (engine served forms, json, matchers, read, difference, spine, unserved + the shell's forms, project, refusals; 126 KB) and split-b (snapshot served file, write program served, the shell's compile, load, login, served, pool/served; 119 KB). A first render of split-a and split-b at 136 and 140 KB was stopped seconds after launch on the lead's sizing note and re-rendered (call.log empty, cost unknown, likely unbilled). Both splits ended length with text ($1.13, $1.12) and each finished in one continuation ($0.79, $0.63); combined.md in each. Findings 1-10 are split-a's, 11-20 split-b's. Checked against grizzle origin/main 7f53010b.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | A1: The shell restates engine rules in served projection; an ad-hoc ChangeSet is named by a prose sentinel (`packages/grizzle/src/adapter/served/project.ts :: readableOf; packages/grizzle/src/adapter/served/refusals.ts :: writtenEntries, installationRefusals; packages/grizzle/src/adapter/served/forms.ts :: changeMember`) | PROVED | project.ts readableOf restates the lowering's rule that a canonical relation is readable when all its holders are in the footprint (its JSDoc cites ir/derived.ts servedDag); refusals.ts writtenEntries dispatches write entries by `if (e.kind === 'rows') ... else` and drops an entry when `claimsMembership` is undefined, and installationRefusals by `r.kind === 'closed' ? [] : [r.name]`, neither exhaustive; forms.ts `const changeMember = '(a ChangeSet compiled now)'` stands in MemberAt.member. Neon's 'move all projection into the engine' is not adopted as such: only these restated rules and non-exhaustive dispatches are proved. | Land |
| 2 | A2: A page's UninstalledIndex is thrown through Result-typed functions and refuses the whole role (`packages/grizzle/src/adapter/served/forms.ts :: compiledPageOf, pageRuntimeOver, compiledPageTemplateFor, readFormOf`) | PROVED | pageRuntimeOver calls pageAdvice(page, resolve), which throws a Refusal for an index the snapshot lacks (engine deploy/snapshot/served.ts snapshotResolver `throw new Refusal(...)`); readFormOf and compiledPageTemplateFor are typed `Result<..., CompileError>` yet catch nothing (compiledPageTemplateFor is called by bench/query/support/page.ts and test/support/advice.ts); in the compile, login.ts wraps programForm in catchRefusal, so a page's refusal fails the role as WorkloadRefused while a read's becomes a RefusedProgram in project.ts roleOf. Same root and fix as #18. | Land |
| 3 | A3: The served file's reviver frame is not checked as its doc says; servedDifference falls back to [] (`packages/engine/src/served/json.ts :: ServedReader.value, servedFile; packages/engine/src/served/difference.ts :: itemsOf, revived`) | PROVED | servedFile's JSDoc: outside input enters at the frame, 'the reviver's tags on every path to a revived value, each refused here where an edited, truncated or foreign file breaks it'. ServedReader.value reads `record[mapKey]`, `record[setKey]`, `record[revivedKey]`, `record[listKey]` and `record[key]` without Object.hasOwn and iterates `trusted<ReadonlyArray<number>>(at)` / `trusted<ReadonlyArray<string>>(at)` unchecked, so a `~` naming 'toString' or an out-of-range index is read, not refused (CONTRIBUTING.md Hardened Node: a key from outside is read with Object.hasOwn); servedFile spreads `reader.value(members, [])` as an object whatever it revived to. difference.ts itemsOf returns `[]` for a non-list roles/members, and revived swallows any Error via catchSignal. | Land |
| 4 | A4: servedMatchers omits role context patterns; rosters scanned from roles only (`packages/engine/src/served/matchers.ts :: servedMatchers`) | DISPROVED | The layer judges no claim by a matcher: served/load.ts builds each context by db/claims.ts contextOver(context, context.fields, codes), which takes no patterns, and claims.ts reads none (grep), so no automaton is missing for contexts. The rosters part (a roster only records carry) was not established; servedFile refuses a revived roster absent from the file's table, so such a file would fail to load at the first generate. | Drop |
| 5 | A5: Whether a login has a live read is decided twice; LiveGap mixes a login-wide source gap with per-read gaps (`packages/grizzle/src/adapter/served/project.ts :: servedFileOf, uncoveredOf; packages/engine/src/served/forms.ts :: LiveGap`) | PROVED | servedFileOf sets `live: servesRead(compiled.footprints) ? servedLiveOf(root, source) : { kind: 'none' }` from the footprints, while uncoveredOf decides per member by readLiveOf on the projected roles; LiveGap is `{ kind: 'source' } \| { kind: 'table' } \| { kind: 'column' }`, so a snapshot with no live source is reported as a gap of the first live read found, beside table gaps. | Land |
| 6 | A6: ServedSpine is a parallel tree carried only to compute `carried` at run time (`packages/engine/src/served/read.ts :: ServedSpine, carried`) | PROVED | read.ts carried(attach, scope, column) is `!attach.correlation.some((c) => c.child === column) \|\| scope?.under.get(attach.name)?.heads.has(column) === true`: each served read carries a spine of every attachment's head keys so the runtime can decide, per correlation column, a fact fixed at projection; callers thread `scope: ServedSpine \| undefined` beside the tree. | Land |
| 7 | A7: Served shapes are structurally assignable from compiler IR, so the column projection is written in four places (`packages/engine/src/served/read.ts :: servedHeading, servedFused; packages/engine/src/ir/law.ts :: headingColumns; packages/grizzle/src/adapter/served/project.ts :: contextsOf`) | PROVED | `({ name: c.name, type: c.type })` is written in read.ts servedHeading, read.ts servedFused, ir/law.ts headingColumns and project.ts contextsOf; ServedWriter writes every enumerable property, so a fat IR object passed where a served shape is typed is serialized or refused only at run time. | Land |
| 8 | A8: Sharing re-parses the marker-encoded JSON the writer just produced (`packages/engine/src/served/json.ts :: ServedWriter, servedSharing, entryOf, listUnder, memberKeys`) | PROVED | ServedWriter lowers values to marker JSON (`~map`, `~set`, `~a`, `~` via arrayForm/recordForm); servedSharing then reads node kinds back from those markers (listUnder, memberKeys, entryOf with its defect) and calls arrayForm/recordForm again on rebuild. | Land |
| 9 | A9: Identifier brands dropped to string in ServedFile (`packages/engine/src/served/forms.ts :: ServedRoutes, ServedTables, ServedRefusals`) | DISPROVED | No repository rule requires brands inside a served artifact's form, and the finding names no place where one name is used as another; the served file is grizzle's own artifact read back under its format (json.ts servedFile), each identifier consumed where it was emitted. A preference, not a defect. | Drop |
| 10 | A10: A program's refusal is RefusedProgram, bare UnservedMember or bare CompileError by how it failed (`packages/grizzle/src/adapter/served/project.ts :: roleOf, RefusedProgram`) | PROVED | project.ts roleOf returns `Result<ServedRoleForm, CompileError \| UnservedMember \| RefusedProgram>`: UninstalledIndex and UncoveredRead are wrapped with role and program, an UnservedMember from memberOf/variantsOf and memberWire's CompileError escape without them; RefusedProgram is a shell interface while its payloads are engine types. | Land |
| 11 | B1: The compile builds a runtime role (LayerRole) and binds decoders that loadServed binds again (`packages/grizzle/src/adapter/served/login.ts :: layerRole, layerVariants, LayerRole; packages/grizzle/src/adapter/served/load.ts :: loadServed`) | PROVED | login.ts layerRole builds a RoleContext with a compile closure, installationWitness, bind, clock and borrows, and layerVariants builds runtimeEntry and boundChangeForm ('a decoder that cannot bind is the ChangeSet's CompileError'); project.ts servedFileOf reads static fields off it and the in-process path (public/compile.ts servedLogin) turns the file text back through served() and loadServed, which binds every decoder again (load.ts boundReader, 'its refusal a defect of the compile that wrote the file'). | Land |
| 12 | B2: Login-level refusals are recorded as a role named after the login (`packages/grizzle/src/adapter/served/login.ts :: WorkloadRefused, loginChangesOver; packages/grizzle/src/adapter/served/compile.ts :: atRole`) | PROVED | WorkloadRefused and ChangeRefused place a failure as `{ role: string; program: string \| undefined }`; login.ts:605 and :735 put `role: login.desc.name` for the login's borrow and ranking refusals, so the message reads 'role <login> does not compile' and compile.ts atRole maps it to `{ kind: 'role', role: <login> }`. | Land |
| 13 | B3: readServedLogin admits any object with kind servedLogin and a file key (`packages/grizzle/src/adapter/pool/served.ts :: readServedLogin`) | PROVED | readServedLogin checks kind, name and base off the copy and `read.value.keys.includes('file')`, then returns `file: login.file` unread; a JavaScript `{ kind: 'servedLogin', name, base, file: null }` passes parseServedConfig and makeServedSessions' `loadServed(config.login.file, ...)` reads `file.login` of null. The pool read twice is bnd-shell-inputs#2; readServedRole's forgery only names a base, login and role, which the layer checks, and is not part of this verdict. | Land |
| 14 | B4: DecoderOf/LiveOf and the file's live source decided on two sides (`packages/grizzle/src/adapter/served/served.ts :: decoderOf; packages/grizzle/src/adapter/types/layer.ts :: ReadsOf`) | DISPROVED | types/layer.ts WorkloadReads counts a member as a live read only when its shape is 'list' (answered reads are 'answeredList'), and states the decision is engine program/workload/compile.ts servesRead's (footprints.size > 0: every live read, closed-only included, plans a live query program; answered reads and ChangeSets plan none). Both sides read the same predicate, documented on both. | Drop |
| 15 | B5: LoadedLogin holds role stems and installed roles in the same fields (`packages/grizzle/src/adapter/served/load.ts :: LoadedLogin, LoadedRole; packages/grizzle/src/adapter/pool/served.ts :: installedLogin`) | PROVED | loadServed fills LoadedLogin.role and LoadedRole.installed from the file's stems, documented as the PostgreSQL roles sessions log in as; pool/served.ts installedLogin `(config, login: LoadedLogin): Result<LoadedLogin, SettingFault>` overwrites them with connectionRole's prefixed names, so the stem and installed states share one type. | Land |
| 16 | B6: Empty roles reported as a login mismatch; a tautological type predicate (`packages/grizzle/src/adapter/served/load.ts :: loadServed; packages/grizzle/src/adapter/served/served.ts :: served, isServedRoles`) | PROVED | engine served/forms.ts ServedFile.roles is ReadonlyArray; load.ts:453 `if (!Arr.isReadonlyArrayNonEmpty(roles)) return new ServedLoginRefused({ login: name, file: file.login })`, a login mismatch error where the logins match; served.ts isServedRoles checks the record built two lines above from the same names, a type predicate proving nothing of L, and defects on duplicate role names in the file. | Land |
| 17 | B7: snapshotIndexes reads a snapshot without its format check (`packages/engine/src/deploy/snapshot/served.ts :: snapshotIndexes`) | PROVED | snapshotIndexes goes straight to `servedDerived(json['derived'])` while decodedSnapshot first checks `isFormatOf('snapshot', json[formatKey])`; its caller is adapter/public/compile.ts:205. Settled migration bankruptcy (AGENTS.md): a file of another format is refused before anything of it is read. The other parts (trusted levels/rosters after the format check, servedAt's level bound) were not established as defects. | Land |
| 18 | B8: UninstalledIndex escapes the engine as a thrown Refusal (`packages/engine/src/deploy/snapshot/served.ts :: snapshotResolver; packages/grizzle/src/adapter/served/login.ts :: compileRoleWorkload`) | PROVED | snapshotResolver's index throws `new Refusal(...)` (served.ts:328); engine core/canonical.ts documents Refusal as kernel-internal control flow that 'never escapes a kernel function', yet the shell catches it (login.ts:452 `catchRefusal(() => programForm(...))`, :472; 7 catchRefusal uses in packages/grizzle/src). | Land |
| 19 | B9: Write projection re-derives borrow settings and stores a sends count (`packages/engine/src/write/program/served.ts :: flightSettings, projectWrite`) | DISPROVED | Both facts are derived once, in the engine, at projection, and stored in the served file the shell reads (flightSettings from the artifact's steps, sends from the statements and read-backs): the derive-once-and-carry shape the slice asks about, not a re-derivation across the boundary. The CheckedSchema-on-ServableWrite part was not established. | Drop |
| 20 | B10: snapshotCompiled computes the reach and installation borrows and compileServed computes them again (`packages/grizzle/src/adapter/served/compile.ts :: snapshotCompiler, compileServed; packages/grizzle/src/adapter/served/login.ts :: loginRoles`) | PROVED | snapshotCompiled runs `workloadReach(login)` and caches `installation: installedBorrows(artifacts, served.derived.borrows.writes)` in its over, then compileServed calls `installedBorrows(artifacts, served.derived.borrows.writes)` and `workloadReach(login)` again (compile.ts:189, :193). login.ts loginRoles, a third orchestration, has callers only in test/ (test/support/served-role.ts, test/unit/cli/generate-opens.test.ts, test/types/executor/boundary.ts). | Land |

## 1. A1: The shell restates engine rules in served projection; an ad-hoc ChangeSet is named by a prose sentinel

Evidence: project.ts readableOf restates the lowering's rule that a canonical relation is readable when all its holders are in the footprint (its JSDoc cites ir/derived.ts servedDag); refusals.ts writtenEntries dispatches write entries by `if (e.kind === 'rows') ... else` and drops an entry when `claimsMembership` is undefined, and installationRefusals by `r.kind === 'closed' ? [] : [r.name]`, neither exhaustive; forms.ts `const changeMember = '(a ChangeSet compiled now)'` stands in MemberAt.member. Neon's 'move all projection into the engine' is not adopted as such: only these restated rules and non-exhaustive dispatches are proved.

Proposed fix: Have the engine export the readable-relations fact beside servedDag and use it; switch exhaustively over write-entry and relation kinds (an entry with no claims membership is a defect, not a drop); make MemberAt a union (workload member | ad-hoc change), deleting the prose sentinel.

Files: `packages/grizzle/src/adapter/served/project.ts`, `packages/grizzle/src/adapter/served/refusals.ts`, `packages/grizzle/src/adapter/served/forms.ts`, `packages/engine/src/ir/derived.ts`

## 2. A2: A page's UninstalledIndex is thrown through Result-typed functions and refuses the whole role

Evidence: pageRuntimeOver calls pageAdvice(page, resolve), which throws a Refusal for an index the snapshot lacks (engine deploy/snapshot/served.ts snapshotResolver `throw new Refusal(...)`); readFormOf and compiledPageTemplateFor are typed `Result<..., CompileError>` yet catch nothing (compiledPageTemplateFor is called by bench/query/support/page.ts and test/support/advice.ts); in the compile, login.ts wraps programForm in catchRefusal, so a page's refusal fails the role as WorkloadRefused while a read's becomes a RefusedProgram in project.ts roleOf. Same root and fix as #18.

Proposed fix: As #18: the resolver returns UninstalledIndex as a Result, so pageAdvice, readFormOf and compiledPageTemplateFor carry it in their types and every program's refusal is attributed the same way; delete the catchRefusal wraps.

Files: `packages/grizzle/src/adapter/served/forms.ts`, `packages/grizzle/src/adapter/served/project.ts`, `packages/engine/src/deploy/snapshot/served.ts`

## 3. A3: The served file's reviver frame is not checked as its doc says; servedDifference falls back to []

Evidence: servedFile's JSDoc: outside input enters at the frame, 'the reviver's tags on every path to a revived value, each refused here where an edited, truncated or foreign file breaks it'. ServedReader.value reads `record[mapKey]`, `record[setKey]`, `record[revivedKey]`, `record[listKey]` and `record[key]` without Object.hasOwn and iterates `trusted<ReadonlyArray<number>>(at)` / `trusted<ReadonlyArray<string>>(at)` unchecked, so a `~` naming 'toString' or an out-of-range index is read, not refused (CONTRIBUTING.md Hardened Node: a key from outside is read with Object.hasOwn); servedFile spreads `reader.value(members, [])` as an object whatever it revived to. difference.ts itemsOf returns `[]` for a non-list roles/members, and revived swallows any Error via catchSignal.

Proposed fix: Check each reviver tag at the frame (own keys only, `~` a list of in-range integers or own member names, the root a plain record), refusing as unread; then servedDifference compares typed ServedFiles, a non-list member a difference, deleting itemsOf's fallback and the catchSignal.

Files: `packages/engine/src/served/json.ts`, `packages/engine/src/served/difference.ts`

## 5. A5: Whether a login has a live read is decided twice; LiveGap mixes a login-wide source gap with per-read gaps

Evidence: servedFileOf sets `live: servesRead(compiled.footprints) ? servedLiveOf(root, source) : { kind: 'none' }` from the footprints, while uncoveredOf decides per member by readLiveOf on the projected roles; LiveGap is `{ kind: 'source' } | { kind: 'table' } | { kind: 'column' }`, so a snapshot with no live source is reported as a gap of the first live read found, beside table gaps.

Proposed fix: Decide the login's live source from the projected members' live reads in one pass that also yields coverage, and make a missing source a login-level refusal separate from per-read table/column gaps.

Files: `packages/grizzle/src/adapter/served/project.ts`, `packages/engine/src/served/forms.ts`, `packages/engine/src/program/workload/compile.ts`

## 6. A6: ServedSpine is a parallel tree carried only to compute `carried` at run time

Evidence: read.ts carried(attach, scope, column) is `!attach.correlation.some((c) => c.child === column) || scope?.under.get(attach.name)?.heads.has(column) === true`: each served read carries a spine of every attachment's head keys so the runtime can decide, per correlation column, a fact fixed at projection; callers thread `scope: ServedSpine | undefined` beside the tree.

Proposed fix: Store each correlation column's carried flag on ServedAttach when the read is projected, deleting ServedSpine from served reads, pages and read-backs and the runtime's spine threading.

Files: `packages/engine/src/served/read.ts`, `packages/engine/src/served/spine.ts`, `packages/engine/src/served/forms.ts`

## 7. A7: Served shapes are structurally assignable from compiler IR, so the column projection is written in four places

Evidence: `({ name: c.name, type: c.type })` is written in read.ts servedHeading, read.ts servedFused, ir/law.ts headingColumns and project.ts contextsOf; ServedWriter writes every enumerable property, so a fat IR object passed where a served shape is typed is serialized or refused only at run time.

Proposed fix: One projection per served shape in engine served/ (a served column built only by it, nominal so an IR column does not type-check as one), used by all four sites; delete the copies.

Files: `packages/engine/src/served/read.ts`, `packages/engine/src/ir/law.ts`, `packages/grizzle/src/adapter/served/project.ts`, `packages/engine/src/served/spine.ts`

## 8. A8: Sharing re-parses the marker-encoded JSON the writer just produced

Evidence: ServedWriter lowers values to marker JSON (`~map`, `~set`, `~a`, `~` via arrayForm/recordForm); servedSharing then reads node kinds back from those markers (listUnder, memberKeys, entryOf with its defect) and calls arrayForm/recordForm again on rebuild.

Proposed fix: Share over the writer's typed tree (scalar | escaped | array | record | map | set) and emit the marker JSON once after sharing, output byte-identical; delete listUnder, entryOf, memberKeys and the second arrayForm/recordForm.

Files: `packages/engine/src/served/json.ts`, `packages/engine/src/core/share.ts`

## 10. A10: A program's refusal is RefusedProgram, bare UnservedMember or bare CompileError by how it failed

Evidence: project.ts roleOf returns `Result<ServedRoleForm, CompileError | UnservedMember | RefusedProgram>`: UninstalledIndex and UncoveredRead are wrapped with role and program, an UnservedMember from memberOf/variantsOf and memberWire's CompileError escape without them; RefusedProgram is a shell interface while its payloads are engine types.

Proposed fix: One program-refusal type in engine served/ carrying role, program and a closed reason (unserved, uncovered, uninstalledIndex, wire), every per-program failure wrapped in it; login-level failures separate.

Files: `packages/grizzle/src/adapter/served/project.ts`, `packages/engine/src/served/forms.ts`, `packages/engine/src/served/unserved.ts`

## 11. B1: The compile builds a runtime role (LayerRole) and binds decoders that loadServed binds again

Evidence: login.ts layerRole builds a RoleContext with a compile closure, installationWitness, bind, clock and borrows, and layerVariants builds runtimeEntry and boundChangeForm ('a decoder that cannot bind is the ChangeSet's CompileError'); project.ts servedFileOf reads static fields off it and the in-process path (public/compile.ts servedLogin) turns the file text back through served() and loadServed, which binds every decoder again (load.ts boundReader, 'its refusal a defect of the compile that wrote the file').

Proposed fix: Project the served file from the compile's static outputs only and run the binding check once, by loading the projected file (loadServed) at compile; delete LayerRole's runtime fields and layerVariants' binding.

Files: `packages/grizzle/src/adapter/served/login.ts`, `packages/grizzle/src/adapter/served/project.ts`, `packages/grizzle/src/adapter/served/load.ts`, `packages/grizzle/src/adapter/served/compile.ts`

## 12. B2: Login-level refusals are recorded as a role named after the login

Evidence: WorkloadRefused and ChangeRefused place a failure as `{ role: string; program: string | undefined }`; login.ts:605 and :735 put `role: login.desc.name` for the login's borrow and ranking refusals, so the message reads 'role <login> does not compile' and compile.ts atRole maps it to `{ kind: 'role', role: <login> }`.

Proposed fix: Carry one place union (login | role | program) on ChangeRefused and WorkloadRefused and on ServedRefusal, set at each refusal site, deleting atRole's reconstruction.

Files: `packages/grizzle/src/adapter/served/login.ts`, `packages/grizzle/src/adapter/served/compile.ts`

## 13. B3: readServedLogin admits any object with kind servedLogin and a file key

Evidence: readServedLogin checks kind, name and base off the copy and `read.value.keys.includes('file')`, then returns `file: login.file` unread; a JavaScript `{ kind: 'servedLogin', name, base, file: null }` passes parseServedConfig and makeServedSessions' `loadServed(config.login.file, ...)` reads `file.login` of null. The pool read twice is bnd-shell-inputs#2; readServedRole's forgery only names a base, login and role, which the layer checks, and is not part of this verdict.

Proposed fix: served() registers each ServedLogin it builds in a handle-keyed WeakSet (a registry no-module-state allows) and readServedLogin admits only a registered handle, its file the one served() parsed; delete loginUnread and the key check.

Files: `packages/grizzle/src/adapter/pool/served.ts`, `packages/grizzle/src/adapter/served/served.ts`

## 15. B5: LoadedLogin holds role stems and installed roles in the same fields

Evidence: loadServed fills LoadedLogin.role and LoadedRole.installed from the file's stems, documented as the PostgreSQL roles sessions log in as; pool/served.ts installedLogin `(config, login: LoadedLogin): Result<LoadedLogin, SettingFault>` overwrites them with connectionRole's prefixed names, so the stem and installed states share one type.

Proposed fix: Pass the parsed role space into loadServed so LoadedLogin is built once with installed role names (or type the stem stage apart), deleting installedLogin's rewrite.

Files: `packages/grizzle/src/adapter/served/load.ts`, `packages/grizzle/src/adapter/pool/served.ts`

## 16. B6: Empty roles reported as a login mismatch; a tautological type predicate

Evidence: engine served/forms.ts ServedFile.roles is ReadonlyArray; load.ts:453 `if (!Arr.isReadonlyArrayNonEmpty(roles)) return new ServedLoginRefused({ login: name, file: file.login })`, a login mismatch error where the logins match; served.ts isServedRoles checks the record built two lines above from the same names, a type predicate proving nothing of L, and defects on duplicate role names in the file.

Proposed fix: Decode ServedFile.roles as a nonempty list of unique names at the served file's frame, deleting the empty check and its wrong refusal, and replace isServedRoles with the trusted door decoderOf already uses.

Files: `packages/engine/src/served/json.ts`, `packages/engine/src/served/forms.ts`, `packages/grizzle/src/adapter/served/load.ts`, `packages/grizzle/src/adapter/served/served.ts`

## 17. B7: snapshotIndexes reads a snapshot without its format check

Evidence: snapshotIndexes goes straight to `servedDerived(json['derived'])` while decodedSnapshot first checks `isFormatOf('snapshot', json[formatKey])`; its caller is adapter/public/compile.ts:205. Settled migration bankruptcy (AGENTS.md): a file of another format is refused before anything of it is read. The other parts (trusted levels/rosters after the format check, servedAt's level bound) were not established as defects.

Proposed fix: Have snapshotIndexes read through decodedSnapshot's format gate (one decode of snapshot.json), reviving only the indexes after it.

Files: `packages/engine/src/deploy/snapshot/served.ts`

## 18. B8: UninstalledIndex escapes the engine as a thrown Refusal

Evidence: snapshotResolver's index throws `new Refusal(...)` (served.ts:328); engine core/canonical.ts documents Refusal as kernel-internal control flow that 'never escapes a kernel function', yet the shell catches it (login.ts:452 `catchRefusal(() => programForm(...))`, :472; 7 catchRefusal uses in packages/grizzle/src).

Proposed fix: IndexResolver.index returns Result<..., UninstalledIndex>, threaded through read/page/write advice, so no Refusal crosses the package boundary; delete the shell's catchRefusal wraps.

Files: `packages/engine/src/deploy/snapshot/served.ts`, `packages/engine/src/write/program/served.ts`, `packages/engine/src/program/served.ts`, `packages/grizzle/src/adapter/served/login.ts`, `packages/grizzle/src/adapter/served/forms.ts`

## 20. B10: snapshotCompiled computes the reach and installation borrows and compileServed computes them again

Evidence: snapshotCompiled runs `workloadReach(login)` and caches `installation: installedBorrows(artifacts, served.derived.borrows.writes)` in its over, then compileServed calls `installedBorrows(artifacts, served.derived.borrows.writes)` and `workloadReach(login)` again (compile.ts:189, :193). login.ts loginRoles, a third orchestration, has callers only in test/ (test/support/served-role.ts, test/unit/cli/generate-opens.test.ts, test/types/executor/boundary.ts).

Proposed fix: Pass the reach and installation snapshotCompiled already holds into compileServed, and route the tests through snapshotCompiled, deleting loginRoles.

Files: `packages/grizzle/src/adapter/served/compile.ts`, `packages/grizzle/src/adapter/served/login.ts`
