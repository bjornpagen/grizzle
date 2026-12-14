/**
 * The renames and drops `grizzle generate` declares (D9): `--rename <old>=<new>` and `--drop <old>`, each given as
 * often as there are names to declare, each side a relation `Relation`, a field `Relation.field`, a roster's handle
 * `Roster#handle`, a login `@login` or a level `%Level`, and a drop's side may be a retired table `!<schema>.<table>`. A draft guesses no rename: a name the previous snapshot holds and the schema
 * does not is renamed only where a rename declares it and dropped only where a drop does, and the draft refuses one
 * neither declares, naming it (deploy/render/generate.ts DraftInput.declared). A handle keeps its code across a rename,
 * and a login its PostgreSQL role, which is renamed in place with its password and grants; a level renamed keeps its
 * PostgreSQL schema, renamed in place to `<key>_<level>` with everything in it. A retired table is one grizzle installed
 * and this grizzle installs no more (core/errors.ts CrossingRecreates `retired`), named by its schema and its name as
 * the record holds them, each a PostgreSQL name (the one rule core/identity.ts parseHandle reads one by): only a drop
 * names it, and a rename of one is refused.
 *
 * Relation, field, roster, login and level names are declared names, ASCII letters, digits and underscores
 * (core/identity.ts parseDeclaredName), which never hold `.`, `#`, `=`, `@`, `%` or `!`; a handle is text its roster's names
 * constant holds in a PostgreSQL name, read by the one rule a roster's admission reads it by (core/identity.ts
 * parseHandle). So a side with `#` is a handle, its roster
 * before the first `#`; a side that starts with `@` is a login; one that starts with `%` a level; one that starts with `!` a
 * retired table, its schema before its first `.`; and a side with `.` a field. A handle may hold `=`: a
 * handle rename is split where both sides spell a handle, and one with two such places reads two ways and is refused.
 *
 * The reader refuses what a declaration's text alone shows wrong, before the configuration is read: a side of none
 * of the six spellings; a retired table renamed; a rename between two kinds of name; a rename to the name itself; a name renamed or dropped
 * twice; two names renamed to one. The `from` side names what the previous snapshot declares, its field's relation or
 * its handle's roster included, and the `to` side what the schema declares, so `--rename R.f=S.g` beside
 * `--rename R=S` renames a field of a renamed relation. Whether each name is one the snapshot or the schema holds, and
 * whether the renames agree, is the draft's to decide (deploy/diff/plan.ts Declarations; a handle's, before any code is
 * drafted, deploy/diff/declared.ts handleRenames). A swap (`A=B` and `B=A`) and
 * a chain (`A=B` and `B=C`) are renames like any other, which the draft orders.
 */
import { Array as Arr, Data, Formatter, Option, Result, String as Str } from "effect"
import type { DeclaredName } from "#compiler/plan/common.ts"
import {
	conversionOf,
	declaredAlike,
	handleFaultText,
	handleMaxBytes,
	nameFaultText,
	namedSpelling,
	parseDeclaredName,
	parseHandle,
	renameOf
} from "#compiler/plan/migrate.ts"
import type { Declarations, DeclaredWrite, Named, Rename } from "#compiler/plan/migration.ts"

/** The sign a login's name follows, which no declared name holds. */
const loginSign = "@"

/** The sign a level's name follows, which no declared name holds (core/errors.ts namedSpelling). */
const levelSign = "%"

/** The sign a retired table's `<schema>.<table>` follows, which no declared name holds (core/errors.ts namedSpelling). */
const retiredSign = "!"

/** What a declaration's text shows wrong (see the header). */
export type DeclarationFault =
	| {
			readonly kind: "spelling"
			readonly flag: "rename" | "drop" | "writes"
			readonly given: string
			readonly problem: string
	  }
	| { readonly kind: "kinds"; readonly given: string }
	| { readonly kind: "unchanged"; readonly given: string }
	| { readonly kind: "ambiguous"; readonly given: string; readonly readings: number }
	| { readonly kind: "twice"; readonly name: string }
	| { readonly kind: "merged"; readonly name: string }
	| { readonly kind: "custom" }

