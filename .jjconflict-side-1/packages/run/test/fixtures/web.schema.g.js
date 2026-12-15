/**
 * The generated module of web.program.json, written by hand in the form docs/generated-module.md states and
 * Grizzle.Emit.Module will print: the login `web`, its role `author`, and the programs titles (a read), align (a
 * write), itemsPage (a keyset page) and loadItems (a load), each a frozen object literal of the program's data and its
 * codecs over the runtime's wire library.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { wire } from "@bjornpagen/grizzle-run"
=======
import { json, kit, wire } from "@bjornpagen/grizzle-run"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { json, kit, wire } from "@bjornpagen/grizzle-run"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { json, kit, wire } from "@bjornpagen/grizzle-run"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { json, kit, wire } from "@bjornpagen/grizzle-run"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A value an encoder hands the runtime. */
const encoded = (value) => Object.freeze({ tag: "Encoded", value })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
/** A violating key's JSON: its one text column. */
const keyJsonOf = (column) => (key) => json.object([[column, json.of.text(key[column])]])

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** A violating key's JSON: its one text column. */
const keyJsonOf = (column) => (key) => json.object([[column, json.of.text(key[column])]])

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** A violating key's JSON: its one text column. */
const keyJsonOf = (column) => (key) => json.object([[column, json.of.text(key[column])]])

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** A violating key's JSON: its one text column. */
const keyJsonOf = (column) => (key) => json.object([[column, json.of.text(key[column])]])

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A text cell, or the empty text for a cell the row lacks. */
const text = (cell) => wire.text(cell ?? "")

/** The role `author`: claims `{ sub }`, a string member of the verified token's payload. */
export const author = Object.freeze({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	login: "l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	login: "l_qti_web",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	login: "l_qti_web",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	login: "l_qti_web",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	name: "author",
	dbRole: "r_qti_author",
	claims: (payload) => {
		const sub = payload.members.get("sub")
		return typeof sub === "string"
			? encoded(Object.freeze({ sub }))
			: Object.freeze({
					tag: "InputRefused",
					fault: Object.freeze({ path: ["sub"], fault: "a string" })
				})
	},
	json: (claims) => JSON.stringify({ sub: claims.sub })
})

/** The titles plan's verdict: it reads Item by its standard's index, `Item_standard`. */
const titlesVerdict = (mode, plan) => {
	const indexed = plan.includes('"Index Name": "Item_standard"')
	return mode === "On"
		? indexed
			? Object.freeze({ tag: "Matched" })
			: Object.freeze({ tag: "NotMatched", items: Object.freeze(["Item_standard"]) })
		: indexed
			? Object.freeze({ tag: "Agrees" })
			: Object.freeze({ tag: "Differs", detail: "titles does not read Item_standard" })
}

