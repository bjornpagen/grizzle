/** The rule judge's PL/pgSQL, as an installation creates it (physical/ddl/rules.ts addRules). */

import { assert, defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Effect, Exit, Option, String as Str } from "effect"
import {
	type ExplainOptions,
	explainServerStatement,
	type PlanNode,
	readWork,
	storedScan
} from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import type { ProbeSide } from "#compiler/analysis/theory/query.ts"
import {
	conversionOf,
	type Identity,
	identifierOf,
	identity,
	isRuleDeltaOf,
	type UpkeepPart,
	upkeepParts
} from "#compiler/core/identity.ts"
import type { IdentityKind } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { countColumn, deltaStem } from "#compiler/physical/ddl/deltas.ts"
import { judgeNames } from "#compiler/physical/ddl/rules.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import {
	type Insert,
	type Expr,
	type FromSource,
	functionColumnNames,
	type OperandSelect,
	type PlDeclaration,
	type PlFunction,
	type PlStatement,
	type SqlStatement,
	type TransitionEvent,
	transitionEvents,
	ctesOfWith,
	secretColumn
} from "#compiler/sql/ast.ts"
import { cast, exists, lit, operandSelect, param, subquery, types } from "#compiler/sql/build.ts"
import {
	functionSource,
	printObjectName,
	printPlannedQuery,
	printStatement
} from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { routineAdviceHeld } from "#test/support/advice-held.ts"
import type { SqlError } from "#test/support/pg.ts"
import { tableOfSource } from "#test/support/sql.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A test session's read of rows: a statement and its parameters, its rows positional (bench/harness/session.ts). */
type Values = BenchSession["values"]

/**
 * A PL/pgSQL function of the judge's (`judgeFunctionsOf`, `upkeepFunctionsOf`): its CREATE FUNCTION as the installation
 * holds it, and its variables' types, its arguments' and its declarations', by name, an argument's an array of its
 * delta's row type, which names it (physical/ddl/deltas.ts deltaArrayType).
 */
export interface JudgeFunction {
	readonly created: PlFunction
	readonly typed: ReadonlyMap<string, TypeRef>
}

/**
 * The PL/pgSQL functions `installation` names by the identities `named` picks among those it minted, each once, in the
 * order its statements create them; an identity it mints whose function it never creates, or creates twice, is refused.
 */
const functionsNamedBy = (
	installation: Installation,
	named: (i: Identity<IdentityKind>) => boolean
): ReadonlyArray<JudgeFunction> => {
	const names = new Set<string>(
		Arr.flatMap(installation.identities, (i) => (named(i) ? [identifierOf(i)] : []))
	)
	const created = Arr.flatMap(installation.statements, (s): ReadonlyArray<PlFunction> =>
		s.kind === "createFunction" && s.language === "plpgsql" && names.has(s.name.name) ? [s] : []
	)
	assert.deepEqual(
		Arr.filter([...names], (name) => !Arr.some(created, (f) => f.name.name === name)),
		[],
		"each function an identity the installation minted names, which it creates"
	)
	assert.equal(created.length, names.size, "each such function created once")
	return Arr.map(created, (f) => ({
		created: f,
		typed: new Map(Arr.map([...f.params, ...f.body.declare], (d) => [d.name, d.type] as const))
	}))
}

/** The judge's parts (identity.ruleJudgePart), each a function of its own, which the judge runs where the transaction
 * wrote one of its deltas. */
export const judgePartsOf = (installation: Installation): ReadonlyArray<JudgeFunction> =>
	functionsNamedBy(installation, (i) => i.kind === "ruleJudgePart")

/**
 * Every function of the judge's that names a setting of it (physical/ddl/rules.ts settingName): the judge, each capture
 * and its held twin, each netting and each part.
 */
export const settingFunctionsOf = (installation: Installation): ReadonlyArray<JudgeFunction> =>
	functionsNamedBy(
		installation,
		(i) =>
			i.kind === "ruleJudge" ||
			i.kind === "ruleCapture" ||
			i.kind === "heldCapture" ||
			i.kind === "ruleNetting" ||
			i.kind === "ruleJudgePart"
	)

/** Each capture of the installation's and each holder's twin (identity.ruleCapture, heldCapture). */
export const captureFunctionsOf = (installation: Installation): ReadonlyArray<JudgeFunction> =>
	functionsNamedBy(installation, (i) => i.kind === "ruleCapture" || i.kind === "heldCapture")

/** The judge's own function (identity.ruleJudge), which its arm's deferred trigger runs. */
const judgeOf = (installation: Installation): JudgeFunction =>
	defined(
		Arr.head(functionsNamedBy(installation, (i) => i.kind === "ruleJudge")).pipe(
			Option.getOrUndefined
		),
		"the judge"
	)

/** The rule judge's marker `installation` creates (sql/ast.ts CreateJudgeMarker), printed: its one table. */
export const markerOf = (installation: Installation): string => {
	const [marker, ...more] = Arr.flatMap(installation.statements, (s) =>
		s.kind === "createJudgeMarker" ? [printObjectName(s.table)] : []
	)
	assert.ok(
		marker !== undefined && more.length === 0,
		"the installation creates the rule judge's one marker"
	)
	return marker
}

/**
 * The rule judge's transaction-local settings `installation` names (physical/ddl/rules.ts JudgeSettings): the call of
 * its prefix function, printed, and the suffix of every setting a function of the judge's sets, each a `set_config` of
 * `<prefix call> || '<suffix>'`, in their order, each once.
 */
interface JudgeSettings {
	readonly prefix: string
	readonly secret: string
	readonly suffixes: ReadonlyArray<string>
}

/** The variable each function of the judge's reads its prefix into (physical/ddl/rules.ts settingVariables). */
const prefixVariable = "__prefix"

/** The rule judge's secret `installation` creates (identity.judgeSecret, physical/ddl/rules.ts addJudgeSecret). */
const secretOf = (installation: Installation) => {
	const named = identifierOf(identity.judgeSecret())
	return defined(
		Arr.findFirst(installation.statements, (s) =>
			s.kind === "createSecret" && s.table.name === named ? Option.some(s.table) : Option.none()
		).pipe(Option.getOrUndefined),
		"the rule judge's secret"
	)
}

/**
 * Each setting of the judge's `body` sets, at any depth: each `set_config` of `__prefix || '<suffix>'`, the prefix the
 * function read into its variable (physical/ddl/rules.ts settingName), by its suffix, with the value it sets.
 */
const settingsSetIn = (
	body: ReadonlyArray<PlStatement>
): ReadonlyArray<{ readonly suffix: string; readonly value: Expr }> => {
	const set: Array<{ readonly suffix: string; readonly value: Expr }> = []
	for (const st of statementsIn(body)) {
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === "set_config") {
					const [name, value] = x.args
					const suffix = name === undefined ? undefined : settingSuffixOf(name)
					if (suffix !== undefined && value !== undefined) {
						set.push({ suffix, value })
					}
				}
				return x
			}
		}).plStatement(st)
	}
	return set
}

/**
 * Whether `e` is the judge's prefix: its variable (physical/ddl/rules.ts prefixRead), or the prefix a netting computes
 * off the secret's row it reads (rules.ts prefixAt), `'grizzle.j' || encode(...)`.
 */
const isPrefix = (e: Expr): boolean =>
	(e.kind === "plVar" && e.name === prefixVariable) ||
	(e.kind === "binary" &&
		e.op === "||" &&
		e.left.kind === "literal" &&
		e.left.value.kind === "text" &&
		e.left.value.value === "grizzle.j")

/**
 * The suffix a name of the judge's settings spells after the prefix (physical/ddl/rules.ts settingName, capturedName):
 * `<prefix> || '<suffix>'`, or a capture's rows, `<prefix> || '<stem>' || <its number>::text`, by its stem.
 */
export const settingSuffixOf = (name: Expr): string | undefined => {
	const named =
		name.kind === "binary" && name.op === "||" && name.right.kind === "cast" ? name.left : name
	return named.kind === "binary" &&
		named.op === "||" &&
		isPrefix(named.left) &&
		named.right.kind === "literal" &&
		named.right.value.kind === "text"
		? named.right.value.value
		: undefined
}

/**
 * Whether `name` is a name the judge's clearing composes from a walked tag's value (physical/ddl/rules.ts
 * capturesCleared): a chain of `||` that starts with the prefix its statement computes off the secret's row, never the
 * prefix variable, holds a column of that statement's rows (the tag's value, a capture's number or a side's mark), and
 * spells no one suffix (`settingSuffixOf`), as it names a setting of every judged table the same text does. The
 * clearing sets back only a setting that holds a text, one another function of the judge's set.
 */
export const isClearedName = (name: Expr): boolean => {
	const parts = (e: Expr): ReadonlyArray<Expr> =>
		e.kind === "binary" && e.op === "||" && !isPrefix(e) ? [...parts(e.left), e.right] : [e]
	const [first, ...rest] = parts(name)
	const column = (e: Expr): boolean => e.kind === "column" || (e.kind === "cast" && column(e.expr))
	return (
		settingSuffixOf(name) === undefined &&
		first !== undefined &&
		first.kind !== "plVar" &&
		isPrefix(first) &&
		Arr.some(rest, column)
	)
}

export const judgeSettingsOf = (installation: Installation): JudgeSettings => ({
	prefix: `(SELECT 'grizzle.j' || pg_catalog.encode(pg_catalog.substring(r.${quoteIdent(secretColumn)}, 1, 16), 'hex') FROM ${printObjectName(secretOf(installation))} AS r WHERE r.ctid = '(0,1)')`,
	secret: printObjectName(secretOf(installation)),
	suffixes: Arr.dedupe(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createFunction" && s.language === "plpgsql"
				? Arr.map(settingsSetIn(s.body.body), (set) => set.suffix)
				: []
		)
	)
})

/**
 * The rule judge's settings the session's transaction holds a value in (`judgeSettingsOf`), each by its suffix with
 * its text: none where no capture set one since the judge last ran, as each transaction ends and each judge's run
 * leaves every setting it read empty. Read by the installation's owner, who alone may call the prefix.
 */
export const settingsHeld = (session: RawSession, settings: JudgeSettings) =>
	Effect.map(
		Arr.isReadonlyArrayNonEmpty(settings.suffixes)
			? session.values(
					`SELECT r.s, pg_catalog.current_setting(${settings.prefix} || r.s, true) FROM (${heldNames(settings)}) AS r (s) WHERE COALESCE(pg_catalog.current_setting(${settings.prefix} || r.s, true), '') <> '' ORDER BY r.s`,
					[]
				)
			: Effect.succeed([]),
		(rows) => Arr.map(rows, (row) => ({ suffix: String(row[0]), value: String(row[1]) }))
	)

/**
 * The suffixes of every setting the judge's functions may set, as a query of one column (`settingsHeld`): each fixed
 * suffix, and each captured side's stem (physical/ddl/rules.ts judgeSuffixes `captured`, `_d<tag>_<side>_`) ended by
 * each capture's number, from 1 to its table's count (`_c<tag>`), as the transaction holds it.
 */
