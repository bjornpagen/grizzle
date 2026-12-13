import type { Requirement } from "#oracle/matrix/types.ts"

/**
 * BLUEPRINT's requirements of grizzle next (see types.ts Requirement): metis's Blueprint Builder, owner lane
 * CONSUMER-BLUEPRINT. Sources: metis DOORS (working copy on c8c86650f) and STANDARDS (b9acaaff2) and read where they stand.
 */
export const blueprintRequirements: ReadonlyArray<Requirement> = [
	{
		id: "BLUEPRINT-001",
		consumer: "blueprint",
		need: "An MCP endpoint over one login role and one principal whose tools are that principal's programs, each a tool by its program's name, at one path.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/blueprint/src/door.ts:108 BlueprintDoor",
		owner: "NEXT-EDGE",
		coverage: {
			kind: "open",
			status:
				"missing: no producer constructs an Access.Endpoint EndpointProof (BOUNDARY, ACCESS), and grizzle-compile has no src at next cbc2bb6ffc, so no generated module exists to mount; edge holds a hand-written module only"
		}
	},
	{
		id: "BLUEPRINT-002",
		consumer: "blueprint",
		need: "The endpoint answers nothing, not even tools/list, to a verified caller whose claims the endpoint's principal refuses (v1 admission: no editor/admin role -> 403 before any body is read).",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/blueprint/src/door.ts:92 admitted",
		owner: "NEXT-EDGE",
		coverage: {
			kind: "open",
			status:
				"partial: the edge refuses with 403, before reading the body, every MCP request whose Clerk session-token payload its endpoint role's claims refuse, over a hand-written endpoints module and a model runtime (packages/edge/test/edge.test.ts, next 576da74796); missing: an engine-emitted endpoint, the OAuth grant and attested staff role (BLUEPRINT-003, -004), a real runtime"
		}
	},
	{
		id: "BLUEPRINT-003",
		consumer: "blueprint",
		need: "The caller's credential is a Clerk OAuth grant issued for the endpoint's own resource (RFC 8707 audience), verified with Clerk on each call, with RFC 9728 protected-resource metadata and a Bearer resource_metadata challenge; no browser session token opens it.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/nextjs-app/src/server/blueprint.ts:48 builderVerify",
		owner: "NEXT-EDGE",
		coverage: {
			kind: "open",
			status:
				"missing: packages/edge/src/clerk.ts verifies Clerk session JWTs by azp only; no OAuth grant, audience, permission list or protected-resource metadata in Desc Endpoint or edge"
		}
	},
	{
		id: "BLUEPRINT-004",
		consumer: "blueprint",
		need: "A principal's claims come from two sources at once: the subject of the OAuth grant Clerk verifies on every call, and the person's staff role the server reads from Clerk's Backend API on every call by that subject, never from the grant nor from anything the client states; the role is a claims row present only for staff, never a maybe field.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/schema/src/session.ts:23 ClerkRole",
		owner: "NEXT-API",
		coverage: {
			kind: "open",
			status:
				"missing: the schema API names a set of claims declarations per principal (next 35c66abf35) and the fixture states Session (token) and ClerkRole (attested); the Idris reader (C-DESC batch 2), Check.Schema's claims declaration (C-CHECK) and the attested producer (EDGE-OAUTH) are not on next"
		}
	},
	{
		id: "BLUEPRINT-005",
		consumer: "blueprint",
		need: "A program and a policy may test the caller's claims by value (role in {editor, admin}; role = admin), so one login's tools are gated per caller by its Clerk role.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/schema/src/gates.ts:19 holdsEditor",
		owner: "ACCESS",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a derived relation (Access/SessionPower); restricted policies not wired on next (Check.Access admits AllRows only)"
		}
	},
	{
		id: "BLUEPRINT-006",
		consumer: "blueprint",
		need: "A tool carries a title and a person's confirmation (MCP elicitation the model cannot answer) for a write that must be the person's own act.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/blueprint/src/door.ts:122 tools.myRole",
		owner: "NEXT-API",
		coverage: {
			kind: "open",
			status:
				"missing: the schema API carries a tool's title and confirm (next 35c66abf35); the Idris reader (C-DESC batch 2) and Emit.Mcp are not on next"
		}
	},
	{
		id: "BLUEPRINT-007",
		consumer: "blueprint",
		need: "Views of the endpoint may call reads alone (apps: reads), proved at compile time, every write's tool viewless for the model.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/blueprint/src/door.ts:112 apps",
		owner: "C-ACCESS",
		coverage: {
			kind: "open",
			status:
				"missing: grizzle-compile at next 589d2a9e0a is the stub pipeline (a fixed module pair for every input); Check.Access proof not exercised on a real endpoint"
		}
	},
	{
		id: "BLUEPRINT-008",
		consumer: "blueprint",
		need: "A login role with a CONNECTION LIMIT and a call deadline serving one principal; every read answered once (no live source).",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/blueprint/src/door.ts:82 BlueprintLogin",
		owner: "C-DDL",
		coverage: {
			kind: "open",
			status:
				"missing: grizzle-compile at next 589d2a9e0a is the stub pipeline (a fixed module pair for every input); no CREATE ROLE ... CONNECTION LIMIT installed on PG19"
		}
	},
	{
		id: "BLUEPRINT-009",
		consumer: "blueprint",
		need: "Closed enumerations, ordered and unordered, as attribute types and keys (LearningCommonsRelease, StandardGrade, StandardKind, ...).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:36 LearningCommonsRelease",
		owner: "C-DESC",
		coverage: {
			kind: "open",
			status:
				"missing: the pipeline past Check (C-MAIN); Desc.Decode and Check.Schema accept every enumeration at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-010",
		consumer: "blueprint",
		need: "A refinement of uuid (KgId) and a text refinement bounded to the bytes its key's index entry leaves (keyTextBytes) with a pattern.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:59 Code",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a refinement type's predicate (stub rank -); v2 fixture test/fixtures/consumers/blueprint/standards.schema.ts (next 95b3b670e2) is described by the writer (test/unit/schema/blueprint.test.ts#theWriterDescribesMetissLearningCommonsSchema) and refused by Check.Schema"
		}
	},
	{
		id: "BLUEPRINT-011",
		consumer: "blueprint",
		need: "An attribute holding a set of an ordered enumeration's values (g.bit(StandardGrade)).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:172 StandardItem.grades",
		owner: "C-DESC",
		coverage: {
			kind: "open",
			status:
				"importer gap: no v2 Desc node for a set of enumeration values confirmed for this attribute; v2 fixture test/fixtures/consumers/blueprint/standards.schema.ts (next 95b3b670e2) is described by the writer (test/unit/schema/blueprint.test.ts#theWriterDescribesMetissLearningCommonsSchema) and refused by Check.Schema"
		}
	},
	{
		id: "BLUEPRINT-012",
		consumer: "blueprint",
		need: "Positions v1 computed from a nested write (Standard.children, StandardChild.at, Outline.start/end/parent/at/children), in v2 written by the caller and held by their sequence and hierarchy.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:131 Standard.children",
		owner: "C-DESC",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a constraint other than a key or an inclusion dependency (the sequence and hierarchy holding the positions) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL); observed only with CONSUMER-BLUEPRINT's computed-position importer case, which is not on next"
		}
	},
	{
		id: "BLUEPRINT-013",
		consumer: "blueprint",
		need: "A hierarchy statement: a relation is a forest by (parent, at, children), its rows pre-order intervals [start, end).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:340 g.tree(Outline)",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"importer gap: a tree statement (NEXT-ORACLE's hierarchy translation is unlanded) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-014",
		consumer: "blueprint",
		need: "A dense sequence: a group's positions are exactly 0..n-1 where n is the parent's count (g.ordered ... g.fin(Standard, children)).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:323 StandardChild order",
		owner: "C-ANALYSIS",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a constraint other than a key or an inclusion dependency (4 in LearningCommonsFacts) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-015",
		consumer: "blueprint",
		need: "An inclusion dependency whose sides are selections (both directions over frameworks and items; contained in outlineMembers).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:321 mirrors Framework",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a constraint side's selection (11 in LearningCommonsFacts) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-016",
		consumer: "blueprint",
		need: "A declared key beside the primary key (StandardChild (release,parent,child); ReleaseLoaded (graph,release)).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:394 key ReleaseLoaded",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a declared key beside the primary key (2 in LearningCommonsFacts) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-017",
		consumer: "blueprint",
		need: "An inclusion into a superkey of the target ((graph,release,loaded) into ReleaseLoaded (graph,release,at), key (graph,at)).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:395 ReleaseActivation in ReleaseLoaded",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"missing: a property test; Check.Schema accepts it at next cbc2bb6ffc (fixed upstream 842d80a462, was GZ0401 at eff9506b18; a PostgreSQL-free audit of metis std config)"
		}
	},
	{
		id: "BLUEPRINT-018",
		consumer: "blueprint",
		need: "A derived relation (ActivationPairs: a self-join of activations) and a tuple constraint over it (ActivationsMoveOn) so no cut-over rolls back.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:406 ActivationPairs",
		owner: "C-DELTA",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a derived relation (ActivationPairs) and a constraint other than a key or an inclusion dependency (ActivationsMoveOn) at next fd05379ba4 (the real decoder; metis STANDARDS b9acaaff2 imported with CONSUMER-BLUEPRINT's computed-position importer case, no PostgreSQL)"
		}
	},
	{
		id: "BLUEPRINT-019",
		consumer: "blueprint",
		need: "A lock group keyed by the knowledge graph (keyed by graph) serializing loads and cut-overs of one graph.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:393 unit Graph",
		owner: "C-LOCKS",
		coverage: {
			kind: "open",
			status:
				"missing: grizzle-compile at next 589d2a9e0a is the stub pipeline (a fixed module pair for every input); lock plan not exercised"
		}
	},
	{
		id: "BLUEPRINT-020",
		consumer: "blueprint",
		need: "The latest row by a transaction-time attribute (orderBy at desc, take 1) as a read of one row or none.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:434 currentRelease",
		owner: "NEXT-API",
		coverage: {
			kind: "open",
			status:
				'missing: no v2 Desc for a top-1 read with zero rows legal under "no optional"; Query cardinality is many|one; v2 fixture test/fixtures/consumers/blueprint/standards.schema.ts (next 95b3b670e2) is described by the writer (test/unit/schema/blueprint.test.ts#theWriterDescribesMetissLearningCommonsSchema) and refused by Check.Schema'
		}
	},
	{
		id: "BLUEPRINT-021",
		consumer: "blueprint",
		need: "An update program inserting from a query over the caller's claims and a parameter, stamped by the database clock (cutOver: ReleaseActivation at now() only where the caller holds the admin's power).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/logins.ts:139 cutOver",
		owner: "C-LOGICAL",
		coverage: {
			kind: "open",
			status:
				"missing: grizzle-compile at next 589d2a9e0a is the stub pipeline (a fixed module pair for every input); insert from expr not exercised on PG19; v2 fixture test/fixtures/consumers/blueprint/standards.schema.ts (next 95b3b670e2) is described by the writer (test/unit/schema/blueprint.test.ts#theWriterDescribesMetissLearningCommonsSchema) and refused by Check.Schema"
		}
	},
	{
		id: "BLUEPRINT-022",
		consumer: "blueprint",
		need: "One write that inserts a request and requests a den flow root in the same transaction (loadRelease: two update programs in sequence, the second den's request writes).",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/logins.ts:123 loadRelease",
		owner: "C-DEN",
		coverage: {
			kind: "open",
			status:
				"missing: den flow programs not carried by the importer; grizzle-compile has no src at next 6b8858b9e9"
		}
	},
	{
		id: "BLUEPRINT-023",
		consumer: "blueprint",
		need: "A den flow's one commit writes a whole release (11 relations, thousands of rows) in one commit with its result, or a settled refusal writing nothing.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/flow.ts:142 LoadRelease",
		owner: "C-DEN",
		coverage: {
			kind: "open",
			status:
				"GZ0090 inclusion dependencies over mutable relations and selections in LoadStandardsFlow (den's graph); load mode not exercised"
		}
	},
	{
		id: "BLUEPRINT-024",
		consumer: "blueprint",
		need: "Insert-only roles: each role writing a relation holds INSERT alone, so every Learning Commons relation stays closed.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/roles.ts:17 writesUnder insert",
		owner: "C-ACCESS",
		coverage: {
			kind: "open",
			status:
				"missing: grizzle-compile at next 589d2a9e0a is the stub pipeline (a fixed module pair for every input); grants not installed on PG19"
		}
	},
	{
		id: "BLUEPRINT-025",
		consumer: "blueprint",
		need: "The whole Blueprint configuration (logins, roles, programs, endpoint) carried into a v2 compile input for audit.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/database/grizzle.config.ts:23 default",
		owner: "NEXT-ORACLE",
		coverage: {
			kind: "open",
			status:
				"importer gap: packages/oracle/src/import/desc.ts carries schemas only (policies, principals, loginRoles, endpoints all empty)"
		}
	},
	{
		id: "BLUEPRINT-026",
		consumer: "blueprint",
		need: "A claims declaration (a typed record from a token or the server) is accepted by the checker, so a signed-in principal, its policies and its endpoint can be checked at all.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/logins.ts:109 contexts [Session]",
		owner: "C-CHECK",
		coverage: {
			kind: "open",
			status:
				"GZ0090 a claims declaration (Check.Schema at next cbc2bb6ffc, the v2 fixture's AdminSession); C-CHECK's change queued behind the idris2 rebuild; v2 fixture test/fixtures/consumers/blueprint/standards.schema.ts (next 95b3b670e2) is described by the writer (test/unit/schema/blueprint.test.ts#theWriterDescribesMetissLearningCommonsSchema) and refused by Check.Schema"
		}
	},
	{
		id: "BLUEPRINT-027",
		consumer: "blueprint",
		need: "currentRelease, the latest cut-over's release (one atom, ordered by its transaction timestamp descending, take 1), generated, installed on PostgreSQL 19 and called as the Blueprint Builder (principal builder), answering the one row: the first Blueprint program end to end.",
		caller:
			"metis@b9acaaff2(~/.cache/metis/BP-REVIVE-1211-std-ws):packages/standards/src/level.ts:428 currentRelease",
		owner: "C-MAIN",
		coverage: {
			kind: "open",
			status:
				"missing, observed by running Desc.Decode at next 830fd8d86a on release.request.json without PostgreSQL: the decoder refuses the principal's set of claims declarations (C-DESC batch 2); then not yet observed: Check.Schema's claims declaration (C-CHECK), the attested producer (EDGE-OAUTH), the pipeline past Check (C-MAIN) and the PostgreSQL 19 call"
		}
	},
	{
		id: "BLUEPRINT-028",
		consumer: "blueprint",
		need: "The staff role the server attests arrives as Clerk's membership role key verbatim (org:member, org:admin) and the claims declaration maps it to the person's role (editor, admin), so a person of no staff membership holds no tuple and the endpoint refuses them.",
		caller:
			"metis@c8c86650f+doors-wc(~/.cache/metis/BP-REVIVE-1211-doors-ws):packages/schema/src/session.ts:23 ClerkRole",
		owner: "C-EMIT",
		coverage: {
			kind: "open",
			status:
				"missing: no claims decoder maps an attested text to an enumeration value (C-EMIT, C-DESC); EDGE-OAUTH attests memberships verbatim"
		}
	}
]
