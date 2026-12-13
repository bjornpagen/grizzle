// The external consumer's run of the generated module (scripts/boundary.ts copies it beside the packed install): every
// codec the real emitters printed for compiler/lower/test/golden/boundary, called through the module's exports and
// the packed `@bjornpagen/grizzle/run`, under the hardened Node flags. Plain JavaScript: what a customer's bundle runs.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as E from "@bjornpagen/grizzle/edge"
import * as R from "@bjornpagen/grizzle/run"
import * as m from "./js/boundary.schema.g.js"

const checks = []
const check = (name, body) => checks.push([name, body])
const refused = (encoded, path) => {
	assert.equal(encoded.tag, "InputRefused", `refused at ${path.join(".")}`)
	assert.deepEqual(encoded.fault.path, path)
}
const encoded = (e) => {
	assert.equal(e.tag, "Encoded", JSON.stringify(e))
	return e.value
}

check(
	"every member of the surface the emitters print through is a function of its arity in the loaded runtime",
	() => {
		let copyKit
		R.kit.copy([0], 1, (_row, c) => {
			copyKit = c
			return []
		})
		const owners = {
			R,
			E,
			Check: R.kit.encode(1, (c) => c).value,
			CopyCheck: copyKit,
			JsonCheck: R.json.decode(1, (c) => c).value
		}
		const surface = JSON.parse(readFileSync(new URL("./surface.json", import.meta.url), "utf8"))
		const missing = []
		for (const entry of surface) {
			if (entry.type) continue
			const value = entry.path.reduce(
				(at, key) => (at === undefined ? undefined : at[key]),
				owners[entry.owner]
			)
			if (typeof value !== "function" || value.length !== entry.arity) {
				missing.push(
					`${entry.owner}.${entry.path.join(".")}/${entry.arity}: ${typeof value === "function" ? `arity ${value.length}` : typeof value}`
				)
			}
		}
		assert.deepEqual(missing, [])
	}
)

check("exports are deeply frozen", () => {
	for (const v of [m.nested, m.itemsAt, m.tagItem, m.measure, m.itemsLive, m.loadItems, m.web]) {
		assert.ok(Object.isFrozen(v))
	}
	assert.ok(Object.isFrozen(m.web.roles.author))
})

check(
	"a nested result decodes composites and arrays of composites by position, in row order",
	() => {
		const rows = [
			[
				"i_a",
				"A",
				'(en,"{x,y}")',
				'{"(1,\\"\\\\\\\\x0102\\")","(2,\\"\\\\\\\\x\\")"}',
				"2026-12-13 10:00:00.5"
			],
			["i_b", "B", "(fr,{})", "{}", "1969-12-31 23:59:59.999999"]
		]
		const out = m.nested.decode(rows)
		assert.deepEqual(
			out.map((r) => [
				r.id,
				r.title,
				r.meta.lang,
				r.meta.tags,
				r.parts.map((p) => [p.n, [...p.body]]),
				r.at
			]),
			[
				[
					"i_a",
					"A",
					"en",
					["x", "y"],
					[
						[1, [1, 2]],
						[2, []]
					],
					1_797_156_000_500_000n
				],
				["i_b", "B", "fr", [], [], -1n]
			]
		)
	}
)

check("an array of one-byte texts checks each element: abc is refused at its index", () => {
	const enc = m.tagItem.calls.author.encode
	assert.deepEqual(encoded(enc({ item: "i_a", tags: ["a", "b"] }))[1], '{"a","b"}')
	refused(enc({ item: "i_a", tags: ["a", "abc"] }), ["tags", "1"])
	refused(enc({ item: "i_a", tags: ["é"] }), ["tags", "0"])
})

check("the input's byte budget holds across members", () => {
	const enc = m.tagItem.calls.author.encode
	assert.equal(
		enc({ item: "i_a", tags: Array.from({ length: 70 }, () => "a") }).tag,
		"InputRefused"
	)
})

check(
	"a positioned page binds its first position, then the cursor's, and its size plus one",
	() => {
		const at = m.itemsAt.form.at.encode
		assert.deepEqual(encoded(at({ input: { org: "o" }, size: 10, from: { tag: "First" } })), [
			"o",
			"1",
			"11"
		])
		const row = m.itemsAt.decode(["41", "t"])
		const cursor = m.itemsAt.cursorOf(row)
		assert.deepEqual(
			encoded(at({ input: { org: "o" }, size: 2, from: { tag: "After", cursor } })),
			["o", "42", "3"]
		)
	}
)

