/**
 * The statements one call of each served program sends inside its transaction, as data: each with the name it is
 * prepared under, its text and the advice its transaction is planned under, read off the served file a login's Dbs
 * load (served/forms.ts ServedFile), so a test or a budget that plans, explains or counts what a call sends reads it
 * here, never by walking the file's records or lexing its texts.
 *
 * A call's frame (BEGIN, the ledger's fence, the prologue's entering of the role, COMMIT) is the login's, alike for every
 * call (served/forms.ts ServedPrologue), and no statement here. What PostgreSQL plans behind a call's statements (each
 * function, trigger and referential action they reach) is the installation's planned queries' (physical/planned/
 * graph.ts PlannedGraph), which program/planned.ts bounds.
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Advice } from "#compiler/core/advice.ts"
import type { BorrowLock } from "#compiler/core/certificate.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import { type PageVariant, pageVariants } from "#compiler/lower/shapes/page/seek.ts"
import type { ServedStatement } from "#compiler/runtime/write/flight.ts"
import { assembled } from "#compiler/runtime/write/parted.ts"
import type {
	ServedChange,
	ServedFile,
	ServedMember,
	ServedVariants
} from "#compiler/served/forms.ts"
import type { ServedSpec } from "#compiler/served/read.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"

/**
 * What a statement of a call is: a read's one statement (`read`), a paged read's page (`page`); a write's own, by the
 * step it runs (runtime/write/steps.ts WriteStep): a write action's (`write`), a single statement of a stratum's
 * actions (`single`), a family's additions, removals or whole units' deletes (`familyWrite`), a fill of carriers
 * (`carrier`), a check of an entry's facts (`check`), the borrow statement and its guard (`borrow`, `guard`); a
 * read-back sent behind the writes (`readBack`); and SET CONSTRAINTS of the deferred foreign keys IMMEDIATE, the last
 * a flight sends (`immediate`), a utility statement, which PostgreSQL runs and plans nothing of; every other is a
 * query or a write of rows PostgreSQL plans.
 */
export type SentStep =
	| "read"
	| "page"
	| "write"
	| "single"
	| "familyWrite"
	| "carrier"
	| "check"
	| "borrow"
	| "guard"
	| "readBack"
	| "immediate"

/**
 * A statement one call sends: the name it is prepared under, its text, $n for its placeholders, and what it is
 * (SentStep). A single statement's is its every unit's, assembled and named as a call that sends every unit names it
 * (runtime/write/parted.ts, flight.ts): the largest form a call sends, of which each form one call sends is the units
 * its facts need.
 */
export interface SentStatement {
	readonly name: string
	readonly sql: string
	readonly step: SentStep
}

/**
 * A fill context of a ChangeSet as a variant of it is compiled for (served/forms.ts ServedVariants `split`): the
 * context, and whether a Db's claims hold a fact of it.
 */
export interface HeldContext {
	readonly context: string
	readonly holding: boolean
}

/**
 * One way a call of a program runs: what it is, a read's, a page of a paged read's by its window, or a ChangeSet's
 * variant for the fill contexts it holds (HeldContext, in the order the decision tests them, none for a ChangeSet of
 * no fill context) with the lock kinds its flight borrows (core/certificate.ts BorrowLock) in the order it takes them,
 * its served write's ranks (runtime/write/flight.ts ServedWrite `ranks`, which its lock placeholders bind) by rank,
 * none for a variant that borrows nothing; the advice its transaction is planned under (sql/advice.ts
 * transactionAdvice); and its statements in the order it sends them.
 */
export interface CallStatements {
	readonly call:
		| { readonly kind: "read" }
		| { readonly kind: "page"; readonly window: PageVariant }
		| {
				readonly kind: "change"
				readonly contexts: ReadonlyArray<HeldContext>
				readonly locks: ReadonlyArray<BorrowLock>
		  }
	readonly advice: Advice
	readonly statements: NonEmptyReadonlyArray<SentStatement>
}

/** One statement of `text`, a prepared one's name and text, as `step`. */
const sent = (text: Prepared<EmittedText>, step: SentStep): SentStatement => ({
	name: text.name,
	sql: text.sql,
	step
})

