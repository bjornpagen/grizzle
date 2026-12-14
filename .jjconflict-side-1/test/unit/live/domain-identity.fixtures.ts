/**
 * What the property of domain-identity.test.ts reads: a login over consumer domains of each shape (an opaque id, free
 * prose, a domain over the prose and one over that, a domain over grizzle's natural, an integer domain a range's
 * endpoint is of) beside grizzle's natural itself, each a field's and a parameter's type at every place a served
 * program's wire holds a scalar; a second installation declaring a domain of the prose's name; the places a case reads;
 * and the leaves its served file and its OpenAPI document state there.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, String as Str } from "effect"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import type { WireField, WireHeading, WireParam } from "#compiler/live/shape.ts"
import { domainsKeyword, type WireCarrierSpec, type WireScalar } from "#compiler/live/wire.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { domain, int4, natural, range, variant } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { ServedFile, ServedMember } from "#compiler/served/forms.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"
import { fullWorld } from "#test/support/worlds.ts"

const learnerKey = Symbol("LearnerId")
/** An opaque id: a text a door must never rewrite. */
const LearnerId = domain(
	learnerKey,
	"LearnerId",
	str.and(str.bytes(64), str.regex("^[A-Za-z0-9_]+$", "u"))
)

const proseKey = Symbol("Prose")
/** Free prose: a text a door may normalize. */
const Prose = domain(proseKey, "Prose", str.bytes(800))

const titleKey = Symbol("Title")
/** A domain over the prose. */
const Title = domain(titleKey, "Title", Prose)

const shortKey = Symbol("ShortTitle")
/** A domain over the domain over the prose. */
const ShortTitle = domain(shortKey, "ShortTitle", Title)

const rankKey = Symbol("Rank")
/** A domain over grizzle's natural, whose chain names it alone. */
const Rank = domain(rankKey, "Rank", natural)

const dayKey = Symbol("Day")
/** An integer domain a range's endpoint is of. */
const Day = domain(dayKey, "Day", int4)

/** The tag of a remark, a variant whose arms hold a field of the id, the prose and the deepest domain. */
const RemarkKind = closed.unordered("RemarkKind", ["said", "by", "titled"])
const Remark = variant("Remark", RemarkKind, {
	said: { saidText: Prose },
	by: { byLearner: LearnerId },
	titled: { titledAs: ShortTitle }
})

/** A note: a learner's numbered note, a field of each domain, a natural count and a range of days. */
const Note = relation(
	"Note",
	{
		learnerOf: LearnerId,
		number: int4,
		noteText: Prose,
		noteTitle: Title,
		shortTitle: ShortTitle,
		rank: Rank,
		count: natural,
		days: range(Day),
		remark: Remark
	},
	["learnerOf", "number"]
)

const s = schema("DomainIdentity", [RemarkKind, Remark, Note], [])

/**
 * The login's programs: `notes`, a learner's notes read by a scalar parameter of the id; `given`, notes read through a
 * relation parameter whose columns are of each scalar domain, keyed by the id; `say`, a ChangeSet inserting the note
 * its scalar parameters give; `add`, a ChangeSet inserting the facts its call gives. Its one role writes Note, so its
 * refusals' witness names Note's fields.
 */
const programs = {
	notes: query(s).rule((r) => {
		const { number, noteText, noteTitle, shortTitle, rank, count, days, remark } = v(Note, "note")
		const learnerOf = param("learnerOf", LearnerId)
		return r
			.match(Note, {
				learnerOf,
				number,
				noteText,
				noteTitle,
				shortTitle,
				rank,
				count,
				days,
				remark
			})
			.find({ learnerOf, number, noteText, noteTitle, shortTitle, rank, count, days, remark })
	}),
	given: query(s).rule((r) => {
		const given = r.relation("given", {
			learnerOf: LearnerId,
			noteText: Prose,
			noteTitle: Title,
			shortTitle: ShortTitle,
			rank: Rank,
			count: natural
		})
		const { learnerOf, noteText, noteTitle, shortTitle, rank, count } = v(given, "given")
		const { number } = v(Note, "note")
		return r
			.match(given, { learnerOf, noteText, noteTitle, shortTitle, rank, count })
			.match(Note, { learnerOf, number })
			.find({ learnerOf, number, noteText, noteTitle, shortTitle, rank, count })
	}),
	say: ChangeSet.empty(s).insert(
		Note,
		query(s).rule((r) =>
			r.find({
				learnerOf: param("learnerOf", LearnerId),
				number: param("number", int4),
				noteText: param("noteText", Prose),
				noteTitle: param("noteTitle", Title),
				shortTitle: param("shortTitle", ShortTitle),
				rank: param("rank", Rank),
				count: param("count", natural),
				days: param("days", range(Day)),
				remark: param("remark", Remark)
			})
		)
	),
	add: ChangeSet.empty(s).insert(Note, [])
} as const

