/**
 * A bulk load stores and refuses exactly as the served per-call path does (load/types.ts, the proof's property): a batch
 * of a load program's documents, loaded by applies of its packed runs into one installation and by one served call a
 * document, in the batch's serial order, into its twin, leaves every table of the two alike modulo the server's
 * instants, and gives each document the same verdict: stored, refused by the same laws, or skipped (its key refused
 * before it, the driver's rule).
 *
 * Schema (apply.fixtures.ts): Shelf, a keyed unit of books, their gapless editions written through an entry whose
 * precheck admits shelved books alone, each edition's pages a counted family CHECKed, the editions' texts a sealed unit
 * they share, a stored derivation of each edition's body judged by a law, and a stored count of each text's editions
 * judged by an at-most law. The space: one to five books (the fifth unshelved) of one to three editions, interleaved at
 * random, one document in five a fault (a native CHECK, a sealed unit's key or a unit's key restated with another
 * payload, a containment, a stored derivation's law, a forward reference) and one in eight an exact repeat; the packer
 * cuts an apply before one document in four, and one apply in ten that founds a shelved book is first killed mid-write
 * (its backend terminated while it waits on the owner's uncommitted row of that book), which must leave the store as it
 * stood, then run again, as a driver resumes, while a second owner session founds the text its first document states
 * and commits it once the apply waits on that key: the apply's insert meets a key committed after its statement began,
 * and stores what the serial path, writing the document after the founding, stores.
 *
 * Oracle: the served per-call path (QTI's P2 loader), each document its own call in the batch's serial order, through the
 * same role, the per-call program compiled unloaded.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Equal, Option, Record as Rec, String as Str } from "effect"
import {
	appliedPath,
	batchGen,
	citationDeferred,
	clockOf,
	type Drawn,
	servedPath,
	tablesOf,
	type Verdict
} from "#test/pg/load/apply.fixtures.ts"
import {
	factsOf,
	forwardSourceOf,
	forwardTextOf,
	shelvedBooks,
	statedTextsOf,
	textOf
} from "#test/pg/load/shelf.documents.ts"
import { shelfTemplate, shelvingOf } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { ownerSession, Substrate, type SubstrateCase } from "#test/support/substrate/substrate.ts"

type Feature =
	| "every document stored"
	| "an exact repeat of a stored document"
	| "a document refused by a CHECK"
	| "a document refused by its sealed unit's key, against the store"
	| "a document refused by its sealed unit's key, against an earlier document of its apply"
	| "a document refused by its unit's key"
	| "a document refused by a non-key unique, another document's row stored"
	| "a document refused by a non-key unique, an earlier document of its apply"
	| "a document refused by a guarded unique, another document's row stored"
	| "a document refused by a guarded unique, an earlier document of its apply"
	| "unled rows sharing a guarded unique's terms stored beside its one led row"
	| "a stored head moved at its second key by a later apply"
	| "a document refused by a containment"
	| "a document refused by a stored derivation's law"
	| "a document refused by an at-most law no document breaks alone"
	| "a document refused by its role's precheck"
	| "a forward reference refused"
	| "a document refused by its relation parameter's key, another document's row stored"
	| "a document refused by its relation parameter's key, an earlier document of its apply"
	| "a document refused by a containment its relation parameter feeds"
	| "a document refused by a deferred FK to a later document's row"
	| "a citation of a source a document before it states, in its apply or stored"
	| "a document refused by its sealed unit, a new row at a key another document founded"
	| "a later document of a refused key skipped"
	| "a sealed unit founded by two documents of one apply"
	| "a counted family appended by documents of two owners in one apply"
	| "a refused document's text founded by a later document"
	| "an apply killed mid-write, then run again"
	| "an apply's text founded and committed by another session while the apply waits on it"

/** What a case reached, by its batch, the oracle's verdicts and the apply each document was sent in. */
const reachedBy = (
	batch: ReadonlyArray<Drawn>,
	verdicts: ReadonlyArray<Verdict>,
	applies: ReadonlyArray<number>,
	c: Case<Feature>
): void => {
	const stored = (i: number) => verdicts[i]?.kind === "stored"
	if (Arr.every(verdicts, (v) => v.kind === "stored")) {
		c.note("every document stored")
	}
	/** The texts stored by the documents before `i` of other applies, and stated by its own apply's before it. */
	const storedBefore = (i: number, text: number) =>
		Arr.some(
			Arr.take(batch, i),
			(e, j) =>
				stored(j) && applies[j] !== applies[i] && Arr.some(statedTextsOf(e), (t) => t.text === text)
		)
	const statedInApplyBefore = (i: number, text: number) =>
		Arr.some(
			Arr.take(batch, i),
			(e, j) => applies[j] === applies[i] && Arr.some(statedTextsOf(e), (t) => t.text === text)
		)
	Arr.forEach(batch, (d, i) => {
		const v = verdicts[i]
		if (v?.kind === "skipped") {
			c.note("a later document of a refused key skipped")
		}
		if (v?.kind === "stored" && d.n > 0 && d.kind !== "cited forward") {
			c.note("a citation of a source a document before it states, in its apply or stored")
		}
		if (
			v?.kind === "stored" &&
			d.n > 1 &&
			d.kind === "edition" &&
			Arr.some(Arr.take(batch, i), (e, j) => stored(j) && e.book === d.book && e.n === 1)
		) {
			c.note("unled rows sharing a guarded unique's terms stored beside its one led row")
		}
		if (
			v?.kind === "stored" &&
			d.n > 0 &&
			d.kind !== "repeat" &&
			Arr.some(
				Arr.take(batch, i),
				(e, j) => stored(j) && applies[j] !== applies[i] && e.book === d.book && e.n === d.n - 1
			)
		) {
			c.note("a stored head moved at its second key by a later apply")
		}
		if (v?.kind === "stored" && d.kind === "repeat") {
			c.note("an exact repeat of a stored document")
		}
		if (v?.kind !== "refused") {
			return
		}
		if (Arr.some(v.laws, Str.includes("few_uses"))) {
			c.note("a document refused by an at-most law no document breaks alone")
		}
		if (!Arr.contains(shelvedBooks, d.book)) {
			c.note("a document refused by its role's precheck")
		}
		if (Arr.some(v.laws, Str.includes("book_key_ordinal"))) {
			const ordinals = Arr.map(factsOf(d).Book, (b) => b.ordinal)
			const holder = Arr.findFirstIndex(
				Arr.take(batch, i),
				(e, j) => stored(j) && Arr.some(factsOf(e).Book, (b) => Arr.contains(ordinals, b.ordinal))
			)
			if (Option.isSome(holder)) {
				c.note(
					applies[holder.value] === applies[i]
						? "a document refused by a non-key unique, an earlier document of its apply"
						: "a document refused by a non-key unique, another document's row stored"
				)
			}
		}
		const states = (e: Drawn, text: number) => Arr.some(statedTextsOf(e), (t) => t.text === text)
		if (
			!Arr.some(Arr.take(batch, i), (e, j) => stored(j) && states(e, textOf(d))) &&
			Arr.some(batch, (e, j) => j > i && stored(j) && states(e, textOf(d)))
		) {
			c.note("a refused document's text founded by a later document")
		}
		switch (d.kind) {
			case "negative words":
				return c.note("a document refused by a CHECK")
			case "text restated":
				return storedBefore(i, d.text)
					? c.note("a document refused by its sealed unit's key, against the store")
					: statedInApplyBefore(i, d.text)
						? c.note(
								"a document refused by its sealed unit's key, against an earlier document of its apply"
							)
						: undefined
			case "book restated":
				return c.note("a document refused by its unit's key")
			case "ordinal taken":
				return
			case "lead claimed": {
				const leader = Arr.findFirstIndex(
					Arr.take(batch, i),
					(e, j) => stored(j) && e.book === d.book && e.n === 1
				)
				return Option.isSome(leader) && Arr.some(v.laws, Str.includes("citation_lead_key"))
					? c.note(
							applies[leader.value] === applies[i]
								? "a document refused by a guarded unique, an earlier document of its apply"
								: "a document refused by a guarded unique, another document's row stored"
						)
					: undefined
			}
			case "uncontained text":
				return c.note("a document refused by a containment")
			case "long body":
				return c.note("a document refused by a stored derivation's law")
			case "forward text":
				return Arr.some(Arr.drop(batch, i + 1), (e) =>
					Arr.contains(e.states, forwardTextOf(d.book))
				)
					? c.note("a forward reference refused")
					: undefined
			case "cited forward":
				return Arr.some(Arr.drop(batch, i + 1), (e) =>
					Arr.contains(e.sources, forwardSourceOf(d.book))
				)
					? c.note("a document refused by a deferred FK to a later document's row")
					: undefined
			case "text extended":
				return Arr.some(Arr.take(batch, i), (e, j) => stored(j) && states(e, d.text))
					? c.note(
							"a document refused by its sealed unit, a new row at a key another document founded"
						)
					: undefined
			case "unedited send":
				return c.note("a document refused by a containment its relation parameter feeds")
			case "repeat": {
				const noted = Arr.findFirstIndex(
					Arr.take(batch, i),
					(e) => e.book === d.book && e.n === d.n && e.kind === "note restated"
				)
				return Option.match(noted, {
					onNone: () => undefined,
					onSome: (j) =>
						stored(j)
							? c.note(
									applies[j] === applies[i]
										? "a document refused by its relation parameter's key, an earlier document of its apply"
										: "a document refused by its relation parameter's key, another document's row stored"
								)
							: undefined
				})
			}
			case "note restated":
			case "edition":
				return
		}
	})
	const byApply = Arr.groupBy(
		Arr.filter(
			Arr.map(batch, (_, i) => i),
			stored
		),
		(i) => String(applies[i])
	)
	Arr.forEach(Rec.values(byApply), (members) => {
		const texts = Arr.flatMap(members, (i) =>
			Arr.map(statedTextsOf(defined(batch[i], "an index within its array")), (t) => t.text)
		)
		if (texts.length > new Set(texts).size) {
			c.note("a sealed unit founded by two documents of one apply")
		}
		if (
			Arr.filter(members, (i) => defined(batch[i], "an index within its array").pages > 0).length >
			1
		) {
			c.note("a counted family appended by documents of two owners in one apply")
		}
	})
}

