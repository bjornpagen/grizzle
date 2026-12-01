/**
 * The witnesses of native.test.ts's explored properties: what each case reaches, a state's acceptance by the native
 * model, a statement or commit refusal and the constraint that refuses it, a NULL a reference skips, a count update, is
 * the native model's to decide over the installed constraints: for each situation, the shortest case of the property's
 * own space a deterministic search of it reached the situation by (test/support/witnesses/search.ts). Written by
 * test/unit/witnesses/write.child.ts, never by hand.
 */

import type { Program } from "#test/support/families/mutate.ts"
import type { Explored, Pair } from "#test/support/native/generate.ts"
import type { Witnesses } from "#test/support/witnesses/search.ts"

/** exploredWitnesses's witnesses, each situation's by its key. */
export const exploredWitnesses: Witnesses<Explored> = {
	/**
	 * a key over fields: case 442 of the search's stream, the shortest reaching it; it also reaches a key over fields →
	 * accepted; a key over fields → accepted with a row on every side; a put; a removal; accepted.
	 */
	"a key over fields": {
		rules: [{ rule: "a key over fields" }],
		variants: { "a repeated key": 2, "an orphan reference": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over a selected side: case 154 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * selected side → accepted; a removal; accepted; an unmatched mirror.
	 */
	"a key over a selected side": {
		rules: [
			{
				rule: "a key over a selected side",
				phi: { kind: "compare", op: "eq", field: "at", value: 0 }
			}
		],
		variants: { "a repeated key": 2, "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a key over a pred term: case 119 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * pred term → accepted; a removal; accepted; an unmatched mirror.
	 */
	"a key over a pred term": {
		rules: [{ rule: "a key over a pred term" }],
		variants: { "a repeated key": 3, "an unmatched mirror": 2, "a negative natural": 3 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [], Seat: [{ owner: 8 }] }
	},
	/**
	 * a key over a selected pred term: case 118 of the search's stream, the shortest reaching it; it also reaches a key
	 * over a selected pred term → accepted; a key over fields; a key over fields → accepted; a put; a removal; accepted.
	 */
	"a key over a selected pred term": {
		rules: [
			{
				rule: "a key over a selected pred term",
				phi: { kind: "literalFirst", op: "ge", value: -1, field: "owner" }
			},
			{ rule: "a key over fields" }
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 3, rank: -1, live: false, slots: 0 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment: case 145 of the search's stream, the shortest reaching it; it also reaches a containment → refused;
	 * a cycle; a cycle → refused; refused; refused at commit; refused by ForeignKey.
	 */
	"a containment": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a containment into a superkey: case 251 of the search's stream, the shortest reaching it; it also reaches a
	 * containment into a superkey → accepted; a removal; accepted.
	 */
	"a containment into a superkey": {
		rules: [{ rule: "a containment into a superkey" }],
		variants: { "an orphan reference": 2, "an unmatched mirror": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment from a selected side: case 243 of the search's stream, the shortest reaching it; it also reaches a
	 * containment from a selected side → accepted; a removal; accepted; natural fields; natural fields → accepted;
	 * natural fields → accepted with a row on every side.
	 */
	"a containment from a selected side": {
		rules: [
			{ rule: "natural fields" },
			{
				rule: "a containment from a selected side",
				phi: {
					kind: "and",
					left: { kind: "in", field: "code", values: [-1, 1] },
					right: { kind: "fields", op: "le", left: "id", right: "code" }
				}
			}
		],
		variants: { "a repeated key": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment into a selected side: case 250 of the search's stream, the shortest reaching it; it also reaches a
	 * containment into a selected side → accepted; a put; a removal; accepted.
	 */
	"a containment into a selected side": {
		rules: [
			{
				rule: "a containment into a selected side",
				psi: { kind: "compare", op: "ne", field: "slots", value: 1 }
			}
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 2, rank: 0, live: true, slots: 0 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment between selected sides: case 187 of the search's stream, the shortest reaching it; it also reaches a
	 * containment between selected sides → accepted; a put; a reference a NULL skips; a removal; accepted; an index out
	 * of order.
	 */
	"a containment between selected sides": {
		rules: [
			{
				rule: "a containment between selected sides",
				phi: { kind: "compare", op: "eq", field: "id", value: 3 },
				psi: {
					kind: "not",
					arg: {
						kind: "and",
						left: { kind: "is", field: "live", value: true },
						right: { kind: "compare", op: "eq", field: "slots", value: 0 }
					}
				}
			}
		],
		variants: { "an index out of order": 3 },
		applied: ["an index out of order"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a closure under pred: case 63 of the search's stream, the shortest reaching it; it also reaches a closure under
	 * pred → accepted; a containment; a containment → accepted; a removal; accepted.
	 */
	"a closure under pred": {
		rules: [{ rule: "a containment" }, { rule: "a closure under pred" }],
		variants: { "a repeated key": 1, "an orphan reference": 2, "a negative natural": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a closure under pred over a selected side: case 287 of the search's stream, the shortest reaching it; it also
	 * reaches a closure under pred over a selected side → accepted; a removal; accepted; an unmatched mirror.
	 */
	"a closure under pred over a selected side": {
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "literalFirst", op: "lt", value: 0, field: "at" }
			}
		],
		variants: { "an orphan reference": 1, "an unmatched mirror": 3 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a cycle: case 145 of the search's stream, the shortest reaching it; it also reaches a containment; a containment →
	 * refused; a cycle → refused; refused; refused at commit; refused by ForeignKey.
	 */
	"a cycle": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * mirrors over whole relations: case 351 of the search's stream, the shortest reaching it; it also reaches a removal;
	 * accepted; mirrors over whole relations → accepted.
	 */
	"mirrors over whole relations": {
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a repeated key": 3 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * mirrors over a selected side: case 358 of the search's stream, the shortest reaching it; it also reaches a removal;
	 * accepted; mirrors over a selected side → accepted; natural fields; natural fields → accepted; natural fields →
	 * accepted with a row on every side.
	 */
	"mirrors over a selected side": {
		rules: [
			{ rule: "natural fields" },
			{
				rule: "mirrors over a selected side",
				phi: { kind: "compare", op: "lt", field: "at", value: 0 }
			}
		],
		variants: { "a repeated key": 1, "an orphan reference": 2, "a negative natural": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a row check: case 312 of the search's stream, the shortest reaching it; it also reaches a key over fields; a key
	 * over fields → accepted; a put; a removal; a row check → accepted; accepted.
	 */
	"a row check": {
		rules: [
			{ rule: "a key over fields" },
			{ rule: "a row check", phi: { kind: "fields", op: "le", left: "id", right: "owner" } }
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 2, rank: 0, live: true, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * natural fields: case 350 of the search's stream, the shortest reaching it; it also reaches a negative natural;
	 * natural fields → refused; refused; refused at a statement; refused by Domain.
	 */
	"natural fields": {
		rules: [{ rule: "natural fields" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: { Owner: [{ id: 1, rank: -1, live: true, slots: -1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * accepted: case 351 of the search's stream, the shortest reaching it; it also reaches a removal; mirrors over whole
	 * relations; mirrors over whole relations → accepted.
	 */
	accepted: {
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a repeated key": 3 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * refused: case 350 of the search's stream, the shortest reaching it; it also reaches a negative natural; natural
	 * fields; natural fields → refused; refused at a statement; refused by Domain.
	 */
	refused: {
		rules: [{ rule: "natural fields" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: { Owner: [{ id: 1, rank: -1, live: true, slots: -1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * refused by PrimaryKey: case 68 of the search's stream, the shortest reaching it; it also reaches a repeated key;
	 * natural fields; natural fields → refused; refused; refused at a statement.
	 */
	"refused by PrimaryKey": {
		rules: [{ rule: "natural fields" }],
		variants: { "a repeated key": 2 },
		applied: ["a repeated key"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: true, at: 0 },
				{ id: 0, owner: 9, code: -1, live: true, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * refused by Unique: case 4 of the search's stream, the shortest reaching it; it also reaches a closure under pred; a
	 * closure under pred → refused; a negative natural; a reference a NULL skips; mirrors over whole relations; mirrors
	 * over whole relations → refused; refused; refused at a statement; refused by Domain; refused by ForeignKey.
	 */
	"refused by Unique": {
		rules: [{ rule: "a closure under pred" }, { rule: "mirrors over whole relations" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: {
			Owner: [{ id: 1, rank: 0, live: false, slots: 1 }],
			Item: [
				{ id: 0, owner: 1, code: -1, live: true, at: -1 },
				{ id: 1, owner: 1, code: 1, live: false, at: -1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * refused by ForeignKey: case 145 of the search's stream, the shortest reaching it; it also reaches a containment; a
	 * containment → refused; a cycle; a cycle → refused; refused; refused at commit.
	 */
	"refused by ForeignKey": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * refused by TableCheck: case 245 of the search's stream, the shortest reaching it; it also reaches a key over a pred
	 * term; a key over a pred term → refused; a row check; a row check → refused; an unmatched mirror; refused; refused
	 * at a statement.
	 */
	"refused by TableCheck": {
		rules: [
			{ rule: "a key over a pred term" },
			{ rule: "a row check", phi: { kind: "in", field: "owner", values: [2] } }
		],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 2,
			"an unmatched mirror": 2,
			"an index out of order": 1
		},
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		}
	},
	/**
	 * refused by Domain: case 350 of the search's stream, the shortest reaching it; it also reaches a negative natural;
	 * natural fields; natural fields → refused; refused; refused at a statement.
	 */
	"refused by Domain": {
		rules: [{ rule: "natural fields" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: { Owner: [{ id: 1, rank: -1, live: true, slots: -1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * refused at a statement: case 350 of the search's stream, the shortest reaching it; it also reaches a negative
	 * natural; natural fields; natural fields → refused; refused; refused by Domain.
	 */
	"refused at a statement": {
		rules: [{ rule: "natural fields" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: { Owner: [{ id: 1, rank: -1, live: true, slots: -1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * refused at commit: case 145 of the search's stream, the shortest reaching it; it also reaches a containment; a
	 * containment → refused; a cycle; a cycle → refused; refused; refused by ForeignKey.
	 */
	"refused at commit": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * rows a NULL holds apart: case 26 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * pred term; a key over a pred term → refused; a negative natural; a repeated key; refused; refused at a statement;
	 * refused by Domain; refused by PrimaryKey.
	 */
	"rows a NULL holds apart": {
		rules: [{ rule: "a key over a pred term" }],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 2,
			"a negative natural": 2,
			"an index out of order": 2
		},
		applied: ["a negative natural", "a repeated key"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: true, at: -1 },
				{ id: 0, owner: 9, code: 1, live: false, at: -1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a reference a NULL skips: case 125 of the search's stream, the shortest reaching it; it also reaches a closure
	 * under pred; a closure under pred → accepted; a closure under pred → accepted with a row on every side; a put; a
	 * removal; accepted; an unmatched mirror.
	 */
	"a reference a NULL skips": {
		rules: [{ rule: "a closure under pred" }],
		variants: { "an orphan reference": 3, "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: true, at: 0 }],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a removal: case 351 of the search's stream, the shortest reaching it; it also reaches accepted; mirrors over whole
	 * relations; mirrors over whole relations → accepted.
	 */
	"a removal": {
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a repeated key": 3 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a put: case 184 of the search's stream, the shortest reaching it; it also reaches a containment; a containment →
	 * accepted; a removal; accepted; an unmatched mirror.
	 */
	"a put": {
		rules: [{ rule: "a containment" }],
		variants: { "an unmatched mirror": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [{ id: 3, rank: 0, live: true, slots: 2 }],
			Item: [],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a repeated key: case 68 of the search's stream, the shortest reaching it; it also reaches natural fields; natural
	 * fields → refused; refused; refused at a statement; refused by PrimaryKey.
	 */
	"a repeated key": {
		rules: [{ rule: "natural fields" }],
		variants: { "a repeated key": 2 },
		applied: ["a repeated key"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: true, at: 0 },
				{ id: 0, owner: 9, code: -1, live: true, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * an orphan reference: case 238 of the search's stream, the shortest reaching it; it also reaches a containment; a
	 * containment → refused; a negative natural; refused; refused at a statement; refused by Domain; refused by
	 * ForeignKey.
	 */
	"an orphan reference": {
		rules: [{ rule: "a containment" }],
		variants: { "a repeated key": 1, "an orphan reference": 3, "a negative natural": 2 },
		applied: ["a negative natural", "an orphan reference"],
		state: {
			Owner: [{ id: 0, rank: -1, live: false, slots: -1 }],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: -1 }],
			Profile: [{ owner: 0 }],
			Seat: []
		}
	},
	/**
	 * an unmatched mirror: case 75 of the search's stream, the shortest reaching it; it also reaches a removal; accepted;
	 * natural fields; natural fields → accepted; natural fields → accepted with a row on every side.
	 */
	"an unmatched mirror": {
		rules: [{ rule: "natural fields" }],
		variants: { "an unmatched mirror": 3, "an index out of order": 2 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a negative natural: case 350 of the search's stream, the shortest reaching it; it also reaches natural fields;
	 * natural fields → refused; refused; refused at a statement; refused by Domain.
	 */
	"a negative natural": {
		rules: [{ rule: "natural fields" }],
		variants: { "a negative natural": 1 },
		applied: ["a negative natural"],
		state: { Owner: [{ id: 1, rank: -1, live: true, slots: -1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * an index out of order: case 224 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * selected side; a key over a selected side → accepted; a put; a removal; accepted.
	 */
	"an index out of order": {
		rules: [
			{
				rule: "a key over a selected side",
				phi: { kind: "fields", op: "ne", left: "id", right: "code" }
			}
		],
		variants: { "an index out of order": 1 },
		applied: ["an index out of order"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: true, at: 1 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over fields → accepted: case 442 of the search's stream, the shortest reaching it; it also reaches a key over
	 * fields; a key over fields → accepted with a row on every side; a put; a removal; accepted.
	 */
	"a key over fields → accepted": {
		rules: [{ rule: "a key over fields" }],
		variants: { "a repeated key": 2, "an orphan reference": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over fields → accepted with a row on every side: case 442 of the search's stream, the shortest reaching it;
	 * it also reaches a key over fields; a key over fields → accepted; a put; a removal; accepted.
	 */
	"a key over fields → accepted with a row on every side": {
		rules: [{ rule: "a key over fields" }],
		variants: { "a repeated key": 2, "an orphan reference": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over fields → refused: case 9 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * pred term; a key over a pred term → refused; a key over fields; a negative natural; refused; refused at a
	 * statement; refused by Domain.
	 */
	"a key over fields → refused": {
		rules: [{ rule: "a key over fields" }, { rule: "a key over a pred term" }],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 3,
			"an unmatched mirror": 1,
			"a negative natural": 1
		},
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over a selected side → accepted: case 154 of the search's stream, the shortest reaching it; it also reaches a
	 * key over a selected side; a removal; accepted; an unmatched mirror.
	 */
	"a key over a selected side → accepted": {
		rules: [
			{
				rule: "a key over a selected side",
				phi: { kind: "compare", op: "eq", field: "at", value: 0 }
			}
		],
		variants: { "a repeated key": 2, "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a key over a selected side → accepted with a row on every side: case 417 of the search's stream, the shortest
	 * reaching it; it also reaches a key over a pred term; a key over a pred term → accepted; a key over a pred term →
	 * accepted with a row on every side; a key over a selected side; a key over a selected side → accepted; a put; a
	 * removal; accepted; an index out of order; an unmatched mirror.
	 */
	"a key over a selected side → accepted with a row on every side": {
		rules: [
			{ rule: "a key over a selected side", phi: { kind: "is", field: "live", value: true } },
			{ rule: "a key over a pred term" }
		],
		variants: { "a repeated key": 2, "an unmatched mirror": 3, "an index out of order": 2 },
		applied: ["an index out of order", "an unmatched mirror"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: -1, live: true, at: 2 },
				{ id: 1, owner: 9, code: -1, live: false, at: 0 }
			],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a key over a selected side → refused: case 237 of the search's stream, the shortest reaching it; it also reaches a
	 * key over a selected side; a negative natural; refused; refused at a statement; refused by Domain.
	 */
	"a key over a selected side → refused": {
		rules: [
			{ rule: "a key over a selected side", phi: { kind: "is", field: "live", value: false } }
		],
		variants: { "an orphan reference": 3, "a negative natural": 3, "an index out of order": 1 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: false, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over a pred term → accepted: case 119 of the search's stream, the shortest reaching it; it also reaches a key
	 * over a pred term; a removal; accepted; an unmatched mirror.
	 */
	"a key over a pred term → accepted": {
		rules: [{ rule: "a key over a pred term" }],
		variants: { "a repeated key": 3, "an unmatched mirror": 2, "a negative natural": 3 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [], Seat: [{ owner: 8 }] }
	},
	/**
	 * a key over a pred term → accepted with a row on every side: case 394 of the search's stream, the shortest reaching
	 * it; it also reaches a key over a pred term; a key over a pred term → accepted; a key over fields; a key over fields
	 * → accepted; a key over fields → accepted with a row on every side; a put; a removal; accepted; an index out of
	 * order; an unmatched mirror.
	 */
	"a key over a pred term → accepted with a row on every side": {
		rules: [{ rule: "a key over a pred term" }, { rule: "a key over fields" }],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 2,
			"an unmatched mirror": 1,
			"a negative natural": 1,
			"an index out of order": 3
		},
		applied: ["an index out of order", "an unmatched mirror"],
		state: {
			Owner: [{ id: 1, rank: -1, live: false, slots: 0 }],
			Item: [{ id: 0, owner: 1, code: 2, live: false, at: 3 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		}
	},
	/**
	 * a key over a pred term → refused: case 9 of the search's stream, the shortest reaching it; it also reaches a key
	 * over a pred term; a key over fields; a key over fields → refused; a negative natural; refused; refused at a
	 * statement; refused by Domain.
	 */
	"a key over a pred term → refused": {
		rules: [{ rule: "a key over fields" }, { rule: "a key over a pred term" }],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 3,
			"an unmatched mirror": 1,
			"a negative natural": 1
		},
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over a selected pred term → accepted: case 118 of the search's stream, the shortest reaching it; it also
	 * reaches a key over a selected pred term; a key over fields; a key over fields → accepted; a put; a removal;
	 * accepted.
	 */
	"a key over a selected pred term → accepted": {
		rules: [
			{
				rule: "a key over a selected pred term",
				phi: { kind: "literalFirst", op: "ge", value: -1, field: "owner" }
			},
			{ rule: "a key over fields" }
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 3, rank: -1, live: false, slots: 0 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a key over a selected pred term → accepted with a row on every side: case 215 of the search's stream, the shortest
	 * reaching it; it also reaches a key over a selected pred term; a key over a selected pred term → accepted; a put; a
	 * removal; accepted; an index out of order.
	 */
	"a key over a selected pred term → accepted with a row on every side": {
		rules: [
			{
				rule: "a key over a selected pred term",
				phi: { kind: "literalFirst", op: "ne", value: 3, field: "at" }
			}
		],
		variants: { "an index out of order": 2 },
		applied: ["an index out of order"],
		state: {
			Owner: [{ id: 3, rank: 2, live: false, slots: 1 }],
			Item: [
				{ id: 0, owner: 3, code: 1, live: false, at: 2 },
				{ id: 1, owner: 3, code: 2, live: true, at: 0 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a key over a selected pred term → refused: case 341 of the search's stream, the shortest reaching it; it also
	 * reaches a key over a selected pred term; a row check; a row check → refused; mirrors over whole relations; mirrors
	 * over whole relations → refused; refused; refused at a statement; refused by TableCheck.
	 */
	"a key over a selected pred term → refused": {
		rules: [
			{ rule: "mirrors over whole relations" },
			{ rule: "a row check", phi: { kind: "fields", op: "gt", left: "id", right: "code" } },
			{
				rule: "a key over a selected pred term",
				phi: { kind: "not", arg: { kind: "is", field: "live", value: false } }
			}
		],
		variants: { "an orphan reference": 1, "a negative natural": 1 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: true, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a containment → accepted: case 184 of the search's stream, the shortest reaching it; it also reaches a containment;
	 * a put; a removal; accepted; an unmatched mirror.
	 */
	"a containment → accepted": {
		rules: [{ rule: "a containment" }],
		variants: { "an unmatched mirror": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [{ id: 3, rank: 0, live: true, slots: 2 }],
			Item: [],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a containment → accepted with a row on every side: case 181 of the search's stream, the shortest reaching it; it
	 * also reaches a containment; a containment → accepted; a put; a removal; accepted.
	 */
	"a containment → accepted with a row on every side": {
		rules: [{ rule: "a containment" }],
		variants: { "an orphan reference": 1, "an index out of order": 2 },
		applied: [],
		state: {
			Owner: [{ id: 2, rank: -1, live: false, slots: 2 }],
			Item: [{ id: 0, owner: 2, code: 0, live: true, at: 0 }],
			Profile: [{ owner: 2 }],
			Seat: [{ owner: 2 }]
		}
	},
	/**
	 * a containment → refused: case 145 of the search's stream, the shortest reaching it; it also reaches a containment;
	 * a cycle; a cycle → refused; refused; refused at commit; refused by ForeignKey.
	 */
	"a containment → refused": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a containment into a superkey → accepted: case 251 of the search's stream, the shortest reaching it; it also
	 * reaches a containment into a superkey; a removal; accepted.
	 */
	"a containment into a superkey → accepted": {
		rules: [{ rule: "a containment into a superkey" }],
		variants: { "an orphan reference": 2, "an unmatched mirror": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment into a superkey → accepted with a row on every side: case 455 of the search's stream, the shortest
	 * reaching it; it also reaches a closure under pred; a closure under pred over a selected side; a closure under pred
	 * over a selected side → accepted; a closure under pred over a selected side → accepted with a row on every side; a
	 * closure under pred → accepted; a closure under pred → accepted with a row on every side; a containment into a
	 * superkey; a containment into a superkey → accepted; a put; a reference a NULL skips; a removal; accepted; an
	 * unmatched mirror.
	 */
	"a containment into a superkey → accepted with a row on every side": {
		rules: [
			{ rule: "a containment into a superkey" },
			{ rule: "a closure under pred" },
			{
				rule: "a closure under pred over a selected side",
				phi: {
					kind: "or",
					left: { kind: "in", field: "owner", values: [1] },
					right: { kind: "compare", op: "eq", field: "owner", value: 0 }
				}
			}
		],
		variants: { "an unmatched mirror": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [
				{ id: 2, rank: -1, live: true, slots: 2 },
				{ id: 1, rank: 0, live: true, slots: 1 }
			],
			Item: [
				{ id: 0, owner: 1, code: 0, live: true, at: 0 },
				{ id: 1, owner: 2, code: -1, live: true, at: 0 },
				{ id: 2, owner: 2, code: -1, live: true, at: 1 }
			],
			Profile: [{ owner: 1 }, { owner: 9 }],
			Seat: [{ owner: 9 }]
		}
	},
	/**
	 * a containment into a superkey → refused: case 436 of the search's stream, the shortest reaching it; it also reaches
	 * a containment into a superkey; refused; refused at commit; refused by ForeignKey.
	 */
	"a containment into a superkey → refused": {
		rules: [{ rule: "a containment into a superkey" }],
		variants: { "an orphan reference": 2, "a negative natural": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 0, live: false, at: 0 },
				{ id: 1, owner: 9, code: -1, live: false, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a containment from a selected side → accepted: case 243 of the search's stream, the shortest reaching it; it also
	 * reaches a containment from a selected side; a removal; accepted; natural fields; natural fields → accepted; natural
	 * fields → accepted with a row on every side.
	 */
	"a containment from a selected side → accepted": {
		rules: [
			{ rule: "natural fields" },
			{
				rule: "a containment from a selected side",
				phi: {
					kind: "and",
					left: { kind: "in", field: "code", values: [-1, 1] },
					right: { kind: "fields", op: "le", left: "id", right: "code" }
				}
			}
		],
		variants: { "a repeated key": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment from a selected side → accepted with a row on every side: case 111 of the search's stream, the
	 * shortest reaching it; it also reaches a containment from a selected side; a containment from a selected side →
	 * accepted; a put; a reference a NULL skips; a removal; accepted; an unmatched mirror.
	 */
	"a containment from a selected side → accepted with a row on every side": {
		rules: [
			{
				rule: "a containment from a selected side",
				phi: { kind: "not", arg: { kind: "is", field: "live", value: true } }
			}
		],
		variants: { "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [{ id: 0, rank: 2, live: true, slots: 2 }],
			Item: [
				{ id: 0, owner: 0, code: 2, live: true, at: 0 },
				{ id: 1, owner: 0, code: 2, live: true, at: 1 },
				{ id: 2, owner: 0, code: 1, live: false, at: 2 }
			],
			Profile: [{ owner: 0 }, { owner: 9 }],
			Seat: [{ owner: 9 }]
		}
	},
	/**
	 * a containment from a selected side → refused: case 49 of the search's stream, the shortest reaching it; it also
	 * reaches a containment from a selected side; an unmatched mirror; refused; refused at commit; refused by ForeignKey.
	 */
	"a containment from a selected side → refused": {
		rules: [
			{
				rule: "a containment from a selected side",
				phi: { kind: "not", arg: { kind: "is", field: "live", value: true } }
			}
		],
		variants: { "a repeated key": 3, "an unmatched mirror": 2, "a negative natural": 2 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 0 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }]
		}
	},
	/**
	 * a containment into a selected side → accepted: case 250 of the search's stream, the shortest reaching it; it also
	 * reaches a containment into a selected side; a put; a removal; accepted.
	 */
	"a containment into a selected side → accepted": {
		rules: [
			{
				rule: "a containment into a selected side",
				psi: { kind: "compare", op: "ne", field: "slots", value: 1 }
			}
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 2, rank: 0, live: true, slots: 0 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a containment into a selected side → accepted with a row on every side: case 87 of the search's stream, the
	 * shortest reaching it; it also reaches a containment into a selected side; a containment into a selected side →
	 * accepted; a put; a removal; accepted.
	 */
	"a containment into a selected side → accepted with a row on every side": {
		rules: [
			{
				rule: "a containment into a selected side",
				psi: {
					kind: "and",
					left: { kind: "literalFirst", op: "ne", value: 0, field: "rank" },
					right: {
						kind: "or",
						left: { kind: "is", field: "live", value: false },
						right: { kind: "is", field: "live", value: true }
					}
				}
			}
		],
		variants: { "a repeated key": 1, "an unmatched mirror": 1 },
		applied: [],
		state: {
			Owner: [{ id: 3, rank: -1, live: true, slots: 1 }],
			Item: [{ id: 0, owner: 3, code: -1, live: false, at: 0 }],
			Profile: [{ owner: 3 }],
			Seat: []
		}
	},
	/**
	 * a containment into a selected side → refused: case 296 of the search's stream, the shortest reaching it; it also
	 * reaches a containment into a selected side; an unmatched mirror; refused; refused at commit; refused by ForeignKey.
	 */
	"a containment into a selected side → refused": {
		rules: [
			{
				rule: "a containment into a selected side",
				psi: { kind: "is", field: "live", value: true }
			}
		],
		variants: { "an orphan reference": 2, "an unmatched mirror": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }]
		}
	},
	/**
	 * a containment between selected sides → accepted: case 187 of the search's stream, the shortest reaching it; it also
	 * reaches a containment between selected sides; a put; a reference a NULL skips; a removal; accepted; an index out of
	 * order.
	 */
	"a containment between selected sides → accepted": {
		rules: [
			{
				rule: "a containment between selected sides",
				phi: { kind: "compare", op: "eq", field: "id", value: 3 },
				psi: {
					kind: "not",
					arg: {
						kind: "and",
						left: { kind: "is", field: "live", value: true },
						right: { kind: "compare", op: "eq", field: "slots", value: 0 }
					}
				}
			}
		],
		variants: { "an index out of order": 3 },
		applied: ["an index out of order"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a containment between selected sides → accepted with a row on every side: case 185 of the search's stream, the
	 * shortest reaching it; it also reaches a containment between selected sides; a containment between selected sides →
	 * accepted; a put; a removal; accepted; an unmatched mirror.
	 */
	"a containment between selected sides → accepted with a row on every side": {
		rules: [
			{
				rule: "a containment between selected sides",
				phi: { kind: "is", field: "live", value: false },
				psi: { kind: "compare", op: "ne", field: "id", value: -1 }
			}
		],
		variants: { "an unmatched mirror": 2, "an index out of order": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [{ id: 3, rank: 1, live: true, slots: 1 }],
			Item: [
				{ id: 0, owner: 3, code: 1, live: false, at: 0 },
				{ id: 1, owner: 3, code: 1, live: false, at: 1 },
				{ id: 2, owner: 3, code: 1, live: false, at: 2 }
			],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a containment between selected sides → refused: case 60 of the search's stream, the shortest reaching it; it also
	 * reaches a closure under pred; a closure under pred → refused; a containment between selected sides; a negative
	 * natural; a reference a NULL skips; refused; refused at a statement; refused by Domain.
	 */
	"a containment between selected sides → refused": {
		rules: [
			{ rule: "a closure under pred" },
			{
				rule: "a containment between selected sides",
				phi: { kind: "fields", op: "eq", left: "id", right: "owner" },
				psi: { kind: "not", arg: { kind: "between", field: "id", low: -1, high: 0 } }
			}
		],
		variants: { "a negative natural": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [
				{ id: 1, rank: 0, live: true, slots: -1 },
				{ id: 3, rank: 1, live: false, slots: -1 }
			],
			Item: [{ id: 0, owner: 1, code: 2, live: true, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a closure under pred → accepted: case 63 of the search's stream, the shortest reaching it; it also reaches a
	 * closure under pred; a containment; a containment → accepted; a removal; accepted.
	 */
	"a closure under pred → accepted": {
		rules: [{ rule: "a containment" }, { rule: "a closure under pred" }],
		variants: { "a repeated key": 1, "an orphan reference": 2, "a negative natural": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a closure under pred → accepted with a row on every side: case 125 of the search's stream, the shortest reaching
	 * it; it also reaches a closure under pred; a closure under pred → accepted; a put; a reference a NULL skips; a
	 * removal; accepted; an unmatched mirror.
	 */
	"a closure under pred → accepted with a row on every side": {
		rules: [{ rule: "a closure under pred" }],
		variants: { "an orphan reference": 3, "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: true, at: 0 }],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	/**
	 * a closure under pred → refused: case 164 of the search's stream, the shortest reaching it; it also reaches a
	 * closure under pred; a negative natural; refused; refused at a statement; refused by Domain.
	 */
	"a closure under pred → refused": {
		rules: [{ rule: "a closure under pred" }],
		variants: { "a negative natural": 2 },
		applied: ["a negative natural"],
		state: {
			Owner: [
				{ id: 1, rank: -1, live: true, slots: -1 },
				{ id: 2, rank: 2, live: true, slots: 2 }
			],
			Item: [],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a closure under pred over a selected side → accepted: case 287 of the search's stream, the shortest reaching it; it
	 * also reaches a closure under pred over a selected side; a removal; accepted; an unmatched mirror.
	 */
	"a closure under pred over a selected side → accepted": {
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "literalFirst", op: "lt", value: 0, field: "at" }
			}
		],
		variants: { "an orphan reference": 1, "an unmatched mirror": 3 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a closure under pred over a selected side → accepted with a row on every side: case 396 of the search's stream, the
	 * shortest reaching it; it also reaches a closure under pred over a selected side; a closure under pred over a
	 * selected side → accepted; a put; a reference a NULL skips; a removal; accepted; an orphan reference; an unmatched
	 * mirror.
	 */
	"a closure under pred over a selected side → accepted with a row on every side": {
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "between", field: "code", low: -1, high: 0 }
			}
		],
		variants: { "an orphan reference": 2, "an unmatched mirror": 3 },
		applied: ["an orphan reference", "an unmatched mirror"],
		state: {
			Owner: [
				{ id: 3, rank: 2, live: false, slots: 2 },
				{ id: 1, rank: 1, live: true, slots: 0 }
			],
			Item: [
				{ id: 0, owner: 9, code: 0, live: true, at: 0 },
				{ id: 1, owner: 9, code: 0, live: true, at: 1 }
			],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		}
	},
	/**
	 * a closure under pred over a selected side → refused: case 34 of the search's stream, the shortest reaching it; it
	 * also reaches a closure under pred over a selected side; a negative natural; a reference a NULL skips; refused;
	 * refused at a statement; refused by Domain; refused by Unique.
	 */
	"a closure under pred over a selected side → refused": {
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "literalFirst", op: "lt", value: 2, field: "owner" }
			}
		],
		variants: { "an orphan reference": 1, "a negative natural": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 0, live: true, at: -1 },
				{ id: 1, owner: 9, code: 2, live: false, at: -1 },
				{ id: 2, owner: 9, code: -1, live: false, at: -1 }
			],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a cycle → accepted: case 314 of the search's stream, the shortest reaching it; it also reaches a cycle; a put; a
	 * removal; accepted; an index out of order.
	 */
	"a cycle → accepted": {
		rules: [{ rule: "a cycle" }],
		variants: { "an index out of order": 3 },
		applied: ["an index out of order"],
		state: {
			Owner: [
				{ id: 2, rank: -1, live: true, slots: 0 },
				{ id: 1, rank: 0, live: true, slots: 2 }
			],
			Item: [{ id: 0, owner: 2, code: 1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * a cycle → accepted with a row on every side: case 100 of the search's stream, the shortest reaching it; it also
	 * reaches a closure under pred over a selected side; a closure under pred over a selected side → accepted; a cycle; a
	 * cycle → accepted; a put; a reference a NULL skips; a removal; accepted.
	 */
	"a cycle → accepted with a row on every side": {
		rules: [
			{ rule: "a cycle" },
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "between", field: "id", low: 2, high: 3 }
			}
		],
		variants: { "a repeated key": 2 },
		applied: [],
		state: {
			Owner: [{ id: 1, rank: -1, live: true, slots: 2 }],
			Item: [{ id: 0, owner: 1, code: -1, live: false, at: 0 }],
			Profile: [{ owner: 1 }],
			Seat: [{ owner: 1 }]
		}
	},
	/**
	 * a cycle → refused: case 145 of the search's stream, the shortest reaching it; it also reaches a containment; a
	 * containment → refused; a cycle; refused; refused at commit; refused by ForeignKey.
	 */
	"a cycle → refused": {
		rules: [{ rule: "a cycle" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * mirrors over whole relations → accepted: case 351 of the search's stream, the shortest reaching it; it also reaches
	 * a removal; accepted; mirrors over whole relations.
	 */
	"mirrors over whole relations → accepted": {
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a repeated key": 3 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * mirrors over whole relations → accepted with a row on every side: case 2 of the search's stream, the shortest
	 * reaching it; it also reaches a key over fields; a key over fields → accepted; a put; a removal; accepted; mirrors
	 * over whole relations; mirrors over whole relations → accepted.
	 */
	"mirrors over whole relations → accepted with a row on every side": {
		rules: [{ rule: "mirrors over whole relations" }, { rule: "a key over fields" }],
		variants: { "an orphan reference": 3, "an index out of order": 3 },
		applied: [],
		state: {
			Owner: [{ id: 2, rank: 1, live: true, slots: 2 }],
			Item: [],
			Profile: [{ owner: 2 }],
			Seat: []
		}
	},
	/**
	 * mirrors over whole relations → refused: case 382 of the search's stream, the shortest reaching it; it also reaches
	 * a negative natural; mirrors over whole relations; refused; refused at a statement; refused by Domain; refused by
	 * ForeignKey.
	 */
	"mirrors over whole relations → refused": {
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a negative natural": 2, "an index out of order": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [
				{ id: 0, rank: 0, live: false, slots: -1 },
				{ id: 2, rank: -1, live: true, slots: -1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		}
	},
	/**
	 * mirrors over a selected side → accepted: case 358 of the search's stream, the shortest reaching it; it also reaches
	 * a removal; accepted; mirrors over a selected side; natural fields; natural fields → accepted; natural fields →
	 * accepted with a row on every side.
	 */
	"mirrors over a selected side → accepted": {
		rules: [
			{ rule: "natural fields" },
			{
				rule: "mirrors over a selected side",
				phi: { kind: "compare", op: "lt", field: "at", value: 0 }
			}
		],
		variants: { "a repeated key": 1, "an orphan reference": 2, "a negative natural": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * mirrors over a selected side → accepted with a row on every side: case 275 of the search's stream, the shortest
	 * reaching it; it also reaches a closure under pred; a closure under pred → accepted; a closure under pred → accepted
	 * with a row on every side; a put; a reference a NULL skips; a removal; accepted; mirrors over a selected side;
	 * mirrors over a selected side → accepted.
	 */
	"mirrors over a selected side → accepted with a row on every side": {
		rules: [
			{
				rule: "mirrors over a selected side",
				phi: {
					kind: "and",
					left: {
						kind: "or",
						left: { kind: "fields", op: "ge", left: "id", right: "code" },
						right: { kind: "compare", op: "ge", field: "id", value: 3 }
					},
					right: { kind: "not", arg: { kind: "compare", op: "eq", field: "at", value: 1 } }
				}
			},
			{ rule: "a closure under pred" }
		],
		variants: { "a repeated key": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: false, at: 0 }],
			Profile: [{ owner: 0 }],
			Seat: [{ owner: 0 }]
		}
	},
	/**
	 * mirrors over a selected side → refused: case 95 of the search's stream, the shortest reaching it; it also reaches a
	 * containment into a superkey; a containment into a superkey → refused; a cycle; a cycle → refused; an unmatched
	 * mirror; mirrors over a selected side; refused; refused at commit; refused by ForeignKey.
	 */
	"mirrors over a selected side → refused": {
		rules: [
			{ rule: "a cycle" },
			{
				rule: "mirrors over a selected side",
				phi: { kind: "compare", op: "le", field: "id", value: 2 }
			},
			{ rule: "a containment into a superkey" }
		],
		variants: { "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] }
	},
	/**
	 * a row check → accepted: case 312 of the search's stream, the shortest reaching it; it also reaches a key over
	 * fields; a key over fields → accepted; a put; a removal; a row check; accepted.
	 */
	"a row check → accepted": {
		rules: [
			{ rule: "a key over fields" },
			{ rule: "a row check", phi: { kind: "fields", op: "le", left: "id", right: "owner" } }
		],
		variants: { "an index out of order": 2 },
		applied: [],
		state: { Owner: [{ id: 2, rank: 0, live: true, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	/**
	 * a row check → accepted with a row on every side: case 399 of the search's stream, the shortest reaching it; it also
	 * reaches a put; a removal; a row check; a row check → accepted; accepted; an unmatched mirror; mirrors over a
	 * selected side; mirrors over a selected side → accepted; mirrors over a selected side → accepted with a row on every
	 * side.
	 */
	"a row check → accepted with a row on every side": {
		rules: [
			{
				rule: "mirrors over a selected side",
				phi: { kind: "literalFirst", op: "le", value: -1, field: "owner" }
			},
			{ rule: "a row check", phi: { kind: "between", field: "id", low: -1, high: 2 } }
		],
		variants: { "an unmatched mirror": 1 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: -1, live: true, at: 0 },
				{ id: 1, owner: 9, code: 1, live: true, at: 1 },
				{ id: 2, owner: 9, code: 2, live: true, at: 2 }
			],
			Profile: [{ owner: 1 }, { owner: 2 }, { owner: 9 }],
			Seat: [{ owner: 2 }, { owner: 9 }, { owner: 8 }]
		}
	},
	/**
	 * a row check → refused: case 245 of the search's stream, the shortest reaching it; it also reaches a key over a pred
	 * term; a key over a pred term → refused; a row check; an unmatched mirror; refused; refused at a statement; refused
	 * by TableCheck.
	 */
	"a row check → refused": {
		rules: [
			{ rule: "a key over a pred term" },
			{ rule: "a row check", phi: { kind: "in", field: "owner", values: [2] } }
		],
		variants: {
			"a repeated key": 3,
			"an orphan reference": 2,
			"an unmatched mirror": 2,
			"an index out of order": 1
		},
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		}
	}
}

/** finWitnesses's witnesses, each situation's by its key. */
export const finWitnesses: Witnesses<Program> = {
	/**
	 * the theorem holds: case 289 of the search's stream, the shortest reaching it; it also reaches a reference a NULL
	 * skips; accepted.
	 */
	"the theorem holds": {
		shape: "ordered",
		families: [],
		forms: { swap: 2, drop: 3, orphan: 1 },
		steps: [
			{
				command: "create",
				parameters: {
					statements: [{ kind: "create", owner: 0, count: 0 }],
					after: [{ owner: 0, members: [] }]
				}
			}
		]
	},
	/**
	 * breach twice: case 89 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; refused; refused by Unique; the theorem holds; violates key.
	 */
	"breach twice": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 1] }],
		forms: { twice: 3 },
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 1, member: 2 }] }],
					breaks: "twice"
				}
			}
		]
	},
	/**
	 * breach orphan: case 235 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; refused; refused by ForeignKey; the theorem holds; violates holding.
	 */
	"breach orphan": {
		shape: "ordered",
		families: [
			{ owner: 0, members: [3, 4, 0] },
			{ owner: 1, members: [1, 2] }
		],
		forms: { create: 1, remove: 2, swap: 2, "count-edit": 1, beyond: 3, orphan: 2 },
		steps: [
			{
				command: "orphan",
				parameters: { statements: [{ kind: "drop", owner: 0 }], breaks: "orphan" }
			}
		]
	},
	/**
	 * breach beyond: case 20 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; refused; refused by ForeignKey; the theorem holds; violates closure.
	 */
	"breach beyond": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 1] }],
		forms: { "insert-at": 2, beyond: 1, gap: 3 },
		steps: [
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 2, next: 2, member: 2 }] }],
					breaks: "beyond"
				}
			}
		]
	},
	/**
	 * breach gap: case 250 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; refused; refused by ForeignKey; the theorem holds; violates closure.
	 */
	"breach gap": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 1] }],
		forms: { swap: 1, replace: 1, "count-edit": 3, gap: 2, orphan: 1 },
		steps: [
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [0] }], breaks: "gap" }
			}
		]
	},
	/**
	 * violates identity: case 367 of the search's stream, the shortest reaching it; it also reaches a reference a NULL
	 * skips; accepted; breach gap; breach orphan; breach twice; refused; refused by ForeignKey; refused by PrimaryKey;
	 * refused by Unique; the theorem holds; violates holding; violates key; violates last.
	 */
	"violates identity": {
		shape: "ordered",
		families: [],
		forms: {
			create: 2,
			append: 2,
			remove: 1,
			swap: 1,
			replace: 3,
			drop: 1,
			"count-edit": 3,
			beyond: 2,
			gap: 1,
			orphan: 1,
			misorder: 1
		},
		steps: [
			{
				command: "misorder",
				parameters: {
					form: "create",
					prescribed: [
						{ kind: "create", owner: 0, count: 1 },
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] }
					],
					statements: [
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] },
						{ kind: "create", owner: 0, count: 1 }
					],
					after: [{ owner: 0, members: [0] }]
				}
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 1, count: 2 },
						{
							kind: "insert",
							rows: [
								{ group: 1, at: 1, next: 1, member: 2 },
								{ group: 1, at: 0, next: 1, member: 1 }
							]
						}
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1, 2] }
					]
				}
			},
			{
				command: "orphan",
				parameters: { statements: [{ kind: "drop", owner: 0 }], breaks: "orphan" }
			},
			{
				command: "append",
				parameters: {
					statements: [
						{ kind: "successor", member: 2, next: 2 },
						{ kind: "count", owner: 1, count: 5 },
						{
							kind: "insert",
							rows: [
								{ group: 1, at: 2, next: 3, member: 3 },
								{ group: 1, at: 3, next: 4, member: 4 },
								{ group: 1, at: 4, next: 4, member: 5 }
							]
						}
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1, 2, 3, 4, 5] }
					]
				}
			},
			{
				command: "remove",
				parameters: {
					statements: [
						{ kind: "delete", members: [2, 3, 4, 5] },
						{ kind: "count", owner: 1, count: 4 },
						{
							kind: "insert",
							rows: [
								{ group: 1, at: 2, next: 3, member: 4 },
								{ group: 1, at: 3, next: 3, member: 5 },
								{ group: 1, at: 1, next: 2, member: 3 }
							]
						}
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1, 3, 4, 5] }
					]
				}
			},
			{
				command: "misorder",
				parameters: {
					form: "swap",
					prescribed: [
						{ kind: "delete", members: [1, 3, 4, 5] },
						{
							kind: "insert",
							rows: [
								{ group: 1, at: 1, next: 2, member: 1 },
								{ group: 1, at: 3, next: 3, member: 5 },
								{ group: 1, at: 0, next: 1, member: 3 },
								{ group: 1, at: 2, next: 3, member: 4 }
							]
						}
					],
					statements: [
						{
							kind: "insert",
							rows: [
								{ group: 1, at: 1, next: 2, member: 1 },
								{ group: 1, at: 3, next: 3, member: 5 },
								{ group: 1, at: 0, next: 1, member: 3 },
								{ group: 1, at: 2, next: 3, member: 4 }
							]
						},
						{ kind: "delete", members: [1, 3, 4, 5] }
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [3, 1, 4, 5] }
					]
				}
			}
		]
	},
	/**
	 * violates key: case 89 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; breach twice; refused; refused by Unique; the theorem holds.
	 */
	"violates key": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 1] }],
		forms: { twice: 3 },
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 1, member: 2 }] }],
					breaks: "twice"
				}
			}
		]
	},
	/**
	 * violates holding: case 235 of the search's stream, the shortest reaching it; it also reaches a reference a NULL
	 * skips; accepted; breach orphan; refused; refused by ForeignKey; the theorem holds.
	 */
	"violates holding": {
		shape: "ordered",
		families: [
			{ owner: 0, members: [3, 4, 0] },
			{ owner: 1, members: [1, 2] }
		],
		forms: { create: 1, remove: 2, swap: 2, "count-edit": 1, beyond: 3, orphan: 2 },
		steps: [
			{
				command: "orphan",
				parameters: { statements: [{ kind: "drop", owner: 0 }], breaks: "orphan" }
			}
		]
	},
	/**
	 * violates last: case 78 of the search's stream, the shortest reaching it; it also reaches a reference a NULL skips;
	 * accepted; breach gap; refused; refused by ForeignKey; the theorem holds.
	 */
	"violates last": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 2, 1] }],
		forms: { create: 2, "insert-at": 1, drop: 3, "count-edit": 2 },
		steps: [
			{
				command: "drop",
				parameters: {
					statements: [
						{ kind: "delete", members: [0, 2, 1] },
						{ kind: "drop", owner: 0 }
					],
					after: []
				}
			}
		]
	},
	/**
	 * violates closure: case 250 of the search's stream, the shortest reaching it; it also reaches a reference a NULL
	 * skips; accepted; breach gap; refused; refused by ForeignKey; the theorem holds.
	 */
	"violates closure": {
		shape: "counted",
		families: [{ owner: 0, members: [0, 1] }],
		forms: { swap: 1, replace: 1, "count-edit": 3, gap: 2, orphan: 1 },
		steps: [
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [0] }], breaks: "gap" }
			}
		]
	}
}

/** familyWitnesses's witnesses, each situation's by its key. */
export const familyWitnesses: Witnesses<Program> = {
	/**
	 * ordered: case 10 of the search's stream, the shortest reaching it; it also reaches breach gap; committed; the
	 * theorem holds.
	 */
	ordered: {
		shape: "ordered",
		families: [],
		forms: { append: 3, remove: 2, "insert-at": 2, drop: 2, orphan: 2, misorder: 1 },
		steps: [
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 0, count: 2 },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 1, member: 1 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						}
					],
					after: [{ owner: 0, members: [0, 1] }]
				}
			}
		]
	},
	/**
	 * counted: case 5 of the search's stream, the shortest reaching it; it also reaches a count update; breach gap;
	 * counted → a count update; counted → refused by last; refused at commit; refused by last; the theorem holds.
	 */
	counted: {
		shape: "counted",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 2,
			append: 1,
			remove: 2,
			"insert-at": 2,
			swap: 1,
			replace: 2,
			drop: 2,
			"count-edit": 2,
			beyond: 3,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 1 }], breaks: "gap" }
			}
		]
	},
	/**
	 * committed: case 10 of the search's stream, the shortest reaching it; it also reaches breach gap; ordered; the
	 * theorem holds.
	 */
	committed: {
		shape: "ordered",
		families: [],
		forms: { append: 3, remove: 2, "insert-at": 2, drop: 2, orphan: 2, misorder: 1 },
		steps: [
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 0, count: 2 },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 1, member: 1 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						}
					],
					after: [{ owner: 0, members: [0, 1] }]
				}
			}
		]
	},
	/**
	 * refused at a statement: case 2 of the search's stream, the shortest reaching it; it also reaches breach gap; breach
	 * twice; committed; counted; counted → refused by key; refused by key; the theorem holds.
	 */
	"refused at a statement": {
		shape: "counted",
		families: [{ owner: 0, members: [0] }],
		forms: { create: 2, "insert-at": 3, gap: 2, twice: 3, orphan: 3 },
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 1 }] }],
					breaks: "twice"
				}
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 1, count: 1 },
						{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1] }
					]
				}
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 2 }] }],
					breaks: "twice"
				}
			}
		]
	},
	/**
	 * refused at commit: case 5 of the search's stream, the shortest reaching it; it also reaches a count update; breach
	 * gap; counted; counted → a count update; counted → refused by last; refused by last; the theorem holds.
	 */
	"refused at commit": {
		shape: "counted",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 2,
			append: 1,
			remove: 2,
			"insert-at": 2,
			swap: 1,
			replace: 2,
			drop: 2,
			"count-edit": 2,
			beyond: 3,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 1 }], breaks: "gap" }
			}
		]
	},
	/**
	 * a count update: case 5 of the search's stream, the shortest reaching it; it also reaches breach gap; counted;
	 * counted → a count update; counted → refused by last; refused at commit; refused by last; the theorem holds.
	 */
	"a count update": {
		shape: "counted",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 2,
			append: 1,
			remove: 2,
			"insert-at": 2,
			swap: 1,
			replace: 2,
			drop: 2,
			"count-edit": 2,
			beyond: 3,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 1 }], breaks: "gap" }
			}
		]
	},
	/**
	 * refused by identity: case 24 of the search's stream, the shortest reaching it; it also reaches a count update;
	 * breach gap; breach twice; committed; ordered; ordered → a count update; ordered → refused by identity; ordered →
	 * refused by key; refused at a statement; refused by key; the theorem holds.
	 */
	"refused by identity": {
		shape: "ordered",
		families: [],
		forms: {
			create: 2,
			append: 3,
			remove: 2,
			"insert-at": 3,
			swap: 1,
			replace: 1,
			"count-edit": 1,
			beyond: 2,
			twice: 1,
			orphan: 2,
			misorder: 3
		},
		steps: [
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 0, count: 2 },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 0, next: 1, member: 0 },
								{ group: 0, at: 1, next: 1, member: 1 }
							]
						}
					],
					after: [{ owner: 0, members: [0, 1] }]
				}
			},
			{
				command: "misorder",
				parameters: {
					form: "replace",
					prescribed: [
						{ kind: "delete", members: [0, 1] },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 1, member: 1 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						}
					],
					statements: [
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 1, member: 1 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						},
						{ kind: "delete", members: [0, 1] }
					],
					after: [{ owner: 0, members: [0, 1] }]
				}
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 1, member: 2 }] }],
					breaks: "twice"
				}
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 1, member: 2 }] }],
					breaks: "twice"
				}
			},
			{
				command: "insert-at",
				parameters: {
					statements: [
						{ kind: "delete", members: [0, 1] },
						{ kind: "count", owner: 0, count: 4 },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 2, member: 3 },
								{ group: 0, at: 2, next: 3, member: 0 },
								{ group: 0, at: 0, next: 1, member: 2 },
								{ group: 0, at: 3, next: 3, member: 1 }
							]
						}
					],
					after: [{ owner: 0, members: [2, 3, 0, 1] }]
				}
			}
		]
	},
	/**
	 * refused by key: case 2 of the search's stream, the shortest reaching it; it also reaches breach gap; breach twice;
	 * committed; counted; counted → refused by key; refused at a statement; the theorem holds.
	 */
	"refused by key": {
		shape: "counted",
		families: [{ owner: 0, members: [0] }],
		forms: { create: 2, "insert-at": 3, gap: 2, twice: 3, orphan: 3 },
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 1 }] }],
					breaks: "twice"
				}
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 1, count: 1 },
						{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1] }
					]
				}
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 2 }] }],
					breaks: "twice"
				}
			}
		]
	},
	/**
	 * refused by holding: case 21 of the search's stream, the shortest reaching it; it also reaches breach gap; breach
	 * orphan; committed; ordered; ordered → refused by holding; refused at commit; the theorem holds.
	 */
	"refused by holding": {
		shape: "ordered",
		families: [{ owner: 0, members: [0] }],
		forms: {
			create: 1,
			append: 2,
			remove: 1,
			"insert-at": 2,
			swap: 2,
			replace: 1,
			drop: 1,
			"count-edit": 3,
			beyond: 2,
			gap: 1,
			twice: 2,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 1, count: 1 },
						{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1] }
					]
				}
			},
			{
				command: "orphan",
				parameters: { statements: [{ kind: "drop", owner: 0 }], breaks: "orphan" }
			}
		]
	},
	/**
	 * refused by last: case 5 of the search's stream, the shortest reaching it; it also reaches a count update; breach
	 * gap; counted; counted → a count update; counted → refused by last; refused at commit; the theorem holds.
	 */
	"refused by last": {
		shape: "counted",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 2,
			append: 1,
			remove: 2,
			"insert-at": 2,
			swap: 1,
			replace: 2,
			drop: 2,
			"count-edit": 2,
			beyond: 3,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 1 }], breaks: "gap" }
			}
		]
	},
	/**
	 * refused by closure: case 4 of the search's stream, the shortest reaching it; it also reaches a count update; breach
	 * beyond; breach gap; breach orphan; committed; counted; counted → a count update; counted → refused by closure;
	 * counted → refused by holding; refused at commit; refused by holding; the theorem holds.
	 */
	"refused by closure": {
		shape: "counted",
		families: [],
		forms: {
			create: 1,
			remove: 3,
			replace: 3,
			drop: 1,
			"count-edit": 2,
			beyond: 2,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 1
		},
		steps: [
			{
				command: "misorder",
				parameters: {
					form: "create",
					prescribed: [
						{ kind: "create", owner: 0, count: 1 },
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] }
					],
					statements: [
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] },
						{ kind: "create", owner: 0, count: 1 }
					],
					after: [{ owner: 0, members: [0] }]
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 2, next: 2, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "create",
				parameters: {
					statements: [{ kind: "create", owner: 1, count: 0 }],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [] }
					]
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 1, next: 1, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "remove",
				parameters: {
					statements: [
						{ kind: "delete", members: [0] },
						{ kind: "count", owner: 0, count: 0 }
					],
					after: [
						{ owner: 0, members: [] },
						{ owner: 1, members: [] }
					]
				}
			}
		]
	},
	/**
	 * ordered → refused by closure: case 14 of the search's stream, the shortest reaching it; it also reaches a count
	 * update; breach beyond; breach gap; breach orphan; committed; ordered; ordered → a count update; refused at a
	 * statement; refused by closure; the theorem holds.
	 */
	"ordered → refused by closure": {
		shape: "ordered",
		families: [{ owner: 0, members: [0, 1] }],
		forms: {
			create: 2,
			append: 1,
			remove: 3,
			"insert-at": 2,
			swap: 2,
			replace: 2,
			drop: 1,
			"count-edit": 2,
			beyond: 2,
			twice: 1,
			orphan: 1,
			misorder: 3
		},
		steps: [
			{
				command: "replace",
				parameters: {
					statements: [
						{ kind: "delete", members: [0, 1] },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 0, next: 1, member: 2 },
								{ group: 0, at: 1, next: 1, member: 0 }
							]
						}
					],
					after: [{ owner: 0, members: [2, 0] }]
				}
			},
			{
				command: "remove",
				parameters: {
					statements: [
						{ kind: "delete", members: [2, 0] },
						{ kind: "count", owner: 0, count: 1 },
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] }
					],
					after: [{ owner: 0, members: [0] }]
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 2, next: 2, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "drop",
				parameters: {
					statements: [
						{ kind: "delete", members: [0] },
						{ kind: "drop", owner: 0 }
					],
					after: []
				}
			},
			{
				command: "misorder",
				parameters: {
					form: "create",
					prescribed: [
						{ kind: "create", owner: 0, count: 3 },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 2, member: 1 },
								{ group: 0, at: 2, next: 2, member: 2 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						}
					],
					statements: [
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 1, next: 2, member: 1 },
								{ group: 0, at: 2, next: 2, member: 2 },
								{ group: 0, at: 0, next: 1, member: 0 }
							]
						},
						{ kind: "create", owner: 0, count: 3 }
					],
					after: [{ owner: 0, members: [0, 1, 2] }]
				}
			}
		]
	},
	/**
	 * counted → refused by closure: case 4 of the search's stream, the shortest reaching it; it also reaches a count
	 * update; breach beyond; breach gap; breach orphan; committed; counted; counted → a count update; counted → refused
	 * by holding; refused at commit; refused by closure; refused by holding; the theorem holds.
	 */
	"counted → refused by closure": {
		shape: "counted",
		families: [],
		forms: {
			create: 1,
			remove: 3,
			replace: 3,
			drop: 1,
			"count-edit": 2,
			beyond: 2,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 1
		},
		steps: [
			{
				command: "misorder",
				parameters: {
					form: "create",
					prescribed: [
						{ kind: "create", owner: 0, count: 1 },
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] }
					],
					statements: [
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] },
						{ kind: "create", owner: 0, count: 1 }
					],
					after: [{ owner: 0, members: [0] }]
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 2, next: 2, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "create",
				parameters: {
					statements: [{ kind: "create", owner: 1, count: 0 }],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [] }
					]
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 1, next: 1, member: 1 }] }],
					breaks: "beyond"
				}
			},
			{
				command: "remove",
				parameters: {
					statements: [
						{ kind: "delete", members: [0] },
						{ kind: "count", owner: 0, count: 0 }
					],
					after: [
						{ owner: 0, members: [] },
						{ owner: 1, members: [] }
					]
				}
			}
		]
	},
	/**
	 * ordered → a count update: case 8 of the search's stream, the shortest reaching it; it also reaches a count update;
	 * breach gap; committed; ordered; the theorem holds.
	 */
	"ordered → a count update": {
		shape: "ordered",
		families: [{ owner: 0, members: [] }],
		forms: { replace: 1, orphan: 2 },
		steps: [
			{
				command: "replace",
				parameters: {
					statements: [
						{ kind: "count", owner: 0, count: 1 },
						{ kind: "insert", rows: [{ group: 0, at: 0, next: 0, member: 0 }] }
					],
					after: [{ owner: 0, members: [0] }]
				}
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 1, count: 1 },
						{ kind: "insert", rows: [{ group: 1, at: 0, next: 0, member: 1 }] }
					],
					after: [
						{ owner: 0, members: [0] },
						{ owner: 1, members: [1] }
					]
				}
			}
		]
	},
	/**
	 * counted → a count update: case 5 of the search's stream, the shortest reaching it; it also reaches a count update;
	 * breach gap; counted; counted → refused by last; refused at commit; refused by last; the theorem holds.
	 */
	"counted → a count update": {
		shape: "counted",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 2,
			append: 1,
			remove: 2,
			"insert-at": 2,
			swap: 1,
			replace: 2,
			drop: 2,
			"count-edit": 2,
			beyond: 3,
			gap: 2,
			twice: 1,
			orphan: 3,
			misorder: 2
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 1 }], breaks: "gap" }
			}
		]
	}
}