/** The case's login, over its one role (test/support/worlds.ts fullWorld). */
const login = fullWorld(s, programs, []).server

const otherProseKey = Symbol("OtherProse")
/** Another installation's domain of the prose's name: a domain of its own. */
const OtherProse = domain(otherProseKey, "Prose", str.bytes(800))
const Remarked = relation("Remarked", { at: int4, said: OtherProse }, ["at"])
const other = schema("OtherIdentity", [Remarked], [])

/** A login of the other installation, reading its prose. */
const otherLogin = fullWorld(
	other,
	{
		remarks: query(other).rule((r) => {
			const { at, said } = v(Remarked, "remarked")
			return r.match(Remarked, { at, said }).find({ at, said })
		})
	},
	[]
).server

/** Where a served program's wire holds a scalar, as a case reads it. */
const places = [
	"a scalar parameter",
	"a relation parameter's column",
	"a fact's field",
	"a read's field",
	"a read's key column",
	"a witness's field",
	"a variant arm's field",
	"a range's endpoint"
] as const

export type Place = (typeof places)[number]

/** The domains of the box, and grizzle's own natural, which names none. */
export type DomainKind =
	| "the id"
	| "the prose"
	| "the domain over the prose"
	| "the domain over that"
	| "the domain over natural"
	| "grizzle's natural"
	| "the day"

/**
 * What a leaf of a domain states: a carrier's spec alone; or the declared names of its chain, outermost first, over the
 * spec of its carrier.
 */
type Expected =
	| { readonly kind: "plain"; readonly carrier: WireCarrierSpec }
	| {
			readonly kind: "domain"
			readonly chain: readonly [string, ...ReadonlyArray<string>]
			readonly carrier: WireCarrierSpec
	  }

const text: WireCarrierSpec = { carrier: "text" }
const int8: WireCarrierSpec = { carrier: "int8" }

const expectations: { readonly [D in DomainKind]: Expected } = {
	"the id": { kind: "domain", chain: ["LearnerId"], carrier: text },
	"the prose": { kind: "domain", chain: ["Prose"], carrier: text },
	"the domain over the prose": { kind: "domain", chain: ["Title", "Prose"], carrier: text },
	"the domain over that": {
		kind: "domain",
		chain: ["ShortTitle", "Title", "Prose"],
		carrier: text
	},
	"the domain over natural": { kind: "domain", chain: ["Rank"], carrier: int8 },
	"grizzle's natural": { kind: "plain", carrier: int8 },
	"the day": { kind: "domain", chain: ["Day"], carrier: { carrier: "int4" } }
}

/** The field and parameter name of each domain in Note and the programs. */
const fieldNames: { readonly [D in DomainKind]: string } = {
	"the id": "learnerOf",
	"the prose": "noteText",
	"the domain over the prose": "noteTitle",
	"the domain over that": "shortTitle",
	"the domain over natural": "rank",
	"grizzle's natural": "count",
	"the day": "days"
}

/** The domains a place holds, at least one: what a case of the place may draw. */
type Held = readonly [DomainKind, ...ReadonlyArray<DomainKind>]

/** The scalar domains, each a field of Note, a parameter of `say` and a column of `given`'s relation parameter. */
const scalars: Held = [
	"the id",
	"the prose",
	"the domain over the prose",
	"the domain over that",
	"the domain over natural",
	"grizzle's natural"
]

const held: { readonly [P in Place]: Held } = {
	"a scalar parameter": scalars,
	"a relation parameter's column": scalars,
	"a fact's field": scalars,
	"a read's field": scalars,
	"a read's key column": ["the id"],
	"a witness's field": scalars,
	"a variant arm's field": ["the id", "the prose", "the domain over that"],
	"a range's endpoint": ["the day"]
}

