import type { Requirement } from "#oracle/matrix/types.ts"

/**
 * METIS's requirements of grizzle next (see types.ts Requirement), one per construct and semantics. Callers are metis
 * 3df2facee7 (its working copy, read only), or a declaration the oracle import audit of metis 2d2ed40e names; counts
 * are that audit on next 344efa6ef5 (database, analytics and grader configurations).
 */
export const metisRequirements: ReadonlyArray<Requirement> = [
	{
		id: "METIS-001",
		consumer: "metis",
		need: "tuple constraint over a base relation comparing two attributes: every row an INSERT or UPDATE writes satisfies it, else the statement fails 23514 naming it",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1151 ExpiresAfterAssigned (expiresAt > assignedAt); packages/schema/src/catalog.ts:390 ChangedAfterMade",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"landed next 62c649e082 with a PG 19 observation (compiler/ddl/test/tuple/tuple.sh); a test/ property is pending"
		}
	},
	{
		id: "METIS-002",
		consumer: "metis",
		need: "tuple constraint equating an attribute with a built-in of another (ASCII lowering): non-ASCII capitals kept as written",
		caller:
			"metis@3df2facee7:packages/schema/src/auth.ts:466 PersonEmailFolded; :465 LegacyEmailFolded",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"landed next 62c649e082 with a PG 19 observation (compiler/ddl/test/tuple/tuple.sh); a test/ property is pending"
		}
	},
	{
		id: "METIS-003",
		consumer: "metis",
		need: "tuple constraint bounding an integer attribute by a literal (a counter within int4)",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1127 SeriesWithinPlaces, :1136 NumberWithinPlaces; packages/schema/src/auth.ts:503 UserSeriesWithinPlaces",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"landed next 62c649e082 with a PG 19 observation (compiler/ddl/test/tuple/tuple.sh); a test/ property is pending"
		}
	},
	{
		id: "METIS-004",
		consumer: "metis",
		need: "tuple constraint over a text prefix (startsWith url 'https://')",
		caller:
			"metis@2d2ed40e:MediaCopied.CopiedSource CopiedOverHttps, InventorySource Https (packages/media)",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"landed next 62c649e082 with a PG 19 observation (compiler/ddl/test/tuple/tuple.sh); a test/ property is pending"
		}
	},
	{
		id: "METIS-005",
		consumer: "metis",
		need: "tuple constraint with arithmetic (add, sub): a term that overflows fails the write with its own SQLSTATE (22003), which the write's error channel must name; OR/AND operands may be evaluated in any order, so a guarded division needs an order-preserving CASE or a precondition proof (spine EApply 0 pre)",
		caller: "metis@2d2ed40e:30 add and 2 sub in tuple predicates (database, grader)",
		owner: "C-LOGICAL + NEXT-RUN",
		coverage: {
			kind: "open",
			status: "open: missing arithmetic error channel and preconditions for CHECK terms"
		}
	},
	{
		id: "METIS-006",
		consumer: "metis",
		need: "tuple constraint reading a constant relation (constantAt): lowered only when the lookup is total over the row's possible keys (else a CASE without ELSE is NULL and the CHECK admits the row)",
		caller: "metis@2d2ed40e:2 database + 2 grader tuple predicates",
		owner: "C-LOGICAL (ExprConstantAt) + C-CHECK (totality)",
		coverage: { kind: "open", status: "open: GZ0090 a constant lookup" }
	},
	{
		id: "METIS-007",
		consumer: "metis",
		need: "tuple constraint over a derived relation: no row of the view violates it at the end of every write (commit), serialized against concurrent writes to the view's base relations",
		caller:
			"metis@3df2facee7:packages/delivery/src/level.ts:949 Delivers_its_test over DeliveredForm",
		owner: "C-DELTA + C-LOCKS + C-CHECK",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a tuple constraint over a derived relation (59 database, 51 grader)"
		}
	},
	{
		id: "METIS-008",
		consumer: "metis",
		need: "den-generated finiteness of float outputs (0 <= x <= max float8): NaN refused by the upper bound under PostgreSQL's float order",
		caller:
			"metis@2d2ed40e:SpeechGraph/MediaGrantFlow/MediaCopyFlow *Finite (packages/speech-flow, packages/media den flows)",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "open: carried by the tuple slice once Den.Flow v2 lowers the flows"
		}
	},
	{
		id: "METIS-009",
		consumer: "metis",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		need: "dense sequence: a counter's numbers are exactly 1..n, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
=======
		need: "dense sequence: a counter's numbers are exactly 0..n−1, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		need: "dense sequence: a counter's numbers are exactly 0..n−1, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		need: "dense sequence: a counter's numbers are exactly 0..n−1, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		need: "dense sequence: a counter's numbers are exactly 0..n−1, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1126 g.series(AssignmentNumber); packages/schema/src/auth.ts:504 g.series(UserNumber); packages/schema/src/catalog.ts:394 g.series(TestIssued)",
		owner: "C-CHECK + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open: GZ0090 a constraint other than a key or an inclusion dependency (denseSequence)"
		}
	},
	{
		id: "METIS-010",
		consumer: "metis",
		need: "declared key beside the primary key on a base relation: a UNIQUE over its attributes",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1030 assignmentByNumber, :1033 evaluatedByNumber, :1036 boundResultByNumber, :1040 revisionByNumber",
		owner: "C-CHECK + C-DDL",
		coverage: {
			kind: "open",
			status:
				"open: GZ0090 a declared key beside the primary key (55 database, 50 analytics, 25 grader)"
		}
	},
	{
		id: "METIS-011",
		consumer: "metis",
		need: "declared key on a derived relation: a functional dependency over the view's set of rows at commit, proved from its definition, else refused at compile (never checked over a bag)",
		caller:
			"metis@3df2facee7:packages/proctoring/src/views.ts:532 g.key LivePart; packages/assignment/src/views.ts:734 ActiveSlot",
		owner: "C-ANALYSIS (proof) + C-CHECK",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a declared key beside the primary key / a derived relation"
		}
	},
	{
		id: "METIS-012",
		consumer: "metis",
		need: "first-writer-wins key: an insert whose key is already committed (or committed first by a concurrent writer) is a no-op returning nothing, conflict target that key alone; a rolled-back first writer lets the next win",
		caller:
			"metis@3df2facee7:packages/proctoring/src/level.ts:1575 g.race(DailyMeeting), :1584 ProctorEvent",
		owner: "C-LOWER (InsertFww) + C-LOCKS + NEXT-ORACLE importer",
		coverage: {
			kind: "open",
			status:
				"open: the importer carries it as a plain key (a silent downgrade: 23505 where v1 no-ops); RuleFirstWriterWinsKey not admitted"
		}
	},
	{
		id: "METIS-013",
		consumer: "metis",
		need: "inclusion between insert-only base relations onto a key: a native NOT DEFERRABLE foreign key",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1137 g.contained(Assignment.child, Person.person)",
		owner: "C-DDL",
		coverage: {
			kind: "open",
			status: "open: landed next 4aa62dde8c (native FK); a test/ property for metis is pending"
		}
	},
	{
		id: "METIS-014",
		consumer: "metis",
		need: "inclusion onto a non-key target: every child value has a target row at commit; deleting the last matching target row is refused, decided under a lock on the target's value, not by an unlocked index probe",
		caller:
			"metis@2d2ed40e:Assignment.AssignmentNumber_4, MasteryGateBypassed_11, Auth.LinkMismatch_11",
		owner: "C-CHECK + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status: "open: admitted by C-CHECK 842d80a462, refused at DDL (AtCommit, 4aa62dde8c)"
		}
	},
	{
		id: "METIS-015",
		consumer: "metis",
		need: "inclusion of an enumeration subset into its full enumeration (one stored type, so a native key)",
		caller: "metis@2d2ed40e:Qti.TestMember, Qti.Section (qti-pie levels in metis)",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: admitted by C-CHECK 842d80a462" }
	},
	{
		id: "METIS-016",
		consumer: "metis",
		need: "inclusion of a text into a text whose pattern language contains it (Assignment.child ^.+$ <=69 bytes into Person.person ^.{1,255}$)",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1137 Assignment.child in Person.person",
		owner: "C-CHECK",
		coverage: { kind: "open", status: "open: admitted by C-CHECK 842d80a462" }
	},
	{
		id: "METIS-017",
		consumer: "metis",
		need: "inclusion over mutable base relations: at the end of every write each child value has a parent; a parent's delete or key update that strands a child is refused (RESTRICT), serialized with concurrent child inserts",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1138 g.contained(Assignment.user,child -> PersonUser)",
		owner: "C-ANALYSIS (Entails) + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open: GZ0090 an inclusion dependency over a mutable or derived relation (292 database, 92 analytics, 70 grader)"
		}
	},
	{
		id: "METIS-018",
		consumer: "metis",
		need: "inclusion with a derived relation on either side: the same obligation over the view's rows, maintained incrementally",
		caller:
			"metis@3df2facee7:packages/essay-grading/src/sitting-requests.ts:57 DemandedSitting in EssaySittingKey",
		owner: "C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status: "open: GZ0090 an inclusion dependency over a mutable or derived relation"
		}
	},
	{
		id: "METIS-019",
		consumer: "metis",
		need: "inclusion whose target side is a selection: a child value needs a target row satisfying the selection; an update flipping the target's selection off is refused while a child depends on it",
		caller:
			"metis@2d2ed40e:Auth.Auth_in_ClerkAccount_10 (Principal where kind = student); Assignment_in_Assignment_15 (Principal where kind = staff)",
		owner: "C-CHECK (selection on SideOk) + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a constraint side's selection (203 database, 71 analytics, 96 grader)"
		}
	},
	{
		id: "METIS-020",
		consumer: "metis",
		need: "inclusion whose source side is a selection: only source rows satisfying it need a target",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1128 g.mirrors(Assignment.number, select(AssignmentNumber, holder = held))",
		owner: "C-CHECK + C-DELTA",
		coverage: { kind: "open", status: "open: GZ0090 a constraint side's selection" }
	},
	{
		id: "METIS-021",
		consumer: "metis",
		need: "mutual inclusion: the two projections are equal at the end of every write (both directions checked at commit, so one write may insert both sides)",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1128 g.mirrors; packages/analysis/src/level.ts:711 g.mirrors",
		owner: "C-ANALYSIS (Entails: two mutual premises never both vanish) + C-DELTA",
		coverage: { kind: "open", status: "open: GZ0090 (its selection and mutable sides)" }
	},
	{
		id: "METIS-022",
		consumer: "metis",
		need: "a constraint named with its source text (an audit provenance) that the refusal and the generated module report",
		caller:
			"metis@3df2facee7:packages/essay-grading/src/sitting-requests.ts:57 'Demanded essays requested'; packages/gap-analysis-flow/src/requests.ts:40",
		owner: "C-DESC + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: the importer drops the source text" }
	},
	{
		id: "METIS-023",
		consumer: "metis",
		need: "derived relation by positive rules (select, project, join, union) read as a computed view",
		caller:
			"metis@3df2facee7:packages/delivery/src/level.ts:145 SittingTest, :279 SittingTimeLimit",
		owner: "C-LOGICAL + C-DELTA (Computed)",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a derived relation (701 database, 42 analytics, 585 grader)"
		}
	},
	{
		id: "METIS-024",
		consumer: "metis",
		need: "derived relation with negation (antijoin), stratified",
		caller: "metis@2d2ed40e:qti-pie Ledger and Sitting rules (e.g. OutsideProfileQ12)",
		owner: "C-LOGICAL + C-ANALYSIS",
		coverage: { kind: "open", status: "open: GZ0090 a derived relation" }
	},
	{
		id: "METIS-025",
		consumer: "metis",
		need: "derived relation with aggregation, extrema or a window (argmin, interval sums)",
		caller: "metis@2d2ed40e:OnScreenTimeQ102, FirstWindowQ131 (lifted inline queries)",
		owner: "C-LOGICAL + C-DELTA",
		coverage: {
			kind: "open",
			status:
				"open: GZ0090 a derived relation; importer gap: an inline query the import cannot carry"
		}
	},
	{
		id: "METIS-026",
		consumer: "metis",
		need: "derived relation by recursion (reachability)",
		caller: "metis@2d2ed40e:ClockReachQ115, ClockReachQ120",
		owner: "C-LOGICAL (Fix) + C-DELTA",
		coverage: { kind: "open", status: "open: GZ0090 a derived relation" }
	},
	{
		id: "METIS-027",
		consumer: "metis",
		need: "stored derived relation, maintained by each write's delta",
		caller: "metis@3df2facee7:packages/delivery/src/level.ts:129 RatePaced",
		owner: "C-DELTA",
		coverage: { kind: "open", status: "open: Stored refused in the first cutover" }
	},
	{
		id: "METIS-028",
		consumer: "metis",
		need: "a derived relation's key is its declared key, not its whole heading",
		caller: "metis@2d2ed40e:752 derived relations keyed by their whole heading",
		owner: "NEXT-ORACLE importer + C-ANALYSIS",
		coverage: {
			kind: "open",
			status: "open: importer approximation: a derived relation keyed by its whole heading"
		}
	},
	{
		id: "METIS-029",
		consumer: "metis",
		need: "constant relation (closed relation of literal rows)",
		caller:
			"metis@3df2facee7:packages/ops/src/level.ts:102 ProgramNeeds, :146 ProgramWrites, :168 DashboardTabStatus",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: GZ0090 a derived relation (values)" }
	},
	{
		id: "METIS-030",
		consumer: "metis",
		need: "inline query as a rule source (a query read inside a derived relation's rule)",
		caller: "metis@3df2facee7:packages/assignment/src/views.ts:89 g.query(Assignments).rule",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: {
			kind: "open",
			status: "open: importer gap: an inline query source the import cannot carry here (246)"
		}
	},
	{
		id: "METIS-031",
		consumer: "metis",
		need: "rule source matching a sum's arm (arm source)",
		caller: "metis@2d2ed40e:8 arm sources (database), 2 (grader)",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: an arm source" }
	},
	{
		id: "METIS-032",
		consumer: "metis",
		need: "rule sources over an interior stage of another rule (interior source, interior stage)",
		caller: "metis@2d2ed40e:3 interior sources, 3 interior stages",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: an interior source" }
	},
	{
		id: "METIS-033",
		consumer: "metis",
		need: "rule source generating a series of integers",
		caller: "metis@2d2ed40e:2 series sources",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: a series source" }
	},
	{
		id: "METIS-034",
		consumer: "metis",
		need: "rule head typed from its body when no atom fixes the variable's type",
		caller: "metis@2d2ed40e:pieceThrough.*, ranOutDuration.*, inTimeDuration.* (48 head variables)",
		owner: "NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a head variable of no known type" }
	},
	{
		id: "METIS-035",
		consumer: "metis",
		need: "a refined attribute read as its refinement type, not its base",
		caller: "metis@2d2ed40e:3,324 reads (database)",
		owner: "NEXT-ORACLE importer + C-CHECK",
		coverage: {
			kind: "open",
			status: "open: importer approximation: a refined value read as its base"
		}
	},
	{
		id: "METIS-036",
		consumer: "metis",
		need: "computed (generated) attribute: a stored function of its row's other caller-written attributes, never written by a caller, recomputed on update (e.g. next = n + 1 within int8, else n)",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:493 Rebound.next, :518 SittingEvent.next; packages/proctoring/src/level.ts:110",
		owner: "C-CHECK + C-DDL (GENERATED ALWAYS AS STORED)",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a computed attribute (25 database, 7 analytics, 21 grader)"
		}
	},
	{
		id: "METIS-037",
		consumer: "metis",
		need: "position attribute: a row's 0-based place among its group's rows, stamped at insert, never updated, gapless under rollback (serialized per group)",
		caller: "metis@3df2facee7:packages/assignment/src/level.ts:490 Rebound.n : g.place",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		coverage: { kind: "open", status: "open: GZ0090 a position attribute" }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		coverage: {
			kind: "open",
			status:
				"open: GZ0090 a position attribute; and a position over a refinement over natural is not expressible (g.position is a natural; Check.Schema.Position refuses any other PositionNotNatural), where a caller-written dense sequence takes one"
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	},
	{
		id: "METIS-038",
		consumer: "metis",
		need: "attribute drawn by the server (a seeded random value) and held by its sequence",
		caller: "metis@3df2facee7:packages/assignment/src/level.ts:209 drawnSeed; transitions.ts:522",
		owner: "NEXT-ORACLE importer + C-LOWER",
		coverage: { kind: "open", status: "open: importer gap: an attribute written drawn" }
	},
	{
		id: "METIS-039",
		consumer: "metis",
		need: "den's DenPromotion (per environment) and DenRoot (per root) are one installation-wide lock group each, declared once by lowerFlows and referenced by every flow",
		caller:
			"metis@3df2facee7:packages/speech-flow/src/level.ts:10 SpeechGraph; media grant/copy flows",
		owner: "C-DEN-2 (Den.Lower.Schema sharedLockGroups)",
		coverage: {
			kind: "open",
			status: "open: v1 lowering repeats the declaration (GZ0104 at 2d2ed40e, not a metis bug)"
		}
	},
	{
		id: "METIS-040",
		consumer: "metis",
		need: "a promotion holds its environment exclusively across every flow at run time",
		caller: "metis@3df2facee7:packages/speech-flow/src/level.ts:10",
		owner: "C-LOCKS + C-DEN-2",
		coverage: { kind: "open", status: "open: den v2 lock plan" }
	},
	{
		id: "METIS-041",
		consumer: "metis",
		need: "sum type declaration and its storage",
		caller: "metis@2d2ed40e:Analytics: 17 sum types; database 7",
		owner: "C-CHECK + C-DDL (sum spelling)",
		coverage: { kind: "open", status: "open: GZ0090 a sum type" }
	},
	{
		id: "METIS-042",
		consumer: "metis",
		need: "sum-typed attribute values: made, matched and read by arm",
		caller: "metis@2d2ed40e:Analytics: 51 sum-typed values; database 11",
		owner: "C-CHECK + C-LOGICAL",
		coverage: { kind: "open", status: "open: GZ0090 a sum-typed value" }
	},
	{
		id: "METIS-043",
		consumer: "metis",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		need: "key over a sum-typed attribute (an index over its canonical bytes)",
		caller: "metis@2d2ed40e:Analytics: 24 keys over sums",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: GZ0090 a key over a sum type" }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		need: "key over a sum-typed attribute (keyed as its cell, its tag and its arm's fields, within the B-tree bound)",
		caller: "metis@2d2ed40e:Analytics: 24 keys over sums",
		owner: "C-CHECK + C-DDL",
		coverage: {
			kind: "tested",
			proof: "pg19",
			tests: ["test/pg/cli/sum-key.test.ts#aKeyOverASumColumnIsItsCell"]
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	},
	{
		id: "METIS-044",
		consumer: "metis",
		need: "a sum value's canonical SHA-256 digest",
		caller: "metis@2d2ed40e:3 database + 1 analytics",
		owner: "NEXT-ORACLE importer + C-DATA",
		coverage: { kind: "open", status: "open: importer gap: the variant operation digest" }
	},
	{
		id: "METIS-045",
		consumer: "metis",
		need: "refinement type with a predicate: a domain CHECK on every value",
		caller: "metis@2d2ed40e:13 database, 4 analytics, 7 grader",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: GZ0090 a refinement type's predicate" }
	},
	{
		id: "METIS-046",
		consumer: "metis",
		need: "key text bounded by the intersection of its patterns (the product automaton's longest word)",
		caller: "metis@2d2ed40e:Analytics scope keys",
		owner: "C-CHECK (Regex)",
		coverage: { kind: "open", status: "open: landed by C-CHECK (GZ0302 at 0 on next 344efa6ef5)" }
	},
	{
		id: "METIS-047",
		consumer: "metis",
		need: "temporal key: equality prefix and a range held WITHOUT OVERLAPS (adjacent half-open ranges admitted, empty ranges refused)",
		caller: "metis@2d2ed40e:den flows (SpeechGraph, MediaGrantFlow, MediaCopyFlow); qti-pie Ledger",
		owner: "C-CHECK + C-DDL (TemporalKey)",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a temporal (overlap) term (12 database, 6 grader)"
		}
	},
	{
		id: "METIS-048",
		consumer: "metis",
		need: "temporal overlap as a term in a rule or constraint side",
		caller: "metis@2d2ed40e:Ledger overlap terms",
		owner: "C-LOGICAL",
		coverage: { kind: "open", status: "open: GZ0090 a temporal (overlap) term" }
	},
	{
		id: "METIS-049",
		consumer: "metis",
		need: "an enumeration with no member is refused (no row can hold it)",
		caller:
			"metis@2d2ed40e:qti-pie Ledger CatSession.engine (CatEngine, CatEngineHref) as metis instantiates it",
		owner: "metis session (qti-pie deletes the CAT relations after its MOVE)",
		coverage: { kind: "open", status: "open: GZ0105, v2 correct; resolved in metis WIP" }
	},
	{
		id: "METIS-050",
		consumer: "metis",
		need: "date of an epoch day in a projection",
		caller: "metis@3df2facee7:packages/delivery/src/level.ts:779 g.Time.dateOfEpochDay",
		owner: "C-DATA + NEXT-ORACLE importer",
		coverage: {
			kind: "open",
			status: "open: importer gap: a head term of the function dateOfEpochDay"
		}
	},
	{
		id: "METIS-051",
		consumer: "metis",
		need: "vector attribute (pgvector) and its literal",
		caller: "metis@3df2facee7:packages/catalog-sync/src/relations.ts:231 embedding: g.vector",
		owner: "C-DATA + C-DDL",
		coverage: { kind: "open", status: "open: importer gap: a literal of no v2 value" }
	},
	{
		id: "METIS-052",
		consumer: "metis",
		need: "range, pattern, money and handle-set literals",
		caller: "metis@2d2ed40e:9 analytics + 3 database literals",
		owner: "C-DATA + C-DESC",
		coverage: { kind: "open", status: "open: importer gap: a literal of no v2 value" }
	},
	{
		id: "METIS-053",
		consumer: "metis",
		need: "inet and cidr attributes and network membership (Net.within)",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:558 network: g.cidr; packages/ops/src/network.ts:39",
		owner: "C-DATA",
		coverage: { kind: "open", status: "open: missing" }
	},
	{
		id: "METIS-054",
		consumer: "metis",
		need: "declared relation-returning function with a row bound, called from reads",
		caller:
			"metis@3df2facee7:packages/assignment/src/level.ts:1011 nameKeys (callers packages/assignment/src/by-grade.ts:32)",
		owner: "C-CHECK (callRowBound) + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a declared function" }
	},
	{
		id: "METIS-055",
		consumer: "metis",
		need: "a query bound to a relation parameter (rows passed in)",
		caller: "metis@2d2ed40e:1,725 programs (sittings, reads, run, target, mastered)",
		owner: "C-LOGICAL (AtomRows) + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a query bound to a relationParam" }
	},
	{
		id: "METIS-056",
		consumer: "metis",
		need: "a nested result (attached children) read in one query",
		caller: "metis@3df2facee7:packages/database/src/published.ts:141 .attach",
		owner: "C-LOGICAL + C-LOWER",
		coverage: { kind: "open", status: "open: importer gap: a take stage, an attach stage" }
	},
	{
		id: "METIS-057",
		consumer: "metis",
		need: "a read's guard (a when term on a projection or predicate) kept, not dropped",
		caller: "metis@3df2facee7:packages/delivery/src/reads.ts:119 percent: g.Logic.when",
		owner: "NEXT-ORACLE importer (ExprCond)",
		coverage: {
			kind: "open",
			status: "open: importer approximation: a guarded term read without its guard (480)"
		}
	},
	{
		id: "METIS-058",
		consumer: "metis",
		need: "a parameter bound to the database's clock (millis) stays the call's clock value, not the transaction timestamp",
		caller:
			"metis@3df2facee7:packages/delivery/src/assignment-live.ts:61 g.clocked(assign, { now: millis })",
		owner: "C-LOGICAL + NEXT-RUN",
		coverage: { kind: "open", status: "open: importer approximation (64)" }
	},
	{
		id: "METIS-059",
		consumer: "metis",
		need: "Clerk session claims (sub, act) as a context the student's statements match",
		caller: "metis@3df2facee7:packages/schema/src/session.ts:9 Session, Acting",
		owner: "ACCESS + C-CHECK",
		coverage: {
			kind: "open",
			status: "open: GZ0090 a claims declaration (1 database, 1 analytics)"
		}
	},
	{
		id: "METIS-060",
		consumer: "metis",
		need: "an attested request fact (the client address) no caller can state",
		caller: "metis@3df2facee7:packages/schema/src/session.ts:24 g.attested ClientAddress",
		owner: "ACCESS + NEXT-EDGE",
		coverage: { kind: "open", status: "open: missing: attested facts in v2 Desc" }
	},
	{
		id: "METIS-061",
		consumer: "metis",
		need: "paged (keyset) read",
		caller: "metis@3df2facee7:packages/ops/src/programs.ts:702 g.paged(coachDashboard)",
		owner: "C-LOGICAL (PageIR) + C-PLAN",
		coverage: { kind: "open", status: "open: pages refused until the spine" }
	},
	{
		id: "METIS-062",
		consumer: "metis",
		need: "live read: a watched read delivering changed keys after its snapshot",
		caller: "metis@3df2facee7:packages/delivery/src/assignment-live.ts:95 AssignmentLive",
		owner: "LIVE + C-LOWER",
		coverage: {
			kind: "open",
			status: "open: importer approximation: a live read carried as a query (134)"
		}
	},
	{
		id: "METIS-063",
		consumer: "metis",
		need: "insert write programs (one installed function per call)",
		caller: "metis@3df2facee7:packages/assignment/src/assign.ts:166",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
		coverage: { kind: "open", status: "open: insert only in the first cutover" }
	},
	{
		id: "METIS-064",
		consumer: "metis",
		need: "update, delete and put (upsert) write programs",
		caller: "metis@3df2facee7:packages/assignment/src/assign.ts",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
		coverage: { kind: "open", status: "open: refused in the first cutover" }
	},
	{
		id: "METIS-065",
		consumer: "metis",
		need: "a write's strata: rows written by one stratum read by a later one, in one call",
		caller: "metis@2d2ed40e:13 change sets with bound rows; 3 stating one change twice",
		owner: "C-LOGICAL + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a change set's bound rows" }
	},
	{
		id: "METIS-066",
		consumer: "metis",
		need: "logins and workloads, one per surface, roles from Clerk claims",
		caller: "metis@3df2facee7:packages/database/src/logins.ts:1",
		owner: "C-ACCESS + C-DDL (roles)",
		coverage: { kind: "open", status: "open: missing beyond the e2e fixture" }
	},
	{
		id: "METIS-067",
		consumer: "metis",
		need: "migration of a populated installation: generate, review, apply, rows preserved",
		caller: "metis@3df2facee7:packages/database/grizzle.config.ts:12 migrations",
		owner: "C-MIGRATE",
		coverage: { kind: "open", status: "open: MigrateFrom refused in the first cutover" }
	},
	{
		id: "METIS-068",
		consumer: "metis",
		need: "den flows (speech, media, essay grading, XP, gradebook) over the installation",
		caller:
			"metis@3df2facee7:packages/speech-flow/src/level.ts:10; packages/essay-grading/src/flow.ts:577",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "open: den flows imported as v1 tables until Den.Flow v2 lowers them"
		}
	}
]
