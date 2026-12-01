/**
 * The witnesses of native.test.ts's explored properties: for each required situation, a case of the property's own
 * space that reaches it, found by a search of that space's cases (its floor, steered and rotating streams under the
 * property's identity) and the shortest of those that reached it, written as a value. What each case's verdict is, a
 * state's acceptance by the native model, a statement or commit refusal and the constraint that refuses it, a NULL a
 * reference skips, is the native model's to decide over the installed constraints, so no sketch-level construction states
 * it short of restating the model; a witness is a case that reaches its situation on every draw, since it is one case.
 * A space aims each situation's turn at its witness, and a situation with no witness fails the module at load.
 */

import { type Reached, keyOf } from "@bjornpagen/testing/features"
import { type Aimed, aimed, constant, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { Program } from "#test/support/families/mutate.ts"
import { type Explored, exploredGen, type Pair, pairGen } from "#test/support/native/generate.ts"

const exploredWitnesses: Arr.NonEmptyReadonlyArray<Explored> = [
	{
		rules: [{ rule: "a key over fields" }],
		variants: { "an orphan reference": 3 },
		applied: [],
		state: {
			Owner: [
				{ id: 1, rank: 2, live: true, slots: 2 },
				{ id: 2, rank: 1, live: false, slots: 2 }
			],
			Item: [],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a key over a selected side",
				phi: { kind: "literalFirst", op: "le", value: 2, field: "code" }
			}
		],
		variants: { "an orphan reference": 2, "an unmatched mirror": 2 },
		applied: ["an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: true, at: 0 }],
			Profile: [],
			Seat: [{ owner: 8 }]
		}
	},
	{
		rules: [{ rule: "a key over a pred term" }],
		variants: { "an orphan reference": 2, "a negative natural": 2, "an index out of order": 1 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{ rule: "a key over a selected pred term", phi: { kind: "in", field: "id", values: [-1, 0] } }
		],
		variants: {},
		applied: [],
		state: { Owner: [{ id: 3, rank: 1, live: false, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "a containment" }],
		variants: { "an index out of order": 3 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "a containment into a superkey" }],
		variants: {},
		applied: [],
		state: { Owner: [{ id: 3, rank: 2, live: true, slots: 2 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{
				rule: "a containment from a selected side",
				phi: { kind: "between", field: "code", low: 0, high: 0 }
			}
		],
		variants: { "a repeated key": 1, "a negative natural": 1, "an index out of order": 2 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{
				rule: "a containment into a selected side",
				psi: { kind: "compare", op: "le", field: "rank", value: 2 }
			}
		],
		variants: {},
		applied: [],
		state: {
			Owner: [{ id: 0, rank: 0, live: false, slots: 0 }],
			Item: [],
			Profile: [{ owner: 0 }],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a containment between selected sides",
				phi: { kind: "is", field: "live", value: true },
				psi: { kind: "literalFirst", op: "lt", value: 3, field: "slots" }
			}
		],
		variants: { "an unmatched mirror": 1, "an index out of order": 3 },
		applied: ["an index out of order", "an unmatched mirror"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: true, at: 3 }],
			Profile: [{ owner: 9 }],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a closure under pred" }],
		variants: { "a repeated key": 1 },
		applied: [],
		state: { Owner: [{ id: 0, rank: 0, live: false, slots: 2 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "compare", op: "ge", field: "code", value: 3 }
			}
		],
		variants: { "a repeated key": 2, "a negative natural": 1 },
		applied: [],
		state: { Owner: [{ id: 3, rank: 2, live: true, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "a cycle" }],
		variants: {},
		applied: [],
		state: { Owner: [{ id: 1, rank: 0, live: true, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "mirrors over whole relations" }],
		variants: {},
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{
				rule: "mirrors over a selected side",
				phi: { kind: "compare", op: "ge", field: "id", value: 3 }
			}
		],
		variants: { "an unmatched mirror": 2 },
		applied: [],
		state: { Owner: [{ id: 2, rank: 1, live: true, slots: 0 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{ rule: "a row check", phi: { kind: "fields", op: "lt", left: "id", right: "owner" } },
			{ rule: "a key over a pred term" }
		],
		variants: { "a negative natural": 1 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "natural fields" }],
		variants: { "an orphan reference": 2 },
		applied: [],
		state: { Owner: [{ id: 0, rank: 2, live: false, slots: 1 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [{ rule: "a cycle" }],
		variants: {},
		applied: [],
		state: {
			Owner: [{ id: 3, rank: 2, live: false, slots: 1 }],
			Item: [],
			Profile: [{ owner: 3 }],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a containment into a superkey" }],
		variants: { "a repeated key": 2 },
		applied: ["a repeated key"],
		state: {
			Owner: [
				{ id: 2, rank: 1, live: false, slots: 1 },
				{ id: 2, rank: 1, live: false, slots: 1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a row check", phi: { kind: "is", field: "live", value: true } }],
		variants: {
			"a repeated key": 1,
			"an orphan reference": 2,
			"an unmatched mirror": 1,
			"a negative natural": 2
		},
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: -1, live: false, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "natural fields" }],
		variants: { "a repeated key": 2, "a negative natural": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: true, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a key over a pred term" }],
		variants: { "a repeated key": 1, "an orphan reference": 1, "a negative natural": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 0, live: false, at: -1 },
				{ id: 1, owner: 9, code: 0, live: false, at: -1 }
			],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a closure under pred" }],
		variants: { "a repeated key": 2 },
		applied: [],
		state: {
			Owner: [{ id: 0, rank: 0, live: false, slots: 2 }],
			Item: [{ id: 0, owner: 0, code: -1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a cycle" }],
		variants: { "an orphan reference": 3 },
		applied: ["an orphan reference"],
		state: {
			Owner: [{ id: 3, rank: -1, live: true, slots: 1 }],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a key over a pred term" }],
		variants: { "an unmatched mirror": 3 },
		applied: ["an unmatched mirror"],
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 9 }, { owner: 8 }] }
	},
	{
		rules: [{ rule: "a containment" }],
		variants: { "an orphan reference": 3, "an index out of order": 1 },
		applied: ["an index out of order"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: true, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a key over fields" }],
		variants: { "a repeated key": 1 },
		applied: [],
		state: {
			Owner: [{ id: 1, rank: 1, live: false, slots: 2 }],
			Item: [{ id: 0, owner: 1, code: 1, live: false, at: 0 }],
			Profile: [{ owner: 1 }],
			Seat: [{ owner: 1 }]
		}
	},
	{
		rules: [{ rule: "a key over fields" }],
		variants: { "an unmatched mirror": 1, "a negative natural": 1 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 1, live: true, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a key over a selected side",
				phi: { kind: "compare", op: "gt", field: "code", value: 2 }
			}
		],
		variants: { "a negative natural": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [
				{ id: 0, rank: 2, live: false, slots: -1 },
				{ id: 1, rank: -1, live: true, slots: -1 },
				{ id: 2, rank: 2, live: false, slots: -1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a key over a pred term" }, { rule: "mirrors over whole relations" }],
		variants: { "a repeated key": 2, "an index out of order": 2 },
		applied: ["an index out of order"],
		state: {
			Owner: [{ id: 1, rank: 2, live: true, slots: 0 }],
			Item: [{ id: 0, owner: 1, code: 0, live: true, at: 1 }],
			Profile: [{ owner: 1 }],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a key over a pred term" }],
		variants: { "a repeated key": 2, "a negative natural": 3, "an index out of order": 2 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: true, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a key over a selected pred term",
				phi: {
					kind: "and",
					left: { kind: "is", field: "live", value: true },
					right: { kind: "is", field: "live", value: true }
				}
			}
		],
		variants: {},
		applied: [],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: true, at: 0 },
				{ id: 1, owner: 9, code: 2, live: false, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a key over a selected pred term",
				phi: { kind: "compare", op: "le", field: "code", value: 1 }
			},
			{ rule: "a cycle" }
		],
		variants: { "a repeated key": 1, "an index out of order": 2 },
		applied: ["a repeated key"],
		state: {
			Owner: [
				{ id: 0, rank: -1, live: false, slots: 1 },
				{ id: 0, rank: -1, live: false, slots: 0 }
			],
			Item: [],
			Profile: [{ owner: 0 }],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a containment" }],
		variants: { "an orphan reference": 1 },
		applied: [],
		state: {
			Owner: [{ id: 2, rank: 2, live: true, slots: 2 }],
			Item: [
				{ id: 0, owner: 2, code: 1, live: true, at: 0 },
				{ id: 1, owner: 2, code: 2, live: false, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a containment into a superkey" }],
		variants: { "an orphan reference": 2 },
		applied: [],
		state: {
			Owner: [{ id: 1, rank: 0, live: false, slots: 0 }],
			Item: [{ id: 0, owner: 1, code: 0, live: true, at: 0 }],
			Profile: [{ owner: 1 }],
			Seat: [{ owner: 1 }]
		}
	},
	{
		rules: [{ rule: "a containment into a superkey" }],
		variants: {},
		applied: [],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a containment from a selected side",
				phi: { kind: "fields", op: "ne", left: "code", right: "owner" }
			}
		],
		variants: {
			"a repeated key": 2,
			"an orphan reference": 2,
			"an unmatched mirror": 2,
			"an index out of order": 3
		},
		applied: ["an index out of order", "an unmatched mirror"],
		state: {
			Owner: [{ id: 2, rank: -1, live: true, slots: 2 }],
			Item: [{ id: 0, owner: 2, code: -1, live: false, at: 1 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 8 }]
		}
	},
	{
		rules: [
			{
				rule: "a containment from a selected side",
				phi: { kind: "fields", op: "ge", left: "id", right: "owner" }
			},
			{ rule: "natural fields" }
		],
		variants: { "a negative natural": 2, "an index out of order": 3 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: true, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a containment into a selected side",
				psi: {
					kind: "or",
					left: {
						kind: "or",
						left: { kind: "compare", op: "gt", field: "rank", value: 0 },
						right: { kind: "is", field: "live", value: true }
					},
					right: { kind: "is", field: "live", value: true }
				}
			}
		],
		variants: {},
		applied: [],
		state: {
			Owner: [
				{ id: 2, rank: 1, live: false, slots: 1 },
				{ id: 0, rank: 2, live: true, slots: 2 },
				{ id: 1, rank: 1, live: false, slots: 2 }
			],
			Item: [
				{ id: 0, owner: 0, code: 2, live: true, at: 0 },
				{ id: 1, owner: 2, code: 1, live: true, at: 0 }
			],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a containment into a selected side",
				psi: { kind: "fields", op: "gt", left: "id", right: "rank" }
			}
		],
		variants: { "a repeated key": 1, "a negative natural": 1, "an index out of order": 1 },
		applied: ["a negative natural"],
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 2, live: false, at: -1 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a containment between selected sides",
				phi: {
					kind: "and",
					left: { kind: "not", arg: { kind: "in", field: "id", values: [1, -1] } },
					right: { kind: "in", field: "id", values: [-1, 0] }
				},
				psi: { kind: "compare", op: "ge", field: "slots", value: 0 }
			},
			{ rule: "a containment into a superkey" }
		],
		variants: { "an orphan reference": 2, "a negative natural": 3, "an index out of order": 1 },
		applied: [],
		state: { Owner: [], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{
				rule: "a containment between selected sides",
				phi: {
					kind: "not",
					arg: {
						kind: "and",
						left: { kind: "is", field: "live", value: false },
						right: { kind: "fields", op: "lt", left: "id", right: "owner" }
					}
				},
				psi: { kind: "fields", op: "ne", left: "id", right: "rank" }
			}
		],
		variants: { "an orphan reference": 1, "an index out of order": 1 },
		applied: ["an index out of order"],
		state: {
			Owner: [{ id: 2, rank: 0, live: false, slots: 1 }],
			Item: [
				{ id: 0, owner: 2, code: 0, live: true, at: 0 },
				{ id: 1, owner: 2, code: 1, live: false, at: 1 },
				{ id: 2, owner: 2, code: -1, live: true, at: 0 }
			],
			Profile: [{ owner: 2 }],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a closure under pred" }, { rule: "a containment" }],
		variants: { "an orphan reference": 3, "a negative natural": 2 },
		applied: [],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 0, live: true, at: 0 },
				{ id: 1, owner: 9, code: 0, live: true, at: 1 }
			],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "is", field: "live", value: true }
			}
		],
		variants: {},
		applied: [],
		state: {
			Owner: [
				{ id: 2, rank: -1, live: false, slots: 1 },
				{ id: 0, rank: -1, live: false, slots: 0 },
				{ id: 3, rank: -1, live: true, slots: 1 }
			],
			Item: [
				{ id: 0, owner: 0, code: -1, live: true, at: 0 },
				{ id: 1, owner: 2, code: 1, live: false, at: 0 },
				{ id: 2, owner: 3, code: -1, live: true, at: 0 }
			],
			Profile: [{ owner: 2 }, { owner: 0 }, { owner: 3 }],
			Seat: [{ owner: 2 }, { owner: 0 }, { owner: 3 }]
		}
	},
	{
		rules: [
			{
				rule: "a closure under pred over a selected side",
				phi: { kind: "compare", op: "lt", field: "owner", value: 3 }
			},
			{ rule: "a containment" }
		],
		variants: { "an orphan reference": 3 },
		applied: ["an orphan reference"],
		state: {
			Owner: [{ id: 1, rank: 0, live: false, slots: 1 }],
			Item: [{ id: 0, owner: 9, code: 1, live: false, at: 0 }],
			Profile: [],
			Seat: []
		}
	},
	{
		rules: [{ rule: "a cycle" }],
		variants: {},
		applied: [],
		state: {
			Owner: [
				{ id: 2, rank: -1, live: false, slots: 1 },
				{ id: 3, rank: 0, live: false, slots: 0 },
				{ id: 0, rank: -1, live: false, slots: 2 }
			],
			Item: [],
			Profile: [{ owner: 2 }, { owner: 0 }],
			Seat: [{ owner: 2 }, { owner: 0 }]
		}
	},
	{
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "a negative natural": 1 },
		applied: [],
		state: {
			Owner: [{ id: 3, rank: -1, live: false, slots: 0 }],
			Item: [{ id: 0, owner: 3, code: 1, live: false, at: 0 }],
			Profile: [{ owner: 3 }],
			Seat: [{ owner: 3 }]
		}
	},
	{
		rules: [{ rule: "mirrors over whole relations" }],
		variants: { "an unmatched mirror": 1, "an index out of order": 3 },
		applied: [],
		state: { Owner: [{ id: 0, rank: 1, live: false, slots: 2 }], Item: [], Profile: [], Seat: [] }
	},
	{
		rules: [
			{ rule: "mirrors over a selected side", phi: { kind: "is", field: "live", value: true } }
		],
		variants: {
			"a repeated key": 1,
			"an orphan reference": 1,
			"an unmatched mirror": 3,
			"an index out of order": 1
		},
		applied: ["an unmatched mirror"],
		state: {
			Owner: [{ id: 3, rank: 0, live: false, slots: 0 }],
			Item: [{ id: 0, owner: 3, code: 0, live: true, at: 0 }],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 8 }]
		}
	},
	{
		rules: [
			{
				rule: "mirrors over a selected side",
				phi: { kind: "compare", op: "lt", field: "id", value: 1 }
			}
		],
		variants: { "a repeated key": 3 },
		applied: ["a repeated key"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: 2, live: true, at: 0 },
				{ id: 0, owner: 9, code: -1, live: false, at: 1 }
			],
			Profile: [{ owner: 0 }],
			Seat: []
		}
	},
	{
		rules: [
			{ rule: "a row check", phi: { kind: "compare", op: "lt", field: "id", value: 2 } },
			{ rule: "a key over fields" }
		],
		variants: { "an index out of order": 2 },
		applied: ["an index out of order"],
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: -1, live: true, at: 2 },
				{ id: 1, owner: 9, code: 0, live: true, at: 0 }
			],
			Profile: [],
			Seat: []
		}
	}
]

