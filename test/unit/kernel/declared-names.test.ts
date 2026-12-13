/**
 * The naming door's byte limit on declared names (core/identity.ts parseDeclaredName): a declared name is admitted
 * exactly when its conversion, its segments lowercased and joined by single underscores, fits maxIdentifierBytes, and
 * an admitted name names its table by exactly that conversion, never cut. The oracle is the generator's own segments:
 * a name is spelled from words, acronyms and digit runs, each run of them joined so the door's boundary rule splits it
 * back into them (a capital after a lowercase letter, an acronym's last capital before a lowercase letter, a digit run
 * against a letter, an underscore), so the conversion is known before the door reads it. Lengths are steered to the
 * limit: a name's conversion ends at a drawn target byte count around 63, the last word sized to meet it.
 *
 * Every builder that takes a declared name for an object grizzle installs under its conversion (the dynamic door's
 * relations and rosters, derived relations, schemas and levels, domains) refuses a name past the limit where it is
 * built, IdentifierTooLong naming the name, its conversion and the conversion's bytes, and builds one within it: no
 * value carries a name a later stage must refuse for a reason it cannot name (a closed id over a roster resolves its
 * roster by name). Same oracle, the generator's segments.
 *
 * Features: a conversion under the limit, at it, one byte past and far past, and two names at the limit apart; each
 * builder building a name and refusing one, and a name within the limit whose conversion passes it.
 *
 * A closed-id field of every heading a view may show, an ordinary relation's, a derived relation's and a role query
 * entry's, is admitted exactly when its conversion fits closedIdFieldBytes, PostgreSQL's identifier less `_name`, so the
 * decoded column `<field>_name` each view shows beside its code fits; past it, DecodedColumnTooLong at the field where
 * its heading is declared (core/identity.ts DeclaredNamespace declareClosedId), naming the relation, the field, its
 * conversion, its bytes and the budget: an ordinary relation's schema refused where it is owned, a query entry's role
 * where it is read, and a derived relation kept live, its table refusing it. Any other field takes the identifier
 * whole. The box: each heading, a closed id and a plain field, at every conversion from one under the budget to the
 * identifier. Oracle: the budget, and the conversion the box spells. And the decoded column is a column of its heading:
 * a field beside a closed id that converts to its decoded column is refused in every heading as two columns of one
 * identifier (IdentifierCollision, naming it). Oracle: the decoded column's spelling, the field's conversion and
 * `_name`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import {
	closedIdFieldBytes,
	maxIdentifierBytes,
	conversionOf,
	identity,
	parseDeclaredName
} from "#compiler/core/identity.ts"
import { int4, variant } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import { ownedInput } from "#test/support/policy.ts"
import {
	type BuilderFeature,
	builderSituations,
	builderSpace,
	builtNamed,
	fieldNamedSpace,
	type HeadingKind,
	headingKinds,
	type InternalsFeature,
	internalsSituations,
	internalsWords,
	judgedHeading,
	type LimitFeature,
	limitSpace,
	pgSystemColumns,
	situationOf,
	type SystemColumnFeature,
	systemColumnSituations,
	variantNamedSpace
} from "#test/unit/kernel/declared-names.fixtures.ts"

/**
 * The naming door's byte limit admits a declared name exactly when its conversion fits, and names its table by that
 * conversion, whole.
 *
 * @limitKind derived
 * @derivation floor 100, a quarter of 400, its suite's count before the conversion (unit/kernel/declared-name-limit,
 *   Vitest at grizzle 4ca3036a)
 */
