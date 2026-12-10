# Verdicts: repr-schema-model/split-a
Status: stop | Cost: $1.43

Checked at origin/main 658d38d1 (since 1ae9e2d0 only eda37a90 touches schema/, the native key layout, none of these claims). Probes ran on a `git archive origin/main` copy in ~/.cache/grizzle/N-NEON-R2-tmp/batch-repr-bnd/repr-schema-model/tree/probe (f1.ts, f2.ts, f2b.ts, f3.ts, f3b.ts, f4.ts, f4b.ts, f7.ts, f12.ts, f13.ts), node 26 strip-types, node_modules borrowed by symlink. "Decoded door" below is schema/admit.ts admitSchemaDesc (program/input.ts, plan/catalog.ts), then own, then checkedSchema.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | writableEntry's non-exhaustive writing dispatch misclassifies generated, instant and place fields | PROVED | Probe f1.ts, T(k, v, p: place, i: instant, g: generated(v)), key(k, g). An entry omitting g is refused `fieldNotFixed g`, and one omitting i is refused `fieldNotFixed i`, though PostgreSQL or the insert writes both. With all fields in the head, i, p and v are `free`. With g and p bound to literals, both land in `fixed`. Cause: schema/entry.ts::family tests only drawn and accumulated, and HeadStanding has no arm for a field the database writes. Downstream re-checks this: physical/ddl/roles.ts::updatableFields adds `h.field.writing.kind !== "generated"` beside takesUpdate, so a free place or instant head field is still granted column UPDATE. The clock's move guard (physical/ddl/clocked.ts) is what catches an instant moved by direct SQL. Not tested: the candidate-key `generatedKey` sub-claim (g keyed in head was admitted; harm not shown) and the readsOther-on-closedRelation sub-claim. | Land |
| 2 | writingOf collapses slot and generated into caller, silently dropping a generation | PROVED | Probe f2.ts: `relation("r", {k: int4, x: generated(int4, t)}, ["k"])` and `relation.generated("r", {k, x: generated(...)}, ["k"], () => ({}))` are both admitted with x `caller`, through own and checkedSchema. The generation is lost with no refusal. Probe f2b.ts: `slot(generated(closedId(R), t), fin(O, "n"))` is admitted into closed.relation C's key. slotField checks only written, instant and slot, and closed.relation's refuseWritten sees the slot's entry, not the wrapped generated one. The public type refuses both (GeneratedField has no Built brand), so this is the JavaScript-caller admission the builders claim to do. writingOf has no caller outside relation.ts. | Land |
| 3 | Rosters by bare name; domains and variants inline on every column | OPEN | Roster sub-claims do not hold. Probe f3.ts: closedId over another roster "R" holding "x" is refused by heldToRosters. bit(...) is refused in a closed relation outright (closedFieldAdmits), and so are variants. Probe f3b.ts: accumulated(closedId(R2), "x") is refused by checkedSchema ("x is not a handle of R"). Round 1 already rejected the heldToRosters gap/guards claim (docs/review/neon-2026-12-08/schema.2-r3.md #4, REJECTED; own.ts #rosterAt). Names are the serialized Description's identity, which the decoded door must resolve whatever builders carry. What remains is a design choice: domain and variant descriptors held whole on each column, with own's DuplicateIdentity holding one name to one descriptor (field-desc.ts declaredDescOf doc), against a schema-level declaration table. | Owner decision |
| 4 | FieldDesc conflates value and column types and erases ScalarType proofs | PROVED | Probe f4.ts: a raw Description with a bare `{kind:"uuid"}` column passes admitSchemaDesc, own and checkedSchema (`u:uuid/uuid`). The bare-uuid rule (CONTRIBUTING "refuses a bare uuid column") lives only in schema/relation.ts::namedColumn, a builder step, so the decoded door installs one. Probe f4b.ts: range over bool passes decode and own, and is refused only at checkedSchema (UnsupportedOperation rangeEndpoint), a later re-check. The text bytes/language pair holds: both builders (field-desc.ts:111, registry.ts:377) set bytes = languageOctets(language). False: closedId.only is already NonEmptyReadonlyArray \| undefined (ir/desc.ts:183), so it cannot be empty. | Land |
| 5 | SchemaDesc repeats lower-level relations; levelRelations and relationsOf walk levelChain in opposite orders | PROVED | levelChain runs root first (ir/desc.ts:2071). schema.ts::levelRelations keeps the lowest copy (getOrInsert forward), while entry.ts::relationsOf reverses the chain and keeps the highest. declaresFirst returns `!declared.has(name)` even when `below` holds the name, so the built SchemaDesc lists the relation again at the upper level. Each reader then drops the copy itself: levels.ts::levelContent (declaredBelow), own.ts #collectRelations (textOf compare) and #canonicalDesc (`placed`). So one fact is deduplicated in three places, and two helpers do one job with opposite precedence (copies are equal by `means`, so no behaviour differs). False: SchemaBases is already `[] \| [D]`. `functions?` is the documented one spelling of none (NonEmpty when present), not an illegal state. | Land |
| 6 | WritableEntry and EntryFilter admit impossible combinations | PROVED | `fixed` sits on the shared header (entry.ts:113) but can only be non-empty on `filtered`. A literal-fixed binding is kept in filterFields (it is no var). A context-fixed var is in `read`, since ruleVars over `others` binds the context match's vars. So `filterFields.length === 0` with a fixed field never happens, and the unfiltered arm never holds one. Dead re-validation holds: suppliers proves every head var binds a declared field, then the head loop's `field === undefined → noSupplyingOccurrence 0` (entry.ts:393) cannot fire. Does not hold: "never rejects param inputs" (own.ts ownRoleOf refuses entryParameters, entryOrdered and entryOutsideBase before writableEntry). claimFixed provenance has no shown consumer. Round 1 theory-rest.4 #4 (fixed bddd0860) made the filter a union but left `fixed` on the header. | Land |
| 7 | AdmittedClosedRelation discards key, row and slot proofs | PROVED | closedRelationOver proves every key field is `kind: "closedId"` in fields (closedKeyHolds, ir/desc.ts:4804), yet relation.ts::closedReadTyping throws again on a missing key field and on a non-closedId last field. closedRows' parallel `written` map makes closedRelation re-find rows through two `defined` calls. Probe f7.ts: C with `slot(closedId(N), fin(O_other, "n"))`, listed beside a different closed relation O_schema also named "O", is admitted through checkedSchema. analysis/schema.ts #slot reads `this.owned.relations[slot.fin.owner]` by name, and schema.ts has no counterpart to heldToRosters for slots. `content: undefined` makes heldToRosters probe `value["fields"]`. Related but distinct: repr-admission #1 (OPEN, closed fields typed twice across admit.ts and analysis). | Land |
| 8 | DerivedDraft drops admitDerived's proofs; writtenOver optional; stored level | OPEN | The writtenOver sub-claim was judged in round 1: schema.2-r3 #3 (fixed 933bb5e3) kept `over` optional on purpose, because queryDescOf admits a query look-alike. own.ts #checkDerived checks parameters, contexts and the derived level again, and it must for the decoded door. Whether `level` stays a stored derived fact (computed in derivedAt, re-verified in own) or becomes computed once by ownership is a tradeoff no rule decides. | Owner decision |
| 9 | One ListDeclarations for every list kind; listedOf's index predicate never checks its item | PROVED | schema.ts::listedOf filters with `(_item, i): _item is FragmentsIn<Relations> => at.has(i)`: a type predicate that never reads `_item`. CONTRIBUTING Code rules reject "a type predicate that doesn't check what it claims". fragmentsAt is a parallel index set (listItem discards the fragment's value and records `i`). Does not hold: splitting ListOver re-argues round 1 schema.2-r3 #6 (fixed dcb6d168, which introduced the one ListOver dispatch on purpose). | Land |
| 10 | Relation, roster and query look-alikes admitted where other builders refuse them | OPEN | Holds: relationDescOf admits plain-JS look-alikes, re-admitting on every read, always under declaredNaming. namedRelation and heldToRosters probe `value["fields"]`. Descriptors themselves must still be builder-made (registry refuses look-alike descriptors, test/support/agreement/schemas.ts lookAlikeDescriptor). Round 1 schema.2-r3 #3 kept query look-alikes by decision. Whether relation, roster and query look-alikes stay a public JavaScript contract is the owner's call. | Owner decision |
| 11 | NamedRelation fabricates a closed roster's heading, widens primaryKey, scrapes descriptors | PROVED | The closed arm fabricates `fields: {id: closedId}`, `primaryKey: ["id"]` and `descriptors: {}`. Two readers then special-case it: relation.ts::fieldRoster and query/build/key.ts:117 (`named.kind === "closed" && field === "id"`). The relation arm types primaryKey ReadonlyArray where OrdinaryRelationDesc holds `readonly [string, ...string[]]` (ir/desc.ts:1792). member()'s `{}` fallback is dead: relationDescOf admitted the value, so `fields` is a plain record. The finOf writing sub-claim is by design (its doc: each reader judges its own count). | Land |
| 12 | place.by unvalidated; RosterDesc.order optional-means-ordered | PROVED | Probe f12.ts: `place.by("")`, `place.by("missing")` and `place.by("p")` (itself) are all admitted by relation(...), own and checkedSchema. placeBy checks only `typeof === "string"`. analysis/theory/instants.ts placeHead refuses byUnknown and byItself later, local checks a later stage makes. RosterDesc is two arms told apart by the presence of `order` (ir/desc.ts:1794-1806), read through rosterOrderOf `"order" in desc` at 3 sites (own.ts:2551, relation.ts:1010, :1578). | Land |
| 13 | FieldDecl pairs type and writing as independent fields | PROVED | Probe f13.ts, through the decoded door: a bool field written `drawn` or `instant` passes admitSchemaDesc and own, and is refused only by checkedSchema (analysis/schema.ts:1781, :1794, "a field the database's clock writes of instant's type", "a drawn field of type natural or a domain over an integer"): the pair is checked again downstream. A bool `place` and a bool `accumulated` with start `true` pass checkedSchema too. The builders prove each pair (drawnField isDrawnType, placed naturalDescriptor, accumulatedField no range/vector + storedLiteral), and the product type throws that proof away. | Land |
| 14 | Parallel SchemaDesc, SchemaContent and FragmentContent | OPEN | Holds: admitLevel builds desc and content side by side from one list, and FragmentContent.level is a SchemaContent with `below: undefined, fragments: []` beside separate declarations and statements arrays. Not shown: any divergent {desc, content} pair. Both are built in one place each (admitLevel, levels.ts contentOfDesc), and SchemaContent holds what SchemaDesc does not (canonical forms, level identity for sameLevel, entries, domains). Merging the serializable IR with the builder's identity record is a design tradeoff. | Owner decision |

## 1. writableEntry's writing dispatch

**Evidence.** Probe f1.ts output:
```
T writings {"k":"caller","v":"caller","p":"place","i":"instant","g":"generated"}
omit g,p,i REFUSED {"kind":"fieldNotFixed","field":"g"}
omit p,i (g head) REFUSED {"kind":"fieldNotFixed","field":"i"}
all in head WRITABLE head=["g:keyed","i:free","k:keyed","p:free","v:free"] fixed=[]
g,p literal-fixed, i head WRITABLE head=["i:free","k:keyed","v:free"] fixed=["g","p"]
```
schema/entry.ts::family (`writing === "drawn" || writing === "accumulated"`) decides head standing, omission and filter reads. physical/ddl/roles.ts::updatableFields re-reads `h.field.writing.kind !== "generated"` because HeadStanding cannot say it.

**Fix.** writableEntry switches exhaustively on `Writing["kind"]` for each target field. caller: head or fixed. drawn, accumulated, generated, instant, place: head or omitted, never fixed by a literal or context (refused). HeadStanding gets an arm for a field grizzle or PostgreSQL writes (no UPDATE), so `free` means caller-written. This deletes `family`, the ad hoc `generatedKey` scan's special case, and roles.ts updatableFields' generated re-check.

**Files.** packages/engine/src/schema/entry.ts, packages/engine/src/core/causes.ts, packages/engine/src/physical/ddl/roles.ts, packages/engine/src/write/frontend/targets.ts.

## 2. writingOf drops a generation

**Evidence.** Probe f2.ts: `relation with generated field ADMITTED fields: {"k":"caller","x":"caller"}`, own true, checked `["k:caller","x:caller"]`. The relation.generated written record gives the same. Probe f2b.ts: `slot(generated(closedId(R))) ADMITTED`, then `closed.relation over it ADMITTED`.

**Fix.** One field-entry registry per wrapper value, carrying its parsed Described, with writtenDecls dispatching exhaustively on the entry. An ordinary relation's written field refuses `generated` and `slot`, slotField takes its type through valueTypeOf (refuseWritten, generated included), and generatedFieldCopy's second registration goes. This deletes writingOf's `slot | generated | undefined → callerWriting` arm and slotField's hand list of wrapper kinds.

**Files.** packages/engine/src/schema/relation.ts, packages/engine/src/scalar/registry.ts.

## 4. A column descriptor admits a bare uuid

**Evidence.** Probe f4.ts on a raw Description: `admitSchemaDesc true / own true / checked true ["k:pg/int4","u:uuid/uuid"]`. Probe f4b.ts: a range over bool is refused only at checkedSchema.

**Fix.** A column's descriptor is its own type, excluding bare uuid (uuid only as a domain's base), and a range endpoint is the discrete endpoint union. Both are enforced by relationOver / the Description shape, the one decode both doors share. relation.ts::namedColumn's builder-only check goes. text drops `bytes`, read as languageOctets(language), so a contradicting pair cannot be written.