/** Each situation's witness among exploredWitnesses, by the situation's key. */
const exploredWitnessAt: Readonly<Record<string, number>> = {
	"a key over fields": 0,
	"a key over a selected side": 1,
	"a key over a pred term": 2,
	"a key over a selected pred term": 3,
	"a containment": 4,
	"a containment into a superkey": 5,
	"a containment from a selected side": 6,
	"a containment into a selected side": 7,
	"a containment between selected sides": 8,
	"a closure under pred": 9,
	"a closure under pred over a selected side": 10,
	"a cycle": 11,
	"mirrors over whole relations": 12,
	"mirrors over a selected side": 13,
	"a row check": 14,
	"natural fields": 15,
	accepted: 12,
	refused: 16,
	"refused by PrimaryKey": 17,
	"refused by Unique": 17,
	"refused by ForeignKey": 16,
	"refused by TableCheck": 18,
	"refused by Domain": 19,
	"refused at a statement": 19,
	"refused at commit": 16,
	"rows a NULL holds apart": 20,
	"a reference a NULL skips": 21,
	"a removal": 12,
	"a put": 11,
	"a repeated key": 17,
	"an orphan reference": 22,
	"an unmatched mirror": 23,
	"a negative natural": 19,
	"an index out of order": 24,
	"a key over fields \u2192 accepted": 0,
	"a key over fields \u2192 accepted with a row on every side": 25,
	"a key over fields \u2192 refused": 26,
	"a key over a selected side \u2192 accepted": 1,
	"a key over a selected side \u2192 accepted with a row on every side": 1,
	"a key over a selected side \u2192 refused": 27,
	"a key over a pred term \u2192 accepted": 2,
	"a key over a pred term \u2192 accepted with a row on every side": 28,
	"a key over a pred term \u2192 refused": 29,
	"a key over a selected pred term \u2192 accepted": 3,
	"a key over a selected pred term \u2192 accepted with a row on every side": 30,
	"a key over a selected pred term \u2192 refused": 31,
	"a containment \u2192 accepted": 4,
	"a containment \u2192 accepted with a row on every side": 32,
	"a containment \u2192 refused": 24,
	"a containment into a superkey \u2192 accepted": 5,
	"a containment into a superkey \u2192 accepted with a row on every side": 33,
	"a containment into a superkey \u2192 refused": 34,
	"a containment from a selected side \u2192 accepted": 6,
	"a containment from a selected side \u2192 accepted with a row on every side": 35,
	"a containment from a selected side \u2192 refused": 36,
	"a containment into a selected side \u2192 accepted": 7,
	"a containment into a selected side \u2192 accepted with a row on every side": 37,
	"a containment into a selected side \u2192 refused": 38,
	"a containment between selected sides \u2192 accepted": 39,
	"a containment between selected sides \u2192 accepted with a row on every side": 40,
	"a containment between selected sides \u2192 refused": 8,
	"a closure under pred \u2192 accepted": 9,
	"a closure under pred \u2192 accepted with a row on every side": 21,
	"a closure under pred \u2192 refused": 41,
	"a closure under pred over a selected side \u2192 accepted": 10,
	"a closure under pred over a selected side \u2192 accepted with a row on every side": 42,
	"a closure under pred over a selected side \u2192 refused": 43,
	"a cycle \u2192 accepted": 11,
	"a cycle \u2192 accepted with a row on every side": 44,
	"a cycle \u2192 refused": 16,
	"mirrors over whole relations \u2192 accepted": 12,
	"mirrors over whole relations \u2192 accepted with a row on every side": 45,
	"mirrors over whole relations \u2192 refused": 46,
	"mirrors over a selected side \u2192 accepted": 13,
	"mirrors over a selected side \u2192 accepted with a row on every side": 47,
	"mirrors over a selected side \u2192 refused": 48,
	"a row check \u2192 accepted": 14,
	"a row check \u2192 accepted with a row on every side": 49,
	"a row check \u2192 refused": 18
}