check(
	"a sum encodes and decodes by its tag; a numeric(5,2) is refused, never rounded, past its typmod; an integral numeric is exact past 2^53",
	() => {
		const enc = m.measure.prepared.encode
		const input = (shape, factor, copies) => ({ shape, factor, copies })
		assert.deepEqual(encoded(enc(input({ tag: "Square", side: 3 }, "1.00", 2n ** 70n))), [
			'("Square","3")',
			"1.00",
			"1180591620717411303424"
		])
		assert.deepEqual(encoded(enc(input({ tag: "Dot" }, "-999.99", -1n)))[0], '("Dot")')
		refused(enc(input({ tag: "Square", side: 2 ** 40 }, "1", 0n)), ["shape", "side"])
		refused(enc(input({ tag: "Dot" }, "1.005", 0n)), ["factor"])
		refused(enc(input({ tag: "Dot" }, "1000", 0n)), ["factor"])
		assert.deepEqual(m.measure.decode([["(Circle,1.5)", "7.07", "9007199254740993"]]), {
			shape: { tag: "Circle", radius: 1.5 },
			area: "7.07",
			copies: 9_007_199_254_740_993n
		})
		assert.throws(() => m.measure.decode([["(Hexagon,1)", "0", "0"]]))
		assert.throws(
			() => m.measure.decode([["(Dot)", "0", "1.5"]]),
			"an integral numeric reads no fraction"
		)
		assert.throws(() => m.measure.decode([]), "a read of One answering no row is a defect")
	}
)

check(
	"a live key is the composite literal of its key's texts, and a refresh binds the changed keys",
	() => {
		const row = m.itemsLive.decode(["i_a", "A"])
		assert.equal(m.itemsLive.keyOf(row), '("i_a")')
		const refresh = m.itemsLive.live.refresh.encode
		assert.deepEqual(encoded(refresh({ input: { org: "o" }, keys: ['("i_a")'] })), [
			"o",
			'{"(\\"i_a\\")"}'
		])
	}
)

check("a write's refusal maps its SQLSTATE and constraint, its violating keys from DETAIL", () => {
	const [r] = m.tagItem.refusals
	assert.deepEqual(
		[r.sqlstate, r.constraint, r.id, r.violating.tag],
		["23505", "Tag_pkey", "Tag.key", "Detail"]
	)
	assert.deepEqual(r.violating.decode('{"(i_a)"}'), ["(i_a)"])
	assert.deepEqual(m.tagItem.outcome([['(i_a,"{a,b}")']]), { item: "i_a", tags: ["a", "b"] })
})

check("a load streams PGCOPY, each column checked", () => {
	const bytes = encoded(m.loadItems.stagingTables[0].encode({ items: [{ id: "i_a", rank: 3n }] }))
	const all = Buffer.concat([...bytes])
	assert.equal(all.subarray(0, 11).toString("latin1"), "PGCOPY\n\xff\r\n\0")
	refused(m.loadItems.stagingTables[0].encode({ items: [{ id: "i_a", rank: 2n ** 63n }] }), [
		"items",
		"rank"
	])
})

check("each role decodes its own claims from the principal payload's token", () => {
	const object = (o) => ({ tag: "JsonObject", members: new Map(Object.entries(o)) })
	// packages/edge oauth/attest.ts principalPayload: { token, attested: { memberships } }
	const payload = (token, attested = object({ memberships: [] })) =>
		object({ token: object(token), attested })
	const author = m.web.roles.author.claims(payload({ sub: "u", org: object({ id: "o" }) }))
	assert.deepEqual(encoded(author), { sub: "u", org: "o" })
	assert.equal(m.web.roles.author.json({ sub: "u", org: "o" }), '{"org":"o","sub":"u"}')
	refused(m.web.roles.author.claims(payload({ sub: "u" })), ["token", "org"])
	assert.deepEqual(encoded(m.web.roles.reader.claims(payload({ sub: "u" }))), { sub: "u" })
	// a token claim is never read from the attestation
	refused(m.web.roles.reader.claims(payload({}, object({ sub: "u" }))), ["token", "sub"])
})

check("a verifier case decides an EXPLAIN document", () => {
	const v = m.web.verifier.cases[0].verdictOf
	assert.deepEqual(v("Off", '[{"Plan":{"Node Type":"Index Scan"}}]'), { tag: "Agrees" })
	assert.equal(v("Off", '[{"Plan":{"Node Type":"Seq Scan"}}]').tag, "Differs")
})

let failed = 0
for (const [name, body] of checks) {
	try {
		body()
		process.stdout.write(`ok ${name}\n`)
	} catch (e) {
		failed++
		process.stdout.write(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}\n`)
	}
}
process.stdout.write(`${checks.length - failed}/${checks.length} consumer checks hold\n`)
process.exitCode = failed === 0 ? 0 : 1