/** A rename or drop of the command line is refused for `fault`. */
export class DeclarationRefused extends Data.TaggedError("DeclarationRefused")<{
	readonly fault: DeclarationFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "spelling":
				return fault.flag === "writes"
					? `--writes ${fault.given} is not <Relation>(<field>, …): ${fault.problem}`
					: `--${fault.flag} ${fault.given} is not ${fault.flag === "rename" ? "<old>=<new>, each side" : "<old>,"} Relation, Relation.field, Roster#handle, @login or %Level${fault.flag === "drop" ? " or !<schema>.<table>" : ""}: ${fault.problem}`
			case "kinds":
				return `--rename ${fault.given} renames one kind of name to another; both sides are relations, fields, handles, logins or levels`
			case "unchanged":
				return `--rename ${fault.given} renames a name to itself`
			case "ambiguous":
				return `--rename ${fault.given} reads ${fault.readings} ways, a handle holding =<Roster>#, which only the split between its sides may`
			case "twice":
				return `${fault.name} is declared twice: a name is renamed or dropped once, and a relation's writes are declared by one --writes, a field once`
			case "merged":
				return `two names are renamed to ${fault.name}: a rename gives each name its own`
			case "custom":
				return "grizzle generate --custom drafts nothing, so it takes no --rename, --drop or --writes; declare them on the draft"
		}
	}
}

/** The refusal of `fault`. */
const refused = (fault: DeclarationFault): Result.Result<never, DeclarationRefused> =>
	Result.fail(new DeclarationRefused({ fault }))

/** A declared name's text, parsed, or the spelling fault of `given` under `flag`. */
const declared = (
	text: string,
	flag: "rename" | "drop" | "writes",
	given: string
): Result.Result<DeclaredName, DeclarationRefused> => {
	const parsed = parseDeclaredName(text)
	return parsed.ok
		? Result.succeed(parsed.value)
		: refused({
				kind: "spelling",
				flag,
				given,
				problem: `${Str.isEmpty(text) ? "an empty name" : Formatter.format(text)}: ${nameFaultText(parsed.error)}`
			})
}

/**
 * A retired table's `<schema>.<table>`, `spelled`, split at its first `.`: each side a PostgreSQL name (parseHandle's
 * rule: not empty, no NUL, no lone surrogate, at most handleMaxBytes), and only `--drop`'s, as a retired table, which this
 * grizzle installs no more, has no new name to take.
 */
const retiredOf = (
	spelled: string,
	flag: "rename" | "drop",
	given: string
): Result.Result<Named, DeclarationRefused> => {
	const spelling = (problem: string) => refused({ kind: "spelling", flag, given, problem })
	if (flag === "rename") {
		return spelling("a retired table, !<schema>.<table>, is dropped, never renamed")
	}
	const dot = Str.indexOf(".")(spelled)
	if (Option.isNone(dot)) {
		return spelling("a retired table is !<schema>.<table>, and it holds no .")
	}
	const schema = Str.slice(0, dot.value)(spelled)
	const table = Str.slice(dot.value + 1)(spelled)
	return Option.match(
		Arr.findFirst([schema, table], (part) => !parseHandle(part).ok),
		{
			onNone: () => Result.succeed<Named>({ kind: "retired", schema, table }),
			onSome: (unnamed) =>
				spelling(
					`${Formatter.format(unnamed)} is no PostgreSQL name: not empty, with no NUL or lone surrogate, at most ${handleMaxBytes} UTF-8 bytes`
				)
		}
	)
}

/** One side's text as a name: a handle where it holds `#`, a login where it starts with `@`, a level where it starts
 * with `%`, a retired table where it starts with `!` (a drop's alone), a field where it holds `.`, else a relation. */
