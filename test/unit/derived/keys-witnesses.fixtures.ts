/**
 * The witnesses of keys.test.ts's explored properties where the analysis's proven keys decide the situation, each read
 * by the property's own model (keys.fixtures.ts): for each situation, the shortest case of the property's own space a
 * deterministic search of it reached the situation by (test/support/witnesses/search.ts). Written by
 * test/unit/witnesses/write.child.ts, never by hand.
 */

import type { CaseSketch } from "#test/support/pg/derived/oracle/gen.ts"
import type { Witnesses } from "#test/support/witnesses/search.ts"
import type { JoinSketch, ProductSketch, StorableCase } from "#test/unit/derived/keys.fixtures.ts"

/** unitLocalWitnesses's witnesses, each written once, and each situation's by its key. */
export const unitLocalWitnesses: Witnesses<CaseSketch> = {
	cases: [
		/**
		 * case 0 of the search's stream; it reaches a level over a derived relation; at most one fact; the whole heading.
		 */
		{
			unit: true,
			relations: [{ fields: [{ kind: 2 }], key: 2 }],
			levels: [
				{
					definitions: [
						{
							rule: {
								matches: [
									{ source: 0, binds: [{ how: 1, share: 0, n: 2 }] },
									{ source: 0, binds: [{ how: 1, share: 0, n: 0 }] }
								],
								preds: [],
								not: 0,
								head: [0],
								aggregate: true,
								aggs: [
									{ fn: 1, variable: 0 },
									{ fn: 1, variable: 0 }
								],
								count: false,
								cond: false
							},
							form: 0,
							k: 3,
							desc: true
						},
						{
							rule: {
								matches: [
									{
										source: 0,
										binds: [
											{ how: 1, share: 2, n: 5 },
											{ how: 1, share: 0, n: 1 }
										]
									},
									{
										source: 0,
										binds: [
											{ how: 1, share: 0, n: 0 },
											{ how: 1, share: 0, n: 0 },
											{ how: 1, share: 0, n: 1 },
											{ how: 0, share: 1, n: 2 }
										]
									},
									{ source: 0, binds: [{ how: 1, share: 0, n: 0 }] }
								],
								preds: [{ variable: 3, op: 0, n: 4 }],
								not: -1,
								head: [0, 3],
								aggregate: true,
								aggs: [{ fn: 1, variable: 5 }],
								count: true,
								cond: false
							},
							form: 1,
							k: 2,
							desc: false
						},
						{
							rule: {
								matches: [
									{
										source: 0,
										binds: [
											{ how: 1, share: 0, n: 7 },
											{ how: 2, share: 2, n: 0 },
											{ how: 1, share: 1, n: 3 },
											{ how: 2, share: 2, n: 6 }
										]
									}
								],
								preds: [{ variable: 4, op: 1, n: 5 }],
								not: 0,
								head: [0, 2, 1],
								aggregate: false,
								aggs: [
									{ fn: 2, variable: 0 },
									{ fn: 2, variable: 4 }
								],
								count: true,
								cond: false
							},
							form: 0,
							k: 1,
							desc: false
						}
					],
					naming: 3
				},
				{
					definitions: [
						{
							rule: {
								matches: [{ source: 2, binds: [] }],
								preds: [],
								not: -1,
								head: [0, 0],
								aggregate: true,
								aggs: [
									{ fn: 1, variable: 7 },
									{ fn: 3, variable: 5 }
								],
								count: false,
								cond: true
							},
							form: 1,
							k: 1,
							desc: true
						},
						{
							rule: {
								matches: [
									{
										source: 4,
										binds: [
											{ how: 1, share: 0, n: 3 },
											{ how: 1, share: 2, n: 5 },
											{ how: 1, share: 0, n: 2 }
										]
									}
								],
								preds: [],
								not: 0,
								head: [0, 6, 2],
								aggregate: false,
								aggs: [],
								count: false,
								cond: false
							},
							form: 1,
							k: 1,
							desc: true
						}
					],
					naming: 1
				},
				{
					definitions: [
						{
							rule: {
								matches: [{ source: 0, binds: [] }],
								preds: [],
								not: 0,
								head: [0],
								aggregate: true,
								aggs: [
									{ fn: 3, variable: 7 },
									{ fn: 1, variable: 2 }
								],
								count: true,
								cond: false
							},
							form: 1,
							k: 1,
							desc: true
						},
						{
							rule: {
								matches: [
									{
										source: 0,
										binds: [
											{ how: 1, share: 0, n: 0 },
											{ how: 2, share: 2, n: 6 },
											{ how: 1, share: 1, n: 0 },
											{ how: 0, share: 1, n: 0 }
										]
									},
									{ source: 3, binds: [{ how: 1, share: 0, n: 0 }] }
								],
								preds: [],
								not: -1,
								head: [0],
								aggregate: false,
								aggs: [
									{ fn: 1, variable: 2 },
									{ fn: 1, variable: 3 }
								],
								count: false,
								cond: true
							},
							form: 0,
							k: 1,
							desc: false
						},
						{
							rule: {
								matches: [
									{
										source: 0,
										binds: [
											{ how: 0, share: 0, n: 1 },
											{ how: 1, share: 0, n: 6 },
											{ how: 1, share: 2, n: 6 },
											{ how: 0, share: 1, n: 0 }
										]
									},
									{
										source: 0,
										binds: [
											{ how: 1, share: 0, n: 0 },
											{ how: 0, share: 1, n: 2 },
											{ how: 1, share: 0, n: 1 },
											{ how: 1, share: 1, n: 3 }
										]
									},
									{
										source: 0,
										binds: [
											{ how: 1, share: 0, n: 0 },
											{ how: 1, share: 2, n: 4 }
										]
									}
								],
								preds: [{ variable: 1, op: 0, n: 6 }],
								not: 0,
								head: [0],
								aggregate: true,
								aggs: [],
								count: false,
								cond: true
							},
							form: 1,
							k: 1,
							desc: false
						}
					],
					naming: 2
				}
			]
		}
	],
	situations: {
		/** the whole heading: case 0 of the search's stream, the shortest reaching it. */
		"the whole heading": 0,
		/** at most one fact: case 0 of the search's stream, the shortest reaching it. */
		"at most one fact": 0
	}
}