const heldNames = (settings: JudgeSettings): string => {
	const stems = Arr.flatMap(settings.suffixes, (suffix) => {
		const tag = sideTag.exec(suffix)?.[1]
		return tag === undefined ? [] : [{ stem: suffix, count: `_c${tag}` }]
	})
	const fixed = Arr.filter(settings.suffixes, (suffix) => !sideTag.test(suffix))
	return Arr.join(
		[
			`SELECT pg_catalog.unnest(ARRAY[${Arr.join(
				Arr.map(fixed, (suffix) => `'${suffix}'`),
				", "
			)}]::text[])`,
			...Arr.map(
				stems,
				({ stem, count }) =>
					`SELECT '${stem}' || k::text FROM pg_catalog.generate_series(1, COALESCE(NULLIF(pg_catalog.current_setting(${settings.prefix} || '${count}', true), ''), '0')::int4) AS g (k)`
			)
		],
		" UNION ALL "
	)
}

/**
 * The judge and each of its nettings, parts and blocks, each a function of its own, named by its identity (core
 * identity.ts ruleJudge, ruleNetting, ruleJudgePart, ruleJudgeBlock): the judge runs a netting and a part where the
 * transaction wrote one of their deltas, a block where a selection it takes holds a row, and every statement that tests
 * a rule stands in a block.
 */
export const judgeFunctionsOf = (installation: Installation): ReadonlyArray<JudgeFunction> =>
	functionsNamedBy(installation, (i) => Arr.contains(judgeKinds, i.kind))

/** The kinds of identity a function of the judge's is named by (`judgeFunctionsOf`). */
const judgeKinds: ReadonlyArray<IdentityKind> = [
	"ruleJudge",
	"ruleNetting",
	"ruleJudgePart",
	"ruleJudgeBlock"
]

/**
 * The statements `s` holds, each body's in its order: an IF's branches' and its ELSE's, a CASE's WHENs', a loop's, a
 * whenFound's and a wholeReads' (sql/ast.ts PlStatement); none of a statement that holds none.
 */
const childStatementsOf = (s: PlStatement): ReadonlyArray<PlStatement> => {
	switch (s.kind) {
		case "if":
			return [...Arr.flatMap(s.branches, (b) => b.body), ...s.else]
		case "case":
			return Arr.flatMap(s.whens, (w) => w.body)
		case "forQuery":
		case "forRange":
		case "whenFound":
		case "wholeReads":
			return s.body
		case "assign":
		case "perform":
		case "raise":
		case "return":
		case "modify":
		case "returnQuery":
		case "into":
		case "setConstraints":
		case "deleteEach":
			return []
	}
}

/** Every statement of `body` at any depth, each before the statements it holds (`childStatementsOf`). */
const statementsIn = (body: ReadonlyArray<PlStatement>): ReadonlyArray<PlStatement> =>
	Arr.flatMap(body, (s) => [s, ...statementsIn(childStatementsOf(s))])

/**
 * The tag a judged table's side's captured rows name (physical/ddl/rules.ts judgeSuffixes `captured`): the stem
 * `_d<tag>_<side>_`, which each capture's number ends.
 */
const sideTag = regex("^_d(\\d+)_[ar]_$")

/** The integer literals of `e`, at any depth. */
const intsIn = (e: Expr): ReadonlyArray<bigint> => {
	const ints: Array<bigint> = []
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "literal" && x.value.kind === "int") {
				ints.push(x.value.value)
			}
			return x
		}
	}).expr(e)
	return ints
}

/**
 * What each capture trigger of `installation` compiles as it fires (physical/ddl/rules.ts addCapture): its event, the
 * function it runs, how many transition triggers run that function (PL/pgSQL compiles a trigger function once for each
 * trigger that runs it), the IFs of its body decided by the event alone, each a test of TG_OP: statements a firing
 * compiles and never runs; and the side settings it sets of a table other than its own, the one whose tag it appends
 * to the tags' setting (`foreign`), each of which would carry another table's rows into this table's judging.
 */
export const captureFiringsOf = (
	installation: Installation
): ReadonlyArray<{
	readonly event: TransitionEvent
	readonly runs: string
	readonly triggers: number
	readonly eventTests: number
	readonly foreign: ReadonlyArray<string>
}> => {
	const triggers = Arr.flatMap(installation.statements, (s) =>
		s.kind === "createTransitionTrigger" ? [s] : []
	)
	const captures = functionsNamedBy(installation, (i) => i.kind === "ruleCapture")
	const bodyOf = (runs: string) =>
		defined(
			Arr.findFirst(captures, (f) => printObjectName(f.created.name) === runs).pipe(
				Option.getOrUndefined
			),
			`the capture ${runs} a transition trigger runs`
		).created.body.body
	return Arr.map(triggers, (t) => {
		const runs = printObjectName(t.function)
		const set = settingsSetIn(bodyOf(runs))
		const own = Arr.flatMap(set, (x) => (x.suffix === "_tags" ? intsIn(x.value) : []))
		return {
			foreign: Arr.flatMap(set, (x) => {
				const tag = sideTag.exec(x.suffix)
				return tag !== null && !Arr.contains(own, BigInt(tag[1])) ? [x.suffix] : []
			}),
			event: t.event,
			runs,
			triggers: Arr.filter(triggers, (u) => printObjectName(u.function) === runs).length,
			eventTests: Arr.filter(
				statementsIn(bodyOf(runs)),
				(st) => st.kind === "if" && Arr.some(st.branches, (b) => testsEvent(b.condition))
			).length
		}
	})
}

/** Whether `e` reads TG_OP, the event that fired its trigger. */
const testsEvent = (e: Expr): boolean => {
	let reads = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			reads ||= x.kind === "plSpecial" && x.name === "TG_OP"
			return x
		}
	}).expr(e)
	return reads
}

/**
 * The judge's loops over its tags and over its parts (physical/ddl/rules.ts judgeNames `tag`, `part`), at any depth of
 * its body: each a dispatch PL/pgSQL compiles with the judge and plans a comparison of at a session's first COMMIT.
 */
export const judgeDispatchesOf = (
	installation: Installation
): { readonly tags: number; readonly parts: number } => {
	const loops = Arr.flatMap(statementsIn(judgeOf(installation).created.body.body), (s) =>
		s.kind === "forQuery" ? [s.variables[0]] : []
	)
	return {
		tags: Arr.filter(loops, (v) => v === "__tag").length,
		parts: Arr.filter(loops, (v) => v === "__part").length
	}
}

/** The variables `s` itself sets: an assignment's target, an INTO's or a FOR's variables. */
const setBy = (s: PlStatement): ReadonlyArray<string> => {
	switch (s.kind) {
		case "assign":
			return [s.target]
		case "into":
			return s.into
		case "forQuery":
			return s.variables
		case "forRange":
			return [s.variable]
		case "deleteEach":
			return [`${s.cursor}_row`]
		case "if":
		case "case":
		case "whenFound":
		case "wholeReads":
		case "perform":
		case "raise":
		case "return":
		case "modify":
		case "returnQuery":
		case "setConstraints":
			return []
	}
}

/** Whether `body` sets `variable`, at any depth (`statementsIn`, `setBy`). */
const sets = (body: ReadonlyArray<PlStatement>, variable: string): boolean =>
	Arr.some(statementsIn(body), (s) => Arr.contains(setBy(s), variable))

/**
 * A delta of a table the judge holds (physical/ddl/deltas.ts deltaOf): its name, and the attributes of its row type, a
 * side of news's count among them.
 */
interface JudgedDelta {
	readonly name: string
	readonly columns: ReadonlyArray<string>
}

/**
 * The deltas `body` sets, at any depth (`statementsIn`): each variable a `set_config` of one of its assignments appends
 * to its setting that is a delta, one `deltas` holds a row type of (physical/ddl/rules.ts logged).
 */
const loggedDeltas = (
	body: ReadonlyArray<PlStatement>,
	deltas: DeltaRowTypes
): ReadonlyArray<string> =>
	Arr.flatMap(statementsIn(body), (s): ReadonlyArray<string> => {
		if (s.kind !== "assign") {
			return []
		}
		const appended: Array<string> = []
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === "set_config") {
					new Transform({
						...identityHooks,
						expr: (y) => {
							if (y.kind === "plVar" && deltas.has(y.name)) {
								appended.push(y.name)
							}
							return y
						}
					}).expr(x)
				}
				return x
			}
		}).plStatement(s)
		return appended
	})

/** Each delta's row type's attributes, by the delta's name (physical/ddl/deltas.ts deltaRowTypeCreate). */
type DeltaRowTypes = ReadonlyMap<string, ReadonlyArray<string>>

/** The row types of `installation`'s deltas (`DeltaRowTypes`). */
export const deltaRowTypesOf = (installation: Installation): DeltaRowTypes =>
	new Map(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createRowType"
				? [[s.name.name, Arr.map(s.attributes, (a) => a.name)] as const]
				: []
		)
	)

/**
 * The deltas `relation`'s capture logs (physical/ddl/rules.ts addCapture), each once, in the order its body logs them,
 * each with its row type's attributes; none where no capture of it stands.
 */
export const capturedDeltasOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<JudgedDelta> => {
	const attributes = deltaRowTypesOf(installation)
	const captures = new Set<string>(
		Arr.map(transitionEvents, (event) => identifierOf(identity.ruleCapture(relation, event)))
	)
	return Arr.map(
		Arr.dedupe(
			Arr.flatMap(
				functionsNamedBy(
					installation,
					(i) => i.kind === "ruleCapture" && captures.has(identifierOf(i))
				),
				(f) => loggedDeltas(f.created.body.body, attributes)
			)
		),
		(name) => ({ name, columns: defined(attributes.get(name), `the row type of delta ${name}`) })
	)
}

/**
 * The delta of `relation`'s side `side` as the installation declares it (physical/ddl/deltas.ts deltaOf): the one
 * ruleDelta identity it minted of the relation and the side's stem (core/identity.ts isRuleDeltaOf), with its row
 * type's attributes, which hold news's count exactly on the side of news (deltas.ts countColumn); none where the judge
 * holds no delta of that side, as a closed relation's olds. Read off the declaration, never off the captures: olds that
 * nets from news's weights is filled by its netting from news's captured rows, and no capture sets it (deltas.ts
 * capturedSides), so a reader of the sides a capture logs would find no olds of a table whose olds the judge holds and
 * reads.
 */