const finWitnesses: Arr.NonEmptyReadonlyArray<Program> = [
	{
		shape: "ordered",
		families: [],
		forms: { create: 3, "insert-at": 2 },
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
	{
		shape: "ordered",
		families: [{ owner: 0, members: [0] }],
		forms: { replace: 3, beyond: 1, gap: 1, misorder: 2 },
		steps: [
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [0] }], breaks: "gap" }
			}
		]
	},
	{
		shape: "counted",
		families: [{ owner: 0, members: [0, 2, 3, 1] }],
		forms: {
			create: 3,
			remove: 3,
			"insert-at": 3,
			swap: 3,
			replace: 3,
			drop: 2,
			"count-edit": 2,
			beyond: 2,
			gap: 1,
			twice: 2,
			misorder: 2
		},
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 3, next: 3, member: 4 }] }],
					breaks: "twice"
				}
			}
		]
	},
	{
		shape: "ordered",
		families: [
			{ owner: 0, members: [1, 2] },
			{ owner: 1, members: [0] }
		],
		forms: { create: 1, orphan: 1, misorder: 3 },
		steps: [
			{
				command: "orphan",
				parameters: { statements: [{ kind: "drop", owner: 0 }], breaks: "orphan" }
			}
		]
	},
	{
		shape: "ordered",
		families: [{ owner: 0, members: [0] }],
		forms: {
			create: 3,
			swap: 2,
			replace: 2,
			drop: 3,
			"count-edit": 2,
			twice: 1,
			orphan: 2,
			misorder: 3
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 0, count: 0 }], breaks: "beyond" }
			}
		]
	},
	{
		shape: "ordered",
		families: [{ owner: 0, members: [2, 1, 0] }],
		forms: { swap: 2, beyond: 2, gap: 2, misorder: 2 },
		steps: [
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [2] }], breaks: "gap" }
			},
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [2] }], breaks: "gap" }
			}
		]
	},
	{
		shape: "ordered",
		families: [
			{ owner: 0, members: [0, 2, 1, 3] },
			{ owner: 1, members: [] }
		],
		forms: { create: 3, swap: 2, "count-edit": 1, misorder: 3 },
		steps: [
			{
				command: "misorder",
				parameters: {
					form: "swap",
					prescribed: [
						{ kind: "delete", members: [1, 3] },
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 2, next: 3, member: 3 },
								{ group: 0, at: 3, next: 3, member: 1 }
							]
						}
					],
					statements: [
						{
							kind: "insert",
							rows: [
								{ group: 0, at: 2, next: 3, member: 3 },
								{ group: 0, at: 3, next: 3, member: 1 }
							]
						},
						{ kind: "delete", members: [1, 3] }
					],
					after: [
						{ owner: 0, members: [0, 2, 3, 1] },
						{ owner: 1, members: [] }
					]
				}
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 2, count: 1 },
						{ kind: "insert", rows: [{ group: 2, at: 0, next: 0, member: 4 }] }
					],
					after: [
						{ owner: 0, members: [0, 2, 1, 3] },
						{ owner: 1, members: [] },
						{ owner: 2, members: [4] }
					]
				}
			}
		]
	}
]