/** The login `web`. */
export const web = Object.freeze({
	name: "l_qti_web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "ae0441790229890a6f78821490becdd1792035b06232752c2c0b7b55035bb2e7",
	connections: 2,
	loadConnections: 1,
	slaMillis: 2000,
	fence: Object.freeze({
		sqlstate: "GZ001",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		constraint: "grizzle_fence",
=======
		constraint: "grizzle__fence",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		constraint: "grizzle__fence",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		constraint: "grizzle__fence",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		constraint: "grizzle__fence",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		diagnose: {
			name: "s_n5d447kugnbokm32ypngbfxuf7ymkmd3uvsaly7uqwdz4q57yoaa",
			text: 'SELECT "__grizzle_qti".diagnose($1)',
			advice: "",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			params: ["text"],
=======
			params: ["bytea"],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			params: ["bytea"],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			params: ["bytea"],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			params: ["bytea"],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			columns: [{ name: "diagnose", type: "text" }]
		}
	}),
	domains: Object.freeze([
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		{ constraint: "ItemId_check", domain: "ItemId" },
		{ constraint: "StandardId_check", domain: "StandardId" }
	]),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		{ schema: "qti", domain: "ItemId", constraint: "ItemId_check" },
		{ schema: "qti", domain: "StandardId", constraint: "StandardId_check" }
	]),
	callGate: Object.freeze({ utility: 'LOCK TABLE "__grizzle_qti".call_gate IN ACCESS SHARE MODE' }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	prologue: Object.freeze({
		name: "s_tekc4xop4xeii7rqko46y4xupropgqidltdjuuh25rg2d5ku7ebq",
		text: "SELECT set_config(E'role', $1, true), set_config(E'statement_timeout', $2, true), set_config(E'lock_timeout', $2, true), set_config(E'grizzle_r.claims', $3, true), set_config(E'pg_plan_advice.advice', $4, true), \"__grizzle_qti\".fence($5)",
		advice: "",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		params: ["text", "text", "text", "text", "text"],
=======
		params: ["text", "text", "text", "text", "bytea"],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		params: ["text", "text", "text", "text", "bytea"],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		params: ["text", "text", "text", "text", "bytea"],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		params: ["text", "text", "text", "text", "bytea"],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		columns: [
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "fence", type: "bool" }
		]
	}),
	handshake: Object.freeze({
		name: "s_dcrn7o6hamnxyvbgmzchhxvtqeoqzzexjolwmzr3c4oqvbhdegkq",
		text: 'SELECT * FROM "__grizzle_qti".handshake() AS g_0',
		advice: "",
		params: [],
		columns: [
			{ name: "mode", type: "text" },
			{ name: "recorded", type: "text" },
			{ name: "server_version_num", type: "int4" },
			{ name: "plan_cache_mode", type: "text" },
			{ name: "jit", type: "bool" },
			{ name: "geqo", type: "bool" },
			{ name: "geqo_threshold", type: "int4" },
			{ name: "join_collapse_limit", type: "int4" },
			{ name: "from_collapse_limit", type: "int4" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			{ name: "stash", type: "text" }
=======
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		]
	}),
	cacheProbe: Object.freeze({
		read: {
			name: "s_47zexgmyrgmdx7yg5onhau5rfy2ru3rh4wgoy76hga6sjmjjemta",
			text: 'SELECT g_0.n FROM "__grizzle_qti".cache_probe AS g_0',
			advice: "",
			params: [],
			columns: [{ name: "n", type: "int8" }]
		},
		bump: {
			name: "s_7cynf2tvitydkirnqjop4g6eeb4d7fbj3agsis6ljqfazvmlki6q",
			text: 'SELECT "__grizzle_qti".cache_probe_bump()',
			advice: "",
			params: [],
			columns: [{ name: "cache_probe_bump", type: "int8" }]
		}
	}),
	lease: Object.freeze({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		statement: {
			name: "s_7weg3iguotj6u4yozu6vtqcjtuuncpzrdr3rsars4jee7mwqfyuq",
			text: 'SELECT "__grizzle_qti".lease_binding($1, $2)',
			advice: "",
			params: ["text", "text"],
			columns: [{ name: "lease_binding", type: "bool" }]
		},
		ttlMillis: 86400000
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		name: "s_7weg3iguotj6u4yozu6vtqcjtuuncpzrdr3rsars4jee7mwqfyuq",
		text: 'SELECT "__grizzle_qti".lease_binding($1, $2)',
		advice: "",
		params: ["text", "bytea"],
		columns: [{ name: "lease_binding", type: "bool" }]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	verifier: Object.freeze({
		lockKey: "7368",
		record: Object.freeze({
			name: "s_puq5m4xhhdl6awacgy7v7b7kvlb37lfpah2t5pbvss5ausxyximq",
			text: 'SELECT "__grizzle_qti".record_plan_verdict($1, $2, $3, $4::text[])',
			advice: "",
			params: ["text", "text", "text", "text[]"],
			columns: [{ name: "record_plan_verdict", type: "bool" }]
		}),
		cases: Object.freeze([
			{
				explain: {
					Off: "EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa(E'S.1')",
					On: "EXPLAIN (COSTS OFF, FORMAT JSON, PLAN_ADVICE) EXECUTE v_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa(E'S.1')"
				},
				prepare:
					'PREPARE v_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa("qti"."StandardId") AS SELECT g_0."title" FROM "qti"."Item" AS g_0 WHERE g_0."standard" = $1::"qti"."StandardId" ORDER BY g_0."id"',
				statement: "s_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa",
				verdictOf: titlesVerdict
			}
		])
	}),
	roles: Object.freeze({ author })
})

/** The titles of the items of a standard, in id order. */
export const titles = Object.freeze({
	tag: "Read",
	name: "titles",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	roles: Object.freeze(["author"]),
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	prepared: Object.freeze({
		statement: Object.freeze({
			name: "s_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa",
			text: 'SELECT g_0."title" FROM "qti"."Item" AS g_0 WHERE g_0."standard" = $1::"qti"."StandardId" ORDER BY g_0."id"',
			advice: "NO_GATHER(g_0)",
			params: ['"qti"."StandardId"'],
			columns: [{ name: "title", type: "text" }]
		}),
		encode: (input) => encoded([input.standard])
	}),
	cardinality: "Many",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	decode: (rows) => rows.map((cells) => text(cells[0]))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	children: [],
	decode: (level) => level.rows.map((cells) => text(cells[0]))
})

/**
 * An organisation's courses, each with its units (Many) and each unit with its one lead (One): a nested read of two
 * levels, in the shape the planner gives a child (its parent's columns as arrays, unnested WITH ORDINALITY, each
 * parent row one keyed probe; each row led by its parent's ordinal).
 */
export const courseTree = Object.freeze({
	tag: "Read",
	name: "courseTree",
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
	prepared: Object.freeze({
		statement: Object.freeze({
			name: "s_coursetree_courses",
			text: 'SELECT g_0."id", g_0."title" FROM "qti"."Course" AS g_0 WHERE g_0."org" = $1::text ORDER BY g_0."id"',
			advice: "",
			params: ["text"],
			columns: [
				{ name: "id", type: "text" },
				{ name: "title", type: "text" }
			]
		}),
		encode: (input) => encoded([input.org])
	}),
	cardinality: "Many",
	children: Object.freeze([
		Object.freeze({
			name: "units",
			prepared: Object.freeze({
				statement: Object.freeze({
					name: "s_coursetree_units",
					text: 'SELECT p."#ordinal", g_1."id", g_1."course", g_1."title" FROM unnest($2::text[]) WITH ORDINALITY AS p("id", "#ordinal") JOIN "qti"."Unit" AS g_1 ON g_1."org" = $1::text AND g_1."course" = p."id" ORDER BY p."#ordinal", g_1."id"',
					advice:
						'JOIN_ORDER(p g_1) NESTED_LOOP_PLAIN(g_1) INDEX_SCAN(g_1 "qti"."Unit_pkey") NO_GATHER(p) NO_GATHER(g_1)',
					params: ["text", "text[]"],
					columns: [
						{ name: "#ordinal", type: "int8" },
						{ name: "id", type: "text" },
						{ name: "course", type: "text" },
						{ name: "title", type: "text" }
					]
				}),
				encode: (call) =>
					kit.encode(4096, (c) => [
						c.text(call.input.org, 64, ["org"]),
						...c.parents(call.parents, [0])
					])
			}),
			children: Object.freeze([
				Object.freeze({
					name: "lead",
					prepared: Object.freeze({
						statement: Object.freeze({
							name: "s_coursetree_lead",
							text: 'SELECT p."#ordinal", g_2."teacher" FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS p("course", "unit", "#ordinal") JOIN "qti"."UnitLead" AS g_2 ON g_2."org" = $1::text AND g_2."course" = p."course" AND g_2."unit" = p."unit" ORDER BY p."#ordinal"',
							advice:
								'JOIN_ORDER(p g_2) NESTED_LOOP_PLAIN(g_2) INDEX_SCAN(g_2 "qti"."UnitLead_pkey") NO_GATHER(p) NO_GATHER(g_2)',
							params: ["text", "text[]", "text[]"],
							columns: [
								{ name: "#ordinal", type: "int8" },
								{ name: "teacher", type: "text" }
							]
						}),
						encode: (call) =>
							kit.encode(4096, (c) => [
								c.text(call.input.org, 64, ["org"]),
								...c.parents(call.parents, [1, 0])
							])
					}),
					children: Object.freeze([])
				})
			])
		})
	]),
	decode: (l) =>
		l.rows.map((r, n) => ({
			id: text(r[0]),
			title: text(r[1]),
			units: kit.many(l, 0, n, (r, n, l) => ({
				id: text(r[0]),
				course: text(r[1]),
				title: text(r[2]),
				lead: kit.single(l, 0, n, (r) => ({ teacher: text(r[0]) }))
			}))
		}))
})

/**
 * A snapshot of an organisation: its courses (Many), its course count (One) and its courses each with its units (a
 * nested body), every body in one READ ONLY REPEATABLE READ transaction. `held` first waits for a shared hold of the
 * advisory lock 7 (the snapshot test's gate), so a test can commit a write while the snapshot is open between its
 * prologue and its bodies.
 */
export const courseSnapshot = Object.freeze({
	tag: "Snapshot",
	name: "courseSnapshot",
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	bodies: Object.freeze([
		Object.freeze({
			name: "held",
			prepared: Object.freeze({
				statement: Object.freeze({
					name: "s_coursesnapshot_held",
					text: 'SELECT g_0."id" FROM "qti"."Course" AS g_0, pg_catalog.pg_advisory_xact_lock_shared(7) AS w WHERE g_0."org" = $1::text ORDER BY g_0."id"',
					advice: "",
					params: ["text"],
					columns: [{ name: "id", type: "text" }]
				}),
				encode: (input) => encoded([input.org])
			}),
			cardinality: "Many",
			children: Object.freeze([])
		}),
		Object.freeze({
			name: "counted",
			prepared: Object.freeze({
				statement: Object.freeze({
					name: "s_coursesnapshot_counted",
					text: 'SELECT count(*)::text AS "courses" FROM "qti"."Course" AS g_0 WHERE g_0."org" = $1::text',
					advice: "",
					params: ["text"],
					columns: [{ name: "courses", type: "text" }]
				}),
				encode: (input) => encoded([input.org])
			}),
			cardinality: "One",
			children: Object.freeze([])
		}),
		Object.freeze({
			name: "tree",
			prepared: Object.freeze({
				statement: Object.freeze({
					name: "s_coursesnapshot_tree",
					text: 'SELECT g_0."id" FROM "qti"."Course" AS g_0 WHERE g_0."org" = $1::text ORDER BY g_0."id"',
					advice: "",
					params: ["text"],
					columns: [{ name: "id", type: "text" }]
				}),
				encode: (input) => encoded([input.org])
			}),
			cardinality: "Many",
			children: Object.freeze([
				Object.freeze({
					name: "units",
					prepared: Object.freeze({
						statement: Object.freeze({
							name: "s_coursesnapshot_units",
							text: 'SELECT p."#ordinal", g_1."id" FROM unnest($2::text[]) WITH ORDINALITY AS p("id", "#ordinal") JOIN "qti"."Unit" AS g_1 ON g_1."org" = $1::text AND g_1."course" = p."id" ORDER BY p."#ordinal", g_1."id"',
							advice: "",
							params: ["text", "text[]"],
							columns: [
								{ name: "#ordinal", type: "int8" },
								{ name: "id", type: "text" }
							]
						}),
						encode: (call) =>
							kit.encode(4096, (c) => [
								c.text(call.input.org, 64, ["org"]),
								...c.parents(call.parents, [0])
							])
					}),
					children: Object.freeze([])
				})
			])
		})
	]),
	decode: (levels) => ({
		held: kit.body(levels, "held", (l) => l.rows.map((r) => text(r[0]))),
		counted: kit.body(levels, "counted", (l) => kit.one(l.rows, (r) => ({ courses: text(r[0]) }))),
		tree: kit.body(levels, "tree", (l) =>
			l.rows.map((r, n) => ({ id: text(r[0]), units: kit.many(l, 0, n, (r) => text(r[0])) }))
		)
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** An alignment of an item to S.1, by one call of its write function over the rows `t_` holds. */
export const align = Object.freeze({
	tag: "Write",
	name: "align",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	logins: ["l_qti_web"],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	logins: ["l_qti_web"],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	logins: ["l_qti_web"],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	logins: ["l_qti_web"],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	roles: Object.freeze(["author"]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s_p5v266tbli2xtnh6iy67nwvgfwpzo45qbo2wgturf25dx5jqqera",
				text: 'SELECT * FROM "__grizzle_qti".w_tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq($1::"__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[]) AS g_0',
				advice: "",
				params: ['"__grizzle_qti"."t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa"[]'],
				columns: [
					{ name: "item", type: '"qti"."ItemId"' },
					{ name: "standard", type: '"qti"."StandardId"' }
				]
			}),
			encode: (input) => encoded([wire.arrayLiteral([wire.recordLiteral([input.item, "S.1"])])])
		})
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
=======
	reads: Object.freeze([]),
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
	footprint: Object.freeze({ fixed: 4, perRow: Object.freeze([]) }),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	reads: Object.freeze([]),
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
	expected: Object.freeze([]),
	footprint: Object.freeze({ fixed: 4, perRow: Object.freeze([]) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Alignment_pkey",
			id: "Alignment.key",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			violating: Object.freeze({
				tag: "Detail",
				decode: (detail) => [Object.freeze({ item: detail })]
			}),
			keyJson: keyJsonOf("item")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}),
		Object.freeze({
			sqlstate: "23503",
			constraint: "Alignment_item_fkey",
			id: "Alignment.item",
			violating: Object.freeze({
				tag: "Read",
				prepared: Object.freeze({
					statement: Object.freeze({
						name: "s_y2cagt53476cbmiho37uoqfwb6t4rhrg55jzfugog4dvrg52qwlq",
						text: 'SELECT g_0."item" FROM "qti"."Alignment" AS g_0 WHERE g_0."item" = $1::"qti"."ItemId"',
						advice: "",
						params: ['"qti"."ItemId"'],
						columns: [{ name: "item", type: '"qti"."ItemId"' }]
					}),
					encode: (input) => encoded([input.item])
				}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				decode: (cells) => text(cells[0])
			})
=======
				decode: (cells) => Object.freeze({ item: text(cells[0]) })
			}),
			keyJson: keyJsonOf("item")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				decode: (cells) => Object.freeze({ item: text(cells[0]) })
			}),
			keyJson: keyJsonOf("item")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				decode: (cells) => Object.freeze({ item: text(cells[0]) })
			}),
			keyJson: keyJsonOf("item")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				decode: (cells) => Object.freeze({ item: text(cells[0]) })
			}),
			keyJson: keyJsonOf("item")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		})
	])
})