const namedOf = (
	text: string,
	flag: "rename" | "drop",
	given: string
): Result.Result<Named, DeclarationRefused> => {
	const hash = Str.indexOf("#")(text)
	if (Option.isSome(hash)) {
		const spelled = Str.slice(hash.value + 1)(text)
		const handle = parseHandle(spelled)
		if (!handle.ok) {
			return refused({
				kind: "spelling",
				flag,
				given,
				problem: handleFaultText(spelled, handle.error)
			})
		}
		return Result.map(declared(Str.slice(0, hash.value)(text), flag, given), (roster): Named => ({
			kind: "handle",
			roster,
			handle: handle.value
		}))
	}
	if (Str.startsWith(loginSign)(text)) {
		return Result.map(declared(Str.slice(loginSign.length)(text), flag, given), (login): Named => ({
			kind: "login",
			login
		}))
	}
	if (Str.startsWith(levelSign)(text)) {
		return Result.map(declared(Str.slice(levelSign.length)(text), flag, given), (level): Named => ({
			kind: "level",
			level
		}))
	}
	if (Str.startsWith(retiredSign)(text)) {
		return retiredOf(Str.slice(retiredSign.length)(text), flag, given)
	}
	const [relation, field, ...more] = Str.split(text, ".")
	if (field === undefined) {
		return Result.map(declared(text, flag, given), (r): Named => ({
			kind: "relation",
			relation: r
		}))
	}
	if (more.length > 0) {
		return refused({ kind: "spelling", flag, given, problem: "a field is Relation.field, one dot" })
	}
	return Result.flatMap(declared(relation, flag, given), (r) =>
		Result.map(declared(field, flag, given), (f): Named => ({
			kind: "field",
			relation: r,
			field: f
		}))
	)
}

/** Whether `text` is a handle's spelling: a declared name, `#`, and a handle's text. */
const handleSide = (text: string): boolean =>
	Option.match(Str.indexOf("#")(text), {
		onNone: () => false,
		onSome: (hash) =>
			parseDeclaredName(Str.slice(0, hash)(text)).ok && parseHandle(Str.slice(hash + 1)(text)).ok
	})

/**
 * A rename's text split into its two sides (see the header), or its refusal: the text between `=`s is cut into its
 * pieces, and a split after the first k is the first k pieces and the rest, each joined by `=` again. A rename whose
 * old side is a handle splits where both sides spell a handle; with no such split it splits at its first `=`, whose
 * sides then name what the refusal of their reading says.
 */
const sidesOf = (given: string): Result.Result<readonly [string, string], DeclarationRefused> => {
	const pieces = Str.split(given, "=")
	const [old] = pieces
	if (pieces.length < 2) {
		return refused({
			kind: "spelling",
			flag: "rename",
			given,
			problem: "a rename is <old>=<new>, and it holds no ="
		})
	}
	const splitAt = (k: number): readonly [string, string] => [
		Arr.join(Arr.take(pieces, k), "="),
		Arr.join(Arr.drop(pieces, k), "=")
	]
	if (!Str.includes("#")(old)) {
		return Result.succeed(splitAt(1))
	}
	const splits = Arr.filter(
		Array.from({ length: pieces.length - 1 }, (_, i) => i + 1),
		(k) => {
			const [from, to] = splitAt(k)
			return handleSide(from) && handleSide(to)
		}
	)
	const [only, ...more] = splits
	if (more.length > 0) {
		return refused({ kind: "ambiguous", given, readings: splits.length })
	}
	return Result.succeed(splitAt(only ?? 1))
}

/** Whether a rename renames nothing, its two sides one name: declared names as the naming door reads them, handles
 * exactly. */
const renamesNothing = (r: Rename): boolean => {
	switch (r.kind) {
		case "relation":
			return declaredAlike(r.from.relation, r.to.relation)
		case "field":
			return (
				declaredAlike(r.from.relation, r.to.relation) && declaredAlike(r.from.field, r.to.field)
			)
		case "handle":
			return declaredAlike(r.from.roster, r.to.roster) && r.from.handle === r.to.handle
		case "login":
			return declaredAlike(r.from.login, r.to.login)
		case "level":
			return declaredAlike(r.from.level, r.to.level)
		case "retired":
			return r.from.schema === r.to.schema && r.from.table === r.to.table
	}
}

/** The key one name is told apart by: its kind and its declared names as the naming door reads them. */
const keyOf = (n: Named): string => {
	switch (n.kind) {
		case "relation":
			return `relation ${conversionOf(n.relation)}`
		case "field":
			return `field ${conversionOf(n.relation)}.${conversionOf(n.field)}`
		case "handle":
			return `handle ${conversionOf(n.roster)}#${n.handle}`
		case "login":
			return `login ${conversionOf(n.login)}`
		case "level":
			return `level ${conversionOf(n.level)}`
		case "retired":
			return `retired ${n.schema}.${n.table}`
	}
}

