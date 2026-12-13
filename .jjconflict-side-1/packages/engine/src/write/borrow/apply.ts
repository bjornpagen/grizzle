/**
 * A load apply's borrow (docs/schema.md "Units"): one statement, its transaction's first, that takes every unit the
 * apply writes whole and exclusive, and every unit it only reads whole and shared, by the installation's borrow
 * function (write/borrow/function.ts), each unit's own lock (write/borrow/lock.ts kindLockOf) in the one order every
 * transaction takes its locks in, by rank (core/certificate.ts LockOrder `ranked`):
 *
 *   SELECT "<schema>"."__borrow"('{<kind>, …}'::bigint[], '{t, f, …}'::boolean[], <reserve>::bigint)::text
 *
 * Every call takes a unit's own lock shared before any key of it, so the apply waits for every call that holds a key of
 * a unit it writes, and every call after waits for the apply: the apply holds the store alone (Bjorn's d-window), and
 * its statements read and write the units' rows with no lock of a key. It holds one lock of the lock table for each
 * unit beside its transaction's own entries, whatever its documents, so its lock table entries (`entries`) are a
 * constant of the load program, which a session holds against the server's max_locks_per_transaction once
 * (grizzle adapter/load/size.ts locksFit). The ids are literals: a load program is compiled per installation, under
 * its lock order.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { lockFacts, lockName } from "#compiler/analysis/isolation/borrows.ts"
import type { BorrowLock, LockOrder } from "#compiler/core/certificate.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import {
	arrayOf,
	cast,
	lit,
	provedSelect,
	qualifiedCall,
	target,
	types
} from "#compiler/sql/build.ts"
import { borrowFunctionName } from "#compiler/write/borrow/function.ts"
import { kindLockOf, lockId, lockKey } from "#compiler/write/borrow/lock.ts"

/** The units a load apply borrows whole: those it writes, exclusive, and those it only reads, shared. */
export interface ApplyUnits {
	readonly written: ReadonlyArray<BorrowLock>
	readonly read: ReadonlyArray<BorrowLock>
}

/** A load apply's borrow statement. */
export interface ApplyBorrow {
	readonly statement: Select
}

/**
 * How many units an apply of `units` borrows, one lock of the server's lock table each, beside the reserve its borrow
 * hands the borrow function (what its transaction holds beside its borrows: its relations, their indexes and TOAST
 * relations, and the server's own locks of a transaction): each unit once, written or read.
 */
export const borrowedUnits = (units: ApplyUnits): number =>
	new Set([...units.written, ...units.read].map(lockName)).size

/** One unit's own lock, its rank and whether the apply takes it exclusive. */
interface UnitLock {
	readonly id: bigint
	readonly rank: bigint
	readonly exclusive: boolean
}

/**
 * The borrow of a load apply of `units` in the installation of schema `schema` under `order`, its transaction holding
 * `reserve` entries beside it, a bigint the apply's caller hands it as a served call hands its own (BULK-SET LANDING 2,
 * L2's ruling: the planned graph that counts it is built after the installation the apply is part of): each written unit exclusive, each unit read and not written shared, ordered by rank, then
 * id, as every borrow statement orders its locks.
 */
export const applyBorrow = (
	schema: string,
	order: LockOrder,
	units: ApplyUnits,
	reserve: Expr
): ApplyBorrow => {
	const written = new Set(units.written.map(lockName))
	const locks: ReadonlyArray<UnitLock> = [
		...new Map(
			[
				...units.written.map((lock) => [lock, true] as const),
				...units.read
					.filter((lock) => !written.has(lockName(lock)))
					.map((lock) => [lock, false] as const)
			].map(([lock, exclusive]) => {
				const facts = defined(
					lockFacts(order, lock),
					`the installation's order of ${lockName(lock)}`
				)
				return [
					lockName(lock),
					{ id: kindLockOf(facts.prefix), rank: facts.rank, exclusive }
				] as const
			})
		).values()
	].toSorted((a, b) =>
		a.rank !== b.rank ? (a.rank < b.rank ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
	)
	const array = (items: ReadonlyArray<string>, element: typeof types.bigint) =>
		lit.text(`{${items.join(",")}}`, defined(arrayOf(element), "an array of a builtin type"))
	return {
		statement: provedSelect(
			"oneRow",
			[
				target(
					cast(
						qualifiedCall(
							{ kind: "qualified", schema, name: borrowFunctionName, volatility: "VOLATILE" },
							[
								array(
									locks.map((l) => String(l.id)),
									types.bigint
								),
								array(
									locks.map((l) => (l.exclusive ? "t" : "f")),
									types.boolean
								),
								reserve
							]
						),
						types.text
					)
				)
			],
			[],
			[]
		)
	}
}

/**
 * The lock id of the key of unit `unit` a row of a relation under it holds, as every borrow of that key names it
 * (write/borrow/lock.ts lockId): its key prefix under `order`, a literal, over each of `fields`, the relation's own
 * fields the unit's key fields are, in the unit's key order, each with its type, read by `read` and imaged under
 * `codes`, in the installation whose root is `root`. What a load's opening statement compares its documents' rows by, so the apply ends before the least document
 * that writes a key of a unit an earlier one of it writes (the load program's `cut`), every unit but a sealed one.
 */
export const rowUnitLockId = (
	order: LockOrder,
	codes: Codebook,
	root: string,
	unit: string,
	fields: NonEmptyReadonlyArray<{ readonly field: string; readonly type: ScalarType }>,
	read: (field: string) => Expr
): Expr =>
	lockId(
		lit.int(
			defined(lockFacts(order, { kind: "unit", unit }), `the installation's order of unit ${unit}`)
				.prefix,
			types.bigint
		),
		root,
		unit,
		fields.map((f) => lockKey(read(f.field), f.type, codes))
	)
