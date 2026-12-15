/**
 * The generated module of web.program.json, written by hand in the form docs/generated-module.md states and
 * Grizzle.Emit.Module will print: the login `web`, its role `author`, and the programs titles (a read), align (a
 * write), itemsPage (a keyset page) and loadItems (a load), each a frozen object literal of the program's data and its
 * codecs over the runtime's wire library.
 */
import { json, kit, wire } from "@bjornpagen/grizzle-run"

/** A value an encoder hands the runtime. */
const encoded = (value) => Object.freeze({ tag: "Encoded", value })

/** A violating key's JSON: its one text column. */
const keyJsonOf = (column) => (key) => json.object([[column, json.of.text(key[column])]])

/** A text cell, or the empty text for a cell the row lacks. */
const text = (cell) => wire.text(cell ?? "")

/** The role `author`: claims `{ sub }`, a string member of the verified token's payload. */
export const author = Object.freeze({
	login: "l_qti_web",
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
		constraint: "grizzle__fence",
		diagnose: {
			name: "s_n5d447kugnbokm32ypngbfxuf7ymkmd3uvsaly7uqwdz4q57yoaa",
			text: 'SELECT "__grizzle_qti".diagnose($1)',
			advice: "",
			params: ["bytea"],
			columns: [{ name: "diagnose", type: "text" }]
		}
	}),
	domains: Object.freeze([
		Object.freeze({
			schema: "qti",
			domain: "ItemId",
			constraint: "ItemId_check",
			law: Object.freeze({
				tag: "Domain",
				domain: Object.freeze({ schema: "qti", name: "ItemId" }),
				check: "Predicate",
				span: Object.freeze({ file: "web.schema.ts", line: 1, column: 1 })
			})
		}),
		Object.freeze({
			schema: "qti",
			domain: "StandardId",
			constraint: "StandardId_check",
			law: Object.freeze({
				tag: "Domain",
				domain: Object.freeze({ schema: "qti", name: "StandardId" }),
				check: "Predicate",
				span: Object.freeze({ file: "web.schema.ts", line: 1, column: 1 })
			})
		})
	]),
	checks: Object.freeze([]),
	callGate: Object.freeze({ utility: 'LOCK TABLE "__grizzle_qti".call_gate IN ACCESS SHARE MODE' }),
	prologue: Object.freeze({
		name: "s_tekc4xop4xeii7rqko46y4xupropgqidltdjuuh25rg2d5ku7ebq",
		text: "SELECT set_config(E'role', $1, true), set_config(E'statement_timeout', $2, true), set_config(E'lock_timeout', $2, true), set_config(E'grizzle_r.claims', $3, true), set_config(E'pg_plan_advice.advice', $4, true), \"__grizzle_qti\".fence($5)",
		advice: "",
		params: ["text", "text", "text", "text", "bytea"],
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
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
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
		name: "s_7weg3iguotj6u4yozu6vtqcjtuuncpzrdr3rsars4jee7mwqfyuq",
		text: 'SELECT "__grizzle_qti".lease_binding($1, $2)',
		advice: "",
		params: ["text", "bytea"],
		columns: [{ name: "lease_binding", type: "bool" }]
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
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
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
})

/** An alignment of an item to S.1, by one call of its write function over the rows `t_` holds. */
export const align = Object.freeze({
	tag: "Write",
	name: "align",
	logins: ["l_qti_web"],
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
	reads: Object.freeze([]),
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
	footprint: Object.freeze({ fixed: 4, perRow: Object.freeze([]) }),
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Alignment_pkey",
			id: "Alignment.key",
			law: Object.freeze({ tag: "Key", relation: Object.freeze({ schema: "qti", name: "Alignment" }), span: Object.freeze({ file: "web.schema.ts", line: 1, column: 1 }) }),
			breach: "Conflict",
			violating: Object.freeze({
				tag: "Detail",
				decode: (detail) => [Object.freeze({ item: detail })]
			}),
			keyJson: keyJsonOf("item")
		}),
		Object.freeze({
			sqlstate: "23503",
			constraint: "Alignment_item_fkey",
			id: "Alignment.item",
			law: Object.freeze({ tag: "Constraint", constraint: Object.freeze({ schema: "qti", name: "item" }), rule: "Inclusion", span: Object.freeze({ file: "web.schema.ts", line: 1, column: 1 }) }),
			breach: "Violated",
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
				decode: (cells) => Object.freeze({ item: text(cells[0]) })
			}),
			keyJson: keyJsonOf("item")
		})
	])
})

/** Every item's id and title, a keyset page at a time. */
export const itemsPage = Object.freeze({
	tag: "Page",
	name: "itemsPage",
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	gate: Object.freeze({ tag: "Ungated" }),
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
		})
	}),
	decode: (cells) => Object.freeze({ id: text(cells[0]), title: text(cells[1]) }),
	cursorOf: (row) => row.id
})

/** Items loaded by COPY into the staging table, then one call of the apply function. */
export const loadItems = Object.freeze({
	tag: "Load",
	name: "loadItems",
	logins: ["l_qti_web"],
	roles: Object.freeze(["author"]),
	stagingTables: Object.freeze([
		Object.freeze({
			copy: 'COPY "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq ("__o", "__document", "__settled", "id", "title", "standard") FROM STDIN (FORMAT binary)',
			columns: Object.freeze([
				{ name: "__o", type: "int8" },
				{ name: "__document", type: "int4" },
				{ name: "__settled", type: "bool" },
				{ name: "id", type: "text" },
				{ name: "title", type: "text" },
				{ name: "standard", type: "text" }
			]),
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
				)
		})
	]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s_d6hj7xycisyqkizbplstbhrzl7b4gsez5peaupusmjusho53yoma",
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
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Item_pkey",
			id: "Item.key",
			law: Object.freeze({ tag: "Key", relation: Object.freeze({ schema: "qti", name: "Item" }), span: Object.freeze({ file: "web.schema.ts", line: 1, column: 1 }) }),
			breach: "Conflict",
			violating: Object.freeze({
				tag: "Detail",
				decode: (detail) => [Object.freeze({ id: detail })]
			}),
			keyJson: keyJsonOf("id")
		})
	])
})