/** Each situation's witness among finWitnesses, by the situation's key. */
const finWitnessAt: Readonly<Record<string, number>> = {
	"the theorem holds": 0,
	"violates last": 1,
	"breach gap": 1,
	"violates key": 2,
	"breach twice": 2,
	"violates holding": 3,
	"breach beyond": 4,
	"violates closure": 5,
	"breach orphan": 3,
	"violates identity": 6
}

const familyWitnesses: Arr.NonEmptyReadonlyArray<Program> = [
	{
		shape: "ordered",
		families: [{ owner: 0, members: [0] }],
		forms: { append: 1, "count-edit": 1 },
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 0, count: 0 }], breaks: "beyond" }
			}
		]
	},
	{
		shape: "counted",
		families: [{ owner: 0, members: [] }],
		forms: { remove: 1, swap: 3, drop: 1, "count-edit": 3, beyond: 2, gap: 2, orphan: 1 },
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 0, count: 2 }], breaks: "gap" }
			}
		]
	},
	{
		shape: "ordered",
		families: [],
		forms: { create: 3, remove: 1, swap: 3, drop: 1, "count-edit": 2, twice: 1 },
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
	{
		shape: "ordered",
		families: [{ owner: 0, members: [] }],
		forms: { append: 2, "insert-at": 3, drop: 2, beyond: 1 },
		steps: [
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 1, next: 1, member: 0 }] }],
					breaks: "beyond"
				}
			}
		]
	},
	{
		shape: "ordered",
		families: [
			{ owner: 0, members: [] },
			{ owner: 1, members: [] }
		],
		forms: {
			create: 1,
			remove: 3,
			swap: 3,
			"count-edit": 2,
			gap: 1,
			twice: 2,
			orphan: 1,
			misorder: 3
		},
		steps: [
			{
				command: "count-edit",
				parameters: { statements: [{ kind: "count", owner: 1, count: 2 }], breaks: "gap" }
			},
			{
				command: "create",
				parameters: {
					statements: [
						{ kind: "create", owner: 2, count: 3 },
						{
							kind: "insert",
							rows: [
								{ group: 2, at: 2, next: 2, member: 2 },
								{ group: 2, at: 0, next: 1, member: 0 },
								{ group: 2, at: 1, next: 2, member: 1 }
							]
						}
					],
					after: [
						{ owner: 0, members: [] },
						{ owner: 1, members: [] },
						{ owner: 2, members: [0, 1, 2] }
					]
				}
			},
			{
				command: "gap",
				parameters: { statements: [{ kind: "delete", members: [0] }], breaks: "gap" }
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 2, at: 0, next: 1, member: 3 }] }],
					breaks: "twice"
				}
			},
			{
				command: "misorder",
				parameters: {
					form: "swap",
					prescribed: [
						{ kind: "delete", members: [1, 2] },
						{
							kind: "insert",
							rows: [
								{ group: 2, at: 2, next: 2, member: 1 },
								{ group: 2, at: 1, next: 2, member: 2 }
							]
						}
					],
					statements: [
						{
							kind: "insert",
							rows: [
								{ group: 2, at: 2, next: 2, member: 1 },
								{ group: 2, at: 1, next: 2, member: 2 }
							]
						},
						{ kind: "delete", members: [1, 2] }
					],
					after: [
						{ owner: 0, members: [] },
						{ owner: 1, members: [] },
						{ owner: 2, members: [0, 2, 1] }
					]
				}
			},
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 2, at: 0, next: 1, member: 3 }] }],
					breaks: "twice"
				}
			}
		]
	},
	{
		shape: "ordered",
		families: [
			{ owner: 0, members: [0, 1] },
			{ owner: 1, members: [2, 3] }
		],
		forms: { create: 1, remove: 2, swap: 2, drop: 1, gap: 2, twice: 2, orphan: 3 },
		steps: [
			{
				command: "twice",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 1, at: 0, next: 1, member: 4 }] }],
					breaks: "twice"
				}
			}
		]
	},
	{
		shape: "counted",
		families: [{ owner: 0, members: [0] }],
		forms: { "insert-at": 3, drop: 3, "count-edit": 3, beyond: 1, gap: 3 },
		steps: [
			{
				command: "beyond",
				parameters: {
					statements: [{ kind: "insert", rows: [{ group: 0, at: 2, next: 2, member: 1 }] }],
					breaks: "beyond"
				}
			}
		]
	}
]

