# Verdicts: dup-core
Status: stop | Cost: $2.93 (first call length, 0 chars, $0 reported; two oversized splits stopped within seconds after the lane's sizing note and redone, nothing reported; split-a 1.13 + cont-1 0.35; split-b 1.13 + cont-1 0.32). split-a = identity.ts, brand.ts, trusted.ts; split-b = canonical.ts, set.ts, zset.ts, order.ts, sha256.ts, digest.ts, hex.ts, scalar/sha256.ts, domain/digest.ts. Not reviewed by either split: decoder.ts, ids.ts, stems.ts, json-strings.ts, lines.ts, text.ts, literal.ts, record.ts, function.ts, lazy.ts, share.ts, certificate.ts, domain/parser.ts.

Verified at grizzle origin/main 7f53010b8 (no commit touched core/ since 1ae9e2d0).

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---|---|---|---|
| 1 | split-a#1 admittedIdentifier is an unchecked second door for Identifier<K> | DISPROVED | At origin/main 7f53010b8 every caller reads a source CONTRIBUTING.md (Code rules, 'The engine is pure') trusts: live/notify.ts (an authenticated batch, after isInstalledIdentifier), adapter/live/router.ts (the sealed served file's footprint), adapter/live/changes.ts (pgoutput, PostgreSQL's answer), adapter/errors/failures.ts (an ErrorResponse field, PostgreSQL's answer). Brands are 'type-only and unchecked' by the same rules. | Drop |
| 2 | split-a#2 identity.login/role/wholeSchema mint unfitted identities; Fitted is bypassable; decodedColumn's bound proof is discarded | PROVED | At origin/main 7f53010b8: the exported `identity` object holds login/role/wholeSchema, which mint with no length check; fitted (loginIdentity/roleIdentity/wholeSchemaIdentity) is the checked door, yet roleSchema and policy take Identity<"role">, not Fitted<"role">, so the type admits an unfitted role, and adapter/migrate/uninstall.ts:276 calls identity.wholeSchema(level) on a bare string. admitClosedIdField (schema/relation.ts:540) checks the closed-id field's byte bound and returns a plain string; identity.decodedColumn takes any DeclaredName. In-tree callers of identity.login/role are only fitted's. | Land |
| 3 | split-a#3 HostMark over a union of keys forges another module's Marked brand without its key | PROVED | Typecheck probe (tsc --strict, the types of brand.ts and constructors.ts copied verbatim, scratch ~/.cache/grizzle/N-NEON-R2-tmp/verify-codec-dup/probe/probe.ts): `const forged: Secret = mintOf<HostKeysOf<Secret> / typeof mine>(mine)(1)` compiles with no error, where Secret = Marked<number, typeof secret> and the module holds only `mine`; `mintOf(wide: symbol)` is refused (UniqueKey). UniqueKey refuses `symbol` alone, not a union, and HostMark<A / B> holds both members, so it is assignable to HostMark<A>. This contradicts Marked's doc ('only the module that holds the key mints one') and the purpose of 13066664 (round 1 fields.1.md, which made the key a held value). admitHostKey's well-known-symbol sub-claim not checked. | Land |
| 4 | split-a#4 nominal and trusted let any module forge any brand | DISPROVED | Re-argues a code rule: CONTRIBUTING.md 'Brands are type-only and unchecked, each minted by one function', enforced by oxlint brands-sole-mint and review, with trusted.ts the named trust door (its oxlint override). | Drop |
| 5 | split-a#5 Role and slot names cross as bare string; installationRoleOf silently drops; RoleInstallation is a public input with optional members | PROVED | At origin/main 7f53010b8: roleInSpace(space, name: string) returns Result<string, ...> and in the stems arm returns name unchecked; installationRoleOf wraps it in `if (role.ok)` for liveSource/functionOwner, dropping a role on a failure maxRolePrefixBytes rules out; RoleInstallation = { database?: string; rolePrefix?: string } is the parameter of roleNameOf (adapter/served/served.ts), exported from packages/grizzle `./runtime` (src/runtime.ts:13), against CONTRIBUTING.md's Total records rule ('A public input has no optional property'); `database` is not read by roleNameOf. | Land |
| 6 | split-a#6 Constructors take bare string where the converted schema identifier is meant | PROVED | At origin/main 7f53010b8: identity.liveSource(root: string) and identity.functionOwner(root: string) take the level's converted schema identifier as string; callers pass identifierOf(...) (physical/ddl/functions.ts:171), b.schema (physical/ddl/live.ts:157), root (program/live.ts:93), level (core/identity.ts:798) and r.is.level (adapter/migrate/uninstall.ts:223), so a SchemaName (declared spelling) would compile in their place. No wrong call found; the relation/field-constructor sub-claim not proved. | Land |
| 7 | split-a#7 lawFunction's and canonicalWholeView's canonical encodings are not injective | PROVED | At origin/main 7f53010b8: lawFunction's parts are [relation, law, ...rulePartParts(part), ...reads], rulePartParts giving [] for the whole law and [axis] for an axis, and mint's canonical is kind + the parts concatenated; so (part law, reads [holding, T]) and (part axis holding, reads [T]) give one canonical, one identifier, and censusOf (prior.canonical === canonical) reports no collision. Reachable when a law reads a relation declared with an axis's name (holding, owner, predecessor, last). canonicalWholeView(digest) and wholeView(relation) share kind wholeView and a one-text part list. The module header claims the encoding is injective. | Land |
| 8 | split-a#8 Readable wholeSchema `__<schema>` collides in shape with hashed `__<stem>_<digest>` | PROVED | At origin/main 7f53010b8: wholeSchema renders readable(`__${level}`); hashedStem accepts any name led by `__` whose last 10 characters after `_` are base32, and every lowercase letter is base32, so `__app_production` reads as hashed stem `app`. TemporaryCensus's doc ('no name grizzle fixes ends, as a hashed one does, in `_` and digestChars characters of base32') is false for it. Impact is bounded: stemOf/roleNameForm are only called on role names (adapter/served/served.ts:152, login.ts:193, deploy/render/variables.ts:63), which a readable role never leads with `__`, and TemporaryCensus refuses a temporary that meets a standing name. Sub-claims on roleNameForm's length and pg_ checks not proved. | Land |
| 9 | split-a#9 lawColumn, derivedKey and uniqueProbe put hashed identifiers into Identity parts | PROVED | At origin/main 7f53010b8: LawColumnStatement's family and fold are Identifier<"law"> (hashed, identity.law mints hashed), placed in lawColumn's parts ([column.kind, column.family, column.fold, plane]) and spelled into its display; derivedKey's parts hold `table`, a view's installed identifier, and uniqueProbe's hold `object`, an installed name. The module header: 'Identities are ordered by their kinds and parts, never by their identifiers: a digest is no order'; compareIdentities orders by parts (physical/ddl/context.ts:767, program/install.ts:154). | Land |
| 10 | split-a#10 SchemaName and RolePrefix admit `pg`, so every role they lead starts with pg_ | PROVED | At origin/main 7f53010b8: parseSchemaName refuses only conversion.startsWith("pg_") and parseRolePrefix only prefix.startsWith("pg_"); `pg` passes both, and login/role stems `<schema>__<name>` and roleInSpace's `<prefix>__<stem>` then begin `pg__`, which PostgreSQL reserves for roles (42939). A prefix led by `_` (allowed, `[a-z_]` first) makes `___<stem>`, led by the hashed lead. Not run against PostgreSQL; the reservation is PostgreSQL's documented pg_ rule. | Land |
| 11 | split-b#1 Canonical JSON is traversed by three writers in core/canonical.ts | PROVED | At origin/main 7f53010b8: Walk (encode, encodeOver, toJson), writeIdentityText (its own PendingArray/PendingRecord stack, writeIdentityArray/Record) and writeJson (its own JsonFrame stack, sorting members with Object.entries(...).toSorted(compareStrings)) each walk a value into canonical JSON; arrayText assembles an array text with no length bound. The refusal-order and dead-fallback sub-claims not checked. | Land |
| 12 | split-b#2 omitSourceLocs drops every string property named `spelling` (and language records) at any depth, so closed facts differing only there compare equal | PROVED | At origin/main 7f53010b8: omitSourceLocs omits `(key === "spelling" && typeof value === "string")` on any object. schema/relation.ts (closed rows, ~1099) keys each row's literals by field name (a text field's literal is its string, scalar/literal.ts hostLiteral) and refuses two rows of one key only if `!sameContent(earlier, literals)`: two closed facts of one key differing only in a text field named `spelling` are taken as one, the second silently dropped. The snapshot fingerprint (deploy/snapshot/build.ts:156, digest(..., withoutSourceLocs)) and ir/desc.ts identities read the same rule. | Land |
| 13 | split-b#3 sameBy diverges from encode on cycles, non-canonical values and Map/Set order | DISPROVED | At origin/main 7f53010b8: canonicalEquals is documented over 'the values the compiler owns', trees it builds; collectedEquals' only caller is served/difference.ts over servedFile's rebuilt Maps/Sets, whose order its one reader fixes. No caller passes a cyclic or foreign value; no failure reachable. | Drop |
| 14 | split-b#4 One unbranded Json for three dialects; fromJson admits -0 and non-plain objects | DISPROVED | At origin/main 7f53010b8: fromJson's one caller is ir/format-codec.ts over files grizzle writes and seals (core/format.ts); toJson/transportJson feed snapshot build/read and ir/desc.ts; writeArtifactJson's callers (served/json.ts, plan/openapi.ts, packages/openapi) never pass its output to fromJson. No caller mixes the dialects, and the reader's input is a sealed artifact. | Drop |
| 15 | split-b#5 compareQuotedTuples re-implements listOrder(compareQuoted(...)) | PROVED | At origin/main 7f53010b8: compareQuotedTuples(units) compares element by element by compareQuoted(units) and puts the longer of a shared prefix first; core/order.ts::listOrder(item) is that loop with the same longer-first tie (compareNumbers(b.length, a.length)). Same order, two implementations. tupleKeyedSet's drop sub-claim is its documented contract, not proved. | Land |
| 16 | split-b#6 SHA-256 digest encodings split across modules | PROVED | At origin/main 7f53010b8, narrowed: two base32 encoders of a SHA-256 digest with two copies of the RFC 4648 alphabet: core/identity.ts::digestOf (sha256Hex, then parseInt over hex digits four bits at a time, first digestChars characters) and core/sha256.ts::sha256Base32 (bytes, MSB first). Both read the digest's bits most significant first, so digestOf equals sha256Base32's first 10 characters. Not proved: the brand-per-encoding and sha256FromText sub-claims (sha256FromText reads only grizzle's own DETAIL text, codec/read.ts detailValue), the Sha256Messages hazard. | Land |
| 17 | split-b#7 ZSet admits zero/NaN weights and value selection is not associative | DISPROVED | At origin/main 7f53010b8: every weight comes from weightOf (±1) (runtime/write/net.ts), and the one composition is a left fold in write order (net.ts later.reduce(addInto, first)), whose value rule addInto documents; physical/ddl/rules.ts nets in SQL. No zero or NaN weight is produced and no other grouping is applied. | Drop |
| 18 | split-b#8 variantDigestOf admits through a synthetic firstCodebook | DISPROVED | At origin/main 7f53010b8: firstCodebook(rostersIn(type)) holds every current handle of the type's rosters, admitValue checks membership, hostOf yields handles, and hostVariantDigest reads handles only (its doc and domain/digest.ts's), so no code of the synthetic book reaches the digest; the drift claimed has no path. | Drop |
| 19 | split-b#9 core/canonical.ts hosts int4Max apart from the other integer bounds (and refusal signalling, KeyLedger) | PROVED | At origin/main 7f53010b8, narrowed: int4Max is exported from core/canonical.ts (unused there; read by core/wire.ts and ir/carriers.ts) while int2Max, int4Min and int8Max live in ir/carriers.ts: one concept, two owners. The Refusal/KeyLedger placement sub-claims are module layout with no failure; not proved (KeyLedger's spelling hazard is split-b#2). | Land |

## 2. split-a#2 identity.login/role/wholeSchema mint unfitted identities; Fitted is bypassable; decodedColumn's bound proof is discarded

Evidence: At origin/main 7f53010b8: the exported `identity` object holds login/role/wholeSchema, which mint with no length check; fitted (loginIdentity/roleIdentity/wholeSchemaIdentity) is the checked door, yet roleSchema and policy take Identity<"role">, not Fitted<"role">, so the type admits an unfitted role, and adapter/migrate/uninstall.ts:276 calls identity.wholeSchema(level) on a bare string. admitClosedIdField (schema/relation.ts:540) checks the closed-id field's byte bound and returns a plain string; identity.decodedColumn takes any DeclaredName. In-tree callers of identity.login/role are only fitted's.

Proposed fix: Make login/role/wholeSchema module-private so the Fitted constructors are their only doors, type roleSchema/policy over Fitted<"role">, and have admitClosedIdField return a brand that decodedColumn requires; deletes the unchecked public mints.

Files: packages/engine/src/core/identity.ts, packages/engine/src/physical/ddl/roles.ts, packages/engine/src/physical/ddl/names.ts, packages/grizzle/src/adapter/migrate/uninstall.ts, packages/engine/src/schema/relation.ts

## 3. split-a#3 HostMark over a union of keys forges another module's Marked brand without its key

Evidence: Typecheck probe (tsc --strict, the types of brand.ts and constructors.ts copied verbatim, scratch ~/.cache/grizzle/N-NEON-R2-tmp/verify-codec-dup/probe/probe.ts): `const forged: Secret = mintOf<HostKeysOf<Secret> | typeof mine>(mine)(1)` compiles with no error, where Secret = Marked<number, typeof secret> and the module holds only `mine`; `mintOf(wide: symbol)` is refused (UniqueKey). UniqueKey refuses `symbol` alone, not a union, and HostMark<A | B> holds both members, so it is assignable to HostMark<A>. This contradicts Marked's doc ('only the module that holds the key mints one') and the purpose of 13066664 (round 1 fields.1.md, which made the key a held value). admitHostKey's well-known-symbol sub-claim not checked.

Proposed fix: Have UniqueKey refuse a union of symbols as well as `symbol` (K is one unique symbol), so a mint is only ever under the one key its caller passes; nothing else changes.

Files: packages/engine/src/core/brand.ts, packages/engine/src/types/fields/constructors.ts

## 5. split-a#5 Role and slot names cross as bare string; installationRoleOf silently drops; RoleInstallation is a public input with optional members

Evidence: At origin/main 7f53010b8: roleInSpace(space, name: string) returns Result<string, ...> and in the stems arm returns name unchecked; installationRoleOf wraps it in `if (role.ok)` for liveSource/functionOwner, dropping a role on a failure maxRolePrefixBytes rules out; RoleInstallation = { database?: string; rolePrefix?: string } is the parameter of roleNameOf (adapter/served/served.ts), exported from packages/grizzle `./runtime` (src/runtime.ts:13), against CONTRIBUTING.md's Total records rule ('A public input has no optional property'); `database` is not read by roleNameOf.

Proposed fix: Brand the cluster role (minted only by roleInSpace, with an infallible arm for the hashed roles so installationRoleOf has no `if (role.ok)`), type liveSlotOf over Identifier<"liveSource">, and make roleNameOf take a RoleSpace variant ({ kind: stems } | { kind: prefixed, prefix }) instead of the optional bag; deletes RoleInstallation.

Files: packages/engine/src/core/identity.ts, packages/grizzle/src/adapter/served/served.ts, packages/engine/src/plan/runtime.ts

## 6. split-a#6 Constructors take bare string where the converted schema identifier is meant

Evidence: At origin/main 7f53010b8: identity.liveSource(root: string) and identity.functionOwner(root: string) take the level's converted schema identifier as string; callers pass identifierOf(...) (physical/ddl/functions.ts:171), b.schema (physical/ddl/live.ts:157), root (program/live.ts:93), level (core/identity.ts:798) and r.is.level (adapter/migrate/uninstall.ts:223), so a SchemaName (declared spelling) would compile in their place. No wrong call found; the relation/field-constructor sub-claim not proved.

Proposed fix: Type liveSource/functionOwner/installationRoleOf's level over Identifier<"schema"> so the declared spelling cannot stand there; no runtime change.

Files: packages/engine/src/core/identity.ts, packages/engine/src/program/live.ts, packages/engine/src/physical/ddl/live.ts, packages/engine/src/physical/ddl/functions.ts, packages/grizzle/src/adapter/migrate/uninstall.ts

## 7. split-a#7 lawFunction's and canonicalWholeView's canonical encodings are not injective

Evidence: At origin/main 7f53010b8: lawFunction's parts are [relation, law, ...rulePartParts(part), ...reads], rulePartParts giving [] for the whole law and [axis] for an axis, and mint's canonical is kind + the parts concatenated; so (part law, reads [holding, T]) and (part axis holding, reads [T]) give one canonical, one identifier, and censusOf (prior.canonical === canonical) reports no collision. Reachable when a law reads a relation declared with an axis's name (holding, owner, predecessor, last). canonicalWholeView(digest) and wholeView(relation) share kind wholeView and a one-text part list. The module header claims the encoding is injective.

Proposed fix: Give lawFunction structured parts ([relation, law, part as a tagged list, reads as one list]) and canonicalWholeView a part shape of its own (a tag beside the digest); a format change, permitted under migration bankruptcy.

Files: packages/engine/src/core/identity.ts

## 8. split-a#8 Readable wholeSchema `__<schema>` collides in shape with hashed `__<stem>_<digest>`

Evidence: At origin/main 7f53010b8: wholeSchema renders readable(`__${level}`); hashedStem accepts any name led by `__` whose last 10 characters after `_` are base32, and every lowercase letter is base32, so `__app_production` reads as hashed stem `app`. TemporaryCensus's doc ('no name grizzle fixes ends, as a hashed one does, in `_` and digestChars characters of base32') is false for it. Impact is bounded: stemOf/roleNameForm are only called on role names (adapter/served/served.ts:152, login.ts:193, deploy/render/variables.ts:63), which a readable role never leads with `__`, and TemporaryCensus refuses a temporary that meets a standing name. Sub-claims on roleNameForm's length and pg_ checks not proved.

Proposed fix: Render the whole-views schema in a shape no hashed name has (its own lead, or hashed itself), making the stated disjointness true by construction; a format change.

Files: packages/engine/src/core/identity.ts

## 9. split-a#9 lawColumn, derivedKey and uniqueProbe put hashed identifiers into Identity parts

Evidence: At origin/main 7f53010b8: LawColumnStatement's family and fold are Identifier<"law"> (hashed, identity.law mints hashed), placed in lawColumn's parts ([column.kind, column.family, column.fold, plane]) and spelled into its display; derivedKey's parts hold `table`, a view's installed identifier, and uniqueProbe's hold `object`, an installed name. The module header: 'Identities are ordered by their kinds and parts, never by their identifiers: a digest is no order'; compareIdentities orders by parts (physical/ddl/context.ts:767, program/install.ts:154).

Proposed fix: Carry the Identity<"law">, Identity<"view"> and the unique object's Identity in those parts (displays read their displays), so ordering and COMMENTs never read a digest; a format change.

Files: packages/engine/src/core/identity.ts, packages/engine/src/physical/derived/objects.ts

## 10. split-a#10 SchemaName and RolePrefix admit `pg`, so every role they lead starts with pg_

Evidence: At origin/main 7f53010b8: parseSchemaName refuses only conversion.startsWith("pg_") and parseRolePrefix only prefix.startsWith("pg_"); `pg` passes both, and login/role stems `<schema>__<name>` and roleInSpace's `<prefix>__<stem>` then begin `pg__`, which PostgreSQL reserves for roles (42939). A prefix led by `_` (allowed, `[a-z_]` first) makes `___<stem>`, led by the hashed lead. Not run against PostgreSQL; the reservation is PostgreSQL's documented pg_ rule.

Proposed fix: Refuse `pg` itself beside `pg_`-led names in both parsers (the rule is: the name the separator follows must not make a pg_ lead), and refuse a role prefix led by `_`; deletes nothing, closes the brand's claim.

Files: packages/engine/src/core/identity.ts

## 11. split-b#1 Canonical JSON is traversed by three writers in core/canonical.ts

Evidence: At origin/main 7f53010b8: Walk (encode, encodeOver, toJson), writeIdentityText (its own PendingArray/PendingRecord stack, writeIdentityArray/Record) and writeJson (its own JsonFrame stack, sorting members with Object.entries(...).toSorted(compareStrings)) each walk a value into canonical JSON; arrayText assembles an array text with no length bound. The refusal-order and dead-fallback sub-claims not checked.

Proposed fix: One traversal (Walk) parameterized by its reading and its sink, writeJson being Walk over an already-admitted Json form and writeIdentityText Walk with the token sink; deletes the two extra stacks.

Files: packages/engine/src/core/canonical.ts

## 12. split-b#2 omitSourceLocs drops every string property named `spelling` (and language records) at any depth, so closed facts differing only there compare equal

Evidence: At origin/main 7f53010b8: omitSourceLocs omits `(key === "spelling" && typeof value === "string")` on any object. schema/relation.ts (closed rows, ~1099) keys each row's literals by field name (a text field's literal is its string, scalar/literal.ts hostLiteral) and refuses two rows of one key only if `!sameContent(earlier, literals)`: two closed facts of one key differing only in a text field named `spelling` are taken as one, the second silently dropped. The snapshot fingerprint (deploy/snapshot/build.ts:156, digest(..., withoutSourceLocs)) and ir/desc.ts identities read the same rule.

