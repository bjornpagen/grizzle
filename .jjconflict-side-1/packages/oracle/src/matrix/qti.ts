import type { Requirement } from "#oracle/matrix/types.ts"

/** The QTI database's checkout: qti-pie at its tip, its timeback installation the database QTI-service runs. */
const q = "qti-pie@59868524"
/** QTI-service's checkout: metis main at the hub. */
const s = "metis@720154cd"
/** The construct audit the schema rows (QTI-001..QTI-033) cite: qti-pie@59868524's three configurations dumped by
 * their vendored v1 grizzle (5b29a12d), their schemas carried by `oracle import`'s importer, and run through next
 * 842d80a4's Desc.Decode, Check.Schema and Check.Access (timeback refused 208, pantry 29, checks 10; at db538fcb 288,
 * 77, 12). */
const audit = "next 842d80a4, oracle import of qti-pie@59868524"
/** The audit with programs (QTI-036, QTI-037): the same configurations carried with their logins and programs by
 * `oracle import` at next 27c1dd99 (timeback: 2,540 queries and 10 update programs carried, 1,501 declarations left
 * out), its schemas refused at 344efa6e as timeback 176, pantry 28, checks 38, its programs never reached. */
const programsAudit = "next 27c1dd99, oracle import of qti-pie@59868524 with its programs"