/** Each situation's witness among familyWitnesses, by the situation's key. */
const familyWitnessAt: Readonly<Record<string, number>> = {
	ordered: 0,
	counted: 1,
	committed: 2,
	"refused at a statement": 3,
	"refused at commit": 0,
	"a count update": 0,
	"refused by identity": 4,
	"refused by key": 5,
	"refused by holding": 0,
	"refused by last": 1,
	"refused by closure": 3,
	"ordered \u2192 refused by closure": 3,
	"counted \u2192 refused by closure": 6,
	"ordered \u2192 a count update": 0,
	"counted \u2192 a count update": 1
}

const pairWitnesses: Arr.NonEmptyReadonlyArray<Pair> = [
	{
		kind: "a key over a selected side",
		stated: "apart",
		state: { Owner: [], Item: [], Profile: [], Seat: [] },
		on: "items",
		first: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "eq", field: "code", value: 0 }
		},
		second: {
			rule: "a key over a selected side",
			phi: { kind: "compare", op: "eq", field: "code", value: 0 }
		}
	},
	{
		kind: "a key over a selected side",
		stated: "apart",
		state: {
			Owner: [
				{ id: 3, rank: -1, live: true, slots: 0 },
				{ id: 0, rank: -1, live: true, slots: 0 },
				{ id: 1, rank: 0, live: false, slots: -1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a key over a selected side",
			phi: { kind: "literalFirst", op: "lt", value: -1, field: "code" }
		},
		second: { rule: "a key over a selected side", phi: { kind: "in", field: "at", values: [1, 0] } }
	},
	{
		kind: "a key over a selected pred term",
		stated: "restated",
		state: { Owner: [], Item: [], Profile: [], Seat: [] },
		on: "items",
		first: {
			rule: "a key over a selected pred term",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "a key over a selected pred term",
			phi: { kind: "is", field: "live", value: false }
		}
	},
	{
		kind: "a key over a selected pred term",
		stated: "apart",
		state: {
			Owner: [{ id: 1, rank: 0, live: false, slots: -1 }],
			Item: [],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a key over a selected pred term",
			phi: {
				kind: "and",
				left: { kind: "literalFirst", op: "gt", value: 2, field: "at" },
				right: {
					kind: "and",
					left: { kind: "is", field: "live", value: true },
					right: { kind: "compare", op: "gt", field: "owner", value: 3 }
				}
			}
		},
		second: {
			rule: "a key over a selected pred term",
			phi: { kind: "in", field: "id", values: [2] }
		}
	},
	{
		kind: "a containment from a selected side",
		stated: "restated",
		state: { Owner: [], Item: [], Profile: [], Seat: [] },
		on: "items",
		first: {
			rule: "a containment from a selected side",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "a containment from a selected side",
			phi: { kind: "is", field: "live", value: false }
		}
	},
	{
		kind: "a containment from a selected side",
		stated: "apart",
		state: { Owner: [], Item: [], Profile: [], Seat: [] },
		on: "items",
		first: {
			rule: "a containment from a selected side",
			phi: { kind: "fields", op: "lt", left: "id", right: "owner" }
		},
		second: {
			rule: "a containment from a selected side",
			phi: {
				kind: "not",
				arg: {
					kind: "or",
					left: { kind: "is", field: "live", value: false },
					right: { kind: "in", field: "owner", values: [-1] }
				}
			}
		}
	},
	{
		kind: "a containment into a selected side",
		stated: "restated",
		state: {
			Owner: [{ id: 0, rank: 1, live: true, slots: 2 }],
			Item: [],
			Profile: [{ owner: 9 }],
			Seat: [{ owner: 9 }, { owner: 8 }]
		},
		on: "items",
		first: {
			rule: "a containment into a selected side",
			psi: { kind: "compare", op: "gt", field: "id", value: 1 }
		},
		second: {
			rule: "a containment into a selected side",
			psi: { kind: "literalFirst", op: "lt", value: 1, field: "id" }
		}
	},
	{
		kind: "a containment into a selected side",
		stated: "apart",
		state: { Owner: [], Item: [], Profile: [], Seat: [] },
		on: "items",
		first: {
			rule: "a containment into a selected side",
			psi: {
				kind: "not",
				arg: {
					kind: "and",
					left: { kind: "is", field: "live", value: true },
					right: { kind: "in", field: "rank", values: [-1, 0] }
				}
			}
		},
		second: {
			rule: "a containment into a selected side",
			psi: { kind: "compare", op: "gt", field: "slots", value: 3 }
		}
	},
	{
		kind: "a containment between selected sides",
		stated: "restated",
		state: {
			Owner: [
				{ id: 0, rank: 2, live: true, slots: 1 },
				{ id: 1, rank: 1, live: false, slots: -1 },
				{ id: 3, rank: 2, live: true, slots: 1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a containment between selected sides",
			phi: { kind: "in", field: "code", values: [2, 1] },
			psi: { kind: "compare", op: "eq", field: "slots", value: 0 }
		},
		second: {
			rule: "a containment between selected sides",
			phi: { kind: "in", field: "code", values: [1, 2, 2] },
			psi: { kind: "literalFirst", op: "eq", value: 0, field: "slots" }
		}
	},
	{
		kind: "a containment between selected sides",
		stated: "apart",
		state: {
			Owner: [
				{ id: 2, rank: 1, live: false, slots: 2 },
				{ id: 2, rank: 1, live: false, slots: -1 }
			],
			Item: [],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a containment between selected sides",
			phi: { kind: "not", arg: { kind: "compare", op: "eq", field: "at", value: 1 } },
			psi: { kind: "compare", op: "le", field: "rank", value: 1 }
		},
		second: {
			rule: "a containment between selected sides",
			phi: { kind: "fields", op: "gt", left: "id", right: "code" },
			psi: {
				kind: "and",
				left: { kind: "compare", op: "gt", field: "slots", value: 1 },
				right: { kind: "between", field: "rank", low: 3, high: 1 }
			}
		}
	},
	{
		kind: "a closure under pred over a selected side",
		stated: "restated",
		state: { Owner: [], Item: [], Profile: [{ owner: 9 }], Seat: [{ owner: 8 }] },
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "compare", op: "gt", field: "owner", value: 1 }
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "literalFirst", op: "lt", value: 1, field: "owner" }
		}
	},
	{
		kind: "a closure under pred over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [
				{ id: 0, owner: 9, code: -1, live: false, at: -1 },
				{ id: 1, owner: 9, code: -1, live: false, at: 1 }
			],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: {
				kind: "or",
				left: { kind: "not", arg: { kind: "is", field: "live", value: true } },
				right: { kind: "compare", op: "gt", field: "at", value: 2 }
			}
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "compare", op: "le", field: "id", value: 0 }
		}
	},
	{
		kind: "mirrors over a selected side",
		stated: "restated",
		state: {
			Owner: [{ id: 2, rank: 2, live: false, slots: -1 }],
			Item: [{ id: 0, owner: 9, code: 2, live: true, at: 0 }],
			Profile: [{ owner: 2 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "mirrors over a selected side",
			phi: { kind: "is", field: "live", value: false }
		},
		second: {
			rule: "mirrors over a selected side",
			phi: { kind: "is", field: "live", value: false }
		}
	},
	{
		kind: "mirrors over a selected side",
		stated: "apart",
		state: {
			Owner: [{ id: 3, rank: 2, live: false, slots: -1 }],
			Item: [{ id: 0, owner: 3, code: 2, live: true, at: -1 }],
			Profile: [{ owner: 9 }],
			Seat: []
		},
		on: "items",
		first: {
			rule: "mirrors over a selected side",
			phi: { kind: "in", field: "owner", values: [2] }
		},
		second: {
			rule: "mirrors over a selected side",
			phi: {
				kind: "or",
				left: { kind: "not", arg: { kind: "is", field: "live", value: false } },
				right: { kind: "between", field: "owner", low: 0, high: 1 }
			}
		}
	},
	{
		kind: "a range key over a selected side",
		stated: "restated",
		state: { Visit: [] },
		on: "ranges",
		first: {
			rule: "a range key over a selected side",
			phi: { kind: "between", field: "id", low: 3, high: 0 }
		},
		second: {
			rule: "a range key over a selected side",
			phi: { kind: "between", field: "id", low: 3, high: 0 }
		}
	},
	{
		kind: "a range key over a selected side",
		stated: "apart",
		state: { Visit: [] },
		on: "ranges",
		first: {
			rule: "a range key over a selected side",
			phi: { kind: "literalFirst", op: "eq", value: 0, field: "owner" }
		},
		second: {
			rule: "a range key over a selected side",
			phi: { kind: "compare", op: "ge", field: "owner", value: -1 }
		}
	},
	{
		kind: "a coverage from a selected side",
		stated: "restated",
		state: { Shift: [], Visit: [] },
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: { kind: "literalFirst", op: "ge", value: -1, field: "id" }
		},
		second: {
			rule: "a coverage from a selected side",
			phi: { kind: "compare", op: "le", field: "id", value: -1 }
		}
	},
	{
		kind: "a coverage from a selected side",
		stated: "apart",
		state: { Shift: [], Visit: [] },
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: { kind: "between", field: "owner", low: 2, high: 1 }
		},
		second: {
			rule: "a coverage from a selected side",
			phi: {
				kind: "and",
				left: { kind: "compare", op: "ge", field: "id", value: 2 },
				right: { kind: "not", arg: { kind: "is", field: "live", value: true } }
			}
		}
	},
	{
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
			phi: { kind: "compare", op: "gt", field: "id", value: 1 }
		}
	},
	{
		kind: "a coverage from a selected side",
		stated: "apart",
		state: { Shift: [], Visit: [{ id: 0, owner: 1, during: { start: 0, end: 2 }, live: false }] },
		on: "ranges",
		first: {
			rule: "a coverage from a selected side",
			phi: {
				kind: "or",
				left: { kind: "fields", op: "ne", left: "id", right: "owner" },
				right: { kind: "literalFirst", op: "gt", value: 3, field: "owner" }
			}
		},
		second: {
			rule: "a coverage from a selected side",
			phi: { kind: "is", field: "live", value: true }
		}
	},
	{
		kind: "a closure under pred over a selected side",
		stated: "apart",
		state: {
			Owner: [],
			Item: [{ id: 0, owner: 9, code: 0, live: false, at: 0 }],
			Profile: [],
			Seat: []
		},
		on: "items",
		first: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "compare", op: "eq", field: "code", value: 0 }
		},
		second: {
			rule: "a closure under pred over a selected side",
			phi: { kind: "compare", op: "eq", field: "code", value: 0 }
		}
	}
]

