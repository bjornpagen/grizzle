/**
 * A folder's former role names (packages/engine/src/deploy/render/variables.ts, core/identity.ts RoleNaming): the
 * names an installation gave its roles before it had a key, `<lead>__<conversion>`, read as former roles only under the
 * record's naming of a folder before the crossing or of the crossing itself, and filled under the space the crossing
 * binds; every stem under the connection's space, whatever the naming.
 *
 * Property, against the specification spelled here apart from the code under test, for each connection space and
 * each former space drawn: a former name under the record's lead fills under the bound former space; the same text
 * under the keyed naming is refused as an unknown variable; a stem fills under the connection's space under either
 * naming; a former name with no bound space is refused as formerUnbound; and a lead the key also is reads by the
 * folder's naming, never by the text.
 *
 * Features: each of those.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { parseRolePrefix, type RoleNaming, type RoleSpace } from "#compiler/core/identity.ts"
import { fillStatement, variablesOf } from "#compiler/deploy/render/variables.ts"

type FormerFeature =
	| "a former name under the record's lead"
	| "the same text under the keyed naming"
	| "a stem under either naming"
	| "a former name with no bound space"
	| "a lead the key also is"

const features: readonly [FormerFeature, ...Array<FormerFeature>] = [
	"a former name under the record's lead",
	"the same text under the keyed naming",
	"a stem under either naming",
	"a former name with no bound space",
	"a lead the key also is"
]

const prefixed = (text: string): RoleSpace => {
	const prefix = parseRolePrefix(text)
	if (!prefix.ok) {
		throw new Error(`${text} is a role prefix`)
	}
	return { kind: "prefixed", prefix: prefix.value }
}

/** A role's name under `space`, by the specification: the name itself, or `<prefix>__<name>`, quoted. */
const roleUnder = (space: RoleSpace, name: string): string =>
	`"${space.kind === "stems" ? name : `${space.prefix}__${name}`}"`

interface Drawn {
	readonly feature: FormerFeature
	readonly connection: RoleSpace
	readonly former: RoleSpace
}

const drawnGen: Gen<Drawn> = (source) => ({
	feature: source.draw(element(features)),
	connection: source.draw(element<RoleSpace>([{ kind: "stems" }, prefixed("c")])),
	former: source.draw(element<RoleSpace>([{ kind: "stems" }, prefixed("timeback")]))
})

const keyed: RoleNaming = { kind: "keyed" }
const formerOf = (lead: string): RoleNaming => ({ kind: "former", leads: [lead] })

/** `statement` read under `naming` and filled under the connection's space and the bound former one, or the fault. */
const filledUnder = (statement: string, naming: RoleNaming, d: Drawn, bound: boolean): unknown => {
	const read = variablesOf(statement, naming)
	return read.ok
		? fillStatement(
				read.value,
				{ database: "d", roles: d.connection },
				bound ? { kind: "bound", space: d.former } : { kind: "unbound" }
			)
		: read
}

const rename = 'ALTER ROLE :"timeback_lists__reader" RENAME TO :"qti__reader"'

/** A folder's former role names fill under the bound former space only under the record's naming, and stems under the connection's. */
export const aFoldersFormerRoleNamesFillUnderTheBoundFormerSpaceOnlyUnderTheRecordsNaming =
	property.exhaust(finite(drawnGen), {
		box: "each feature under two connection spaces and two former spaces",
		needs: {},
		situations: features satisfies ReadonlyArray<Reached<FormerFeature>>,
		check: (_, c: Case<FormerFeature>) => (d) =>
			Effect.sync(() => {
				c.note(d.feature)
				switch (d.feature) {
					case "a former name under the record's lead":
						assert.deepEqual(
							filledUnder(rename, formerOf("timeback_lists"), d, true),
							Result.ok(
								`ALTER ROLE ${roleUnder(d.former, "timeback_lists__reader")} RENAME TO ${roleUnder(d.connection, "qti__reader")}`
							),
							"the former name fills under the bound former space, the stem under the connection's"
						)
						return
					case "the same text under the keyed naming":
						assert.deepEqual(
							filledUnder(rename, keyed, d, true),
							Result.err({ kind: "unknownVariable", name: "timeback_lists__reader" }),
							"with no record of the lead, the former name is no variable"
						)
						return
					case "a stem under either naming":
						for (const naming of [keyed, formerOf("timeback_lists")]) {
							assert.deepEqual(
								filledUnder('GRANT :"qti__reader" TO :"qti__writer"', naming, d, true),
								Result.ok(
									`GRANT ${roleUnder(d.connection, "qti__reader")} TO ${roleUnder(d.connection, "qti__writer")}`
								),
								"a stem fills under the connection's space"
							)
						}
						return
					case "a former name with no bound space":
						assert.deepEqual(
							filledUnder(rename, formerOf("timeback_lists"), d, false),
							Result.err({ kind: "formerUnbound", name: "timeback_lists__reader" }),
							"a former name with no bound space fills nothing"
						)
						return
					case "a lead the key also is":
						assert.deepEqual(
							filledUnder('GRANT USAGE ON SCHEMA s TO :"qti__reader"', formerOf("qti"), d, true),
							Result.ok(`GRANT USAGE ON SCHEMA s TO ${roleUnder(d.former, "qti__reader")}`),
							"under the record's naming, the lead's name is a former role's"
						)
						assert.deepEqual(
							filledUnder('GRANT USAGE ON SCHEMA s TO :"qti__reader"', keyed, d, true),
							Result.ok(`GRANT USAGE ON SCHEMA s TO ${roleUnder(d.connection, "qti__reader")}`),
							"under the keyed naming, the same text is the key's stem"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "the folder's naming decides a former name, the bound space fills it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\tif (isFormerName(name, naming)) {",
				replacement: "\tif (false) {",
				why: "A former name is never read as one; the property fails at a former name under the record's lead."
			},
			{
				file: "packages/engine/src/deploy/render/variables.ts",
				original:
					'\tconst space = variable.form === "former" && former.kind === "bound" ? former.space : names.roles',
				replacement: "\tconst space = names.roles",
				why: "A former name fills under the connection's space; the property fails where the former space is another."
			}
		]
	})