export const deltaOfSide = (
	installation: Installation,
	relation: string,
	side: ProbeSide
): Option.Option<JudgedDelta> => {
	/** Its identity's names, each once: an installation lists an identity as often as its compile minted it. */
	const declared = Arr.dedupe(
		Arr.flatMap(installation.identities, (i) =>
			isRuleDeltaOf(i, relation, deltaStem[side]) ? [identifierOf(i)] : []
		)
	)
	assert.ok(
		declared.length <= 1,
		`one delta of ${relation}'s ${deltaStem[side]} at most: ${Arr.join(declared, ", ")}`
	)
	return Option.map(Arr.head(declared), (name) => {
		const columns = defined(
			deltaRowTypesOf(installation).get(name),
			`the row type of delta ${name}`
		)
		assert.equal(
			Arr.contains(columns, countColumn),
			side === "added",
			`delta ${name} of ${relation}'s ${deltaStem[side]} counts its images exactly on the side of news`
		)
		return { name, columns }
	})
}

/** A RAISE of PL/pgSQL. */
type Raise = Extract<PlStatement, { readonly kind: "raise" }>

/** The rule `raise` raises under: its CONSTRAINT, the rule's trigger's name (physical/ddl/rules.ts raiseOf). */
const raisedRule = (raise: Raise): string =>
	defined(
		Arr.findFirst(raise.using, (o) =>
			o.option === "CONSTRAINT" && o.value.kind === "literal" && o.value.value.kind === "text"
				? Option.some(o.value.value.value)
				: Option.none()
		).pipe(Option.getOrUndefined),
		`the CONSTRAINT of a rule's raise, "${raise.message}"`
	)

/** A test of a rule: the query a whenFound (sql/build.ts) reads whole, and the rule its RAISE raises under where it returns a row. */
interface Found {
	readonly query: OperandSelect
	readonly alias: string
	readonly rule: string
}

/** The one statement `body` holds, none where it holds none or more. */
const alone = (body: ReadonlyArray<PlStatement>): PlStatement | undefined => {
	const [only, ...more] = body
	return more.length === 0 ? only : undefined
}

/** `s` as a test of a rule (`Found`), none where it is none: a whenFound whose one statement is a RAISE. */
const raisingFound = (s: PlStatement | undefined): Found | undefined => {
	const raise = s?.kind === "whenFound" ? alone(s.body) : undefined
	return s?.kind === "whenFound" && raise?.kind === "raise"
		? { query: s.query, alias: s.alias, rule: raisedRule(raise) }
		: undefined
}

/**
 * `s` as an IF of one EXISTS and no ELSE, its query and the statements it runs where the query holds a row (sql/build.ts
 * whenExists), none where it is none.
 */
const existsGuarded = (
	s: PlStatement | undefined
): { readonly query: OperandSelect; readonly body: ReadonlyArray<PlStatement> } | undefined => {
	const [branch, ...more] = s?.kind === "if" && s.else.length === 0 ? s.branches : []
	return branch !== undefined &&
		more.length === 0 &&
		branch.condition.kind === "exists" &&
		!branch.condition.not
		? { query: branch.condition.query, body: branch.body }
		: undefined
}

/**
 * The test a block of the judge's, `routine`, runs (physical/ddl/rules.ts probedBlocks, unitBlock): its one statement,
 * a whenFound of its rule's query that raises under the rule (`Found`), alone or under its guard's IF EXISTS (sql/build.ts
 * whenExists, analysis/theory/query.ts probeGuard), which runs it only where the guard's query holds a row. A block of
 * any other shape is refused.
 */
const blockTestOf = (
	routine: JudgeFunction
): { readonly test: Found; readonly guard: Option.Option<OperandSelect> } => {
	const only = alone(routine.created.body.body)
	const found = raisingFound(only)
	if (found !== undefined) {
		return { test: found, guard: Option.none() }
	}
	const guarded = existsGuarded(only)
	const test = guarded === undefined ? undefined : raisingFound(alone(guarded.body))
	return guarded !== undefined && test !== undefined
		? { test, guard: Option.some(guarded.query) }
		: assert.fail(
				`${routine.created.name.name}, a block of the judge's, runs one rule's test, alone or under its guard's IF EXISTS`
			)
}

/**
 * A test a table's row probes run of a rule its own row triggers hold (physical/ddl/rules.ts addRowProbes), in its block,
 * a function the installation names by its identity (identity.rowProbeBlock): `query`, which it reads whole, raising
 * under `rule` where it returns a row, as a judge's block does.
 */
interface RowProbeStatement {
	readonly routine: JudgeFunction
	readonly rule: string
	readonly query: OperandSelect
}

/**
 * The test a row probe's block, `routine`, runs (physical/ddl/rules.ts addRowProbes): its one statement, a whenFound of
 * its rule's query whose one statement raises under the rule (`Found`), or, over the rows a write adds, an IF of whether
 * the selection of news it reads stands that raises (physical/ddl/deltas.ts standing). A block of any other shape is
 * refused.
 */
const rowProbeTestOf = (routine: JudgeFunction): Found => {
	const only = alone(routine.created.body.body)
	const found = raisingFound(only)
	const inner = only?.kind === "whenFound" ? alone(only.body) : undefined
	const [branch, ...more] = inner?.kind === "if" && inner.else.length === 0 ? inner.branches : []
	const raise = branch === undefined || more.length > 0 ? undefined : alone(branch.body)
	if (found !== undefined) {
		return found
	}
	return only?.kind === "whenFound" && raise?.kind === "raise"
		? { query: only.query, alias: only.alias, rule: raisedRule(raise) }
		: assert.fail(
				`${routine.created.name.name}, a row probe's block, runs one rule's test, its raise alone or under the standing of its news`
			)
}

/** Every test a table's row probes run (`RowProbeStatement`), in their blocks' order. */
export const rowProbeStatementsOf = (
	installation: Installation
): ReadonlyArray<RowProbeStatement> =>
	Arr.map(
		functionsNamedBy(installation, (i) => i.kind === "rowProbeBlock"),
		(routine): RowProbeStatement => ({ routine, ...rowProbeTestOf(routine) })
	)

/**
 * The delta whose rows `source`, a FROM item of a statement of `routine`, reads, with its row type's attributes, none
 * where it reads none: `unnest(<variable>)` of an argument or a declaration of the routine whose type is an array of a
 * delta's row type (`rowTypes`), the delta's rows or a selection of them (physical/ddl/deltas.ts headed, unnested).
 */
const unnestedDelta = (
	rowTypes: DeltaRowTypes,
	routine: JudgeFunction,
	source: FromSource
): { readonly delta: string; readonly attributes: ReadonlyArray<string> } | undefined => {
	const call = source.kind === "function" ? source.call : undefined
	const [array, ...more] = call?.fn.kind === "builtin" && call.fn.name === "unnest" ? call.args : []
	const type =
		array?.kind === "plVar" && more.length === 0 ? routine.typed.get(array.name) : undefined
	const attributes = type?.kind === "named" && type.array ? rowTypes.get(type.name) : undefined
	return type?.kind === "named" && attributes !== undefined
		? { delta: type.name, attributes }
		: undefined
}

/**
 * A read of a delta's array a statement of `routine` makes (`unnestedDelta`): the FROM item that unnests one of its
 * arguments, the delta's rows or a selection of them, `unnest(<argument>) AS <alias>(c1, ..., cn)`; the delta, by its
 * name, and each column the item names, c<i>, the delta's i-th attribute.
 */
interface ArrayRead {
	readonly delta: string
	readonly columnOf: ReadonlyMap<string, string>
}

/** `source` as a read of a delta's array by `routine` (`ArrayRead`), the deltas' row types `rowTypes`, none where it reads none. */
export const arrayReadOf = (
	rowTypes: DeltaRowTypes,
	routine: JudgeFunction,
	source: FromSource
): ArrayRead | undefined => {
	const read = unnestedDelta(rowTypes, routine, source)
	return read === undefined || source.kind !== "function"
		? undefined
		: {
				delta: read.delta,
				columnOf: new Map(
					Arr.flatMap(functionColumnNames(source.columns), (c, at) => {
						const attribute = read.attributes[at]
						return attribute === undefined ? [] : [[c, attribute] as const]
					})
				)
			}
}

/** The tables a statement reads: its deltas, by name, and its stored tables, printed (`tablesReadBy`). */
interface TablesRead {
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
}

/**
 * The tables the statement `walk` visits reads, in the order its FROM items name them, at any depth, its subqueries'
 * among them: its deltas, each a delta whose array of `routine` a FROM unnests (`unnestedDelta`), and its stored tables,
 * every table a FROM names, printed as pg_locks' regclass reads them. A write's target is no FROM of it: an upkeep's
 * DELETE or INSERT reads its stored relation's table only where a FROM of it names the table.
 */
const tablesReadBy = (
	walk: (transform: Transform) => unknown,
	rowTypes: DeltaRowTypes,
	routine: JudgeFunction
): TablesRead => {
	const deltas = new Set<string>()
	const stored = new Set<string>()
	walk(
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				const table = tableOfSource(source)
				if (table !== undefined) {
					stored.add(printObjectName(table))
				}
				const delta = unnestedDelta(rowTypes, routine, source)
				if (delta !== undefined) {
					deltas.add(delta.delta)
				}
				return source
			}
		})
	)
	return { deltas, stored }
}

/**
 * What a statement of an upkeep runs (physical/ddl/rules.ts partCall, `upkeepWriteOf`): a removal's gathering of the
 * rows of S it removes (`delete`, the query of those rows, which its INTO keeps and its deleter is handed), the call of
 * S's deleter over them (`deleter`, physical/ddl/tid-delete.ts, each row deleted where its cursor stands), or an
 * INSERT (`insert`, the statement itself or the one CTE of a measured write's WITH, rules.ts measuredWrite).
 */
export type UpkeepWrite =
	| { readonly kind: "delete"; readonly rows: OperandSelect }
	| { readonly kind: "insert"; readonly insert: Insert }

/** A statement of an upkeep's body that sets variables from a query (rules.ts removing, measuredWrite). */
type Into = Extract<PlStatement, { readonly kind: "into" }>

/**
 * What the judge runs of an upkeep's body for what it writes (`judgeRun`): an addition, an INSERT run for its effect
 * alone (`modify`) or measured, an INTO of its WITH's one INSERT CTE (`into`); or a removal (`removal`), its gathering of
 * the rows it removes into its arrays (`gather`, the INTO that sets the array its deletion reads) and the PERFORM of
 * S's deleter over them (`deleted`), one run, so its deletion never stands apart from the gathering whose array it reads. Its measure's
 * bookkeeping (rules.ts derivedCounted: the sum over the gathered rows, the running total's assignments and its
 * refusal's IF) and the judge's read of its prefix write no row and are no run.
 */
type UpkeepRun =
	| Extract<PlStatement, { readonly kind: "modify" }>
	| Into
	| {
			readonly kind: "removal"
			readonly gather: Into
			readonly deleted: Extract<PlStatement, { readonly kind: "perform" }>
	  }

/**
 * The part of a stored relation's upkeep the function named by `named`, an identity of one of its functions, runs
 * (identity.storedUpkeep): the part its second member names, one of upkeepParts' others, or else a unit form's one
 * part, whose members name the relation and the selections it takes alone.
 */
const upkeepPartOf = (named: Identity<IdentityKind>): UpkeepPart =>
	Arr.findFirst(upkeepParts, (p) => p !== "units" && p === named.parts[1]).pipe(
		Option.getOrElse((): UpkeepPart => "units")
	)

