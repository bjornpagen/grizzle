/**
 * The plan bounds' laws over the wire of what a drawn shape's calls send (observed.ts): the texts each call parses
 * and binds (C5) and how many statements it executes (C6), each a list of the problems it finds, none where the
 * bound holds.
 */

import { Array as Arr, String as Str } from "effect"
import { lockFactRoster } from "#compiler/core/certificate.ts"
import { lexemesOf } from "#compiler/sql/lexer.ts"
import type { Observed } from "#test/pg/plan-bounds/observed.ts"
import {
	carriedWrite,
	type ShapeSketch,
	strataWrite,
	wholeWrite
} from "#test/pg/plan-bounds/shapes.ts"

/** The strata a write orders: the one-stratum writes' one, the two-strata and carried writes' two. */
const strataCount = (write: string): number =>
	write === strataWrite || write === carriedWrite ? 2 : 1

/** The bindings a write carries past its stratum: the carried write's `held`. */
const carriedCount = (write: string): number => (write === carriedWrite ? 1 : 0)

/**
 * The borrow statements a write sends: one, its flight's borrows in one stage (write/borrow/plan.ts), and no guard
 * after it, since every write of the space writes a unit's rows at the keys its facts or parameters bind, and no site
 * of it reads a row held under another borrow: a member keyed by `k0` alone (shapes.ts globalKey) is the relation the
 * write inserts, which its borrow never looks up at the key its probe binds (write/borrow/plan.ts guardedSites).
 */
const borrowCount = 1

/** Whether a statement's text names a temporary object: `pg_temp`, or a session's own temporary schema, as a word or quoted. */
const namesTemporary = (text: string): boolean =>
	Arr.some(
		lexemesOf(text).lexemes,
		(l) =>
			(l.kind === "word" || l.kind === "quotedIdent") &&
			Str.startsWith("pg_temp")(Str.toLowerCase(l.text))
	)

/**
 * Whether a statement is a carrier's own step: it fills a temporary table (INSERT INTO), or empties one (TRUNCATE, or a
 * call of the session function that empties it, a SELECT of no FROM).
 */
const carrierStep = (text: string): boolean => {
	const words = Arr.flatMap(lexemesOf(text).lexemes, (l) => (l.kind === "word" ? [l.upper] : []))
	return (
		namesTemporary(text) &&
		((words[0] === "INSERT" && words[1] === "INTO") ||
			words[0] === "TRUNCATE" ||
			(words[0] === "SELECT" && !words.includes("FROM")))
	)
}

/**
 * C5, plan once: a call's statement text names no per-session object, so it is one statement on every session: one
 * text, one prepared name, one entry pg_stat_statements and a budget hold it by. A text that reads a temporary relation
 * or calls a temporary function resolves to another object on each session, so each session's statement is a new one,
 * planned anew. A carrier's own steps, its fill and its emptying, write the carrier and are the carrier; no other
 * statement may read it by its temporary name.
 */
export const planOnce = (o: Observed): ReadonlyArray<string> =>
	Arr.flatMap(o.calls, (call) =>
		Arr.flatMap(call.sent, (sent) =>
			namesTemporary(sent.text) && !carrierStep(sent.text)
				? [
						`${call.program}'s ${sent.name} names a per-session object: ${Str.slice(0, 160)(sent.text)}`
					]
				: []
		)
	)

/**
 * C6, statements per action: a call sends the statements its action's shape needs and no more: its Db's prologue (the
 * ledger's fence and the snapshot's guard), a write's borrow statement (`borrowCount`), one statement per stratum its
 * program orders, and one fill for each binding it carries past its stratum, then its frame's trail (wire/batch.ts
 * frameNames): a write's Immediate where its program states one and its xid read, which every committing transaction
 * sends before its COMMIT (engine runtime/settle.ts xidRead), a read none; a read one statement in all. A stand-up is
 * a session's, sent at its first call of a write alone; a delta's bookkeeping and a judge run inside the statements and
 * the COMMIT, never as statements of their own; and a borrow reads the facts' keys through arrays of its own, so no
 * member's facts are staged for it (write/program/slot-carriers.ts). The statements past its frame are exactly those
 * its compiler states (runtime/write/flight.ts ServedWrite `sends`), which counts the program's own and never a frame
 * step.
 */
export const statementsPerAction = (o: Observed): ReadonlyArray<string> =>
	Arr.flatMap(o.calls, (call) => {
		const bound =
			2 +
			(call.kind === "read"
				? 1
				: borrowCount +
					strataCount(call.program) +
					carriedCount(call.program) +
					(call.immediate === "set" ? 1 : 0) +
					xidReadCount)
		const sent = call.prologue + call.sent.length + call.trail
		return [
			...(call.sent.length === call.stated
				? []
				: [
						`${call.program} sent ${call.sent.length} statements past its frame, where its compiler states ${call.stated}`
					]),
			...(sent <= bound
				? []
				: [
						`${call.program} sent ${sent} statements, past its shape's ${bound}: ${Arr.join(
							Arr.map(call.sent, (x) => Str.slice(0, 80)(x.text)),
							" | "
						)}`
					])
		]
	})

/** The xid read a committing transaction sends before its COMMIT (engine runtime/settle.ts xidRead): one. */
const xidReadCount = 1

/** The distinct placeholders a statement's text names. */
const placeholders = (text: string): number =>
	new Set(Arr.flatMap(lexemesOf(text).lexemes, (l) => (l.kind === "param" ? [l.index] : []))).size

/**
 * C6's borrow, its keys' arrays alone: a write's borrow statement binds, of each member it writes, the arrays of the
 * fields its sites' keys read, each fact of its one lock kind, Doc's (core/certificate.ts lockFactRoster: its class
 * field and its rank; a write borrowing a unit declared "bulk" binds its reserve too, lower/conservative/types.ts
 * ReserveParamSlot, which no unit of the shapes is), int8 constants that scale with its kinds, never its rows; never a member's other columns, which travel
 * once, in the statements that write them (write/borrow/plan.ts keyReader). A member's key that holds `doc` binds its
 * site at `doc`; the first member's key of `k0` alone, where the shape declares one (`globalKey`), holds no field of
 * Doc, so its site is learned, a lookup of the stored row at the written `k0` whose `doc` it locks (plan.ts `learned`),
 * which reads `k0` as well. The one- and two-strata writes write every member from its slot and read no relation
 * parameter, so their borrow statement binds a placeholder per member, one more for the global key's `k0`, one for
 * each of Doc's lock facts.
 */
export const borrowArrays = (s: ShapeSketch, o: Observed): ReadonlyArray<string> =>
	Arr.flatMap(o.calls, (call) =>
		call.program === wholeWrite || call.program === strataWrite
			? Arr.flatMap(call.sent, (sent) => {
					const bound = s.members.length + (s.globalKey ? 1 : 0) + lockFactRoster.length
					const named = placeholders(sent.text)
					return Str.includes('"__borrow"(')(sent.text) && named > bound
						? [
								`${call.program}'s borrow statement binds ${named} placeholders, past its keys' ${bound}: ${Str.slice(0, 160)(sent.text)}`
							]
						: []
				})
			: []
	)
