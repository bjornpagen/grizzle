/**
 * The witnesses of the optimized populations' strata whose reaching only the optimized lowering's certificates decide
 * (strata.fixtures.ts): for each situation, the shortest case of the property's own space a deterministic search of it
 * reached the situation by (test/support/witnesses/search.ts). Written by test/unit/witnesses/write.child.ts, never by
 * hand.
 */

import type { Json } from "#compiler/core/canonical.ts"
import type { Witnesses } from "#test/support/witnesses/search.ts"

/** strataWitnesses's witnesses, each written once, and each situation's by its key. */
export const strataWitnesses: Witnesses<Json> = {
	cases: [
		/**
		 * case 3218 of the search's stream; it reaches R01.fusion; R02.antiJoin; R02.existence; R02.semiJoin;
		 * R03.containedEquality; R17.elide.atMostOneRow; R17.elide.combinedJoinKeys; R17.elide.deduplicatedInput;
		 * R17.elide.exactDeduplication; R17.elide.oneToOneJoin; R17.elide.retainedPrimaryKey; R17.placement; R20.lateral;
		 * cte.materialized; prune.heading; simplify.identityProjection; simplify.mergeProjections.
		 */
		{
			schema: {
				palette: [2],
				closed: [],
				relations: [
					{
						columns: [0, 2, 3, 3, 5],
						pkMask: 31,
						pure: false,
						keyMasks: [16, 9],
						mutable: true,
						fk: { enabled: true, target: 2, typed: false },
						rangeKey: false
					},
					{
						columns: [2, 0, 3, 5, 5],
						pkMask: 30,
						pure: true,
						keyMasks: [4, 10],
						mutable: false,
						fk: { enabled: true, target: 3, typed: false },
						rangeKey: false
					},
					{
						columns: [2],
						pkMask: 7,
						pure: false,
						keyMasks: [3],
						mutable: true,
						fk: { enabled: true, target: 2, typed: false },
						rangeKey: false
					}
				]
			},
			facts: [
				[
					{
						values: [
							{ cls: 9, sp: 3 },
							{ cls: 1, sp: 2 },
							{ cls: 11, sp: 3 },
							{ cls: 6, sp: 2 },
							{ cls: 13, sp: 2 },
							{ cls: 5, sp: 2 },
							{ cls: 1, sp: 3 },
							{ cls: 1, sp: 2 }
						],
						target: 2
					},
					{
						values: [
							{ cls: 14, sp: 0 },
							{ cls: 10, sp: 0 },
							{ cls: 15, sp: 2 },
							{ cls: 12, sp: 0 },
							{ cls: 6, sp: 3 },
							{ cls: 3, sp: 1 },
							{ cls: 12, sp: 2 },
							{ cls: 8, sp: 2 }
						],
						target: 3
					},
					{
						values: [
							{ cls: 12, sp: 2 },
							{ cls: 10, sp: 2 },
							{ cls: 6, sp: 1 },
							{ cls: 5, sp: 3 },
							{ cls: 2, sp: 0 },
							{ cls: 12, sp: 1 },
							{ cls: 4, sp: 0 },
							{ cls: 4, sp: 2 }
						],
						target: 0
					},
					{
						values: [
							{ cls: 3, sp: 0 },
							{ cls: 4, sp: 0 },
							{ cls: 15, sp: 2 },
							{ cls: 14, sp: 2 },
							{ cls: 5, sp: 3 },
							{ cls: 7, sp: 1 },
							{ cls: 12, sp: 0 },
							{ cls: 14, sp: 2 }
						],
						target: 5
					},
					{
						values: [
							{ cls: 3, sp: 3 },
							{ cls: 13, sp: 2 },
							{ cls: 11, sp: 3 },
							{ cls: 14, sp: 2 },
							{ cls: 2, sp: 0 },
							{ cls: 12, sp: 2 },
							{ cls: 13, sp: 3 },
							{ cls: 4, sp: 2 }
						],
						target: 5
					}
				],
				[
					{
						values: [
							{ cls: 12, sp: 0 },
							{ cls: 10, sp: 1 },
							{ cls: 13, sp: 3 },
							{ cls: 10, sp: 0 },
							{ cls: 7, sp: 0 },
							{ cls: 0, sp: 0 },
							{ cls: 2, sp: 3 },
							{ cls: 1, sp: 0 }
						],
						target: 6
					},
					{
						values: [
							{ cls: 0, sp: 2 },
							{ cls: 11, sp: 2 },
							{ cls: 3, sp: 3 },
							{ cls: 0, sp: 2 },
							{ cls: 2, sp: 0 },
							{ cls: 0, sp: 3 },
							{ cls: 11, sp: 2 },
							{ cls: 12, sp: 0 }
						],
						target: 5
					},
					{
						values: [
							{ cls: 10, sp: 0 },
							{ cls: 4, sp: 1 },
							{ cls: 6, sp: 3 },
							{ cls: 4, sp: 0 },
							{ cls: 6, sp: 0 },
							{ cls: 11, sp: 2 },
							{ cls: 9, sp: 3 },
							{ cls: 5, sp: 3 }
						],
						target: 1
					},
					{
						values: [
							{ cls: 11, sp: 0 },
							{ cls: 4, sp: 1 },
							{ cls: 7, sp: 0 },
							{ cls: 13, sp: 2 },
							{ cls: 11, sp: 3 },
							{ cls: 13, sp: 0 },
							{ cls: 10, sp: 0 },
							{ cls: 5, sp: 2 }
						],
						target: 6
					}
				],
				[],
				[
					{
						values: [
							{ cls: 5, sp: 0 },
							{ cls: 2, sp: 0 },
							{ cls: 14, sp: 2 },
							{ cls: 9, sp: 3 },
							{ cls: 1, sp: 0 },
							{ cls: 9, sp: 1 },
							{ cls: 13, sp: 1 },
							{ cls: 11, sp: 0 }
						],
						target: 2
					},
					{
						values: [
							{ cls: 14, sp: 1 },
							{ cls: 5, sp: 1 },
							{ cls: 7, sp: 1 },
							{ cls: 11, sp: 1 },
							{ cls: 7, sp: 3 },
							{ cls: 8, sp: 3 },
							{ cls: 14, sp: 1 },
							{ cls: 7, sp: 0 }
						],
						target: 3
					}
				]
			],
			root: {
				tag: "attach",
				body: {
					tag: "intersect",
					left: {
						tag: "match",
						occurrences: [
							{
								source: { tag: "closed", pick: 1 },
								columns: [
									{ mode: 4, pick: 2, value: { cls: 5, sp: 3 } },
									{ mode: 0, pick: 3, value: { cls: 1, sp: 2 } },
									{ mode: 3, pick: 7, value: { cls: 8, sp: 3 } },
									{ mode: 6, pick: 5, value: { cls: 7, sp: 1 } },
									{ mode: 1, pick: 7, value: { cls: 13, sp: 2 } },
									{ mode: 3, pick: 7, value: { cls: 11, sp: 1 } }
								]
							},
							{
								source: { tag: "closed", pick: 3 },
								columns: [
									{ mode: 2, pick: 5, value: { cls: 11, sp: 2 } },
									{ mode: 0, pick: 5, value: { cls: 1, sp: 2 } },
									{ mode: 6, pick: 1, value: { cls: 2, sp: 1 } },
									{ mode: 4, pick: 6, value: { cls: 14, sp: 2 } },
									{ mode: 9, pick: 5, value: { cls: 1, sp: 0 } },
									{ mode: 0, pick: 0, value: { cls: 4, sp: 0 } }
								]
							}
						],
						equalities: [[3, 1]],
						lateral: { kind: "none" }
					},
					right: {
						tag: "union",
						arms: [
							{
								tag: "difference",
								left: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "closed", pick: 2 },
											columns: [
												{ mode: 8, pick: 7, value: { cls: 11, sp: 1 } },
												{ mode: 9, pick: 3, value: { cls: 12, sp: 3 } },
												{ mode: 1, pick: 3, value: { cls: 0, sp: 2 } },
												{ mode: 2, pick: 7, value: { cls: 11, sp: 1 } },
												{ mode: 4, pick: 5, value: { cls: 2, sp: 0 } },
												{ mode: 4, pick: 1, value: { cls: 7, sp: 1 } }
											]
										}
									],
									equalities: [[4, 7]],
									lateral: { kind: "none" }
								},
								right: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "relation", pick: 7 },
											columns: [
												{ mode: 1, pick: 4, value: { cls: 10, sp: 2 } },
												{ mode: 5, pick: 7, value: { cls: 11, sp: 1 } },
												{ mode: 3, pick: 4, value: { cls: 13, sp: 3 } },
												{ mode: 5, pick: 5, value: { cls: 4, sp: 3 } },
												{ mode: 0, pick: 4, value: { cls: 15, sp: 0 } },
												{ mode: 9, pick: 7, value: { cls: 14, sp: 0 } }
											]
										}
									],
									equalities: [],
									lateral: { kind: "none" }
								},
								picks: [4, 0, 7]
							},
							{
								tag: "filter",
								input: {
									tag: "match",
									occurrences: [
										{
											source: {
												tag: "input",
												columns: [3],
												rows: [
													{
														values: [
															{ cls: 4, sp: 2 },
															{ cls: 4, sp: 0 },
															{ cls: 3, sp: 1 },
															{ cls: 0, sp: 2 },
															{ cls: 11, sp: 2 },
															{ cls: 3, sp: 3 },
															{ cls: 12, sp: 2 },
															{ cls: 2, sp: 2 }
														],
														target: 6
													},
													{
														values: [
															{ cls: 8, sp: 0 },
															{ cls: 0, sp: 2 },
															{ cls: 4, sp: 1 },
															{ cls: 15, sp: 3 },
															{ cls: 13, sp: 0 },
															{ cls: 15, sp: 3 },
															{ cls: 10, sp: 3 },
															{ cls: 11, sp: 3 }
														],
														target: 7
													},
													{
														values: [
															{ cls: 5, sp: 1 },
															{ cls: 15, sp: 0 },
															{ cls: 12, sp: 3 },
															{ cls: 9, sp: 3 },
															{ cls: 0, sp: 3 },
															{ cls: 4, sp: 1 },
															{ cls: 10, sp: 3 },
															{ cls: 9, sp: 1 }
														],
														target: 7
													},
													{
														values: [
															{ cls: 6, sp: 2 },
															{ cls: 8, sp: 2 },
															{ cls: 5, sp: 1 },
															{ cls: 8, sp: 3 },
															{ cls: 1, sp: 1 },
															{ cls: 15, sp: 2 },
															{ cls: 9, sp: 1 },
															{ cls: 1, sp: 3 }
														],
														target: 6
													}
												]
											},
											columns: [
												{ mode: 3, pick: 0, value: { cls: 2, sp: 3 } },
												{ mode: 4, pick: 4, value: { cls: 1, sp: 3 } },
												{ mode: 6, pick: 4, value: { cls: 10, sp: 3 } },
												{ mode: 0, pick: 4, value: { cls: 7, sp: 3 } },
												{ mode: 6, pick: 0, value: { cls: 12, sp: 2 } },
												{ mode: 6, pick: 2, value: { cls: 3, sp: 3 } }
											]
										}
									],
									equalities: [],
									lateral: { kind: "none" }
								},
								pred: {
									tag: "compare",
									column: 0,
									op: 0,
									rhs: { tag: "param", value: { cls: 9, sp: 0 } }
								}
							}
						],
						width: 2,
						picks: [0, 0, 3],
						tagged: false
					},
					picks: [2, 5, 4, 3]
				},
				children: [
					{
						child: {
							tag: "project",
							input: {
								tag: "project",
								input: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "closed", pick: 1 },
											columns: [
												{ mode: 1, pick: 5, value: { cls: 7, sp: 0 } },
												{ mode: 5, pick: 2, value: { cls: 7, sp: 1 } },
												{ mode: 6, pick: 3, value: { cls: 0, sp: 3 } },
												{ mode: 4, pick: 1, value: { cls: 0, sp: 1 } },
												{ mode: 9, pick: 1, value: { cls: 12, sp: 3 } },
												{ mode: 6, pick: 6, value: { cls: 11, sp: 2 } }
											]
										},
										{
											source: { tag: "relation", pick: 2 },
											columns: [
												{ mode: 4, pick: 2, value: { cls: 3, sp: 2 } },
												{ mode: 7, pick: 3, value: { cls: 15, sp: 0 } },
												{ mode: 5, pick: 5, value: { cls: 3, sp: 1 } },
												{ mode: 0, pick: 2, value: { cls: 7, sp: 3 } },
												{ mode: 7, pick: 5, value: { cls: 13, sp: 1 } },
												{ mode: 4, pick: 6, value: { cls: 2, sp: 1 } }
											]
										}
									],
									equalities: [],
									lateral: { kind: "none" }
								},
								out: [
									{ literal: false, pick: 4, value: { cls: 13, sp: 0 }, term: { kind: "none" } },
									{ literal: true, pick: 3, value: { cls: 7, sp: 1 }, term: { kind: "none" } }
								]
							},
							out: [{ literal: false, pick: 3, value: { cls: 14, sp: 3 }, term: { kind: "none" } }]
						},
						correlation: [0],
						take: {
							kind: "drawn",
							value: {
								rotate: 5,
								dirs: [false, false, true, false],
								stated: { kind: "none" },
								k: 2
							}
						},
						nested: [
							{
								child: {
									tag: "take",
									input: {
										tag: "intersect",
										left: {
											tag: "match",
											occurrences: [
												{
													source: { tag: "relation", pick: 4 },
													columns: [
														{ mode: 8, pick: 7, value: { cls: 15, sp: 3 } },
														{ mode: 2, pick: 7, value: { cls: 11, sp: 0 } },
														{ mode: 1, pick: 5, value: { cls: 12, sp: 3 } },
														{ mode: 2, pick: 1, value: { cls: 4, sp: 3 } },
														{ mode: 6, pick: 1, value: { cls: 9, sp: 3 } },
														{ mode: 0, pick: 5, value: { cls: 6, sp: 0 } }
													]
												},
												{
													source: { tag: "relation", pick: 3 },
													columns: [
														{ mode: 1, pick: 2, value: { cls: 12, sp: 2 } },
														{ mode: 0, pick: 4, value: { cls: 0, sp: 2 } },
														{ mode: 0, pick: 2, value: { cls: 4, sp: 1 } },
														{ mode: 1, pick: 0, value: { cls: 10, sp: 0 } },
														{ mode: 9, pick: 3, value: { cls: 7, sp: 3 } },
														{ mode: 7, pick: 2, value: { cls: 4, sp: 1 } }
													]
												},
												{
													source: { tag: "relation", pick: 2 },
													columns: [
														{ mode: 0, pick: 4, value: { cls: 15, sp: 1 } },
														{ mode: 9, pick: 3, value: { cls: 7, sp: 0 } },
														{ mode: 8, pick: 6, value: { cls: 1, sp: 3 } },
														{ mode: 9, pick: 0, value: { cls: 11, sp: 2 } },
														{ mode: 5, pick: 4, value: { cls: 13, sp: 1 } },
														{ mode: 8, pick: 1, value: { cls: 0, sp: 0 } }
													]
												}
											],
											equalities: [[7, 4]],
											lateral: { kind: "none" }
										},
										right: {
											tag: "match",
											occurrences: [
												{
													source: { tag: "closed", pick: 2 },
													columns: [
														{ mode: 0, pick: 3, value: { cls: 13, sp: 1 } },
														{ mode: 1, pick: 5, value: { cls: 1, sp: 1 } },
														{ mode: 8, pick: 0, value: { cls: 0, sp: 2 } },
														{ mode: 5, pick: 3, value: { cls: 10, sp: 3 } },
														{ mode: 2, pick: 2, value: { cls: 15, sp: 3 } },
														{ mode: 9, pick: 1, value: { cls: 6, sp: 1 } }
													]
												},
												{
													source: { tag: "closed", pick: 0 },
													columns: [
														{ mode: 8, pick: 5, value: { cls: 8, sp: 2 } },
														{ mode: 0, pick: 3, value: { cls: 4, sp: 3 } },
														{ mode: 3, pick: 3, value: { cls: 14, sp: 0 } },
														{ mode: 0, pick: 1, value: { cls: 12, sp: 2 } },
														{ mode: 8, pick: 3, value: { cls: 11, sp: 3 } },
														{ mode: 2, pick: 6, value: { cls: 4, sp: 0 } }
													]
												},
												{
													source: { tag: "closed", pick: 1 },
													columns: [
														{ mode: 6, pick: 7, value: { cls: 9, sp: 3 } },
														{ mode: 4, pick: 3, value: { cls: 8, sp: 3 } },
														{ mode: 6, pick: 4, value: { cls: 2, sp: 2 } },
														{ mode: 5, pick: 5, value: { cls: 15, sp: 3 } },
														{ mode: 8, pick: 6, value: { cls: 9, sp: 1 } },
														{ mode: 4, pick: 4, value: { cls: 4, sp: 3 } }
													]
												}
											],
											equalities: [[3, 2]],
											lateral: { kind: "none" }
										},
										picks: [4, 5]
									},
									rotate: 0,
									dirs: [],
									stated: { kind: "none" },
									k: 0,
									param: true,
									lateral: { kind: "none" }
								},
								correlation: [4, 4],
								take: {
									kind: "drawn",
									value: { rotate: 2, dirs: [true, true, false], stated: { kind: "none" }, k: 2 }
								}
							},
							{
								child: {
									tag: "project",
									input: {
										tag: "match",
										occurrences: [
											{
												source: {
													tag: "query",
													query: {
														tag: "match",
														occurrences: [
															{
																source: { tag: "closed", pick: 0 },
																columns: [
																	{ mode: 0, pick: 1, value: { cls: 8, sp: 0 } },
																	{ mode: 3, pick: 7, value: { cls: 11, sp: 1 } },
																	{ mode: 6, pick: 5, value: { cls: 3, sp: 2 } },
																	{ mode: 8, pick: 3, value: { cls: 0, sp: 3 } },
																	{ mode: 4, pick: 4, value: { cls: 1, sp: 1 } },
																	{ mode: 5, pick: 2, value: { cls: 6, sp: 1 } }
																]
															}
														],
														equalities: [],
														lateral: { kind: "none" }
													}
												},
												columns: [
													{ mode: 6, pick: 5, value: { cls: 13, sp: 2 } },
													{ mode: 3, pick: 0, value: { cls: 13, sp: 0 } },
													{ mode: 3, pick: 0, value: { cls: 3, sp: 2 } },
													{ mode: 9, pick: 3, value: { cls: 9, sp: 1 } },
													{ mode: 8, pick: 1, value: { cls: 2, sp: 1 } },
													{ mode: 7, pick: 7, value: { cls: 5, sp: 0 } }
												]
											},
											{
												source: { tag: "relation", pick: 7 },
												columns: [
													{ mode: 3, pick: 1, value: { cls: 3, sp: 0 } },
													{ mode: 8, pick: 7, value: { cls: 7, sp: 0 } },
													{ mode: 3, pick: 6, value: { cls: 1, sp: 1 } },
													{ mode: 8, pick: 6, value: { cls: 9, sp: 0 } },
													{ mode: 5, pick: 7, value: { cls: 10, sp: 0 } },
													{ mode: 3, pick: 7, value: { cls: 3, sp: 3 } }
												]
											}
										],
										equalities: [[6, 2]],
										lateral: { kind: "none" }
									},
									out: [
										{ literal: false, pick: 6, value: { cls: 5, sp: 2 }, term: { kind: "none" } }
									]
								},
								correlation: [3],
								take: {
									kind: "drawn",
									value: { rotate: 1, dirs: [true, false, false], stated: { kind: "none" }, k: 2 }
								}
							}
						]
					},
					{
						child: {
							tag: "intersect",
							left: {
								tag: "semi",
								left: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "relation", pick: 0 },
											columns: [
												{ mode: 8, pick: 3, value: { cls: 10, sp: 3 } },
												{ mode: 2, pick: 7, value: { cls: 15, sp: 0 } },
												{ mode: 2, pick: 7, value: { cls: 0, sp: 1 } },
												{ mode: 0, pick: 2, value: { cls: 6, sp: 3 } },
												{ mode: 6, pick: 3, value: { cls: 11, sp: 0 } },
												{ mode: 2, pick: 2, value: { cls: 1, sp: 1 } }
											]
										},
										{
											source: { tag: "closed", pick: 2 },
											columns: [
												{ mode: 5, pick: 7, value: { cls: 4, sp: 3 } },
												{ mode: 6, pick: 5, value: { cls: 14, sp: 2 } },
												{ mode: 4, pick: 0, value: { cls: 2, sp: 3 } },
												{ mode: 1, pick: 2, value: { cls: 12, sp: 2 } },
												{ mode: 6, pick: 1, value: { cls: 12, sp: 2 } },
												{ mode: 6, pick: 3, value: { cls: 14, sp: 3 } }
											]
										},
										{
											source: { tag: "closed", pick: 1 },
											columns: [
												{ mode: 6, pick: 4, value: { cls: 15, sp: 2 } },
												{ mode: 2, pick: 2, value: { cls: 13, sp: 1 } },
												{ mode: 3, pick: 1, value: { cls: 8, sp: 2 } },
												{ mode: 1, pick: 5, value: { cls: 11, sp: 1 } },
												{ mode: 7, pick: 6, value: { cls: 11, sp: 2 } },
												{ mode: 2, pick: 1, value: { cls: 4, sp: 2 } }
											]
										}
									],
									equalities: [[7, 5]],
									lateral: { kind: "none" }
								},
								right: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "relation", pick: 7 },
											columns: [
												{ mode: 1, pick: 2, value: { cls: 13, sp: 1 } },
												{ mode: 5, pick: 4, value: { cls: 14, sp: 1 } },
												{ mode: 7, pick: 2, value: { cls: 7, sp: 2 } },
												{ mode: 2, pick: 7, value: { cls: 13, sp: 3 } },
												{ mode: 5, pick: 6, value: { cls: 2, sp: 1 } },
												{ mode: 4, pick: 2, value: { cls: 5, sp: 0 } }
											]
										},
										{
											source: { tag: "closed", pick: 3 },
											columns: [
												{ mode: 5, pick: 7, value: { cls: 12, sp: 2 } },
												{ mode: 8, pick: 1, value: { cls: 3, sp: 1 } },
												{ mode: 9, pick: 1, value: { cls: 6, sp: 2 } },
												{ mode: 6, pick: 5, value: { cls: 14, sp: 0 } },
												{ mode: 1, pick: 5, value: { cls: 14, sp: 3 } },
												{ mode: 8, pick: 1, value: { cls: 12, sp: 3 } }
											]
										},
										{
											source: { tag: "relation", pick: 6 },
											columns: [
												{ mode: 1, pick: 0, value: { cls: 2, sp: 0 } },
												{ mode: 2, pick: 0, value: { cls: 5, sp: 1 } },
												{ mode: 8, pick: 1, value: { cls: 2, sp: 2 } },
												{ mode: 6, pick: 2, value: { cls: 8, sp: 3 } },
												{ mode: 4, pick: 2, value: { cls: 8, sp: 0 } },
												{ mode: 2, pick: 3, value: { cls: 2, sp: 0 } }
											]
										}
									],
									equalities: [[2, 0]],
									lateral: { kind: "none" }
								},
								on: [12],
								shared: { kind: "none" }
							},
							right: {
								tag: "take",
								input: {
									tag: "match",
									occurrences: [
										{
											source: { tag: "closed", pick: 3 },
											columns: [
												{ mode: 3, pick: 6, value: { cls: 11, sp: 0 } },
												{ mode: 7, pick: 6, value: { cls: 2, sp: 2 } },
												{ mode: 1, pick: 0, value: { cls: 6, sp: 2 } },
												{ mode: 7, pick: 3, value: { cls: 1, sp: 2 } },
												{ mode: 9, pick: 6, value: { cls: 8, sp: 2 } },
												{ mode: 7, pick: 3, value: { cls: 2, sp: 0 } }
											]
										},
										{
											source: {
												tag: "input",
												columns: [2],
												rows: [
													{
														values: [
															{ cls: 7, sp: 3 },
															{ cls: 11, sp: 2 },
															{ cls: 12, sp: 0 },
															{ cls: 5, sp: 1 },
															{ cls: 6, sp: 2 },
															{ cls: 2, sp: 0 },
															{ cls: 15, sp: 2 },
															{ cls: 10, sp: 3 }
														],
														target: 1
													},
													{
														values: [
															{ cls: 3, sp: 3 },
															{ cls: 8, sp: 2 },
															{ cls: 3, sp: 0 },
															{ cls: 15, sp: 2 },
															{ cls: 10, sp: 0 },
															{ cls: 3, sp: 0 },
															{ cls: 12, sp: 2 },
															{ cls: 0, sp: 3 }
														],
														target: 3
													},
													{
														values: [
															{ cls: 8, sp: 3 },
															{ cls: 11, sp: 0 },
															{ cls: 1, sp: 1 },
															{ cls: 15, sp: 0 },
															{ cls: 5, sp: 3 },
															{ cls: 7, sp: 0 },
															{ cls: 2, sp: 2 },
															{ cls: 5, sp: 1 }
														],
														target: 1
													}
												]
											},
											columns: [
												{ mode: 7, pick: 5, value: { cls: 10, sp: 2 } },
												{ mode: 5, pick: 6, value: { cls: 11, sp: 3 } },
												{ mode: 8, pick: 5, value: { cls: 1, sp: 1 } },
												{ mode: 1, pick: 6, value: { cls: 5, sp: 0 } },
												{ mode: 7, pick: 4, value: { cls: 15, sp: 2 } },
												{ mode: 6, pick: 0, value: { cls: 14, sp: 3 } }
											]
										}
									],
									equalities: [[1, 7]],
									lateral: { kind: "none" }
								},
								rotate: 4,
								dirs: [true, true],
								stated: { kind: "none" },
								k: 1,
								param: true,
								lateral: { kind: "none" }
							},
							picks: [7]
						},
						correlation: [7, 11],
						take: {
							kind: "drawn",
							value: { rotate: 2, dirs: [false, false], stated: { kind: "none" }, k: 0 }
						},
						nested: [
							{
								child: {
									tag: "filter",
									input: {
										tag: "match",
										occurrences: [
											{
												source: { tag: "relation", pick: 6 },
												columns: [
													{ mode: 7, pick: 2, value: { cls: 12, sp: 3 } },
													{ mode: 6, pick: 1, value: { cls: 0, sp: 2 } },
													{ mode: 0, pick: 0, value: { cls: 4, sp: 3 } },
													{ mode: 8, pick: 6, value: { cls: 15, sp: 1 } },
													{ mode: 7, pick: 4, value: { cls: 10, sp: 0 } },
													{ mode: 2, pick: 2, value: { cls: 1, sp: 2 } }
												]
											}
										],
										equalities: [],
										lateral: { kind: "none" }
									},
									pred: {
										tag: "compare",
										column: 5,
										op: 0,
										rhs: { tag: "literal", value: { cls: 12, sp: 1 } }
									}
								},
								correlation: [8, 10],
								take: {
									kind: "drawn",
									value: { rotate: 4, dirs: [false, false], stated: { kind: "none" }, k: 1 }
								}
							},
							{
								child: {
									tag: "group",
									input: {
										tag: "project",
										input: {
											tag: "match",
											occurrences: [
												{
													source: { tag: "relation", pick: 0 },
													columns: [
														{ mode: 8, pick: 7, value: { cls: 13, sp: 1 } },
														{ mode: 6, pick: 0, value: { cls: 12, sp: 0 } },
														{ mode: 9, pick: 7, value: { cls: 9, sp: 0 } },
														{ mode: 7, pick: 3, value: { cls: 7, sp: 1 } },
														{ mode: 7, pick: 7, value: { cls: 5, sp: 2 } },
														{ mode: 1, pick: 5, value: { cls: 9, sp: 3 } }
													]
												},
												{
													source: { tag: "relation", pick: 3 },
													columns: [
														{ mode: 3, pick: 2, value: { cls: 2, sp: 0 } },
														{ mode: 2, pick: 0, value: { cls: 0, sp: 0 } },
														{ mode: 3, pick: 0, value: { cls: 5, sp: 3 } },
														{ mode: 8, pick: 0, value: { cls: 4, sp: 2 } },
														{ mode: 3, pick: 7, value: { cls: 14, sp: 3 } },
														{ mode: 3, pick: 3, value: { cls: 5, sp: 3 } }
													]
												}
											],
											equalities: [],
											lateral: { kind: "none" }
										},
										out: [
											{ literal: true, pick: 5, value: { cls: 6, sp: 3 }, term: { kind: "none" } }
										]
									},
									full: false,
									boundMask: 59,
									keyMask: 58,
									aggs: [{ fn: 1, column: 2 }]
								},
								correlation: [0, 4],
								take: { kind: "none" }
							}
						]
					}
				]
			},
			paramNames: [62433, 28063, 34917, 53247, 65026, 51961, 29314, 50598],
			swarm: {
				filter: 3,
				project: 3,
				semi: 3,
				anti: 3,
				union: 3,
				intersect: 3,
				difference: 3,
				group: 3,
				take: 3,
				closure: 3,
				attach: 3,
				hetero: 3,
				closed: 3,
				input: 3,
				imported: 3,
				joins: 3,
				existentials: 3,
				constants: 3,
				params: 3,
				compute: 3,
				ordered: 3
			},
			data: {
				closed: 3,
				candidateKeys: 3,
				containments: 3,
				mutable: 3,
				pureSets: 3,
				compositeKeys: 3,
				rows: 3
			},
			rewrite: { stated: 3, follow: 3, equate: 3, rooted: 3, regions: 3, groupFilter: 3 },
			soundness: {
				lateral: 3,
				correlated: 3,
				"correlated take": 3,
				shared: 3,
				window: 3,
				approximate: 3
			}
		},
		/**
		 * case 1954 of the search's stream; it reaches R07.closedMembership; R17.elide.atMostOneRow;
		 * R17.elide.disjointArms; R17.elide.retainedPrimaryKey; R17.unionAll; prune.heading.
		 */
		{
			schema: {
				palette: [14],
				closed: [
					{
						pattern: {
							closed: "K",
							slots: [
								{ kind: "hole", was: "Open" },
								{ kind: "live", handle: "Done" },
								{ kind: "live", handle: "Held" },
								{ kind: "live", handle: "Gone" }
							],
							spellings: { plain: 3 }
						},
						payload: []
					}
				],
				relations: [
					{
						columns: [1, 3, 6, 5],
						pkMask: 26,
						pure: true,
						keyMasks: [],
						mutable: false,
						fk: { enabled: false, target: 3, typed: false },
						rangeKey: false
					},
					{
						columns: [2, 7, 5, 5],
						pkMask: 31,
						pure: false,
						keyMasks: [29, 8],
						mutable: false,
						fk: { enabled: false, target: 2, typed: false },
						rangeKey: false
					},
					{
						columns: [3, 7],
						pkMask: 15,
						pure: false,
						keyMasks: [4, 14],
						mutable: true,
						fk: { enabled: true, target: 0, typed: false },
						rangeKey: false
					},
					{
						columns: [5, 3, 3, 4, 7],
						pkMask: 30,
						pure: true,
						keyMasks: [13, 21],
						mutable: false,
						fk: { enabled: true, target: 2, typed: false },
						rangeKey: false
					}
				]
			},
			facts: [
				[
					{
						values: [
							{ cls: 5, sp: 0 },
							{ cls: 9, sp: 1 },
							{ cls: 4, sp: 3 },
							{ cls: 4, sp: 3 },
							{ cls: 7, sp: 3 },
							{ cls: 5, sp: 1 },
							{ cls: 14, sp: 1 },
							{ cls: 0, sp: 1 }
						],
						target: 4
					},
					{
						values: [
							{ cls: 6, sp: 2 },
							{ cls: 1, sp: 0 },
							{ cls: 11, sp: 3 },
							{ cls: 4, sp: 3 },
							{ cls: 4, sp: 3 },
							{ cls: 6, sp: 1 },
							{ cls: 4, sp: 2 },
							{ cls: 2, sp: 2 }
						],
						target: 5
					},
					{
						values: [
							{ cls: 9, sp: 3 },
							{ cls: 11, sp: 2 },
							{ cls: 4, sp: 1 },
							{ cls: 12, sp: 3 },
							{ cls: 6, sp: 3 },
							{ cls: 10, sp: 3 },
							{ cls: 13, sp: 3 },
							{ cls: 5, sp: 1 }
						],
						target: 3
					},
					{
						values: [
							{ cls: 2, sp: 3 },
							{ cls: 9, sp: 2 },
							{ cls: 12, sp: 2 },
							{ cls: 2, sp: 1 },
							{ cls: 0, sp: 0 },
							{ cls: 10, sp: 1 },
							{ cls: 15, sp: 1 },
							{ cls: 11, sp: 2 }
						],
						target: 7
					},
					{
						values: [
							{ cls: 3, sp: 2 },
							{ cls: 7, sp: 0 },
							{ cls: 10, sp: 0 },
							{ cls: 11, sp: 3 },
							{ cls: 8, sp: 3 },
							{ cls: 8, sp: 3 },
							{ cls: 5, sp: 3 },
							{ cls: 9, sp: 3 }
						],
						target: 2
					},
					{
						values: [
							{ cls: 8, sp: 1 },
							{ cls: 11, sp: 0 },
							{ cls: 12, sp: 1 },
							{ cls: 4, sp: 1 },
							{ cls: 10, sp: 1 },
							{ cls: 7, sp: 1 },
							{ cls: 11, sp: 0 },
							{ cls: 6, sp: 1 }
						],
						target: 3
					}
				],
				[
					{
						values: [
							{ cls: 0, sp: 3 },
							{ cls: 4, sp: 0 },
							{ cls: 10, sp: 0 },
							{ cls: 0, sp: 3 },
							{ cls: 6, sp: 0 },
							{ cls: 1, sp: 3 },
							{ cls: 8, sp: 1 },
							{ cls: 1, sp: 0 }
						],
						target: 3
					}
				],
				[
					{
						values: [
							{ cls: 15, sp: 3 },
							{ cls: 0, sp: 0 },
							{ cls: 6, sp: 1 },
							{ cls: 5, sp: 3 },
							{ cls: 3, sp: 3 },
							{ cls: 3, sp: 3 },
							{ cls: 4, sp: 0 },
							{ cls: 0, sp: 2 }
						],
						target: 3
					},
					{
						values: [
							{ cls: 10, sp: 1 },
							{ cls: 8, sp: 3 },
							{ cls: 1, sp: 1 },
							{ cls: 11, sp: 3 },
							{ cls: 7, sp: 2 },
							{ cls: 3, sp: 1 },
							{ cls: 15, sp: 3 },
							{ cls: 2, sp: 0 }
						],
						target: 4
					},
					{
						values: [
							{ cls: 10, sp: 3 },
							{ cls: 8, sp: 2 },
							{ cls: 1, sp: 2 },
							{ cls: 0, sp: 2 },
							{ cls: 11, sp: 0 },
							{ cls: 8, sp: 0 },
							{ cls: 6, sp: 1 },
							{ cls: 1, sp: 1 }
						],
						target: 0
					},
					{
						values: [
							{ cls: 8, sp: 3 },
							{ cls: 3, sp: 3 },
							{ cls: 9, sp: 3 },
							{ cls: 9, sp: 3 },
							{ cls: 14, sp: 0 },
							{ cls: 13, sp: 3 },
							{ cls: 9, sp: 3 },
							{ cls: 4, sp: 1 }
						],
						target: 3
					},
					{
						values: [
							{ cls: 3, sp: 2 },
							{ cls: 1, sp: 3 },
							{ cls: 10, sp: 3 },
							{ cls: 15, sp: 2 },
							{ cls: 8, sp: 2 },
							{ cls: 15, sp: 2 },
							{ cls: 4, sp: 2 },
							{ cls: 9, sp: 0 }
						],
						target: 3
					},
					{
						values: [
							{ cls: 15, sp: 3 },
							{ cls: 12, sp: 1 },
							{ cls: 0, sp: 2 },
							{ cls: 7, sp: 1 },
							{ cls: 6, sp: 1 },
							{ cls: 9, sp: 0 },
							{ cls: 2, sp: 3 },
							{ cls: 1, sp: 3 }
						],
						target: 2
					}
				],
				[
					{
						values: [
							{ cls: 15, sp: 3 },
							{ cls: 1, sp: 2 },
							{ cls: 7, sp: 3 },
							{ cls: 13, sp: 1 },
							{ cls: 6, sp: 2 },
							{ cls: 10, sp: 2 },
							{ cls: 2, sp: 0 },
							{ cls: 15, sp: 3 }
						],
						target: 5
					},
					{
						values: [
							{ cls: 15, sp: 0 },
							{ cls: 0, sp: 0 },
							{ cls: 12, sp: 0 },
							{ cls: 13, sp: 0 },
							{ cls: 3, sp: 3 },
							{ cls: 13, sp: 1 },
							{ cls: 6, sp: 2 },
							{ cls: 1, sp: 2 }
						],
						target: 1
					},
					{
						values: [
							{ cls: 14, sp: 2 },
							{ cls: 6, sp: 0 },
							{ cls: 13, sp: 1 },
							{ cls: 5, sp: 3 },
							{ cls: 0, sp: 0 },
							{ cls: 10, sp: 1 },
							{ cls: 8, sp: 3 },
							{ cls: 11, sp: 0 }
						],
						target: 0
					},
					{
						values: [
							{ cls: 10, sp: 2 },
							{ cls: 6, sp: 2 },
							{ cls: 3, sp: 1 },
							{ cls: 14, sp: 2 },
							{ cls: 14, sp: 3 },
							{ cls: 9, sp: 3 },
							{ cls: 9, sp: 3 },
							{ cls: 9, sp: 2 }
						],
						target: 0
					},
					{
						values: [
							{ cls: 11, sp: 3 },
							{ cls: 8, sp: 3 },
							{ cls: 13, sp: 3 },
							{ cls: 12, sp: 3 },
							{ cls: 4, sp: 0 },
							{ cls: 6, sp: 3 },
							{ cls: 12, sp: 3 },
							{ cls: 4, sp: 2 }
						],
						target: 4
					},
					{
						values: [
							{ cls: 13, sp: 2 },
							{ cls: 2, sp: 3 },
							{ cls: 11, sp: 2 },
							{ cls: 2, sp: 1 },
							{ cls: 9, sp: 0 },
							{ cls: 0, sp: 0 },
							{ cls: 3, sp: 1 },
							{ cls: 1, sp: 1 }
						],
						target: 0
					}
				]
			],
			root: {
				tag: "plain",
				body: {
					tag: "closure",
					edge: {
						tag: "filter",
						input: {
							tag: "union",
							arms: [
								{
									tag: "match",
									occurrences: [
										{
											source: { tag: "relation", pick: 5 },
											columns: [
												{ mode: 8, pick: 0, value: { cls: 1, sp: 1 } },
												{ mode: 2, pick: 2, value: { cls: 13, sp: 2 } },
												{ mode: 9, pick: 4, value: { cls: 14, sp: 1 } },
												{ mode: 8, pick: 6, value: { cls: 8, sp: 1 } },
												{ mode: 1, pick: 6, value: { cls: 9, sp: 2 } },
												{ mode: 6, pick: 6, value: { cls: 12, sp: 0 } }
											]
										},
										{
											source: { tag: "closed", pick: 3 },
											columns: [
												{ mode: 5, pick: 4, value: { cls: 3, sp: 3 } },
												{ mode: 6, pick: 0, value: { cls: 11, sp: 3 } },
												{ mode: 7, pick: 1, value: { cls: 15, sp: 1 } },
												{ mode: 1, pick: 7, value: { cls: 0, sp: 0 } },
												{ mode: 2, pick: 1, value: { cls: 3, sp: 1 } },
												{ mode: 6, pick: 2, value: { cls: 5, sp: 1 } }
											]
										}
									],
									equalities: [[1, 0]],
									lateral: { kind: "none" }
								},
								{
									tag: "match",
									occurrences: [
										{
											source: { tag: "relation", pick: 5 },
											columns: [
												{ mode: 1, pick: 0, value: { cls: 1, sp: 2 } },
												{ mode: 9, pick: 6, value: { cls: 12, sp: 0 } },
												{ mode: 4, pick: 0, value: { cls: 0, sp: 2 } },
												{ mode: 8, pick: 3, value: { cls: 0, sp: 3 } },
												{ mode: 4, pick: 5, value: { cls: 6, sp: 2 } },
												{ mode: 0, pick: 2, value: { cls: 6, sp: 1 } }
											]
										}
									],
									equalities: [],
									lateral: { kind: "none" }
								}
							],
							width: 2,
							picks: [1, 3, 3, 5],
							tagged: true
						},
						pred: {
							tag: "compare",
							column: 4,
							op: 2,
							rhs: { tag: "literal", value: { cls: 5, sp: 1 } }
						}
					},
					pair: 14,
					acyclic: true,
					root: { kind: "none" }
				},
				order: {
					kind: "drawn",
					value: { rotate: 5, dirs: [false, true, true], stated: { kind: "none" } }
				}
			},
			paramNames: [25960, 4789, 25422, 4323, 48552, 29160, 6098, 20263],
			swarm: {
				filter: 3,
				project: 3,
				semi: 3,
				anti: 3,
				union: 3,
				intersect: 3,
				difference: 3,
				group: 3,
				take: 3,
				closure: 3,
				attach: 3,
				hetero: 3,
				closed: 3,
				input: 3,
				imported: 3,
				joins: 3,
				existentials: 3,
				constants: 3,
				params: 3,
				compute: 3,
				ordered: 3
			},
			data: {
				closed: 3,
				candidateKeys: 3,
				containments: 3,
				mutable: 3,
				pureSets: 3,
				compositeKeys: 3,
				rows: 3
			},
			rewrite: { stated: 3, follow: 3, equate: 3, rooted: 3, regions: 3, groupFilter: 3 },
			soundness: {
				lateral: 3,
				correlated: 3,
				"correlated take": 3,
				shared: 3,
				window: 3,
				approximate: 3
			}
		},
		/**
		 * case 67 of the search's stream; it reaches R02.existence; R02.semiJoin; R17.elide.retainedPrimaryKey;
		 * R17.placement; propagate.restrict.
		 */
		{
			schema: {
				palette: [0, 5],
				closed: [
					{
						pattern: {
							closed: "K",
							slots: [
								{ kind: "live", handle: "Open" },
								{ kind: "live", handle: "Done" },
								{ kind: "live", handle: "Held" }
							],
							spellings: { plain: 3 }
						},
						payload: [
							{
								type: 14,
								values: [
									{ cls: 10, sp: 3 },
									{ cls: 9, sp: 2 },
									{ cls: 10, sp: 2 }
								]
							}
						]
					}
				],
				relations: [
					{
						columns: [7, 5, 1, 0, 6],
						pkMask: 22,
						pure: true,
						keyMasks: [14],
						mutable: false,
						fk: { enabled: true, target: 2, typed: false },
						rangeKey: false
					},
					{
						columns: [5, 7, 5, 0],
						pkMask: 13,
						pure: true,
						keyMasks: [],
						mutable: false,
						fk: { enabled: true, target: 1, typed: false },
						rangeKey: false
					},
					{
						columns: [1, 1, 7, 1, 7],
						pkMask: 17,
						pure: false,
						keyMasks: [20, 28],
						mutable: true,
						fk: { enabled: false, target: 0, typed: false },
						rangeKey: false
					},
					{
						columns: [6],
						pkMask: 7,
						pure: false,
						keyMasks: [31],
						mutable: false,
						fk: { enabled: false, target: 1, typed: false },
						rangeKey: false
					}
				]
			},
			facts: [
				[
					{
						values: [
							{ cls: 14, sp: 3 },
							{ cls: 7, sp: 0 },
							{ cls: 6, sp: 3 },
							{ cls: 11, sp: 3 },
							{ cls: 5, sp: 2 },
							{ cls: 0, sp: 0 },
							{ cls: 13, sp: 0 },
							{ cls: 6, sp: 3 }
						],
						target: 3
					}
				],
				[
					{
						values: [
							{ cls: 13, sp: 2 },
							{ cls: 12, sp: 3 },
							{ cls: 0, sp: 3 },
							{ cls: 7, sp: 1 },
							{ cls: 3, sp: 0 },
							{ cls: 4, sp: 0 },
							{ cls: 11, sp: 3 },
							{ cls: 4, sp: 0 }
						],
						target: 5
					},
					{
						values: [
							{ cls: 9, sp: 1 },
							{ cls: 7, sp: 1 },
							{ cls: 0, sp: 3 },
							{ cls: 9, sp: 2 },
							{ cls: 13, sp: 1 },
							{ cls: 2, sp: 0 },
							{ cls: 3, sp: 0 },
							{ cls: 15, sp: 1 }
						],
						target: 4
					}
				],
				[
					{
						values: [
							{ cls: 10, sp: 3 },
							{ cls: 2, sp: 3 },
							{ cls: 1, sp: 2 },
							{ cls: 7, sp: 1 },
							{ cls: 2, sp: 3 },
							{ cls: 3, sp: 3 },
							{ cls: 12, sp: 1 },
							{ cls: 5, sp: 1 }
						],
						target: 2
					},
					{
						values: [
							{ cls: 12, sp: 2 },
							{ cls: 15, sp: 3 },
							{ cls: 11, sp: 3 },
							{ cls: 1, sp: 0 },
							{ cls: 3, sp: 1 },
							{ cls: 11, sp: 0 },
							{ cls: 10, sp: 1 },
							{ cls: 7, sp: 3 }
						],
						target: 7
					},
					{
						values: [
							{ cls: 4, sp: 3 },
							{ cls: 5, sp: 1 },
							{ cls: 0, sp: 0 },
							{ cls: 13, sp: 3 },
							{ cls: 6, sp: 1 },
							{ cls: 4, sp: 1 },
							{ cls: 15, sp: 3 },
							{ cls: 0, sp: 0 }
						],
						target: 3
					}
				],
				[]
			],
			root: {
				tag: "plain",
				body: {
					tag: "filter",
					input: {
						tag: "match",
						occurrences: [
							{
								source: { tag: "relation", pick: 5 },
								columns: [
									{ mode: 2, pick: 6, value: { cls: 11, sp: 1 } },
									{ mode: 7, pick: 5, value: { cls: 11, sp: 0 } },
									{ mode: 6, pick: 4, value: { cls: 9, sp: 3 } },
									{ mode: 7, pick: 2, value: { cls: 5, sp: 3 } },
									{ mode: 0, pick: 1, value: { cls: 6, sp: 2 } },
									{ mode: 6, pick: 0, value: { cls: 1, sp: 0 } }
								]
							},
							{
								source: { tag: "relation", pick: 3 },
								columns: [
									{ mode: 7, pick: 0, value: { cls: 11, sp: 2 } },
									{ mode: 1, pick: 2, value: { cls: 0, sp: 1 } },
									{ mode: 8, pick: 1, value: { cls: 5, sp: 0 } },
									{ mode: 6, pick: 5, value: { cls: 11, sp: 3 } },
									{ mode: 6, pick: 0, value: { cls: 8, sp: 0 } },
									{ mode: 7, pick: 5, value: { cls: 14, sp: 0 } }
								]
							}
						],
						equalities: [],
						lateral: { kind: "none" }
					},
					pred: {
						tag: "compare",
						column: 6,
						op: 0,
						rhs: { tag: "param", value: { cls: 7, sp: 1 } }
					}
				},
				order: { kind: "none" }
			},
			paramNames: [65533, 3432, 65033, 55438, 63470, 55023, 51522, 22888],
			swarm: {
				filter: 3,
				project: 3,
				semi: 3,
				anti: 3,
				union: 3,
				intersect: 3,
				difference: 3,
				group: 3,
				take: 3,
				closure: 3,
				attach: 3,
				hetero: 3,
				closed: 3,
				input: 3,
				imported: 3,
				joins: 3,
				existentials: 3,
				constants: 3,
				params: 3,
				compute: 3,
				ordered: 3
			},
			data: {
				closed: 3,
				candidateKeys: 3,
				containments: 3,
				mutable: 3,
				pureSets: 3,
				compositeKeys: 3,
				rows: 3
			},
			rewrite: { stated: 3, follow: 3, equate: 3, rooted: 3, regions: 3, groupFilter: 3 },
			soundness: {
				lateral: 3,
				correlated: 3,
				"correlated take": 3,
				shared: 3,
				window: 3,
				approximate: 3
			}
		},
		/**
		 * case 1982 of the search's stream; it reaches R02.existence; R02.semiJoin; R17.elide.atMostOneRow;
		 * R17.elide.combinedJoinKeys; R17.elide.retainedPrimaryKey; cte.materialized; propagate.restrict;
		 * propagate.substitute; prune.heading; simplify.mergeProjections.
		 */
		{
			schema: {
				palette: [5, 1],
				closed: [
					{
						pattern: {
							closed: "K",
							slots: [
								{ kind: "hole", was: "Open" },
								{ kind: "live", handle: "Done" },
								{ kind: "hole", was: "Held" }
							],
							spellings: { plain: 3 }
						},
						payload: [
							{
								type: 10,
								values: [
									{ cls: 2, sp: 3 },
									{ cls: 10, sp: 2 },
									{ cls: 3, sp: 3 }
								]
							},
							{
								type: 2,
								values: [
									{ cls: 1, sp: 0 },
									{ cls: 15, sp: 0 },
									{ cls: 14, sp: 3 }
								]
							}
						]
					}
				],
				relations: [
					{
						columns: [0, 3, 0, 1],
						pkMask: 13,
						pure: false,
						keyMasks: [17, 28],
						mutable: true,
						fk: { enabled: true, target: 3, typed: false },
						rangeKey: false
					}
				]
			},
			facts: [
				[],
				[
					{
						values: [
							{ cls: 11, sp: 1 },
							{ cls: 6, sp: 0 },
							{ cls: 6, sp: 1 },
							{ cls: 12, sp: 1 },
							{ cls: 15, sp: 1 },
							{ cls: 1, sp: 2 },
							{ cls: 15, sp: 0 },
							{ cls: 7, sp: 0 }
						],
						target: 6
					},
					{
						values: [
							{ cls: 1, sp: 3 },
							{ cls: 13, sp: 0 },
							{ cls: 11, sp: 2 },
							{ cls: 15, sp: 1 },
							{ cls: 1, sp: 1 },
							{ cls: 3, sp: 1 },
							{ cls: 2, sp: 0 },
							{ cls: 5, sp: 3 }
						],
						target: 0
					},
					{
						values: [
							{ cls: 11, sp: 2 },
							{ cls: 8, sp: 3 },
							{ cls: 14, sp: 0 },
							{ cls: 2, sp: 0 },
							{ cls: 9, sp: 1 },
							{ cls: 8, sp: 3 },
							{ cls: 4, sp: 0 },
							{ cls: 12, sp: 3 }
						],
						target: 4
					},
					{
						values: [
							{ cls: 11, sp: 1 },
							{ cls: 2, sp: 2 },
							{ cls: 14, sp: 2 },
							{ cls: 12, sp: 3 },
							{ cls: 0, sp: 3 },
							{ cls: 15, sp: 3 },
							{ cls: 12, sp: 1 },
							{ cls: 11, sp: 3 }
						],
						target: 4
					}
				],
				[],
				[
					{
						values: [
							{ cls: 12, sp: 1 },
							{ cls: 9, sp: 0 },
							{ cls: 1, sp: 0 },
							{ cls: 1, sp: 1 },
							{ cls: 3, sp: 0 },
							{ cls: 10, sp: 3 },
							{ cls: 15, sp: 0 },
							{ cls: 4, sp: 3 }
						],
						target: 2
					}
				]
			],
			root: {
				tag: "plain",
				body: {
					tag: "filter",
					input: {
						tag: "project",
						input: {
							tag: "project",
							input: {
								tag: "match",
								occurrences: [
									{
										source: { tag: "closed", pick: 2 },
										columns: [
											{ mode: 4, pick: 3, value: { cls: 2, sp: 2 } },
											{ mode: 3, pick: 3, value: { cls: 11, sp: 1 } },
											{ mode: 7, pick: 2, value: { cls: 1, sp: 2 } },
											{ mode: 2, pick: 4, value: { cls: 8, sp: 3 } },
											{ mode: 9, pick: 0, value: { cls: 8, sp: 2 } },
											{ mode: 2, pick: 5, value: { cls: 7, sp: 3 } }
										]
									},
									{
										source: { tag: "closed", pick: 3 },
										columns: [
											{ mode: 8, pick: 2, value: { cls: 2, sp: 3 } },
											{ mode: 6, pick: 4, value: { cls: 12, sp: 1 } },
											{ mode: 4, pick: 0, value: { cls: 12, sp: 3 } },
											{ mode: 3, pick: 1, value: { cls: 0, sp: 0 } },
											{ mode: 6, pick: 1, value: { cls: 13, sp: 2 } },
											{ mode: 0, pick: 1, value: { cls: 13, sp: 2 } }
										]
									},
									{
										source: { tag: "relation", pick: 0 },
										columns: [
											{ mode: 0, pick: 1, value: { cls: 11, sp: 0 } },
											{ mode: 0, pick: 6, value: { cls: 10, sp: 2 } },
											{ mode: 1, pick: 5, value: { cls: 5, sp: 2 } },
											{ mode: 0, pick: 2, value: { cls: 9, sp: 1 } },
											{ mode: 8, pick: 1, value: { cls: 1, sp: 2 } },
											{ mode: 6, pick: 0, value: { cls: 6, sp: 1 } }
										]
									}
								],
								equalities: [],
								lateral: { kind: "none" }
							},
							out: [
								{ literal: false, pick: 3, value: { cls: 11, sp: 2 }, term: { kind: "none" } },
								{ literal: false, pick: 5, value: { cls: 7, sp: 0 }, term: { kind: "none" } }
							]
						},
						out: [{ literal: false, pick: 0, value: { cls: 10, sp: 0 }, term: { kind: "none" } }]
					},
					pred: {
						tag: "compare",
						column: 4,
						op: 0,
						rhs: { tag: "param", value: { cls: 13, sp: 1 } }
					}
				},
				order: {
					kind: "drawn",
					value: { rotate: 6, dirs: [true, true, true, false], stated: { kind: "none" } }
				}
			},
			paramNames: [9672, 26925, 28683, 55687, 58498, 11567, 8589, 7272],
			swarm: {
				filter: 3,
				project: 3,
				semi: 3,
				anti: 3,
				union: 3,
				intersect: 3,
				difference: 3,
				group: 3,
				take: 3,
				closure: 3,
				attach: 3,
				hetero: 3,
				closed: 3,
				input: 3,
				imported: 3,
				joins: 3,
				existentials: 3,
				constants: 3,
				params: 3,
				compute: 3,
				ordered: 3
			},
			data: {
				closed: 3,
				candidateKeys: 3,
				containments: 3,
				mutable: 3,
				pureSets: 3,
				compositeKeys: 3,
				rows: 3
			},
			rewrite: { stated: 3, follow: 3, equate: 3, rooted: 3, regions: 3, groupFilter: 3 },
			soundness: {
				lateral: 3,
				correlated: 3,
				"correlated take": 3,
				shared: 3,
				window: 3,
				approximate: 3
			}
		}
	],
	situations: {
		/** R03.containedEquality: case 3218 of the search's stream, the shortest reaching it. */
		"R03.containedEquality": 0,
		/** R17.elide.disjointArms: case 1954 of the search's stream, the shortest reaching it. */
		"R17.elide.disjointArms": 1,
		/** propagate.restrict: case 67 of the search's stream, the shortest reaching it. */
		"propagate.restrict": 2,
		/** propagate.substitute: case 1982 of the search's stream, the shortest reaching it. */
		"propagate.substitute": 3
	}
}