/** Each situation's witness among pairWitnesses, by the situation's key. */
const pairWitnessAt: Readonly<Record<string, number>> = {
	"a key over a selected side": 0,
	"a key over a selected side \u2192 two laws over selections of one relation": 1,
	"a key over a selected pred term": 2,
	"a key over a selected pred term \u2192 two laws over selections of one relation": 3,
	"a containment from a selected side": 4,
	"a containment from a selected side \u2192 two laws over selections of one relation": 5,
	"a containment into a selected side": 6,
	"a containment into a selected side \u2192 two laws over selections of one relation": 7,
	"a containment between selected sides": 8,
	"a containment between selected sides \u2192 two laws over selections of one relation": 9,
	"a closure under pred over a selected side": 10,
	"a closure under pred over a selected side \u2192 two laws over selections of one relation": 11,
	"mirrors over a selected side": 12,
	"mirrors over a selected side \u2192 two laws over selections of one relation": 13,
	"a range key over a selected side": 14,
	"a range key over a selected side \u2192 two laws over selections of one relation": 15,
	"a coverage from a selected side": 16,
	"a coverage from a selected side \u2192 two laws over selections of one relation": 17,
	"a coverage into a selected side": 18,
	"a coverage into a selected side \u2192 two laws over selections of one relation": 18,
	"two laws over selections of one relation": 18,
	"a comparison stated in both orientations": 16,
	"a law of a pair refused alone": 19,
	"a selected closure's member at slot 0, its pred undefined": 20
}