/** Each variant arm field's name, of the domains a remark's arms hold. */
const armFieldOf = (d: DomainKind): string => {
	switch (d) {
		case "the id":
			return "byLearner"
		case "the prose":
			return "saidText"
		case "the domain over that":
			return "titledAs"
		case "the domain over the prose":
		case "the domain over natural":
		case "grizzle's natural":
		case "the day":
			return assert.fail(`no arm holds ${d}`)
	}
}

/** A case: a place, and a domain the login holds there; or another installation's domain of the prose's name. */
type IdentityCase =
	| { readonly kind: "place"; readonly place: Place; readonly domain: DomainKind }
	| { readonly kind: "another installation" }

export const caseGen: Gen<IdentityCase> = (source) => {
	const which = source.draw(element(["place", "another installation"] as const))
	if (which === "another installation") {
		return { kind: "another installation" }
	}
	const place = source.draw(element(places))
	return { kind: "place", place, domain: source.draw(element(held[place])) }
}

/** The scalar of a field, which every place a case reads holds. */
const scalarOf = (field: WireField<WireScalar>): WireScalar =>
	field.kind === "attachment" ? assert.fail("a scalar field, not an attachment") : field.scalar

/** The field named `name` of a heading. */
const fieldOf = (heading: WireHeading<WireScalar>, name: string): WireField<WireScalar> =>
	defined(
		Arr.findFirst(heading, (named) => named.name === name).pipe(Option.getOrUndefined),
		`the field ${name}`
	).field

/** The parameter named `name`. */
const paramOf = (
	params: ReadonlyArray<WireParam<WireScalar>>,
	name: string
): WireParam<WireScalar>["param"] =>
	defined(
		Arr.findFirst(params, (p) => p.name === name).pipe(Option.getOrUndefined),
		`the parameter ${name}`
	).param

/** The login's one role's member `program`. */
const memberOf = (file: ServedFile, program: string): ServedMember =>
	defined(
		Arr.findFirst(
			Arr.flatMap(file.roles, (role) => role.members),
			(member) => member.name === program
		).pipe(Option.getOrUndefined),
		`the program ${program}`
	)

/** The first heading of the record member `program` reads. */
const recordOf = (file: ServedFile, program: string): WireHeading<WireScalar> => {
	const wire = memberOf(file, program).wire.member
	return wire.shape === "write" ? assert.fail(`${program} reads`) : wire.record[0]
}

/**
 * Where a case reads its leaf in the OpenAPI document: its program, the section of the program's operation that states
 * it, and how its schema is found there, a property of its name, or a position of a read's key.
 */
interface Site {
	readonly program: keyof typeof programs
	readonly section: "body" | "events"
	readonly at:
		| { readonly kind: "property"; readonly name: string }
		| { readonly kind: "key"; readonly position: number }
}