/** joinWitnesses's witnesses, each written once, and each situation's by its key. */
export const joinWitnesses: Witnesses<JoinSketch> = {
	cases: [
		/** case 29 of the search's stream; it reaches the whole heading. */
		{
			matched: [
				{
					relation: { width: 2, keys: [1] },
					bindings: [{ kind: "bound", variable: 0 }, { kind: "free" }]
				}
			],
			head: 8,
			order: [0, 1, 3, 2]
		},
		/**
		 * case 11 of the search's stream; it reaches a head out of its variables' order; a key narrower than the heading.
		 */
		{
			matched: [
				{
					relation: { width: 2, keys: [1] },
					bindings: [
						{ kind: "bound", variable: 1 },
						{ kind: "bound", variable: 2 }
					]
				}
			],
			head: 7,
			order: [2, 0, 3, 1]
		},
		/**
		 * case 59 of the search's stream; it reaches a candidate key determines; a head out of its variables' order; a head
		 * out of its variables' order → several keys; a join of several relations; a join of several relations → a key
		 * narrower than the heading; a key narrower than the heading; several keys.
		 */
		{
			matched: [
				{
					relation: { width: 2, keys: [1, 2] },
					bindings: [
						{ kind: "bound", variable: 2 },
						{ kind: "bound", variable: 1 }
					]
				},
				{
					relation: { width: 3, keys: [7] },
					bindings: [{ kind: "free" }, { kind: "bound", variable: 3 }, { kind: "free" }]
				}
			],
			head: 7,
			order: [2, 1, 0, 3]
		},
		/** case 28 of the search's stream; it reaches a join of several relations; the whole heading. */
		{
			matched: [
				{
					relation: { width: 2, keys: [1, 2] },
					bindings: [{ kind: "bound", variable: 2 }, { kind: "free" }]
				},
				{
					relation: { width: 2, keys: [3] },
					bindings: [{ kind: "free" }, { kind: "bound", variable: 0 }]
				}
			],
			head: 11,
			order: [3, 1, 0, 2]
		},
		/**
		 * case 16 of the search's stream; it reaches a head out of its variables' order; a join of several relations; a
		 * join of several relations → a key narrower than the heading; a key narrower than the heading.
		 */
		{
			matched: [
				{
					relation: { width: 2, keys: [2] },
					bindings: [
						{ kind: "bound", variable: 0 },
						{ kind: "bound", variable: 1 }
					]
				},
				{
					relation: { width: 2, keys: [2] },
					bindings: [
						{ kind: "bound", variable: 2 },
						{ kind: "bound", variable: 0 }
					]
				}
			],
			head: 15,
			order: [2, 0, 3, 1]
		}
	],
	situations: {
		/** the whole heading: case 29 of the search's stream, the shortest reaching it. */
		"the whole heading": 0,
		/** a key narrower than the heading: case 11 of the search's stream, the shortest reaching it. */
		"a key narrower than the heading": 1,
		/** several keys: case 59 of the search's stream, the shortest reaching it. */
		"several keys": 2,
		/** a candidate key determines: case 59 of the search's stream, the shortest reaching it. */
		"a candidate key determines": 2,
		/** a join of several relations: case 28 of the search's stream, the shortest reaching it. */
		"a join of several relations": 3,
		/** a head out of its variables' order: case 11 of the search's stream, the shortest reaching it. */
		"a head out of its variables' order": 1,
		/**
		 * a join of several relations → a key narrower than the heading: case 16 of the search's stream, the shortest
		 * reaching it.
		 */
		"a join of several relations → a key narrower than the heading": 4,
		/** a head out of its variables' order → several keys: case 59 of the search's stream, the shortest reaching it. */
		"a head out of its variables' order → several keys": 2
	}
}