/** pairWitnesses's witnesses, each situation's by its key. */
export const pairWitnesses: Witnesses<Pair> = {
	/**
	 * a key over a selected side: case 21 of the search's stream, the shortest reaching it; it also reaches a key over a
	 * selected side → two laws over selections of one relation; a removal; accepted; two laws over selections of one
	 * relation.
	 */
	"a key over a selected side": {
		kind: "a key over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 2 }],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: { rule: "a key over a selected side", phi: { kind: "is", field: "live", value: true } },
		second: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "gt", field: "id", value: 0 }
		}
	},
	/**
	 * a key over a selected pred term: case 29 of the search's stream, the shortest reaching it; it also reaches refused;
	 * refused at a statement; refused by Domain; rows a NULL holds apart.
	 */
	"a key over a selected pred term": {
		kind: "a key over a selected pred term",
		stated: "restated",
		state: {
			Owner: [{ id: 1, rank: 1, live: true, slots: 1 }],
			Item: [
				{ id: 0, owner: 9, code: 0, live: false, at: -1 },
				{ id: 1, owner: 9, code: 1, live: true, at: -1 },
				{ id: 2, owner: 9, code: 0, live: false, at: -1 },
				{ id: 3, owner: 9, code: 0, live: false, at: -1 }
			],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a key over a selected pred term",
			phi: { kind: "is", field: "live", value: true }
		},
		second: {
			rule: "a key over a selected pred term",
			phi: { kind: "is", field: "live", value: true }
		}
	},
	/**
	 * a containment from a selected side: case 48 of the search's stream, the shortest reaching it; it also reaches
	 * refused; refused at a statement; refused by Domain; refused by PrimaryKey.
	 */
	"a containment from a selected side": {
		kind: "a containment from a selected side",
		stated: "restated",
		state: {
			Owner: [
				{ id: 0, rank: -1, live: true, slots: -1 },
				{ id: 0, rank: 2, live: true, slots: -1 },
				{ id: 0, rank: 0, live: false, slots: 0 }
			],
			Item: [{ id: 0, owner: 0, code: 2, live: true, at: 0 }],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a containment from a selected side",
			phi: { kind: "is", field: "live", value: true }
		},
		second: {
			rule: "a containment from a selected side",
			phi: { kind: "is", field: "live", value: true }
		}
	},
	/**
	 * a containment into a selected side: case 30 of the search's stream, the shortest reaching it; it also reaches
	 * refused; refused at a statement; refused by Domain; refused by ForeignKey; refused by PrimaryKey.
	 */
	"a containment into a selected side": {
		kind: "a containment into a selected side",
		stated: "restated",
		state: {
			Owner: [{ id: 0, rank: -1, live: false, slots: 0 }],
			Item: [
				{ id: 0, owner: 0, code: -1, live: true, at: -1 },
				{ id: 0, owner: 9, code: 1, live: true, at: -1 }
			],
			Profile: [{ owner: 0 }],
			Seat: [{ owner: 0 }]
		},
		on: "items",
		first: {
			rule: "a containment into a selected side",
			psi: { kind: "is", field: "live", value: true }
		},
		second: {
			rule: "a containment into a selected side",
			psi: { kind: "is", field: "live", value: true }
		}
	},
	/**
	 * a containment between selected sides: case 41 of the search's stream, the shortest reaching it; it also reaches a
	 * containment between selected sides → two laws over selections of one relation; a removal; accepted; two laws over
	 * selections of one relation.
	 */
	"a containment between selected sides": {
		kind: "a containment between selected sides",
		stated: "apart",
		state: {
			Owner: [
				{ id: 2, rank: -1, live: true, slots: 0 },
				{ id: 3, rank: 2, live: true, slots: 0 }
			],
			Item: [],
			Profile: [{ owner: 2 }],
			Seat: [{ owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a containment between selected sides",
			phi: { kind: "fields", op: "le", left: "code", right: "owner" },
			psi: { kind: "literalFirst", op: "eq", value: -1, field: "rank" }
		},
		second: {
			rule: "a containment between selected sides",
			phi: { kind: "not", arg: { kind: "is", field: "live", value: true } },
			psi: {
				kind: "or",
				left: {
					kind: "or",
					left: { kind: "compare", op: "ne", field: "id", value: 1 },
					right: { kind: "is", field: "live", value: false }
				},
				right: {
					kind: "and",
					left: { kind: "in", field: "id", values: [2, 1] },
					right: { kind: "is", field: "live", value: true }
				}
			}
		}
	},
	/**
	 * a closure under pred over a selected side: case 9 of the search's stream, the shortest reaching it; it also reaches
	 * a reference a NULL skips; a removal; a selected closure's member at slot 0, its pred undefined; accepted.
	 */
	"a closure under pred over a selected side": {
		kind: "a closure under pred over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: false, at: 0 },
				{ id: 1, owner: 9, code: 1, live: false, at: 1 }
			],
			Profile: [{ owner: 9 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "is", field: "live", value: false }
		}
	},
	/**
	 * mirrors over a selected side: case 65 of the search's stream, the shortest reaching it; it also reaches a removal;
	 * accepted; mirrors over a selected side → two laws over selections of one relation; two laws over selections of one
	 * relation.
	 */
	"mirrors over a selected side": {
		kind: "mirrors over a selected side",
		stated: "apart",
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 9 }, { owner: 8 }] },
		on: "items",
		first: {
			rule: "mirrors over a selected side",
			phi: { kind: "not", arg: { kind: "in", field: "id", values: [-1, 0] } }
		},
		second: {
			rule: "mirrors over a selected side",
			phi: { kind: "fields", op: "ne", left: "id", right: "code" }
		}
	},
	/**
	 * a range key over a selected side: case 32 of the search's stream, the shortest reaching it; it also reaches a
	 * removal; accepted.
	 */
	"a range key over a selected side": {
		kind: "a range key over a selected side",
		stated: "restated",
		state: { Visit: [{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true }] },
		on: "ranges",
		first: {
			rule: "a range key over a selected side",
			phi: { kind: "in", field: "id", values: [-1, 0] }
		},
		second: {
			rule: "a range key over a selected side",
			phi: { kind: "in", field: "id", values: [0, -1, -1] }
		}
	},
	/**
	 * a coverage from a selected side: case 15 of the search's stream, the shortest reaching it; it also reaches a
	 * removal; accepted.
	 */
	"a coverage from a selected side": {
		kind: "a coverage from a selected side",
		stated: "restated",
		state: { Shift: [], Visit: [{ id: 0, owner: 0, during: { start: 0, end: 4 }, live: true }] },
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: { kind: "in", field: "id", values: [2] }
		},
		second: {
			rule: "a coverage from a selected side",
			phi: { kind: "in", field: "id", values: [2, 2] }
		}
	},
	/**
	 * a coverage into a selected side: case 13 of the search's stream, the shortest reaching it; it also reaches a
	 * coverage into a selected side → two laws over selections of one relation; a removal; accepted; two laws over
	 * selections of one relation.
	 */
	"a coverage into a selected side": {
		kind: "a coverage into a selected side",
		stated: "apart",
		state: { Shift: [], Visit: [] },
		on: "ranges",
		first: {
			rule: "a coverage into a selected side",
			phi: { kind: "is", field: "live", value: true }
		},
		second: {
			rule: "a coverage into a selected side",
			phi: {
				kind: "or",
				left: { kind: "not", arg: { kind: "is", field: "live", value: false } },
				right: { kind: "compare", op: "le", field: "id", value: 1 }
			}
		}
	},
	/**
	 * a key over a selected side → two laws over selections of one relation: case 21 of the search's stream, the shortest
	 * reaching it; it also reaches a key over a selected side; a removal; accepted; two laws over selections of one
	 * relation.
	 */
	"a key over a selected side → two laws over selections of one relation": {
		kind: "a key over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 2 }],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: { rule: "a key over a selected side", phi: { kind: "is", field: "live", value: true } },
		second: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "gt", field: "id", value: 0 }
		}
	},
	/**
	 * a key over a selected pred term → two laws over selections of one relation: case 40 of the search's stream, the
	 * shortest reaching it; it also reaches a key over a selected pred term; refused; refused at a statement; refused by
	 * Domain; refused by PrimaryKey; two laws over selections of one relation.
	 */
	"a key over a selected pred term → two laws over selections of one relation": {
		kind: "a key over a selected pred term",
		stated: "apart",
		state: {
			Owner: [
				{ id: 2, rank: -1, live: true, slots: 1 },
				{ id: 2, rank: 1, live: false, slots: -1 }
			],
			Item: [{ id: 0, owner: 2, code: 2, live: false, at: 3 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a key over a selected pred term",
			phi: {
				kind: "and",
				left: {
					kind: "or",
					left: { kind: "compare", op: "lt", field: "at", value: 0 },
					right: { kind: "compare", op: "ne", field: "id", value: 1 }
				},
				right: {
					kind: "or",
					left: { kind: "is", field: "live", value: false },
					right: { kind: "fields", op: "le", left: "code", right: "owner" }
				}
			}
		},
		second: {
			rule: "a key over a selected pred term",
			phi: { kind: "literalFirst", op: "eq", value: 3, field: "code" }
		}
	},
	/**
	 * a containment from a selected side → two laws over selections of one relation: case 11 of the search's stream, the
	 * shortest reaching it; it also reaches a containment from a selected side; a removal; accepted; two laws over
	 * selections of one relation.
	 */
	"a containment from a selected side → two laws over selections of one relation": {
		kind: "a containment from a selected side",
		stated: "apart",
		state: {
			Owner: [{ id: 3, rank: 2, live: true, slots: 2 }],
			Item: [],
			Profile: [{ owner: 9 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a containment from a selected side",
			phi: {
				kind: "or",
				left: {
					kind: "or",
					left: { kind: "compare", op: "ne", field: "at", value: 3 },
					right: { kind: "between", field: "owner", low: 1, high: -1 }
				},
				right: { kind: "fields", op: "gt", left: "id", right: "code" }
			}
		},
		second: {
			rule: "a containment from a selected side",
			phi: {
				kind: "or",
				left: { kind: "between", field: "id", low: -1, high: 0 },
				right: {
					kind: "or",
					left: { kind: "compare", op: "ne", field: "id", value: -1 },
					right: { kind: "fields", op: "ne", left: "code", right: "owner" }
				}
			}
		}
	},
	/**
	 * a containment into a selected side → two laws over selections of one relation: case 0 of the search's stream, the
	 * shortest reaching it; it also reaches a containment into a selected side; refused; refused at commit; refused by
	 * ForeignKey; rows a NULL holds apart; two laws over selections of one relation.
	 */
	"a containment into a selected side → two laws over selections of one relation": {
		kind: "a containment into a selected side",
		stated: "apart",
		state: {
			Owner: [
				{ id: 2, rank: -1, live: false, slots: 2 },
				{ id: 1, rank: 2, live: false, slots: 1 }
			],
			Item: [
				{ id: 0, owner: 1, code: -1, live: true, at: 0 },
				{ id: 1, owner: 9, code: -1, live: false, at: 0 }
			],
			Profile: [{ owner: 2 }],
			Seat: [{ owner: 2 }]
		},
		on: "items",
		first: {
			rule: "a containment into a selected side",
			psi: {
				kind: "or",
				left: { kind: "not", arg: { kind: "is", field: "live", value: false } },
				right: {
					kind: "or",
					left: { kind: "fields", op: "gt", left: "id", right: "rank" },
					right: { kind: "compare", op: "ge", field: "rank", value: 0 }
				}
			}
		},
		second: {
			rule: "a containment into a selected side",
			psi: {
				kind: "and",
				left: {
					kind: "and",
					left: { kind: "fields", op: "ne", left: "id", right: "rank" },
					right: { kind: "is", field: "live", value: false }
				},
				right: { kind: "between", field: "id", low: -1, high: -1 }
			}
		}
	},
	/**
	 * a containment between selected sides → two laws over selections of one relation: case 41 of the search's stream,
	 * the shortest reaching it; it also reaches a containment between selected sides; a removal; accepted; two laws over
	 * selections of one relation.
	 */
	"a containment between selected sides → two laws over selections of one relation": {
		kind: "a containment between selected sides",
		stated: "apart",
		state: {
			Owner: [
				{ id: 2, rank: -1, live: true, slots: 0 },
				{ id: 3, rank: 2, live: true, slots: 0 }
			],
			Item: [],
			Profile: [{ owner: 2 }],
			Seat: [{ owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a containment between selected sides",
			phi: { kind: "fields", op: "le", left: "code", right: "owner" },
			psi: { kind: "literalFirst", op: "eq", value: -1, field: "rank" }
		},
		second: {
			rule: "a containment between selected sides",
			phi: { kind: "not", arg: { kind: "is", field: "live", value: true } },
			psi: {
				kind: "or",
				left: {
					kind: "or",
					left: { kind: "compare", op: "ne", field: "id", value: 1 },
					right: { kind: "is", field: "live", value: false }
				},
				right: {
					kind: "and",
					left: { kind: "in", field: "id", values: [2, 1] },
					right: { kind: "is", field: "live", value: true }
				}
			}
		}
	},
	/**
	 * a closure under pred over a selected side → two laws over selections of one relation: case 51 of the search's
	 * stream, the shortest reaching it; it also reaches a closure under pred over a selected side; a reference a NULL
	 * skips; a removal; a selected closure's member at slot 0, its pred undefined; accepted; two laws over selections of
	 * one relation.
	 */
	"a closure under pred over a selected side → two laws over selections of one relation": {
		kind: "a closure under pred over a selected side",
		stated: "apart",
		state: {
			Owner: [{ id: 3, rank: 2, live: true, slots: 0 }],
			Item: [
				{ id: 0, owner: 9, code: -1, live: false, at: 0 },
				{ id: 1, owner: 9, code: 2, live: false, at: 1 }
			],
			Profile: [{ owner: 3 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: {
				kind: "and",
				left: { kind: "between", field: "id", low: 0, high: 1 },
				right: { kind: "compare", op: "le", field: "owner", value: 1 }
			}
		}
	},
	/**
	 * mirrors over a selected side → two laws over selections of one relation: case 65 of the search's stream, the
	 * shortest reaching it; it also reaches a removal; accepted; mirrors over a selected side; two laws over selections
	 * of one relation.
	 */
	"mirrors over a selected side → two laws over selections of one relation": {
		kind: "mirrors over a selected side",
		stated: "apart",
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 9 }, { owner: 8 }] },
		on: "items",
		first: {
			rule: "mirrors over a selected side",
			phi: { kind: "not", arg: { kind: "in", field: "id", values: [-1, 0] } }
		},
		second: {
			rule: "mirrors over a selected side",
			phi: { kind: "fields", op: "ne", left: "id", right: "code" }
		}
	},
	/**
	 * a range key over a selected side → two laws over selections of one relation: case 10 of the search's stream, the
	 * shortest reaching it; it also reaches a range key over a selected side; refused; refused at a statement; refused by
	 * PrimaryKey; refused by WithoutOverlaps; two laws over selections of one relation.
	 */
	"a range key over a selected side → two laws over selections of one relation": {
		kind: "a range key over a selected side",
		stated: "apart",
		state: {
			Visit: [
				{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true },
				{ id: 0, owner: 1, during: { start: 0, end: 4 }, live: true }
			]
		},
		on: "ranges",
		first: {
			rule: "a range key over a selected side",
			phi: {
				kind: "or",
				left: { kind: "in", field: "id", values: [-1, 0] },
				right: { kind: "not", arg: { kind: "compare", op: "eq", field: "id", value: 3 } }
			}
		},
		second: {
			rule: "a range key over a selected side",
			phi: { kind: "fields", op: "le", left: "id", right: "owner" }
		}
	},
	/**
	 * a coverage from a selected side → two laws over selections of one relation: case 25 of the search's stream, the
	 * shortest reaching it; it also reaches a coverage from a selected side; refused; refused at a statement; refused by
	 * PrimaryKey; refused by WithoutOverlaps; two laws over selections of one relation.
	 */
	"a coverage from a selected side → two laws over selections of one relation": {
		kind: "a coverage from a selected side",
		stated: "apart",
		state: {
			Shift: [
				{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true },
				{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true }
			],
			Visit: [{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true }]
		},
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: { kind: "literalFirst", op: "ne", value: 3, field: "owner" }
		},
		second: {
			rule: "a coverage from a selected side",
			phi: { kind: "compare", op: "lt", field: "id", value: 1 }
		}
	},
	/**
	 * a coverage into a selected side → two laws over selections of one relation: case 13 of the search's stream, the
	 * shortest reaching it; it also reaches a coverage into a selected side; a removal; accepted; two laws over
	 * selections of one relation.
	 */
	"a coverage into a selected side → two laws over selections of one relation": {
		kind: "a coverage into a selected side",
		stated: "apart",
		state: { Shift: [], Visit: [] },
		on: "ranges",
		first: {
			rule: "a coverage into a selected side",
			phi: { kind: "is", field: "live", value: true }
		},
		second: {
			rule: "a coverage into a selected side",
			phi: {
				kind: "or",
				left: { kind: "not", arg: { kind: "is", field: "live", value: false } },
				right: { kind: "compare", op: "le", field: "id", value: 1 }
			}
		}
	},
	/**
	 * two laws over selections of one relation: case 21 of the search's stream, the shortest reaching it; it also reaches
	 * a key over a selected side; a key over a selected side → two laws over selections of one relation; a removal;
	 * accepted.
	 */
	"two laws over selections of one relation": {
		kind: "a key over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 2 }],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: { rule: "a key over a selected side", phi: { kind: "is", field: "live", value: true } },
		second: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "gt", field: "id", value: 0 }
		}
	},
	/**
	 * a comparison stated in both orientations: case 31 of the search's stream, the shortest reaching it; it also reaches
	 * a key over a selected side; refused; refused at a statement; refused by Domain.
	 */
	"a comparison stated in both orientations": {
		kind: "a key over a selected side",
		stated: "restated",
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: true, at: -1 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "le", field: "at", value: 3 }
		},
		second: {
			rule: "a key over a selected side",
			phi: { kind: "literalFirst", op: "ge", value: 3, field: "at" }
		}
	},
	/**
	 * a law of a pair refused alone: case 43 of the search's stream, the shortest reaching it; it also reaches a coverage
	 * from a selected side; a coverage from a selected side → two laws over selections of one relation; refused; refused
	 * at commit; refused by PeriodForeignKey; two laws over selections of one relation.
	 */
	"a law of a pair refused alone": {
		kind: "a coverage from a selected side",
		stated: "apart",
		state: {
			Shift: [{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: true }],
			Visit: [
				{ id: 0, owner: 1, during: { start: 0, end: 4 }, live: true },
				{ id: 1, owner: 1, during: { start: 0, end: 4 }, live: true }
			]
		},
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: {
				kind: "or",
				left: {
					kind: "or",
					left: { kind: "fields", op: "ge", left: "id", right: "owner" },
					right: { kind: "in", field: "id", values: [0] }
				},
				right: { kind: "literalFirst", op: "ne", value: 3, field: "id" }
			}
		},
		second: {
			rule: "a coverage from a selected side",
			phi: { kind: "compare", op: "eq", field: "owner", value: 0 }
		}
	},
	/**
	 * a selected closure's member at slot 0, its pred undefined: case 9 of the search's stream, the shortest reaching it;
	 * it also reaches a closure under pred over a selected side; a reference a NULL skips; a removal; accepted.
	 */
	"a selected closure's member at slot 0, its pred undefined": {
		kind: "a closure under pred over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: false, at: 0 },
				{ id: 1, owner: 9, code: 1, live: false, at: 1 }
			],
			Profile: [{ owner: 9 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "is", field: "live", value: false }
		}
	}
}
