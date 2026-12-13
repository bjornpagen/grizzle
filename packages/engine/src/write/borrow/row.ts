/**
 * The lock id a row of a relation holds of its unit's key, spelled once (write/borrow/lock.ts lockId), for whatever reads
 * a row's key lock off its fields rather than off a borrow.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { lockFacts } from "#compiler/analysis/isolation/borrows.ts"
import type { LockOrder } from "#compiler/core/certificate.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { lit, types } from "#compiler/sql/build.ts"
import { lockId, lockKey } from "#compiler/write/borrow/lock.ts"

/**
 * The lock id of the key of unit `unit` a row of a relation under it holds, as every borrow of that key names it
 * (write/borrow/lock.ts lockId): its key prefix under `order`, a literal, over each of `fields`, the relation's own
 * fields the unit's key fields are, in the unit's key order, each with its type, read by `read` and imaged under
 * `codes`, in the installation whose root is `root`: what the judge's capture of a written row's unit key names it by
 * (physical/ddl/rules.ts).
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