/** QTI's requirements of grizzle next (see types.ts Requirement). */
export const qtiRequirements: ReadonlyArray<Requirement> = [
	{
		id: "QTI-001",
		consumer: "qti",
		need: "An inclusion into a superkey of its target (a key plus a discriminating column, as ItemMode(package, path, root) in Document(package, path, root)) is enforced by probing an index that leads with the target's key.",
		caller: `${q}:packages/pantry/src/qti/declarations.ts:217 contained(ItemMode, Document)`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `accepted by Check.Schema at 842d80a4 (C-CHECK; 0 GZ0401 left, 82 at db538fcb), held by no test the matrix can name and no PostgreSQL probe of the index-led check (${audit})`
		}
	},
	{
		id: "QTI-002",
		consumer: "qti",
		need: 'A column of an enumeration subset (closedId(DocumentRoot, { only: ["item"] })) is included in its full enumeration\'s column, compatible by injection.',
		caller: `${q}:packages/pantry/src/qti/declarations.ts:146 ItemMode.root`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `accepted by Check.Schema at 842d80a4 (C-CHECK; 0 GZ0402 left, 48 at db538fcb), held by no test the matrix can name and no PostgreSQL probe (${audit})`
		}
	},
	{
		id: "QTI-003",
		consumer: "qti",
		need: "An inclusion or key whose side is a selection (typedDeclarations: DeclarationName where cardinality <> 'record') holds only over the selected rows.",
		caller: `${q}:packages/pantry/src/qti/declarations.ts:170 typedDeclarations`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `GZ0090 a constraint side's selection: 60 in timeback, 6 in pantry (${audit})`
		}
	},
	{
		id: "QTI-004",
		consumer: "qti",
		need: "A tuple constraint (check Test_parts_counted: TestRoot.parts >= 1) refuses every row that falsifies it, as a CHECK.",
		caller: `${q}:packages/pantry/src/qti/tests.ts:523 Test_parts_counted`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `GZ0090 a constraint other than a key or an inclusion dependency: 49 in timeback, 8 in pantry (${audit})`
		}
	},
	{
		id: "QTI-005",
		consumer: "qti",
		need: "A declared key beside the primary key (DeclarationName(package, path, identifier)) is unique and serves as an inclusion target.",
		caller: `${q}:packages/pantry/src/qti/declarations.ts:177 key(DeclarationName)`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `GZ0090 a declared key beside the primary key: 33 in timeback, 8 in pantry (${audit})`
		}
	},
	{
		id: "QTI-006",
		consumer: "qti",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		need: "A dense sequence below a count: a parent's count (TestRoot.parts) equals its members' positions, gapless from 0 (TestPart), checked at commit; the importer carries it as an overlap term.",
=======
		need: "A dense sequence below a count: a parent's count (TestRoot.parts) equals its members' positions, gapless from 0 (TestPart), checked at commit; v1 states it by a predecessor term (`pred`, a position's predecessor), which the importer refuses as a named gap.",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		need: "A dense sequence below a count: a parent's count (TestRoot.parts) equals its members' positions, gapless from 0 (TestPart), checked at commit; v1 states it by a predecessor term (`pred`, a position's predecessor), which the importer refuses as a named gap.",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		need: "A dense sequence below a count: a parent's count (TestRoot.parts) equals its members' positions, gapless from 0 (TestPart), checked at commit; v1 states it by a predecessor term (`pred`, a position's predecessor), which the importer refuses as a named gap.",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		need: "A dense sequence below a count: a parent's count (TestRoot.parts) equals its members' positions, gapless from 0 (TestPart), checked at commit; v1 states it by a predecessor term (`pred`, a position's predecessor), which the importer refuses as a named gap.",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		caller: `${q}:packages/pantry/src/qti/tests.ts:94 TestPart`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			status: `GZ0090 a temporal (overlap) term: 24 in timeback, 1 in pantry (${audit}); the construct is a dense sequence of positions, not a period`
=======
			status: `importer gap: a pred term in a side (an attribute's predecessor): 29 in timeback, 4 in pantry (qti-pie 59868524's dumps); the construct is a dense sequence of positions, not a period, and no Next side term states it`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			status: `importer gap: a pred term in a side (an attribute's predecessor): 29 in timeback, 4 in pantry (qti-pie 59868524's dumps); the construct is a dense sequence of positions, not a period, and no Next side term states it`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			status: `importer gap: a pred term in a side (an attribute's predecessor): 29 in timeback, 4 in pantry (qti-pie 59868524's dumps); the construct is a dense sequence of positions, not a period, and no Next side term states it`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			status: `importer gap: a pred term in a side (an attribute's predecessor): 29 in timeback, 4 in pantry (qti-pie 59868524's dumps); the construct is a dense sequence of positions, not a period, and no Next side term states it`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	},
	{
		id: "QTI-007",
		consumer: "qti",
		need: "Derived relations (17 in timeback's schema, constant values relations such as RefKindRoot) read as their definitions and are stored or computed as the storage decision proves.",
		caller: `${q}:packages/timeback/src/schema.ts:3489 BundledExternalReference`,
		owner: "C-LOGICAL",
		coverage: {
			kind: "open",
			status: `GZ0090 a derived relation: 15 in timeback, 2 in pantry, 5 in checks (${audit}); refused at Check.Schema until C-LOGICAL's elaborator types derived bodies (CUT 1A-2), storage C-DELTA`
		}
	},
	{
		id: "QTI-008",
		consumer: "qti",
		need: "A computed attribute (textDigest = sha256(text), octets = octetLength(text)) is written by the database from its row, never by the caller.",
		caller: `${q}:packages/pantry/src/qti/operators.ts:125 textDigest`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `GZ0090 a computed attribute: 15 in timeback, 3 in pantry (${audit})`
		}
	},
	{
		id: "QTI-009",
		consumer: "qti",
		need: "An inclusion into a derived (closed values) relation (PackagedReference(kind, targetRoot) in RefKindRoot) is checked set-wise.",
		caller: `${q}:packages/pantry/src/qti/rosters.ts:306 RefKindRoot`,
		owner: "C-DELTA",
		coverage: {
			kind: "open",
			status: `GZ0090 an inclusion dependency over a mutable or derived relation: 10 in timeback, 1 in pantry, 5 in checks (${audit})`
		}
	},
	{
		id: "QTI-010",
		consumer: "qti",
		need: "A refinement type's predicate (DocumentTime: int8 between 0 and 253402300799999999; Qti's int8 time refinement >= 0) is a domain CHECK every value meets.",
		caller: `${q}:packages/timeback/src/schema.ts:479 DocumentTime`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status: `GZ0090 a refinement type's predicate: 2 in timeback (${audit})`
		}
	},
	{
		id: "QTI-011",
		consumer: "qti",
		need: "A byte string bounded in length and valid UTF-8 (bytea.utf8(sourceBytesMax)) stores the bytes sent and refuses invalid UTF-8 and one byte more.",
		caller: `${q}:packages/timeback/src/schema.ts:1344 SourceBytes.bytes`,
		owner: "C-DESC",
		coverage: {
			kind: "open",
			status:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				"missing: g.bytea.utf8(n) is in the TypeScript API and Desc version 3 (NEXT-API 35c66abf); Idris Desc.Decode reads only version 2 (C-DESC, in land-push), the octet_length and UTF-8 CHECKs are C-DDL's; importer gap: a refinedBytea field (SourceBytes, RawXmlBytes left out)"
=======
				"missing: g.bytea.utf8(n) is in the TypeScript API; the importer carries v1's refined bytea (SourceBytes, RawXmlBytes) as a bytea of its byte bound, UTF-8 or opaque as v1 states; its octet_length and UTF-8 CHECKs in the generated DDL, and their refusals of one byte more and of invalid UTF-8, are not yet observed (C-DDL)"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				"missing: g.bytea.utf8(n) is in the TypeScript API; the importer carries v1's refined bytea (SourceBytes, RawXmlBytes) as a bytea of its byte bound, UTF-8 or opaque as v1 states; its octet_length and UTF-8 CHECKs in the generated DDL, and their refusals of one byte more and of invalid UTF-8, are not yet observed (C-DDL)"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				"missing: g.bytea.utf8(n) is in the TypeScript API; the importer carries v1's refined bytea (SourceBytes, RawXmlBytes) as a bytea of its byte bound, UTF-8 or opaque as v1 states; its octet_length and UTF-8 CHECKs in the generated DDL, and their refusals of one byte more and of invalid UTF-8, are not yet observed (C-DDL)"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				"missing: g.bytea.utf8(n) is in the TypeScript API; the importer carries v1's refined bytea (SourceBytes, RawXmlBytes) as a bytea of its byte bound, UTF-8 or opaque as v1 states; its octet_length and UTF-8 CHECKs in the generated DDL, and their refusals of one byte more and of invalid UTF-8, are not yet observed (C-DDL)"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	},
	{
		id: "QTI-012",
		consumer: "qti",
		need: "Six lock groups keyed by SHA-256 digests (TimebackSource, Title, RawXml, Content, Body, Media) are written once by their founding write and read without locks after it commits.",
		caller: `${q}:packages/timeback/src/schema.ts:1299 timebackSource`,
		owner: "C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"importer gap: a write-once lock group read as an insert-only one (8 approximations); no v2 lock group states write-once"
		}
	},
	{
		id: "QTI-013",
		consumer: "qti",
		need: "A refined value (str.bytes, str.regex, domain) keeps its refinement through every read, parameter and key, not only its base type.",
		caller: `${q}:packages/timeback/src/schema.ts:409 str.regex`,
		owner: "NEXT-ORACLE",
		coverage: {
			kind: "open",
			status: "importer gap: a refined value read as its base (16 approximations in timeback)"
		}
	},
	{
		id: "QTI-014",
		consumer: "qti",
		need: "A clocked write stamps the database's clock (micros) under its lock group's lock, so each key's changes are strictly ordered in time.",
		caller: `${q}:packages/timeback/src/logins.ts:4238 continueItemPublished`,
		owner: "C-LOWER",
		coverage: {
			kind: "open",
			status:
				"missing: programs are not carried by oracle import (logins carry grants only); 47 g.clocked sites"
		}
	},
	{
		id: "QTI-015",
		consumer: "qti",
		need: "Paged, answered listings (136) read one index range in the window's order, O(log n + offset + size), with a positioned page token.",
		caller: `${q}:packages/timeback/src/facet-lists.ts:313 facetCreatedAtAsc`,
		owner: "C-PLAN",
		coverage: {
			kind: "open",
			status: "missing: programs are not carried by oracle import; no QTI read compiles on next"
		}
	},
	{
		id: "QTI-016",
		consumer: "qti",
		need: "Key reads (a key's reply, history, texts and facts) cost O(k log n) for the k keys named, one descent a relation.",
		caller: `${q}:packages/timeback/src/logins.ts:979 replyAt`,
		owner: "C-PLAN",
		coverage: {
			kind: "open",
			status: "missing: programs are not carried by oracle import; no QTI read compiles on next"
		}
	},
	{
		id: "QTI-017",
		consumer: "qti",
		need: "Search filters match a case-insensitive copy of a text by a parameter pattern (Text.matches as PostgreSQL ~*, Text.contains) over every live key of a kind.",
		caller: `${q}:packages/timeback/src/logins.ts:4722 Text.matches over the title's case-insensitive copy`,
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"missing: programs are not carried by oracle import; 16 Text.matches, 5 Text.contains, 26 str.regex"
		}
	},
	{
		id: "QTI-018",
		consumer: "qti",
		need: "A publish is one atomic write of a union of changes (49 unions of update programs), every integrity constraint checked once over the whole change.",
		caller: `${q}:packages/timeback/src/logins.ts:2310 publishFacts`,
		owner: "C-LOWER",
		coverage: {
			kind: "open",
			status: "missing: programs are not carried by oracle import; no QTI write compiles on next"
		}
	},
	{
		id: "QTI-019",
		consumer: "qti",
		need: "An unconditional PUT numbers its change from the stored one inside the statement (Num.within(base(floor) + 1), Logic.greatest(now, before.updatedAt)), with no host read-then-write.",
		caller: `${q}:packages/timeback/src/logins.ts:1810 createWrite ChangeRevision`,
		owner: "C-LOGICAL",
		coverage: { kind: "open", status: "missing: programs are not carried by oracle import" }
	},
	{
		id: "QTI-020",
		consumer: "qti",
		need: "A kind's live count reads every live key of the kind once, on the scan login, under its SLA.",
		caller: `${q}:packages/timeback/src/logins.ts:4632 liveCountOf`,
		owner: "C-PLAN",
		coverage: { kind: "open", status: "missing: programs are not carried by oracle import" }
	},
	{
		id: "QTI-021",
		consumer: "qti",
		need: "Five logins (reader, scan, writer, metadata, loader), each with its roles, connection count and SLA, each role granted whole entries of TimebackLists and the writes under its lock groups.",
		caller: `${q}:packages/timeback/src/logins.ts:4133 timeback_reader_app`,
		owner: "ACCESS",
		coverage: {
			kind: "open",
			status: `not reached: Check.Access runs after Check.Schema, which refuses (${audit})`
		}
	},
	{
		id: "QTI-022",
		consumer: "qti",
		need: "With plan advice off (PlanetScale), every read keeps its proved plan by its statement shape and drafted indexes alone.",
		caller: `${q}:packages/timeback/grizzle.config.ts:28 planAdvice off`,
		owner: "C-PLAN",
		coverage: { kind: "open", status: "missing: no QTI program compiles on next" }
	},
	{
		id: "QTI-023",
		consumer: "qti",
		need: "An installation at migrations 1_init through 5_closed_key_current holding data crosses to next's format with every row carried.",
		caller: `${q}:packages/timeback/migrations/qti/5_closed_key_current`,
		owner: "C-MIGRATE",
		coverage: { kind: "open", status: "missing: no format migration from v1's format to next's" }
	},
	{
		id: "QTI-024",
		consumer: "qti",
		need: "QTI-service opens each login's database (Db.open and its login handle), bounds every call by a deadline and SLA, pages by Window tokens and reads typed CallError kinds.",
		caller: `${s}:packages/qti-service/src/store.ts:62 TimebackReach`,
		owner: "NEXT-RUN",
		coverage: {
			kind: "open",
			status:
				"missing: next's generated module and run kit expose no Db.open, login handle, CallDeadline or Window surface QTI-service compiles against"
		}
	},
	{
		id: "QTI-025",
		consumer: "qti",
		need: "An integrity constraint over a write-once lock group's base fact is admitted at the group's founding write, which holds the group exclusively until commit (qti-pie finding 67).",
		caller: `${q}:packages/ledger/src/ledger.ts:364 SittingMember`,
		owner: "C-LOCKS",
		coverage: {
			kind: "open",
			status: "missing: qti-pie finding 67, open at v1 79943d0c; no QTI write compiles on next"
		}
	},
	{
		id: "QTI-026",
		consumer: "qti",
		need: "A clock guard pairs its lock group's heading with a clocked relation's key by name, whatever order either lists them in (qti-pie finding 68).",
		caller: `${q}:packages/timeback/src/schema.ts:419 TimebackKey`,
		owner: "C-LOWER",
		coverage: { kind: "open", status: "missing: qti-pie finding 68, open at v1 79943d0c" }
	},
	{
		id: "QTI-027",
		consumer: "qti",
		need: "A nested relation's join chain leads with the relation its parent binds by a whole key, a code held at the parent's value counting toward the key, so a per-slot read costs slots + media, not slots times media (qti-pie finding 70).",
		caller: `${q}:packages/timeback/src/logins.ts:3935 testItemsOf`,
		owner: "C-PLAN",
		coverage: {
			kind: "open",
			status: "missing: qti-pie finding 70 (nested relation's join order), open at v1 79943d0c"
		}
	},
	{
		id: "QTI-028",
		consumer: "qti",
		need: "An inclusion dependency is checked once per distinct target key of the change, O(distinct keys log n), not once per inserted row (qti-pie finding 71).",
		caller: `${q}:packages/timeback/src/logins.ts:2310 publishFacts`,
		owner: "C-DELTA",
		coverage: { kind: "open", status: "missing: qti-pie finding 71, open at v1 79943d0c" }
	},
	{
		id: "QTI-029",
		consumer: "qti",
		need: "A nested relation's child read is fenced without DISTINCT where its facts prove it unique per parent binding, so no aggregate is rescanned a parent row (qti-pie finding 72).",
		caller: `${q}:packages/timeback/src/logins.ts:3935 testItemsOf`,
		owner: "C-LOWER",
		coverage: { kind: "open", status: "missing: qti-pie finding 72, open at v1 79943d0c" }
	},
	{
		id: "QTI-030",
		consumer: "qti",
		need: "An inclusion dependency's reverse index leads with the columns its relation's key leads with, so no key-prefix read can take it by a skip scan without plan advice (qti-pie finding 73).",
		caller: `${q}:packages/timeback/src/schema.ts:1575 BodySlot`,
		owner: "C-DDL",
		coverage: { kind: "open", status: "missing: qti-pie finding 73, open at v1 78ed34da" }
	},
	{
		id: "QTI-031",
		consumer: "qti",
		need: "A dense sequence's member is written by a query like any insert, its parent's count computed in the statement from the rows the rule produces (qti-pie finding 74).",
		caller: `${q}:packages/timeback/src/logins.ts:1784 createWrite`,
		owner: "C-LOGICAL",
		coverage: {
			kind: "open",
			status:
				"missing: qti-pie finding 74 (limit), open at v1 78ed34da; timeback restates four sequences as explicit position rows"
		}
	},
	{
		id: "QTI-032",
		consumer: "qti",
		need: "A call's parameters are checked on the host by their domains (byte bound, pattern) before the call runs, as facts are by factsDecoder.",
		caller: `${q}:packages/timeback/src/put-input.ts:55 paramsOf`,
		owner: "BOUNDARY",
		coverage: {
			kind: "open",
			status:
				"missing: qti-pie finding ADMIT-KEYS (2026-12-12), no host check of a program's parameters"
		}
	},
	{
		id: "QTI-033",
		consumer: "qti",
		need: "The checks database keeps pulls and refusals with their tallies as derived relations of its base facts.",
		caller: `${q}:packages/checks/src/schema.ts:132 Pull`,
		owner: "C-DELTA",
		coverage: {
			kind: "open",
			status: `checks refused 10: 5 derived relations, 5 set-wise inclusions (${audit}); importer gap: 2 literals of no v2 value`
		}
	},
	{
		id: "QTI-034",
		consumer: "qti",
		need: "The schema front end states a relation parameter the caller sends (modulePathsOf's digests { configDigest: sha256 }), declared once per program and read by rule atoms, joined here to ModulePath's key; the engine's planning of one key range a digest is QTI-035's.",
		caller: `${q}:packages/timeback/src/logins.ts:1256 modulePathsOf`,
		owner: "NEXT-API",
		coverage: {
			kind: "tested",
			proof: "finite search",
			tests: [
				"test/unit/schema/qti.test.ts#modulePathsOfReadsItsRelationParameter",
				"test/unit/schema/qti.test.ts#aRelationParameterIsCheckedAgainstItsDeclaration",
				"test/unit/schema/qti.test.ts#theWriterDescribesQtisFirstProgram"
			]
		}
	},
	{
		id: "QTI-035",
		consumer: "qti",
		need: "QTI's first program end to end through the public entry: Timeback's modulePathsOf (a digest set joined to ModulePath, whose configDigest is a native foreign key onto MediaFile's key) generated, its module imported, installed and executed on PostgreSQL 19 after the loader's insert, the read seeking ModulePath's key prefix once a digest (one index range each, no scan).",
		caller: `${q}:packages/timeback/src/logins.ts:1256 modulePathsOf`,
		owner: "C-MAIN",
		coverage: {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			kind: "open",
			status:
				"missing: at next 344efa6e the two-relation fixture (not all of timeback) decodes and passes Check.Schema and Check.Access; no DDL, lowering, generated module or PostgreSQL run has touched it: grizzle-compile's pipeline is the day-one stub (C-MAIN); fixture test/fixtures/consumers/qti/timeback.schema.ts"
=======
			kind: "tested",
			proof: "pg19",
			tests: ["test/pg/cli/gate-one.test.ts#gateOneServesTheGoldenOnPostgres"]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			kind: "tested",
			proof: "pg19",
			tests: ["test/pg/cli/gate-one.test.ts#gateOneServesTheGoldenOnPostgres"]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			kind: "tested",
			proof: "pg19",
			tests: ["test/pg/cli/gate-one.test.ts#gateOneServesTheGoldenOnPostgres"]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			kind: "tested",
			proof: "pg19",
			tests: ["test/pg/cli/gate-one.test.ts#gateOneServesTheGoldenOnPostgres"]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	},
	{
		id: "QTI-036",
		consumer: "qti",
		need: "A relation parameter's column may be a pattern with its own flags (matchClause's and rawXmlClause's \"isu\", metaMatchClause's \"iu\": whether . matches a newline), the caller sending tuples of a clause, its field or path and a pattern; a rule tests a text expression (an attribute, or Bytes.utf8Text of stored bytes) by Text.matches against it, and a pattern outside grizzle's grammar is refused before any statement runs, naming its row and column (matchAll[2].pattern).",
		caller: `${q}:packages/timeback/src/filters.ts:180 matchClause`,
		owner: "NEXT-API",
		coverage: {
			kind: "open",
			status: `missing: Desc's relation-parameter heading is Attribute[] and a pattern is no Type, so the importer leaves 1,426 timeback declarations out (2,884 entries of its gap list, ${programsAudit}); NEXT-API's proposal ParamColumn { value | pattern } awaits C-DESC's agreement, then flags per column, the importer, Check.Schema's pattern-only use, Lower.Read and the host's pre-statement refusal`
		}
	},
	{
		id: "QTI-037",
		consumer: "qti",
		need: "A query reads another query binding several of its relation parameters (each forwarded from the caller's own, pattern columns included) beside scalar arguments, through several hops (filterIdentifiersCountOf to identifiersDrivenOf to each clause kind's query), the bound read's rows those of the callee read directly with the same sets and scalars, an empty set included.",
		caller: `${q}:packages/timeback/src/filters.ts:2765 filterIdentifiersCountOf`,
		owner: "C-DESC",
		coverage: {
			kind: "open",
			status: `missing: Desc's query source binds scalar arguments alone, so the importer leaves 212 timeback declarations out (2,438 entries of its gap list, ${programsAudit}); NEXT-API ruled RelationArgument (Source query gains relations [{ name, body }]), landing with C-DESC's Idris side; then the importer, Check.Schema's binding checks, Lower.Read, and QTI-036 for the pattern columns it forwards`
		}
	}
]
