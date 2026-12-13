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
	dbRole: "r_author",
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

/** The login `web`. */
export const web = Object.freeze({
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "c_1",
	connections: 2,
	loadConnections: 1,
	slaMillis: 5000,
	fence: Object.freeze({
		sqlstate: "GZ001",
		constraint: "grizzle_fence",
		diagnose: {
			name: "s_diagnose",
			text: 'SELECT "__grizzle_qti".diagnose($1)',
			advice: "",
			params: ["text"],
			columns: [{ name: "diagnose", type: "text" }]
		}
	}),
	domains: Object.freeze([
		{ constraint: "ItemId_check", domain: "ItemId" },
		{ constraint: "StandardId_check", domain: "StandardId" }
	]),
	prologue: Object.freeze({
		name: "s_prologue",
		text: "SELECT set_config('role', $1, true), set_config('statement_timeout', $2, true), set_config('transaction_timeout', $2, true), set_config('lock_timeout', $2, true), set_config('grizzle_r.claims', $3, true), set_config('pg_plan_advice.advice', $4, true), \"__grizzle_qti\".fence($5)",
		advice: "",
		params: ["text", "text", "text", "text", "text"],
		columns: [
			{ name: "role", type: "text" },
			{ name: "statement_timeout", type: "text" },
			{ name: "transaction_timeout", type: "text" },
			{ name: "lock_timeout", type: "text" },
			{ name: "claims", type: "text" },
			{ name: "advice", type: "text" },
			{ name: "fence", type: "bool" }
		]
	}),
	handshake: Object.freeze({
		name: "s_handshake",
		text: 'SELECT * FROM "__grizzle_qti".handshake()',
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
			name: "s_probe_read",
			text: 'SELECT n FROM "__grizzle_qti".cache_probe',
			advice: "",
			params: [],
			columns: [{ name: "n", type: "int8" }]
		},
		bump: {
			name: "s_probe_bump",
			text: 'SELECT "__grizzle_qti".cache_probe_bump()',
			advice: "",
			params: [],
			columns: [{ name: "cache_probe_bump", type: "int8" }]
		}
	}),
	lease: Object.freeze({
		statement: {
			name: "s_lease",
			text: 'SELECT "__grizzle_qti".lease_binding($1, $2)',
			advice: "",
			params: ["text", "text"],
			columns: [{ name: "lease_binding", type: "bool" }]
		},
		ttlMillis: 86400000
	}),
	live: Object.freeze({ slot: "grizzle_qti", publication: "grizzle_qti" }),
	verifier: Object.freeze({
		lockKey: "7368",
		record: Object.freeze({
			name: "s_record",
			text: 'SELECT "__grizzle_qti".record_plan_verdict($1, $2, $3, $4::text[])',
			advice: "",
			params: ["text", "text", "text", "text"],
			columns: [{ name: "record_plan_verdict", type: "bool" }]
		}),
		cases: Object.freeze([])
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
			name: "s_titles",
			text: 'SELECT g_i.title FROM "qti"."Item" AS g_i WHERE g_i.standard = $1::"qti"."StandardId" ORDER BY g_i.id',
			advice: "NO_GATHER(g_i)",
			params: ["text"],
			columns: [{ name: "title", type: "text" }]
		}),
		encode: (input) => encoded([input.standard])
	}),
	cardinality: "Many",
	decode: (rows) => rows.map((cells) => text(cells[0]))
})