/** A space aimed at each of `situations` by its witness, at `at` in `witnesses`; a situation with none fails at load. */
const witnessed = <A, F extends string>(
	space: Gen<A>,
	situations: ReadonlyArray<Reached<F>>,
	witnesses: Arr.NonEmptyReadonlyArray<A>,
	at: Readonly<Record<string, number>>
): Aimed<A, F> =>
	aimed(
		space,
		Arr.map(situations, (situation) => {
			const place = at[keyOf(situation)]
			if (place === undefined) {
				throw new Error(`native-witnesses.fixtures.ts: no witness for ${keyOf(situation)}`)
			}
			return [situation, constant(Arr.getUnsafe(witnesses, place))] as const
		})
	)

/** The explored schemas' space, each situation's turn aimed at its witness. */
export const exploredSpaceOf = <F extends string>(
	situations: ReadonlyArray<Reached<F>>
): Aimed<Explored, F> => witnessed(exploredGen, situations, exploredWitnesses, exploredWitnessAt)

/** The fin programs' space, each situation's turn aimed at its witness. */
export const finProgramSpaceOf = <F extends string>(
	programs: Gen<Program>,
	situations: ReadonlyArray<Reached<F>>
): Aimed<Program, F> => witnessed(programs, situations, finWitnesses, finWitnessAt)

/** Grizzle's own families' programs' space, each situation's turn aimed at its witness. */
export const familyProgramSpaceOf = <F extends string>(
	programs: Gen<Program>,
	situations: ReadonlyArray<Reached<F>>
): Aimed<Program, F> => witnessed(programs, situations, familyWitnesses, familyWitnessAt)

/** The pairs' space, each situation's turn aimed at its witness. */
export const pairSpaceOf = <F extends string>(
	situations: ReadonlyArray<Reached<F>>
): Aimed<Pair, F> => witnessed(pairGen, situations, pairWitnesses, pairWitnessAt)