/** Every item's id and title, a keyset page at a time. */
export const itemsPage = Object.freeze({
	tag: "Page",
	name: "itemsPage",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	roles: Object.freeze(["author"]),
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	form: Object.freeze({
		tag: "Keyset",
		first: Object.freeze({
			statement: Object.freeze({
				name: "s_yc2o25bi6jo3eaztpwiymh7w3qowe5qio3o2w72gws4a2umrgq3q",
				text: 'SELECT g_0."id", g_0."title" FROM "qti"."Item" AS g_0 ORDER BY g_0."id" LIMIT $1::int8',
				advice: "NO_GATHER(g_0)",
				params: ["int8"],
				columns: [
					{ name: "id", type: '"qti"."ItemId"' },
					{ name: "title", type: "text" }
				]
			}),
			encode: (call) => encoded([String(call.size + 1)])
		}),
		after: Object.freeze({
			statement: Object.freeze({
				name: "s_augbaizixptdimgzacluabrd6pzmkk6kcbe2olqpolvt3qkbqpiq",
				text: 'SELECT g_0."id", g_0."title" FROM "qti"."Item" AS g_0 WHERE g_0."id" > $1::"qti"."ItemId" ORDER BY g_0."id" LIMIT $2::int8',
				advice: "NO_GATHER(g_0)",
				params: ['"qti"."ItemId"', "int8"],
				columns: [
					{ name: "id", type: '"qti"."ItemId"' },
					{ name: "title", type: "text" }
				]
			}),
			encode: (call) =>
				encoded([call.from.tag === "After" ? call.from.cursor : "", String(call.size + 1)])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		})
	}),
	decode: (cells) => Object.freeze({ id: text(cells[0]), title: text(cells[1]) }),
	cursorOf: (row) => row.id
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}),
		cursorOf: (row) => row.id
	}),
	decode: (cells) => Object.freeze({ id: text(cells[0]), title: text(cells[1]) })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** Items loaded by COPY into the staging table, then one call of the apply function. */