/** The leaf a case reads in the served file's wire, and its site in the OpenAPI document. */
const servedLeaf = (
	file: ServedFile,
	place: Place,
	d: DomainKind
): { readonly leaf: WireScalar; readonly site: Site } => {
	const name = fieldNames[d]
	const property = { kind: "property", name } as const
	switch (place) {
		case "a scalar parameter": {
			const p = paramOf(memberOf(file, "say").wire.member.input.params, name)
			return {
				leaf: p.kind === "scalar" ? p.scalar : assert.fail("a scalar parameter"),
				site: { program: "say", section: "body", at: property }
			}
		}
		case "a relation parameter's column": {
			const p = paramOf(memberOf(file, "given").wire.member.input.params, "given")
			return {
				leaf:
					p.kind === "relation"
						? scalarOf(fieldOf(p.heading, name))
						: assert.fail("a relation parameter"),
				site: { program: "given", section: "body", at: property }
			}
		}
		case "a fact's field": {
			const input = memberOf(file, "add").wire.member.input
			const facts = input.kind === "call" ? input.facts : assert.fail("a call's input")
			const [level] = defined(facts[0], "the call's facts").levels
			return {
				leaf: scalarOf(fieldOf(level.headings[0], name)),
				site: { program: "add", section: "body", at: property }
			}
		}
		case "a read's field":
			return {
				leaf: scalarOf(fieldOf(recordOf(file, "notes"), name)),
				site: { program: "notes", section: "events", at: property }
			}
		case "a read's key column": {
			const wire = memberOf(file, "given").wire.member
			if (wire.shape === "write") {
				return assert.fail("a read")
			}
			const position = wire.fields.indexOf(name)
			const column = defined(wire.key[position], `the key column ${name}`)
			return {
				leaf: column.kind === "lacked" ? column.column.scalar : column.scalar,
				site: { program: "given", section: "events", at: { kind: "key", position } }
			}
		}
		case "a witness's field": {
			const [role] = file.roles
			const note = defined(
				Arr.findFirst(role.wire.witness, (w) => w.relation === "Note").pipe(Option.getOrUndefined),
				"Note's witness"
			)
			return {
				leaf: scalarOf(fieldOf(note.fields, name)),
				site: { program: "add", section: "events", at: property }
			}
		}
		case "a variant arm's field": {
			const armField = armFieldOf(d)
			const remark = scalarOf(fieldOf(recordOf(file, "notes"), "remark"))
			const arms = remark.carrier === "variant" ? remark.arms : assert.fail("a variant")
			const spec = defined(
				Arr.findFirst(
					Arr.flatMap(arms, (arm) => arm.fields),
					(f) => f.name === armField
				).pipe(Option.getOrUndefined),
				`the arm field ${armField}`
			).spec
			return {
				leaf: spec,
				site: { program: "notes", section: "events", at: { kind: "property", name: armField } }
			}
		}
		case "a range's endpoint": {
			const days = scalarOf(fieldOf(recordOf(file, "notes"), name))
			return {
				leaf: days.carrier === "range4" ? days.endpoint : assert.fail("a range of days"),
				site: { program: "notes", section: "events", at: { kind: "property", name: "start" } }
			}
		}
	}
}

/** A JSON object of a document, or a failure naming what was read. */
const objectAt = (json: unknown, what: string): Readonly<Record<string, unknown>> =>
	isPlainRecord(json) ? json : assert.fail(`${what}: a JSON object`)

/** Where the document's components are, before a component's name. */
const componentsPointer = "#/components/schemas/"

/** A schema with its reference read through, as the document's readers read it (`#/components/schemas/<name>`). */
const resolved = (document: unknown, schemaJson: unknown): Readonly<Record<string, unknown>> => {
	const at = objectAt(schemaJson, "a schema")
	const ref = at["$ref"]
	if (typeof ref !== "string") {
		return at
	}
	assert.ok(Str.startsWith(componentsPointer)(ref), `a reference to a component: ${ref}`)
	const schemas = objectAt(
		objectAt(objectAt(document, "the document")["components"], "components")["schemas"],
		"schemas"
	)
	return resolved(document, schemas[Str.replace(componentsPointer, "")(ref)])
}

/**
 * The member of a refusal's witness that names, by field, what the database draws of its key (live/shape.ts
 * witnessSchema): its properties are field names whose values name a drawing, never a value of the field.
 */
const drawnMember = "drawn"

/**
 * Every schema under `json` at a site's position: each property named as the site names, or each item at the site's
 * position of a key's tuple, read through every reference once.
 */
const schemasAt = (
	document: unknown,
	json: unknown,
	at: Site["at"],
	seen: Set<unknown>,
	out: Array<Readonly<Record<string, unknown>>>
): void => {
	if (isList(json)) {
		for (const item of json) {
			schemasAt(document, item, at, seen, out)
		}
		return
	}
	if (!isPlainRecord(json)) {
		return
	}
	const own = resolved(document, json)
	if (seen.has(own)) {
		return
	}
	seen.add(own)
	const properties = own["properties"]
	const items = own["prefixItems"]
	if (at.kind === "property" && isPlainRecord(properties) && Rec.has(properties, at.name)) {
		out.push(resolved(document, properties[at.name]))
	}
	if (at.kind === "key" && isList(items)) {
		const item = Arr.get(items, at.position).pipe(Option.getOrUndefined)
		out.push(resolved(document, defined(item, `the key's item ${at.position}`)))
	}
	for (const [key, value] of Rec.toEntries(own)) {
		if (key === "properties" && isPlainRecord(value)) {
			for (const [member, schemaJson] of Rec.toEntries(value)) {
				if (member !== drawnMember) {
					schemasAt(document, schemaJson, at, seen, out)
				}
			}
		} else {
			schemasAt(document, value, at, seen, out)
		}
	}
}

