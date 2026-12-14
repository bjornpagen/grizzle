import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	roleInSpace,
	roleNameForm,
	type RoleNameForm,
	type RoleNaming,
	type RoleSpace
} from "#compiler/core/identity.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { type Lexeme, lexemesOf } from "#compiler/sql/lexer.ts"
import { databaseVariable } from "#compiler/sql/print.ts"

/**
 * The variables of a drafted statement, and their filling.
 *
 * A statement names what an installation decides, never what it is called there, by psql's variables: each role of the
 * installation by the name the naming door mints it under (sql/print.ts printRole), its stem, the name a migration sets
 * it aside under while it renames logins, or its live source's decoder login's (core/identity.ts RoleNameForm), which
 * `grizzle generate` commits, and the current database by `DBNAME` (printDatabase). A variable is spelled as an
 * identifier, `:"<name>"`, where the statement names the object, or as a literal, `:'<name>'`, where it reads the
 * object's name as a value (sql/print.ts printRoleName). `grizzle migrate` fills each with what its installation names
 * it (resolveVariables), quoted as its spelling quotes it, before it sends the statement, so one drafted file installs
 * into every database under every role space, and a statement sent unfilled is a syntax error, never another role.
 *
 * A variable is read as psql reads one, among the statement's lexemes (sql/lexer.ts lexemesOf): a `:` the next lexeme,
 * a quoted identifier or a string constant of no prefix, starts right after. `::` and `:=` are lexemes of their own,
 * and a quote, a dollar-quoted body and a comment are each one lexeme, so a variable is never read inside one.
 */

/** What a variable stands for: the current database, or a role of the installation by its name in one of its forms. */
export type Variable =
	| { readonly kind: "database" }
	| { readonly kind: "role"; readonly name: string; readonly form: RoleNameForm }

/** What an installation fills a statement's variables with: its database, its connection's, and its role space. */
export interface InstallationNames {
	readonly database: string
	readonly roles: RoleSpace
}

/**
 * A variable no installation fills: one whose name is neither DBNAME nor a role's name in a form of RoleNameForm under
 * its folder's RoleNaming; a former role's name where no crossing bound the space its former roles stand under
 * (`formerUnbound`); or a role its installation's role space would name past PostgreSQL's longest identifier, which it
 * would truncate into another role's name.
 */
export type VariableFault =
	| { readonly kind: "unknownVariable"; readonly name: string }
	| { readonly kind: "formerUnbound"; readonly name: string }
	| {
			readonly kind: "roleTooLong"
			readonly name: string
			readonly role: string
			readonly bytes: number
			readonly limit: number
	  }

/**
 * The space a folder's former roles are filled under: `unbound`, where no crossing bound one, so a former role's name
 * fills nothing; or `bound`, the space bindFormerRoles (adapter/migrate/former-roles.ts) read the database holding them
 * under.
 */
export type FormerSpace =
	| { readonly kind: "unbound" }
	| { readonly kind: "bound"; readonly space: RoleSpace }

/**
 * What a variable's name stands for under its folder's naming: DBNAME the database; a role's name in one of its forms
 * (core/identity.ts roleNameForm), a role; any other name nothing.
 */
export const variableOf = (name: string, naming: RoleNaming): Variable | undefined => {
	if (name === databaseVariable) {
		return { kind: "database" }
	}
	const form = roleNameForm(name, naming)
	return form === undefined ? undefined : { kind: "role", name, form }
}

/** How a statement spells a variable: `:"<name>"`, filled as a quoted identifier, or `:'<name>'`, as a quoted literal. */
export type Spelling = "identifier" | "literal"

const quotedAs: { readonly [S in Spelling]: (value: string) => string } = {
	identifier: quoteIdent,
	literal: quoteString
}

/** The faults filling finds: a former role with no bound space, or a role past PostgreSQL's longest identifier. */
type FillFault = Extract<VariableFault, { readonly kind: "roleTooLong" | "formerUnbound" }>

/** What `variable` spelled as `spelling` is filled with under `names` and `former`, quoted, or why nothing is: a former
 * role where no space is bound, or a role its role space names past PostgreSQL's longest identifier. A former role is
 * filled under the bound former space, every other role under the connection's. */