/** One side's run: its verdicts and every table it leaves, its instants masked by the case's window on its clock. */
const sideOf = <E, R, A extends { readonly verdicts: ReadonlyArray<Verdict> }, F, S>(
	taken: Effect.Effect<SubstrateCase<Installed>, E, R>,
	label: string,
	run: (installed: Installed, batch: ReadonlyArray<Drawn>) => Effect.Effect<A, F, S>,
	batch: ReadonlyArray<Drawn>
) =>
	Effect.flatMap(taken, (side) =>
		Effect.provideService(
			Effect.gen(function* () {
				const s = yield* Substrate
				const owner = yield* s.session({ ...ownerSession(), label })
				const deferred = yield* citationDeferred(owner, side.value)
				assert.ok(
					deferred,
					"Citation's FK into Source is deferred, so the deferred-FK case is the one it means"
				)
				yield* owner.query(shelvingOf(side.value), [])
				const from = yield* clockOf(owner)
				const answer = yield* run(side.value, batch)
				const to = yield* clockOf(owner)
				const tables = yield* tablesOf(owner, [from, to])
				return { answer, tables }
			}),
			Substrate,
			side.substrate
		)
	)

/** A bulk load's applies store and refuse exactly what the served path's calls do in the batch's serial order. */
export const aBulkLoadStoresAndRefusesExactlyWhatTheServedPathDoesInItsBatchsSerialOrder =
	property.explore(batchGen, {
		needs: { served: Substrate.fresh(shelfTemplate), applied: Substrate.fresh(shelfTemplate) },
		situations: [
			"every document stored",
			"an exact repeat of a stored document",
			"a document refused by a CHECK",
			"a document refused by its sealed unit's key, against the store",
			"a document refused by its sealed unit's key, against an earlier document of its apply",
			"a document refused by its unit's key",
			"a document refused by a non-key unique, another document's row stored",
			"a document refused by a non-key unique, an earlier document of its apply",
			"a document refused by a guarded unique, another document's row stored",
			"a document refused by a guarded unique, an earlier document of its apply",
			"unled rows sharing a guarded unique's terms stored beside its one led row",
			"a stored head moved at its second key by a later apply",
			"a document refused by a containment",
			"a document refused by a stored derivation's law",
			"a document refused by an at-most law no document breaks alone",
			"a document refused by its role's precheck",
			"a forward reference refused",
			"a document refused by its relation parameter's key, another document's row stored",
			"a document refused by its relation parameter's key, an earlier document of its apply",
			"a document refused by a containment its relation parameter feeds",
			"a document refused by a deferred FK to a later document's row",
			"a citation of a source a document before it states, in its apply or stored",
			"a document refused by its sealed unit, a new row at a key another document founded",
			"a later document of a refused key skipped",
			"a sealed unit founded by two documents of one apply",
			"a counted family appended by documents of two owners in one apply",
			"a refused document's text founded by a later document",
			"an apply killed mid-write, then run again",
			"an apply's text founded and committed by another session while the apply waits on it"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ served, applied }, c: Case<Feature>) =>
			(batch) =>
				Effect.gen(function* () {
					const oracle = yield* sideOf(
						served,
						"served path",
						(i, b) => Effect.map(servedPath(i, b), (verdicts) => ({ verdicts })),
						batch
					)
					const bulk = yield* sideOf(applied, "bulk load", appliedPath, batch)
					reachedBy(batch, oracle.answer.verdicts, bulk.answer.applies, c)
					Arr.forEach(bulk.answer.kills, ({ kill, changed }) => {
						if (kill === "killed") {
							c.note("an apply killed mid-write, then run again")
							assert.deepEqual(
								changed,
								[],
								"an apply killed mid-write leaves the store as it stood before it"
							)
						}
					})
					if (Arr.contains(bulk.answer.races, "founded while it waited")) {
						c.note(
							"an apply's text founded and committed by another session while the apply waits on it"
						)
					}
					assert.deepEqual(
						bulk.answer.verdicts,
						oracle.answer.verdicts,
						"each document's verdict is the served path's"
					)
					const differing = Arr.filter(
						Arr.dedupe([...bulk.tables.keys(), ...oracle.tables.keys()]),
						(table) =>
							!Arr.makeEquivalence(Equal.equals)(
								bulk.tables.get(table) ?? [],
								oracle.tables.get(table) ?? []
							)
					)
					assert.deepEqual(
						Arr.map(differing, (table) => [table, bulk.tables.get(table) ?? []] as const),
						Arr.map(differing, (table) => [table, oracle.tables.get(table) ?? []] as const),
						"every table holds the served path's rows, modulo the server's instants"
					)
				}).pipe(Effect.scoped, bounded),
		oracle: {
			kind: "second-implementation",
			name: "the served per-call path in the batch's serial order through the same role (QTI's P2 loader), the program compiled unloaded"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/load/apply.test.ts#aBulkLoadStoresAndRefusesExactlyWhatTheServedPathDoesInItsBatchsSerialOrder:-:0.1.1.0.0.0.0.1.3.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1"
				),
				reason:
					"doc0 book 1 ordinal taken, doc1 book 2 crash and cut, doc2 book 1 n 1 (G's wave 1 on real14-H): doc1's call, refused at its ordinal guard, was done before it waited on the kill's blocker, and the driver sent the run again, doc2's Stamp stored twice; a call done first is the run's outcome (apply.fixtures appliedPath)",
				since: "2026-12-13"
			}
		],
		kills: [
			{
				file: "packages/engine/src/load/derive.ts",
				original: '\tconst statements: SetRefill["statements"] = [removal, addition]\n',
				replacement: '\tconst statements: SetRefill["statements"] = [addition, removal]\n',
				why: "A refill that adds before it removes inserts a stored head's new row while its old row still holds the head's second key, so a later edition that moves Shelf's Head (key on book, apart from its primary key, as qti-pie's LiveEntry) meets 23505 where the served call's upkeep removes first."
			},
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original:
					"\t\t\t...immediateQueries(frame.immediate),\n\t\t\toneShotStatement(call.immediate, [])\n\t\t]",
				replacement: "\t\t\toneShotStatement(call.immediate, [])\n\t\t]",
				why: "A replayed call that skips its write's own SET CONSTRAINTS fires the whole deferred queue in queue order at ALL IMMEDIATE, a stored derivation's upkeep before its deferred key: an unedited send that also breaks Few_uses is refused by Few_uses where its served call meets Sent in Edition (the rotating stream's case 463)."
			},
			{
				file: "packages/engine/src/physical/ddl/startup.ts",
				original: '\trow_security: "on"',
				replacement: '\trow_security: "off"',
				why: "A replayed call under the owner's row security off meets a login statement over a table whose policies narrow it as 42501 where its served call meets the key's 23000: a text restated against an earlier document is refused by no law the served path names (the replay sets each startup setting a login's session holds apart from an owner's, loginStartupDifference)."
			},
			{
				file: "packages/engine/src/load/apply.ts",
				original:
					'): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [\n\t{ kind: "commit" },\n\t{ kind: "call", document: refused }',
				replacement:
					'): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [\n\t{ kind: "call", document: refused }',
				why: "A refused document's call replayed inside its apply's transaction meets a sealed unit an earlier document of the apply founded as its own (its founder is the transaction's id), refuses nothing, and the load ends LoadDefect where the serial call refuses the line added to that text."
			}
		]
	})