/** productWitnesses's witnesses, each written once, and each situation's by its key. */
export const productWitnesses: Witnesses<ProductSketch> = {
	cases: [
		/**
		 * case 32 of the search's stream; it reaches a factor's minimal key of several columns; a projection dropping a
		 * column.
		 */
		{
			join: {
				matched: [
					{
						relation: { width: 2, keys: [1] },
						bindings: [
							{ kind: "bound", variable: 0 },
							{ kind: "bound", variable: 1 }
						]
					},
					{
						relation: { width: 2, keys: [1] },
						bindings: [
							{ kind: "bound", variable: 2 },
							{ kind: "bound", variable: 3 }
						]
					},
					{
						relation: { width: 2, keys: [1, 2] },
						bindings: [{ kind: "free" }, { kind: "bound", variable: 4 }]
					},
					{
						relation: { width: 3, keys: [1, 6] },
						bindings: [
							{ kind: "bound", variable: 5 },
							{ kind: "bound", variable: 6 },
							{ kind: "bound", variable: 7 }
						]
					}
				],
				head: 227,
				order: [1, 4, 0, 3, 5, 2, 7, 6]
			},
			rules: [],
			above: { kind: "none" }
		},
		/**
		 * case 23 of the search's stream; it reaches a level reading the view whole; a projection dropping a column;
		 * several rules; several rules → a level reading the view whole.
		 */
		{
			join: {
				matched: [
					{
						relation: { width: 2, keys: [1, 2] },
						bindings: [
							{ kind: "bound", variable: 0 },
							{ kind: "bound", variable: 1 }
						]
					}
				],
				head: 0,
				order: [1, 0]
			},
			rules: [[[1, 2]], [[1, 2]]],
			above: { kind: "whole" }
		},
		/**
		 * case 6 of the search's stream; it reaches a level reading the view whole; a projection dropping a column;
		 * relations joined on a variable.
		 */
		{
			join: {
				matched: [
					{
						relation: { width: 3, keys: [1, 2] },
						bindings: [
							{ kind: "bound", variable: 0 },
							{ kind: "bound", variable: 1 },
							{ kind: "bound", variable: 1 }
						]
					}
				],
				head: 1,
				order: [0, 1]
			},
			rules: [],
			above: { kind: "whole" }
		},
		/** case 0 of the search's stream; it reaches a level reading the view beside one of its relations. */
		{
			join: {
				matched: [
					{
						relation: { width: 2, keys: [1, 2] },
						bindings: [
							{ kind: "bound", variable: 0 },
							{ kind: "bound", variable: 1 }
						]
					}
				],
				head: 3,
				order: [0, 1]
			},
			rules: [],
			above: { kind: "beside", relation: 0 }
		},
		/**
		 * case 25 of the search's stream; it reaches a projection dropping a column; rules keying a relation apart; several
		 * rules.
		 */
		{
			join: {
				matched: [
					{
						relation: { width: 3, keys: [1, 2] },
						bindings: [
							{ kind: "bound", variable: 0 },
							{ kind: "bound", variable: 1 },
							{ kind: "bound", variable: 2 }
						]
					}
				],
				head: 5,
				order: [1, 0, 2]
			},
			rules: [[[2]]],
			above: { kind: "none" }
		}
	],
	situations: {
		/** a factor's minimal key of several columns: case 32 of the search's stream, the shortest reaching it. */
		"a factor's minimal key of several columns": 0,
		/** a projection dropping a column: case 23 of the search's stream, the shortest reaching it. */
		"a projection dropping a column": 1,
		/** relations joined on a variable: case 6 of the search's stream, the shortest reaching it. */
		"relations joined on a variable": 2,
		/** a level reading the view whole: case 23 of the search's stream, the shortest reaching it. */
		"a level reading the view whole": 1,
		/** a level reading the view beside one of its relations: case 0 of the search's stream, the shortest reaching it. */
		"a level reading the view beside one of its relations": 3,
		/** several rules: case 23 of the search's stream, the shortest reaching it. */
		"several rules": 1,
		/** rules keying a relation apart: case 25 of the search's stream, the shortest reaching it. */
		"rules keying a relation apart": 4,
		/** several rules → a level reading the view whole: case 23 of the search's stream, the shortest reaching it. */
		"several rules → a level reading the view whole": 1
	}
}

