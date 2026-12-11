/**
 * What the property of domain-gaps.test.ts reads: a login reading one relation whose fields are each of a consumer's
 * domain over a carrier whose schema lists gaps of its own (float4, each range kind, inet, cidr, a vector), a domain over
 * one of them, and a domain over a byte-bounded text; and the gaps its OpenAPI document lists at every schema of each
 * domain's values.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect, Record as Rec } from "effect"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { domainsKeyword, gapsKeyword, type SchemaGap } from "#compiler/live/wire.ts"
import {
	cidr,
	date,
	domain,
	float4,
	inet,
	int4,
	int8,
	range,
	vector
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"
import { fullWorld } from "#test/support/worlds.ts"

const ratioKey = Symbol("Ratio")
const Ratio = domain(ratioKey, "Ratio", float4)
const scaledKey = Symbol("Scaled")
/** A domain over the float4 domain: its schema lists its carrier's gaps and the domain's once. */
const Scaled = domain(scaledKey, "Scaled", Ratio)
const windowKey = Symbol("Window")
const Window = domain(windowKey, "Window", range(int4))
const longWindowKey = Symbol("LongWindow")
const LongWindow = domain(longWindowKey, "LongWindow", range(int8))
const termKey = Symbol("Term")
const Term = domain(termKey, "Term", range(date))
const weekKey = Symbol("Week")
const Week = domain(weekKey, "Week", range.fixed(date, 7))
const hostKey = Symbol("Host")
const Host = domain(hostKey, "Host", inet)
const blockKey = Symbol("Block")
const Block = domain(blockKey, "Block", cidr)
const directionKey = Symbol("Direction")
const Direction = domain(directionKey, "Direction", vector(3))
const labelKey = Symbol("Label")
/** A domain over a byte-bounded text, whose carrier lists no gap: its schema lists the domain's and the bound's. */
const Label = domain(labelKey, "Label", str.bytes(64))

/** The domains a case reads, each a field of Reading. */
const domainKinds = [
	"a domain over float4",
	"a domain over that",
	"a domain over a range of int4",
	"a domain over a range of int8",
	"a domain over a range of dates",
	"a domain over a fixed-width range",
	"a domain over inet",
	"a domain over cidr",
	"a domain over a vector",
	"a domain over a byte-bounded text"
] as const

export type DomainKind = (typeof domainKinds)[number]

/** Each domain's declared name, and the gaps its schema lists: its carrier's, by specification, and the domain's. */
const expectations: {
	readonly [D in DomainKind]: { readonly name: string; readonly gaps: ReadonlyArray<SchemaGap> }
} = {
	"a domain over float4": { name: "Ratio", gaps: ["binary32", "domain"] },
	"a domain over that": { name: "Scaled", gaps: ["binary32", "domain"] },
	"a domain over a range of int4": { name: "Window", gaps: ["domain", "rangeOrder"] },
	"a domain over a range of int8": { name: "LongWindow", gaps: ["domain", "rangeOrder"] },
	"a domain over a range of dates": { name: "Term", gaps: ["domain", "rangeOrder"] },
	"a domain over a fixed-width range": {
		name: "Week",
		gaps: ["domain", "rangeOrder", "rangeWidth"]
	},
	"a domain over inet": { name: "Host", gaps: ["domain", "network"] },
	"a domain over cidr": { name: "Block", gaps: ["domain", "network"] },
	"a domain over a vector": { name: "Direction", gaps: ["binary32", "domain", "vectorNorm"] },
	"a domain over a byte-bounded text": { name: "Label", gaps: ["domain", "octets"] }
}

const Reading = relation(
	"Reading",
	{
		id: int4,
		ratio: Ratio,
		scaled: Scaled,
		window: Window,
		longWindow: LongWindow,
		term: Term,
		week: Week,
		host: Host,
		block: Block,
		direction: Direction,
		label: Label
	},
	["id"]
)

const s = schema("DomainGaps", [Reading], [])

/** The login's one program, a read of every reading. */
const login = fullWorld(
	s,
	{
		readings: query(s).rule((r) => {
			const fields = v(Reading, "reading")
			return r.match(Reading, fields).find(fields)
		})
	},
	[]
).server

export const caseGen: Gen<DomainKind> = element(domainKinds)

/**
 * The gaps of every schema in `json` that names `identity` first under the domains keyword (one of the domain's own
 * values), the document's components among them.
 */
const gapsAt = (json: unknown, identity: string, out: Array<unknown>): void => {
	if (isList(json)) {
		for (const item of json) {
			gapsAt(item, identity, out)
		}
		return
	}
	if (!isPlainRecord(json)) {
		return
	}
	const domains = json[domainsKeyword]
	if (isList(domains) && domains[0] === identity) {
		out.push(json[gapsKeyword])
	}
	for (const value of Rec.values(json)) {
		gapsAt(value, identity, out)
	}
}

/**
 * A case's check: the OpenAPI document states a schema of the domain's values, and every such schema lists exactly its
 * carrier's gaps and the domain's, each once, in the gaps' declared order.
 */
export const checkCase = (d: DomainKind) =>
	Effect.gen(function* () {
		const generated = yield* compiledLogin(login, firstCodes)
		const { name, gaps } = expectations[d]
		const stated: Array<unknown> = []
		gapsAt(jsonOf(generated.entry.openapi), `${generated.back.schema}.${name}`, stated)
		assert.ok(stated.length > 0, `the document states ${d}`)
		for (const listed of stated) {
			assert.deepEqual(listed, gaps, `the gaps of ${d}`)
		}
	})