/**
 * The functions of stored relation `relation`'s upkeep, in their parts' order (upkeepParts), its deleter's but
 * (physical/ddl/tid-delete.ts, which a part's PERFORM calls, a run of that part): each named by its relation's
 * conversion, its part and the selections it takes (identity.storedUpkeep), found among the identities the installation
 * minted.
 */
export const upkeepFunctionsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<JudgeFunction> =>
	Arr.flatMap(
		Arr.filter(upkeepParts, (part) => part !== "deleted"),
		(part) =>
			functionsNamedBy(
				installation,
				(i) =>
					i.kind === "storedUpkeep" &&
					i.parts[0] === conversionOf(relation) &&
					upkeepPartOf(i) === part
			)
	)

/** The variables `s` reads (PL/pgSQL variables, plVar), each once. */
const variablesRead = (s: PlStatement): ReadonlySet<string> => {
	const read = new Set<string>()
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "plVar") {
				read.add(x.name)
			}
			return x
		}
	}).plStatement(s)
	return read
}

/**
 * The runs of the upkeep function `routine`'s body (`UpkeepRun`), in its order: each addition, a modify or an INTO of a
 * WITH's INSERT; and each removal, the PERFORM of S's deleter with the INTO before it that sets the array it reads, its
 * gathering (rules.ts removing), whatever bookkeeping stands between them. Every other INTO (the prefix read of the
 * judge's secret, rules.ts prefixRead; the sum over the gathered rows' bytes), each assignment and each IF are its
 * measure's bookkeeping and no run. A PERFORM no INTO before it sets the array of, and a statement of any other kind,
 * are none an upkeep runs.
 */
const upkeepRunsIn = (routine: JudgeFunction): ReadonlyArray<UpkeepRun> => {
	const name = routine.created.name.name
	const runs: Array<UpkeepRun> = []
	const intos: Array<Into> = []
	for (const s of routine.created.body.body) {
		switch (s.kind) {
			case "modify":
				runs.push(s)
				break
			case "into":
				if (s.statement.with.kind === "ctes") {
					runs.push(s)
				} else {
					intos.push(s)
				}
				break
			case "perform": {
				const read = variablesRead(s)
				const gather = Arr.findLast(intos, (i) => Arr.some(i.into, (v) => read.has(v))).pipe(
					Option.getOrUndefined
				)
				if (gather === undefined) {
					return assert.fail(`${name}: a PERFORM of a deleter no INTO before it sets the array of`)
				}
				runs.push({ kind: "removal", gather, deleted: s })
				break
			}
			case "if":
			case "assign":
				break
			case "forQuery":
			case "forRange":
			case "whenFound":
			case "wholeReads":
			case "case":
			case "raise":
			case "return":
			case "returnQuery":
			case "setConstraints":
			case "deleteEach":
				return assert.fail(`${name}, an upkeep's function, runs its writes and their measure alone, not a ${s.kind}`)
		}
	}
	return runs
}

/** The runs of the upkeep of stored relation `relation` (`upkeepFunctionsOf`), each with its block's function. */
const upkeepRunsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<{ readonly routine: JudgeFunction; readonly run: UpkeepRun }> =>
	Arr.flatMap(upkeepFunctionsOf(installation, relation), (routine) =>
		Arr.map(upkeepRunsIn(routine), (run) => ({ routine, run }))
	)

/**
 * What `run` writes (`UpkeepWrite`): a modify's INSERT; an INTO's measured INSERT, the one CTE of its WITH; a
 * removal's rows, its gathering's query of them (rules.ts removing), which its deleter deletes.
 */
export const upkeepWriteOf = (run: UpkeepRun): UpkeepWrite => {
	switch (run.kind) {
		case "modify":
			return run.statement.kind === "insert"
				? { kind: "insert", insert: run.statement }
				: assert.fail(`an upkeep's write by INSERT, not a ${run.statement.kind}`)
		case "into": {
			const [taken, ...more] = ctesOfWith(run.statement.with)
			return taken?.query.kind === "insert" && more.length === 0
				? { kind: "insert", insert: taken.query }
				: assert.fail(`the measured INSERT ${run.into[0]} sums, its INTO's one CTE`)
		}
		case "removal": {
			const statement = run.gather.statement
			return statement.kind === "select"
				? { kind: "delete", rows: statement }
				: assert.fail(`the rows a removal gathers into ${Arr.join(run.gather.into, ", ")}, a SELECT`)
		}
	}
}

/**
 * The reads of each statement of the upkeep of stored relation `relation` (`upkeepRunsOf`), each as the query of the
 * rows its write reads (`upkeepWriteOf`): a DELETE's, the query of its USING, whose rows it reads the table at by their
 * ids alone; an INSERT's, the query its rows come from. An upkeep writes by DELETE and INSERT alone.
 */
export const upkeepReadsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<OperandSelect> =>
	Arr.flatMap(
		upkeepRunsOf(installation, relation),
		({ routine, run }): ReadonlyArray<OperandSelect> => {
			const m = upkeepWriteOf(run)
			switch (m.kind) {
				case "delete":
					return [m.rows]
				case "insert":
					return m.insert.source.kind === "query"
						? [m.insert.source.query]
						: assert.fail(`${routine.created.name.name}, an upkeep's INSERT of a query's rows`)
			}
		}
	)

/**
 * A query whose rows a rule breaks by, a judged statement's or a rule's check over every row (deploy/snapshot
 * violation.ts lawChecks), as a test of the state: whether it returns a row, `SELECT EXISTS (<query>)`.
 */
export const foundQueryOf = (query: OperandSelect): string =>
	printPlannedQuery({ kind: "expr", expr: exists(writtenSublink, () => query) })

/**
 * A test of a rule the judge runs in its block, `routine` (`blockTestOf`): `query`, the rule's query, which it reads
 * whole, raising under `rule` where it returns a row; its guard, where one stands over it (`GuardStatement`); and the
 * tables it reads.
 */
export interface RuleStatement {
	readonly kind: "rule"
	readonly routine: JudgeFunction
	readonly rule: string
	readonly query: OperandSelect
	readonly alias: string
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
	readonly guard: Option.Option<GuardStatement>
}

/**
 * The guard of a test of rule `rule` in its block, `routine` (analysis/theory/query.ts probeGuard): `query`, whose IF
 * EXISTS the block tests, running the rule's test only where it holds a row (sql/build.ts whenExists), read to its first
 * row, with the tables it reads.
 */
interface GuardStatement {
	readonly kind: "guard"
	readonly routine: JudgeFunction
	readonly rule: string
	readonly query: OperandSelect
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
}

/**
 * A statement of a stored relation's upkeep (physical/ddl/rules.ts partCall, `UpkeepRun`), `relation` the stored
 * relation whose table it writes: its removal of the rows the relation's definition no longer derives at the units
 * the transaction wrote, or its INSERT of those it newly derives there, with the tables it reads, and `writes`, the
 * deltas its stored table's capture logs where a rule or an upkeep reads the relation (`capturedDeltasOf`), which the
 * upkeep's writes fill inside the judge, before every statement over them runs.
 */
interface UpkeepStatement {
	readonly kind: "upkeep"
	readonly routine: JudgeFunction
	readonly relation: string
	readonly run: UpkeepRun
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
	readonly writes: ReadonlySet<string>
}

/**
 * A statement the judge runs over the transaction's deltas, where a selection it reads holds a row: a rule's test
 * (`RuleStatement`), or a stored relation's upkeep's write (`UpkeepStatement`), each beside the deltas it reads, by name,
 * each the delta of an argument of its block it unnests, and the stored tables it reads, printed.
 */
export type JudgeStatement = RuleStatement | UpkeepStatement

/**
 * A statement a run of the judge's explains (`judgeRun`): one of its statements over the deltas, a rule's guard, or a
 * producer's claim of a delta its blocks read (`ProducerStatement`).
 */
export type JudgeRunStatement = JudgeStatement | GuardStatement | ProducerStatement

/**
 * Every test of a rule the judge's blocks run (`RuleStatement`), in their blocks' order, each with its guard and the
 * tables each reads: phase B's statements, for a property of a rule's statements, its rule or its query.
 */
export const judgedStatementsOf = (installation: Installation): ReadonlyArray<RuleStatement> => {
	const rowTypes = deltaRowTypesOf(installation)
	return Arr.map(
		functionsNamedBy(installation, (i) => i.kind === "ruleJudgeBlock"),
		(routine): RuleStatement => {
			const { test, guard } = blockTestOf(routine)
			const read = (query: OperandSelect) => tablesReadBy((t) => t.select(query), rowTypes, routine)
			return {
				kind: "rule",
				routine,
				rule: test.rule,
				query: test.query,
				alias: test.alias,
				...read(test.query),
				guard: Option.map(guard, (query): GuardStatement => ({
					kind: "guard",
					routine,
					rule: test.rule,
					query,
					...read(query)
				}))
			}
		}
	)
}

/**
 * Every statement of every stored relation's upkeep (analysis/theory/unit.ts StoredUpkeep), each relation's in its
 * functions' order (`upkeepRunsOf`), its DELETE before its INSERT, the relations in the theory's order, each after every
 * stored relation it reads, as phase A runs them stratum by stratum (physical/ddl/rules.ts addRules), each with the
 * deltas and stored tables it reads and the deltas its stored table's capture logs.
 */
const upkeepJudgeStatementsOf = (installation: Installation): ReadonlyArray<UpkeepStatement> => {
	const rowTypes = deltaRowTypesOf(installation)
	return Arr.flatMap(installation.laws.theory.upkeeps, (upkeep) => {
		const statements = upkeepRunsOf(installation, upkeep.relation)
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(statements),
			`the upkeep of stored relation ${upkeep.relation}, its DELETE and its INSERT`
		)
		const writes = new Set(Arr.map(capturedDeltasOf(installation, upkeep.relation), (d) => d.name))
		return Arr.map(statements, ({ routine, run }): UpkeepStatement => ({
			kind: "upkeep",
			routine,
			relation: upkeep.relation,
			run,
			...tablesReadBy((t) => runWalked(run, t), rowTypes, routine),
			writes
		}))
	})
}

/**
 * Every statement the judge runs over the transaction's deltas (`JudgeStatement`), in the order it runs them: phase A's,
 * every stored relation's upkeep (`upkeepJudgeStatementsOf`), then phase B's, every rule's (`judgedStatementsOf`). The one
 * way a property picks the statements over a delta, a rule's and an upkeep's alike.
 */
export const judgeStatementsOf = (installation: Installation): ReadonlyArray<JudgeStatement> => [
	...upkeepJudgeStatementsOf(installation),
	...judgedStatementsOf(installation)
]

/** The deltas a statement of the judge fills as it runs: an upkeep's `writes`; a rule's test writes nothing. */
export const filledBy = (statement: JudgeStatement): ReadonlySet<string> => {
	switch (statement.kind) {
		case "rule":
			return new Set()
		case "upkeep":
			return statement.writes
	}
}