export const theNamingDoorsByteLimitAdmitsADeclaredNameExactlyWhenItsConversionFitsAndNamesItsTableByThatConversionWhole =
	property.explore(limitSpace, {
		needs: {},
		check: (_, c: Case<LimitFeature>) => (names) =>
			Effect.sync(() => {
				const identifiers = Arr.map(names, ({ declared, converted }) => {
					assert.equal(conversionOf(declared), converted, declared)
					const bytes = Buffer.byteLength(converted)
					c.note(situationOf(bytes))
					const parsed = parseDeclaredName(declared)
					assert.equal(parsed.ok, bytes <= maxIdentifierBytes, declared)
					if (!parsed.ok) {
						return undefined
					}
					const table = identity.table(parsed.value)
					assert.equal(table.form, "readable", declared)
					assert.equal<string>(table.identifier, converted, declared)
					return table.identifier
				})
				const [[a, b], [x, y]] = [names, identifiers]
				if (x !== undefined && y !== undefined) {
					assert.equal(x === y, a.converted === b.converted, `${a.declared} beside ${b.declared}`)
					if (
						x !== y &&
						Buffer.byteLength(x) === maxIdentifierBytes &&
						Buffer.byteLength(y) === maxIdentifierBytes
					) {
						c.note("two at the limit apart")
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the generator's own segments, lowercased and joined by underscores, and the limit on their bytes"
		},
		budget: { floor: 100 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'\treturn bytes > maxIdentifierBytes\n\t\t? Result.err({ kind: "length", conversion, bytes })',
				replacement:
					'\treturn bytes >= maxIdentifierBytes\n\t\t? Result.err({ kind: "length", conversion, bytes })',
				why: "A conversion of exactly maxIdentifierBytes is refused; the byte-limit property fails."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					"\t\t\t\t(upperUnit(c) && lowerUnit(prev)) ||\n\t\t\t\t(upperUnit(c) && upperUnit(prev) && lowerUnit(next))\n",
				replacement: "\t\t\t\t(upperUnit(c) && lowerUnit(prev))\n",
				why: "An acronym's last capital stays with it before a lowercase letter (HTTPRoute one segment), so a conversion is not the generator's segments; the byte-limit property fails."
			}
		]
	})

/**
 * Every builder of a declared name builds a name whose conversion fits the limit, and refuses one past it where it is
 * built: IdentifierTooLong naming the name, its conversion and the conversion's bytes.
 */
export const everyBuilderOfADeclaredNameBuildsOneWithinTheLimitAndRefusesOnePastItWhereItIsBuilt =
	property.explore(builderSpace, {
		needs: {},
		situations: builderSituations satisfies ReadonlyArray<Reached<BuilderFeature>>,
		check:
			(_, c: Case<BuilderFeature>) =>
			([builder, { declared, converted }]) =>
				Effect.sync(() => {
					assert.equal(conversionOf(declared), converted, declared)
					const bytes = Buffer.byteLength(converted)
					const situation = situationOf(bytes)
					if (situation !== "under the limit") {
						c.note(situation)
					}
					if (bytes <= maxIdentifierBytes) {
						builtNamed(builder, declared)
						c.note(`${builder} built`)
						return
					}
					if (Buffer.byteLength(declared) <= maxIdentifierBytes) {
						c.note("a name within the limit whose conversion passes it")
					}
					const { reason } = throwsRefused(
						() => builtNamed(builder, declared),
						"IdentifierTooLong",
						`${builder} ${declared}`
					)
					assert.deepEqual(
						[reason.identifier, reason.bytes, reason.limit],
						[converted, bytes, maxIdentifierBytes],
						`${builder} ${declared}`
					)
					assert.ok(
						Str.includes(declared)(reason.declaration),
						`${builder}'s refusal names ${declared}: ${reason.declaration}`
					)
					c.note(`${builder} refused`)
				}),
		oracle: {
			kind: "specification",
			name: "the generator's own segments, lowercased and joined by underscores, and the limit on their bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/relation.ts",
				original: '\tconst rosterName = admittedName(name, naming, label, "roster")',
				replacement: '\tconst rosterName = requireName(name, label, "a roster name")',
				why: "closed.ordered and closed.unordered take any storable name, as they did: a roster past the limit builds, typed under no roster, and a closed id over it is refused when its schema compiles as no closed relation of its name, never as a name too long (metis's catalog-sync refusal); the builder property fails at a roster past the limit."
			}
		]
	})

/**
 * A relation's field is admitted exactly when its conversion is none of PostgreSQL's system columns: a schema whose
 * relation declares a field named after one, in any spelling whose conversion is the column's, is refused when it
 * compiles, MalformedDescription at the field, where PostgreSQL would refuse its table (42701); a
 * name one step from one, a digit after it, a letter before it or the column cut in two, is admitted, as is any other.
 *
 * @limitKind derived
 * @owner test/unit/kernel/declared-names.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property; steered, one case per
 *   situation: each steered case reaches the situation its turn aims at by construction (declared-names.fixtures.ts
 *   fieldNamedSpace, the column spelled so its conversion is its own, or a twelve-byte name of segments), and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations
 */
export const aRelationsFieldIsAdmittedExactlyWhenItsConversionIsNoneOfPostgreSQLsSystemColumns =
	property.explore(fieldNamedSpace, {
		needs: {},
		situations: systemColumnSituations satisfies ReadonlyArray<Reached<SystemColumnFeature>>,
		check: (_, c: Case<SystemColumnFeature>) => (field) =>
			Effect.sync(() => {
				assert.equal(conversionOf(field.declared), field.converted, field.declared)
				const owned = ownedInput(
					schema("Named", [relation("R", { id: int4, [field.declared]: int4 }, ["id"])], [])
				)
				const system = Arr.findFirst(pgSystemColumns, (s) => s === field.converted)
				if (system._tag === "None") {
					assert.equal(owned.ok ? undefined : owned.error.reason, undefined, field.declared)
					c.note("admitted")
					return
				}
				if (owned.ok) {
					return assert.fail(`a field ${field.declared} is refused`)
				}
				const reason = owned.error.reason
				assert.equal(reason._tag, "MalformedDescription", field.declared)
				if (reason._tag !== "MalformedDescription") {
					return
				}
				assert.deepEqual(reason.at.path, ["R", field.declared], "the refusal is at the field")
				c.note(`${system.value} refused`)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's system columns, as src/backend/catalog/heap.c's SysAtt spells them, which a table refuses a column of (42701)"
		},
		budget: { floor: 50, steered: systemColumnSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\t\treturn new DeclaredNamespace(what, systemColumns)",
				replacement: "\t\treturn new DeclaredNamespace(what, noneHeld)",
				why: "A relation's columns hold no system column, so a field named cmax compiles and PostgreSQL refuses its table (42701); the system-column property fails."
			}
		]
	})

/**
 * A variant is admitted exactly when its conversion is none of the words grizzle fixes in an installation's internals
 * schema, where its domain stands beside them: a schema declaring a variant named after one, a `Ledger` or a `Sessions`,
 * is refused when it compiles, MalformedDescription at the variant, where its domain would name grizzle's own object;
 * a name one step from one, a letter before it or a digit after it, is admitted, as is any other.
 *
 * @limitKind derived
 * @owner test/unit/kernel/declared-names.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, as the system-column property's, its twin over another namespace's held names; steered, one
 *   case per situation: each steered case reaches the situation its turn aims at by construction
 *   (declared-names.fixtures.ts variantNamedSpace, a word spelled so its conversion is the word, a near name, or a
 *   twelve-byte name of segments)
 */
export const aVariantIsAdmittedExactlyWhenItsConversionIsNoneOfTheInternalsSchemasFixedWords =
	property.explore(variantNamedSpace, {
		needs: {},
		situations: internalsSituations satisfies ReadonlyArray<Reached<InternalsFeature>>,
		check: (_, c: Case<InternalsFeature>) => (named) =>
			Effect.sync(() => {
				const Arm = closed.unordered("Arm", ["held", "bare"])
				const V = variant(named.declared, Arm, { held: { n: int4 }, bare: {} })
				const owned = ownedInput(
					schema("Named", [Arm, V, relation("R", { id: int4, v: V }, ["id"])], [])
				)
				if (!internalsWords.has(named.converted)) {
					assert.equal(owned.ok ? undefined : owned.error.reason, undefined, named.declared)
					c.note(named.drawn === "near" ? "near admitted" : "other admitted")
					return
				}
				if (owned.ok) {
					return assert.fail(`a variant ${named.declared} is refused`)
				}
				assert.equal(owned.error.reason._tag, "MalformedDescription", named.declared)
				c.note("word refused")
			}),
		oracle: {
			kind: "specification",
			name: "the words grizzle fixes in an installation's internals schema, as the naming door spells them"
		},
		budget: { floor: 50, steered: internalsSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\t\tdeclareName(this.#internalsNames, declared, "variant", v.loc)',
				replacement:
					'\t\t\t\tdeclareName(DeclaredNamespace.of("variant"), declared, "variant", v.loc)',
				why: "A variant is declared in no namespace holding the internals words, so a variant Ledger compiles and its domain takes the name of the installation's ledger; the internals-word property fails."
			}
		]
	})

/** What a cell of the closed-id box reaches: its heading, its kind of field, and whether its heading is admitted. */
type DecodedFeature =
	`${HeadingKind} ${"closed id admitted" | "closed id refused" | "plain field admitted"}`

const decodedSituations = Arr.flatMap(
	headingKinds,
	(h) => [`${h} closed id admitted`, `${h} closed id refused`, `${h} plain field admitted`] as const
)

/**
 * A closed-id field of every heading is admitted exactly when its decoded column fits PostgreSQL's identifier; past it,
 * DecodedColumnTooLong at the field where its heading is declared, naming the relation, the field, its conversion and
 * the budget.
 */
export const aClosedIdFieldOfEveryHeadingIsAdmittedExactlyWhenItsDecodedColumnFitsAndRefusedWhereItsHeadingIsDeclared =
	property.exhaust(
		finite((source) => ({
			heading: source.draw(element(headingKinds)),
			closedField: source.draw(element([true, false] as const)),
			bytes: source.draw(int(closedIdFieldBytes - 1, maxIdentifierBytes))
		})),
		{
			needs: {},
			situations: decodedSituations satisfies ReadonlyArray<Reached<DecodedFeature>>,
			check:
				(_, c: Case<DecodedFeature>) =>
				({ heading, closedField, bytes }) =>
					Effect.sync(() => {
						const field = `f${Str.repeat(bytes - 1)("x")}`
						assert.equal(Buffer.byteLength(conversionOf(field)), bytes, field)
						const what = `${heading} Swatch.${field}`
						const judged = judgedHeading(heading, { [field]: closedField ? "closed id" : "plain" })
						if (closedField && bytes > closedIdFieldBytes) {
							const { reason } = refused(judged, "DecodedColumnTooLong", what)
							assert.deepEqual(
								[
									reason.relation,
									reason.field,
									reason.conversion,
									reason.bytes,
									reason.limit,
									Arr.last(reason.at.path)
								],
								["Swatch", field, field, bytes, closedIdFieldBytes, Option.some(field)],
								what
							)
							c.note(`${heading} closed id refused`)
							return
						}
						succeeded(judged, what)
						if (closedField) {
							assert.ok(
								Buffer.byteLength(identity.decodedColumn(field).identifier) <= maxIdentifierBytes,
								`${what}'s decoded column fits`
							)
						}
						c.note(`${heading} ${closedField ? "closed id admitted" : "plain field admitted"}`)
					}),
			oracle: {
				kind: "specification",
				name: "the budget, PostgreSQL's identifier less _name, and the conversion the box spells"
			},
			box: "each heading a view may show, a closed id and a plain field, at every conversion from one byte under the closed id's budget to the identifier's whole",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/identity.ts",
					original: "\t\t\tif (bytes > closedIdFieldBytes) {\n",
					replacement: "\t\t\tif (bytes > maxIdentifierBytes) {\n",
					why: "A closed-id field is held to the identifier's whole bytes, not its decoded column's: a field of 59 to 63 bytes is admitted in every heading, and its decoded column passes PostgreSQL's identifier."
				},
				{
					file: "packages/engine/src/analysis/derived/analyze.ts",
					original: '\t\t\t\tbaseOf(c.type).carrier === "code"\n',
					replacement: "\t\t\t\tfalse\n",
					why: "A derived relation's and a query entry's heading declare no closed id's decoded column, as before this rule held of them: a closed id of 59 to 63 bytes is stored and shown, its decoded column past PostgreSQL's identifier, which PostgreSQL cuts short."
				},
				{
					file: "packages/engine/src/schema/own.ts",
					original: "\t\tclosedIdBase(desc) === undefined\n",
					replacement: "\t\ttrue\n",
					why: "An ordinary relation's fields declare no closed id's decoded column: a closed id of 59 to 63 bytes is owned, its decoded column past PostgreSQL's identifier."
				}
			]
		}
	)

