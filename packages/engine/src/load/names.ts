/**
 * Every nested name of a load's statement minted by one generator (BULK-SET LANDING 2, L2's ruling on the structural
 * audit): each column a derived table, a CTE, a function's rows or a nested query level defines under a name no
 * generator gave it (sql/naming.ts NameSupply: c<n>) is renamed to a fresh c<n>, past every c<n> the statement holds,
 * and every reference to it with it, so no load statement states a nested name by hand, whatever module built it
 * (load/stage.ts, load/checks.ts, load/visible.ts, load/derive.ts). Its outermost outputs are renamed too: the apply
 * reads every statement's rows by place (load/body.ts, a FOR's or an INTO's variables), never by name, and a query a
 * PL/pgSQL statement embeds is nested in its function.
 *
 * The statement is first made apart (sql/scope.ts apartStatement): each relation's name declared once, every reference
 * bound to its declaration, so an alias names one relation, a query's or a stored table's, wherever it qualifies a
 * column. One name is then one column wherever the statement reads it: the renaming is a bijection on the statement's
 * names, applied at every definition and at every reference qualified by a derived table's, a CTE's or a function's
 * alias. Every output is named explicitly, one no rule names a fresh c<n>, and each later arm of a set operation names
 * its columns as the first arm does, the operation's own names. A reference
 * qualified by a stored table's alias (a relation read, a write's target, a transition table, a relation input's
 * arrays, a VALUES list, a context) names that table's column and is left as it is. An alias that qualifies both kinds
 * in one statement is an internal error: the statement could not be renamed by its names alone.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import type {
	CteBody,
	Dml,
	FromSource,
	OperandSelect,
	SelectCore,
	SetOperand,
	Target,
	WithClause
} from "#compiler/sql/ast.ts"
import { sourceQualifier } from "#compiler/sql/ast.ts"
import { freshNames, internal, NameSupply } from "#compiler/sql/naming.ts"
import { apartStatement } from "#compiler/sql/scope.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/** The number of a generated column name (sql/naming.ts NameSupply `column`: c and a decimal of no leading zero), none
 * of any other name. */
const generatedNumber = (name: string): number | "named" => {
	const digits = name.slice(1)
	return name.startsWith("c") &&
		digits !== "" &&
		isAsciiDigits(digits, 0, digits.length) &&
		(digits === "0" || !digits.startsWith("0"))
		? Number(digits)
		: "named"
}

/** The name a target delivers its column under: its alias, or a bare column reference's own name; or none, an
 * expression PostgreSQL names by a rule of its own, which no reader of the statement reads by name. */
type TargetName = { readonly kind: "named"; readonly name: string } | { readonly kind: "unnamed" }

const targetName = (t: Target): TargetName =>
	t.name.kind === "as"
		? { kind: "named", name: t.name.alias }
		: t.expr.kind === "column" || t.expr.kind === "excluded" || t.expr.kind === "returning"
			? { kind: "named", name: t.expr.column }
			: { kind: "unnamed" }

/** Whether a source's columns are a query's own (a derived table, a CTE, a function's rows), which a rename reaches. */
const ownColumns = (source: FromSource): boolean =>
	source.kind === "derived" || source.kind === "cte" || source.kind === "function"

/** A set operation's arm as the core that names its columns: itself, or a parenthesized query's one core; "nested"
 * for an arm that is a set operation of its own, which names its columns by its own first arm. */
const armCore = (arm: SetOperand): SelectCore | "nested" =>
	arm.kind === "core" ? arm : arm.body.kind === "core" ? arm.body : "nested"

/** The returning targets of a CTE's data-modifying body, none of a query's. */
const returningOf = (body: CteBody): ReadonlyArray<Target> => (body.kind === "select" ? [] : body.returning)