/** The schemas the OpenAPI document states at a site, in its program's operation. */
const documentSchemas = (
	document: unknown,
	file: ServedFile,
	site: Site
): ReadonlyArray<Readonly<Record<string, unknown>>> => {
	const [role] = file.roles
	const path = `/${file.login}/${role.name}/${site.program}`
	const post = objectAt(
		objectAt(objectAt(objectAt(document, "the document")["paths"], "paths")[path], path)["post"],
		`${path} post`
	)
	const section =
		site.section === "body"
			? objectAt(post["requestBody"], "the request body")
			: objectAt(post["responses"], "the responses")
	const out: Array<Readonly<Record<string, unknown>>> = []
	schemasAt(document, section, site.at, new Set(), out)
	return out
}

/** The identity of the domain declared as `name` in the installation whose root schema is `root`. */
const identityOf = (root: string, name: string): `${string}.${string}` => `${root}.${name}`

/** The leaf a wire spec is expected to be, in the installation whose root schema is `root`. */
const expectedLeaf = (expected: Expected, root: string): WireScalar => {
	if (expected.kind === "plain") {
		return expected.carrier
	}
	const [first, ...rest] = expected.chain
	return {
		carrier: "domain",
		domains: [identityOf(root, first), ...Arr.map(rest, (n) => identityOf(root, n))],
		base: expected.carrier
	}
}

/**
 * A place's check: the served file's wire leaf there is exactly the expected leaf, a domain's identities over its
 * carrier's spec, or the carrier's spec alone; every schema the OpenAPI document states there names exactly those
 * identities under the domains keyword, or names none, and one schema at least is there; and no other domain the login
 * holds there states the head identity this one's leaf states.
 */
const checkPlace = (file: ServedFile, openapi: unknown, place: Place, d: DomainKind): void => {
	const shown = `${place}, ${d}`
	const expected = expectedLeaf(expectations[d], file.schema)
	const { leaf, site } = servedLeaf(file, place, d)
	assert.deepEqual(leaf, expected, `the served wire's leaf: ${shown}`)
	const stated = documentSchemas(openapi, file, site)
	assert.ok(stated.length > 0, `the OpenAPI document states the leaf: ${shown}`)
	for (const schemaOf of stated) {
		if (expected.carrier === "domain") {
			assert.deepEqual(
				schemaOf[domainsKeyword],
				expected.domains,
				`the OpenAPI document's domains: ${shown}`
			)
		} else {
			assert.ok(!Rec.has(schemaOf, domainsKeyword), `no domain is named: ${shown}`)
		}
	}
	if (leaf.carrier === "domain") {
		for (const otherDomain of held[place]) {
			const theirs = servedLeaf(file, place, otherDomain).leaf
			assert.ok(
				otherDomain === d || theirs.carrier !== "domain" || theirs.domains[0] !== leaf.domains[0],
				`${otherDomain} states another identity than ${shown}`
			)
		}
	}
}

/**
 * A case's check (checkPlace), its login compiled as generate compiles it; or, for another installation's domain of
 * the prose's name, that its leaf names its own installation's identity, which is not this one's prose's.
 */
export const checkCase = (c: IdentityCase) =>
	Effect.gen(function* () {
		const generated = yield* compiledLogin(login, firstCodes)
		const file = generated.back
		if (c.kind === "place") {
			return checkPlace(file, jsonOf(generated.entry.openapi), c.place, c.domain)
		}
		const theirs = yield* compiledLogin(otherLogin, firstCodes)
		const said = scalarOf(fieldOf(recordOf(theirs.back, "remarks"), "said"))
		const ours = servedLeaf(file, "a read's field", "the prose").leaf
		assert.deepEqual(
			said,
			expectedLeaf(expectations["the prose"], theirs.back.schema),
			"the other installation's prose"
		)
		assert.notDeepEqual(
			said,
			ours,
			`two installations' domains of one name share no identity\n${Formatter.format(c)}`
		)
	})