/** A read's, a page's or a read-back's one statement, its program's (served/read.ts ServedProgram). */
const programStatement = (
	program: { readonly statement: { readonly spec: ServedSpec } },
	step: SentStep
): SentStatement => sent(program.statement.spec.text, step)

/** A write statement's step as a call sends it (SentStep). */
const writeStep = (statement: ServedStatement): SentStep => {
	switch (statement.step.kind) {
		case "borrow":
			return statement.step.statement
		case "write":
		case "single":
		case "familyWrite":
		case "carrier":
		case "check":
			return statement.step.kind
	}
}

/** A write statement as a call sends it, a single statement by its every unit (see SentStatement). */
const writeStatement = (statement: ServedStatement): SentStatement => {
	switch (statement.kind) {
		case "whole":
			return sent(statement.form.text, writeStep(statement))
		case "parted": {
			const named = prepared(assembled(statement.form.units).text)
			return { name: named.name, sql: named.sql, step: writeStep(statement) }
		}
	}
}

/**
 * A ChangeSet variant's statements in its flight's order: its own, then each read-back it sends behind them, then its
 * SET CONSTRAINTS IMMEDIATE where it sends one (runtime/write/flight.ts ServedWrite, WriteImmediate).
 */
const changeStatements = (change: ServedChange): ReadonlyArray<SentStatement> => [
	...change.program.statements.map(writeStatement),
	...change.readBacks.flatMap((r) =>
		r.carried.kind === "sent" ? [programStatement(r.carried.source, "readBack")] : []
	),
	...(change.program.immediate.kind === "set"
		? [sent(change.program.immediate.text, "immediate")]
		: [])
]

/** The lock kinds a ChangeSet variant's flight borrows, its served write's ranks in the order of their ranks (CallStatements
 * `change`). */
const borrowedLocks = (change: ServedChange): ReadonlyArray<BorrowLock> =>
	change.program.ranks.toSorted((a, b) => Number(a.rank - b.rank)).map((r) => r.lock)

/** Each variant of a ChangeSet's decision, the contexts its path holds before it (CallStatements `change`). */
const variantCalls = (
	variants: ServedVariants,
	contexts: ReadonlyArray<HeldContext>
): ReadonlyArray<CallStatements> => {
	switch (variants.kind) {
		case "change": {
			const [first, ...rest] = changeStatements(variants.change)
			return first === undefined
				? []
				: [
						{
							call: { kind: "change", contexts, locks: borrowedLocks(variants.change) },
							advice: variants.change.program.advice,
							statements: [first, ...rest]
						}
					]
		}
		case "split":
			return [
				...variantCalls(variants.holding, [
					...contexts,
					{ context: variants.context, holding: true }
				]),
				...variantCalls(variants.lacking, [
					...contexts,
					{ context: variants.context, holding: false }
				])
			]
	}
}

/**
 * Every way a call of `member` runs (CallStatements): a read's or a key's one statement; a paged read's whole read and
 * each window's page, in the order of the windows; a ChangeSet's each variant, the decision's holding branch before its
 * lacking one. A variant whose flight sends no statement is none of them.
 */
const memberStatements = (member: ServedMember): ReadonlyArray<CallStatements> => {
	switch (member.kind) {
		case "read":
		case "key":
			return [
				{
					call: { kind: "read" },
					advice: member.read.advice,
					statements: [programStatement(member.read.source, "read")]
				}
			]
		case "paged":
			return [
				{
					call: { kind: "read" },
					advice: member.read.advice,
					statements: [programStatement(member.read.source, "read")]
				},
				...mapNonEmpty(pageVariants, (window): CallStatements => ({
					call: { kind: "page", window },
					advice: member.page.advice,
					statements: [programStatement(member.page.requests[window].program, "page")]
				}))
			]
		case "change":
			return variantCalls(member.variants, [])
	}
}

/** Each role of a login's served file, by its name, each member of its workload by its name, with every way a call of
 * it runs (`memberStatements`). */
export const servedStatements = (
	file: ServedFile
): ReadonlyMap<string, ReadonlyMap<string, ReadonlyArray<CallStatements>>> =>
	new Map(
		file.roles.map(
			(role) =>
				[
					role.name,
					new Map(role.members.map((m) => [m.name, memberStatements(m)] as const))
				] as const
		)
	)
