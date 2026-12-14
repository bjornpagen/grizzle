/**
 * The generated module of web.program.json, written by hand in the form docs/generated-module.md states and
 * Grizzle.Emit.Module will print: the login `web`, its role `author`, and the programs titles (a read), align (a
 * write), itemsPage (a keyset page) and loadItems (a load), each a frozen object literal of the program's data and its
 * codecs over the runtime's wire library.
 */
import { wire } from "@bjornpagen/grizzle-run"

/** A value an encoder hands the runtime. */
const encoded = (value) => Object.freeze({ tag: "Encoded", value })

/** A text cell, or the empty text for a cell the row lacks. */
const text = (cell) => wire.text(cell ?? "")

/** The role `author`: claims `{ sub }`, a string member of the verified token's payload. */
export const author = Object.freeze({
	name: "author",
	dbRole: "r__qti__author",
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
	name: "l__qti__web",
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
			name: "s__5bzertjohxg4lkcqe6g6ekmesqg7dacpy5j7rixv5uofvgcs6iva",
			text: 'SELECT "__grizzle__qti".diagnose($1)',
			advice: "",
			params: ["text"],
			columns: [{ name: "diagnose", type: "text" }]
		}
	}),
	domains: Object.freeze([
		{ constraint: "pattern__check", domain: "ItemId" },
		{ constraint: "pattern__check", domain: "StandardId" }
	]),
	prologue: Object.freeze({
		name: "s__tw25d7o7ytmnymo5l6x5hey7l4pmrka2gypr62fygxgctltz5u2q",
		text: "SELECT set_config(E'role', $1, true), set_config(E'statement_timeout', $2, true), set_config(E'lock_timeout', $2, true), set_config(E'grizzle_r.claims', $3, true), set_config(E'pg_plan_advice.advice', $4, true), \"__grizzle__qti\".fence($5)",
		advice: "",
		params: ["text", "text", "text", "text", "text"],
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
		name: "s__edeerzl3mfxop53wdvd6gpow3zbuws24y5j63bru55wcl73kywvq",
		text: 'SELECT * FROM "__grizzle__qti".handshake() AS g__0',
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
			{ name: "stash", type: "text" }
		]
	}),
	cacheProbe: Object.freeze({
		read: {
			name: "s__ayp63alglkawdpjlixp2t2v6c5ue5yrb5rje7bo5egj4iltrheya",
			text: 'SELECT g__0.n FROM "__grizzle__qti".cache_probe AS g__0',
			advice: "",
			params: [],
			columns: [{ name: "n", type: "int8" }]
		},
		bump: {
			name: "s__zyeugkki3rhwbmp2rc3lyqbe7jxadebqzzymcwyotyzb3mnsuuaq",
			text: 'SELECT "__grizzle__qti".cache_probe_bump()',
			advice: "",
			params: [],
			columns: [{ name: "cache_probe_bump", type: "int8" }]
		}
	}),
	lease: Object.freeze({
		statement: {
			name: "s__njvce33xvoqkh34kl55p6s64nm7nool7bpfk47vquw36in7lcaoa",
			text: 'SELECT "__grizzle__qti".lease_binding($1, $2)',
			advice: "",
			params: ["text", "text"],
			columns: [{ name: "lease_binding", type: "bool" }]
		},
		ttlMillis: 86400000
	}),
	verifier: Object.freeze({
		lockKey: "7368",
		record: Object.freeze({
			name: "s__ctdkwnxeg2zn5kf2jy7piv2t4lga7yqyebddtq6gajimqf5celka",
			text: 'SELECT "__grizzle__qti".record_plan_verdict($1, $2, $3, $4::text[])',
			advice: "",
			params: ["text", "text", "text", "text[]"],
			columns: [{ name: "record_plan_verdict", type: "bool" }]
		}),
		cases: Object.freeze([
			{
				explain: {
					Off: "EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v__odmqfqwo3qpduccyvnwpliqzwdotfootmedshhmd4sic3kergysa(E'S.1')",
					On: "EXPLAIN (COSTS OFF, FORMAT JSON, PLAN_ADVICE) EXECUTE v__odmqfqwo3qpduccyvnwpliqzwdotfootmedshhmd4sic3kergysa(E'S.1')"
				},
				prepare:
					'PREPARE v__odmqfqwo3qpduccyvnwpliqzwdotfootmedshhmd4sic3kergysa("qti"."StandardId") AS SELECT g__0."title" FROM "qti"."Item" AS g__0 WHERE g__0."standard" = $1::"qti"."StandardId" ORDER BY g__0."id"',
				statement: "s__odmqfqwo3qpduccyvnwpliqzwdotfootmedshhmd4sic3kergysa",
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
	roles: Object.freeze(["author"]),
	prepared: Object.freeze({
		statement: Object.freeze({
			name: "s__odmqfqwo3qpduccyvnwpliqzwdotfootmedshhmd4sic3kergysa",
			text: 'SELECT g__0."title" FROM "qti"."Item" AS g__0 WHERE g__0."standard" = $1::"qti"."StandardId" ORDER BY g__0."id"',
			advice: "NO_GATHER(g__0)",
			params: ['"qti"."StandardId"'],
			columns: [{ name: "title", type: "text" }]
		}),
		encode: (input) => encoded([input.standard])
	}),
	cardinality: "Many",
	decode: (rows) => rows.map((cells) => text(cells[0]))
})

/** An alignment of an item to S.1, by one call of its write function over the rows `t__` holds. */
export const align = Object.freeze({
	tag: "Write",
	name: "align",
	roles: Object.freeze(["author"]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s__p2ugvnjhu7banj7xyfq2kbjot2qw6vkm7impyt3xzpl75pywgg7q",
				text: 'SELECT * FROM "__grizzle__qti".w__tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq($1::"__grizzle__qti".t__hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[]) AS g__0',
				advice: "",
				params: ['"__grizzle__qti"."t__hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa"[]'],
				columns: [
					{ name: "item", type: '"qti"."ItemId"' },
					{ name: "standard", type: '"qti"."StandardId"' }
				]
			}),
			encode: (input) => encoded([wire.arrayLiteral([wire.recordLiteral([input.item, "S.1"])])])
		})
	}),
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Alignment__pkey",
			id: "Alignment.key",
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
		}),
		Object.freeze({
			sqlstate: "23503",
			constraint: "item",
			id: "Alignment.item",
			violating: Object.freeze({
				tag: "Read",
				prepared: Object.freeze({
					statement: Object.freeze({
						name: "s__s6njjkzgs5nwjkifdzrfrwa6x7bc3ticlby6vczk22koilxnyrpq",
						text: 'SELECT g__0."item" FROM "qti"."Alignment" AS g__0 WHERE g__0."item" = $1::"qti"."ItemId"',
						advice: "",
						params: ['"qti"."ItemId"'],
						columns: [{ name: "item", type: '"qti"."ItemId"' }]
					}),
					encode: (input) => encoded([input.item])
				}),
				decode: (cells) => text(cells[0])
			})
		})
	])
})