**Files.** packages/engine/src/ir/desc.ts, packages/engine/src/schema/relation.ts, packages/engine/src/schema/field-desc.ts, packages/engine/src/scalar/registry.ts.

## 5. Lower-level relations repeated at upper levels

**Evidence.** schema.ts::declaresFirst (`return !declared.has(d.desc.name)` with `below` consulted only for meaning). levels.ts::levelContent filters `declaredBelow`. own.ts #collectRelations compares textOf across levels, and #canonicalDesc skips `placed`. entry.ts::relationsOf iterates `levelChain(schema).toReversed()` with getOrInsert, where schema.ts::levelRelations iterates forward.

**Fix.** A level's Description lists only the relations it introduces: declaresFirst records a name only when neither the level nor any level below declares it, as the canonical description already does. A name repeated across levels in a decoded Description is refused by the decoder. entry.ts reads the one exported levelRelations. This deletes relationsOf, levelContent's declaredBelow filter, and #canonicalDesc's `placed`.

**Files.** packages/engine/src/schema/schema.ts, packages/engine/src/schema/entry.ts, packages/engine/src/schema/levels.ts, packages/engine/src/schema/own.ts, packages/engine/src/ir/desc.ts.

## 6. WritableEntry's fixed fields on the unfiltered arm

**Evidence.** schema/entry.ts:105-117 (`fixed` on the header). The filter loop at :414-429 keeps every literal binding and every var a context match binds. The unreachable check is at :392-395.