/** An alignment of an item to S.1, by one call of its write function. */
export const align = Object.freeze({
	tag: "Write",
	name: "align",
	roles: Object.freeze(["author"]),
	calls: Object.freeze({
		author: Object.freeze({
			statement: Object.freeze({
				name: "s_align",
				text: 'SELECT * FROM "__grizzle_qti".w_align($1)',
				advice: "",
				params: ["text"],
				columns: [
					{ name: "item", type: "text" },
					{ name: "standard", type: "text" }
				]
			}),
			encode: (input) => encoded([input.item])
		})
	}),
	outcome: (rows) => Object.freeze({ item: text(rows[0]?.[0]), standard: text(rows[0]?.[1]) }),
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Alignment_pkey",
			id: "Alignment.key",
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
		}),
		Object.freeze({
			sqlstate: "23503",
			constraint: "Alignment_item_fkey",
			id: "Alignment.item",
			violating: Object.freeze({
				tag: "Read",
				prepared: Object.freeze({
					statement: Object.freeze({
						name: "s_align_violating",
						text: 'SELECT g_a.item FROM "qti"."Alignment" AS g_a WHERE g_a.item = $1',
						advice: "",
						params: ["text"],
						columns: [{ name: "item", type: "text" }]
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
				name: "s_items_first",
				text: 'SELECT g_i.id, g_i.title FROM "qti"."Item" AS g_i ORDER BY g_i.id LIMIT $1::int8',
				advice: "NO_GATHER(g_i)",
				params: ["text"],
				columns: [
					{ name: "id", type: "text" },
					{ name: "title", type: "text" }
				]
			}),
			encode: (call) => encoded([String(call.size + 1)])
		}),
		after: Object.freeze({
			statement: Object.freeze({
				name: "s_items_after",
				text: 'SELECT g_i.id, g_i.title FROM "qti"."Item" AS g_i WHERE g_i.id > $1 ORDER BY g_i.id LIMIT $2::int8',
				advice: "NO_GATHER(g_i)",
				params: ["text", "text"],
				columns: [
					{ name: "id", type: "text" },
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
			copy: 'COPY "__grizzle_qti".st_items (id, title, standard) FROM STDIN (FORMAT binary)',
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
				name: "s_load_items",
				text: 'SELECT * FROM "__grizzle_qti".a_items()',
				advice: "",
				params: [],
				columns: [{ name: "a_items", type: "int8" }]
			}),
			encode: () => encoded([])
		})
	}),
	outcome: (rows) => wire.int8(rows[0]?.[0] ?? "0"),
	refusals: Object.freeze([
		Object.freeze({
			sqlstate: "23505",
			constraint: "Item_pkey",
			id: "Item.key",
			violating: Object.freeze({ tag: "Detail", decode: (detail) => [detail] })
		})
	])
})

/** Every item's id and title, live: a snapshot, then each change to an item, refreshed by its key. */
export const itemsLive = Object.freeze({
	tag: "Watch",
	name: "itemsLive",
	roles: Object.freeze(["author"]),
	snapshot: Object.freeze({
		statement: Object.freeze({
			name: "s_items_live",
			text: 'SELECT ARRAY(SELECT ROW(g_i.id, g_i.title) FROM "qti"."Item" AS g_i ORDER BY g_i.id)::text AS rows, pg_current_snapshot()::text AS snapshot',
			advice: "",
			params: [],
			columns: [
				{ name: "rows", type: "text" },
				{ name: "snapshot", type: "text" }
			]
		}),
		encode: () => encoded([])
	}),
	decode: (cells) => Object.freeze({ id: text(cells[0]), title: text(cells[1]) }),
	keyOf: (row) => wire.recordLiteral([row.id]),
	live: Object.freeze({
		relation: "qti.Item",
		key: Object.freeze([0]),
		refresh: Object.freeze({
			statement: Object.freeze({
				name: "s_items_refresh",
				text: 'SELECT g_i.id, g_i.title FROM "qti"."Item" AS g_i WHERE g_i.id = ANY($1::text[]) ORDER BY g_i.id',
				advice: "",
				params: ["text"],
				columns: [
					{ name: "id", type: "text" },
					{ name: "title", type: "text" }
				]
			}),
			encode: (call) =>
				encoded([wire.arrayLiteral(call.keys.map((key) => wire.record(key)[0] ?? ""))])
		})
	})
})