/** Every item's id and title, a keyset page at a time. */
export const itemsPage = Object.freeze({
	tag: "Page",
	name: "itemsPage",
	roles: Object.freeze(["author"]),
	form: Object.freeze({
		tag: "Keyset",
		first: Object.freeze({
			statement: Object.freeze({
				name: "s__6qvsajld5sb7qarexlkz2ck6bapttvvyw2aqqxuh4z2dnlfduoqa",
				text: 'SELECT g__0."id", g__0."title" FROM "qti"."Item" AS g__0 ORDER BY g__0."id" LIMIT $1::int8',
				advice: "NO_GATHER(g__0)",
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
				name: "s__segssns4jy6awntgmnr2fa44o7vefja25vviz3tvsepc4xl4i3ha",
				text: 'SELECT g__0."id", g__0."title" FROM "qti"."Item" AS g__0 WHERE g__0."id" > $1::"qti"."ItemId" ORDER BY g__0."id" LIMIT $2::int8',
				advice: "NO_GATHER(g__0)",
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
	roles: Object.freeze(["author"]),
	stagingTables: Object.freeze([
		Object.freeze({
			copy: 'COPY "__grizzle__qti".st__o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq ("id", "title", "standard") FROM STDIN (FORMAT binary)',
			columns: Object.freeze([
				{ name: "id", type: "text" },
				{ name: "title", type: "text" },
				{ name: "standard", type: "text" }
			]),
			encode: (input) =>
				encoded(
					wire.copyStream(input.items, (item) => [
						wire.writeText(item.id),
						wire.writeText(item.title),
						wire.writeText(item.standard)
					])
				)
		})
	]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s__dkcfst5536m47vvnyi5xkyfulrwflq4k7lpar2c3tywaaelyyjja",
				text: 'SELECT "__grizzle__qti".a__zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq()',
				advice: "",
				params: [],
				columns: [{ name: "a__zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq", type: "int8" }]
			}),
			encode: () => encoded([])
		})
	}),
	outcome: (rows) => wire.int8(rows[0]?.[0] ?? "0"),
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Item__pkey",
			id: "Item.key",
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
		})
	])
})