/** `statement` with every nested name generated (the module's doc). */
export const generatedNames = <S extends Dml>(stated: S): S => {
	/** Every relation's name declared once (sql/scope.ts apartStatement, which binds each reference to its declaration):
	 * a name then qualifies one relation, a query's or a stored table's, wherever the statement reads it. */
	const statement = apartStatement(stated)
	const nested = new Set<string>()
	const qualifies = new Map<string, Set<"own" | "stored">>()
	let past = 0
	const qualifier = (alias: string, kind: "own" | "stored"): void => {
		qualifies.getOrInsertComputed(alias, () => new Set()).add(kind)
	}
	/** Whether a reference qualified by `alias` to a renamed column reads a query's own column: an alias that qualifies
	 * both a query's columns and a stored table's somewhere in the statement leaves it unknown, an internal error. */
	const ownRead = (alias: string, column: string): boolean => {
		const kinds = qualifies.get(alias)
		if (kinds === undefined || !kinds.has("own")) {
			return false
		}
		return kinds.has("stored")
			? defect(`a load statement reading ${alias}.${column}, ${alias} the alias of both a query and a stored table`)
			: true
	}
	const named = (name: string): void => {
		const at = generatedNumber(name)
		if (at === "named") {
			nested.add(name)
		} else {
			past = Math.max(past, at)
		}
	}
	/** The name a target defines, where it defines one. */
	const definedBy = (t: Target): void => {
		const name = targetName(t)
		if (name.kind === "named") {
			named(name.name)
		}
	}
	/** Each core arm of a set operation after its first, to the first arm's core, whose names the operation's columns are. */
	const laterArms = new Map<SelectCore, SelectCore>()
	/** The later core arms of `q`'s set operation, if its body is one, each to its first. */
	const armsOf = (q: OperandSelect): void => {
		if (q.body.kind !== "setOp") {
			return
		}
		const [head, ...rest] = q.body.arms
		const first = armCore(head)
		if (first === "nested") {
			return
		}
		for (const arm of rest.map(armCore)) {
			if (arm !== "nested") {
				laterArms.set(arm, first)
			}
		}
	}
	/** An INSERT's source, which no query hook meets as a query of its own. */
	const sourceOf = (body: CteBody | Dml): void => {
		if (body.kind === "insert" && body.source.kind === "query") {
			armsOf(body.source.query)
		}
	}
	sourceOf(statement)
	new Transform({
		...identityHooks,
		select: (q, original) => {
			armsOf(original)
			return q
		},
		fromSource: (source) => {
			qualifier(sourceQualifier(source), ownColumns(source) ? "own" : "stored")
			if (source.kind === "function" && source.columns.kind === "named") {
				for (const c of source.columns.names) {
					named(c)
				}
			}
			return source
		},
		core: (core) => {
			for (const t of core.targets) {
				definedBy(t)
			}
			return core
		},
		with: (w) => {
			for (const c of w.ctes) {
				sourceOf(c.query)
				qualifier(c.name, "own")
				for (const t of returningOf(c.query)) {
					definedBy(t)
				}
			}
			return w
		}
	}).statement(statement)
	if (statement.kind === "insert") {
		qualifier(statement.alias.kind === "as" ? statement.alias.name : statement.table.name, "stored")
	} else if (statement.kind !== "select") {
		qualifier(statement.alias, "stored")
	}
	const names = new NameSupply({ ...freshNames, columnStart: past + 1 })
	const renamed = new Map([...nested].map((n) => [n, names.column(internal(`the load's nested column ${n}`))] as const))
	const rename = (name: string): string => renamed.get(name) ?? name
	/** The fresh name of each output its target names by no rule of grizzle's (TargetName `unnamed`), by its target. */
	const unnamed = new Map<Target, string>()
	/** The name an output takes: its own renamed, or a fresh one where it has none. */
	const outputName = (before: Target): string => {
		const name = targetName(before)
		return name.kind === "named"
			? rename(name.name)
			: unnamed.getOrInsertComputed(before, () => names.column(internal("an output no rule names")))
	}
	/** A target named explicitly as its output: the generated name, or its own where that is generated already. */
	const nestedTarget = (t: Target, before: Target): Target => ({ ...t, name: { kind: "as", alias: outputName(before) } })
	const returned = (body: CteBody): CteBody =>
		body.kind === "select"
			? body
			: { ...body, returning: body.returning.map((t) => nestedTarget(t, t)) }
	const out = new Transform({
		...identityHooks,
		expr: (e) =>
			e.kind === "column" && e.table !== undefined && renamed.has(e.column) && ownRead(e.table, e.column)
				? { ...e, column: rename(e.column) }
				: e,
		fromSource: (source) =>
			source.kind === "function" && source.columns.kind === "named"
				? { ...source, columns: { ...source.columns, names: source.columns.names.map(rename) } }
				: source,
		core: (core, original) => {
			const firstArm = laterArms.get(original)
			/** A target named as its output: a later arm's as the operation's column at its place, the first arm's. */
			const at = (t: Target, i: number): Target =>
				nestedTarget(t, (firstArm ?? original).targets[i] ?? t)
			if (core.distinct === false) {
				return { ...core, targets: core.targets.map(at) }
			}
			const [first, ...rest] = core.targets
			const targets: NonEmptyReadonlyArray<Target> = [at(first, 0), ...rest.map((t, i) => at(t, i + 1))]
			return core.distinct === true ? { ...core, targets } : { ...core, distinct: core.distinct, targets }
		},
		with: (w): WithClause => ({ ...w, ctes: mapNonEmpty(w.ctes, (c) => ({ ...c, query: returned(c.query) })) })
	}).statement(statement)
	return out
}