/**
 * A statement of the judge explained as the judge runs it (`judgeRun`): the statement and the plan PostgreSQL ran it by
 * (`planOf`).
 */
export interface JudgePlan<S extends JudgeRunStatement> {
	readonly statement: S
	readonly plan: PlanNode
}

/** What every measurement of the judge's statements explains: ANALYZE, BUFFERS, TIMING OFF and SETTINGS. */
const judgeExplain: ExplainOptions = { serialize: { kind: "off" }, wal: false, verbose: false }

/**
 * One EXPLAIN ANALYZE of `sql` over `params` by the plan the judge runs it by, its generic plan (explain.ts
 * explainServerStatement, PREPARE and EXPLAIN EXECUTE under genericPlans): PL/pgSQL plans each statement of the judge's
 * once, its variables parameters, under the force_generic_plan every session of grizzle's runs (physical/ddl/startup.ts
 * genericPlans), never at their values, where an EXPLAIN of `sql` with `params` bound would plan at them, folding each
 * as a constant. A plan PostgreSQL answers malformed is a defect.
 */
const explained = (
	values: Values,
	sql: string,
	params: ReadonlyArray<string>
): Effect.Effect<PlanNode, SqlError> =>
	explainServerStatement({ values }, sql, params, "generic", judgeExplain).pipe(
		Effect.catchTag("MalformedPlan", (malformed) => Effect.die(malformed)),
		Effect.map((e) => e.plan)
	)

/**
 * What the judge hands the planner of a statement (sql/bind.ts plannedOf): a rule's test, the SELECT its PERFORM plans,
 * `SELECT 1 FROM (<query>) AS "found"`, for all its rows (pl_exec.c exec_stmt_perform); a guard, the SELECT its IF
 * evaluates, `SELECT EXISTS (<query>)` (pl_exec.c exec_eval_expr); an upkeep's write; or an upkeep's INTO, its
 * statement without the INTO, a SELECT or a write.
 */
type PlannedQuery =
	| { readonly kind: "found"; readonly query: OperandSelect; readonly alias: string }
	| { readonly kind: "query"; readonly query: OperandSelect }
	| { readonly kind: "expr"; readonly expr: Expr }
	| { readonly kind: "statement"; readonly statement: SqlStatement }

/** `planned` with each name it reads walked by `transform`. */
const walkedBy = (planned: PlannedQuery, transform: Transform): PlannedQuery => {
	switch (planned.kind) {
		case "found":
			return { ...planned, query: transform.select(planned.query) }
		case "query":
			return { kind: planned.kind, query: transform.select(planned.query) }
		case "expr":
			return { kind: "expr", expr: transform.expr(planned.expr) }
		case "statement":
			return { kind: "statement", statement: transform.statement(planned.statement) }
	}
}

/** The text a session sends `planned` as. */
const printedPlan = (planned: PlannedQuery): string => {
	switch (planned.kind) {
		case "found":
		case "query":
		case "expr":
			return printPlannedQuery(planned)
		case "statement":
			return printStatement(planned.statement)
	}
}

/**
 * `statement` as the judge plans and runs it (`PlannedQuery`), and the variables it sets, which a statement after it in
 * its block reads, with the PL/pgSQL statement that sets them: an upkeep's INTO's.
 */
const plannedOf = (
	statement: JudgeRunStatement
): {
	readonly planned: PlannedQuery
	readonly sets: Option.Option<{
		readonly variables: ReadonlyArray<string>
		readonly by: PlStatement
	}>
} => {
	switch (statement.kind) {
		case "rule":
			return {
				planned: { kind: "found", query: statement.query, alias: statement.alias },
				sets: Option.none()
			}
		case "guard":
			return {
				planned: { kind: "expr", expr: exists(writtenSublink, () => statement.query) },
				sets: Option.none()
			}
		case "producer":
			return { planned: { kind: "query", query: statement.query }, sets: Option.none() }
		case "upkeep": {
			const run = statement.run
			switch (run.kind) {
				case "modify":
					return { planned: { kind: "statement", statement: run.statement }, sets: Option.none() }
				case "into": {
					const kept = run.statement
					return {
						planned:
							kept.kind === "select"
								? { kind: "query", query: kept }
								: { kind: "statement", statement: kept },
						sets: Option.some({ variables: run.into, by: run })
					}
				}
				case "removal":
					return {
						planned: { kind: "query", query: removalQuery(run) },
						sets: Option.some({ variables: run.gather.into, by: run.gather })
					}
			}
		}
	}
}

/** Each statement of `run` walked by `t`: a removal's gathering, then its deletion (`UpkeepRun`). */
const runWalked = (run: UpkeepRun, t: Transform): void => {
	if (run.kind === "removal") {
		t.plStatement(run.gather)
		t.plStatement(run.deleted)
		return
	}
	t.plStatement(run)
}

/**
 * A removal as one query the judge's run of it is (`UpkeepRun` `removal`): its deletion's PERFORM, the array of the rows
 * its gathering sets, the INTO variable the PERFORM reads, read in place as the gathering's query of that one output, so the run
 * deletes the rows its gathering finds, whichever statements stand between them:
 *
 *   SELECT <deleter>((SELECT coalesce(array_agg(x.c1), '{}') FROM (<rows>) AS x))
 */
const removalQuery = (run: Extract<UpkeepRun, { readonly kind: "removal" }>): OperandSelect => {
	const gather = run.gather.statement
	const read = variablesRead(run.deleted)
	const at = defined(
		Arr.findFirstIndex(run.gather.into, (v) => read.has(v)).pipe(Option.getOrUndefined),
		"the array a removal gathers its rows into, which its deletion reads"
	)
	const gone = defined(run.gather.into[at], "the variable at its place")
	if (gather.kind !== "select" || gather.body.kind !== "core") {
		return assert.fail(`the gathering of ${gone}, a SELECT of one core`)
	}
	const body = gather.body
	const array = subquery(writtenSublink, () =>
		operandSelect({ ...body, targets: [defined(body.targets[at], `the output ${gone} is set from`)] })
	)
	const deleted = new Transform({
		...identityHooks,
		expr: (x) => (x.kind === "plVar" && x.name === gone ? array : x)
	}).plStatement(run.deleted)
	return deleted.kind === "perform"
		? operandSelect(deleted.query)
		: assert.fail(`the deletion of ${gone}, a PERFORM`)
}

/** A variable a statement reads, with its type in its routine, and the text of its value. */
interface Given {
	readonly name: string
	readonly type: TypeRef
	readonly text: string
}

/**
 * The Transform that reads each variable of `bound` from the placeholder of its place, `$<i>` of its type, the text a
 * session sends the values at in that order, and leaves every other name as it stands.
 */
const binding = (
	bound: ReadonlyArray<{ readonly name: string; readonly type: TypeRef }>
): Transform => {
	const placed = new Map(Arr.map(bound, (b, at) => [b.name, param(at + 1, b.type)] as const))
	return new Transform({
		...identityHooks,
		expr: (x) => (x.kind === "plVar" ? (placed.get(x.name) ?? x) : x)
	})
}

/**
 * The variables `walk` reads, each once, in the order it first reads them, each with its type in `routine`: what a
 * session binds the placeholders of a query of the routine's to, PostgreSQL requiring each placeholder it is sent to be
 * one the query reads.
 */
const readVariables = (
	walk: (transform: Transform) => unknown,
	routine: JudgeFunction
): ReadonlyArray<{ readonly name: string; readonly type: TypeRef }> => {
	const read = new Set<string>()
	walk(
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "plVar") {
					read.add(x.name)
				}
				return x
			}
		})
	)
	return Arr.map([...read], (name) => ({
		name,
		type: defined(routine.typed.get(name), `the type of ${name} in ${routine.created.name.name}`)
	}))
}

/** `planned`, a statement of `routine`, as a session sends it, each variable it reads given its value by `known`. */
const boundPlan = (
	planned: PlannedQuery,
	routine: JudgeFunction,
	known: ReadonlyMap<string, string>
): {
	readonly sql: string
	readonly params: ReadonlyArray<string>
	readonly given: ReadonlyArray<Given>
} => {
	const given = Arr.map(
		readVariables((t) => walkedBy(planned, t), routine),
		(b): Given => ({
			...b,
			text: defined(
				known.get(b.name),
				`${b.name}, which a statement of ${routine.created.name.name} reads, an argument of it or a variable a statement before it sets`
			)
		})
	)
	return {
		sql: printedPlan(walkedBy(planned, binding(given))),
		params: Arr.map(given, (g) => g.text),
		given
	}
}

/** The SQLSTATE an undone read of the judge's statements raises its values under (`undoneRead`): of a class PostgreSQL
 * raises none of. */
const undoneReadState = "ZJ001"

/**
 * The setting an undone read leaves its values in for the rest of the transaction (`undoneRead`): a JSON object, the
 * i-th value the text of its member f<i>.
 */
const undoneReadSetting = "grizzle.judge_read"

/** A dollar quote's tag `text` holds no quote of, so the quote it opens ends where its statement ends it alone. */
const dollarTagOutside = (text: string): string => {
	const tagged = (n: number): string => (n === 0 ? "gz_judge_read" : `gz_judge_read_${n}`)
	let n = 0
	while (Str.includes(`$${tagged(n)}$`)(text)) {
		n += 1
	}
	return tagged(n)
}

/**
 * The DO statement that runs `body`, statements of the function `created` of the judge's, in a block of `declare`, and
 * undoes them: the block ends by raising the values of the variables `read`, each as text, as one JSON object under
 * undoneReadState; the block around it catches that alone, so PostgreSQL rolls back the subtransaction the statements
 * ran in, the slot a walk made where none stood among them, and then sets the object (undoneReadSetting) for the
 * transaction. A NULL value is refused, as RAISE refuses a NULL option (pl_exec.c exec_stmt_raise). One statement, so it
 * undoes what it did on any session, a case's whose every statement is a savepoint of its own among them
 * (test/support/substrate/substrate.ts undoneAlone), whose release would end a savepoint of the harness's.
 */
const undoneRead = (
	created: PlFunction,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<PlStatement>,
	read: Arr.NonEmptyReadonlyArray<string>
): string => {
	const raised: PlStatement = {
		kind: "raise",
		message: "the judge's statements, read",
		using: [
			{ option: "ERRCODE", value: lit.text(undoneReadState, types.text) },
			{
				option: "DETAIL",
				value: cast(
					{
						kind: "rowJson",
						items: Arr.map(read, (name) => cast({ kind: "plVar", name }, types.text))
					},
					types.text
				)
			}
		]
	}
	const block = Str.trim(
		functionSource({ ...created, body: { declare, body: Arr.append(body, raised) } })
	)
	const tag = dollarTagOutside(block)
	return Arr.join(
		[
			`DO $${tag}$`,
			"DECLARE detail text;",
			"BEGIN",
			`${block};`,
			`EXCEPTION WHEN SQLSTATE '${undoneReadState}' THEN`,
			"GET STACKED DIAGNOSTICS detail = PG_EXCEPTION_DETAIL;",
			`PERFORM pg_catalog.set_config('${undoneReadSetting}', detail, true);`,
			"END",
			`$${tag}$`
		],
		"\n"
	)
}

