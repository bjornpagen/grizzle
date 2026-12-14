import type { Requirement } from "#oracle/matrix/types.ts"

/**
 * METIS's requirements of grizzle next (see types.ts Requirement), one per construct and semantics. Callers are metis main
 * 3e6661a83d (source, read only, or the oracle import of its configurations); a withdrawn row keeps the caller it was
 * filed against and says why metis main no longer needs it. compiler/ddl/test/grizzle-metis-test holds each schema
 * row's verdict on a compile input cut from that import.
 */
export const metisRequirements: ReadonlyArray<Requirement> = [
	{
		id: "METIS-001",
		consumer: "metis",
		need: "tuple constraint over a base relation comparing two attributes: every row an INSERT or UPDATE writes satisfies it, else the statement fails 23514 naming it",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:393 ExpiresAfterAssigned; packages/schema/src/catalog.ts:112 ChangedAfterMade; test fixture: Test_ChangedAfterMade (oracle import of metis 3e6661a83d)",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Test_ChangedAfterMade: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement a refinement type's predicate yet), so later passes did not run; ExpiresAfterAssigned(slice): admitted (the pipeline printed its tables); StampedAsText(stable-refused): refused at its node: GZ0407 the tuple constraint `Metis.StampedAsText` reads the stable function `cast(9:timestamp4:text)`, which its row does not hold; a tuple constraint is an immutable predicate over its own row's attributes; StampedLater(foreign-refused): refused at its node: GZ0407 the tuple constraint `Metis.StampedLater` reads the transaction time, which its row does not hold; a tuple constraint is an immutable predicate over its own row's attributes"
		}
	},
	{
		id: "METIS-002",
		consumer: "metis",
		need: "tuple constraint equating an attribute with a built-in of another (ASCII lowering): non-ASCII capitals kept as written",
		caller:
			"metis@3e6661a83d:packages/schema/src/auth.ts:173 PersonEmailFolded; :170 LegacyEmailFolded; test fixture: LegacyEmail_LegacyEmailFolded (oracle import of metis 3e6661a83d)",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: LegacyEmail_LegacyEmailFolded: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement a text pattern yet), so later passes did not run; PersonEmailFolded(slice): admitted (the pipeline printed its tables)"
		}
	},
	{
		id: "METIS-003",
		consumer: "metis",
		need: "tuple constraint bounding an integer attribute by a literal (a counter within int4)",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:383 SeriesWithinPlaces, :386 NumberWithinPlaces; packages/schema/src/auth.ts:194 UserSeriesWithinPlaces; test fixture: UserNumber_UserSeriesWithinPlaces (oracle import of metis 3e6661a83d)",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: UserNumber_UserSeriesWithinPlaces: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement an enumeration type yet), so later passes did not run; UserSeriesWithinPlaces(slice): admitted (the pipeline printed its tables)"
		}
	},
	{
		id: "METIS-004",
		consumer: "metis",
		need: "tuple constraint over a text prefix (startsWith url 'https://')",
		caller:
			"metis@3e6661a83d:packages/media-copy/src/manifest.ts:56 CopiedOverHttps; :55 Https; test fixture: CopiedSource_CopiedOverHttps (oracle import of metis 3e6661a83d)",
		owner: "CONSUMER-METIS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: CopiedSource_CopiedOverHttps: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement the scalar type sha256 yet), so later passes did not run; CopiedOverHttps(slice): admitted (the pipeline printed its tables)"
		}
	},
	{
		id: "METIS-005",
		consumer: "metis",
		need: "tuple constraint with arithmetic (add, sub): a term that overflows fails the write with its own SQLSTATE (22003), which the write's error channel must name; OR/AND operands may be evaluated in any order, so a guarded division needs an order-preserving CASE or a precondition proof (spine EApply 0 pre)",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): MemberPlace.Placed_from_first; test fixture: MemberPlace_Placed_from_first (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL + NEXT-RUN",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: MemberPlace_Placed_from_first: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement a refinement type's predicate yet), so later passes did not run"
		}
	},
	{
		id: "METIS-006",
		consumer: "metis",
		need: "tuple constraint reading a constant relation (constantAt): lowered only when the lookup is total over the row's possible keys (else a CASE without ELSE is NULL and the CHECK admits the row)",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): OperatorDecline.Decline_grader; test fixture: OperatorDecline_Decline_grader (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL (ExprConstantAt) + C-CHECK (totality)",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: OperatorDecline_Decline_grader: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement a derived relation yet), so later passes did not run"
		}
	},
	{
		id: "METIS-007",
		consumer: "metis",
		need: "tuple constraint over a derived relation: no row of the view violates it at the end of every write (commit), serialized against concurrent writes to the view's base relations",
		caller:
			"metis@3e6661a83d:packages/delivery/src/level.ts:1013 Delivers_its_test over DeliveredForm; test fixture: EventThen_EventsInTurn (oracle import of metis 3e6661a83d)",
		owner: "C-DELTA + C-LOCKS + C-CHECK",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: EventThen_EventsInTurn: refused at its node: GZ0090 this engine does not implement a tuple constraint over a derived relation yet"
		}
	},
	{
		id: "METIS-008",
		consumer: "metis",
		need: "den-generated finiteness of float outputs (0 <= x <= max float8): NaN refused by the upper bound under PostgreSQL's float order",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): SpeechBatchFinishOutput.billedFinite (packages/speech-flow generated); test fixture: SpeechBatchFinishOutput_billedFinite (oracle import of metis 3e6661a83d)",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: SpeechBatchFinishOutput_billedFinite: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement the scalar type sha256 yet), so later passes did not run"
		}
	},
	{
		id: "METIS-009",
		consumer: "metis",
		need: "dense sequence: a counter's numbers are exactly 1..n, each once, at every commit; concurrent allocations serialize so a rolled-back one leaves no gap",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:382 g.series(AssignmentNumber); packages/schema/src/auth.ts:195 g.series(UserNumber); packages/analytics-tickets/src/level.ts:101 g.series(TicketSeries); test fixture: Auth_dense_UserNumber_22 (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_dense_UserNumber_22: refused at its node: GZ0090 this engine does not implement a constraint other than a key or an inclusion dependency yet"
		}
	},
	{
		id: "METIS-010",
		consumer: "metis",
		need: "declared key beside the primary key on a base relation: a UNIQUE over its attributes",
		caller:
			"metis@3e6661a83d:packages/schema/src/catalog.ts:111 g.key(Test, name); packages/analytics-tickets/src/level.ts:141 g.key(LiveTicket, scope, signal), :142 g.key(LiveTicket, ticket); test fixture: Auth_key_EmailHolder_6 (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DDL",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_key_EmailHolder_6: refused at its node: GZ0090 this engine does not implement a declared key beside the primary key yet"
		}
	},
	{
		id: "METIS-011",
		consumer: "metis",
		need: "declared key on a derived relation: a functional dependency over the view's set of rows at commit, proved from its definition, else refused at compile (never checked over a bag)",
		caller:
			"metis@3e6661a83d:packages/assignment/src/views.ts:505 g.key(Active), :506 g.key(ActiveSlot), :508 g.key(EventTimeKnown); test fixture: AssignmentViews_key_ActiveSlot_1 (oracle import of metis 3e6661a83d)",
		owner: "C-ANALYSIS (proof) + C-CHECK",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: AssignmentViews_key_ActiveSlot_1: refused at its node: GZ0090 this engine does not implement a declared key beside the primary key yet"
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
				"withdrawn: metis 3e6661a83d (main) has no caller of g.race (first-writer-wins); reopen if metis declares one"
		}
	},
	{
		id: "METIS-013",
		consumer: "metis",
		need: "inclusion between insert-only base relations onto a key: a native NOT DEFERRABLE foreign key",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Auth_in_ClerkAccount_9; test fixture: Auth_in_ClerkAccount_9 (oracle import of metis 3e6661a83d)",
		owner: "C-DDL",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_in_ClerkAccount_9: not refused at its node; the pipeline stopped on refusals elsewhere first (this engine does not implement a text pattern yet), so later passes did not run"
		}
	},
	{
		id: "METIS-014",
		consumer: "metis",
		need: "inclusion onto a non-key target: every child value has a target row at commit; deleting the last matching target row is refused, decided under a lock on the target's value, not by an unlocked index probe",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Qti_in_AdaptivePoolItem_77; analytics: Warehouse_in_GenerationPublished_169 (onto non-key targets)",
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
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Qti_in_Interaction_20 (an enumeration subset into its full enumeration)",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: admitted by C-CHECK 842d80a462" }
	},
	{
		id: "METIS-016",
		consumer: "metis",
		need: "inclusion of a text into a text whose pattern language contains it (Assignment.child ^.+$ <=69 bytes into Person.person ^.{1,255}$)",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:387 g.contained(Assignment.child, Person.person)",
		owner: "C-CHECK",
		coverage: { kind: "open", status: "open: admitted by C-CHECK 842d80a462" }
	},
	{
		id: "METIS-017",
		consumer: "metis",
		need: "inclusion over mutable base relations: at the end of every write each child value has a parent; a parent's delete or key update that strands a child is refused (RESTRICT), serialized with concurrent child inserts",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:388 g.contained(Assignment.user,child -> PersonUser); test fixture: Auth_in_EmailHolder_4 (oracle import of metis 3e6661a83d)",
		owner: "C-ANALYSIS (Entails) + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_in_EmailHolder_4: refused at its node: GZ0090 this engine does not implement an inclusion dependency over a mutable or derived relation (a set-wise check) yet"
		}
	},
	{
		id: "METIS-018",
		consumer: "metis",
		need: "inclusion with a derived relation on either side: the same obligation over the view's rows, maintained incrementally",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Catalog_in_TestContent_14; test fixture: Catalog_in_TestContent_14 (oracle import of metis 3e6661a83d)",
		owner: "C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Catalog_in_TestContent_14: refused at its node: GZ0090 this engine does not implement an inclusion dependency over a mutable or derived relation (a set-wise check) yet"
		}
	},
	{
		id: "METIS-019",
		consumer: "metis",
		need: "inclusion whose target side is a selection: a child value needs a target row satisfying the selection; an update flipping the target's selection off is refused while a child depends on it",
		caller:
			"metis@3e6661a83d:packages/schema/src/access.ts:103 studentPrincipals (Principal where kind = student); test fixture: Auth_in_ClerkAccount_10 (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK (selection on SideOk) + C-DELTA + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_in_ClerkAccount_10: refused at its node: GZ0090 this engine does not implement a constraint side's selection yet"
		}
	},
	{
		id: "METIS-020",
		consumer: "metis",
		need: "inclusion whose source side is a selection: only source rows satisfying it need a target",
		caller:
			"metis@3e6661a83d:packages/schema/src/auth.ts:199 g.select(UserNumber, holder = person); test fixture: Auth_in_UserNumber_24 (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DELTA",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Auth_in_UserNumber_24: refused at its node: GZ0090 this engine does not implement a constraint side's selection yet"
		}
	},
	{
		id: "METIS-021",
		consumer: "metis",
		need: "mutual inclusion: the two projections are equal at the end of every write (both directions checked at commit, so one write may insert both sides)",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:384 g.mirrors; packages/analytics-tickets/src/level.ts:102 g.mirrors(Ticket.ticket, TicketSeries.ticket)",
		owner: "C-ANALYSIS (Entails: two mutual premises never both vanish) + C-DELTA",
		coverage: { kind: "open", status: "open: GZ0090 (its selection and mutable sides)" }
	},
	{
		id: "METIS-022",
		consumer: "metis",
		need: "a constraint named with its source text (an audit provenance) that the refusal and the generated module report",
		caller: "metis@3e6661a83d:packages/renderer-differential/src/level.ts:350 g.law",
		owner: "C-DESC + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: the importer drops the source text" }
	},
	{
		id: "METIS-023",
		consumer: "metis",
		need: "derived relation by positive rules (select, project, join, union) read as a computed view",
		caller:
			"metis@3e6661a83d:packages/delivery/src/level.ts:169 SittingTest; test fixture: EventTimeKnown (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL + C-DELTA (Computed)",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: EventTimeKnown: refused at its node: GZ0090 this engine does not implement a derived relation yet"
		}
	},
	{
		id: "METIS-024",
		consumer: "metis",
		need: "derived relation with negation (antijoin), stratified",
		caller:
			"metis@3e6661a83d:packages/schema/src/views.ts:14 UnservedInTest; test fixture: UnservedInTest (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL + C-ANALYSIS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: UnservedInTest: refused at its node: GZ0090 this engine does not implement a derived relation yet"
		}
	},
	{
		id: "METIS-025",
		consumer: "metis",
		need: "derived relation with aggregation, extrema or a window (argmin, interval sums)",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Ledger.MemberControlQ60Q61 (aggregation)",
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
		coverage: {
			kind: "open",
			status:
				"withdrawn: metis 3e6661a83d (main) has no recursive rule: no fix or self source, and no cycle among the derived relations of the database (881), analytics (42) or grader (579) imports"
		}
	},
	{
		id: "METIS-027",
		consumer: "metis",
		need: "stored derived relation, maintained by each write's delta",
		caller:
			"metis@3e6661a83d: stored forms of derived relations (parity/inventory/adoption.md: 174 __stored_* tables in the metis snapshot)",
		owner: "C-DELTA",
		coverage: { kind: "open", status: "open: Stored refused in the first cutover" }
	},
	{
		id: "METIS-028",
		consumer: "metis",
		need: "a derived relation's key is its declared key, not its whole heading",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): 311 derived relations keyed by their whole heading",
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
			"metis@3e6661a83d:packages/schema/src/access.ts:66 SessionPower; test fixture: SessionPower (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DDL",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: SessionPower: refused at its node: GZ0090 this engine does not implement a derived relation yet"
		}
	},
	{
		id: "METIS-030",
		consumer: "metis",
		need: "inline query as a rule source (a query read inside a derived relation's rule)",
		caller: "metis@3e6661a83d:packages/assignment/src/views.ts:75 g.query(...).rule",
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
		caller: "metis@3e6661a83d (oracle import of packages/database): 17 arm sources",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: an arm source" }
	},
	{
		id: "METIS-032",
		consumer: "metis",
		need: "rule sources over an interior stage of another rule (interior source, interior stage)",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): 3 interior sources, 3 interior stages",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: an interior source" }
	},
	{
		id: "METIS-033",
		consumer: "metis",
		need: "rule source generating a series of integers",
		caller: "metis@3e6661a83d (oracle import of packages/database): 1 series source",
		owner: "NEXT-ORACLE importer + C-LOGICAL",
		coverage: { kind: "open", status: "open: importer gap: a series source" }
	},
	{
		id: "METIS-034",
		consumer: "metis",
		need: "rule head typed from its body when no atom fixes the variable's type",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): appliedLimit.*, limitSeconds.*, pieceThrough.*, ranOutDuration.* head variables",
		owner: "NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a head variable of no known type" }
	},
	{
		id: "METIS-035",
		consumer: "metis",
		need: "a refined attribute read as its refinement type, not its base",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): 38 refined values read as their base",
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
			"metis@3e6661a83d:packages/analytics/src/health.ts:67 state: g.generated(tag); packages/assignment/src/level.ts:196 next; test fixture: Assignment (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DDL (GENERATED ALWAYS AS STORED)",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Assignment: refused at its node: GZ0090 this engine does not implement a computed attribute yet"
		}
	},
	{
		id: "METIS-037",
		consumer: "metis",
		need: "position attribute: a row's 0-based place among its group's rows, stamped at insert, never updated, gapless under rollback (serialized per group)",
		caller:
			"metis@3e6661a83d:packages/analytics-tickets/src/ledger.ts:113 position: g.place; test fixture: SpeechClaim (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: SpeechClaim: refused at its node: GZ0090 this engine does not implement a position attribute yet"
		}
	},
	{
		id: "METIS-038",
		consumer: "metis",
		need: "attribute drawn by the server (a seeded random value) and held by its sequence",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:118 drawnSeed; packages/assignment/src/transitions.ts:326",
		owner: "NEXT-ORACLE importer + C-LOWER",
		coverage: { kind: "open", status: "open: importer gap: an attribute written drawn" }
	},
	{
		id: "METIS-039",
		consumer: "metis",
		need: "den's DenPromotion (per environment) and DenRoot (per root) are one installation-wide lock group each, declared once by lowerFlows and referenced by every flow",
		caller:
			"metis@3e6661a83d:packages/speech-flow/src/level.ts:10 SpeechGraph; packages/media-grant-flow, packages/media-copy den flows",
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
		caller: "metis@3e6661a83d:packages/speech-flow/src/level.ts:10 SpeechGraph",
		owner: "C-LOCKS + C-DEN-2",
		coverage: { kind: "open", status: "open: den v2 lock plan" }
	},
	{
		id: "METIS-041",
		consumer: "metis",
		need: "sum type declaration and its storage",
		caller:
			"metis@3e6661a83d:packages/schema/src/auth.ts:22 g.variant(ExtendedTime); packages/analytics-tickets/src/ledger.ts:221 g.variant(TicketObservation); test fixture: Submission (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DDL (sum spelling)",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Submission: refused at its node: GZ0090 this engine does not implement a sum type yet"
		}
	},
	{
		id: "METIS-042",
		consumer: "metis",
		need: "sum-typed attribute values: made, matched and read by arm",
		caller:
			"metis@3e6661a83d:packages/analytics-tickets/src/ledger.ts:320 g.variant(ChannelTarget)",
		owner: "C-CHECK + C-LOGICAL",
		coverage: { kind: "open", status: "open: GZ0090 a sum-typed value" }
	},
	{
		id: "METIS-043",
		consumer: "metis",
		need: "key over a sum-typed attribute (an index over its canonical bytes)",
		caller: "metis@3e6661a83d (oracle import of packages/analytics-database): 24 keys over sums",
		owner: "C-CHECK + C-DDL",
		coverage: { kind: "open", status: "open: GZ0090 a key over a sum type" }
	},
	{
		id: "METIS-044",
		consumer: "metis",
		need: "a sum value's canonical SHA-256 digest",
		caller:
			"metis@3e6661a83d (oracle import of packages/analytics-database): 1 sum value digest (the variant operation digest)",
		owner: "NEXT-ORACLE importer + C-DATA",
		coverage: { kind: "open", status: "open: importer gap: the variant operation digest" }
	},
	{
		id: "METIS-045",
		consumer: "metis",
		need: "refinement type with a predicate: a domain CHECK on every value",
		caller:
			"metis@3e6661a83d:packages/schema/src/vocabulary.ts:33 Millis, :54 GradeRank; packages/analytics-tickets/src/vocabulary.ts:95 TicketPlace; test fixture: GradeRank (oracle import of metis 3e6661a83d)",
		owner: "C-CHECK + C-DDL",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: GradeRank: refused at its node: GZ0090 this engine does not implement a refinement type's predicate yet"
		}
	},
	{
		id: "METIS-046",
		consumer: "metis",
		need: "key text bounded by the intersection of its patterns (the product automaton's longest word)",
		caller:
			"metis@3e6661a83d (oracle import of packages/analytics-database): scope keys (GZ0302 no longer fires on next)",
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
			status:
				"withdrawn: metis 3e6661a83d (main) declares no temporal key; its overlap terms stand in inclusion sides (METIS-048)"
		}
	},
	{
		id: "METIS-048",
		consumer: "metis",
		need: "temporal overlap as a term in a rule or constraint side",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): Qti_in_TestRoot_48 (qti-pie levels in metis); test fixture: Qti_in_TestRoot_48 (oracle import of metis 3e6661a83d)",
		owner: "C-LOGICAL",
		coverage: {
			kind: "open",
			status:
				"open; compiler/ddl/test/grizzle-metis-test holds: Qti_in_TestRoot_48: refused at its node: GZ0090 this engine does not implement a temporal (overlap) term yet"
		}
	},
	{
		id: "METIS-049",
		consumer: "metis",
		need: "an enumeration with no member is refused (no row can hold it)",
		caller:
			"metis@2d2ed40e:qti-pie Ledger CatSession.engine (CatEngine, CatEngineHref) as metis instantiates it",
		owner: "metis session (qti-pie deletes the CAT relations after its MOVE)",
		coverage: {
			kind: "open",
			status:
				"withdrawn: metis 3e6661a83d (main) deleted the CAT relations; no empty enumeration remains (GZ0105 no longer fires)"
		}
	},
	{
		id: "METIS-050",
		consumer: "metis",
		need: "date of an epoch day in a projection",
		caller: "metis@3e6661a83d:packages/delivery/src/level.ts:639 g.Time.dateOfEpochDay",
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
		coverage: {
			kind: "open",
			status:
				"withdrawn: metis 3e6661a83d (main) has no caller of g.vector; reopen if metis declares one"
		}
	},
	{
		id: "METIS-052",
		consumer: "metis",
		need: "range, pattern, money and handle-set literals",
		caller:
			"metis@3e6661a83d (oracle import of packages/analytics-database): 9 literals of no v2 value",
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
		coverage: {
			kind: "open",
			status:
				"withdrawn: metis 3e6661a83d (main) has no caller of g.inet or g.cidr; reopen if metis declares one"
		}
	},
	{
		id: "METIS-054",
		consumer: "metis",
		need: "declared relation-returning function with a row bound, called from reads",
		caller:
			"metis@3e6661a83d:packages/assignment/src/level.ts:118 g.fn drawnSeed returns g.rows (transitions.ts:326 g.Fn.rows)",
		owner: "C-CHECK (callRowBound) + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a declared function" }
	},
	{
		id: "METIS-055",
		consumer: "metis",
		need: "a query bound to a relation parameter (rows passed in)",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): queries bound to a relationParam (attempt, sittings, reads, run, target, mastered)",
		owner: "C-LOGICAL (AtomRows) + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a query bound to a relationParam" }
	},
	{
		id: "METIS-056",
		consumer: "metis",
		need: "a nested result (attached children) read in one query",
		caller:
			"metis@3e6661a83d:packages/delivery/src/grading.ts:37 .attach(text), :38 .attach(rubrics)",
		owner: "C-LOGICAL + C-LOWER",
		coverage: { kind: "open", status: "open: importer gap: a take stage, an attach stage" }
	},
	{
		id: "METIS-057",
		consumer: "metis",
		need: "a read's guard (a when term on a projection or predicate) kept, not dropped",
		caller: "metis@3e6661a83d:packages/analytics-tickets/src/staff-login.ts:715 g.Logic.when",
		owner: "NEXT-ORACLE importer (ExprCond)",
		coverage: {
			kind: "open",
			status: "open: importer approximation: a guarded term read without its guard (480)"
		}
	},
	{
		id: "METIS-058",
		consumer: "metis",
		need: "A clocked call binds its parameters from one database transaction timestamp in their declared milliseconds or microseconds, preserving each parameter type across all statements, and a clocked read is once-only.",
		caller:
			"metis@3e6661a83d:packages/delivery/src/workload.ts:93 start, :101 save, :128 endInputs (13 clocked calls, :93-148)",
		owner: "C-LOGICAL + NEXT-RUN",
		coverage: {
			kind: "open",
			status:
				"open: importer approximation (64) retains parameter names without their clock scales (grizzle@2248ec047 packages/engine/src/program/workload/value.ts:257–264)"
		}
	},
	{
		id: "METIS-059",
		consumer: "metis",
		need: "Clerk session claims (sub, act) as a context the student's statements match",
		caller:
			"metis@3e6661a83d:packages/schema/src/session.ts:14 sub; packages/identity/src/clerk-token.ts:209 SessionClaims (sub, role, via)",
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
		coverage: {
			kind: "open",
			status:
				"withdrawn: metis 3e6661a83d (main) has no caller of g.attested; reopen if metis declares one"
		}
	},
	{
		id: "METIS-061",
		consumer: "metis",
		need: "paged (keyset) read",
		caller: "metis@3df2facee7:packages/ops/src/programs.ts:702 g.paged(coachDashboard)",
		owner: "C-LOGICAL (PageIR) + C-PLAN",
		coverage: {
			kind: "open",
			status:
				"withdrawn: the metis app at 3e6661a83d has no g.paged; the only one is vendor/qti-pie/packages/timeback (facet-lists.ts, logins.ts), the QTI service's own configuration (CONSUMER-QTI's requirement)"
		}
	},
	{
		id: "METIS-062",
		consumer: "metis",
		need: "live read: a watched read delivering changed keys after its snapshot",
		caller:
			"metis@3e6661a83d:packages/speech-flow/src/generated/speech.binding.ts:1819 speechPending; media-grant.binding.ts:715; media-copy.binding.ts:1066; analytics-refresh.binding.ts:3540 (19 watches)",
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
		caller: "metis@3e6661a83d:packages/assignment/src/assign.ts:117",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
		coverage: { kind: "open", status: "open: insert only in the first cutover" }
	},
	{
		id: "METIS-064",
		consumer: "metis",
		need: "update, delete and put (upsert) write programs",
		caller:
			"metis@3e6661a83d:packages/assignment/src/transitions.ts:326 (writes after start); importer: update programs",
		owner: "C-LOGICAL + C-LOWER + C-LOCKS",
		coverage: { kind: "open", status: "open: refused in the first cutover" }
	},
	{
		id: "METIS-065",
		consumer: "metis",
		need: "a write's strata: rows written by one stratum read by a later one, in one call",
		caller:
			"metis@3e6661a83d (oracle import of packages/database): 13 change sets with bound rows; 1 stating one change twice",
		owner: "C-LOGICAL + NEXT-ORACLE importer",
		coverage: { kind: "open", status: "open: importer gap: a change set's bound rows" }
	},
	{
		id: "METIS-066",
		consumer: "metis",
		need: "logins and workloads, one per surface, roles from Clerk claims",
		caller:
			"metis@3e6661a83d:packages/database/src/logins.ts:50 LOGINS; packages/analytics-database/src/analytics-logins.ts:125 LOGINS",
		owner: "C-ACCESS + C-DDL (roles)",
		coverage: { kind: "open", status: "open: missing beyond the e2e fixture" }
	},
	{
		id: "METIS-067",
		consumer: "metis",
		need: "migration of a populated installation: generate, review, apply, rows preserved",
		caller: "metis@3e6661a83d:packages/database/grizzle.config.ts:23 migrations",
		owner: "C-MIGRATE",
		coverage: { kind: "open", status: "open: MigrateFrom refused in the first cutover" }
	},
	{
		id: "METIS-068",
		consumer: "metis",
		need: "den flows (speech, media, essay grading, XP, gradebook) over the installation",
		caller:
			"metis@3e6661a83d:packages/speech-flow/src/level.ts:17 SpeechFlow; packages/media-grant-flow; packages/media-copy; packages/analytics-refresh",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "open: den flows imported as v1 tables until Den.Flow v2 lowers them"
		}
	},
	{
		id: "METIS-069",
		consumer: "metis",
		need: "For a given clock key, all rows stamped by one call share the greater of the transaction reading in microseconds and the previous stamp plus one where it exists, and concurrent calls serialize on that key.",
		caller:
			"metis@3e6661a83d:packages/delivery/src/programs.ts:117 claimSession, :129 delta.added(PlayerSession), packages/delivery/src/guards.ts:109 heldSession",
		owner: "C-LOCKS + C-LOWER",
		coverage: {
			kind: "open",
			status:
				"open: verify two openings by the same child at the same reading give distinct stamps and the earlier session stops writing (grizzle@2248ec047 packages/engine/src/write/insert/stamp.ts:2–7,22–29)"
		}
	},
	{
		id: "METIS-070",
		consumer: "metis",
		need: "A reference to a saved response or prior grade carries the original timestamp unchanged through storage and the returned sum value.",
		caller:
			"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/ledger.ts:88 Submission, :111 PriorGrade, :967 SubmittedSave, :977 GradedOn",
		owner: "C-LOGICAL + C-LOWER",
		coverage: {
			kind: "open",
			status:
				"open: compare the earlier row, its stored reference and its value returned after a later call (grizzle@2248ec047 packages/engine/src/public/fields.ts:531–536)"
		}
	},
	{
		id: "METIS-071",
		consumer: "metis",
		need: "Each generated worker merges its declared watches into one change stream, including coordinator pauses and, where declared, exclusive claims and holds.",
		caller:
			"metis@3e6661a83d:packages/analytics-refresh/src/generated/analytics-refresh.binding.ts:3540 analyticsRefreshPending, packages/speech-flow/src/generated/speech.binding.ts:1819 speechPending, packages/media-copy/src/generated/media-copy.binding.ts:1066 mediaCopyPending, packages/media-grant-flow/src/generated/media-grant.binding.ts:715 mediaGrantPending",
		owner: "LIVE + C-DEN-2",
		coverage: {
			kind: "open",
			status:
				"open: exercise all 19 watches through the generated clients, including a change from the coordinator alone"
		}
	},
	{
		id: "METIS-072",
		consumer: "metis",
		need: "An Analytics snapshot key binds the published generation, rules digest and count of committed course-app answers, so a later commit on another question advances the version even with an earlier timestamp.",
		caller:
			"metis@3e6661a83d:packages/analytics/src/snapshots.ts:35 Snapshot, packages/analytics/src/snapshot-key.ts:21 snapshotOf, packages/analytics-refresh/src/reads.ts:43 answersVersion, packages/analytics-refresh/src/flow.ts:242 Key, :501 Combine",
		owner: "CONSUMER-METIS + C-LOWER",
		coverage: {
			kind: "open",
			status:
				"open: check version zero for no answers and a stable key on repeat, then commit an answer between the count and the read of current answers"
		}
	}
]
