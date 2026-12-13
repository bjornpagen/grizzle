/**
 * The one name of each concept, by layer, and the grizzle terms each retires: the table retired-names.test.ts holds the
 * whole tree to. Every concept has exactly one name per layer; no synonym, alias, transitional spelling or retired term
 * stands anywhere in the tree (code, Desc, generated output, tests, comments, error and refusal names). A concept that
 * lives in both layers has two names, each confined to its layer. A new concept gets its name here first, in the same
 * change that introduces it.
 *
 * - The semantic layer (the TypeScript and Idris APIs, Desc, the logical IR's operators, schema refusals):
 *   relational-algebra, Datalog and type-theory names, `source` naming where each comes from.
 * - The lower level (generated SQL and DDL, the runtime, deploy, the physical IR and PlanNode, compiler internals and
 *   their comments, runtime errors): PostgreSQL's vocabulary, as its documentation and source use it. The logical IR
 *   names its operators by the algebra (σ, π, ⋈, ⋉, ▷, γ, μ), the physical IR by PostgreSQL's plan nodes.
 *
 * Bjorn, 13 Dec, verbatim: "'Borrow checker' is a fake stupid word. We should rename it to whatever is maximally aligned
 * with what a Postgres engineer or a contributor would actually be familiar with"; "let's not swing too far in the other
 * direction for the rename. I do prefer academic-style relational-algebra- or type-theoretic names for things when
 * possible. There's a clean split: the academic names for containment relations, because that's what the actual Grizzle
 * semantics are, but for lower-level stuff and comments inside the compiler, we should be using the Postgres language.";
 * "Another hard cutover: naming is one of the most important things in computer science."
 *
 * Each `retired` lists terms separated by `;`, a qualifier in parentheses and a code spelling in backticks (`a | b`
 * for alternatives); `semantic` and `postgres` mark each name they give in bold or backticks, `—` for none.
 */

/** A row: the retired grizzle terms, the semantic layer's name, PostgreSQL's name, and the semantic name's source. */
interface NameRow {
	readonly retired: string
	readonly semantic: string
	readonly postgres: string
	readonly source: string
}