/**
 * The values of the variables `read` the last undone read left (`undoneRead`), each as text: a value that is none is
 * refused, as no variable of the judge's it reads is NULL.
 */
const undoneValues = (
	values: Values,
	read: Arr.NonEmptyReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.map(
		values(
			`SELECT ${Arr.join(
				Arr.map(read, (_, at) => `r.j ->> 'f${at + 1}'`),
				", "
			)} FROM (SELECT pg_catalog.current_setting('${undoneReadSetting}')::pg_catalog.jsonb AS j) AS r`,
			[]
		),
		(rows) =>
			Arr.map(read, (name, at) => {
				const text = rows[0]?.[at]
				return typeof text === "string"
					? text
					: assert.fail(`${name}, an undone read's value, as text: ${String(text)}`)
			})
	)

/** `name`, a variable of a block of the judge's of type `type`, set to `text`, its value as text, read as its type. */
const givenIn = (name: string, type: TypeRef, text: string): PlStatement => ({
	kind: "assign",
	target: name,
	value: cast(lit.text(text, types.text), type)
})

/**
 * What the judge runs where it judges (physical/ddl/rules.ts judgeRun): the ELSE of its body's one IF, whose branch, its
 * firing nested inside a capture, judges nothing.
 */
const judgingOf = (judge: JudgeFunction): ReadonlyArray<PlStatement> => {
	const [run] = judge.created.body.body
	return run.kind === "if"
		? run.else
		: assert.fail("the judge's run, an IF of its firing nested inside a capture whose ELSE judges")
}

/**
 * The tags of the tables the transaction's captures wrote as the judge's first walk takes them, as text
 * (physical/ddl/rules.ts walked): its body's statements up to the walk's append of the tags it read to `__tags`, run
 * under the judge's advice and undone (`undoneRead`), so the harness reads the tags only as the judge reads them, and
 * the walk's clearing of the tags' setting is undone with it. The one IF among them, the judge's refusal of a reset arm
 * (rules.ts armedHeld), is left out: the harness reads the tags before any marker's trigger fires.
 */
const walkedOf = (values: Values, judge: JudgeFunction) =>
	Effect.gen(function* () {
		const body = judgingOf(judge)
		const read = defined(
			Arr.findFirstIndex(body, (s) => sets([s], judgeNames.walked)).pipe(Option.getOrUndefined),
			"the judge's first walk's read of the tags"
		)
		const appended = defined(
			Arr.findFirstIndex(body, (s, at) => at > read && sets([s], judgeNames.tags)).pipe(
				Option.getOrUndefined
			),
			"the judge's first walk's append of the tags it read"
		)
		const walk = Arr.filter(body.slice(0, appended + 1), (s) => s.kind !== "if")
		const tags = [judgeNames.tags] as const
		yield* values(routineAdviceHeld(judge.created.name), [])
		yield* values(undoneRead(judge.created, judge.created.body.declare, walk, tags), [])
		const [walkedTags] = yield* undoneValues(values, tags)
		return { tags: defined(walkedTags, "the walked tags") }
	})

/**
 * A function of the judge's that sets its blocks' arguments (physical/ddl/rules.ts addRules's nettings, partBody): a
 * netting, which claims and nets a table's deltas from the walked rows, or a part, which claims them off the row its
 * netting set and makes its selections.
 */
interface Producer {
	readonly kind: "netting" | "part"
	readonly routine: JudgeFunction
}

/** The judge's producers (`Producer`): each netting, then each part, each the function its identity names. */
const producersOf = (installation: Installation): ReadonlyArray<Producer> => [
	...Arr.map(
		functionsNamedBy(installation, (i) => i.kind === "ruleNetting"),
		(routine): Producer => ({ kind: "netting", routine })
	),
	...Arr.map(
		functionsNamedBy(installation, (i) => i.kind === "ruleJudgePart"),
		(routine): Producer => ({ kind: "part", routine })
	)
]

/** The walked tags the judge passes a part (`walkedOf`): the tags of the tables the transaction wrote, as text. */
interface Walked {
	readonly tags: string
}

/**
 * The block a producer's statements run in as the judge runs them (physical/ddl/rules.ts addRules's nettings,
 * partBody): its variables, its arguments' and declarations' and, for a part, the judge's own its dispatch sets; its
 * head, for a part, its argument given the tags the judge passes it (`walked`), the judge's walked tags given them too,
 * and the judge's dispatch over the walked tags (rules.ts markedDue, the FOR that marks each tag's parts due and runs
 * its table's netting where it sets its netted settings); and its body. A netting takes no argument: it reads the
 * transaction's settings.
 */
const producerBlock = (
	judge: JudgeFunction,
	walked: Walked,
	producer: Producer
): {
	readonly declared: ReadonlyArray<PlDeclaration>
	readonly head: ReadonlyArray<PlStatement>
	readonly body: ReadonlyArray<PlStatement>
} => {
	const created = producer.routine.created
	const own = [
		...Arr.map(created.params, (p) => ({ name: p.name, type: p.type })),
		...created.body.declare
	]
	/**
	 * The judge's statements before its walk that a part reads the effect of, where it judges (`judgingOf`): its read of
	 * its prefix and its draw of its run's mark into its run's setting (physical/ddl/rules.ts runDrawn), which a part
	 * reads into its run variable where it keeps a sealed unit's founded forms (partFoundings).
	 */
	const drawn =
		producer.kind === "part"
			? Arr.filter(
					judgingOf(judge),
					(s) =>
						(s.kind === "into" && Arr.contains(s.into, "__prefix")) ||
						(s.kind === "assign" && callsBuiltin(s, "gen_random_uuid"))
				)
			: []
	const dispatch =
		producer.kind === "part"
			? [
					defined(
						Arr.findFirst(judgingOf(judge), (s) =>
							s.kind === "forQuery" && Arr.contains(s.variables, judgeNames.tag)
								? Option.some(s)
								: Option.none()
						).pipe(Option.getOrUndefined),
						"the judge's dispatch over its first walk's tags"
					)
				]
			: []
	const declared = [
		...own,
		...(producer.kind === "part"
			? Arr.filter(judge.created.body.declare, (d) => !Arr.some(own, (o) => o.name === d.name))
			: [])
	]
	/** `name`, a variable of the block, set to `text` (`givenIn`). */
	const given = (name: string, text: string): PlStatement =>
		givenIn(
			name,
			defined(
				Arr.findFirst(declared, (d) =>
					d.name === name ? Option.some(d.type) : Option.none()
				).pipe(Option.getOrUndefined),
				`the type of ${name}`
			),
			text
		)
	return {
		declared,
		head:
			producer.kind === "part"
				? [
						given(judgeNames.tags, walked.tags),
						given(judgeNames.walked, walked.tags),
						given(judgeNames.due, "{}"),
						...drawn,
						...dispatch
					]
				: [],
		body: created.body.body
	}
}

/**
 * The values of `variables` as the statements `run` of a producer's block (`producerBlock`) leave them where the
 * transaction's settings hold what they hold now, as text: run after the block's head, in one block, under the producer's
 * advice, and undone (`undoneRead`).
 */
const valuesAfter = (
	values: Values,
	judge: JudgeFunction,
	walked: Walked,
	producer: Producer,
	run: ReadonlyArray<PlStatement>,
	variables: Arr.NonEmptyReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const block = producerBlock(judge, walked, producer)
		yield* values(routineAdviceHeld(producer.routine.created.name), [])
		yield* values(
			undoneRead(producer.routine.created, block.declared, [...block.head, ...run], variables),
			[]
		)
		return yield* undoneValues(values, variables)
	})

/**
 * The values of `variables`, each one `producer` sets, as it sets them where the transaction's settings hold what they
 * hold now, as text (`valuesAfter`): its body up to the last statement that sets one of them, a netting's claim of its
 * deltas, each netted where it is a side of news (physical/ddl/deltas.ts netted), or a part's claims off the
 * netted rows and its making of its selections (deltas.ts selectionsMade), never a call of a block: each the rows it
 * holds, the empty array where none stands.
 */
const producedValues = (
	values: Values,
	judge: JudgeFunction,
	walked: Walked,
	producer: Producer,
	variables: Arr.NonEmptyReadonlyArray<string>
) => {
	const body = producer.routine.created.body.body
	const last = defined(
		Arr.findLastIndex(body, (s) => Arr.some(variables, (v) => sets([s], v))).pipe(
			Option.getOrUndefined
		),
		`the statement of ${producer.routine.created.name.name} that sets ${Arr.join(variables, ", ")} last`
	)
	return valuesAfter(values, judge, walked, producer, body.slice(0, last + 1), variables)
}

/**
 * A statement of a producer the judge runs (`Producer`) that reads a stored table: an INTO of a SELECT, `at` its place in its body (each index of the IF branch it stands in, then its own), the
 * `order`-th producer of the installation's (`producersOf`), with the tables it reads.
 */
interface ProducerStatement {
	readonly kind: "producer"
	readonly producer: Producer["kind"]
	readonly order: number
	readonly routine: JudgeFunction
	readonly at: string
	readonly query: OperandSelect
	readonly stored: ReadonlySet<string>
}

/** The variable a producer's IF's condition is read into (`producerRun`), a name no block of the judge's declares. */
const conditionHolds = "__gz_condition_holds"

/**
 * Each producer statement of an installation (`ProducerStatement`), by its producer's order and its place, made once:
 * the one statement every run of the judge over the installation explains there, as a rule's test is the one its
 * caller's list holds, so two runs' plans pair by their statements.
 */
const producerStatements = new WeakMap<Installation, Map<string, ProducerStatement>>()

const producerStatementOf = (
	installation: Installation,
	key: string,
	make: () => ProducerStatement
): ProducerStatement => {
	const made = producerStatements.getOrInsertComputed(installation, () => new Map())
	return made.getOrInsertComputed(key, make)
}

/**
 * Each statement of `producer`, the `order`-th of the installation's, that reads a stored table, as the judge runs it
 * where the transaction's settings hold what they hold now (`ProducerStatement`), explained (EXPLAIN ANALYZE), each variable
 * it reads the value the producer's statements before it leave (`valuesAfter`), under the producer's advice: its body
 * before its first call of a block or its RETURN QUERY, walked as the producer runs it, an IF's branch the one whose
 * condition holds there, read as the IF reads it, or its ELSE. Every statement read this way that reads a stored table
 * is an INTO of a SELECT or an IF whose condition reads none: any other is refused, as one no measurement would explain.
 * The selections a part makes over a delta's array and the netting of a side read none, and the one INSERT a netting
 * sets its netted settings by reads none of them.
 */