/** What a heading of a closed id beside a field converting to its decoded column reaches: each heading refused. */
type BesideFeature = `${HeadingKind} refused`

/**
 * A closed id's decoded column is a column of its heading: a field beside it converting to it, `<field>Name` beside
 * `field`, is refused in every heading, IdentifierCollision naming the decoded column's identifier.
 */
export const aClosedIdsDecodedColumnIsAColumnOfEveryHeadingSoAFieldConvertingToItIsRefused =
	property.exhaust(
		finite((source) => source.draw(element(headingKinds))),
		{
			needs: {},
			situations: Arr.map(headingKinds, (h) => `${h} refused` as const) satisfies ReadonlyArray<
				Reached<BesideFeature>
			>,
			check: (_, c: Case<BesideFeature>) => (heading) =>
				Effect.sync(() => {
					const { reason } = refused(
						judgedHeading(heading, { shade: "closed id", shadeName: "plain" }),
						"IdentifierCollision",
						heading
					)
					assert.equal(reason.identifier, "shade_name", heading)
					c.note(`${heading} refused`)
				}),
			oracle: {
				kind: "specification",
				name: "the decoded column's spelling, its field's conversion and _name, and a namespace's one name per conversion"
			},
			box: "each heading a view may show, a closed id shade beside a field shadeName",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/identity.ts",
					original:
						'\t\t\treturn Result.flatMap(this.#take(name, conversion, "field", loc), () =>\n\t\t\t\tResult.map(\n\t\t\t\t\tthis.#take(\n',
					replacement:
						'\t\t\treturn Result.flatMap(this.#take(name, conversion, "field", loc), () =>\n\t\t\t\tResult.map(\n\t\t\t\t\t((..._taken) => Result.ok(_taken))(\n',
					why: "A closed id's decoded column takes no conversion of its heading: a field converting to it is admitted, and each view shows two columns of one identifier, which PostgreSQL refuses (42701)."
				}
			]
		}
	)