const filled = (
	variable: Variable,
	spelling: Spelling,
	names: InstallationNames,
	former: FormerSpace
): Result.Result<string, FillFault> => {
	const quote = quotedAs[spelling]
	if (variable.kind === "database") {
		return Result.ok(quote(names.database))
	}
	if (variable.form === "former" && former.kind === "unbound") {
		return Result.err({ kind: "formerUnbound", name: variable.name })
	}
	const space = variable.form === "former" && former.kind === "bound" ? former.space : names.roles
	return Result.mapError(
		Result.map(roleInSpace(space, variable.name), quote),
		(tooLong) => ({ kind: "roleTooLong", name: variable.name, ...tooLong }) as const
	)
}

/** The end of a quoted identifier lexeme starting at `start` whose name is `name`: its two quotes, and each quote of
 * the name doubled. */
const quotedEnd = (start: number, name: string): number =>
	start + 2 + name.length + name.split('"').length - 1

/** A variable among `lexemes`: the `:` at `i` and the quoted identifier or plain string constant right after it. */
const variableAt = (
	lexemes: ReadonlyArray<Lexeme>,
	i: number
):
	| {
			readonly start: number
			readonly end: number
			readonly name: string
			readonly spelling: Spelling
	  }
	| undefined => {
	const colon = lexemes[i]
	const name = lexemes[i + 1]
	if (colon?.kind !== "punct" || colon.text !== ":" || name?.start !== colon.start + 1) {
		return undefined
	}
	if (name.kind === "quotedIdent") {
		return {
			start: colon.start,
			end: quotedEnd(name.start, name.text),
			name: name.text,
			spelling: "identifier"
		}
	}
	return name.kind === "string" && name.prefix === undefined
		? { start: colon.start, end: name.end, name: name.text, spelling: "literal" }
		: undefined
}

/**
 * A statement read for its variables, once, before any installation fills them: its pieces in order, each a text as
 * written or a variable, what it stands for (Variable) and how it is spelled.
 */
export type VariableStatement = ReadonlyArray<
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "variable"; readonly variable: Variable; readonly spelling: Spelling }
>

/**
 * `statement` read for its variables (VariableStatement) under its folder's naming, or the first one no installation
 * fills, by its name alone (`unknownVariable`): what `grizzle check` and `grizzle migrate` read of a committed statement
 * before any connection, which only an installation's role spaces can refuse further (fillStatement).
 */
export const variablesOf = (
	statement: string,
	naming: RoleNaming
): Result.Result<
	VariableStatement,
	Extract<VariableFault, { readonly kind: "unknownVariable" }>
> => {
	const { lexemes } = lexemesOf(statement)
	const pieces: Array<VariableStatement[number]> = []
	let from = 0
	for (let i = 0; i < lexemes.length; i++) {
		const found = variableAt(lexemes, i)
		if (found === undefined) {
			continue
		}
		const variable = variableOf(found.name, naming)
		if (variable === undefined) {
			return Result.err({ kind: "unknownVariable", name: found.name })
		}
		pieces.push({ kind: "text", text: statement.slice(from, found.start) })
		pieces.push({ kind: "variable", variable, spelling: found.spelling })
		from = found.end
		i += 1
	}
	pieces.push({ kind: "text", text: statement.slice(from) })
	return Result.ok(pieces)
}

/**
 * The statement `read` with each variable filled under `names` and, a former role's, under `former`, every other
 * character as written, or the first variable filling refuses (FillFault). Under the stems role space each role
 * variable is its stem quoted, the statement as the printer spelled it before roles were variables.
 */
export const fillStatement = (
	read: VariableStatement,
	names: InstallationNames,
	former: FormerSpace
): Result.Result<string, FillFault> => {
	let out = ""
	for (const piece of read) {
		if (piece.kind === "text") {
			out += piece.text
			continue
		}
		const value = filled(piece.variable, piece.spelling, names, former)
		if (!value.ok) {
			return value
		}
		out += value.value
	}
	return Result.ok(out)
}

/**
 * `statement` of a keyed folder with each variable filled under `names`, every other character as written, or the first
 * variable none fills: read for its variables under the keyed naming (variablesOf), then filled (fillStatement); a
 * keyed statement names no former role.
 */
export const resolveVariables = (
	statement: string,
	names: InstallationNames
): Result.Result<string, VariableFault> =>
	Result.flatMap(variablesOf(statement, { kind: "keyed" }), (read) =>
		fillStatement(read, names, { kind: "unbound" })
	)
