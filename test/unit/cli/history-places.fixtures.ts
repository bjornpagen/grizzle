import { assert } from "@bjornpagen/testing/assert"
import { characterOf, element, type Gen, oneOf, string } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { type Array as Arr, Effect } from "effect"
import { historyPlaces } from "#cli/files-check.ts"
import {
	identifierOf,
	identity,
	parseInstallationKey,
	parseSchemaName
} from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	formerLayouts,
	formerLedgerName,
	type LedgerPlace
} from "#compiler/deploy/ledger/ledger.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"

/** One case: the installation's key, a level of it, and the place its first folder lays the ledger at. */
export interface Placed {
	readonly key: string
	readonly level: string
	readonly layout: LedgerPlace
}

/** The lowercase letters a key and a level's later characters are drawn from. */
const lower = characterOf(["a", "b", "c", "m", "q", "t", "z"])

/** A key the rule admits: a lowercase letter, then up to three lowercase letters or digits. */
const keyGen: Gen<string> = (source) =>
	`${source.draw(lower)}${source.draw(string(oneOf([lower, characterOf(["1", "9"])]), { min: 0, max: 3 }))}`

/** A level's declared name: an uppercase letter, then up to six lowercase letters. */
const levelGen: Gen<string> = (source) =>
	`${source.draw(characterOf(["C", "Q", "T"]))}${source.draw(string(lower, { min: 0, max: 6 }))}`

/** Each place a first folder may lay the ledger at: each former layout (ledger.ts formerLayouts), or the internals. */
const places: Arr.NonEmptyReadonlyArray<LedgerPlace> = ["internals", ...formerLayouts]

/** A drawn case: a key, a level and a place. */
export const placedGen: Gen<Placed> = (source) => ({
	key: source.draw(keyGen),
	level: source.draw(levelGen),
	layout: source.draw(element(places))
})

/** The statement that creates the table `name`. */
const creates = (name: ObjectName): string =>
	`CREATE TABLE ${quoteIdent(name.schema)}.${quoteIdent(name.name)} (folder text)`

/**
 * Where historyPlaces stands a history whose first folder lays the ledger at `layout`: rooted in the key's own schema,
 * prefixed in its internals schema, or, at the internals, in neither, a table of the former ledger's name in the
 * level's schema beside it, so a reader rooted at a level's schema would read it rooted.
 */
export const placedCase = (placed: Placed, c: Case<LedgerPlace>) =>
	Effect.sync(() => {
		const key = parseInstallationKey(placed.key)
		const level = parseSchemaName(placed.level)
		assert.ok(key.ok && level.ok, `${placed.key} and ${placed.level} are admitted`)
		const levelSchema: string = identifierOf(identity.schema(key.value, level.value))
		const statements =
			placed.layout === "internals"
				? [creates(formerLedgerName(levelSchema, "rooted"))]
				: [creates(formerLedgerName(placed.key, placed.layout))]
		const [first] = historyPlaces(key.value, [[{ name: "01-structure.sql", statements }]])
		assert.ok(first !== undefined, "one folder, one place")
		assert.equal(
			first.before,
			placed.layout,
			"the history starts where its first folder laid the ledger"
		)
		c.note(placed.layout)
	})
