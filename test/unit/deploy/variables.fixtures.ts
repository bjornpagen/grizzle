/** What the properties of variables.test.ts read: its spaces, models and helpers. */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import {
	type Aimed,
	aimed,
	array,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	option,
	string
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import {
	identifierOf,
	identity,
	type InstallationKey,
	parseRolePrefix,
	type RoleSpace
} from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { resolveVariables } from "#compiler/deploy/render/variables.ts"
import { defineConfig } from "#index.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { shopV1 } from "#test/support/pg/cli/fixture.ts"
import { cliOver, configName, offlineOwner, workspace } from "#test/support/pg/cli/support.ts"

type Spelling = "lowercase" | "capitalized" | "capitals"

const spelled: { readonly [S in Spelling]: (segment: string) => string } = {
	lowercase: (segment) => segment,
	capitalized: Str.capitalize,
	capitals: Str.toUpperCase
}

/** Lowercase words joined by single underscores, each spelled as drawn, the first ending in `x` so none is `pg`. */
const wordsGen: Gen<string> = (source) => {
	const words = [
		`${source.draw(string(codePoint(0x61, 0x7a), { min: 1, max: 5 }))}x`,
		...source.draw(array(string(codePoint(0x61, 0x7a), { min: 1, max: 4 }), { min: 0, max: 2 }))
	]
	return Arr.join(
		Arr.map(words, (w) =>
			spelled[source.draw(element<Spelling>(["lowercase", "capitalized", "capitals"]))](w)
		),
		"_"
	)
}

interface Drafting {
	readonly key: InstallationKey
	readonly schema: string
	readonly prefix: Option.Option<string>
	readonly database: string
	readonly variable: string
}

/** A word of lowercase letters. */
const wordGen: Gen<string> = string(codePoint(0x61, 0x7a), { min: 1, max: 5 })

/**
 * An installation key's text: `k` and a word, or that and a number and a word after it, so a letter-digit boundary
 * (`qti2`, a harness's `gz108ao`), which no conversion of the key spells, is drawn as often as none.
 */
const keyTextGen: Gen<string> = (source) =>
	source.draw(element([false, true]))
		? `k${source.draw(wordGen)}${source.draw(int(0, 999))}${source.draw(string(codePoint(0x61, 0x7a), { min: 0, max: 3 }))}`
		: `k${source.draw(wordGen)}`

/** A variable's name as `kind` draws it. */
const variableGen =
	(kind: VariableKind): Gen<string> =>
	(source) => {
		switch (kind) {
			case "stem":
				return `${source.draw(keyTextGen)}__${source.draw(wordGen)}`
			case "aside":
				return identity.roleAside(
					`${source.draw(wordGen)}__${Arr.join(source.draw(array(wordGen, { min: 1, max: 14 })), "_")}`
				).identifier
			case "objectAside":
				return identity.aside(Arr.join(source.draw(array(wordGen, { min: 1, max: 14 })), "_"))
					.identifier
			case "live":
				return identity.liveSource(
					parsedKey(`k${Arr.join(source.draw(array(wordGen, { min: 1, max: 14 })), "")}`)
				).identifier
			case "database":
				return "DBNAME"
			case "drawn":
				return source.draw(
					string(element(["a", "b", "z", "1", "_", "A", "D", "B", "N", "M", "E", '"']), {
						min: 1,
						max: 10
					})
				)
		}
	}

const draftingGen: Gen<Drafting> = (source) => ({
	key: parsedKey(source.draw(keyTextGen)),
	schema: source.draw(wordsGen),
	prefix: Option.map(source.draw(option(wordsGen)), Str.toLowerCase),
	database: source.draw(string(codePoint(0x61, 0x7a), { min: 1, max: 12 })),
	variable: source.draw(
		variableGen(
			source.draw(
				element<VariableKind>(["stem", "aside", "objectAside", "live", "database", "drawn"])
			)
		)
	)
})

/**
 * A drafting whose variable migrate fills with nothing: a capital first, so neither DBNAME, a stem (lowercase words), a
 * role's aside name (`__aside_`) nor a live source's (`__live_`).
 */
const unknownVariableGen: Gen<Drafting> = (source) => ({
	...source.draw(draftingGen),
	variable: `X${source.draw(string(codePoint(0x61, 0x7a), { min: 0, max: 8 }))}`
})

/** A drafting whose variable is a root's live source name, the decoder login's. */
const liveVariableGen: Gen<Drafting> = (source) => ({
	...source.draw(draftingGen),
	variable: source.draw(variableGen("live"))
})

/** A drafting as draftingGen draws one, `over`'s fields drawn as `over` draws them. */
const draftingWith =
	(over: { readonly [K in keyof Drafting]?: Gen<Drafting[K]> }): Gen<Drafting> =>
	(source) => {
		const drawn = source.draw(draftingGen)
		return {
			key: drawn.key,
			schema: over.schema === undefined ? drawn.schema : source.draw(over.schema),
			prefix: over.prefix === undefined ? drawn.prefix : source.draw(over.prefix),
			database: drawn.database,
			variable: over.variable === undefined ? drawn.variable : source.draw(over.variable)
		}
	}

/**
 * The drafting that reaches `feature` on every draw: a prefix of lowercase words, which parseRolePrefix admits, or
 * none; a schema whose first word is capitalized; an unknown variable; a variable drawn as a stem, a role's aside name
 * or a live source's; DBNAME, which a filling of it as a role's name under no prefix spells otherwise than the database.
 */
const draftingAt = (feature: DraftFeature): Gen<Drafting> => {
	switch (feature) {
		case "a prefix":
			return draftingWith({ prefix: map(wordsGen, (p) => Option.some(Str.toLowerCase(p))) })
		case "no prefix":
			return draftingWith({ prefix: constant(Option.none()) })
		case "a capitalized schema spelling":
			return draftingWith({
				schema: map(wordsGen, (w) => `${Str.toUpperCase(Str.slice(0, 1)(w))}${Str.slice(1)(w)}`)
			})
		case "an unknown variable":
			return unknownVariableGen
		case "a stem variable":
			return draftingWith({ variable: variableGen("stem") })
		case "an aside variable":
			return draftingWith({ variable: variableGen("aside") })
		case "a live source variable":
			return liveVariableGen
		case "the database variable":
			return draftingWith({ variable: variableGen("database") })
	}
}

/** The drawn draftings, aimed at each situation (draftingAt). */
export const draftingSpace: Aimed<Drafting, DraftFeature> = aimed(draftingGen, {
	"a prefix": draftingAt("a prefix"),
	"no prefix": draftingAt("no prefix"),
	"a capitalized schema spelling": draftingAt("a capitalized schema spelling"),
	"an unknown variable": draftingAt("an unknown variable"),
	"a stem variable": draftingAt("a stem variable"),
	"an aside variable": draftingAt("an aside variable"),
	"a live source variable": draftingAt("a live source variable"),
	"the database variable": draftingAt("the database variable")
})

/**
 * How a case's variable is drawn: a stem's shape, a role's aside name, an object's aside name, which spells its
 * object's name before its digest and names no role, a root's live source name, DBNAME's letters, or any characters.
 */
type VariableKind = "stem" | "aside" | "objectAside" | "live" | "database" | "drawn"

export type DraftFeature =
	| "a prefix"
	| "no prefix"
	| "a capitalized schema spelling"
	| "an unknown variable"
	| "a stem variable"
	| "an aside variable"
	| "a live source variable"
	| "the database variable"

/** One lowercase conversion: a letter, then letters and digits, in words joined by single underscores. */
const conversion = regex("^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$")

/** A name a migration sets a role aside under, by the specification: `__aside_` and a ten-character digest. */
const asideName = regex("^__aside_[a-z2-7]{10}$")

/** Whether a variable's name is a role's aside name by the specification, within 63 bytes. */
const isAside = (name: string): boolean => asideName.test(name) && name.length <= 63

/** A live source's name, by the specification: `__live_` and a ten-character digest. */
const liveName = regex("^__live_[a-z2-7]{10}$")

/** Whether a variable's name is a live source's name by the specification, within 63 bytes. */
const isLive = (name: string): boolean => liveName.test(name) && name.length <= 63

/** The features a role variable's name notes: the form the specification reads it in. */
const roleFeatures = (name: string): ReadonlyArray<DraftFeature> =>
	isStem(name)
		? ["a stem variable"]
		: [isAside(name) ? "an aside variable" : "a live source variable"]

/** An installation key by the specification: a lowercase letter, then lowercase letters and digits. */
const keyText = regex("^[a-z][a-z0-9]*$")

/**
 * Whether a variable's name is a stem by the specification: an installation key (not `pg` or `grizzle`, at most 53
 * bytes so `__grizzle_<key>` fits 63) and a conversion, joined by `__`.
 */
const isStem = (name: string): boolean =>
	Option.match(Str.indexOf("__")(name), {
		onNone: () => false,
		onSome: (at) => {
			const key = Str.slice(0, at)(name)
			return (
				keyText.test(key) &&
				key !== "pg" &&
				key !== "grizzle" &&
				key.length <= 53 &&
				conversion.test(Str.slice(at + 2)(name))
			)
		}
	})

/** `statement` with each variable `:"<name>"` spelled as `spell` spells its name: psql's interpolation of it. */
const interpolated = (statement: string, spell: (name: string) => string): string => {
	let out = ""
	let from = 0
	for (const m of Str.matchAll(variables)(statement)) {
		const start = m.index ?? from
		out += `${Str.slice(from, start)(statement)}${spell(m[1] ?? "")}`
		from = start + m[0].length
	}
	return `${out}${Str.slice(from)(statement)}`
}

/** Each variable of a drafted statement: a colon no colon precedes, before a double quote, and its name. */
const variables = regex('(?<!:):"([^"]*)"', "g")

/** A drafted folder's name: its ordinal, a numeral of no leading zero, then its name. */
const folderName = regex("^[1-9][0-9]*_")

/** A CREATE ROLE statement's role, as it is written. */
const createdRole = regex("^\\s*CREATE ROLE (\\S+)", "m")

export const draftCase = (d: Drafting, c: Case<DraftFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const shop = shopV1(d.schema, "full")
			const dir = yield* workspace("variables")
			const config = defineConfig({
				installations: {
					[d.key]: () => Promise.resolve({ schema: shop.schema, logins: [shop.server] })
				},
				migrations: "migrations",
				rolePrefixBytes: 0,
				planAdvice: "pinned",
				connection: Effect.succeed(offlineOwner)
			})
			const ran = yield* cliOver(dir, config, ["generate", configName])
			assert.equal(ran.code, 0, `grizzle generate: ${ran.stderr}`)
			if (d.schema !== Str.toLowerCase(d.schema)) {
				c.note("a capitalized schema spelling")
			}
			const root = `${dir}/migrations/${d.key}`
			const entries = yield* fs.readDirectory(root)
			const statements: Array<string> = []
			for (const folder of Arr.filter(entries, (f) => folderName.test(f))) {
				const files = yield* fs.readDirectory(`${root}/${folder}`)
				for (const file of Arr.filter(files, Str.endsWith(".sql"))) {
					const text = yield* fs.readFileString(`${root}/${folder}/${file}`)
					for (const statement of splitStatements(text)) {
						statements.push(statement)
					}
				}
			}
			assert.ok(statements.length > 0, "the folder holds statements")
			const space: RoleSpace = Option.match(d.prefix, {
				onNone: () => ({ kind: "stems" }),
				onSome: (p) => {
					const parsed = parseRolePrefix(p)
					return parsed.ok ? { kind: "prefixed", prefix: parsed.value } : { kind: "stems" }
				}
			})
			c.note(space.kind === "prefixed" ? "a prefix" : "no prefix")
			for (const statement of statements) {
				const plain = resolveVariables(statement, { database: "DBNAME", roles: { kind: "stems" } })
				assert.ok(plain.ok, `the statement fills under no prefix: ${statement}`)
				assert.equal(
					plain.value,
					interpolated(statement, quoteIdent),
					"filled under no prefix, each variable is its name quoted"
				)
				const filled = resolveVariables(statement, { database: d.database, roles: space })
				assert.ok(filled.ok, `the statement fills under the space: ${statement}`)
				assert.equal(
					filled.value,
					interpolated(statement, (name) =>
						name === "DBNAME"
							? quoteIdent(d.database)
							: quoteIdent(space.kind === "prefixed" ? `${space.prefix}__${name}` : name)
					),
					"filled under the space, each role variable is its role and the database's its name"
				)
			}
			unorderedEqual(
				Arr.flatMap(statements, (s) => {
					const m = createdRole.exec(s)
					return m?.[1] === undefined ? [] : [m[1]]
				}),
				[
					...Arr.map(
						[shop.server, shop.reader, shop.writer],
						(w) => `:${quoteIdent(roleNameOf(w, d.key, { kind: "stems" }))}`
					),
					`:${quoteIdent(identifierOf(identity.liveSource(d.key)))}`
				],
				"every CREATE ROLE names a stem of the login or its roles, or the decoder login, by its variable"
			)
			const probe = resolveVariables(`SELECT :${quoteIdent(d.variable)}`, {
				database: d.database,
				roles: space
			})
			const role = space.kind === "prefixed" ? `${space.prefix}__${d.variable}` : d.variable
			if (isStem(d.variable) || isAside(d.variable) || isLive(d.variable)) {
				c.noteAll(roleFeatures(d.variable))
				assert.deepEqual(
					probe,
					role.length <= 63
						? { ok: true, value: `SELECT ${quoteIdent(role)}` }
						: {
								ok: false,
								error: {
									kind: "roleTooLong",
									name: d.variable,
									role,
									bytes: role.length,
									limit: 63
								}
							},
					`the role's name ${d.variable} fills as its role under the space`
				)
			} else if (d.variable === "DBNAME") {
				c.note("the database variable")
				assert.deepEqual(
					probe,
					{ ok: true, value: `SELECT ${quoteIdent(d.database)}` },
					"DBNAME fills as the database"
				)
			} else {
				c.note("an unknown variable")
				assert.deepEqual(
					probe,
					{ ok: false, error: { kind: "unknownVariable", name: d.variable } },
					`the variable ${d.variable} is neither DBNAME nor a role's name, refused as unknown`
				)
			}
		})
	)