/** storableWitnesses's witnesses, each written once, and each situation's by its key. */
export const storableWitnesses: Witnesses<StorableCase> = {
	cases: [
		/** case 8 of the search's stream; it reaches attachment. */
		{ stored: [{ kind: "text", max: 136 }], shape: { kind: "attached", head: [] } },
		/** case 37 of the search's stream; it reaches headingGroups. */
		{ stored: [{ kind: "integer" }], shape: { kind: "groups", head: [0], extra: 1 } },
		/** case 96 of the search's stream; it reaches emptyHeading. */
		{ stored: [{ kind: "uuid" }], shape: { kind: "plain", head: [] } },
		/** case 80 of the search's stream; it reaches fault columns; wholeHeading. */
		{ stored: [{ kind: "uuid" }], shape: { kind: "wide", width: 34 } },
		/** case 118 of the search's stream; it reaches fault unboundedText; inheritedKey. */
		{
			stored: [
				{ kind: "integer" },
				{ kind: "wildcard" },
				{ kind: "integer" },
				{ kind: "vector", dimensions: 726 }
			],
			shape: { kind: "grouped", group: [2] }
		},
		/** case 116 of the search's stream; it reaches fault unboundedText; oneFact. */
		{
			stored: [{ kind: "wildcard" }],
			shape: { kind: "global", aggregates: [{ kind: "max", column: 1 }] }
		},
		/** case 16 of the search's stream; it reaches admitted. */
		{ stored: [{ kind: "uuid" }], shape: { kind: "plain", head: [0, 1] } },
		/** case 93 of the search's stream; it reaches fault btreeEntry; wholeHeading. */
		{
			stored: [
				{ kind: "text", max: 231 },
				{ kind: "vector", dimensions: 626 }
			],
			shape: { kind: "plain", head: [2, 1] }
		}
	],
	situations: {
		/** attachment: case 8 of the search's stream, the shortest reaching it. */
		attachment: 0,
		/** headingGroups: case 37 of the search's stream, the shortest reaching it. */
		headingGroups: 1,
		/** emptyHeading: case 96 of the search's stream, the shortest reaching it. */
		emptyHeading: 2,
		/** wholeHeading: case 80 of the search's stream, the shortest reaching it. */
		wholeHeading: 3,
		/** inheritedKey: case 118 of the search's stream, the shortest reaching it. */
		inheritedKey: 4,
		/** oneFact: case 116 of the search's stream, the shortest reaching it. */
		oneFact: 5,
		/** admitted: case 16 of the search's stream, the shortest reaching it. */
		admitted: 6,
		/** fault unboundedText: case 116 of the search's stream, the shortest reaching it. */
		"fault unboundedText": 5,
		/** fault btreeEntry: case 93 of the search's stream, the shortest reaching it. */
		"fault btreeEntry": 7,
		/** fault columns: case 80 of the search's stream, the shortest reaching it. */
		"fault columns": 3
	}
}