**Fix.** `fixed` moves to the `filtered` arm, and suppliers returns each head variable's target field, so the head loop reads that map and its `noSupplyingOccurrence 0` check goes. write/frontend/entry.ts fillQuery, fixedContexts and witnessEntry switch on the arm.

**Files.** packages/engine/src/schema/entry.ts, packages/engine/src/analysis/schema.ts, packages/engine/src/write/frontend/entry.ts.

## 7. AdmittedClosedRelation's lost proofs

**Evidence.** ir/desc.ts::closedRelationOver (closedKeyHolds, kind closedId). relation.ts::closedReadTyping's two throws. relation.ts::closedRows `written`. Probe f7.ts: `fin(O_other) rows within O_schema's count checked true`.

**Fix.** admitClosedRelation returns typed key descriptors and each fact paired with its written row, so closedReadTyping drops its throws and closedRelation its two `defined` lookups. closedRelation's owned content holds its described fields and each slot's owner Description. schema.ts holds each slot's fin owner to the schema's closed relation of that name by sameContent, as heldToRosters holds rosters, reading content rather than `value["fields"]`.

**Files.** packages/engine/src/schema/relation.ts, packages/engine/src/schema/schema.ts, packages/engine/src/ir/desc.ts.

## 9. listedOf's unchecked type predicate

**Evidence.** schema.ts:922-930, `.filter((_item, i): _item is FragmentsIn<Relations> => at.has(i))`. The places are recorded at admitList :632 after listItem :430 discards the fragment value.

**Fix.** ListDeclarations holds each fragment listed first as its value and content. listedOf reads those values' statements, with no index set and no predicate. Where TypeScript cannot prove the element type, the plainer type stands. This deletes fragmentsAt from ListDeclarations and AdmittedLevel.

**Files.** packages/engine/src/schema/schema.ts.

## 11. NamedRelation's fabricated closed heading

**Evidence.** relation.ts::namedRelation closed arm (:1572-1580). relation.ts::fieldRoster and query/build/key.ts:117 both special-case `closed && id`. NamedRelation relation arm `primaryKey: ReadonlyArray<string>` against ir/desc.ts:1792.

**Fix.** The closed arm carries its name and roster alone, and its readers (fieldRoster, key.ts, state.ts headings) dispatch on kind. The relation arm's primaryKey is non-empty. descriptors are read from the owned entry with no `{}` fallback. This deletes the synthetic id field and its two special cases.

**Files.** packages/engine/src/schema/relation.ts, packages/engine/src/query/build/key.ts, packages/engine/src/query/build/state.ts, packages/engine/src/schema/statements.ts.

## 12. place.by and roster order

**Evidence.** Probe f12.ts: `"" / "missing" / "p" relation built; checked true`. analysis/theory/instants.ts placeHead byUnknown, byItself. ir/desc.ts::rosterOrderOf `"order" in desc`.

**Fix.** placeBy admits its field with requireName, and relationOver refuses a `by` that names no other field of the relation, the check both doors pass. instants.ts keeps byUnkeyed alone, which needs the keys. RosterDesc states `order` in every arm, and rosterOrderOf goes (a format change, which migration bankruptcy regenerates).

**Files.** packages/engine/src/schema/relation.ts, packages/engine/src/ir/desc.ts, packages/engine/src/analysis/theory/instants.ts, packages/engine/src/schema/own.ts.

## 13. FieldDecl's independent type and writing

**Evidence.** Probe f13.ts: drawn bool and instant bool are refused only by checkedSchema, and place bool and accumulated bool pass it.

**Fix.** FieldDecl becomes one union keyed by writing. place carries its order (its type is natural), instant its clock type, drawn a drawn type (natural or integer domain), accumulated an accumulable type with a start of it, generated and caller a column type. The decoder parses into it, and one projection gives the column type. This deletes checkedSchema's drawn and instant type re-checks (analysis/schema.ts:1775-1796).

**Files.** packages/engine/src/ir/desc.ts, packages/engine/src/schema/relation.ts, packages/engine/src/analysis/schema.ts.