/** Every concept's names, and the terms they retire. */
export const nameTable: ReadonlyArray<NameRow> = [
	{
		retired: "relation (`g.relation`)",
		semantic: "**base relation** (extensional)",
		postgres: "table",
		source: "AHV ch. 3, 12 (EDB)"
	},
	{
		retired: "derived (`g.derived`, live or stored)",
		semantic:
			"**derived relation** (intensional); its storage decision **`Elided | Computed | Stored`**",
		postgres: "view (computed) / table maintained by the write function (stored)",
		source: "AHV ch. 12 (IDB)"
	},
	{
		retired: "upkeep; fold; accumulated; counted family; drawn",
		semantic:
			"**delta rule** (incremental maintenance) of a derived relation; **aggregate** with its carrier (group or monoid)",
		postgres: "maintenance statements inside the write function",
		source: "Budiu et al., DBSP 2023; Gupta and Mumick 1995"
	},
	{
		retired: "support count (`__cnt`)",
		semantic: "**multiplicity** (a Z-set weight)",
		postgres: "`__cnt` column",
		source: "Green et al. 2007; DBSP"
	},
	{
		retired: "closed relation",
		semantic: "**insert-only relation** (write mode `InsertOnly`)",
		postgres: "insert-only table",
		source: "AHV ch. 15 (monotone updates)"
	},
	{
		retired: "open relation (`mutable`)",
		semantic: "**mutable relation** (write mode `Mutable`)",
		postgres: "updatable table",
		source: "— (plain)"
	},
	{
		retired: "`closed.relation`",
		semantic: "**constant relation** (ground facts)",
		postgres: "constant table compiled to arrays",
		source: "AHV ch. 12"
	},
	{
		retired: "key",
		semantic: "**key** (a functional dependency onto the whole heading)",
		postgres: "primary key / UNIQUE constraint",
		source: "Codd 1970; AHV ch. 8"
	},
	{
		retired: "containment (`g.contained`)",
		semantic: "**inclusion dependency**",
		postgres: "foreign key, or a set-wise check in the write function",
		source: "Casanova, Fagin, Papadimitriou 1984; AHV ch. 9"
	},
	{
		retired: "containment over ranges",
		semantic: "**temporal inclusion dependency**",
		postgres: "PERIOD foreign key",
		source: "Snodgrass, temporal databases"
	},
	{
		retired: "mirrors",
		semantic: "**mutual inclusion dependency**",
		postgres: "two foreign keys",
		source: "AHV ch. 9"
	},
	{
		retired: "check",
		semantic: "**tuple constraint**",
		postgres: "CHECK constraint",
		source: "AHV ch. 8"
	},
	{
		retired: "empty (a rule over a query that must hold)",
		semantic: "**denial constraint** (an emptiness constraint: its violation query is empty)",
		postgres: "set-wise check statement in the write function",
		source: "AHV ch. 12; Datalog integrity constraints"
	},
	{
		retired: "law",
		semantic: "**integrity constraint**",
		postgres: "constraint",
		source: "AHV ch. 8-10"
	},
	{
		retired: "judge",
		semantic: "— (not a concept)",
		postgres: "**constraint check** (the write function's set-wise statement; no trigger)",
		source: "—"
	},
	{
		retired: "provable checks emit nothing",
		semantic: "**implied constraint** (the implication problem)",
		postgres: "no check emitted",
		source: "AHV ch. 8-9"
	},
	{
		retired: "witness",
		semantic: "**counterexample** (a violating tuple)",
		postgres: "violating row",
		source: "— (plain)"
	},
	{
		retired: "transitions (`entered`, `exited`, `step`)",
		semantic: "**transition constraint** over **deltas** (Δ⁺, Δ⁻)",
		postgres: "`RETURNING OLD, NEW` captures",
		source: "Widom and Ceri 1996"
	},
	{
		retired: "rule; match; where; find",
		semantic: "**Datalog rule**; **atom**; **selection** (σ); **projection** (π)",
		postgres: "SELECT; FROM item; WHERE; select list",
		source: "AHV ch. 4, 12"
	},
	{
		retired: "join (by a shared variable); `not`; exists",
		semantic: "**natural join** (⋈); **antijoin** (▷, stratified negation); **semijoin** (⋉)",
		postgres: "Hash Join / Nested Loop / Merge Join; `NOT EXISTS`; `EXISTS`",
		source: "AHV ch. 4-5, 15"
	},
	{
		retired: "`.recursive`",
		semantic: "**recursive rule** (least fixpoint, μ)",
		postgres: "`WITH RECURSIVE`",
		source: "AHV ch. 12-13"
	},
	{
		retired: "keyed aggregate",
		semantic: "**aggregation** (γ)",
		postgres: "`GROUP BY`",
		source: "AHV ch. 5"
	},
	{
		retired: "attachment; delivery (`array | one`)",
		semantic: "**nested relation**; **cardinality** `Many | One`",
		postgres: "LATERAL subquery aggregated into an array",
		source: "Thomas and Fischer 1986 (NF²)"
	},
	{
		retired: "records",
		semantic: "**materialized nested result**",
		postgres: "tables per nesting path",
		source: "NF² literature"
	},
	{
		retired: "domain",
		semantic: "**refinement type** `{ x : base | φ }`",
		postgres: "domain (`CREATE DOMAIN`)",
		source: "Freeman and Pfenning 1991; Pierce 2002"
	},
	{
		retired: "variant",
		semantic: "**sum type**",
		postgres: "tag column with per-arm CHECKs",
		source: "Pierce 2002"
	},
	{
		retired: "roster",
		semantic: "**enumerated type** (ordered or unordered)",
		postgres: "closed-id column over a constant table",
		source: "Pierce 2002"
	},
	{
		retired: "generated field",
		semantic: "**computed attribute**",
		postgres: "generated column",
		source: "AHV ch. 3"
	},
	{
		retired: "ordered family; tree",
		semantic: "**sequence** (caller-given positions, dense); **hierarchy**",
		postgres: "position column; parent column",
		source: "— (plain)"
	},
	{
		retired: "instant",
		semantic: "**transaction-time timestamp**",
		postgres: "commit timestamp",
		source: "Snodgrass"
	},
	{ retired: "place", semantic: "**position**", postgres: "position column", source: "— (plain)" },
	{
		retired: "race",
		semantic: "**first-writer-wins key**",
		postgres: "`INSERT ... ON CONFLICT`",
		source: "— (plain)"
	},
	{
		retired: "series",
		semantic: "**dense sequence**",
		postgres: "gapless counter",
		source: "— (plain)"
	},
	{
		retired: "unit",
		semantic: "**lock group** (the rows under one key prefix, taken as one)",
		postgres: "lock group, its **lock key** an advisory lock id",
		source: "Gray et al. 1976 (lock granularity)"
	},
	{
		retired: "borrow; borrows; `&mut`; `&`",
		semantic: "— (the semantic guarantee is robustness, below)",
		postgres:
			"**advisory lock** / **lock set** / exclusive / shared (`pg_advisory_xact_lock`, `..._shared`)",
		source: "PostgreSQL docs §13.3.5"
	},
	{
		retired: "borrow checker",
		semantic:
			"**robustness proof against READ COMMITTED** (`RobustRC`: no dangerous cycle in the summary graph)",
		postgres: "**lock plan** and its **lock order** (`LockOrder`)",
		source: "Vandevoort et al. PVLDB 2021; Fekete et al. 2005"
	},
	{
		retired: "role; scope; contexts; writable entries",
		semantic: "**policy** (an authorization view per relation and operation) over **claims**",
		postgres: "group role, login role, claim parameters",
		source: "Rizvi et al. SIGMOD 2004"
	},
	{
		retired: "step (a den flow's)",
		semantic: "**task** (a den flow's piece of work, its input and output typed)",
		postgres: "its tuples in the flow's relations",
		source: "— (plain; workflow systems' word)"
	},
	{
		retired: "scope (a den flow's)",
		semantic: "**task group** (it starts tasks and is finished when all its children are)",
		postgres: "its tuples in the flow's relations",
		source: "— (plain; workflow systems' word)"
	},
	{
		retired: "`topLevel` (a claims source)",
		semantic: "**payload** (a verified token's whole payload)",
		postgres: "the JWT payload",
		source: "RFC 7519"
	},
	{ retired: "login", semantic: "—", postgres: "**login role**", source: "PostgreSQL docs §21.1" },
	{
		retired: "ChangeSet; strata",
		semantic: "**update program**; **strata**",
		postgres: "write function; statement order",
		source: "AHV ch. 15, 22"
	},
	{
		retired: "fragment; level",
		semantic: "**schema module**; **schema layer**",
		postgres: "schema library; a PostgreSQL schema",
		source: "Pierce 2002 (modules)"
	},
	{
		retired: "Desc",
		semantic: "**schema description** (`SemanticDesc`)",
		postgres: "the snapshot",
		source: "—"
	},
	{
		retired: "evidence",
		semantic: "**proof term**",
		postgres: "— (compiler-internal type)",
		source: "Pierce 2002"
	},
	{
		retired: "flight",
		semantic: "—",
		postgres: "**transaction** (one pipelined transaction per call)",
		source: "PostgreSQL docs; libpq pipeline mode"
	},
	{
		retired: "served; served member",
		semantic: "**program**",
		postgres: "prepared statement; generated module",
		source: "PostgreSQL `PREPARE`"
	},
	{ retired: "door", semantic: "—", postgres: "**endpoint**", source: "—" },
	{ retired: "stage", semantic: "—", postgres: "**staging table**", source: "ETL usage" },
	{
		retired: "twin",
		semantic: "—",
		postgres: "**reference** / **candidate** database",
		source: "differential testing"
	},
	{
		retired: "credit",
		semantic: "—",
		postgres: "**per-document row tally**",
		source: "— (no canonical term)"
	},
	{
		retired: "carrier (wire)",
		semantic: "—",
		postgres: "**wire type**",
		source: "PostgreSQL `typsend`/`typreceive`"
	},
	{ retired: "crossing", semantic: "—", postgres: "**format migration**", source: "—" },
	{ retired: "ledger", semantic: "—", postgres: "**migration history table**", source: "Flyway" },
	{ retired: "seal (session)", semantic: "— (deleted)", postgres: "—", source: "—" },
	{ retired: "plan law", semantic: "—", postgres: "**plan assertion**", source: "—" },
	{
		retired: "advice-absent; `planAdvice`",
		semantic: "—",
		postgres: "**plan advice `Off` / `On`** (detected)",
		source: "pg_plan_advice"
	}
]