export const loadItems = Object.freeze({
	tag: "Load",
	name: "loadItems",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	roles: Object.freeze(["author"]),
	stagingTables: Object.freeze([
		Object.freeze({
			copy: 'COPY "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq ("id", "title", "standard") FROM STDIN (FORMAT binary)',
			columns: Object.freeze([
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	stagingTables: Object.freeze([
		Object.freeze({
			copy: 'COPY "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq ("__o", "__document", "__settled", "id", "title", "standard") FROM STDIN (FORMAT binary)',
			columns: Object.freeze([
				{ name: "__o", type: "int8" },
				{ name: "__document", type: "int4" },
				{ name: "__settled", type: "bool" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				{ name: "id", type: "text" },
				{ name: "title", type: "text" },
				{ name: "standard", type: "text" }
			]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			encode: (input) =>
				encoded(
					wire.copyStream(input.items, (item) => [
						wire.writeText(item.id),
						wire.writeText(item.title),
						wire.writeText(item.standard)
					])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			encode: (documents) =>
				kit.copy(
					documents,
					(i) => i.items,
					["items"],
					4096,
					(e, c, q) => [
						c.text(e.id, 64, [...q, "id"]),
						c.text(e.title, 64, [...q, "title"]),
						c.text(e.standard, 64, [...q, "standard"])
					]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
		})
	]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s_d6hj7xycisyqkizbplstbhrzl7b4gsez5peaupusmjusho53yoma",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				text: 'SELECT "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq()',
				advice: "",
				params: [],
				columns: [{ name: "a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq", type: "int8" }]
			}),
			encode: () => encoded([])
		})
	}),
	outcome: (rows) => wire.int8(rows[0]?.[0] ?? "0"),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				text: 'SELECT * FROM "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq()',
				advice: "",
				params: [],
				columns: [
					{ name: "l_document", type: "int4" },
					{ name: "l_pass", type: "int4" },
					{ name: "l_sqlstate", type: "text" },
					{ name: "l_constraint", type: "text" },
					{ name: "l_detail", type: "text" }
				]
			})
		})
	}),
	footprint: Object.freeze({ fixed: 3, perRow: Object.freeze([]) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Item_pkey",
			id: "Item.key",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			violating: Object.freeze({
				tag: "Detail",
				decode: (detail) => [Object.freeze({ id: detail })]
			}),
			keyJson: keyJsonOf("id")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		})
	])
})
