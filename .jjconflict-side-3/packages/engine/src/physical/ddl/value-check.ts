import type { DeclaredName, Identity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { Expr } from "#compiler/sql/ast.ts"

/** The identities of the value checks (ValueCheck), one kind each. */
export type ValueCheckIdentity = Identity<
	| "normCheck"
	| "nfcCheck"
	| "dateCheck"
	| "integerCheck"
	| "exactCheck"
	| "boundCheck"
	| "byteaCheck"
	| "subsetCheck"
	| "rangeCheck"
>

/**
 * Why a value check stands: its type's own declaration, which no law of the schema states, its text naming the column
 * it holds of; or a declared domain's law, the domain along a range's endpoint chain whose predicate it substitutes,
 * which a violation reports as the domain's own CHECK does.
 */
export type ValueCheckReason =
	| { readonly kind: "type"; readonly of: (relation: string, field: string) => string }
	| { readonly kind: "domain"; readonly domain: DeclaredName; readonly law: LawId }

/**
 * One check a storage form states of every value of a type, where PostgreSQL's type holds more values than its host
 * type spells or its declaration admits, resolved once from the type (StorageForm): its predicate over any value of the
 * type, a stored column's or a variant arm's attribute alike; the identity a column of a stored relation names it by,
 * the naming door's hashed one, which no declared check of the relation can claim; and its reason.
 */
export interface ValueCheck {
	/**
	 * Whether a field PostgreSQL generates, or a key generation its row CHECK holds equal to its generation, is a value
	 * the check admits wherever the analysis admitted its generation (analysis/schema.ts generatedTypeRule): such a
	 * column carries none, since a check the compile proves emits nothing.
	 */
	readonly generationProves: boolean
	readonly named: (relation: string, field: string) => ValueCheckIdentity
	readonly predicate: (value: Expr) => Expr
	readonly reason: ValueCheckReason
}

/** What a storage form resolves its checks under: the installation's names and its law model. */
export interface ValueCheckContext {
	readonly names: PhysicalNames
	readonly model: LawModel
}

/**
 * A storage form's checks of a type, the one parse of it: every check it states of the type's values, none where the
 * form does not hold of the type.
 */
export type StorageForm = (type: ScalarType, cx: ValueCheckContext) => ReadonlyArray<ValueCheck>
