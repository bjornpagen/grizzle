/**
 * What a change member's statements read and write, as the borrow rules read them (program/isolation/extract.ts
 * memberFacts): every read with its mode, the fields it is bound at and what binds them; and every write with what the
 * rows it makes are joined with.
 *
 * Each case draws a member of one to three statements over W, R and S, stored relations of fields id, a and b whose
 * tables also hold a column no field is (a law column), and X, a table no relation names: a SELECT; an INSERT with ON
 * CONFLICT DO NOTHING, DO SELECT or DO UPDATE over drawn conflict columns, or ON CONSTRAINT, its source a query, a VALUES row, or one of the statement's query CTEs alone, an UPDATE, a DELETE, or a MERGE of up to
 * three WHEN clauses; with
 * statement CTEs that read or write, the reading ones read where a source names them; or a statement no member sends. Each query is a core or a UNION, EXCEPT or INTERSECT of cores. A core reads tables,
 * CTEs, a writing CTE's RETURNING, relation inputs' arrays, VALUES, a function's rows, the session's context,
 * derived tables, among them ones of the context's fact alone or beside VALUES, and a probe of a table at a key, a group
 * or a group's last row, joined in one chain or crosswise,
 * under a WHERE
 * and ON conjuncts that equate a table's columns with a placeholder, an own source's column of its core or an enclosing
 * one, another table's column, a literal or a cast placeholder; it filters by EXISTS, NOT EXISTS, NOT and calls of
 * schema functions, nested; it counts by GROUP BY, HAVING, count(*), an aggregate call, ordered-set ones among
 * them, an aggregate inside COALESCE, or a window call; and it projects a scalar subquery, an ARRAY or an EXISTS.
 *
 * Oracle: the extractor's specification restated over the drawn shape, never over the built statements.
 * - A read's polarity: NOT flips it, an EXCEPT arm after the first flips it, EXISTS keeps it and NOT EXISTS flips it
 *   in a condition, and in a value either is either way, `both`. Counted beneath a counting core (a GROUP BY, a
 *   HAVING, a call over many rows, an aggregate's or a window's), a scalar subquery and an ARRAY, but a count(*) of the
 *   statement's own output (a core at its top, positive, feeding no write), the number of the rows the host reads,
 *   which counts nothing. Probe on the table sources of an EXISTS's own cores alone.
 * - A read's mode: arbiter for a probe of a relation its statement writes, an ON CONFLICT, and a MERGE's NOT MATCHED
 *   where it writes; else negated where not positive; else counted where counted; else positive. A probe reads its
 *   table bound by its own equalities, alone; a probe is a row source of its core.
 * - A table no relation names is `?"schema"."name"`, a schema function
 *   the names do not clear `?function:"schema"."name"`, negated, and a statement no member sends `?statement:<kind>`, each object named as SQL quotes it, which no two names share.
 * - A table's group is the fields of its columns its core's conditions (its WHERE and every ON of its FROM; a MERGE's
 *   ON and its clause's condition as the clause reads it; and, where an EXISTS conjunct's or a derived table's query
 *   is one core that neither groups nor aggregates, that core's conditions, which the row it finds or yields holds, an
 *   EXISTS's after the WHERE's tables' equalities, a derived table's after the ONs') join, through any chain of their
 *   equalities, in one class with a placeholder or a column of an own source in scope, its core's, an enclosing
 *   core's or such a core's (a non-LATERAL derived table and a CTE see none of their reader's), a value the call holds
 *   once before one per row, else with another table's column of its core or of such a core, the field of the row that
 *   table's read finds (none where that column is no field), or the value that read's own conditions bind the field to
 *   where the call holds it by itself; each class
 *   anchored at its first such value in the conditions' order, before its first such column; a column no field is, a
 *   law column and every column of a table no relation names, bound by its identifier, by every read, an arbitration or
 *   not; sorted; its binding is what binds each (facts.ts bindingText; a stored row's field by the relation of the read
 *   that finds it, a UNION's arms' values the call holds by itself each once, an EXCEPT's its first arm's, an
 *   INTERSECT's any arm's, a value the call holds before a stored row's field), one group for the call where each but
 *   the stored rows' is a placeholder, the context's claim or a derived table of one row of it (one core over such
 *   sources alone, filtering, counting and projecting nothing beyond its column), else one per row. A column an own
 *   source's query carries from a table its cores read binds that table's row's field, a derived table's and a query
 *   CTE's alike, a CTE's through the reader's use of it (Binding `stored` `uses`). An ON CONFLICT's group is its
 *   conflict columns', each bound to EXCLUDED's; an INSERT of no ON CONFLICT is an arbitration of every column it
 *   writes, each bound to what its row carries there. A table read through a derived table that only renames its
 *   columns (each named as the table's, each the rotation's other) is keyed so by the conditions of the core that reads
 *   it, through the renaming, the derived table an outside table's value; one that also takes a LIMIT is keyed by none
 *   of them, read as its own query's, the derived table the call's own rows, so its own equalities equate it with no
 *   other table.
 * - A query CTE is read where a source names it, with that source's polarity, count and writes; a writing CTE runs
 *   once, and a source naming it reads its RETURNING, the call's own rows, which are no read and no row source.
 * - A write's `joined` is clauses one alternative of each of which finds a row for every row it makes, as one
 *   conjunction states them: each positive read feeding it a clause of its own where every such row comes through it,
 *   its source's, an UPDATE's and a DELETE's target and FROM, a MERGE's source and every target read (a DO UPDATE
 *   writes its table twice from them); a UNION's arms, each row one arm's, a clause for each choice of a clause of each
 *   arm, kept where its alternatives read one relation, none where an arm is joined with nothing; an EXCEPT's later
 *   arms and an INTERSECT's under a negation joined with nothing. A negated core's rows are a universal's, made where
 *   one of its conditions fails for each, each condition an arm of it: an equality, a probe's, a stacked table's own
 *   and a HAVING joining nothing, a filter what it joins; a derived table's, a CTE's and an EXCEPT's first arm's cores
 *   share the closure of the core reading them, each later arm an arm of it; its clauses are its arms' as a UNION's
 *   are, a clause of none dropped.
 * - Every flip of polarity and every count opens a probe gating the writes its place feeds, judged by a grouped core's
 *   own rows where that core opens it, else by the core it stands in. A core's row sources are its sources in FROM
 *   order, an UPDATE's or a DELETE's target first: a table's read, a probe's, a renaming projection's read, a LIMIT's
 *   or a stacked projection's core, a derived table's or a CTE's query by its one core or a UNION's arms; none for an
 *   INTERSECT, an EXCEPT or another source, and none at all for a core counting with no GROUP BY.
 * Reads are compared as multisets, the arbitrations after every other read, writes by what their rows are joined
 * with, each read by its key, and probes by the writes they gate and their core's row sources, each read marked where
 * it stands beneath other probes than the probe's chain. Each statement's facts are compared through their expansion
 * (test/support/expanded.ts): the extractor walks each query CTE once per arrival, an instance its sources use, and the
 * expansion reads each instance again at each use, which is what the specification above restates. The instances walk
 * one query for each query CTE a source reads, and the instances of one query read alike, their modes apart
 * (CteFacts.query).
 *
 * Planted in a scratch copy of the extractor, each of these fails the search: NOT EXISTS read as positive, an
 * aggregate's scan read as positive, a probe of the written relation read as negated, a table no relation names dropped
 * instead of named, a projection's renaming dropped, a derived table's conditions stopped at one level, placeholders'
 * declared names dropped, an ON CONFLICT's parameters dropped, probes never opened, every counting core's probe judged
 * by its own rows, grouped or not, a UNION passing no rows, a UNION through one arm alone, an INTERSECT or an EXCEPT as
 * a UNION, an ungrouped aggregate's sources as its row sources, an expression's subquery as a row source of the core it
 * stands in, a derived table's or a CTE's rows as no row source; a probe as no row source, and a probe's equalities
 * dropped.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import { expanded } from "#test/support/expanded.ts"
import {
	type Alternative,
	buildStatement,
	caseGen,
	cteStoredGen,
	type Expected,
	expected,
	expectedOf,
	gotRows,
	NAMES,
	probeRows,
	proposedTwiceGen,
	readKey,
	type Shape,
	slotFill,
	sortedKeys,
	twoCtesGen,
	unionArmsGen,
	universalGen,
	writeKey
} from "#test/unit/program/isolation/extract.fixtures.ts"

/** A change member's facts name every read by its mode, its own, its group and its binding, and every write by what the rows it makes are joined with, as the specification restated over the drawn statements says. Its budget is its suite's before it was a property (test/unit/program/isolation/extract.test.ts at 4ca3036a): 500 runs and 500 steered cases. */
export const aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays =
	property.explore(
		steeredAt(caseGen, {
			"a group bound by the row a query CTE's read finds": cteStoredGen,
			"a clause of a UNION's arms": unionArmsGen,
			"a universal's read joined": universalGen,
			"two query CTEs one statement reads": twoCtesGen,
			"one query CTE read by sites feeding different writes": proposedTwiceGen
		}),
		{
			needs: {},
			budget: { floor: 125, steered: 500 },
			situations: [
				"a positive read",
				"a negated read",
				"a counted read",
				"a probe read",
				"an arbiter read",
				"a read either way",
				"a read no relation names",
				"a group bound by a placeholder",
				"a group bound by an own column",
				"a group bound by an enclosing core's column",
				"a law column bound by a read that arbitrates nothing",
				"a write's positive reads",
				"a clause of a UNION's arms",
				"a universal's read joined",
				"a MERGE",
				"a MERGE's NOT MATCHED arbiter",
				"a CTE read where it is named",
				"two query CTEs one statement reads",
				"one query CTE read by sites feeding different writes",
				"a CTE's write",
				"an EXCEPT arm",
				"NOT flipped back",
				"an aggregate inside COALESCE",
				"a HAVING",
				"an ordered-set aggregate",
				"a window call",
				"a function that may read tables",
				"an ON CONFLICT arbiter over its conflict columns",
				"a DO UPDATE",
				"a target bound by its WHERE",
				"a statement no member sends",
				"a projection keyed by the conditions of the core that reads it",
				"a projection outside conditions do not key",
				"an ON CONFLICT bound by the parameters its row carries",
				"a group keyed through two derived tables",
				"a grouped count judged by its own rows",
				"an ungrouped count judged by the core its value lands in",
				"an output's count of its own rows",
				"a probed core reading a one-core derived table or CTE",
				"a probed core reading a UNION",
				"a probed core reading an INTERSECT or an EXCEPT",
				"a probed core reading an aggregate with no GROUP BY",
				"a probed core reading a probe",
				"a probe at a key",
				"a probe at a group",
				"a writing CTE's RETURNING read as the call's own rows",
				"an INSERT proposing a query CTE alone",
				"a probe at a group's last row",
				"a group bound by the context's fact",
				"a group bound by a derived table of the context's fact, one value",
				"a group bound by a derived table of the context's fact and VALUES, one per row",
				"a group bound by a column its own source's query fixes",
				"a group bound by the row another table's read finds",
				"a group bound by the row a query CTE's read finds"
			] satisfies ReadonlyArray<Reached<Shape>>,
			check: (_2, k: Case<Shape>) => (c) =>
				Effect.sync(() => {
					const facts = memberFacts(
						"member",
						Arr.map(c.statements, buildStatement),
						NAMES,
						(_, n) => slotFill(n)
					)
					assert.equal(
						facts.statements.length,
						c.statements.length,
						"one statement's facts per statement"
					)
					Arr.forEach(c.statements, (spec, i) => {
						const shared = Arr.getUnsafe(facts.statements, i)
						const got = expanded(shared)
						/** A flat read as the comparison reads it, among the reads of the body it stands in. */
						const gotOf = (at: number): Expected => {
							const origin = Arr.getUnsafe(got.origins, at)
							const body =
								origin.cte === "statement" ? shared : Arr.getUnsafe(shared.ctes, origin.cte)
							return expectedOf(Arr.getUnsafe(body.reads, origin.read), body, shared)
						}
						const gotReads = Arr.map(got.reads, (_, at) => gotOf(at))
						const x = expected(spec)
						/** What every row each write makes is joined with, as the specification restates it (Expect joinedOf). */
						const joined = Arr.map(x.writes, (_, at) => x.joinedOf(at))
						assert.equal(
							new Set(Arr.map(shared.ctes, (cte) => cte.query)).size,
							x.ctes.size,
							`statement ${i}'s instances walk one query for each query CTE a source reads`
						)
						const shapes = new Map<number, string>()
						for (const cte of shared.ctes) {
							const shape = Arr.join(
								Arr.map(cte.reads, (r) =>
									readKey({ ...expectedOf(r, cte, shared), mode: "positive" })
								),
								";"
							)
							assert.equal(
								shapes.get(cte.query) ?? shape,
								shape,
								`statement ${i}'s instances of one query read alike`
							)
							shapes.set(cte.query, shape)
						}
						for (const shape of x.shapes) {
							k.note(shape)
						}
						assert.deepEqual(
							sortedKeys(gotReads),
							sortedKeys([...x.reads, ...x.tail]),
							`statement ${i}'s reads`
						)
						assert.deepEqual(
							sortedKeys(Arr.takeRight(gotReads, x.tail.length)),
							sortedKeys(x.tail),
							`statement ${i}'s ON CONFLICT arbitrations follow every other read`
						)
						assertThat(
							Arr.map(got.reads, (r, at) => `${readKey(gotOf(at))}|${r.base}|${r.probes.length}`),
							multisetOf([...x.based, ...Arr.map(x.tail, (r) => `${readKey(r)}|arbiter|0`)]),
							`statement ${i}'s reads' base modes and the probes above them`
						)
						const gateKey = (
							gates: ReadonlyArray<number>,
							writes: ReadonlyArray<{ readonly relation: string; readonly op: string }>
						): string =>
							Arr.join(
								Arr.sort(
									Arr.map(gates, (g) => {
										const w = Arr.getUnsafe(writes, g)
										return `${w.relation}|${w.op}`
									}),
									Order.String
								),
								","
							)
						const gotCores = Arr.map(got.cores, (sources) => gotRows(got.reads, gotOf, sources))
						assertThat(
							Arr.map(
								got.probes,
								(p) =>
									`${gateKey(p.gates, got.writes)}|${probeRows(gotCores, p.core === "top" ? undefined : p.core, p.chain)}`
							),
							multisetOf(
								Arr.map(
									x.probes,
									(p) => `${gateKey(p.gates, x.writes)}|${probeRows(x.cores, p.core, p.chain)}`
								)
							),
							`statement ${i}'s probes, each by the writes it gates and the row sources of its core`
						)
						const gotWrites = Arr.map(got.writes, (w) =>
							writeKey(
								w.relation,
								w.op,
								Arr.map(w.joined, (clause) =>
									Arr.map(clause, (j): Alternative => {
										if (j.kind === "carrier") {
											return { key: `carrier ${j.carrier}`, relation: `carrier ${j.carrier}` }
										}
										const body =
											j.at.cte === "statement" ? shared : Arr.getUnsafe(shared.ctes, j.at.cte)
										const read = Arr.getUnsafe(body.reads, j.at.read)
										assert.equal(
											read.mode,
											"positive",
											`statement ${i}'s write of ${w.relation} is joined with a positive read`
										)
										const e = expectedOf(read, body, shared)
										return { key: readKey(e), relation: e.relation }
									})
								)
							)
						)
						const wantWrites = Arr.map(x.writes, (w, at) =>
							writeKey(w.relation, w.op, Arr.getUnsafe(joined, at))
						)
						assertThat(gotWrites, multisetOf(wantWrites), `statement ${i}'s writes`)
						if (Arr.some(joined, Arr.isReadonlyArrayNonEmpty)) {
							k.note("a write's positive reads")
						}
					})
				}),
			oracle: {
				kind: "specification",
				name: "the extractor's specification restated over the drawn statements: each read's mode from its place, its group and binding from its conditions, what each write's rows are joined with"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.1.0.3.1.1.4.0.0.0.0.0.1.4.0.3.1.3.0.2.0.0.3.0.1.2.0.0.0.0.0.0.3.0.0.3.0.0.1.0.0.0.0.1.0.2.0.0.2.0.1.3.1.0.0.0.2.0.0.0.0.0.0.0.2.0.1.0.0.2.0.0.0.3.0.0.0.0.0.0.0.0.0.1.0.2.0.4.2.0.1.3.1.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.2.1.0.0.0.0.0.0.0.0.2.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
					),
					reason:
						"A scalar subquery's direct read of W at c_id equal to an enclosing derived table's v, a UNION of the constant 1 and a GROUP BY's c_a of a read of W at c_id = $1, and to a stacked read's c_b: the class holds the stacked row's b and that UNION, neither of which the call holds, and the read was bound to the UNION alone, its anchor the stacked row's b dropped (rotating seed 0xa3ef393c, case 455, at 8f926915, red since ee2e934a)",
					since: "2026-12-11"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.0.0.0.1.2.1.0.0.0.0.0.0.0.0.3.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0"
					),
					reason:
						"INSERT INTO W from a UNION of a plain core over W, whose column is the constant 1, and a GROUP BY core over three W reads, whose column is the first's c_a: the arbitration binds id to the union of the constant and that row's field, which the model bound to the proposed c_id where an arm is a stored row's (rotating seed 0xf02a9ded, case 37, at 0a6e28ed)",
					since: "2026-12-01"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.3.0.1.2.1.1.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0"
					),
					reason:
						"MERGE INTO W USING a UNION of an own arrays core and a GROUP BY core over three W reads, WHEN MATCHED UPDATE: the positive read of W binds id to the union of the constant 1 and a stored row's field, which takes no value of the call, so the read's call group binds none, where seals.ts callGroup kept every binding but a stored one's and counted a group per own row (rotating seed 0x524a86ae, case 175, at 7a78eafc)",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.0.0.0.0.1.1.0.0.1.0.0.0.3.0.0.0.2.0.1.3.1.0.0.0.0.0.0.0.2.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0"
					),
					reason:
						"INSERT INTO W (c_id) of a GROUP BY core over an input's arrays, filtered by EXISTS over a stacked W whose c_a equals the arrays' column: the EXISTS's rows carried that column itself up into the core's column, one value per row of its own, so the INSERT proposed c_id at it, its arbitration bound there and the EXISTS's probe of W at c_id = $1, disagreeing with the proposal, read as counted; an enclosing own column that carries nothing carries nothing into a query reading it correlated, so the arbitration binds EXCLUDED's c_id.",
					since: "2026-12-08"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.3.0.0.3.4.1.3.0.2.1.3.0.0.0.1.0.0.0.0.0.1.0.0.0.3.0.0.0.2.0.1.0.0.0.0.0.0.3.0.0.2.0.1.2.0.0.0.0.0.2.0.0.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0"
					),
					reason:
						"MERGE INTO W USING a GROUP BY core over an input's arrays, filtered by EXISTS over a limited W whose c_a equals the arrays' column, ON t.c_id = m.v: the EXISTS's rows carried the arrays' column itself up through the USING query, so the target's read bound id at `mc0s0.v`, an alias no source in its scope has; the arrays' column holds the limited table's c_a in one row the EXISTS finds, a stored row's field, so the read binds id at `stored W.b`, which the specification, stating no EXISTS's rows, bound at `m.v`, one per row.",
					since: "2026-12-08"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.0.1.0.3.1.0.0.0.0.0.0.0.0.0.1.0.2.1.0.0.0.2.0.1.0.0.1.0.0.0.0.0.0.1.0.0.0.3.1.0.0.0.0.1.1.3.1.2.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"A counted read of W at c_id equal to an input's arrays' column, filtered by EXISTS over a stacked W whose own WHERE fixes the c_a it equates with that column to $1: in every row the conjunct admits the column holds that c_a in one row the EXISTS finds, :a, so the read binds id at :a, one group for the call (extract.ts foundStated), which the specification, stating no EXISTS's rows, bound at the arrays' column, one per row.",
					since: "2026-12-08"
				},
				{
					token: ReplayToken(
						"test/unit/program/isolation/extract.test.ts#aChangeMembersFactsNameEveryReadByItsModeItsOwnItsGroupAndItsBindingAndEveryWriteByWhatTheRowsItMakesAreJoinedWithAsTheSpecificationRestatedOverTheDrawnStatementsSays:-:1.0.0.2.0.0.2.0.1.0.1.1.0.0.1.0.0.0.3.4.1.3.0.3.2.0.0.0.0.1.0.0.0.1.0.0.2.2.0.0.0.2.0.1.3.1.0.0.1.2.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0"
					),
					reason:
						"INSERT INTO S (c_id) of a GROUP BY core over a plain R and an input's arrays, filtered by EXISTS over a derived table of a W probe, S and a stacked R, S's c_id and the stacked R's equal to the arrays' column: the EXISTS's read of S binds id at the stacked R's b, the INSERT proposes c_id at the plain R's b, two reads' fields one text spells, `stored R.b`, so the probe binds another value than the proposal and is counted, where the specification, comparing the texts, judged it the probe the INSERT's arbitration decides (rotating seed 0x495dc780, case 460, at 97f9b424).",
					since: "2026-12-08"
				}
			],
			kills: [
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\t\t\treturn r?.read.mode === "positive" && feeds(r.feeds)\n',
					replacement:
						'\t\t\t\treturn r?.read.mode === "positive" && r.read.probes.length === 0 && feeds(r.feeds)\n',
					why: "A read under two negations joins nothing: a write's rows are joined with no read beneath a universal, though every row it makes stands on that read (its put-admission witness unreached since F-PUT 26dc2598, reached by this property's drawn statements)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\t\t\t...parts.values.filter((v) => carrierFill(v) === undefined && !(output && countsItsRows(v)))\n",
					replacement: "\t\t\t\t...parts.values.filter((v) => carrierFill(v) === undefined)\n",
					why: "The count(*) of a statement's own output counts its core: a SELECT statement's count of its rows opens a probe outside every core and reads its sources counted, where they are the rows the host reads."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\t\tcase "column":\n\t\t\tcase "placed":\n\t\t\tcase "union":\n\t\t\tcase "class":\n\t\t\t\teach.push(arm)\n\t\t\t\tbreak\n',
					replacement:
						'\t\t\tcase "column":\n\t\t\tcase "placed":\n\t\t\t\treturn undefined\n\t\t\tcase "union":\n\t\t\tcase "class":\n\t\t\t\teach.push(arm)\n\t\t\t\tbreak\n',
					why: "A UNION names only bindings the call holds, as before GREEN6: the arbitration of a UNION of the constant 1 and a stored row's field binds the proposed c_id (the kept case)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\t\treturn field === undefined ? undefined : { kind: "column", of: named, field, via: [] }\n',
					replacement: "\t\t\treturn undefined\n",
					why: "A column of another stored table's source in scope binds nothing: a read the domain binds at another table's column, W's at `stored W.b`, is of no one group (the kept case). A program reaches it where a region reads one relation whole, beside a relational filter correlated to its column (an attempt for every session whose package holds no document 0, its NOT EXISTS over Node at the session's package), where SITKEY's fenced chain steps (b4412653db) left borrow-sites, whose kill this was, no case that does."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\t\treturn writtenTargets.has(by.of.at) ? by : { ...by, via: [source, ...by.via] }\n",
					replacement: "\t\t\treturn writtenTargets.has(by.of.at) ? by : { ...by, via: by.via }\n",
					why: "A query CTE's column that is a stored table's column of its query carries it with no source it is carried through, so the reader's body resolves it among its own reads, finds none, and a read joined on it binds nothing there, where the domain binds it to that row's field (qti-pie's ledger: a read of Package content at `package = r14.c46`, r14's column test_session's package found inside the CTE at its whole key, 317 of the 367 unit reads binding no unit key)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\t: { uses: [hop.use, ...inner.uses], read: inner.read }\n",
					replacement: "\t\t: { uses: inner.uses, read: inner.read }\n",
					why: "A stored binding carried through a query CTE names its read without the use it is reached through, so it names the read at that place of the reader's own body, another read or none: the binding's relation is not the one the domain names."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\t\treturn named.bound.get(column) ?? { kind: "own", alias: table, column, rows: named.rows }\n',
					replacement: '\t\t\treturn { kind: "own", alias: table, column, rows: named.rows }\n',
					why: "A column of an own source read as one value per row whatever its query fixes, as extract.ts read it: a read joined on a relation parameter's column its query fixes to a parameter binds one group per row, unsealed (edullm's QTIAPP-LEARNER: the ledger's `sittings`, a TestSession query at child = :child, left every read joined on it of no one group)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\tif (!sources.every(({ source }) => nameOf(source)[1] === "one")) {',
					replacement: "\tif (sources.length < 0) {",
					why: "A derived table over the context's fact and many rows read as one row, so a read bound to its column binds one group where it reads one per row."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\t\t\t\tpolarity: predicate(c, e.not),\n",
					replacement: "\t\t\t\t\tpolarity: predicate(c, false),\n",
					why: "NOT EXISTS is read as positive."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tconst later: Context<Top> = { ...c, polarity: flipped(c.polarity) }\n",
					replacement: "\t\tconst later: Context<Top> = { ...c }\n",
					why: "An EXCEPT arm after the first keeps its polarity, unflipped."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tconst key: InstanceKey = [cte, polarity, counted, ...feeds]",
					replacement: '\t\tconst key: InstanceKey = [cte, "positive", counted, ...feeds]',
					why: "A query CTE's instance is keyed as positive whatever its polarity, so a negated or both-way read of it finds the positive instance's walk; a statement's reads fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tconst key: InstanceKey = [cte, polarity, counted, ...feeds]",
					replacement: "\t\tconst key: InstanceKey = [cte, polarity, counted]",
					why: "A query CTE's instance is keyed without the writes its site feeds, so a read feeding other writes finds an instance walked for none of them; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\tconst query = this.#queries.getOrInsertComputed(cte.query, () => this.#queries.size)",
					replacement: "\t\tconst query = this.instances.length",
					why: "Every instance of a query CTE walks a query of its own, numbered by the instances, so two instances of one query are no longer read as one query; the check that the instances walk one query for each query CTE a source reads fails."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\tconst query = this.#queries.getOrInsertComputed(cte.query, () => this.#queries.size)",
					replacement: "\t\tconst query = this.#queries.size > 0 ? 0 : this.#queries.size",
					why: "Every query CTE after the first takes the first's query, so the instances of different queries read as one query; the same check fails."
				},
				{
					file: "packages/engine/src/analysis/isolation/seals.ts",
					original: '\tconst bound = read.bound.filter((b) => bindingRows(b.by) !== "stored")\n',
					replacement: '\tconst bound = read.bound.filter((b) => b.by.kind !== "stored")\n',
					why: "A read's call group keeps every binding but a stored row field's, a union over one among them, so a read bound to the union of a constant and a stored row's field reads a group per own row where it binds no value of the call (the kept MERGE case)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\t\t\treturn r?.read.mode === "positive" && feeds(r.feeds)\n',
					replacement:
						'\t\t\t\treturn (r?.read.mode === "positive" || r?.read.mode === "negated") && feeds(r.feeds)\n',
					why: "A read under one negation joins the write it feeds, as one under none or two does: a row the write makes where a read beneath a NOT EXISTS finds nothing is taken as joined with that read, which finding nothing makes it make every row; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\tarms.some((arm) => arm.length === 0)\n\t\t? []\n\t\t: arms.reduce<JoinedClauses>(\n",
					replacement:
						"\tarms.length >= 0\n\t\t? conjunction(arms.flat())\n\t\t: arms.reduce<JoinedClauses>(\n",
					why: "A disjunction's rows are taken as joined with every clause of every arm, as a conjunction's are: a row a UNION makes through one arm is joined with the other arm's reads, a clause of its own each, where one of the two found a row for it; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\t\t\t\t\t\t\treturn merged.every((a) => a.reads === merged[0]?.reads) ? [merged] : []\n",
					replacement: "\t\t\t\t\t\t\t\treturn [merged]\n",
					why: "A clause of alternatives reading different relations is kept: a row a UNION of a read of W and one of R makes is joined with W or R, a clause no one group and no one relation's rows bound; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\t\t\treturn opened.opened === "universal" ? clauses.filter(isNonEmpty) : clauses\n',
					replacement: "\t\t\t\treturn clauses\n",
					why: "A universal whose rows meet no condition keeps its clause of no alternative, which holds only where its rows are none, and it absorbs every clause beside it: a write beside a NOT EXISTS of no condition is joined with nothing, its positive reads dropped; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\t\t? this.#branched(c, c.closure ?? this.disjunction(c.at, "universal"))\n\t\t\t: { ...c, closure: undefined }\n',
					replacement:
						"\t\t\t? { ...c, closure: undefined }\n\t\t\t: { ...c, closure: undefined }\n",
					why: "A filter of a negated core's rows stands where the core stands, no arm of their closure: a read under a NOT EXISTS beneath a NOT EXISTS that also equates a column with a placeholder joins the write as a clause of its own, though a row is made wherever the equality fails for every row; a statement's writes fail."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"bound: byField(arbitration === undefined ? bound : [...bound, ...law.columns]),",
					replacement:
						"bound: byField(arbitration === undefined ? fields(body, rel, boundAt(f).filter((b) => b.column === rowIdentity || names.fieldOf(rel, b.column) !== undefined)) : [...bound, ...law.columns]),",
					why: "A read that arbitrates nothing drops a column no field is from its group, as an arbitration does not: a read of W at `c_hidden = $1`, a law column, is of no one group, where the specification binds it at c_hidden; a selected key's immediate check, which reads its relation at `CASE WHEN φ THEN f END = :v`, so binds the key's other fields alone, and the borrow rules refuse its change at install (test/pg/write/oracle/oracle.test.ts's two kept projected-key cases)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\treturn e.not ? statesNothing : foundStated(e.query, ctes, scope, statement)\n",
					replacement: "\t\treturn statesNothing\n",
					why: "An EXISTS conjunct states nothing: a column outside it equal to a column of its core's sources is bound by nothing the row it finds holds, so the counted read of W at the arrays' column binds id at that column, one per row, where its EXISTS's stacked W fixes it to :a (the third kept case)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\t\t\t\treturn at === undefined || sameBinding(at.by, b.by)\n",
					replacement: "\t\t\t\t\treturn at === undefined || at.by.kind === b.by.kind\n",
					why: "A probe of the inserted relation agrees with a proposal wherever both bind a field by one kind of binding: the EXISTS's read of S at the stacked R's b agrees with the INSERT's proposal of the plain R's b, two reads' fields, and is read as the probe the INSERT's arbitration decides (the sixth kept case)."
				}
			]
		}
	)