Proposed fix: Mark the non-semantic values by representation, not by property name: SourceLoc, TextLanguage and a pattern value's spelling carry a canonical.ts symbol (as canonicalTag/standInTag do) that the walk skips, so a user field named spelling or language is never omitted; deletes the name-keyed omit rule.

Files: packages/engine/src/core/canonical.ts, packages/engine/src/ir/pattern.ts, packages/engine/src/ir/scalar.ts, packages/engine/src/schema/relation.ts

## 15. split-b#5 compareQuotedTuples re-implements listOrder(compareQuoted(...))

Evidence: At origin/main 7f53010b8: compareQuotedTuples(units) compares element by element by compareQuoted(units) and puts the longer of a shared prefix first; core/order.ts::listOrder(item) is that loop with the same longer-first tie (compareNumbers(b.length, a.length)). Same order, two implementations. tupleKeyedSet's drop sub-claim is its documented contract, not proved.

Proposed fix: Define compareQuotedTuples as listOrder(compareQuoted(units)), deleting its loop.

Files: packages/engine/src/core/text.ts, packages/engine/src/core/order.ts

## 16. split-b#6 SHA-256 digest encodings split across modules

Evidence: At origin/main 7f53010b8, narrowed: two base32 encoders of a SHA-256 digest with two copies of the RFC 4648 alphabet: core/identity.ts::digestOf (sha256Hex, then parseInt over hex digits four bits at a time, first digestChars characters) and core/sha256.ts::sha256Base32 (bytes, MSB first). Both read the digest's bits most significant first, so digestOf equals sha256Base32's first 10 characters. Not proved: the brand-per-encoding and sha256FromText sub-claims (sha256FromText reads only grizzle's own DETAIL text, codec/read.ts detailValue), the Sha256Messages hazard.

Proposed fix: digestOf = sha256Base32(canonical) cut to digestChars, deleting identity.ts's hex-to-base32 loop and alphabet; identifiers byte-identical.

Files: packages/engine/src/core/identity.ts, packages/engine/src/core/sha256.ts

## 19. split-b#9 core/canonical.ts hosts int4Max apart from the other integer bounds (and refusal signalling, KeyLedger)

Evidence: At origin/main 7f53010b8, narrowed: int4Max is exported from core/canonical.ts (unused there; read by core/wire.ts and ir/carriers.ts) while int2Max, int4Min and int8Max live in ir/carriers.ts: one concept, two owners. The Refusal/KeyLedger placement sub-claims are module layout with no failure; not proved (KeyLedger's spelling hazard is split-b#2).

Proposed fix: Give PostgreSQL's integer bounds one owner module low enough for core/wire.ts to import (int2/int4/int8 min and max together), deleting int4Max from canonical.ts.

Files: packages/engine/src/core/canonical.ts, packages/engine/src/ir/carriers.ts, packages/engine/src/core/wire.ts