/** One `--rename` value, read (see the header). */
export const parseRename = (given: string): Result.Result<Rename, DeclarationRefused> =>
	Result.flatMap(sidesOf(given), ([old, renamed]) =>
		Result.flatMap(namedOf(old, "rename", given), (from) =>
			Result.flatMap(
				namedOf(renamed, "rename", given),
				(to): Result.Result<Rename, DeclarationRefused> => {
					const rename = renameOf(from, to)
					if (rename === undefined) {
						return refused({ kind: "kinds", given })
					}
					if (renamesNothing(rename)) {
						return refused({ kind: "unchanged", given })
					}
					return Result.succeed(rename)
				}
			)
		)
	)

/** One `--drop` value, read (see the header). */
export const parseDrop = (given: string): Result.Result<Named, DeclarationRefused> =>
	namedOf(given, "drop", given)

/**
 * One `--writes` value, read: `<Relation>(<field>, …)`, a relation's declared name, then in parentheses at least one of
 * its fields' declared names, separated by commas, spaces around each name ignored, no field named twice. Whether the
 * relation and its fields are the target's is the draft's to decide (deploy/render/generate.ts writtenColumns).
 */
const parseWrites = (given: string): Result.Result<DeclaredWrite, DeclarationRefused> => {
	const spelling = (problem: string) =>
		refused({ kind: "spelling", flag: "writes", given, problem })
	const open = Str.indexOf("(")(given)
	if (Option.isNone(open) || !Str.endsWith(")")(given)) {
		return spelling("a relation's fields are written in parentheses after it")
	}
	const inside = Str.slice(open.value + 1, given.length - 1)(given)
	return Result.flatMap(
		declared(Str.trim(Str.slice(0, open.value)(given)), "writes", given),
		(relation) =>
			Result.gen(function* () {
				const [head, ...tail] = Str.split(inside, ",")
				const fields: Arr.NonEmptyArray<DeclaredName> = [
					yield* declared(Str.trim(head), "writes", given)
				]
				for (const text of tail) {
					const field = yield* declared(Str.trim(text), "writes", given)
					if (Option.isSome(Arr.findFirst(fields, (f) => declaredAlike(f, field)))) {
						return yield* refused({ kind: "twice", name: `${relation}.${field}` })
					}
					fields.push(field)
				}
				return { relation, fields }
			})
	)
}

/**
 * The declarations of a command line's `--rename`, `--drop` and `--writes` values, each read and the whole checked (see
 * the header): no name is renamed or dropped twice, no two are renamed to one, and no relation's writes are declared
 * twice.
 */
export const parseDeclarations = (
	renames: ReadonlyArray<string>,
	drops: ReadonlyArray<string>,
	writes: ReadonlyArray<string>
): Result.Result<Declarations, DeclarationRefused> =>
	Result.gen(function* () {
		const read: Array<Rename> = []
		for (const given of renames) {
			read.push(yield* parseRename(given))
		}
		const dropped: Array<Named> = []
		for (const given of drops) {
			dropped.push(yield* parseDrop(given))
		}
		const declaredOnce = new Set<string>()
		for (const old of [...Arr.map(read, (r) => r.from), ...dropped]) {
			const key = keyOf(old)
			if (declaredOnce.has(key)) {
				return yield* refused({ kind: "twice", name: namedSpelling(old) })
			}
			declaredOnce.add(key)
		}
		const renamedTo = new Set<string>()
		for (const { to } of read) {
			const key = keyOf(to)
			if (renamedTo.has(key)) {
				return yield* refused({ kind: "merged", name: namedSpelling(to) })
			}
			renamedTo.add(key)
		}
		const written: Array<DeclaredWrite> = []
		for (const given of writes) {
			const w = yield* parseWrites(given)
			if (Arr.some(written, (x) => declaredAlike(x.relation, w.relation))) {
				return yield* refused({ kind: "twice", name: w.relation })
			}
			written.push(w)
		}
		return { renames: read, drops: dropped, writes: written }
	})