const producerRun = (
	values: Values,
	installation: Installation,
	judge: JudgeFunction,
	walked: Walked,
	producer: Producer,
	order: number
): Effect.Effect<ReadonlyArray<JudgePlan<ProducerStatement>>, SqlError> => {
	const rowTypes = deltaRowTypesOf(installation)
	const routine = producer.routine
	const name = routine.created.name.name
	const storedBy = (walk: (t: Transform) => unknown): ReadonlySet<string> =>
		tablesReadBy(walk, rowTypes, routine).stored
	/** `planned`, bound to the values the statements `before` leave (`valuesAfter`). */
	const boundAfter = (before: ReadonlyArray<PlStatement>, planned: PlannedQuery) =>
		Effect.gen(function* () {
			const names = Arr.map(
				readVariables((t) => walkedBy(planned, t), routine),
				(r) => r.name
			)
			const texts = Arr.isReadonlyArrayNonEmpty(names)
				? yield* valuesAfter(values, judge, walked, producer, before, names)
				: []
			return boundPlan(planned, routine, new Map(Arr.zip(names, texts)))
		})
	/**
	 * Whether `condition` holds after the statements `before`, read in their block as the IF reads it, so a variable it
	 * reads may be NULL.
	 */
	const holdsAfter = (before: ReadonlyArray<PlStatement>, condition: Expr) =>
		Effect.gen(function* () {
			const block = producerBlock(judge, walked, producer)
			const read = [conditionHolds] as const
			yield* values(routineAdviceHeld(routine.created.name), [])
			yield* values(
				undoneRead(
					routine.created,
					[...block.declared, { name: conditionHolds, type: types.boolean }],
					[...block.head, ...before, { kind: "assign", target: conditionHolds, value: condition }],
					read
				),
				[]
			)
			const [holds] = yield* undoneValues(values, read)
			return holds === "true"
		})
	const walk = (
		prior: ReadonlyArray<PlStatement>,
		statements: ReadonlyArray<PlStatement>,
		place: ReadonlyArray<number>
	): Effect.Effect<ReadonlyArray<JudgePlan<ProducerStatement>>, SqlError> =>
		Effect.gen(function* () {
			const plans: Array<JudgePlan<ProducerStatement>> = []
			for (const [i, s] of statements.entries()) {
				const at = [...place, i]
				const before = [...prior, ...statements.slice(0, i)]
				const stored = storedBy((t) => t.plStatement(s))
				if (stored.size === 0) {
					continue
				}
				if (s.kind === "into" && s.statement.kind === "select") {
					const query = s.statement
					const planned: PlannedQuery = { kind: "query", query }
					const bound = yield* boundAfter(before, planned)
					yield* values(routineAdviceHeld(routine.created.name), [])
					const plan = yield* explained(values, bound.sql, bound.params)
					const place = Arr.join(Arr.map(at, String), ".")
					plans.push({
						statement: producerStatementOf(installation, `${order}:${place}`, () => ({
							kind: "producer",
							producer: producer.kind,
							order,
							routine,
							at: place,
							query,
							stored
						})),
						plan
					})
					continue
				}
				if (s.kind !== "if") {
					return assert.fail(
						`${name}'s statement ${Arr.join(Arr.map(at, String), ".")}, a ${s.kind}, reads ${Arr.join([...stored], ", ")} where no INTO of a SELECT or an IF's branch does`
					)
				}
				/** The branch the IF runs: the first whose condition holds, read as the IF reads it, else its ELSE. */
				let taken: { readonly body: ReadonlyArray<PlStatement>; readonly at: number } = {
					body: s.else,
					at: s.branches.length
				}
				for (const [b, branch] of s.branches.entries()) {
					assert.ok(
						storedBy((t) => t.expr(branch.condition)).size === 0,
						`${name}'s IF at ${Arr.join(Arr.map(at, String), ".")} reads no stored table in its condition`
					)
					if (yield* holdsAfter(before, branch.condition)) {
						taken = { body: branch.body, at: b }
						break
					}
				}
				for (const p of yield* walk(before, taken.body, [...at, taken.at])) {
					plans.push(p)
				}
			}
			return plans
		})
	const body = routine.created.body.body
	const end = Arr.findFirstIndex(body, (s) =>
		Arr.some(statementsIn([s]), (t) => t.kind === "perform" || t.kind === "returnQuery")
	).pipe(Option.getOrElse(() => body.length))
	return walk([], body.slice(0, end), [])
}

/**
 * The values the judge's blocks' arguments hold where the transaction's settings hold what they hold now, as text, each read
 * once by the producer that sets it (`producedValues`), the walk read once beside them, until `invalidate`: what a part
 * passes each block, read before anything runs the judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, whose claim empties
 * the judge's settings. A write that sets rows, an upkeep's, invalidates them.
 */
const logValues = (values: Values, installation: Installation) => {
	const judge = judgeOf(installation)
	const producers = producersOf(installation)
	let walked: Walked | undefined
	const read = new Map<string, string>()
	/** The producers whose values were read since the settings last changed, and those of them measured (`producerRuns`). */
	const produced = new Set<Producer>()
	const measured = new Set<Producer>()
	/** The producer that sets `variable`: the first whose body sets it, its netting where it is a delta's. */
	const producerOf = (variable: string): Producer =>
		defined(
			Arr.findFirst(producers, (p) => sets(p.routine.created.body.body, variable)).pipe(
				Option.getOrUndefined
			),
			`the netting or part that sets ${variable}`
		)
	return {
		valuesOf: (variables: ReadonlyArray<string>): Effect.Effect<ReadonlyArray<string>, SqlError> =>
			Effect.gen(function* () {
				const missing = Arr.filter(Arr.dedupe(variables), (v) => !read.has(v))
				if (Arr.isReadonlyArrayNonEmpty(missing)) {
					const w = walked ?? (yield* walkedOf(values, judge))
					walked = w
					const by = Arr.map(missing, (v) => ({ variable: v, producer: producerOf(v) }))
					for (const producer of producers) {
						const set = Arr.flatMap(by, (b) => (b.producer === producer ? [b.variable] : []))
						if (!Arr.isReadonlyArrayNonEmpty(set)) {
							continue
						}
						const got = yield* producedValues(values, judge, w, producer, set)
						produced.add(producer)
						for (const [variable, text] of Arr.zip(set, got)) {
							read.set(variable, text)
						}
					}
				}
				return Arr.map(variables, (v) => defined(read.get(v), `the value of ${v}`))
			}),
		/**
		 * Each statement that reads a stored table of every producer whose values were read since the settings last changed
		 * and not yet measured (`producerRun`), explained once, in the installation's order of producers: the claims the
		 * judge runs before the blocks they feed.
		 */
		producerRuns: (): Effect.Effect<ReadonlyArray<JudgePlan<ProducerStatement>>, SqlError> =>
			Effect.gen(function* () {
				const plans: Array<JudgePlan<ProducerStatement>> = []
				for (const [order, producer] of producers.entries()) {
					if (!produced.has(producer) || measured.has(producer) || walked === undefined) {
						continue
					}
					measured.add(producer)
					const run = yield* producerRun(values, installation, judge, walked, producer, order)
					for (const p of run) {
						plans.push(p)
					}
				}
				return plans
			}),
		invalidate: () => {
			walked = undefined
			read.clear()
			produced.clear()
			measured.clear()
		}
	}
}

/**
 * The call of the block `routine` its part makes (physical/ddl/rules.ts partBody): the part, and the condition of the
 * IF it calls the block under, over the selections it passes the block, which the part reads as it runs. Each block is
 * called by one part, at one IF of one branch whose one statement performs it.
 */
const blockCallOf = (
	installation: Installation,
	routine: JudgeFunction
): { readonly part: JudgeFunction; readonly condition: Expr } => {
	const name = routine.created.name.name
	const calls = Arr.flatMap(
		functionsNamedBy(installation, (i) => i.kind === "ruleJudgePart"),
		(part) =>
			Arr.flatMap(part.created.body.body, (s) => {
				const [branch, ...more] = s.kind === "if" && s.else.length === 0 ? s.branches : []
				const performs = alone(branch?.body ?? [])
				return branch !== undefined &&
					more.length === 0 &&
					performs?.kind === "perform" &&
					Arr.contains(statementCalls(performs), name)
					? [{ part, condition: branch.condition }]
					: []
			})
	)
	const [call, ...others] = calls
	return defined(
		call !== undefined && others.length === 0 ? call : undefined,
		`the one call of ${name}, a block of the judge's, by a part`
	)
}

/** Whether `s` calls the builtin function `name` at any depth. */
const callsBuiltin = (s: PlStatement, name: string): boolean => {
	let found = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === name) {
				found = true
			}
			return x
		}
	}).plStatement(s)
	return found
}

/** The functions a statement calls, by name, at any depth. */
const statementCalls = (s: PlStatement): ReadonlyArray<string> => {
	const called: Array<string> = []
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call" && x.fn.kind === "qualified") {
				called.push(x.fn.name)
			}
			return x
		}
	}).plStatement(s)
	return called
}

/**
 * Whether the judge calls the block of `statement` over the transaction's settings as they hold now: its part's condition
 * on the call (`blockCallOf`), read as the part reads it, each selection it reads the value the producers set it to
 * (`logValues`).
 */
const calledNow = (
	values: Values,
	installation: Installation,
	log: ReturnType<typeof logValues>,
	statement: JudgeStatement
): Effect.Effect<boolean, SqlError> =>
	Effect.gen(function* () {
		const { part, condition } = blockCallOf(installation, statement.routine)
		const planned: PlannedQuery = { kind: "expr", expr: condition }
		const names = Arr.map(
			readVariables((t) => walkedBy(planned, t), part),
			(r) => r.name
		)
		const held = yield* log.valuesOf(names)
		const bound = boundPlan(planned, part, new Map(Arr.zip(names, held)))
		const [answer] = yield* values(bound.sql, bound.params)
		return answer?.[0] === true
	})

/**
 * The rows of the delta `delta` a part of the judge claims from the transaction's settings as they hold them now, as text,
 * netted where it is a side of news (`logValues`): what the part passes each block that reads the delta whole.
 */
export const nettedValue = (
	values: Values,
	installation: Installation,
	delta: string
): Effect.Effect<string, SqlError> =>
	Effect.map(logValues(values, installation).valuesOf([delta]), ([netted]) =>
		defined(netted, `the netted rows of ${delta}`)
	)

/**
 * `query`, a query of the judge's routine `routine`, as a session sends it where the transaction's settings hold what
 * they hold now: its text, each variable it reads a placeholder of its type, and each one's value as the judge would pass it
 * (`logValues`), so a measurement runs the routine's query over the rows the judge would read, read before anything
 * runs the judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, which empties the judge's settings. The session is left under the
 * routine's advice (test/support/advice-held.ts routineAdviceHeld), as the judge runs the query, whatever advice its
 * reads of the values ran under.
 */
