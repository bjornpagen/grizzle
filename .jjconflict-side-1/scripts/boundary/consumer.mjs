// The external consumer's run of the generated module (scripts/boundary.ts copies it beside the packed install): every
// codec the real emitters printed for compiler/lower/test/golden/boundary, called through the module's exports alone,
// under the hardened Node flags. It imports nothing of grizzle's itself: scripts/boundary.ts runs it once with the
// packed packages installed and once with every @bjornpagen package removed, where the module must still hold.
import assert from "node:assert/strict"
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

check("exports are deeply frozen", () => {
	for (const v of [m.nested, m.itemsAt, m.tagItem, m.measure, m.loadItems, m.web]) {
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

check("a write's refusal maps its SQLSTATE and constraint, its violating keys from DETAIL", () => {
	const [r] = m.tagItem.refusals
	assert.deepEqual(
		[r.sqlstate, r.constraint, r.id, r.violating.tag],
		["23505", "Tag_pkey", "Tag.key", "Detail"]
	)
	assert.deepEqual(r.violating.decode('{"(i_a)"}'), ["(i_a)"])
	assert.deepEqual(m.tagItem.outcome([['(i_a,"{a,b}")']]), { item: "i_a", tags: ["a", "b"] })
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
check("a load streams PGCOPY, each column checked", () => {
	const bytes = encoded(m.loadItems.stagingTables[0].encode({ items: [{ id: "i_a", rank: 3n }] }))
	const all = Buffer.concat([...bytes])
	assert.equal(all.subarray(0, 11).toString("latin1"), "PGCOPY\n\xff\r\n\0")
	refused(m.loadItems.stagingTables[0].encode({ items: [{ id: "i_a", rank: 2n ** 63n }] }), [
		"items",
		"rank"
	])
=======
check("a load streams its documents in PGCOPY, each column checked, a sum as its tag and arm arrays", () => {
	const row = (rank, shape) => ({ id: "i_a", rank, kind: "draft", shape })
	const stage = m.loadItems.stagingTables[0]
	const bytes = encoded(
		stage.encode([{ items: [row(3n, { tag: "Circle", radius: 1.5 })] }, { items: [row(3n, { tag: "Dot" })] }])
	)
	const all = Buffer.concat([...bytes])
	assert.equal(all.subarray(0, 11).toString("latin1"), "PGCOPY\n\xff\r\n\0")
	assert.equal(all.readInt16BE(19), stage.columns.length, "a tuple holds every stage column")
	refused(stage.encode([{ items: [] }, { items: [row(2n ** 63n, { tag: "Dot" })] }]), [
		"1",
		"items",
		"0",
		"rank"
	])
	refused(stage.encode([{ items: [row(1n, { tag: "Square", side: 0.5 })] }]), [
		"0",
		"items",
		"0",
		"shape",
		"side"
	])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
})
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
check(
	"a load streams its documents in PGCOPY, each column checked, a sum as its tag and arm arrays",
	() => {
		const row = (rank, shape) => ({ id: "i_a", rank, kind: "draft", shape })
		const stage = m.loadItems.stagingTables[0]
		const bytes = encoded(
			stage.encode([
				{ items: [row(3n, { tag: "Circle", radius: 1.5 })] },
				{ items: [row(3n, { tag: "Dot" })] }
			])
		)
		const all = Buffer.concat([...bytes])
		assert.equal(all.subarray(0, 11).toString("latin1"), "PGCOPY\n\xff\r\n\0")
		assert.equal(all.readInt16BE(19), stage.columns.length, "a tuple holds every stage column")
		refused(stage.encode([{ items: [] }, { items: [row(2n ** 63n, { tag: "Dot" })] }]), [
			"1",
			"items",
			"0",
			"rank"
		])
		refused(stage.encode([{ items: [row(1n, { tag: "Square", side: 0.5 })] }]), [
			"0",
			"items",
			"0",
			"shape",
			"side"
		])
	}
)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
