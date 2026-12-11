/**
 * What evaluating a set of statements runs of an installation's constants and domains: one reachability over both,
 * which every grant of EXECUTE on a constant is derived from, a theory role's (physical/ddl/context.ts
 * InstallBuilder.evaluated) and the writer's (physical/ddl/writer.ts). PostgreSQL checks EXECUTE against the invoker on
 * every function a plan runs: a statement's own calls, a view's, a table CHECK's, a generated column's, a default's and
 * a domain CHECK's, and a function body's calls as that body runs. A statement or a predicate runs each constant it calls
 * and each domain it names, as a column's type or a cast's, a typed literal's or a parameter's target, since writing or
 * coercing a value into a domain runs its CHECKs; a constant runs what its body does, and a domain what its base type, a
 * domain's base chain among them, and its CHECKs do.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import {
	type Expr,
	type NameKey,
	nameKey,
	type ObjectName,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import {
	type AstHooks,
	identityHooks,
	transformExpr,
	transformStatement
} from "#compiler/sql/transform.ts"

/**
 * An installation's constants and types as the walk reads them: the statements of the constant, whose body runs as its
 * invoker, or of the domain or row type it creates under a name, none where it creates none, a builtin's or another
 * schema's.
 */
export interface EvaluationIndex {
	readonly constant: (name: ObjectName) => ReadonlyArray<SqlStatement> | undefined
	readonly domain: (name: ObjectName) => ReadonlyArray<SqlStatement> | undefined
}

/** What a walk starts from: the statements and predicates evaluated, and the constants and domains run as they stand. */
export interface EvaluationStart {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly predicates: ReadonlyArray<Expr>
	readonly constants: ReadonlyArray<ObjectName>
	readonly domains: ReadonlyArray<ObjectName>
}

/**
 * What evaluating `start` runs (see the header), by names' keys, each once: the constants whose bodies it runs as the
 * invoker (`constants`), and every function it calls, a constant's body's calls and a type's CHECKs' among them
 * (`called`), each of which PostgreSQL checks EXECUTE on against the invoker, a SECURITY DEFINER callee's too, whose
 * body runs as its owner and is walked no further.
 */
export interface Evaluation {
	readonly constants: ReadonlySet<NameKey>
	readonly called: ReadonlyMap<NameKey, ObjectName>
}

/** What evaluating `start` runs (Evaluation). */
export const evaluated = (index: EvaluationIndex, start: EvaluationStart): Evaluation => {
	const constants = new Set<NameKey>()
	const called = new Map<NameKey, ObjectName>()
	const domains = new Set<NameKey>()
	const pending: Array<SqlStatement> = [...start.statements]
	const reach = (
		seen: Set<NameKey>,
		of: (name: ObjectName) => ReadonlyArray<SqlStatement> | undefined,
		name: ObjectName
	): void => {
		const key = nameKey(name)
		if (seen.has(key)) {
			return
		}
		const statements = of(name)
		if (statements === undefined) {
			return
		}
		seen.add(key)
		appendAll(pending, statements)
	}
	const hooks: AstHooks = {
		...identityHooks,
		functionRef: (fn) => {
			called.set(nameKey(fn), { schema: fn.schema, name: fn.name })
			reach(constants, index.constant, fn)
			return fn
		},
		typeRef: (type) => {
			if (type.kind === "named") {
				reach(domains, index.domain, type)
			}
			return type
		}
	}
	for (const name of start.constants) {
		called.set(nameKey(name), name)
		reach(constants, index.constant, name)
	}
	for (const name of start.domains) {
		reach(domains, index.domain, name)
	}
	for (const predicate of start.predicates) {
		transformExpr(predicate, hooks)
	}
	for (let statement = pending.pop(); statement !== undefined; statement = pending.pop()) {
		transformStatement(statement, hooks)
	}
	return { constants, called }
}