export const boundQuery = (
	values: Values,
	installation: Installation,
	routine: JudgeFunction,
	query: OperandSelect
): Effect.Effect<{ readonly sql: string; readonly params: ReadonlyArray<unknown> }, SqlError> =>
	Effect.gen(function* () {
		const planned: PlannedQuery = { kind: "query", query }
		const names = Arr.map(
			readVariables((t) => walkedBy(planned, t), routine),
			(b) => b.name
		)
		const held = yield* logValues(values, installation).valuesOf(names)
		yield* values(routineAdviceHeld(routine.created.name), [])
		const bound = boundPlan(planned, routine, new Map(Arr.zip(names, held)))
		return { sql: bound.sql, params: bound.params }
	})

/**
 * Whether the judge runs the block of `statement` over the transaction's settings as they hold now: its part's own
 * condition on the call (`calledNow`, physical/ddl/rules.ts partBody). Read before anything runs the judge, SET
 * CONSTRAINTS ALL IMMEDIATE or COMMIT, which empties the judge's settings.
 */
export const runsNow = (
	values: Values,
	installation: Installation,
	statement: JudgeStatement
): Effect.Effect<boolean, SqlError> =>
	calledNow(values, installation, logValues(values, installation), statement)

/**
 * The values `by`, a statement of the judge's block `routine`, sets its variables `variables` to where the transaction's
 * settings and its tables hold what they hold now, as text, each variable it reads given its value (`given`): the statement
 * run in one block, under the routine's advice, and undone (`undoneRead`), so the judge's run of it after reads the
 * rows this read did and sets the values it read.
 */
const setValues = (
	values: Values,
	routine: JudgeFunction,
	given: ReadonlyArray<Given>,
	by: PlStatement,
	variables: Arr.NonEmptyReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const created = routine.created
		yield* values(
			undoneRead(
				created,
				[
					...Arr.map(created.params, (p) => ({ name: p.name, type: p.type })),
					...created.body.declare
				],
				[...Arr.map(given, (g) => givenIn(g.name, g.type, g.text)), by],
				variables
			),
			[]
		)
		return yield* undoneValues(values, variables)
	})

/**
 * Each of `statements` the judge runs over the transaction's deltas, in their order, explained (EXPLAIN ANALYZE) as it
 * runs it: each statement whose block its part calls at its turn, by the part's own condition on the call (`calledNow`,
 * physical/ddl/rules.ts partBody), each argument its value as the judge would pass it over the settings as they stand then
 * (`logValues`), the claims of the producers that set those values explained first, once a state of the log
 * (`ProducerStatement`, their plans beside the statements'), and each variable of its block it
 * reads the value a statement of the block before it set it to (`setValues`), read before that statement ran, under its
 * block's advice (test/support/advice-held.ts routineAdviceHeld). A rule's test under a guard runs as its block runs it:
 * the guard explained first (`GuardStatement`, its plan beside the statements'), and the test only where the guard's
 * query holds a row, read as the IF reads it. An upkeep's write runs, as EXPLAIN ANALYZE runs a write, an INTO's WITH's
 * among them, so its stored table's captures set the rows it writes into the deltas it `writes`, which the statements
 * after it read, as phase A's writes do for phase B (rules.ts addRules); its writes stand after the measurement, as the
 * judge's would, so a case that measures again first ends the transaction or runs the judge, and measures over a write
 * of its own. Explained before anything runs the judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, whose claim deletes the
 * judge's settings, so a statement explained after it reads no row. A case writes through the captures of `installation`,
 * explains, and only then runs the judge, or defers it to a COMMIT it never reaches. The one measurement of the judge's
 * statements every property makes: one where no explained statement's arguments hold a row is refused, so no bound
 * over the judge's work holds over settings the judge emptied.
 */
export const judgeRun = <S extends JudgeStatement>(
	values: Values,
	installation: Installation,
	statements: ReadonlyArray<S>
): Effect.Effect<ReadonlyArray<JudgePlan<S | GuardStatement | ProducerStatement>>, SqlError> =>
	Effect.gen(function* () {
		const log = logValues(values, installation)
		const plans: Array<JudgePlan<S | GuardStatement | ProducerStatement>> = []
		/** The values the statements measured so far set their blocks' variables to, by block and variable. */
		const set = new Map<string, ReadonlyMap<string, string>>()
		for (const statement of statements) {
			const routine = statement.routine
			const block = printObjectName(routine.created.name)
			const names = Arr.map(routine.created.params, (p) => p.name)
			if (!(yield* calledNow(values, installation, log, statement))) {
				continue
			}
			for (const p of yield* log.producerRuns()) {
				plans.push(p)
			}
			const held = yield* log.valuesOf(names)
			const known = new Map([...Arr.zip(names, held), ...(set.get(block) ?? [])])
			yield* values(routineAdviceHeld(routine.created.name), [])
			const guard = statement.kind === "rule" ? statement.guard : Option.none()
			if (Option.isSome(guard)) {
				const tested = boundPlan(plannedOf(guard.value).planned, routine, known)
				plans.push({
					statement: guard.value,
					plan: yield* explained(values, tested.sql, tested.params)
				})
				const [answer] = yield* values(tested.sql, tested.params)
				if (answer?.[0] !== true) {
					continue
				}
			}
			const planned = plannedOf(statement)
			const bound = boundPlan(planned.planned, routine, known)
			const sets = yield* Option.match(planned.sets, {
				onNone: () => Effect.succeed([]),
				onSome: ({ variables, by }) =>
					Arr.isReadonlyArrayNonEmpty(variables)
						? Effect.map(setValues(values, routine, bound.given, by, variables), (texts) =>
								Arr.zip(variables, texts)
							)
						: Effect.succeed([])
			})
			plans.push({ statement, plan: yield* explained(values, bound.sql, bound.params) })
			set.set(block, new Map([...(set.get(block) ?? []), ...sets]))
			if (statement.kind === "upkeep") {
				log.invalidate()
			}
		}
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(plans),
			"a judged statement reads a delta the transaction's captures logged a row into (explain before SET CONSTRAINTS ALL IMMEDIATE or COMMIT runs the judge, which empties the judge's settings)"
		)
		return plans
	})

/**
 * Each statement of the upkeep of stored relation `relation` (`upkeepRunsOf`) explained (EXPLAIN ANALYZE) over the
 * transaction's settings as the judge would run it (`judgeRun`), in its body's order, the removal's effect before the INSERT,
 * its writes standing after: what a case whose transaction rolls back whole explains itself, before anything runs the
 * judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, which empties the judge's settings. Every upkeep phase A runs before it runs
 * first, as the judge runs it (`upkeepJudgeStatementsOf`): a stored relation it reads is kept by then, its delta
 * holding the rows its upkeep wrote, which decide whether a founded upkeep's part calls it (physical/ddl/rules.ts
 * partBody).
 */
export const upkeepRuns = (
	values: Values,
	installation: Installation,
	relation: string
): Effect.Effect<ReadonlyArray<PlanNode>, SqlError> => {
	const statements = upkeepJudgeStatementsOf(installation)
	return Effect.map(
		judgeRun(
			values,
			installation,
			Option.match(
				Arr.findLastIndex(statements, (s) => s.relation === relation),
				{ onNone: () => [], onSome: (last) => statements.slice(0, last + 1) }
			)
		),
		(plans) =>
			Arr.flatMap(plans, (p) =>
				p.statement.kind === "upkeep" && p.statement.relation === relation ? [p.plan] : []
			)
	)
}

/**
 * The table a plan node reads rows of, when it scans one (explain.ts storedScan): a sequential, index, index-only,
 * bitmap heap or TID scan's relation. A bitmap index scan's entries are its heap scan's rows, but those that rolled-back
 * cases left in the database's indexes besides, which no visible row answers.
 */
export const scannedTableOf = (n: PlanNode): Option.Option<string> =>
	storedScan(n) ? n.relation : Option.none()

/**
 * `body` run in one transaction on `session`, begun before it: whatever ends it, a failure, an interruption or `body`'s
 * own end of it, a COMMIT or a ROLLBACK, failing, the transaction is rolled back, so the session is left in none.
 */
const inTransaction = <A, E, R>(
	session: Pick<RawSession, "begin" | "rollback">,
	body: Effect.Effect<A, E, R>
) =>
	Effect.acquireUseRelease(
		session.begin,
		() => body,
		(_, exit) => (Exit.isSuccess(exit) ? Effect.void : Effect.ignore(session.rollback))
	)

/**
 * The judge's work at COMMIT of `sqls`, run in order on `session` in a transaction rolled back, before the judge reads
 * its deltas (`judgeRun`): each statement it runs over them, every judge statement of `installation`'s
 * (`judgeStatementsOf`), as phase A runs them, explained with ANALYZE and BUFFERS.
 */
export const judgeWorkOf = (
	installation: Installation,
	session: Pick<RawSession, "begin" | "query" | "values" | "rollback">,
	sqls: ReadonlyArray<string>
) =>
	inTransaction(
		session,
		Effect.gen(function* () {
			for (const sql of sqls) {
				yield* session.query(sql, [])
			}
			const work = yield* judgeRun(
				(sql, params) => session.values(sql, params),
				installation,
				judgeStatementsOf(installation)
			)
			yield* session.rollback
			return work
		})
	)

/** How a report names a rule's test or guard: each by the rule it raises under, or all alike. */
type RuleTestNaming = "by its rule" | "alike"

/**
 * A statement of a judge's run, named for a report: an upkeep's write by its relation, a rule's test and its guard as
 * `rules` names them.
 */
export const judgeStatementName = (statement: JudgeRunStatement, rules: RuleTestNaming): string => {
	switch (statement.kind) {
		case "upkeep":
			return `the ${upkeepWriteOf(statement.run).kind} of ${statement.relation}'s upkeep`
		case "rule":
			switch (rules) {
				case "by its rule":
					return `a test of rule ${statement.rule}`
				case "alike":
					return "a rule's test"
			}
		case "guard":
			switch (rules) {
				case "by its rule":
					return `the guard of a test of rule ${statement.rule}`
				case "alike":
					return "a rule's guard"
			}
		case "producer":
			return `statement ${statement.at} of ${statement.producer} ${statement.order}`
	}
}

/** Each statement of a judge's run, named (`judgeStatementName`), with its work (explain.ts readWork). */
export const measuredWork = (
	plans: ReadonlyArray<JudgePlan<JudgeRunStatement>>,
	rules: RuleTestNaming
) =>
	Arr.map(plans, (p) => ({
		statement: judgeStatementName(p.statement, rules),
		rows: readWork(p.plan)
	}))

/**
 * Statements run as one transaction committed on `session`, the judge run at its COMMIT, rolled back wherever it ends
 * otherwise (`inTransaction`).
 */
export const committedJudged = (
	session: Pick<RawSession, "begin" | "query" | "commit" | "rollback">,
	statements: ReadonlyArray<string>
) =>
	inTransaction(
		session,
		Effect.gen(function* () {
			for (const sql of statements) {
				yield* session.query(sql, [])
			}
			yield* session.commit
		})
	)
