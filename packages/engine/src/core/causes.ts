import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ProtectedResourceFault } from "@bjornpagen/grizzle-text/resource"
import type { AllenRelation } from "#compiler/core/allen.ts"
import type { AppCspField, CspSource } from "#compiler/core/door.ts"
import type { CompileReason } from "#compiler/core/errors.ts"
import type { FunctionVolatility } from "#compiler/core/function.ts"
import type { EntryRole } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { MonoidName, WritingKind } from "#compiler/core/writings.ts"

/** The list of a recursive definition an arm belongs to. */
export type RecursionArm = "base" | "rec"

/**
 * How an arm's column fails to convert exactly to its declared state column (check/recursion/state.ts conversion):
 * - `anotherType`: another identity: carrier, domain, closed roster or vector dimensions;
 * - `anotherTypmod`: another numeric typmod than the declared one: a typmod cast rounds;
 * - `unprovedRefinement`: a declared text refinement the arm does not already carry: only a checked narrowing would
 *   establish it.
 */
export type InexactConversion = "anotherType" | "anotherTypmod" | "unprovedRefinement"

type Names = ReadonlyArray<string>

/**
 * How an arm's head differs from its recursion's declared state (RecursionRefusal armHead): it delivers none of the
 * state columns `missing`, it delivers the columns `extra` the state does not declare, or both; never neither, which is
 * a head that is exactly the state.
 */
export type HeadDiscrepancy =
	| { readonly kind: "missing"; readonly missing: NonEmptyReadonlyArray<string> }
	| { readonly kind: "extra"; readonly extra: NonEmptyReadonlyArray<string> }
	| {
			readonly kind: "both"
			readonly missing: NonEmptyReadonlyArray<string>
			readonly extra: NonEmptyReadonlyArray<string>
	  }

/** What a head discrepancy states the arm delivers, as an armHead refusal says it. */
const discrepancyText = (d: HeadDiscrepancy): string => {
	const missing = (names: Names): string => `it does not deliver ${list(names)}`
	const extra = (names: Names): string =>
		`it delivers ${list(names)}, which the row does not declare`
	switch (d.kind) {
		case "missing":
			return missing(d.missing)
		case "extra":
			return extra(d.extra)
		case "both":
			return `${missing(d.missing)} and ${extra(d.extra)}`
	}
}

/**
 * Why recursion admission refused a definition (check/recursion), at the arm or clause that causes it. These are the
 * causes of a RecursionRefused CompileError (core/errors.ts): each member names the rule that refused and the facts
 * the refusal states, and its text is the refusal's sentence. Every field holds a declared name, a type label or a
 * number the description states, never a parameter value.
 *
 * - `armHead`: an arm whose head is not exactly the declared row (scan.ts): `missing` and `extra`, not both empty.
 * - `armAttachment`: an attachment made on an arm (scan.ts).
 * - `baseSelf`: a self source in a base arm (scan.ts).
 * - `nestedSelf`: a self source inside a stage nested in an arm (scan.ts).
 * - `approximateSource`: an approximate stage below an arm (scan.ts).
 * - `nonlinearFeedback`: a recursive arm reading self `selfReads` times, at least two (scan.ts).
 * - `selfNegation`: r.not(self) in a recursive arm (scan.ts).
 * - `selfExistence`: an existence of self, which grizzle writes and no author does, in a recursive arm (scan.ts).
 * - `recursiveAggregation`: an aggregate, or r.pack, over self in a recursive arm (scan.ts).
 * - `recursiveStep`: a recursive arm that reads self and, at any depth of a source it matches or negates, the
 *   recursion `inner` (scan.ts).
 * - `unionStep`: a recursive arm that reads self and, at any depth of a source it matches or negates, a union of
 *   `rules` rules (scan.ts).
 * - `unhashableState`: a state column whose type has no hash operator class (state.ts).
 * - `stateHeading`: arms delivering another heading than the state (state.ts conform).
 * - `inexactConversion`: a state column an arm delivers at a type that converts inexactly to the declared one
 *   (state.ts conform).
 * - `unnamedOrigin`: a correlation column of an attached recursion that names no parent variable (origin.ts).
 * - `unboundedState`: a state column computed from its own component with no admitted bound (termination.ts).
 * - `carrierOverflow`: a counter whose next value, `from` + `delta`, leaves its carrier's range min..max before its
 *   bound is checked (termination.ts).
 */
export type RecursionRefusal =
	| {
			readonly kind: "armHead"
			readonly recursion: string
			readonly arm: RecursionArm
			readonly row: Names
			readonly discrepancy: HeadDiscrepancy
	  }
	| {
			readonly kind: "armAttachment"
			readonly recursion: string
			readonly arm: RecursionArm
	  }
	| { readonly kind: "baseSelf"; readonly recursion: string }
	| { readonly kind: "nestedSelf"; readonly recursion: string }
	| { readonly kind: "approximateSource"; readonly recursion: string }
	| {
			readonly kind: "nonlinearFeedback"
			readonly recursion: string
			readonly selfReads: number
	  }
	| { readonly kind: "selfNegation"; readonly recursion: string }
	| { readonly kind: "selfExistence"; readonly recursion: string }
	| {
			readonly kind: "recursiveAggregation"
			readonly recursion: string
			readonly fold: "count" | "sum" | "mean" | "min" | "max" | "pack"
	  }
	| { readonly kind: "recursiveStep"; readonly recursion: string; readonly inner: string }
	| { readonly kind: "unionStep"; readonly recursion: string; readonly rules: number }
	| {
			readonly kind: "unhashableState"
			readonly recursion: string
			readonly column: string
			readonly type: string
	  }
	| {
			readonly kind: "stateHeading"
			readonly recursion: string
			readonly arm: RecursionArm
			readonly state: Names
			readonly heading: Names
	  }
	| {
			readonly kind: "inexactConversion"
			readonly recursion: string
			readonly arm: RecursionArm
			readonly column: string
			readonly delivered: string
			readonly declared: string
			readonly conversion: InexactConversion
	  }
	| {
			readonly kind: "unnamedOrigin"
			readonly recursion: string
			readonly column: string
	  }
	| {
			readonly kind: "unboundedState"
			readonly recursion: string
			readonly column: string
			readonly reads: Names
	  }
	| {
			readonly kind: "carrierOverflow"
			readonly recursion: string
			readonly column: string
			readonly type: string
			readonly from: bigint
			readonly delta: bigint
			readonly min: bigint
			readonly max: bigint
	  }

/** More columns, `count`, than PostgreSQL admits in one index, `limit` (INDEX_MAX_KEYS). */
export interface ColumnsFault {
	readonly kind: "columns"
	readonly count: number
	readonly limit: number
}

/** A text field, `field`, whose pattern proves no byte bound, the one datum with no bound. */
export interface UnboundedTextFault {
	readonly kind: "unboundedText"
	readonly field: string
}

/** A bytes field, `field`, which is stored only, with no equality. */
export interface StorageOnlyFault {
	readonly kind: "storageOnly"
	readonly field: string
}

/**
 * An exact field of any size, `type` (ir/desc.ts FieldDesc exact), numeric of no typmod at numeric's own limit, whose
 * widest value no index entry holds: its fix is `precision`, the types of a declared precision that hold its values
 * (schema/representability.ts exactKeyFault).
 */
export interface ExactValueFault {
	readonly kind: "exactValue"
	readonly field: string
	readonly type: string
	readonly precision: string
}

/**
 * An entry that can reach `bytes` in some order of its columns, above the B-tree limit `limit` (BTMaxItemSize,
 * schema/representability.ts btreeEntryBytes), and the bytes each of its columns' datums is counted at, in index order:
 * a text's is the byte bound its pattern and domain prove.
 */
export interface BtreeEntryFault {
	readonly kind: "btreeEntry"
	readonly bytes: number
	readonly limit: number
	readonly datums: ReadonlyArray<{ readonly field: string; readonly bytes: number }>
}

/** More than one range field, `fields`, which no native lowering serves. */
export interface RangesFault {
	readonly kind: "ranges"
	readonly fields: Names
}

/**
 * A GiST entry that can reach `bytes`, above the limit `limit` of a GiST entry, a quarter of a GiST page
 * (schema/representability.ts gistMaxItemSize).
 */
export interface GistEntryFault {
	readonly kind: "gistEntry"
	readonly bytes: number
	readonly limit: number
}

/** A GiST entry's scalar field, `field`, of a family no GiST operator class serves. */
export interface GistOperatorClassFault {
	readonly kind: "gistOperatorClass"
	readonly field: string
}

/**
 * A primary key that is the range `field` alone: a primary key WITHOUT OVERLAPS needs a scalar field beside its range,
 * so only a candidate key can be that range alone.
 */
export interface RangeAloneFault {
	readonly kind: "rangeAlone"
	readonly field: string
}

/**
 * A lookup's B-tree entry that can reach `bytes`, above the B-tree limit `limit`, past every column it leaves out as a
 * filter, for the columns it reads in their order or matches a prefix of, which only an index holding them serves and
 * a byte bound or a precision shrinks: each with its role and the bytes its datum is counted at
 * (schema/representability.ts sizedBy).
 */
export interface OrderedColumnsFault {
	readonly kind: "orderedColumns"
	readonly bytes: number
	readonly limit: number
	readonly columns: NonEmptyReadonlyArray<{
		readonly field: string
		readonly role: Exclude<EntryRole, "equality">
		readonly bytes: number
	}>
}

/** Why a B-tree entry over bounded datums is none (schema/representability.ts btreeEntry). */
export type BtreeFault = ColumnsFault | BtreeEntryFault

/** Why a GiST entry over bounded datums is none (schema/representability.ts gistEntry). */
export type GistFault = ColumnsFault | GistOperatorClassFault | GistEntryFault

/**
 * Why a key over fields has no representable index entry (schema/representability.ts keyLayout): its datums, then its
 * B-tree's and, for a range key, its GiST entry's faults.
 */
export type KeyFault =
	| BtreeFault
	| GistFault
	| UnboundedTextFault
	| StorageOnlyFault
	| ExactValueFault
	| RangesFault

/** Why a declared key has no representable index entry (schema/own.ts ownKey): a key's, or a primary key's range alone. */
export type DeclaredKeyFault = KeyFault | RangeAloneFault

/**
 * Why a derived relation's inherited key has no unique index entry (analysis/derived/keys.ts derivedKeyLayout): a
 * B-tree's alone, its range fields ordered datums of it (schema/representability.ts btreeKeyLayout).
 */
export type InheritedKeyFault = Exclude<
	KeyFault,
	RangesFault | GistOperatorClassFault | GistEntryFault
>

/**
 * Why an index the law model plans has no representable entry (laws/model/plan.ts): a key's, but a bytes field's,
 * which no law column is.
 */
export type LawIndexFault = Exclude<KeyFault, StorageOnlyFault>

/**
 * Why a lookup's index holds none of its columns (schema/representability.ts lookupEntry): its B-tree's or its GiST
 * entry's, a column of no bound it reads in its order, matches a prefix of or ranges, or B-tree columns it so reads that
 * overfill the entry (`orderedColumns`).
 */
export type LookupFault = BtreeFault | GistFault | UnboundedTextFault | OrderedColumnsFault

/**
 * Why a lookup that binds a text of no byte bound, `field`, by equality, binding no digest of it, has no index that
 * finds its rows (physical/indexes/engine.ts refusedUndigested), the index only filtering the text beside the columns
 * it holds, reading every row they find:
 * - `undeclaredDigest`: the text's relation declares no digest of it;
 * - `unreachedDigest`: it declares `digest`, which the read's lineage does not carry to the text it binds.
 */
export type DigestFault =
	| { readonly kind: "undeclaredDigest"; readonly field: string }
	| { readonly kind: "unreachedDigest"; readonly field: string; readonly digest: string }

/** A fold's running values, the before and after of its step and its end, by the fields that hold them. */
export interface RunningFields {
	readonly before: string
	readonly after: string
	readonly end: string
}

/**
 * Why a fold's running value, its `accumulator`, cannot ride its family's axes as itself, the axis's UNIQUE passing the
 * B-tree limit `limit` (laws/model/plan.ts FamilyPlanner #unboundedFold): the fold is the author's declaration, so the
 * fault names the bound its folded fields declare (ir/family.ts FoldCarrier):
 * - `precision`: a numeric of no precision, its widest value `bytes` with the axes' other columns; its fix a precision;
 * - `boundedText`: a text whose byte bound passes what the entry leaves it, its widest value `bytes` with the axes'
 *   other columns;
 * - `unboundedText`: a text of no byte bound;
 * a text's fix a byte bound of at most `largest`, the most bytes a text holds as itself beside the axes' other columns,
 * or its running values carried by their SHA-256 digests, generated fields over the fields `running` names.
 */
export type FoldFault =
	| {
			readonly kind: "precision"
			readonly accumulator: string
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly kind: "boundedText"
			readonly accumulator: string
			readonly bytes: number
			readonly limit: number
			readonly largest: number
			readonly running: RunningFields
	  }
	| {
			readonly kind: "unboundedText"
			readonly accumulator: string
			readonly limit: number
			readonly largest: number
			readonly running: RunningFields
	  }

/**
 * The conditions of unit-locality (analysis/theory/unit.ts), each a way a query's facts can leave one unit, which a
 * derived relation's definition must meet for the installation to store it (analysis/derived/storage.ts LiveReason
 * `notUnitLocal`):
 * - `unitKey`: a relation it reads leads its primary key with no fields of the unit's types;
 * - `split`: a match binds a relation's unit fields to other variables than its rule's unit, or to none;
 * - `negation`: a negation, or an existence, is not correlated at the unit;
 * - `aggregate`: an aggregate's groups do not hold the unit;
 * - `recursion`: a recursion's seeds deliver no unit, or a step does not carry it from self into its head;
 * - `shape`: it orders, takes, attaches, approximates or nests a query, reads a source no unit holds, or marks an
 *   existence in a head;
 * - `hidden`: its head does not deliver its unit, so its rows cannot be replaced by unit;
 * - `noUnit`: it reads no stored relation;
 * - `call`: it calls a declared function that is not immutable, or one whose body calls one that is not, or passes a
 *   call rows;
 * - `borrow`: a relation it reads sits in no declared unit, two sit in two, or the declared unit's key is wider than its
 *   own unit's, so no one exclusive borrow covers every write its rows follow;
 * - `reference`: it reads a relation of a sealed unit at a key no row of its own unit it matches reaches by a
 *   containment the schema states, so a later founding there could change its rows at a unit no write touched.
 */
export type UnitLocalityCondition =
	| "unitKey"
	| "split"
	| "negation"
	| "aggregate"
	| "recursion"
	| "shape"
	| "hidden"
	| "noUnit"
	| "call"
	| "borrow"
	| "reference"

/**
 * Why a definition's delta form bounds no upkeep (analysis/theory/upkeep.ts deltaBoundOf), the first condition it lacks,
 * and where:
 *
 * - `arms`: the probes cannot read it as arms (analysis/theory/query.ts liveArms): it folds, recurses, attaches, orders
 *   or takes;
 * - `match`: an arm matches what no table holds, a definition of several rules or a fold's groups, read as a query;
 * - `negation`: an arm negates a query, which no probe of one relation's key reads;
 * - `unreached`: a rule is no outermost rule of it, an import's, or a read of a holder its head's variables reach by no
 *   key nor seek, an existence test of one occurrence at one index descent whose changed rows name their facts by keys
 *   (analysis/theory/unit.ts StepBy `seek`), so a fact lost cannot be checked at the fact by one probe of each;
 * - `loss`: a fact a write may withdraw leaves a field of its heading free (analysis/theory/query.ts lostFacts), and its
 *   arms negate, so a served write may withdraw it;
 * - `open`: its delta form unchecked, `unreached` or `loss`, its arms negating nothing, so a closed form would be
 *   monotone, but a relation it holds is open or stored, so a served write removes a row of it, whose facts its upkeep
 *   could find only across the unit (ledger's UnsettledSitting over its two stored imports).
 */
export type UncheckedDelta =
	| { readonly reason: "arms"; readonly refusal: CompileReason }
	| { readonly reason: "match" }
	| { readonly reason: "negation" }
	| { readonly reason: "unreached"; readonly unreached: UnreachedRule }
	| { readonly reason: "loss" }
	| { readonly reason: "open"; readonly relation: string }

/**
 * Where a rule of a definition is unreached by keys from its head (UncheckedDelta `unreached`,
 * analysis/theory/upkeep.ts unreachedRule): a rule of a query it imports read beside its own (`imported`); a holder,
 * `relation`, its head reaches by no key (`unkeyed`), or by a successor or a probe (`step`, `by`); or a seek of
 * `relation` at the fields `at` whose changed rows name their facts by no key, the head variable `variable` bound by no
 * key from them (`seek`).
 */
export type UnreachedRule =
	| { readonly kind: "imported" }
	| { readonly kind: "unkeyed"; readonly relation: string }
	| { readonly kind: "step"; readonly relation: string; readonly by: "successor" | "probe" }
	| {
			readonly kind: "seek"
			readonly relation: string
			readonly at: ReadonlyArray<string>
			readonly variable: string
	  }

/** Where a rule is unreached by keys from its head, as a delta form's reason names it. */
export const unreachedRuleText = (u: UnreachedRule): string => {
	switch (u.kind) {
		case "imported":
			return "a rule of a query it imports is read beside its own"
		case "unkeyed":
			return `its head reaches ${u.relation} by no key`
		case "step":
			return `its head reaches ${u.relation} by a ${u.by}, not a key`
		case "seek":
			return `a row of ${u.relation} its head reaches by a seek at (${u.at.join(", ")}) names its facts by no key: ${u.variable} is bound by no key from them`
	}
}

/**
 * Why a call of a declared function is no fit for a stored relation's definition (analysis/derived/storage.ts
 * unfitCall): the schema declares it nowhere (`undeclared`); it is not immutable, but `volatility` (`volatile`); or a
 * function its body calls at any depth, `callee`, is not (`calls`).
 */
export type CallUnfit =
	| { readonly kind: "undeclared" }
	| { readonly kind: "volatile"; readonly volatility: Exclude<FunctionVolatility, "immutable"> }
	| {
			readonly kind: "calls"
			readonly callee: string
			readonly volatility: Exclude<FunctionVolatility, "immutable">
	  }

/** Why a call is no fit for a stored relation's definition, the clause after the function's name. */
const callUnfitText = (u: CallUnfit): string => {
	switch (u.kind) {
		case "undeclared":
			return "which this schema declares nowhere"
		case "volatile":
			return `which is ${u.volatility}`
		case "calls":
			return `whose body calls ${u.callee}, which is ${u.volatility}`
	}
}

/**
 * A condition of unit-locality a query lacks, and where: the first the walk met (analysis/theory/unit.ts), by its
 * `condition` (UnitLocalityCondition), each with the facts that name where:
 * - `unitKey`: `relation`'s primary key holds fewer than `fields` fields (`fewer`), or does not lead with `fields`
 *   fields of the types `first`'s does (`unlike`);
 * - `split`: the match `read` binds its unit field `field` to nothing or to no variable (`field`, `bound`), a rule's
 *   matches bind their unit fields to different variables (`matches`), or a union's rule reads no stored relation
 *   beside one that reads a unit (`union`);
 * - `negation`: a negation or an existence (`form`) of a relation or a query (`of`) is not correlated at the unit;
 * - `recursion`: it reads self outside a recursion's step (`self`), its seeds deliver no unit at its row's fields
 *   (`seeds`), or its step does not carry the unit from self into its head (`step`);
 * - `shape`: it reads a call of `fn` as a source (`callSource`), a query under a bind map (`bindMap`), a source of kind
 *   `source` (`source`), a query of a `stage` stage (`stage`), or a rule nests or attaches a query (`nests`);
 * - `hidden`: an aggregate reads a query whose head hides its unit (`aggregate`), a rule reads one beside another read
 *   of a unit (`beside`), or its head delivers no field that holds its unit (`head`);
 * - `noUnit`: it reads no stored relation (`stored`), or no relation a write changes (`changed`);
 * - `call`: its call of `fn` passes rows or a relation's existence (`passes`), or it calls `fn`, which is no fit
 *   (`unfit`, CallUnfit);
 * - `borrow`: `relation` sits in no declared unit (`unitless`), in `unit` where the first holder, `holder`, sits in
 *   `holderUnit` (`apart`), or the declared unit `unit`'s key `fields` is wider than its own, `own` (`wider`);
 * - `reference`: it reads `relation` of the sealed unit `unit` at `fields` where no relation of its own unit it
 *   matches holds that key by a containment the schema states.
 */
export type UnitLocality =
	| {
			readonly condition: "unitKey"
			readonly relation: string
			readonly fields: number
			readonly key: { readonly kind: "fewer" } | { readonly kind: "unlike"; readonly first: string }
	  }
	| {
			readonly condition: "split"
			readonly split:
				| {
						readonly kind: "field"
						readonly read: string
						readonly field: string
						readonly bound: "nothing" | "constant"
				  }
				| { readonly kind: "matches" }
				| { readonly kind: "union" }
	  }
	| {
			readonly condition: "negation"
			readonly form: "negation" | "existence"
			readonly of:
				| { readonly kind: "relation"; readonly relation: string }
				| { readonly kind: "query" }
	  }
	| { readonly condition: "aggregate" }
	| { readonly condition: "recursion"; readonly recursion: "self" | "seeds" | "step" }
	| {
			readonly condition: "shape"
			readonly shape:
				| { readonly kind: "callSource"; readonly fn: string }
				| { readonly kind: "bindMap" }
				| { readonly kind: "source"; readonly source: string }
				| { readonly kind: "stage"; readonly stage: string }
				| { readonly kind: "nests" }
	  }
	| { readonly condition: "hidden"; readonly hidden: "aggregate" | "beside" | "head" }
	| { readonly condition: "noUnit"; readonly reads: "stored" | "changed" }
	| {
			readonly condition: "call"
			readonly fn: string
			readonly call:
				| { readonly kind: "passes" }
				| { readonly kind: "unfit"; readonly unfit: CallUnfit }
	  }
	| {
			readonly condition: "borrow"
			readonly borrow:
				| { readonly kind: "unitless"; readonly relation: string }
				| {
						readonly kind: "apart"
						readonly relation: string
						readonly unit: string
						readonly holder: string
						readonly holderUnit: string
				  }
				| {
						readonly kind: "wider"
						readonly unit: string
						readonly fields: ReadonlyArray<string>
						readonly own: ReadonlyArray<string>
				  }
	  }
	| {
			readonly condition: "reference"
			readonly relation: string
			readonly unit: string
			readonly fields: ReadonlyArray<string>
	  }

/** Where a query lacks a condition of unit-locality, as manifest.json's report and a live relation's reason state it. */
export const unitLocalityText = (l: UnitLocality): string => {
	switch (l.condition) {
		case "unitKey":
			return l.key.kind === "fewer"
				? `${l.relation}'s primary key holds fewer than ${l.fields} fields`
				: `${l.relation}'s primary key does not lead with ${l.fields} field${l.fields === 1 ? "" : "s"} of the types ${l.key.first}'s does`
		case "split":
			switch (l.split.kind) {
				case "field":
					return `${l.split.read} binds its unit field ${l.split.field} to ${l.split.bound === "nothing" ? "nothing" : "no variable"}, so it reads beyond one unit`
				case "matches":
					return "a rule's matches bind their unit fields to different variables"
				case "union":
					return "a union's rule reads no stored relation beside one that reads a unit"
			}
		case "negation": {
			const what = l.of.kind === "relation" ? `of ${l.of.relation}` : "of a query"
			return `${l.form === "negation" ? "a negation" : "an existence"} ${what} is not correlated at the unit`
		}
		case "aggregate":
			return "an aggregate's groups do not hold the unit"
		case "recursion":
			switch (l.recursion) {
				case "self":
					return "it reads self outside a recursion's step"
				case "seeds":
					return "a recursion's seeds deliver no unit at its row's fields"
				case "step":
					return "a recursion's step does not carry the unit from self into its head"
			}
		case "shape":
			switch (l.shape.kind) {
				case "callSource":
					return `it reads a call of ${l.shape.fn} as a source, which no unit holds`
				case "bindMap":
					return "it reads a query under a bind map"
				case "source":
					return `it reads a ${l.shape.source} source, which no unit holds`
				case "stage":
					return `it reads a query of an ${l.shape.stage} stage`
				case "nests":
					return "a rule nests or attaches a query"
			}
		case "hidden":
			switch (l.hidden) {
				case "aggregate":
					return "an aggregate reads a query whose head hides its unit"
				case "beside":
					return "a rule reads a query whose head hides its unit beside another read of a unit"
				case "head":
					return "its head delivers no field that holds its unit"
			}
		case "noUnit":
			return l.reads === "stored"
				? "it reads no stored relation"
				: "it reads no relation a write changes"
		case "call":
			return l.call.kind === "passes"
				? `its call of ${l.fn} passes rows or a relation's existence, which no binding holds`
				: `it calls ${l.fn}, ${callUnfitText(l.call.unfit)}`
		case "borrow":
			switch (l.borrow.kind) {
				case "unitless":
					return `${l.borrow.relation} sits in no declared unit, so no borrow covers a write of its rows`
				case "apart":
					return `${l.borrow.relation} sits in unit ${l.borrow.unit} and ${l.borrow.holder} in ${l.borrow.holderUnit}, two borrows`
				case "wider":
					return `unit ${l.borrow.unit}'s key (${l.borrow.fields.join(", ")}) is wider than its own (${l.borrow.own.join(", ")}), so its rows at one unit read several of ${l.borrow.unit}'s`
			}
		case "reference":
			return `it reads ${l.relation} of sealed unit ${l.unit} at (${l.fields.join(", ")}) where no relation of its own unit it matches holds that key by a containment the schema states`
	}
}

/**
 * Why the installation reads a derived relation through its definition, never a table of its own
 * (analysis/derived/storage.ts):
 *
 * - `notUnitLocal`: its definition lacks a condition of unit-locality (`lacks`, the first analysis/theory/unit.ts
 *   storedUnit met): a fact of it may join rows of several units, which two writers may write at once, each blind to the
 *   other's, so no upkeep at one written unit could keep it exact;
 * - `unboundedUpkeep`: its upkeep at a written unit would re-derive its whole declared unit (`unit`), a delta of one row
 *   reading every row of the unit: its unit's key (`fields`) is no wider than the declared unit's, that unit is not
 *   sealed, so no write is known to write the whole unit (analysis/theory/frozen.ts foundedAt), and its delta form bounds
 *   no upkeep, checked or monotone over closed relations, which would read what a served write gains and withdraws by
 *   keys whatever the unit (`delta`, why not, UncheckedDelta);
 * - `recursion`: its definition recurses over its declared unit (`unit`, its unit's key `fields`), which no one write
 *   founds whole, so its upkeep at a written unit would derive the recursion again over every row of the unit, which no
 *   delta rule keeps;
 * - `unrepresentable`: its table could not hold its rows: derived analysis refused its heading or its keys, for
 *   `refusal`, a refusal its definition's reading never meets;
 * - `copy`: its rows are one relation's own (`relation`), projected onto a key of it, no condition stated, so a table of
 *   them would be a second copy of that relation's, which no reader reads more cheaply than the relation's key index,
 *   and its upkeep would cost every write of the relation for no reader's gain;
 * - `unserved`: no program the installation serves reaches it (schema/reach.ts ServedReach), so a table of it would serve
 *   no read: each law over it is judged on its definition at the keys a write touched, the keys an upkeep would
 *   re-derive it at, with no table written, no lost fact checked and no capture of the table; an installation serving no
 *   program holds every derived relation so (analysis/derived/storage.ts).
 */
export type LiveReason =
	| { readonly kind: "notUnitLocal"; readonly lacks: UnitLocality }
	| {
			readonly kind: "unboundedUpkeep"
			readonly unit: string
			readonly fields: NonEmptyReadonlyArray<string>
			readonly delta: UncheckedDelta
	  }
	| {
			readonly kind: "recursion"
			readonly unit: string
			readonly fields: NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "unrepresentable"; readonly refusal: CompileReason }
	| { readonly kind: "copy"; readonly relation: string }
	| { readonly kind: "unserved" }

/**
 * Why a table holds a derived relation no served read reaches, its schema's laws alone reaching it
 * (analysis/derived/storage.ts): a law judged on its definition would cost more than its upkeep, or could not be judged,
 * each class an open item of the judge that would take it (docs/open-work.md LAWS-NEED-*):
 * - `frozen`: its rows are frozen at the installation, so it has no upkeep, where a law on its definition would derive
 *   them again at every served write;
 * - `founded`: its unit is sealed, so its upkeep runs at the founding write alone, where a law on its definition would
 *   derive the unit's content again at every served write;
 * - `counted`: it counts one relation's rows at its unit (analysis/theory/upkeep.ts countedOf), so its upkeep moves a
 *   group's count by each row a write adds or removes, where a law on its definition would count the group again, and
 *   a containment over its aggregate is judged by no probe inside one unit (UnsupportedLawFamily, qti-pie's CnCount);
 * - `reference`: it reads a sealed unit's relation by reference (ir/unit.ts StoredUnit `references`), so the
 *   reference's founding runs no upkeep of it, where a law on its definition would be judged there too, joining rows of
 *   units no borrow of that write holds (BorrowRefused, qti-pie's StageAtPartEnd).
 */
export type LawsNeed = "frozen" | "founded" | "counted" | "reference"

/**
 * Why the installation stores a derived relation (analysis/derived/storage.ts): `served`, a program it serves reaches
 * it; or `laws`, its laws alone reach it and need its table, for `need` (LawsNeed).
 */
export type StoredFor =
	| { readonly kind: "served" }
	| { readonly kind: "laws"; readonly need: LawsNeed }

/**
 * A declaration a column's type names by its name that the schema holds none of: a domain or a variant, which a field
 * of the type holds as the schema declares it (schema/field-desc.ts declaredDescOf).
 */
export interface Undeclared {
	readonly kind: "domain" | "variant"
	readonly name: string
}

/**
 * Why derived analysis refused a derived relation (analysis/derived), the cause of a DerivedRefused CompileError
 * (core/errors.ts):
 * - `undeclared`: a field whose type is a domain or a variant the schema declares nowhere.
 * - `inheritedKey`: an inherited key narrower than the heading whose unique index entry is unrepresentable.
 * - `wholeHeading`: the whole heading, the one key when no narrower key is proven, whose unique index entry is
 *   unrepresentable.
 * - `oneFact`: a definition of at most one fact none of whose fields is a representable one-column key; `fault` is
 *   the first field's.
 * - `unitKey`: the primary key a stored table installs, its unit's fields `unit` and then its narrowest proven key's
 *   others, which no proven key holds, whose unique index entry is unrepresentable though each part's is.
 */
export type DerivedRefusal =
	| {
			readonly kind: "undeclared"
			readonly relation: string
			readonly field: string
			readonly declaration: Undeclared
	  }
	| {
			readonly kind: "inheritedKey"
			readonly relation: string
			readonly key: Names
			readonly fault: InheritedKeyFault
	  }
	| {
			readonly kind: "wholeHeading"
			readonly relation: string
			readonly key: Names
			readonly fault: InheritedKeyFault
	  }
	| {
			readonly kind: "oneFact"
			readonly relation: string
			readonly fields: readonly [string, ...Array<string>]
			readonly fault: InheritedKeyFault
	  }
	| {
			readonly kind: "unitKey"
			readonly relation: string
			readonly key: Names
			readonly unit: Names
			readonly fault: InheritedKeyFault
	  }

/** Why a query entry listed in a role's `write` is not writable (schema/entry.ts writableEntry). */
export type WritabilityReason =
	| { readonly kind: "notOneArm" }
	| { readonly kind: "headNotBareVariable"; readonly field: string }
	| { readonly kind: "noSupplyingOccurrence"; readonly candidates: number }
	| { readonly kind: "headFieldsShareAField"; readonly fields: ReadonlyArray<string> }
	| { readonly kind: "fieldNotFixed"; readonly field: string }
	| { readonly kind: "fixesWrittenField"; readonly field: string }
	| { readonly kind: "bindingNotVariableOrLiteral"; readonly field: string }
	| { readonly kind: "filterReadsFamily"; readonly field: string }
	| { readonly kind: "keyHoldsFamily"; readonly field: string }
	| { readonly kind: "generationOutsideHead"; readonly field: string }

/** What a role relation a write list names is: an ordinary, closed or derived whole entry, or a query entry. */
export type EntryKind = "relation" | "closed" | "derived" | "query"

/**
 * A rule of a role a description breaks (schema/world.ts admitRole at the builder, schema/own.ts ownRole at
 * ownership), the rule of a RoleRefused CompileError. A whole entry's rules and a query entry's base, which the types
 * name too, are Refused (core/refusals.ts):
 * - `entryOrdered`: a query entry that is an Ordered, not a Query.
 * - `entryParameters`: a query entry that reads the parameters `parameters`.
 * - `entryOutsideBase`: a query entry that reads `relation`, which the base lacks.
 * - `entryAttaches`: a query entry that attaches a nested relation.
 * - `entryApproximate`: a query entry that searches approximately.
 * - `entryContext`: a query entry that matches `context`, which the role does not declare: a role's Db holds facts of
 *   its declared contexts alone.
 * - `writeOutside`: writes naming `name`, no relation of the role.
 * - `writeKind`: writes naming a closed or derived whole entry.
 * - `writeUnwritable`: writes naming a query entry the writable-entry analysis refuses, for `why`.
 * - `writeTwice`: two written entries, `entries`, that both write the base relation `relation`, so each relation is
 *   written under one mode; the two by name in code point order, as a role's writes are checked (ir/desc.ts
 *   writtenNames).
 * - `writeClosed`: writes taking `entry`, which writes `relation`, a closed relation, to `write`: its facts are
 *   inserted, never changed or deleted, so a role writes it by `insert`, where it holds no DELETE or UPDATE.
 */
export type RoleRule =
	| { readonly kind: "entryOrdered"; readonly entry: string }
	| { readonly kind: "entryParameters"; readonly entry: string; readonly parameters: Names }
	| { readonly kind: "entryOutsideBase"; readonly entry: string; readonly relation: string }
	| { readonly kind: "entryAttaches"; readonly entry: string }
	| { readonly kind: "entryApproximate"; readonly entry: string }
	| { readonly kind: "entryContext"; readonly entry: string; readonly context: string }
	| { readonly kind: "writeOutside"; readonly name: string }
	| { readonly kind: "writeKind"; readonly name: string; readonly entryKind: "closed" | "derived" }
	| { readonly kind: "writeUnwritable"; readonly entry: string; readonly why: WritabilityReason }
	| {
			readonly kind: "writeTwice"
			readonly relation: string
			readonly entries: readonly [string, string]
	  }
	| { readonly kind: "writeClosed"; readonly entry: string; readonly relation: string }

/**
 * A rule of a login a description breaks (schema/world.ts loginBuilder at the builder, schema/own.ts ownLogin at
 * ownership), the rule of a LoginRefused CompileError:
 * - `roleBase`: a role over another base than the login's `base`.
 * - `roleName`: a role named as its login.
 * - `roleTwice`: a role already in the login `login`.
 * - `workloadOver`: a workload over `schema`, which is neither the login's `base`, nor a level of it, nor one of its
 *   roles (program/workload/login.ts).
 * - `programTwice`: two programs named `program` across the login's workloads, which a Db reaches by name.
 * - `mcp`: the login's MCP door (program/workload/mcp.ts) breaks the rule `rule` (McpRule).
 */
export type LoginRule =
	| { readonly kind: "roleBase"; readonly role: string; readonly base: string }
	| { readonly kind: "roleName"; readonly role: string }
	| { readonly kind: "roleTwice"; readonly role: string; readonly login: string }
	| { readonly kind: "workloadOver"; readonly schema: string; readonly base: string }
	| { readonly kind: "programTwice"; readonly program: string }
	| { readonly kind: "mcp"; readonly rule: McpRule }

/**
 * A rule of a login's MCP door a declaration breaks (program/workload/mcp.ts), the rule of a LoginRefused CompileError:
 * - `roles`: the login serves `count` roles, where a door serves exactly one, each tool its program alone.
 * - `live`: the program `program` is a live read, where every read a door serves is answered at its call's instant.
 * - `toolName`: the program `program` has a name no tool may take: one outside `[A-Za-z0-9_-]{1,64}`, the name model
 *   APIs accept, `read_resource`, the door's own tool, or `admission`, its admission read's.
 * - `toolMissing`: the tools state no entry for the login's program `program`.
 * - `toolExtra`: the tools state an entry `tool` that names no program of the login.
 * - `additive`: the write `program` is declared additive, yet `op`s rows of `relation`, which no additive write does.
 * - `admission`: the admission read is no answered read of the login's role: a write, a live read, or a read that
 *   takes the caller's input (a page's window or a key's values), by `why`.
 * - `resource`: the protected resource's declaration breaks its rule `fault` (text resource.ts).
 * - `resourceName`: the resource `name` is no name a door's resource may take: one of `[A-Za-z0-9_.-]`, not `.` or
 *   `..`, or it is stated twice.
 * - `appProfile`: the text resource `resource` states the media type of an app, `text/html;profile=mcp-app`, which only
 *   an app resource is served as.
 * - `appHtml`: the app `resource`'s HTML is no HTML document: its first text past white space is not `<!doctype html>`.
 * - `appOrigin`: the app `resource`'s CSP list `field` states `source`: an origin it does not take (core/door.ts
 *   isCspOrigin: `https://` and a host of lower-case labels, its first `*` for its subdomains, a port where stated, no
 *   path; a connection's also `wss://`), a setting of no setting's name (a letter, then letters, digits and `_`), or a
 *   source it states twice.
 * - `toolApp`: the program `program`'s tool names `resource` as its view, which is no app resource of the door.
 * - `appWrite`: the door's views call its reads alone, yet the write `program`'s tool is one a view may call (its
 *   visibility, or none's, holds `app`).
 * - `confirmField`: the write `program`'s confirmation form states its field `field` as no form may: a name outside
 *   `[A-Za-z0-9_-]{1,64}` (`name`), a name another of its fields takes (`twice`), or a choice stating one option's value
 *   twice (`value`).
 */
export type McpRule =
	| { readonly kind: "roles"; readonly count: number }
	| { readonly kind: "live"; readonly program: string }
	| { readonly kind: "toolName"; readonly program: string }
	| { readonly kind: "toolMissing"; readonly program: string }
	| { readonly kind: "toolExtra"; readonly tool: string }
	| {
			readonly kind: "additive"
			readonly program: string
			readonly op: "put" | "delete" | "update"
			readonly relation: string
	  }
	| { readonly kind: "admission"; readonly why: "write" | "live" | "input" }
	| { readonly kind: "resource"; readonly fault: ProtectedResourceFault }
	| { readonly kind: "resourceName"; readonly name: string }
	| { readonly kind: "appProfile"; readonly resource: string }
	| { readonly kind: "appHtml"; readonly resource: string }
	| {
			readonly kind: "appOrigin"
			readonly resource: string
			readonly field: AppCspField
			readonly source: CspSource
	  }
	| { readonly kind: "toolApp"; readonly program: string; readonly resource: string }
	| { readonly kind: "appWrite"; readonly program: string }
	| {
			readonly kind: "confirmField"
			readonly program: string
			readonly field: string
			readonly why: "name" | "twice" | "value"
	  }

/**
 * A rule of a role's scope a description breaks (schema/scope.ts ownerOf, schema/own.ts ownRole), the rule of a
 * ScopeRefused CompileError:
 * - `owner`: an owner that is no query reading the role's contexts and, from them, ordinary relations down an index,
 *   for `why`: `heading`, no rules stage of one head, the same fields in every arm, each a variable; `source`, a match of
 *   something but a context or an ordinary relation, a term but a variable or a literal, a filter reading a relation, or
 *   an interior or an attachment; `noContext`, an arm reading no context; `undetermined`, a relation read at no key
 *   prefix the contexts and the rows before it bind, or a head variable they do not bind.
 * - `noUnit`: an owner keyed by `unit`, which no level of the schema declares.
 * - `unit`: an owner of unit `unit` whose head `fields` is not its heading: an owner names keys of its unit.
 * - `unitType`: an owner whose head field `field` is bound at another type than unit `unit` keys it by.
 */
export type ScopeRule =
	| {
			readonly kind: "owner"
			readonly why: "heading" | "source" | "noContext" | "undetermined"
	  }
	| { readonly kind: "noUnit"; readonly unit: string }
	| { readonly kind: "unit"; readonly unit: string; readonly fields: Names }
	| { readonly kind: "unitType"; readonly unit: string; readonly field: string }

/**
 * A rule of a context's claims a description breaks (schema/world.ts admitContext), the rule of a ContextRefused
 * CompileError: `claimType`, a field whose descriptor is no claim type: text, uuid, boolean, an integer type, a
 * domain over one, or a closed handle.
 */
export type ClaimRule = { readonly kind: "claimType"; readonly field: string }

const list = (names: ReadonlyArray<string>): string => names.join(", ")

const conversionText = (conversion: InexactConversion, declared: string): string => {
	switch (conversion) {
		case "anotherType":
			return `another type than the declared ${declared}`
		case "anotherTypmod":
			return `another numeric typmod than the declared ${declared}, and a typmod cast rounds`
		case "unprovedRefinement":
			return `text not known to match the declared ${declared}, which only a checked narrowing would establish`
	}
}

/** A recursion refusal's capability. */
export const recursionRefusalText = (cause: RecursionRefusal): string => {
	switch (cause.kind) {
		case "armHead":
			return `recursion: a ${cause.arm} arm of ${cause.recursion} whose head is exactly the declared state (${list(cause.row)}); ${discrepancyText(cause.discrepancy)}, and a recursion is never a union of different headings because feedback identity is the complete state tuple`
		case "armAttachment":
			return `recursion: an attachment on a ${cause.arm} arm of ${cause.recursion}: an attachment is no part of the state the fixed point deduplicates; attach to the completed recursion instead`
		case "baseSelf":
			return `recursion: a self source in a base arm of ${cause.recursion}; the base is nonrecursive, and self is a source only of the definition's recursive arms`
		case "nestedSelf":
			return `recursion: a self source of ${cause.recursion} inside a stage nested in its arm; self is a source only of its own definition's recursive arms, so feedback never flows through another relation, and mutual recursion is not admitted`
		case "approximateSource":
			return `recursion: approximate source feeding ${cause.recursion}: approximate candidates are not a complete relation, and they never enter recursive feedback`
		case "nonlinearFeedback":
			return `recursion: nonlinear feedback: a recursive arm of ${cause.recursion} reads self ${cause.selfReads} times; PostgreSQL's recursive term admits one self-reference, and a nonlinear self-join has no admitted transformation into one`
		case "selfNegation":
			return `recursion: negation of the current relation: r.not(self) in a recursive arm of ${cause.recursion} is not monotone in the feedback; negate a fixed external relation or an earlier completed recursion instead`
		case "selfExistence":
			return `recursion: an existence of the current relation in a recursive arm of ${cause.recursion}: a recursive arm reads self through its one match, and PostgreSQL admits no recursive reference inside a subquery expression`
		case "recursiveAggregation":
			return `recursion: recursive aggregation: ${cause.fold === "pack" ? "r.pack" : cause.fold} over self in a recursive arm of ${cause.recursion} would fold one working-table batch, not the fixed point; precompute independent aggregates before feedback or aggregate the completed recursion afterward`
		case "recursiveStep":
			return `recursion: a recursive arm of ${cause.recursion} reads the recursion ${cause.inner}, which PostgreSQL computes once as a relation with no index, so the step would read all of it for every row it extends; carry ${cause.inner}'s state as columns of ${cause.recursion}'s own walk`
		case "unionStep":
			return `recursion: a recursive arm of ${cause.recursion} reads a union of ${cause.rules} rules, which PostgreSQL deduplicates before any join reaches it, so the step would read every rule whole for every row it extends; match each rule's relations in a recursive arm of its own`
		case "unhashableState":
			return `hashing: ${cause.type} state column ${cause.column} of recursive relation ${cause.recursion} has no hash operator class, and PostgreSQL deduplicates a recursive UNION only by hashing`
		case "stateHeading":
			return `recursion: ${cause.arm} arms of ${cause.recursion} delivering exactly the state (${list(cause.state)}), not (${list(cause.heading)})`
		case "inexactConversion":
			return `recursion: state column ${cause.column} of ${cause.recursion} delivered by its ${cause.arm} arm${cause.arm === "base" ? "s" : ""} as ${cause.delivered}, ${conversionText(cause.conversion, cause.declared)}; cast it to the declared representation with Type.cast, since a recursive column is never widened silently`
		case "unnamedOrigin":
			return `recursion: the attachment correlation column ${cause.column} of ${cause.recursion} names no parent variable its arms read, so the recursive arms cannot carry it in the state`
		case "unboundedState":
			return `recursion: unbounded computed state: state column ${cause.column} of ${cause.recursion} is computed from the current ${list(cause.reads)} with no admitted bound, so it can take a new value on every iteration however finite the graph is; keep the state to carrier values, or advance an integer counter by a literal step under a filter bounding its current value, such as Logic.lt(${cause.column}, n)`
		case "carrierOverflow":
			return `recursion: carrier overflow: state column ${cause.column} of ${cause.recursion} advances by ${cause.delta} from ${cause.from}, which the bound admits, to ${cause.from + cause.delta}, outside ${cause.type}'s range ${cause.min}..${cause.max}; the next value may not overflow before its bound is checked`
	}
}

/**
 * The fix a key past its index entry takes (docs/limits.md "Keys and indexes"): grizzle never holds a key's column by a digest of
 * its own, so the author bounds the field or keys by a digest the schema declares.
 */
const keyFix =
	"declare a byte bound (str.bytes(n)) or a precision, or key by an explicit digest field you declare (e.g. a generated Crypto.sha256(x))"

/** A fold refusal's fix: the bound its folded fields declare, a numeric's precision, or a text's byte bound or digests. */
const foldFixText = (fault: FoldFault): string => {
	switch (fault.kind) {
		case "precision":
			return "declare its precision, numeric(p, s), on the fields the fold steps and ends in"
		case "boundedText":
		case "unboundedText": {
			const { before, after, end } = fault.running
			return `declare a byte bound of at most ${fault.largest} bytes, the most a text holds as itself beside the axes' other columns, str.bytes(${fault.largest}), on the fields the fold steps and ends in; or carry its running values by their SHA-256 digests: declare generated fields Crypto.sha256(row.${before}), Crypto.sha256(row.${after}) and Crypto.sha256(row.${end}), and name them in the fold where ${before}, ${after} and ${end} stand`
		}
	}
}

/** What could carry a refused fold's axes past the B-tree limit: its widest value, or a text of no byte bound. */
const foldWidestText = (fault: FoldFault): string =>
	fault.kind === "unboundedText"
		? "a text of no byte bound"
		: `its widest value, ${fault.bytes} bytes with the axes' other columns,`

/** A fold fault's text after the fold's name, naming its fix (`foldFixText`). */
export const foldFaultText = (name: string, fault: FoldFault): string =>
	`${name}: its running value ${fault.accumulator} rides the family's axes as itself, and ${foldWidestText(fault)} could pass PostgreSQL's ${fault.limit}-byte B-tree limit there; ${foldFixText(fault)}`

/** Every fault of an index entry a refusal names: a declared key's, a lookup's and an undigested equality's. */
export type IndexFault = DeclaredKeyFault | LookupFault | DigestFault

/**
 * An index fault's text after the key's or index's name: the one text of each fault, a declared key's, an inherited
 * one's, a planned or created index's alike, an entry past its bound naming the fix (`keyFix`).
 */
export const keyFaultText = (name: string, fault: IndexFault): string => {
	switch (fault.kind) {
		case "columns":
			return `${name}: it has ${fault.count} fields, above PostgreSQL's limit of ${fault.limit} columns in one index (INDEX_MAX_KEYS)`
		case "unboundedText":
			return `${name}: field ${fault.field} is text whose pattern proves no byte bound, which no B-tree entry holds; ${keyFix}`
		case "undeclaredDigest":
			return `${name}: field ${fault.field} is text whose pattern proves no byte bound, which no B-tree entry holds, and the read binds it by equality, so no index finds its rows by it; declare a byte bound (str.bytes(n)), or a digest of it, a generated Crypto.sha256(row.${fault.field}) field, which every read that binds ${fault.field} by equality seeks by, rechecking ${fault.field} on the rows of its digest`
		case "unreachedDigest":
			return `${name}: field ${fault.field} is text whose pattern proves no byte bound, which no B-tree entry holds, and the read binds it by equality but not its digest ${fault.digest}: grizzle states ${fault.digest}'s equality wherever a rule equates ${fault.field} with a value, a constant, a parameter, another match's column, a term of its other values or a negation's correlation, carried by lineage through every query whose head copies ${fault.field}, and this read reaches ${fault.field} where no such equality stands: through a head that computes the text rather than copying it, a union an arm of which delivers another text, or an attachment's correlation with its parent; deliver ${fault.field} as its relation stores it, or declare a byte bound (str.bytes(n))`
		case "storageOnly":
			return `${name}: field ${fault.field} is bytea, which is stored only, with no equality, so no key or index holds it`
		case "exactValue":
			return `${name}: field ${fault.field} is ${fault.type} of any size, up to numeric's own limit, whose widest value no index entry holds; declare its precision: ${fault.precision}`
		case "btreeEntry":
			return `${name}: its B-tree entry can reach ${fault.bytes} bytes in some order of its columns, above PostgreSQL's ${fault.limit}-byte limit (${fault.datums.map((d) => `${d.field} ${d.bytes} bytes`).join(", ")}); ${keyFix}`
		case "orderedColumns":
			return `${name}: its B-tree entry can reach ${fault.bytes} bytes, above PostgreSQL's ${fault.limit}-byte limit, past every column it leaves out as a filter, for the columns it reads in their order or matches a prefix of (${fault.columns.map((c) => `${c.field} ${c.bytes} bytes, ${c.role === "order" ? "read in its order" : "a prefix matched"}`).join("; ")}); a byte bound (str.bytes(n)) or a precision on them that fits the entry admits it`
		case "ranges":
			return `${name}: a key with more than one range field (${fault.fields.join(", ")}) has no native lowering`
		case "gistEntry":
			return `${name}: its GiST entry can reach ${fault.bytes} bytes, above the ${fault.limit}-byte limit of a GiST entry, a quarter of a page, so a root split's downlinks fit one page; ${keyFix}`
		case "gistOperatorClass":
			return `${name}: field ${fault.field} has no btree_gist operator class`
		case "rangeAlone":
			return `${name}: it is the range ${fault.field} alone, which a primary key WITHOUT OVERLAPS never is; only a candidate key can be`
	}
}

/** A derived refusal's capability. */
export const derivedRefusalText = (cause: DerivedRefusal): string => {
	switch (cause.kind) {
		case "undeclared":
			return `a ${cause.declaration.kind} the schema declares; ${cause.declaration.name} is none`
		case "inheritedKey":
			return keyFaultText(
				`inherited key (${list(cause.key)}) of derived relation ${cause.relation}`,
				cause.fault
			)
		case "wholeHeading":
			return keyFaultText(
				`the whole heading (${list(cause.key)}) of derived relation ${cause.relation}, which proves no narrower key`,
				cause.fault
			)
		case "oneFact": {
			const [first] = cause.fields
			return `derived relation ${cause.relation} holds at most one fact, so any one of its fields (${list(cause.fields)}) is a key, but none has a representable unique index entry: ${keyFaultText(`inherited key (${first}) of derived relation ${cause.relation}`, cause.fault)}`
		}
		case "unitKey":
			return keyFaultText(
				`the primary key (${list(cause.key)}) of derived relation ${cause.relation}, its unit's fields (${list(cause.unit)}) beside its narrowest key, which none of its keys holds`,
				cause.fault
			)
	}
}

/** A refused write entry's reason in words. */
const unwritableText = (reason: WritabilityReason): string => {
	switch (reason.kind) {
		case "notOneArm":
			return "its definition is not one arm of one rule"
		case "headNotBareVariable":
			return `its head field ${reason.field} is not a bare variable`
		case "noSupplyingOccurrence":
			return reason.candidates === 0
				? "no occurrence of an ordinary relation supplies every head field"
				: `${reason.candidates} occurrences of ordinary relations supply its head fields, not exactly one`
		case "headFieldsShareAField":
			return `its head fields ${reason.fields.join(", ")} share one field of the written relation`
		case "fieldNotFixed":
			return `the written relation's field ${reason.field} is neither in the head nor fixed to a literal or a context field`
		case "fixesWrittenField":
			return `the written relation's field ${reason.field} is written by grizzle or the database, never by a write's facts, so neither a literal nor a context field fixes it: leave it out of the occurrence, or bind it to a head variable`
		case "bindingNotVariableOrLiteral":
			return `the written relation's field ${reason.field} is bound to neither a variable nor a literal`
		case "keyHoldsFamily":
			return `a key of the written relation holds its field ${reason.field}, which its family draws: no fact through the entry states it, so no write names or probes that key`
		case "generationOutsideHead":
			return `the written relation's key generation ${reason.field}, which the host fills from a fact's fields, stands outside the head or reads a field outside it: put it and every field it reads in the head`
		case "filterReadsFamily":
			return `its filter reads the written relation's field ${reason.field}, which its family draws: the owner's membership would move with member writes no write through the entry states, and no policy can judge the owner at its insert`
	}
}

const entryKindText: Readonly<Record<EntryKind, string>> = {
	relation: "an ordinary relation",
	closed: "a closed relation",
	derived: "a derived relation",
	query: "a query entry"
}

/** A role rule's sentence. */
export const roleRuleText = (rule: RoleRule): string => {
	switch (rule.kind) {
		case "entryOrdered":
			return `a query entry that is a Query, not an Ordered: take closes an order into a set; ${rule.entry} is an Ordered`
		case "entryParameters":
			return `a query entry that reads no parameter; ${rule.entry} reads ${list(rule.parameters)}`
		case "entryOutsideBase":
			return `a query entry over the base; ${rule.entry} reads ${rule.relation}, which the base lacks`
		case "entryAttaches":
			return `a query entry of one flat heading; ${rule.entry} attaches`
		case "entryApproximate":
			return `a query entry that searches nothing approximately; ${rule.entry} does`
		case "entryContext":
			return `a query entry matching only the contexts the role declares; ${rule.entry} matches ${rule.context}, which it does not declare`
		case "writeOutside":
			return `writes of the role's relations; ${rule.name} is none of them`
		case "writeKind":
			return `writes of ordinary relations and query entries; ${rule.name} is ${entryKindText[rule.entryKind]}`
		case "writeUnwritable":
			return `a writable query entry ${rule.entry}; ${unwritableText(rule.why)}`
		case "writeTwice":
			return `one writable entry per base relation; ${rule.entries[0]} and ${rule.entries[1]} both write ${rule.relation}`
		case "writeClosed":
			return `writes by write of open relations, each declared mutable inside a unit; ${rule.entry === rule.relation ? rule.relation : `${rule.entry} writes ${rule.relation}, which`} is closed, its facts inserted and never changed or deleted: write it by insert`
	}
}

/** A login rule's sentence. */
export const loginRuleText = (rule: LoginRule): string => {
	switch (rule.kind) {
		case "roleBase":
			return `roles over the login's base ${rule.base}; ${rule.role} is not`
		case "roleName":
			return `a role named apart from its login; ${rule.role} is not`
		case "roleTwice":
			return `a role in exactly one login; ${rule.role} is in login ${rule.login}`
		case "workloadOver":
			return `a workload over the login's base ${rule.base}, a level of it, or one of its roles; one is over ${rule.schema}`
		case "programTwice":
			return `programs of distinct names across the login's workloads; two are named ${rule.program}`
		case "mcp":
			return `an MCP door's ${mcpRuleText(rule.rule)}`
	}
}

/** An MCP door's rule in words (McpRule), after "an MCP door's". */
const mcpRuleText = (rule: McpRule): string => {
	switch (rule.kind) {
		case "roles":
			return `login serves exactly one role, its tools its programs; this one serves ${rule.count}`
		case "live":
			return `reads are answered at their call's instant; ${rule.program} is a live read`
		case "toolName":
			return `tools are named by [A-Za-z0-9_-]{1,64}, never read_resource or admission, the door's own; ${rule.program} is not`
		case "toolMissing":
			return `tools state each program of the login; ${rule.program} has no entry`
		case "toolExtra":
			return `tools name programs of the login; ${rule.tool} names none`
		case "additive":
			return `additive writes only insert; ${rule.program} is declared additive and ${rule.op}s rows of ${rule.relation}`
		case "admission":
			return `admission is an answered read of the login's role that takes no input; it is ${admissionWords[rule.why]}`
		case "resource":
			return `protected resource is canonical (${protectedResourceFaultText(rule.fault)})`
		case "resourceName":
			return `resources are named once each by [A-Za-z0-9_.-], never . or ..; ${rule.name} is not`
		case "appProfile":
			return `apps alone are served as text/html;profile=mcp-app; the text resource ${rule.resource} states it`
		case "appHtml":
			return `apps are HTML documents, led by <!doctype html>; ${rule.resource} is not`
		case "appOrigin":
			return `apps list each source once, an origin https:// (or wss:// for a connection) and a host of lower-case labels, its first * for its subdomains, a port where stated, no path, or a setting named by a letter, then letters, digits and _; ${rule.resource}'s ${rule.field} lists ${rule.source.kind === "origin" ? `the origin ${rule.source.origin}` : `the setting ${rule.source.name}`}`
		case "toolApp":
			return `tools show views among the door's app resources; ${rule.program}'s names ${rule.resource}, which is none`
		case "appWrite":
			return `views call only reads where apps is "reads"; the write ${rule.program} is a tool a view may call: make its visibility ["model"], or state apps "readsAndWrites"`
		case "confirmField":
			return `confirmation forms name each field once by [A-Za-z0-9_-]{1,64}, a choice's option values each once; ${rule.program}'s field ${rule.field} ${confirmFieldWords[rule.why]}`
	}
}

/** How a confirmation form's field breaks its rule, in words. */
const confirmFieldWords: {
	readonly [W in Extract<McpRule, { readonly kind: "confirmField" }>["why"]]: string
} = {
	name: "is named outside it",
	twice: "is named twice",
	value: "states an option's value twice"
}

/** What an admission read is that no door admits, in words. */
const admissionWords: {
	readonly [W in Extract<McpRule, { readonly kind: "admission" }>["why"]]: string
} = {
	write: "a write",
	live: "a live read",
	input: "a read of the caller's input, a page's window or a key's values"
}

/** A protected resource's fault in words (text resource.ts ProtectedResourceFault). */
const protectedResourceFaultText = (fault: ProtectedResourceFault): string => {
	switch (fault.kind) {
		case "resource":
			return `its URI breaks the rule ${fault.fault}`
		case "wellKnown":
			return "it is no well-known URI"
		case "authorizationServer":
			return `its authorization server ${fault.at} breaks the rule ${fault.fault}`
		case "authorizationServerTwice":
			return `it names each authorization server once; ${fault.uri} twice`
		case "scope":
			return `its scope ${fault.at} breaks the rule ${fault.fault}`
		case "scopeTwice":
			return `it names each scope once; ${fault.scope} twice`
	}
}

/**
 * Why a generated field's expression is refused: it reads generated field `read` (itself among them), which no
 * generation expression reads, as PostgreSQL's never does; it reads an input beyond its own row, `input` the description
 * kind of the first in expression order; its type `expression` is not the field's declared `declared` (each a type
 * label) but for what the column's domain checks, with no implicit cast, or shares no value with it (`disjoint`); or it is
 * stable, which PostgreSQL never stores (`stable`).
 */
export type GeneratedRule =
	| { readonly kind: "readsGenerated"; readonly read: string }
	| {
			readonly kind: "notRowLocal"
			readonly input: "var" | "param" | "parent" | "value" | "absent" | "exists" | "call"
	  }
	| { readonly kind: "type"; readonly declared: string; readonly expression: string }
	| { readonly kind: "disjoint"; readonly declared: string; readonly expression: string }
	| { readonly kind: "stable" }
	| { readonly kind: "notNfc"; readonly operation: string }
	| {
			readonly kind: "keyReadsUnwritten"
			readonly read: string
			readonly writing: Extract<WritingKind, "drawn" | "accumulated" | "place" | "instant">
	  }

/** What each input beyond a row is, in a generated field's refusal. */
const rowInputWords: {
	readonly [I in Extract<GeneratedRule, { readonly kind: "notRowLocal" }>["input"]]: string
} = {
	var: "a query variable",
	param: "a parameter",
	parent: "a parent column",
	value: "a domain's value",
	absent: "a relational negation",
	exists: "a relational existence",
	call: "a declared function's call, which PostgreSQL alone evaluates"
}

/** A generated field rule's sentence. */
export const generatedRuleText = (rule: GeneratedRule): string => {
	switch (rule.kind) {
		case "readsGenerated":
			return `reads ${rule.read}, a generated field; a generation expression reads its row's other fields, never a generated one`
		case "notRowLocal":
			return `reads ${rowInputWords[rule.input]}; a generation expression reads its own row and closed relations only`
		case "type":
			return `its expression is ${rule.expression}, not its declared ${rule.declared}: a generation expression is of its column's type, but for the pattern and byte bound its column's domain checks, with no implicit cast`
		case "disjoint":
			return `its expression is ${rule.expression}, of which no value is its declared ${rule.declared}: its column's domain would refuse every row, so none could ever be written`
		case "stable":
			return "its expression is stable, reading a setting of its session, as a conversion to money reads lc_monetary; PostgreSQL stores a generated column only by an immutable expression"
		case "notNfc":
			return `its expression's ${rule.operation} may join texts in Unicode Normalization Form C into one in none (a combining mark after a base letter), which its column would refuse at a lawful write; grizzle never normalizes a text, so state its operands' patterns so each join falls at a normalization boundary (the text after it starting with a stable starter, a code point of combining class 0 that composes with nothing before it, or the text before it ending in one that composes with nothing after it), or write the field as a caller field normalized where it is written`
		case "keyReadsUnwritten":
			return `is in its relation's primary key and reads ${rule.read}, a ${rule.writing} field; a key generation reads its row's caller fields alone, the heads a put, a delete or a get states its key by`
	}
}

/**
 * Why an instant is refused (ir/instant.ts): a clock, an instant no containment carries, outside its relation's primary
 * key, where no child orders it (`clockOutsideKey`), or first in it, its child no field (`childless`); an insert that
 * stamps a clock at a child holding an instant `stamped` it also stamps (`childStamped`); a write that adds rows states a clock, which the database's clock
 * alone stamps (`clockStated`); a put or a delete leaves an instant of its rows out, which only an insert stamps, where it
 * states every instant from a stored one, a term of instant's type (`unstated`); an insert leaves out a reference that no one clock stamps (`unstampable`), or one
 * whose clock `clock` its statement does not stamp (`clockUnstamped`); or one call would stamp the clock `clock` in more
 * than one statement, each reading its own head, in two strata or in a stratum of several statements (`stampedApart`);
 * or a migration adds a clock to a table that holds rows under a primary key, `key`, that does not hold the old one,
 * `held`, beside the clock, so the one instant every stored row takes would not keep them apart (`addedOverRows`).
 */
export type InstantRule =
	| { readonly kind: "clockOutsideKey" }
	| { readonly kind: "childless" }
	| { readonly kind: "childStamped"; readonly stamped: string }
	| { readonly kind: "clockStated"; readonly op: "insert" | "put" }
	| { readonly kind: "unstated"; readonly op: "put" | "delete" }
	| { readonly kind: "unstampable" }
	| { readonly kind: "clockUnstamped"; readonly clock: string }
	| {
			readonly kind: "stampedApart"
			readonly clock: string
			readonly apart: "strata" | "statements"
	  }
	| {
			readonly kind: "addedOverRows"
			readonly key: NonEmptyReadonlyArray<string>
			readonly held: NonEmptyReadonlyArray<string>
	  }

/**
 * Why a place is refused (ir/instant.ts PlaceHead): as the schema declares it, outside its relation's primary key
 * (`outsideKey`), first in it, its group no field (`groupless`), or before another of its fields (`notLast`); carried
 * into another relation's place by containments that reach no one place at one group (`unreached`); ordered by
 * a field, no key of its relation within its
 * group and that field, `key` the one that would order each group's stored rows (`byUnkeyed`). As a write writes it: a
 * put or a delete writes its relation's rows (`written`); its group holds a field the same insert stamps, `stamped`
 * (`groupStamped`); or one call would stamp it in more than one statement, each reading its own head, in two strata or
 * in a stratum of several statements (`stampedApart`); a place reference's insert stamps the place `place` in a stratum
 * that inserts none of its relation (`placeUnstamped`). As a migration adds it to a table holding rows, unordered, where
 * the new primary key `key` does not hold the old one, `held`, so 0 on every stored row would meet at it
 * (`addedOverRows`).
 */
export type PlaceRule =
	| { readonly kind: "outsideKey" }
	| { readonly kind: "groupless" }
	| { readonly kind: "notLast" }
	| { readonly kind: "unreached" }
	| { readonly kind: "byUnkeyed"; readonly key: NonEmptyReadonlyArray<string> }
	| { readonly kind: "written"; readonly op: "put" | "delete" }
	| { readonly kind: "groupStamped"; readonly stamped: string }
	| { readonly kind: "stampedApart"; readonly apart: "strata" | "statements" }
	| { readonly kind: "placeUnstamped"; readonly place: string }
	| {
			readonly kind: "addedOverRows"
			readonly key: NonEmptyReadonlyArray<string>
			readonly held: NonEmptyReadonlyArray<string>
	  }

/** When a stratum is one statement, as the refusal of a stamp its statements would read apart says
 * (write/schedule/plan.ts realizationOf). */
const oneStatement =
	"a stratum is one statement only where each table it writes takes one operation of one statement and none is written through a query entry, so write a put or a delete of a table it inserts, and any write of statements of its own, in another stratum (ChangeSet.sequence)"

/** A place rule's sentence. */
export const placeRuleText = (rule: PlaceRule): string => {
	switch (rule.kind) {
		case "outsideKey":
			return "a place stands last in its relation's primary key, whose fields before it are the group it numbers"
		case "groupless":
			return "a place stands in its relation's primary key after its group, at least one field: a place first in its key would number every row of its relation as one group, which every writer meets"
		case "notLast":
			return "a place stands last in its relation's primary key, so the key is its group and its place, one row at each place"
		case "placeUnstamped":
			return `a place reference takes the stamp ${rule.place} gives its owner's row in the same call, and this stratum inserts no row of its owner: insert the owner beside it in the same stratum`
		case "unreached":
			return "a place that a containment carries into another relation's place is a reference to that place, so every containment that carries it reaches one relation's own place and pairs each field of that place's group with the same field of the reference's row: contain the reference beside its group in its owner's place, or declare it a natural the caller states"
		case "byUnkeyed":
			return `a place.by(field)'s group and field hold a key of its relation, so a migration that adds the place orders each group's stored rows totally, and none is within (${rule.key.join(", ")}): declare that key, or declare the place unordered`
		case "written":
			return `a place's relation is written by inserts alone, which keep each group's places gapless from 0, and ${rule.op === "put" ? "a put would state a place" : "a delete would leave a gap"}: write the relation by insert`
		case "groupStamped":
			return `a place's group is stated, never stamped by the same insert, and ${rule.stamped} is: state it from a stored value, or stamp it in an earlier stratum`
		case "stampedApart":
			return `one call stamps a place in one statement, whose every row in a group shares one place, and this one would stamp it ${rule.apart === "strata" ? "in two strata: stamp it in one stratum" : `in a stratum of several statements: ${oneStatement}`}`
		case "addedOverRows":
			return `an unordered place a migration adds to a table that holds rows is 0 on every stored row, which keeps them apart at the new primary key only where it holds the old one, and (${rule.key.join(", ")}) does not hold (${rule.held.join(", ")}): declare it place.by(field), a field that orders each group's stored rows, or add it under the old key's fields`
	}
}

/** An instant rule's sentence. */
export const instantRuleText = (rule: InstantRule): string => {
	switch (rule.kind) {
		case "clockOutsideKey":
			return "a clock, an instant no containment carries into another relation's, stands in its relation's primary key, whose fields before it are the child it orders"
		case "childless":
			return "a clock stands in its relation's primary key after its child, at least one field: an instant first in its key would order every row of its relation as one child, which every writer meets and no shard splits"
		case "childStamped":
			return `a clock's child is stated, never stamped by the same insert, and ${rule.stamped} is: state it from a stored instant, or stamp it in an earlier stratum`
		case "clockStated":
			return `a clock is stamped by the database's clock alone, and ${rule.op === "insert" ? "an insert" : "a put"} states it: leave it out of the insert's rows, which stamps it`
		case "unstated":
			return `${rule.op === "put" ? "a put" : "a delete"} states every instant of its rows from a stored instant, which only a query's term of an instant field holds, never a row a caller passes: write it from a query`
		case "unstampable":
			return "a reference an insert leaves out is stamped by the one clock its containments reach, at a child they carry its row to, and this one's reach none, or two: state it from a stored instant"
		case "clockUnstamped":
			return `a reference an insert leaves out takes the instant its statement stamps ${rule.clock} with, and no insert of that stratum stamps ${rule.clock}: insert it in the same stratum, or state the reference from a stored instant`
		case "stampedApart":
			return `one call stamps ${rule.clock} in one statement, whose every row at a child shares one instant, and this one would stamp it ${rule.apart === "strata" ? "in two strata: stamp it in one stratum, and read it back as a stored instant after" : `in a stratum of several statements: ${oneStatement}, and read the stamp back there as a stored instant`}`
		case "addedOverRows":
			return `a clock a migration adds to a table that holds rows takes the migration's one instant on every stored row, which keeps them apart at the new primary key only where it holds the old one beside the clock, and (${rule.key.join(", ")}) does not hold (${rule.held.join(", ")}): add the clock under the old key's fields, or re-key the table in a migration of its own`
	}
}

/** Why an owner is refused, in a scope rule's sentence. */
const ownerBreakText: {
	readonly [W in Extract<ScopeRule, { readonly kind: "owner" }>["why"]]: string
} = {
	heading: "its rules find no one head, the same fields in every arm, each by a variable",
	source:
		"it matches something but a context or an ordinary relation, binds a term but a variable or a literal, filters by a relation, or nests an interior or an attachment",
	noContext: "an arm of it reads no context",
	undetermined:
		"it reads a relation at no key prefix the contexts and the rows before it bind, or finds a value they do not bind"
}

/** A scope rule's sentence. */
export const scopeRuleText = (rule: ScopeRule): string => {
	switch (rule.kind) {
		case "owner":
			return `an owner read from the role's contexts and, from them, down an index; ${ownerBreakText[rule.why]}`
		case "noUnit":
			return `an owner of a unit the schema declares; no level declares unit ${rule.unit}`
		case "unit":
			return `an owner whose head is its unit's heading, the keys it names; (${rule.fields.join(", ")}) is not unit ${rule.unit}'s`
		case "unitType":
			return `an owner whose head holds unit ${rule.unit}'s keys; its field ${rule.field} is bound at another type than ${rule.unit} keys by`
	}
}

/** A claim rule's sentence. */
export const claimRuleText = (rule: ClaimRule): string =>
	`a claim of text, uuid, bool, int2, int4 or int8, a domain over one, or a closed handle; field ${rule.field} is none`

/**
 * A family by its slots, as the compiler holds it and a refusal names it: its owner relation and its count field,
 * fin(owner, count). One count counts one family, so the two name it (ir/law.ts familyKey keys it).
 */
export interface FamilyName {
	readonly owner: string
	readonly count: string
}

/** fin(O, n), as a refusal spells a family. */
const familyNameText = (f: FamilyName): string => `${f.owner}.${f.count}`

/**
 * Where an UnfillableField's column reads its source: along a family's owner axis (its owner's column), its predecessor
 * axis (the member before it), its last axis (its owner's last member's), or its own row (a fold's step value or
 * selection, or a generated field it reads).
 */
export type FillAxis = "owner" | "predecessor" | "last" | "row"

/**
 * Why a column's source is filled only after the column, so no write can fill the column (ir/fill.ts):
 * - `afterMembers`: its owner fills the source only after its members: a fold's end, a copy along a last axis, or a
 *   column read from one;
 * - `countedFill`: the counted family `family` fills the source on its own, after the nested write that writes the row
 *   and apart from every other family, so only that family's own members and ends may read it;
 * - `cycle`: the source reads the column back through its row's own columns, so no order fills either;
 * - `unreached`: no fill that writes the column writes the source: a column of another family the row belongs to;
 * - `stamped`: the write's statement stamps the source, as it writes the row, after the host fills the column: a place
 *   or a clock its insert leaves out, a member's field its group carries from one, or a generated field over one, which
 *   no row the host fills holds;
 * - `claimed`: the query entry writing the source's row fixes it to a claim, which the write's statement reads from the
 *   claims as it writes the row, after the host fills the column, or a generated field over one, which no row the host
 *   fills holds.
 */
export type FilledLater =
	| { readonly kind: "afterMembers" }
	| { readonly kind: "countedFill"; readonly family: FamilyName }
	| { readonly kind: "cycle" }
	| { readonly kind: "unreached" }
	| { readonly kind: "stamped" }
	| { readonly kind: "claimed" }

/** Why a column's source is filled after it, as its refusal's clause. */
const filledLaterText = (later: FilledLater): string => {
	switch (later.kind) {
		case "afterMembers":
			return "a column its owner fills only after its members, a fold's end, a copy along a last axis or one read from them: copy a column the owner fills before its members"
		case "countedFill":
			return `a column the counted family ${familyNameText(later.family)} fills on its own, after the nested write and apart from every other family's fill: read it only from that family's own members and ends`
		case "cycle":
			return "a column that reads it back through the row's own columns, so no order fills either"
		case "unreached":
			return "a column no fill that writes it reaches, another family's: read a column of this family or of the row's caller"
		case "stamped":
			return "a column the write's statement stamps as it writes the row, after the host fills this one, which no row the host fills holds: read a column the caller states, or write the row from a stored one"
		case "claimed":
			return "a column the query entry writing its row fixes to a claim, which the write's statement reads from the claims as it writes the row, after the host fills this one: read a column the entry's head states, or write the row whole"
	}
}

/** An UnfillableField's sentence: the column, the source it reads along its axis of its family, and why it is later. */
export const unfillableText = (fill: {
	readonly relation: string
	readonly field: string
	readonly law: LawId
	readonly axis: FillAxis
	readonly family: FamilyName
	readonly source: { readonly relation: string; readonly column: string }
	readonly later: FilledLater
}): string =>
	`${fill.relation}.${fill.field}, filled by law ${fill.law}, reads ${fill.source.relation}'s ${fill.source.column} ${fill.axis === "row" ? "on its own row" : `along the ${fill.axis} axis`} of ${familyNameText(fill.family)}, ${filledLaterText(fill.later)}`

/**
 * Why no write fills a relation's rows, or removes them whole (analysis/theory/fill.ts):
 * - `nestingCycle`: the sequences `families` nest each other in a cycle, an ordered family over its own relation among
 *   them, so every row of the cycle is nested under another and none is written first;
 * - `unitCycle`: the families `families`, ordered or counted, nest relations in a cycle below `root`, a relation that
 *   owns a family and is no family's member, whose delete removes every row nested under its rows through every family:
 *   a row the cycle nests may be nested again under a row the delete reaches, or under another unit's, so the rows
 *   below a deleted row are no set of whole groups, and no owner-by-owner removal takes them.
 */
export type UnwritableCause =
	| { readonly kind: "nestingCycle"; readonly families: ReadonlyArray<FamilyName> }
	| {
			readonly kind: "unitCycle"
			readonly root: string
			readonly families: ReadonlyArray<FamilyName>
	  }

/** An UnwritableRelation's sentence. */
export const unwritableRelationText = (relation: string, cause: UnwritableCause): string => {
	const families = cause.families.map(familyNameText).join(", ")
	switch (cause.kind) {
		case "nestingCycle":
			return `no write fills ${relation}: the sequences ${families} nest each other in a cycle, so every row of them is nested under another and none is written first`
		case "unitCycle":
			return `no delete removes ${relation}'s rows whole: the families ${families} nest relations below ${cause.root} in a cycle, so a row a delete of ${cause.root} reaches may be nested again under another of its rows or another unit's, and the rows below are no set of whole groups`
	}
}

/** A column of a relation, as a refusal names it. */
export interface ColumnName {
	readonly relation: string
	readonly column: string
}

/**
 * A column a write changes on rows already stored: a field of a relation it puts, one its caller writes or one
 * generated from them (`put`); a column an edit of a family the relation owns draws on the owner, the family's count or
 * a column its last axis carries, a fold's end or a last copy (`owner`); or a column an edit of a family the relation is
 * a member of draws again on its members, an index or a copy along the owner or the predecessor axis (`member`).
 */
export interface ChangedColumn extends ColumnName {
	readonly by: "put" | "owner" | "member"
}

/**
 * A value a family draws from a column of its member's row only when that row is written: a fold's step or selection
 * (`fold`), a predecessor copy (`predecessor`), a last copy on its owner (`last`), a tree node's copy of its parent's
 * (`tree`), or a member's copy of its owner's column where an ordered edit re-places the owner's row, which no cascade
 * follows (`owner`). `column` is the column the value is drawn into, on `relation`.
 */
export interface DerivedReader extends ColumnName {
	readonly kind: "fold" | "predecessor" | "last" | "tree" | "owner"
	readonly family: FamilyName
}

/** A derived value, as a refusal names it. */
const derivedReaderText = (reader: DerivedReader): string => {
	const at = `${reader.relation}.${reader.column}`
	const family = familyNameText(reader.family)
	switch (reader.kind) {
		case "fold":
			return `the fold over ${family}, whose end is ${at},`
		case "predecessor":
			return `the predecessor copy ${at} of ${family}`
		case "last":
			return `the last copy ${at} of ${family}`
		case "tree":
			return `the copy ${at} of each node's parent along the tree ${family}`
		case "owner":
			return `the copy ${at} of its owner's along ${family}, whose owner an ordered edit deletes and inserts again,`
	}
}

/**
 * Why grizzle cannot draw again a value a change leaves stale: the change is a put whose rows a query states, which the
 * host never sees (`query`), or such a put's cascade carries its change into rows of `relation`, which a refill
 * rewrites, drawing each row as the ChangeSet leaves it (`queryCascade`); the refills the change needs reach a family
 * they refill again, `refills` in the order each reaches the next, so no order of them draws every value once
 * (`cycle`); the refill would change the rows of `relation`, which is immutable: the family's members, which it updates
 * in place, or its owner, whose family is fixed when it is inserted (`immutable`); or the value is one of the tree
 * `tree`'s, a node's copy of its parent's, a sibling's predecessor copy or fold, or a parent's end or last copy, which
 * grizzle draws only when the node is written (`tree`); the value reads what the refill of `refill` itself changes, an
 * owner's end or last copy or a member's predecessor copy or fold, which grizzle does not refill again in turn
 * (`chained`); or the value is one of `family`'s, which a family member's put or delete reaches through an owner axis,
 * or an edit's or an append's recount of its owner reaches beyond its own family's members' copies (`edit`). Or no
 * statement of the stratum draws it: a plain relation's put reaches it by a cascade through the rows of `relation`, a
 * member the stratum puts or deletes too (`passed`); a member's write reaches it on rows of `relation`, which the
 * stratum puts or deletes too (`rewritten`); or it is reached from the edits of both `relations`, and a member is
 * refilled in the statement of one edited relation (`edits`).
 */
export type StaleCause =
	| { readonly kind: "query" }
	| { readonly kind: "queryCascade"; readonly relation: string }
	| { readonly kind: "cycle"; readonly refills: NonEmptyReadonlyArray<FamilyName> }
	| { readonly kind: "immutable"; readonly relation: string }
	| { readonly kind: "tree"; readonly tree: FamilyName }
	| { readonly kind: "chained"; readonly refill: FamilyName }
	| { readonly kind: "edit"; readonly family: FamilyName }
	| { readonly kind: "passed"; readonly relation: string }
	| { readonly kind: "rewritten"; readonly relation: string }
	| { readonly kind: "edits"; readonly relations: readonly [string, string] }

/**
 * What a StaleDerivedRead's change does to the value `reader` and why grizzle cannot draw it again, of a write of
 * `member`: the value reads the change, or, of a put from a query whose cascade reaches rows a refill rewrites
 * (`queryCascade`), `reader` is the value of the refill that rewrites them.
 */
const staleCauseText = (member: string, reader: DerivedReader, cause: StaleCause): string => {
	const value = derivedReaderText(reader)
	const reads = `${value} reads it, a value grizzle draws again by refilling its family's groups, and`
	switch (cause.kind) {
		case "query":
			return `${reads} a query states the put's rows, which grizzle never sees, so it cannot draw that value again: put ${member} from an array`
		case "queryCascade":
			return `the refill of ${value} rewrites rows of ${cause.relation}, a relation the cascade reaches too, drawing each as the ChangeSet leaves it, and a query states the put's rows, which grizzle never sees, so it cannot draw the value the cascade carries into them: put ${member} from an array`
		case "cycle":
			return `${reads} refilling it reaches the families ${cause.refills.map(familyNameText).join(", then ")} and the first again, so no order of the refills draws each value once`
		case "immutable":
			return `${reads} refilling it would update rows of the immutable ${cause.relation} in place: declare mutable(${cause.relation}), or change the column in a schema whose family reads it from a column fixed once its row is written`
		case "tree":
			return `${reads} it is a value of the tree ${familyNameText(cause.tree)}, which grizzle draws only when the node is written and never again on a stored tree`
		case "chained":
			return `${reads} it reads what the refill of ${familyNameText(cause.refill)} itself changes, which grizzle does not refill again in turn`
		case "edit":
			return `${reads} it is a value of ${familyNameText(cause.family)}, which a family member's own write reaches through an owner axis or its owner's recount, and grizzle refills only a plain relation's put that way`
		case "passed":
			return `${reads} the cascade passes the rows of ${cause.relation}, which the stratum also puts or deletes, and grizzle refills a value along members its stratum neither puts nor deletes: put or delete ${cause.relation} in a ChangeSet of its own`
		case "rewritten":
			return `${reads} the refill rewrites rows of ${cause.relation}, which the stratum also puts or deletes, and grizzle refills a member's rows only where its stratum neither puts nor deletes them: put or delete ${cause.relation} in a ChangeSet of its own`
		case "edits":
			return `${reads} an edit of ${cause.relations[1]} reaches it as well as one of ${cause.relations[0]}, and grizzle refills a member in the statement of one edited relation: write the edits of ${cause.relations[0]} and ${cause.relations[1]} in ChangeSets of their own`
	}
}

/** A StaleDerivedRead's sentence: the change, the cascade that carries it on, and what it does to the value `reader`. */
export const staleDerivedReadText = (read: {
	readonly op: "insert" | "put" | "delete"
	readonly member: string
	readonly changed: ChangedColumn
	readonly copies: ReadonlyArray<ColumnName>
	readonly reader: DerivedReader
	readonly cause: StaleCause
}): string => {
	const write =
		read.op === "insert"
			? `an insert into ${read.member}`
			: read.op === "put"
				? `a put of ${read.member}`
				: `a delete of ${read.member}`
	const changed = `${read.changed.relation}.${read.changed.column}`
	const how =
		read.changed.by === "put"
			? `${write} changes ${changed} on rows already stored`
			: read.changed.by === "owner"
				? `${write} edits a family ${read.changed.relation} owns, which changes ${changed} on rows already stored`
				: `${write} edits a family ${read.changed.relation} is a member of, which draws ${changed} again on rows already stored`
	const carried = read.copies
		.map((c) => `, which ${c.relation}.${c.column} copies by cascade`)
		.join("")
	return `${how}${carried}; ${staleCauseText(read.member, read.reader, read.cause)}`
}

/** How a field is written other than accumulated (WritingKind), as a fold's refusal names an accumulator's. */
export type UnaccumulatedWriting = Exclude<WritingKind, "accumulated">

/**
 * A running value a fold's side names (analysis/theory/families.ts RunningValue): a field of `relation` holding the
 * value itself (`value`), or `digest`, the SHA-256 digest of `field`, a generated field of `relation`.
 */
export type RunningValueName =
	| { readonly kind: "value"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "digest"
			readonly relation: string
			readonly field: string
			readonly digest: string
	  }

/**
 * Why a fold's fields are not its monoid's, a rule only the engine names (check/fold.ts foldRule,
 * analysis/theory/families.ts carrierOf):
 * - `stepNamed`: a fold of `monoid`, which steps by one, whose step side names `value` after its group;
 * - `stepUnnamed`: a fold of `monoid`, which steps by a value, whose step side names none;
 * - `pairs`: a fold whose step names `pairs` (before, after) pairs, neither none nor one per plane of `planes`;
 * - `endCarrier`: a fold whose end `end` is of `type`, a carrier `monoid` does not admit;
 * - `accumulatorWriting`: an accumulator `field` written by `writing`, not accumulated;
 * - `accumulatorStart`: an accumulator `field` that starts elsewhere than its monoid's identity;
 * - `unalike`: a plane whose `before`, `after` and `end` name its running value and its digest unalike.
 */
export type FoldRule =
	| { readonly kind: "stepNamed"; readonly monoid: MonoidName; readonly value: string }
	| { readonly kind: "stepUnnamed"; readonly monoid: MonoidName }
	| {
			readonly kind: "pairs"
			readonly monoid: MonoidName
			readonly planes: number
			readonly pairs: number
	  }
	| {
			readonly kind: "endCarrier"
			readonly monoid: MonoidName
			readonly end: string
			readonly type: string
	  }
	| {
			readonly kind: "accumulatorWriting"
			readonly field: string
			readonly writing: UnaccumulatedWriting
	  }
	| { readonly kind: "accumulatorStart"; readonly field: string }
	| {
			readonly kind: "unalike"
			readonly before: RunningValueName
			readonly after: RunningValueName
			readonly end: RunningValueName
	  }

/** A running value as a fold's refusal names it. */
const runningValueText = (v: RunningValueName): string =>
	v.kind === "digest"
		? `${v.relation}.${v.digest} (the digest of ${v.field})`
		: `${v.relation}.${v.field}`

/** A fold rule's sentence: what the fold names, against its monoid's rule. */
const foldRuleText = (rule: FoldRule): string => {
	switch (rule.kind) {
		case "stepNamed":
			return `a ${rule.monoid} fold steps by one, so its step side names no value after its group; it names ${rule.value}`
		case "stepUnnamed":
			return `a ${rule.monoid} fold steps by a value: its step side names it after its group`
		case "pairs":
			return `a ${rule.monoid} fold's step names no accumulator or one (before, after) pair per plane, ${rule.planes}; it names ${rule.pairs}`
		case "endCarrier":
			return `a ${rule.monoid} fold's end of a carrier it admits; ${rule.end} is ${rule.type}`
		case "accumulatorWriting":
			return `a fold's accumulator is an accumulated field, filled on the host, or a text's SHA-256 digest, a generated field Crypto.sha256(row.v) over the accumulated v; ${rule.field} is written by ${rule.writing}`
		case "accumulatorStart":
			return `a fold's accumulator starts at its monoid's identity; ${rule.field} starts elsewhere`
		case "unalike":
			return `a fold's sides name a plane's before, after and end alike, each its running value or each its SHA-256 digest, since its axes pair a digest only with a digest; they name ${runningValueText(rule.before)}, ${runningValueText(rule.after)} and ${runningValueText(rule.end)}`
	}
}

/** A column a variable is bound to, at the occurrence `at` that binds it, of `type` (a type label). */
export interface BoundColumn {
	readonly at: string
	readonly column: string
	readonly type: string
}

/**
 * Where a bare literal meets a term whose type does not hold it as written: a comparison with the term
 * (`comparison`), a side's selection on `relation`.`field` (`selection`), or a typed slot it is compared at, a match's
 * binding or a predicate's operand (`slot`, scalar/compute/evaluate.ts admitLiteral).
 */
export type LiteralPlace =
	| { readonly kind: "comparison" }
	| { readonly kind: "selection"; readonly relation: string; readonly field: string }
	| { readonly kind: "slot" }

/**
 * Why a bare literal is no value of the type it meets as written (scalar/compute/literal.ts comparedRounding):
 * it has more digits than the type holds (`digits`), or lies outside it otherwise, an infinity or NaN, or a real past
 * binary32's range (`outside`).
 */
export type LiteralOutsideFault = "digits" | "outside"

/**
 * A bare literal `literal`, as its value is shown, opposite a term of `type`, which does not hold it as written
 * (LiteralOutsideFault): a comparison reads it as written, never rounded.
 */
export interface LiteralOutside {
	readonly literal: string
	readonly type: string
	readonly fault: LiteralOutsideFault
}

/** Where a literal meets a term of `type` that does not hold it as written: a literal refusal's opening. */
const literalPlaceText = (place: LiteralPlace, type: string): string => {
	switch (place.kind) {
		case "comparison":
			return `a literal compared with ${type}`
		case "selection":
			return `a selection on ${place.relation}.${place.field}`
		case "slot":
			return `a literal of ${type}`
	}
}

/** Why `type` does not hold a literal as written: the clause after a literal refusal's place. */
const literalOutsideText = (outside: LiteralOutside): string => {
	switch (outside.fault) {
		case "digits":
			return `${outside.literal} has more digits than ${outside.type} holds, which a comparison reads as written, never rounded`
		case "outside":
			return `${outside.literal} is no value of ${outside.type}`
	}
}

/**
 * Why no literal discriminant tells a union's arms of different headings apart (MissingDiscriminant): no field the
 * arms share is bound to a literal in every head (`unbound`); or the shared literal fields, `fields`, hold literals
 * alike between arms of different headings (`alike`).
 */
export type DiscriminantFault =
	| { readonly kind: "unbound" }
	| { readonly kind: "alike"; readonly fields: NonEmptyReadonlyArray<string> }

/** A missing discriminant's sentence: the discriminant a union of headings needs. */
export const discriminantFaultText = (fault: DiscriminantFault): string => {
	switch (fault.kind) {
		case "unbound":
			return "a literal discriminant: arms of different headings share fields bound to a literal in every head"
		case "alike":
			return `discriminant literals (${fault.fields.join(", ")}) that differ between arms of different headings`
	}
}

/**
 * How a value of a member column is written into a field of another type (HeadingMismatch `type`): an exact value of
 * `carrier` as it is into an exact field of its carrier, into any other only by Type.cast under a guard that proves
 * it fits (`exact`); a computed numeric only by such a cast (`computedNumeric`); a value into or out of a domain only by
 * Type.cast (`domain`); any other value only by Type.cast into the field's type (`cast`).
 */
export type MemberWriting =
	| { readonly kind: "exact"; readonly carrier: string }
	| { readonly kind: "computedNumeric" }
	| { readonly kind: "domain" }
	| { readonly kind: "cast" }

/** The one way a member column's value is written into a field of another type, as its refusal names it. */
const memberWritingText = (w: MemberWriting): string => {
	switch (w.kind) {
		case "exact":
			return `an exact value is written as it is into an exact field of its carrier, ${w.carrier}, and into any other field only by Type.cast under a guard that proves it fits`
		case "computedNumeric":
			return "a computed numeric is written into a field only by Type.cast under a guard that proves it fits"
		case "domain":
			return "a value re-enters a domain only by Type.cast"
		case "cast":
			return "a value is written into a field of another type only by Type.cast"
	}
}

/**
 * Why a ChangeSet member's query is not its relation's heading (DescribedHeadingMismatch), of `relation`:
 * - `attachment`: an attachment `attachment` on its result, which adds a field the heading lacks;
 * - `headings`: its arms deliver `headings` headings, where a member has one;
 * - `fields`: its head delivers the fields `delivered`, not `expected`, the fields a member writes, in heading order,
 *   `heading` whether those are its relation's `whole` heading or its `written` fields, those grizzle or PostgreSQL
 *   writes omitted;
 * - `type`: its column `column` delivers `delivered`, not `declared`, the field's type (each a type label), which a
 *   value of it is written into only as `writing` states (MemberWriting).
 */
export type HeadingMismatch =
	| { readonly kind: "attachment"; readonly relation: string; readonly attachment: string }
	| { readonly kind: "headings"; readonly relation: string; readonly headings: number }
	| {
			readonly kind: "fields"
			readonly relation: string
			readonly expected: ReadonlyArray<string>
			readonly heading: "whole" | "written"
			readonly delivered: ReadonlyArray<string>
	  }
	| {
			readonly kind: "type"
			readonly relation: string
			readonly column: string
			readonly declared: string
			readonly delivered: string
			readonly writing: MemberWriting
	  }

/** A member's heading mismatch's sentence: the heading a member of its relation delivers, against what it delivers. */
export const headingMismatchText = (m: HeadingMismatch): string => {
	switch (m.kind) {
		case "attachment":
			return `a member head of ${m.relation}'s heading; attachment ${m.attachment} adds a field`
		case "headings":
			return `a member of ${m.relation} with one heading; its arms deliver ${m.headings} headings`
		case "fields":
			return `a member head of ${m.relation}'s heading (${m.expected.join(", ")}${m.heading === "written" ? ", the fields grizzle or PostgreSQL writes omitted" : ""}), not (${m.delivered.join(", ")})`
		case "type":
			return `a member column ${m.column} of ${m.relation}'s type ${m.declared}, not ${m.delivered}; ${memberWritingText(m.writing)}`
	}
}

/**
 * What makes a description malformed (MalformedDescription), each with the facts its sentence names:
 * - `prose`: a rule in its own words, `sentence`, whose facts no field holds yet;
 * - `incomparableBinding`: a variable bound to `columns`, no one of whose types guarantees the others'
 *   (check/checker.ts settle);
 * - `widerDelivery`: a query delivering `field` of relation parameter `parameter` at `delivered`, which `declared`, the
 *   field's declared type, does not hold every value of (check/checker.ts deliversHeading);
 * - `literalOutside`: a bare literal at `place` its term's type does not hold as written;
 * - `fold`: a fold's fields that are not its monoid's (FoldRule);
 * - `vacuousArm`: a rule arm that matches `relation` (its match at `match`) and negates it (its where's conjunct at
 *   `negation`), every negated field of `fields` bound to the term the match binds it to, the same variable or a literal
 *   of one text: the matched fact is a negated one, so the arm holds no row (check/checker.ts RuleCheck #vacuous);
 * - `secondDigest`: a stored relation `relation` declaring two SHA-256 digests of its text field `text`, `digests` in
 *   declared order: a text has one declared digest, which every read binding it seeks by (ir/law.ts textDigestsOf);
 * - `selfComparison`: a comparison of `term` with itself (SelfComparison), whose result its type decides on every row,
 *   every term a value on every row (query/build/self-comparison.ts selfComparison, read where query/build/walk.ts
 *   spellExpr spells what its author wrote, so of none grizzle writes);
 * - `term`: a term's description malformed as its typing reads it (TermFault);
 * - `builder`: a public scalar builder's call malformed (BuilderFault);
 * - `declaration`: a scalar declaration malformed (DeclarationFault);
 * - `approximateBy`: an approximate search whose `by` names no column of its source's heading;
 * - `check`: a query's description malformed as the checker reads it (CheckFault);
 * - `lowering`: a relational DAG or term malformed as a lowering reads it (LoweringFault);
 * - `analysis`: a schema's or a law's description malformed as the analysis reads it (AnalysisFault);
 * - `navigation`: a rule's navigation reading what it does not (NavigationFault);
 * - `schema`: a schema's description malformed as its owning reads it (SchemaFault).
 */
export type Malformation =
	| { readonly kind: "prose"; readonly sentence: string }
	| {
			readonly kind: "incomparableBinding"
			readonly variable: string
			readonly columns: ReadonlyArray<BoundColumn>
	  }
	| {
			readonly kind: "widerDelivery"
			readonly parameter: string
			readonly field: string
			readonly declared: string
			readonly delivered: string
	  }
	| {
			readonly kind: "literalOutside"
			readonly place: LiteralPlace
			readonly outside: LiteralOutside
	  }
	| { readonly kind: "fold"; readonly rule: FoldRule }
	| {
			readonly kind: "vacuousArm"
			readonly relation: string
			readonly match: number
			readonly negation: number
			readonly fields: ReadonlyArray<string>
	  }
	| {
			readonly kind: "secondDigest"
			readonly relation: string
			readonly text: string
			readonly digests: readonly [string, string]
	  }
	| {
			readonly kind: "selfComparison"
			readonly term: string
			readonly comparison: SelfComparison
	  }
	| { readonly kind: "term"; readonly fault: TermFault }
	| { readonly kind: "builder"; readonly fault: BuilderFault }
	| { readonly kind: "declaration"; readonly fault: DeclarationFault }
	| { readonly kind: "approximateBy"; readonly by: string }
	| { readonly kind: "check"; readonly fault: CheckFault }
	| { readonly kind: "lowering"; readonly fault: LoweringFault }
	| { readonly kind: "analysis"; readonly fault: AnalysisFault }
	| { readonly kind: "navigation"; readonly fault: NavigationFault }
	| { readonly kind: "schema"; readonly fault: SchemaFault }

/**
 * A comparison of a term with itself (Malformation selfComparison), each by what decides what its type gives of it
 * (selfHolds):
 * - `compare`: an eq, ne, lt, le, gt or ge, `op`, of the term with itself, which holds of every value or of none, every
 *   value equal to itself;
 * - `between`: a between whose argument is its `low` bound, its `high` bound or `both`, each of which the argument lies
 *   at, so the between states the other bound alone, or holds of every value;
 * - `allen`: an r.allen of a range with itself under the mask of `relations`, which holds of every row where they hold
 *   equals and of none where they do not, since a nonempty range relates to itself as equals alone.
 */
export type SelfComparison =
	| { readonly kind: "compare"; readonly op: "eq" | "ne" | "lt" | "le" | "gt" | "ge" }
	| { readonly kind: "between"; readonly bound: "low" | "high" | "both" }
	| { readonly kind: "allen"; readonly relations: ReadonlyArray<AllenRelation> }

/** What eq, ne, lt, le, gt and ge each give of a value and itself. */
const selfCompares: {
	readonly [Op in Extract<SelfComparison, { readonly kind: "compare" }>["op"]]: boolean
} = {
	eq: true,
	ne: false,
	lt: false,
	le: true,
	gt: false,
	ge: true
}

/** Whether a comparison or an r.allen of a term with itself holds of every value (true) or of none (false). */
const selfHolds = (c: Extract<SelfComparison, { readonly kind: "compare" | "allen" }>): boolean =>
	c.kind === "compare" ? selfCompares[c.op] : c.relations.includes("equals")

/** A self-comparison's sentence (Malformation selfComparison), at `term`. */
const selfComparisonText = (term: string, c: SelfComparison): string => {
	const remedy = `compare ${term} with another term, or delete the comparison`
	/** What a comparison true of every value of `term`, or false of every one, states of a row. */
	const decided = (holds: boolean): string => `${holds ? "true" : "false"} of every row: ${remedy}`
	switch (c.kind) {
		case "compare":
			return `a comparison of two terms; ${c.op} compares ${term} with itself, each value equal to itself, so it is ${decided(selfHolds(c))}`
		case "between":
			return c.bound === "both"
				? `a between of a term and two other bounds; ${term} is its own low and high bound, which it lies at, so it is ${decided(true)}`
				: `a between of a term and two other bounds; ${term} is its own ${c.bound} bound, which it lies at, so the between states its ${c.bound === "low" ? "high" : "low"} bound alone: state that bound alone, or ${remedy}`
		case "allen":
			return `an r.allen of two ranges; it relates ${term} to itself under ${c.relations.join(" | ")}, and a nonempty range relates to itself as equals alone, so it is ${decided(selfHolds(c))}`
	}
}

/** A malformation's sentence. */
export const malformationText = (m: Malformation): string => {
	switch (m.kind) {
		case "prose":
			return m.sentence
		case "incomparableBinding":
			return `variable ${m.variable} bound to columns no one of whose types guarantees the others' (${m.columns.map((c) => `${c.at}'s ${c.column} of ${c.type}`).join(", ")}): bind it at one type, or Type.cast a column to another's`
		case "widerDelivery":
			return `a query delivering ${m.field} of ${m.declared} for relation parameter ${m.parameter}; it delivers ${m.delivered}, which ${m.declared} does not hold every value of: deliver ${m.field} at ${m.declared}, or declare the field at the type the query delivers`
		case "literalOutside":
			return `${literalPlaceText(m.place, m.outside.type)}: ${literalOutsideText(m.outside)}`
		case "fold":
			return foldRuleText(m.rule)
		case "vacuousArm": {
			const fields = m.fields.length === 0 ? "no field" : m.fields.join(", ")
			return `a rule arm that negates a fact it matches: match ${m.match} reads ${m.relation} and where ${m.negation} negates ${m.relation} at the terms the match binds (${fields}), so every row the match reads is a fact the negation refuses and the arm holds none; delete the arm, or bind a negated field to a term the match does not bind it to`
		}
		case "secondDigest":
			return `one declared SHA-256 digest of each text field of ${m.relation}; ${m.text} has two, ${m.digests[0]} and ${m.digests[1]}: declare one, and key or read by it`
		case "selfComparison":
			return selfComparisonText(m.term, m.comparison)
		case "term":
			return termFaultText(m.fault)
		case "builder":
			return builderFaultText(m.fault)
		case "declaration":
			return declarationFaultText(m.fault)
		case "approximateBy":
			return `approximateNearest: by naming a column of the source's heading; ${JSON.stringify(m.by)} is none`
		case "check":
			return checkFaultText(m.fault)
		case "lowering":
			return loweringFaultText(m.fault)
		case "analysis":
			return analysisFaultText(m.fault)
		case "navigation":
			return `a navigation: ${navigationFaultText(m.fault)}`
		case "schema":
			return schemaFaultText(m.fault)
	}
}

/**
 * The bytes a concatenation's operands' patterns bound its result within: none, where an operand's pattern bounds no
 * length (`unbounded`), or `bytes` (`bounded`).
 */
export type ConcatBound =
	| { readonly kind: "unbounded" }
	| { readonly kind: "bounded"; readonly bytes: number }

/**
 * What a compile does not support (UnsupportedOperation), each with the facts its sentence names:
 * - `prose`: an operation in its own words, `sentence`, whose facts no field holds yet;
 * - `emptyText`: a text no admitted value is, its patterns `patterns`, each as diagnostics spell it (ir/scalar.ts
 *   patternsText), matching no admitted text together, or none within a byte bound (EmptyTextCut), so no value is
 *   ever of its type;
 * - `unboundedResolve`: resolveReference in a query over texts whose patterns bound its target, a concatenation, at
 *   `bound`, past `limit`, the bytes PostgreSQL builds a value of (scalar/compute/typing.ts resolveReference): a read
 *   never fails on a value, so it is resolved in a domain predicate, row check or generated field;
 * - `migration`: a change a migration's draft does not make (DraftRefusal);
 * - `lowering`: what a lowering does not emit (LoweringGap);
 * - `term`: what a term's typing does not support (TermGap);
 * - `approximate`: an approximate search grizzle does not run (ApproximateGap);
 * - `check`: what the checker does not admit (CheckGap);
 * - `analysis`: what the analysis does not support (AnalysisGap);
 * - `schema`: what a schema's owning does not support (SchemaGap).
 */
export type UnsupportedCapability =
	| { readonly kind: "prose"; readonly sentence: string }
	| {
			readonly kind: "emptyText"
			readonly patterns: NonEmptyReadonlyArray<string>
			readonly cut: EmptyTextCut
	  }
	| { readonly kind: "unboundedResolve"; readonly limit: number; readonly bound: ConcatBound }
	| { readonly kind: "migration"; readonly migration: DraftRefusal }
	| { readonly kind: "lowering"; readonly gap: LoweringGap }
	| { readonly kind: "term"; readonly gap: TermGap }
	| { readonly kind: "approximate"; readonly gap: ApproximateGap }
	| { readonly kind: "check"; readonly gap: CheckGap }
	| { readonly kind: "analysis"; readonly gap: AnalysisGap }
	| { readonly kind: "schema"; readonly gap: SchemaGap }

/**
 * Why a text's patterns leave it no admitted value (UnsupportedCapability `emptyText`): their language is empty
 * (`language`), or no member of it is within `octets` UTF-8 bytes, the text's byte bound (`within`).
 */
export type EmptyTextCut =
	| { readonly kind: "language" }
	| { readonly kind: "within"; readonly octets: number }

/**
 * What a lowering does not emit (UnsupportedCapability `lowering`), by what it meets:
 * - `memberSlot`, `nestedRows`, `boundParam`, `filterRow`, `delta`: a member slot `slot` of `relation`, a stratum's
 *   nested rows of `relation`, the relation parameter `param` bound to a query, a write filter's row, or the delta side
 *   `side` of `relation`, outside the write statement or program that holds them;
 * - `hostOrder`: a take over a union of several headings ordered again by `column`, of a type the host never compares;
 * - `sharedOrder`: `consumer` over a union with no completed total order over the fields every arm shares;
 * - `groupArm`, `unionArm`: attachments on the arm `arm` of a heading group of several arms, or of a union of several
 *   arms whose facts may come from several;
 * - `heterogeneous`: the heterogeneous union `union` delivered through a `through` node, or attached (`attached`);
 * - `rounding`: an IEEE 754 rounding into `carrier`;
 * - `operation`: no lowering of the operation `op` over `operands` operands;
 * - `zoneOperand`: a zone's closed id as `op`'s last operand;
 * - `occurrenceOrder`: no order of a region's occurrences in which every correlated source follows what it reads;
 * - `composition`: a public composition where the `rule` rewrite's `node` stands, which the conservative lowering
 *   never applies;
 * - `range`: a range operation `op` outside the Allen operators, pointIn, range comparisons and Range.lower, upper and
 *   width;
 * - `feedback`: feedback that is not positive and linear in the step of `recursive`, `what` it does to `self`;
 * - `stateHashing`: a recursion's state column `column` of `type`, which has no hash operator class;
 * - `feedbackReferences`, `feedbackOutside`: several feedback references in the step of `recursive`, or one outside a
 *   subquery expression;
 * - `feedbackJoin`: an anti-join's negated side or a mark join's marked side reading the feedback (`join`);
 * - `patternOrder`: an existence test matching a relation parameter's patterns where its order cannot hold each pattern
 *   once (`where`): with patterns on both of its sides;
 * - `search`: `op`, no full text search operation of the catalogue (`catalogue`) or over a search document
 *   (`document`); `tsvector`: the tsvector operator `op`;
 * - `vector`: `op`, no pgvector operation of the catalogue (`catalogue`), one over `carriers` where vectors stand
 *   (`operands`), operands of unlike dimension counts (`dimensions`), the pgvector function or operator `name` of
 *   another owner (`function`, `operator`), or the vector operation `op` of another SQL (`sql`);
 * - `pageUnion`, `pageSeek`: a page over a bounded heterogeneous union, or seeking by `field`, of a type no parameter
 *   carries;
 * - `precondition`, `nativeCast`: a catalog operator `op` without the proof of its precondition, a native cast from
 *   `from` to `to`.
 */
export type LoweringGap =
	| { readonly kind: "memberSlot"; readonly slot: string; readonly relation: string }
	| { readonly kind: "nestedRows"; readonly relation: string; readonly stratum: number }
	| { readonly kind: "boundParam"; readonly param: string }
	| { readonly kind: "filterRow" }
	| { readonly kind: "delta"; readonly side: string; readonly relation: string }
	| { readonly kind: "hostOrder"; readonly column: string }
	| { readonly kind: "sharedOrder"; readonly consumer: string }
	| { readonly kind: "groupArm"; readonly arm: string }
	| { readonly kind: "unionArm"; readonly arm: string }
	| {
			readonly kind: "heterogeneous"
			readonly union: string
			readonly by:
				| { readonly kind: "through"; readonly through: string }
				| { readonly kind: "attached" }
	  }
	| { readonly kind: "rounding"; readonly carrier: string }
	| { readonly kind: "operation"; readonly op: string; readonly operands: number }
	| { readonly kind: "zoneOperand"; readonly op: string }
	| { readonly kind: "occurrenceOrder" }
	| {
			readonly kind: "composition"
			readonly rule: string
			readonly node: "ordered-set aggregate" | "window node"
	  }
	| { readonly kind: "range"; readonly op: string }
	| {
			readonly kind: "feedback"
			readonly recursive: string
			readonly what: string
			readonly self: string
	  }
	| { readonly kind: "stateHashing"; readonly type: string; readonly column: string }
	| { readonly kind: "feedbackReferences"; readonly recursive: string }
	| { readonly kind: "feedbackOutside"; readonly recursive: string }
	| { readonly kind: "feedbackJoin"; readonly join: "anti" | "mark" }
	| { readonly kind: "patternOrder"; readonly where: "bothSides" }
	| { readonly kind: "search"; readonly op: string; readonly over: "catalogue" | "document" }
	| { readonly kind: "tsvector"; readonly op: string }
	| {
			readonly kind: "vector"
			readonly vector:
				| { readonly kind: "catalogue"; readonly op: string }
				| {
						readonly kind: "operands"
						readonly op: string
						readonly carriers: ReadonlyArray<string>
				  }
				| { readonly kind: "dimensions" }
				| { readonly kind: "function"; readonly name: string }
				| { readonly kind: "operator"; readonly name: string }
				| { readonly kind: "sql"; readonly op: string }
	  }
	| { readonly kind: "pageUnion" }
	| { readonly kind: "pageSeek"; readonly field: string }
	| { readonly kind: "precondition"; readonly op: string }
	| { readonly kind: "nativeCast"; readonly from: string; readonly to: string }

/** What a lowering does not emit, as its refusal names it. */
/** Where a pattern test's order is refused (LoweringGap `patternOrder`), as its refusal states it. */
const patternOrderText: Readonly<
	Record<Extract<LoweringGap, { kind: "patternOrder" }>["where"], string>
> = {
	bothSides:
		"both of its sides hold patterns its condition matches; match each list in a test of its own"
}

const loweringGapText = (g: LoweringGap): string => {
	switch (g.kind) {
		case "pageUnion":
			return "a page over a bounded heterogeneous union: a group statement cannot tell which of its rows are among the union's first k, which only the merge across groups decides"
		case "pageSeek":
			return `ordering: a page seeks by ${g.field}, of a type no parameter carries; retain a key of the result in find`
		case "precondition":
			return `${g.op} needs the proof of its precondition`
		case "nativeCast":
			return `a native cast from ${g.from} to ${g.to}`
		case "memberSlot":
			return `the member slot ${g.slot} of ${g.relation} outside a write statement that fills it`
		case "nestedRows":
			return `the nested rows of ${g.relation} in stratum ${g.stratum} outside a write statement that fills them`
		case "boundParam":
			return `relation parameter ${g.param} bound to a query outside a write program that holds its rows`
		case "filterRow":
			return "a write filter's row outside the membership that names its values"
		case "delta":
			return `delta.${g.side}(${g.relation}) outside a write program that supplies its delta relation`
		case "hostOrder":
			return `ordering: a take over a union of several headings ordered again compares two rows of one heading group by ${g.column}, of a type the host never compares; retain a key of the union in each arm's find`
		case "sharedOrder":
			return `ordering: ${g.consumer} needs a completed total order over the fields common to every arm; no key of the union lies within them, so retain a key in each arm's find`
		case "groupArm":
			return `attachments on the arm ${g.arm} of a heading group of several arms`
		case "unionArm":
			return `attachments on the arm ${g.arm} of a union of several arms, whose facts may come from several arms`
		case "heterogeneous":
			return g.by.kind === "through"
				? `delivering the heterogeneous union ${g.union} through ${g.by.through}: each heading group is one statement, and only attachments, filters below one uncorrelated take, and one ordered result above them apply per group`
				: `an attached heterogeneous union ${g.union} delivered per heading group; one attachment statement delivers one heading`
		case "rounding":
			return `an IEEE 754 rounding into ${g.carrier}`
		case "operation":
			return `a lowering for the operation ${g.op} over ${g.operands} operand(s)`
		case "zoneOperand":
			return `a zone's closed id as ${g.op}'s last operand`
		case "occurrenceOrder":
			return "an order of the region's occurrences in which every correlated source follows what it reads"
		case "composition":
			return `a public composition, not the ${g.rule} rewrite's ${g.node}; the conservative lowering applies no rewrite`
		case "range":
			return `a range operation ${g.op}: ranges admit the Allen range operators, pointIn, range comparisons, and Range.lower, upper and width`
		case "feedback":
			return `positive linear feedback in the step of ${g.recursive}: ${g.what} ${g.self}; precompute independent aggregates before feedback or aggregate the completed result afterward`
		case "stateHashing":
			return `hashing: ${g.type} state column ${g.column} has no hash operator class, and a recursive UNION deduplicates only by hashing`
		case "feedbackReferences":
			return `a single feedback reference in the step of ${g.recursive}: factor a nonlinear self-join or several transition arms to one feedback scan`
		case "feedbackOutside":
			return `a feedback reference of ${g.recursive} outside a subquery expression, which PostgreSQL refuses`
		case "feedbackJoin":
			return `positive linear feedback: ${g.join === "anti" ? "an anti-join whose negated side" : "a mark join whose marked side"} reads the feedback`
		case "patternOrder":
			return `an existence test over a relation parameter's patterns read pattern by pattern, each pattern compiled once per call: ${patternOrderText[g.where]}`
		case "search":
			return g.over === "catalogue"
				? `a full text search operation of the scalar catalogue; ${g.op} is not one`
				: `a full text search operation over a search document; ${g.op} is none`
		case "tsvector":
			return `the tsvector operator ${g.op}`
		case "vector":
			switch (g.vector.kind) {
				case "catalogue":
					return `a pgvector operation of the scalar catalogue; ${g.vector.op} is not one`
				case "operands":
					return `a pgvector operation over vector operands; ${g.vector.op} meets ${g.vector.carriers.join(", ")}`
				case "dimensions":
					return "vectorDistance: the operands of a vector operation share one dimension count"
				case "function":
					return `the pgvector function ${g.vector.name}`
				case "operator":
					return `the vector operator ${g.vector.name}`
				case "sql":
					return `the vector operation ${g.vector.op}`
			}
	}
}

/**
 * What a term is refused for wanting, as a refusal names it before the type it met (TermFault `wanted`):
 * - `number`, `predicate`, `range`, `count`: a number, a predicate, a range term or an integer count;
 * - `text`, `textOperand`, `numeric`, `query`: a text term, a text operand, a numeric term or a query's text, for `fn`;
 * - `floatBits`, `sha256`, `utf8Bytes`, `epochDay`, `wallMillis`, `wallZone`, `epochDays`: the one operand floatBits,
 *   sha256, Bytes.utf8Text, Time.epochDay, Time.wall (its instant and its zone) and Time.dateOfEpochDay each read;
 * - `searchPart`: a search document's part's text;
 * - `keyField`, `argument`: a term of the key field `field`'s or the argument `arg`'s type `type`;
 * - `variantValue`: the subject of a variant's `op`;
 * - `within`: Num.within's subject;
 * - `guard`: the subject of the constant guard spelled `guard` (Num.nonzero, Num.nonnegative, Num.positive).
 */
export type TermWant =
	| { readonly kind: "number" }
	| { readonly kind: "predicate" }
	| { readonly kind: "range" }
	| { readonly kind: "count" }
	| { readonly kind: "text"; readonly fn: string }
	| { readonly kind: "textOperand"; readonly fn: string }
	| { readonly kind: "numeric"; readonly fn: string }
	| { readonly kind: "query"; readonly fn: string }
	| { readonly kind: "floatBits" }
	| { readonly kind: "sha256" }
	| { readonly kind: "utf8Bytes" }
	| { readonly kind: "epochDay" }
	| { readonly kind: "wallMillis" }
	| { readonly kind: "wallZone" }
	| { readonly kind: "epochDays" }
	| { readonly kind: "searchPart" }
	| { readonly kind: "keyField"; readonly field: string; readonly type: string }
	| { readonly kind: "argument"; readonly arg: string; readonly type: string }
	| { readonly kind: "variantValue"; readonly op: string }
	| { readonly kind: "within" }
	| { readonly kind: "guard"; readonly guard: string }

/** What a term is refused for wanting, as its refusal names it. */
const termWantText = (w: TermWant): string => {
	switch (w.kind) {
		case "number":
			return "a number"
		case "predicate":
			return "a predicate"
		case "range":
			return "a range term"
		case "count":
			return "an integer count"
		case "text":
			return `a text term for ${w.fn}`
		case "textOperand":
			return `a text operand for ${w.fn}`
		case "numeric":
			return `a numeric term for ${w.fn}`
		case "query":
			return `a query's text for ${w.fn}`
		case "floatBits":
			return "a float4 or float8 term for floatBits"
		case "sha256":
			return "a bytea or text term for sha256"
		case "utf8Bytes":
			return "a bytea.utf8(n) field for Bytes.utf8Text, whose column holds UTF-8 alone"
		case "epochDay":
			return "a date term for Time.epochDay"
		case "wallMillis":
			return "an int8 term of milliseconds since the Unix epoch for Time.wall"
		case "wallZone":
			return "a closed id of a zone roster, closed.zones(name, zones), for Time.wall's zone"
		case "epochDays":
			return "an int4 or int8 term of days after 1970-01-01 for Time.dateOfEpochDay"
		case "searchPart":
			return "a text term of a search document's part"
		case "keyField":
			return `a term of key field ${w.field}'s type ${w.type}`
		case "argument":
			return `a term of argument ${w.arg}'s type ${w.type}`
		case "variantValue":
			return `a variant's ${w.op} of a variant's value`
		case "within":
			return "Num.within over a number"
		case "guard":
			return `${w.guard} over a number`
	}
}

/**
 * What a term's description leaves out (TermFault `missing`): the argument `index` (from 1) of `fn`, an operand of
 * `fn`, or the text of a search document's part.
 */
export type TermMissing =
	| { readonly kind: "argument"; readonly index: number; readonly fn: string }
	| { readonly kind: "operand"; readonly fn: string }
	| { readonly kind: "searchPartText" }

/** What a term's description leaves out, as its refusal names it. */
const termMissingText = (m: TermMissing): string => {
	switch (m.kind) {
		case "argument":
			return `argument ${m.index} for ${m.fn}`
		case "operand":
			return `an operand for ${m.fn}`
		case "searchPartText":
			return termWantText({ kind: "searchPart" })
	}
}

/**
 * Why Text.translate's from and to state no map (scalar/regex/translate.ts charMapOf): unlike lengths in characters,
 * `from` and `to`; a NUL or an unpaired surrogate; or a character of from, `character`, repeated.
 */
export type CharMapFault =
	| { readonly kind: "length"; readonly from: number; readonly to: number }
	| { readonly kind: "characters" }
	| { readonly kind: "repeated"; readonly character: string }

/** Why translate's from and to state no map, as its refusal names it. */
const charMapFaultText = (f: CharMapFault): string => {
	switch (f.kind) {
		case "length":
			return `from and to of one length in characters, which replaces each character of from by one of to and deletes none: from holds ${f.from} and to ${f.to}`
		case "characters":
			return "from and to of text characters: no NUL and no unpaired surrogate, which no text holds"
		case "repeated":
			return `from holding each character once: ${JSON.stringify(f.character)} is repeated, and PostgreSQL maps a repeated character by its first occurrence alone`
	}
}

/**
 * A term's description malformed as its typing reads it (Malformation `term`, scalar/compute/typing.ts and lower.ts),
 * each with the facts its sentence names; a type is its label (typeLabel):
 * - `wanted`: a term that is not what `want` names, of `got`; `epochDaysExact`: Time.dateOfEpochDay's count an exact
 *   integer, `got`;
 * - `missing`: what the description leaves out (TermMissing);
 * - `translateLiteral`: translate's `which` map not a text literal but a `got`; `translateMap`: its from and to, which
 *   state no map (CharMapFault);
 * - `unknownClosed`, `payloadField`: no closed relation named `relation`, or no payload field `field` of it;
 * - `exactBesidePlain`, `unlikeOperands`: operands of two types, an exact value beside a plain one, or `against`
 *   beside `term`; `retype`: a retype of `from` into `to`, another base carrier;
 * - `leadingLiteral`, `literalWithoutTerm`: a literal where a term stands first, or meeting no term;
 * - `exactDigits`, `searchDocumentType`: `fn`'s operands, not numeric, or its search document, untyped;
 * - `searchConfiguration`, `emptySearchDocument`, `searchWeight`: textDocument's configuration, none of
 *   `configurations`, its parts none, or a part's weight none of A, B, C or D;
 * - `rosterSets`: `fn` over sets `a` and `b` of two rosters;
 * - `keyTermCount`, `keyTerms`: a key read of more terms than its key's fields, or `count` key terms for `relation`'s
 *   `read`, at and has one per key field, row one per key field but the last;
 * - `undeclaredFunction`, `functionReturns`, `functionArguments`, `functionArgumentType`: a call of `fn`, no declared
 *   function, one returning `returns`, one whose `declared` arguments the call misses (`missing`) or strays from
 *   (`stray`), or one taking `type` at `arg`;
 * - `variantSubject`, `armField`, `armValue`, `madeField`: a variant's `op` of several subjects, an arm `handle`'s field
 *   `field` of no arm of `variant`, a value of an arm without a term per field, or a made value's field `field` of
 *   `type` given `got`, outside its subset;
 * - `casesArms`, `casesTerm`: a cases whose arms are not its subject's handles in order (`handles`, or a subject of
 *   type `subject`, no closed id), or one of literal branches alone;
 * - `finiteByType`: Num.isFinite over `type`, finite by its type; `withinBounds`: Num.within's bounds not two finite
 *   literals;
 * - `arity`: `got` arguments for `fn`, which takes `expected`; `widthBucketArity`: widthBucket's, which takes 4;
 * - `bareLiteral`, `literalArgument`: `fn` given a bare literal, where it takes terms or parameters;
 * - `payloadPattern`: matches's pattern read from `relation`.`field` of `type`, no str.pattern payload;
 * - `instantInput`: an instant stated as a caller's `what`, a term of the database's alone;
 * - `predicateLeaf`: a domain predicate reading a `leaf` reference, not its VALUE; `unprovedFact`: a domain's declared
 *   fact `fact`, which its predicate does not state (scalar/compute/total.ts).
 */
export type TermFault =
	| { readonly kind: "wanted"; readonly want: TermWant; readonly got: string }
	| { readonly kind: "epochDaysExact"; readonly got: string }
	| { readonly kind: "missing"; readonly missing: TermMissing }
	| { readonly kind: "translateLiteral"; readonly which: string; readonly got: string }
	| { readonly kind: "translateMap"; readonly map: CharMapFault }
	| { readonly kind: "unknownClosed"; readonly relation: string }
	| { readonly kind: "payloadField"; readonly relation: string; readonly field: string }
	| { readonly kind: "exactBesidePlain" }
	| { readonly kind: "unlikeOperands"; readonly against: string; readonly term: string }
	| { readonly kind: "retype"; readonly from: string; readonly to: string }
	| { readonly kind: "leadingLiteral" }
	| { readonly kind: "literalWithoutTerm" }
	| { readonly kind: "exactDigits"; readonly fn: string }
	| { readonly kind: "searchDocumentType"; readonly fn: string }
	| { readonly kind: "searchConfiguration"; readonly configurations: ReadonlyArray<string> }
	| { readonly kind: "emptySearchDocument" }
	| { readonly kind: "searchWeight" }
	| { readonly kind: "rosterSets"; readonly fn: string; readonly a: string; readonly b: string }
	| { readonly kind: "keyTermCount" }
	| {
			readonly kind: "keyTerms"
			readonly count: number
			readonly relation: string
			readonly read: "at" | "has" | "row"
	  }
	| { readonly kind: "undeclaredFunction"; readonly fn: string }
	| { readonly kind: "functionReturns"; readonly fn: string; readonly returns: string }
	| {
			readonly kind: "functionArguments"
			readonly fn: string
			readonly declared: ReadonlyArray<string>
			readonly missing: ReadonlyArray<string>
			readonly stray: ReadonlyArray<string>
	  }
	| {
			readonly kind: "functionArgumentType"
			readonly fn: string
			readonly arg: string
			readonly type: string
	  }
	| { readonly kind: "variantSubject"; readonly op: string }
	| {
			readonly kind: "armField"
			readonly field: string
			readonly handle: string
			readonly variant: string
	  }
	| { readonly kind: "armValue"; readonly handle: string }
	| {
			readonly kind: "madeField"
			readonly field: string
			readonly type: string
			readonly got: string
	  }
	| {
			readonly kind: "casesArms"
			readonly subject:
				| { readonly kind: "handles"; readonly handles: ReadonlyArray<string> }
				| { readonly kind: "noClosedId"; readonly type: string }
	  }
	| { readonly kind: "casesTerm" }
	| { readonly kind: "finiteByType"; readonly type: string }
	| { readonly kind: "withinBounds" }
	| { readonly kind: "arity"; readonly expected: number; readonly fn: string; readonly got: number }
	| { readonly kind: "widthBucketArity" }
	| { readonly kind: "bareLiteral"; readonly fn: string }
	| { readonly kind: "literalArgument"; readonly fn: string }
	| {
			readonly kind: "payloadPattern"
			readonly relation: string
			readonly field: string
			readonly type: string
	  }
	| { readonly kind: "instantInput"; readonly what: "literal" | "value a query carries" }
	| { readonly kind: "predicateLeaf"; readonly leaf: string }
	| {
			readonly kind: "unprovedFact"
			readonly fact: "nonzero" | "nonnegative" | "finite"
			readonly domain: string
	  }

/** A term's malformation, as its refusal names it. */
const termFaultText = (f: TermFault): string => {
	switch (f.kind) {
		case "wanted":
			return `${termWantText(f.want)}, not ${f.got}`
		case "epochDaysExact":
			return `${termWantText({ kind: "epochDays" })}, not ${f.got}: cast an exact integer into one, Type.cast(n, int8)`
		case "missing":
			return termMissingText(f.missing)
		case "translateLiteral":
			return `a text literal as translate's ${f.which}, which states its map when the schema compiles, not a ${f.got}`
		case "translateMap":
			return charMapFaultText(f.map)
		case "unknownClosed":
			return `a closed relation named ${JSON.stringify(f.relation)}`
		case "payloadField":
			return `a payload field of ${f.relation} named ${JSON.stringify(f.field)}`
		case "exactBesidePlain":
			return "operands of one type: an exact value beside a plain value of its family; Type.cast the exact one into the plain one's type"
		case "unlikeOperands":
			return `operands of one type: ${f.against} never meets ${f.term} without Type.base`
		case "retype":
			return `a retype within one base carrier: ${f.from} is of another than ${f.to}`
		case "leadingLiteral":
			return "a term here: a literal takes the type of the term it meets and never stands first"
		case "literalWithoutTerm":
			return "a literal that meets no term: an integer, a bigint, a Numeric, a Money, a boolean or a string"
		case "exactDigits":
			return `numeric operands of ${f.fn}, whose exact result has the digits they bound`
		case "searchDocumentType":
			return `${f.fn}'s search document, whose type is the configuration it is parsed under, which its typing states`
		case "searchConfiguration":
			return `a text search configuration of pg_catalog's as textDocument's first argument: ${f.configurations.join(", ")}`
		case "emptySearchDocument":
			return "a search document of at least one part, each a weight label and a text term"
		case "searchWeight":
			return "a weight label of a search document's part: A, B, C or D"
		case "rosterSets":
			return `sets of one roster for ${f.fn}: ${f.a} never meets ${f.b}`
		case "keyTermCount":
			return "a term per key field, and no more"
		case "keyTerms":
			return `${f.count} key terms for ${f.relation}.${f.read}, one per key field${f.read === "row" ? " but the last" : ""}`
		case "undeclaredFunction":
			return `a declared function of the schema; ${f.fn} is none`
		case "functionReturns":
			return `a declared function that returns a value as a term; ${f.fn} returns ${f.returns}`
		case "functionArguments":
			return `the arguments of function ${f.fn}, ${f.declared.length === 0 ? "none" : f.declared.join(", ")}; ${[...f.missing.map((a) => `${a} is missing`), ...f.stray.map((a) => `${a} is none of them`)].join(", ")}`
		case "functionArgumentType":
			return `a function of value arguments as a term; ${f.fn} takes ${f.type} at ${f.arg}`
		case "variantSubject":
			return `a variant's ${f.op} of one subject`
		case "armField":
			return `the field ${f.field} of an arm ${f.handle} of variant ${f.variant}`
		case "armValue":
			return `a value of an arm ${f.handle} of a variant, one term for each of its fields`
		case "madeField":
			return `a made value's field ${f.field} of ${f.type}, a value within its subset: ${f.got} is not, and a value of the subset comes from a value of that subset`
		case "casesArms":
			return `a cases over a closed id, one arm for each handle it takes, in its roster's order${f.subject.kind === "noClosedId" ? `: ${f.subject.type} is no closed id` : `: ${f.subject.handles.join(", ")}`}`
		case "casesTerm":
			return "a term in some branch of a cases, which its type is read from"
		case "finiteByType":
			return `Num.isFinite over a term that may be NaN or infinite, not ${f.type}, which is finite by its type`
		case "withinBounds":
			return "Num.within's bounds: two finite literals"
		case "arity":
			return `${f.expected} argument(s) for ${f.fn}, not ${f.got}`
		case "widthBucketArity":
			return "4 argument(s) for widthBucket"
		case "bareLiteral":
			return `${f.fn} takes terms or parameters, never a bare literal`
		case "literalArgument":
			return `${f.fn} takes a term or a parameter, never a literal`
		case "payloadPattern":
			return `a str.pattern payload as matches's pattern, whose values the schema admits as patterns: ${f.relation}.${f.field} is ${f.type}`
		case "predicateLeaf":
			return `a domain predicate reads only its VALUE, not a ${f.leaf} reference`
		case "unprovedFact":
			return `a predicate that proves the declared fact ${f.fact} (${factPredicate[f.fact]}): domain ${f.domain} declares it, and its predicate does not state it`
		case "instantInput":
			return `a ${f.what} of a caller's type; an instant is the database's alone, stamped by the insert that adds its row or read from a stored one, never a value a caller states`
	}
}

/** A predicate conjunct that proves each fact, as a refused declaration names it. */
const factPredicate: { readonly [F in "nonzero" | "nonnegative" | "finite"]: string } = {
	nonzero: "VALUE <> 0, VALUE > 0, or a bound that excludes zero",
	nonnegative: "VALUE >= 0, or a low bound at or above zero",
	finite: "VALUE BETWEEN two finite bounds, or VALUE above and below finite bounds"
}

/**
 * Why a term reads no closed relation where it stands (scalar/compute/typing.ts ClosedRelations `none`): a fold's
 * combine, a builder's typing over its operands, or a domain predicate.
 */
export type NoClosedWhy = "foldCombine" | "builder" | "domainPredicate"

/** Why a term reads no closed relation where it stands, as a refusal of C.at, C.row or C.has there states it. */
const noClosedWhyText: { readonly [W in NoClosedWhy]: string } = {
	foldCombine: "a fold's combine reads its planes and its step alone",
	builder: "a builder types its term over its operands, which hold any closed read already typed",
	domainPredicate: "a domain predicate reads no closed relation of the schema"
}

/**
 * Why a term calls no declared function where it stands (scalar/compute/typing.ts DeclaredFunctions `none`): the host
 * evaluates it, or a builder types it over its operands.
 */
export type NoFunctionsWhy = "host" | "builder"

/** Why a term calls no declared function where it stands, as a refusal of Fn.call there states it. */
const noFunctionsWhyText: { readonly [W in NoFunctionsWhy]: string } = {
	host: "PostgreSQL alone evaluates a declared function, and the host evaluates a check, a domain predicate and a generated field",
	builder: "a builder types its term over its operands, which hold any call already built"
}

/**
 * A query's operation whose result PostgreSQL allocates, refused where the patterns of its operands do not bound it
 * within `limit` bytes (TermGap `allocation`), `bound` what they bound it at: a concatenation, a replace, a translate,
 * a lower, whose bound is its lowercase's, a regex read `what`, or a text search query's text read by `fn`, which
 * PostgreSQL refuses past `strings` bytes.
 */
export type Allocation =
	| { readonly kind: "concat" }
	| { readonly kind: "replace" }
	| { readonly kind: "translate" }
	| { readonly kind: "lower" }
	| { readonly kind: "regex"; readonly what: string }
	| { readonly kind: "textQuery"; readonly fn: string; readonly strings: number }

/** An allocation's refusal, past `limit` at `bound`, as its sentence names it. */
const allocationText = (a: Allocation, limit: number, bound: ConcatBound): string => {
	const at = (none: string, bounded: (bytes: number) => string): string =>
		bound.kind === "unbounded" ? none : bounded(bound.bytes)
	switch (a.kind) {
		case "concat":
			return `concat in a query over texts whose patterns bound the concatenation within ${limit} bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; ${at("an operand's pattern bounds no length", (b) => `the operands' patterns bound it at ${b} bytes`)}, so bound them, compare a text with the concatenation, which a query decides over texts of any length, or concatenate in a domain predicate, row check, generated field or fold`
		case "replace":
			return `replace in a query over texts whose patterns bound its result within ${limit} bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; ${at("the subject's or the replacement's pattern bounds no length", (b) => `the operands' patterns bound it at ${b} bytes`)}, so bound them, or replace in a domain predicate, row check or generated field`
		case "translate":
			return `translate in a query over a text whose pattern bounds it within ${limit} bytes: PostgreSQL's translate allocates four bytes for every byte of its operand and refuses past 1 GB, and a read never fails on a value; ${at("the operand's pattern bounds no length", (b) => `the operand's pattern bounds it at ${b} bytes`)}, so bound it, or translate in a domain predicate, row check or generated field`
		case "lower":
			return `lower in a query over a text whose pattern bounds its lowercase within ${limit} bytes: lower allocates its result, up to three halves of its operand's bytes, which PostgreSQL refuses past 1 GB, and a read never fails on a value; ${at("the operand's pattern bounds no length", (b) => `the operand's lowercase may take ${b} bytes`)}, so bound it, or lower in a domain predicate, row check or generated field`
		case "regex":
			return `${a.what} in a query over a text whose pattern bounds it within ${limit} bytes: PostgreSQL's regex engine widens its subject to four bytes for every byte and refuses past 1 GB, and a read never fails on a value; ${at("the subject's pattern bounds no length", (b) => `the subject's pattern bounds it at ${b} bytes`)}, so bound it, or read it in a domain predicate, row check or generated field`
		case "textQuery":
			return `${a.fn} in a query over a text whose pattern bounds it within ${limit} bytes: PostgreSQL refuses a query whose operands pass ${a.strings} bytes, and a read never fails on a value; ${at("the query's pattern bounds no length", (b) => `the query's pattern bounds it at ${b} bytes`)}, so bound it by its type or by Logic.when(Num.within(Text.octetLength(q), 0, ${limit}), ...)`
	}
}

/**
 * What a term's typing does not support (UnsupportedCapability `term`, scalar/compute/typing.ts and lower.ts), each
 * with the facts its sentence names; a type is its label (typeLabel):
 * - `closedRead`: `read` (C.at, C.row, C.has) where no closed relation is read, `why`; `functionCall`: a call of the
 *   declared function `fn` where none is called, `why`;
 * - `storedOnly`: an operation over `type`, which is stored only;
 * - `widening`, `conversion`: no widening, or no conversion, of `from` into `to`;
 * - `noOperation`: `fn` over `carriers`, which PostgreSQL has none of that grizzle admits; `sign`: sign over `type`;
 * - `netContainment`: `spelling` over `got`, no inet or cidr; `wallMicros`: Time.wall over the instant `instant`;
 * - `textSearch`: `fn` over `got`, no search document; `setAlgebra`: `fn` over `type`, no set; `singleton`: a singleton
 *   of `type`, no closed id; `rosterSet`: `relation`.row whose last key field `field` of `type` is no closed id;
 * - `volatileTerm`: the volatile function `fn` as a term;
 * - `lacks`: `fn` over `type`, which lacks `capability`;
 * - `castNone`, `castUnlike`, `castSubset`, `castBound`, `castLexical`: a cast from `from` to `to` that PostgreSQL has
 *   none of, between unlike types, narrowing a subset, into a computed bound `to` that no value of `from` proves, or
 *   from a text into `to`, which has no lexical form (`repeat` the most digits a side);
 * - `cosine`: cosine distance over another than a vector;
 * - `allocation`: a query's allocation past `limit` at `bound` (Allocation);
 * - `emptyPattern`, `unseenPattern`: a matches pattern of no value, or of a part `what` that can be any text;
 *   `neverMatches`: the XML Schema pattern `source`, which matches no text;
 * - `ownPackage`: a predicate `kind` its own package lowers, in a check;
 * - `textFunctionQuery`, `textDocumentQuery`: charLength or utf16Length, or textDocument, in a query;
 * - `floatCheck`: `fn` over `type`, float or money arithmetic, in a check; `checkOperation`: `fn` in a check;
 * - `exactSum`, `numericAggregate`, `avgMoney`, `nativeAggregate`, `minMax`: an aggregate over `type` grizzle or
 *   PostgreSQL has none of (scalar/aggregate.ts);
 * - `rangeEndpoint`: a range over `type`, an instant, money or another type no range admits (scalar/registry.ts).
 */
export type TermGap =
	| {
			readonly kind: "closedRead"
			readonly read: "C.at" | "C.row" | "C.has"
			readonly why: NoClosedWhy
	  }
	| { readonly kind: "functionCall"; readonly fn: string; readonly why: NoFunctionsWhy }
	| { readonly kind: "storedOnly"; readonly type: string }
	| { readonly kind: "callPattern"; readonly type: string }
	| { readonly kind: "widening"; readonly from: string; readonly to: string }
	| { readonly kind: "conversion"; readonly from: string; readonly to: string }
	| { readonly kind: "noOperation"; readonly fn: string; readonly carriers: ReadonlyArray<string> }
	| { readonly kind: "sign"; readonly type: string }
	| { readonly kind: "netContainment"; readonly spelling: string; readonly got: string }
	| { readonly kind: "wallMicros"; readonly instant: string }
	| { readonly kind: "textSearch"; readonly fn: string; readonly got: string }
	| { readonly kind: "setAlgebra"; readonly fn: string; readonly type: string }
	| { readonly kind: "singleton"; readonly type: string }
	| {
			readonly kind: "rosterSet"
			readonly relation: string
			readonly field: string
			readonly type: string
	  }
	| { readonly kind: "volatileTerm"; readonly fn: string }
	| {
			readonly kind: "lacks"
			readonly capability: "equality" | "ordering"
			readonly type: string
			readonly fn: string
	  }
	| { readonly kind: "castNone"; readonly from: string; readonly to: string }
	| { readonly kind: "castUnlike"; readonly from: string; readonly to: string }
	| { readonly kind: "castSubset"; readonly from: string; readonly to: string }
	| { readonly kind: "castBound"; readonly from: string; readonly to: string }
	| { readonly kind: "castLexical"; readonly to: string }
	| { readonly kind: "cosine" }
	| {
			readonly kind: "allocation"
			readonly allocation: Allocation
			readonly limit: number
			readonly bound: ConcatBound
	  }
	| { readonly kind: "emptyPattern" }
	| { readonly kind: "neverMatches"; readonly source: string }
	| { readonly kind: "unseenPattern"; readonly what: string }
	| { readonly kind: "ownPackage"; readonly predicate: string }
	| { readonly kind: "textFunctionQuery"; readonly fn: "charLength" | "utf16Length" }
	| { readonly kind: "textDocumentQuery" }
	| { readonly kind: "floatCheck"; readonly fn: string; readonly type: string }
	| { readonly kind: "checkOperation"; readonly fn: string }
	| { readonly kind: "exactSum"; readonly type: string }
	| { readonly kind: "numericAggregate"; readonly type: string }
	| { readonly kind: "avgMoney" }
	| { readonly kind: "nativeAggregate"; readonly fn: "sum" | "avg"; readonly type: string }
	| { readonly kind: "minMax"; readonly fn: string; readonly type: string }
	| {
			readonly kind: "rangeEndpoint"
			readonly type: string
			readonly endpoint: "instant" | "money" | "other"
	  }

/** Why a type is no range endpoint, as its refusal names it after the type. */
const rangeEndpointText: { readonly [E in "instant" | "money" | "other"]: string } = {
	instant:
		"is an instant, the database's alone, stamped by an insert or read from a stored row, where a range's ends are values a caller states; ranges are over int4, int8, date and domains over them",
	money: "is money, for which no range is admitted",
	other: "is not an admitted range endpoint; ranges are over int4, int8, date and domains over them"
}

/** What a term's typing does not support, as its refusal names it. */
const termGapText = (g: TermGap): string => {
	switch (g.kind) {
		case "closedRead":
			return `${g.read} here: ${noClosedWhyText[g.why]}`
		case "functionCall":
			return `a call of declared function ${g.fn}: ${noFunctionsWhyText[g.why]}`
		case "storedOnly":
			return `storage: ${g.type} is stored only, read whole as a head or a written value, so no scalar operation, rule, selection or filter reads it`
		case "callPattern":
			return `a match's pattern: ${g.type} is read only as Text.matches' pattern, so no operation, comparison, join, head or write reads it`
		case "widening":
			return `no widening of ${g.from} into ${g.to}`
		case "conversion":
			return `no conversion of ${g.from} into ${g.to}`
		case "noOperation":
			return `${g.fn}: PostgreSQL has no ${g.fn} over ${g.carriers.join(", ")} that grizzle admits`
		case "sign":
			return `sign: PostgreSQL has no sign over ${g.type}`
		case "netContainment":
			return `netContainment: ${g.spelling} reads an inet or a cidr on each side, not ${g.got}`
		case "wallMicros":
			return `Time.wall over an instant's microseconds: it reads milliseconds since the Unix epoch, Type.cast(Num.div(Type.base(${g.instant}), 1000n), int8)`
		case "textSearch":
			return `textSearch: ${g.fn} reads a search document, not ${g.got}`
		case "setAlgebra":
			return `setAlgebra: ${g.type} has no ${g.fn}; it is a set over a roster's`
		case "singleton":
			return `setAlgebra: ${g.type} has no singleton; it is a closed id's`
		case "rosterSet":
			return `a set over a roster: ${g.relation}'s last key field ${g.field} is ${g.type}, no closed id`
		case "volatileTerm":
			return `an immutable or stable function as a term, a function of its operands; ${g.fn} is volatile, which a match calls as a source`
		case "lacks":
			return `${g.capability}: ${g.type} has no ${g.fn}`
		case "castNone":
			return `cast: PostgreSQL has no cast from ${g.from} to ${g.to} that grizzle admits`
		case "castUnlike":
			return `cast: ${g.from} and ${g.to} are different types with no cast between them`
		case "castSubset":
			return `cast: into ${g.to}, a closed id of a subset ${g.from} is not within: no cast narrows a subset, and a value of the subset comes from a value of that subset`
		case "castBound":
			return `cast: into ${g.to}, a computed numeric's bound, which no conversion rounds into: its operand's bounds prove no value of ${g.from} within it; cast into numeric, or into numeric(p, s) under a guard that proves the value fits`
		case "castLexical":
			return `cast: ${g.to} has no lexical form a text parses into; the forms are an integer type's, an exact integer's, numeric(p, s) with 0 <= s <= p, float8's, bool's and date's; Text.parseNumeric(x) reads any decimal text into numeric exactly`
		case "cosine":
			return "vectorDistance: cosine distance is defined only over a vector"
		case "allocation":
			return allocationText(g.allocation, g.limit, g.bound)
		case "emptyPattern":
			return "a pattern of at least one value: the closed relation it reads holds no row, so the match could never be stated"
		case "neverMatches":
			return `a pattern some text matches: the XML Schema pattern ${g.source} matches no text value, so the match could never hold`
		case "unseenPattern":
			return `a pattern whose every value is seen when the schema compiles: matches's pattern is a text literal, a closed relation's str.pattern payload (C.at) or a Logic.cond of them, each value admitted inside PostgreSQL's regex compile space; a ${g.what} can be any text, so no measure bounds it`
		case "ownPackage":
			return `${g.predicate}: lowered by its own package, not the scalar catalogue`
		case "textFunctionQuery":
			return `${g.fn} in a query: it exists only in domain predicates and row checks, because queries have no text functions`
		case "textDocumentQuery":
			return "textDocument in a query: a search document is a generated field's, which PostgreSQL parses where it writes its row, and a query matches and ranks the document the field stores"
		case "floatCheck":
			return `${g.fn} over ${g.type} in a domain predicate or row check: float arithmetic renders through a scalar subquery and money arithmetic through money's STABLE cast to numeric, and a CHECK holds neither`
		case "exactSum":
			return `an exact sum over ${g.type}`
		case "numericAggregate":
			return `a numeric aggregate over ${g.type}`
		case "avgMoney":
			return "avg: PostgreSQL does not define AVG(money); an explicit cast to numeric expresses a numeric mean"
		case "nativeAggregate":
			return `${g.fn}: ${g.type} has no native ${g.fn === "sum" ? "SUM" : "AVG"}`
		case "minMax":
			return `minMax: PostgreSQL has no ${g.fn} over ${g.type}`
		case "rangeEndpoint":
			return `rangeEndpoint: ${g.type} ${rangeEndpointText[g.endpoint]}`
		case "checkOperation":
			return `${g.fn} in a domain predicate or row check: a check admits the operations the host evaluates for the DomainLiteral check, which are comparisons, between, in, boolean composition, abs, sign, arithmetic, Logic.cond, Logic.when, casts, charLength, octetLength, utf16Length, range endpoints, greatest and the set algebra`
	}
}

/** A head term a builder's operand refuses, as headOnlyOperand names it: an aggregate or a producer `fn`, or a head term. */
export type HeadOnly =
	| { readonly kind: "aggregate"; readonly fn: string }
	| { readonly kind: "producer"; readonly fn: string }
	| { readonly kind: "term" }

/**
 * A public scalar builder's call malformed (Malformation `builder`, scalar/compute/builders.ts), each with the facts its
 * sentence names; a type is its label (typeLabel):
 * - `fieldDescriptor`, `unreadableDescriptor`, `undescribedField`: no field descriptor of the kinds a builder takes,
 *   one whose properties a refusing proxy hides, or one the builder's typing never met;
 * - `termAs`: no term as `what`, `how` a predicate, a literal standing first, or a head term (`head`);
 *   `guardSubject`, `matchesSubject`: no term as a guard's or matches's subject;
 * - `predicateAs`: `what` not a predicate, a term of `type` (`typed`) or none (`untyped`);
 * - `scalarOperand`, `literalOperand`, `unknownOperand`: a predicate as a scalar operand, a literal where a term or a
 *   parameter stands, or an operand the typing never met;
 * - `plainValue`: a value of `type`, no plain SQL type;
 * - `literalList`: no finite list of literals;
 * - `operands`: `count` operands for `fn` it does not take; `scale`, `integerScale`: `fn`'s scale missing or no
 *   integer; `terms`, `sets`: no term, or not two sets, for `fn`; `singleton`: no one closed id; `predicates`: no list
 *   of predicates for `spelled`;
 * - `patternSource`, `xsdPatternSource`, `patternOperand`: no pattern source string, no XML Schema one, or a string as
 *   matches's pattern;
 * - `translateOperands`, `translateStrings`: translate's three operands, or its from and to strings;
 * - `queryOperand`, `searchOperands`, `searchQuery`: `parser`Query's text, `fn`'s two operands, or its query made by
 *   another;
 * - `wallOperands`, `replaceWhitespaceOperand`: Time.wall's two operands, replaceWhitespace's one;
 * - `emptySearchDocument`, `searchPart`, `searchWeight`: a search document of no part, a part not [weight, text], or
 *   its weight none of A, B, C and D;
 * - `guard`, `whenBranch`: no guard a guard builder made, or `fn`'s branch (when, whenHolds) no function of the
 *   guarded subject;
 * - `rosterMember`: the descriptor of roster `roster`, no member of it;
 * - `rangeOperand`: `fn` over no range;
 * - `makeVariant`, `makeArm`, `makeFields`, `makeFieldNames`: make's variant no variant's descriptor, its arm no handle
 *   of `variant`'s arms (`handles`), its fields unreadable, or not exactly the arm `handle`'s `fields`;
 * - `termCopy`: a copy of a term or predicate a builder made, an object spread of one (scalar/compute/term.ts);
 * - `keyValueType`, `keyValuePredicate`: a closed read's key value at `field` of another type, or a predicate;
 *   `keyValues`: the read `read` of other than `count` key values; `closedPayload`: no payload field of the closed
 *   relation `relation`, `given` the JSON of what names it; `closedField`: no field `field` of it
 *   (scalar/compute/closed.ts).
 */
export type BuilderFault =
	| { readonly kind: "fieldDescriptor" }
	| { readonly kind: "unreadableDescriptor" }
	| { readonly kind: "undescribedField" }
	| {
			readonly kind: "termAs"
			readonly what: string
			readonly how:
				| { readonly kind: "predicate" }
				| { readonly kind: "leadingLiteral" }
				| { readonly kind: "headOnly"; readonly head: HeadOnly }
	  }
	| {
			readonly kind: "predicateAs"
			readonly what: string
			readonly given:
				| { readonly kind: "typed"; readonly type: string }
				| { readonly kind: "untyped" }
	  }
	| { readonly kind: "guardSubject" }
	| { readonly kind: "matchesSubject" }
	| { readonly kind: "scalarOperand" }
	| { readonly kind: "literalOperand" }
	| { readonly kind: "unknownOperand" }
	| { readonly kind: "plainValue"; readonly type: string }
	| { readonly kind: "literalList" }
	| { readonly kind: "operands"; readonly count: "one" | "two" | "three"; readonly fn: string }
	| { readonly kind: "scale"; readonly fn: string }
	| { readonly kind: "integerScale"; readonly fn: string }
	| { readonly kind: "terms"; readonly fn: string }
	| { readonly kind: "sets"; readonly fn: string }
	| { readonly kind: "singleton" }
	| { readonly kind: "predicates"; readonly spelled: string }
	| { readonly kind: "patternSource" }
	| { readonly kind: "xsdPatternSource" }
	| { readonly kind: "patternOperand" }
	| { readonly kind: "patternParam" }
	| { readonly kind: "translateOperands" }
	| { readonly kind: "translateStrings" }
	| { readonly kind: "queryOperand"; readonly parser: string }
	| { readonly kind: "searchOperands"; readonly fn: string }
	| { readonly kind: "searchQuery"; readonly fn: string }
	| { readonly kind: "wallOperands" }
	| { readonly kind: "replaceWhitespaceOperand" }
	| { readonly kind: "emptySearchDocument" }
	| { readonly kind: "searchPart" }
	| { readonly kind: "searchWeight" }
	| { readonly kind: "guard" }
	| { readonly kind: "whenBranch"; readonly fn: "when" | "whenHolds" }
	| { readonly kind: "rosterMember"; readonly roster: string }
	| { readonly kind: "rangeOperand"; readonly fn: string }
	| { readonly kind: "makeVariant" }
	| { readonly kind: "makeArm"; readonly variant: string; readonly handles: ReadonlyArray<string> }
	| { readonly kind: "makeFields" }
	| {
			readonly kind: "makeFieldNames"
			readonly handle: string
			readonly fields: ReadonlyArray<string>
	  }
	| { readonly kind: "termCopy" }
	| { readonly kind: "keyValueType"; readonly field: string }
	| { readonly kind: "keyValuePredicate"; readonly field: string }
	| { readonly kind: "keyValues"; readonly read: string; readonly count: number }
	| { readonly kind: "closedPayload"; readonly relation: string; readonly given: string }
	| { readonly kind: "closedField"; readonly relation: string; readonly field: string }

/**
 * The refusal of a head term where an operand stands (scalar/compute/term.ts headOnlyOperand): `wanted`, then what
 * the head term is.
 */
export const headOnlyText = (wanted: string, head: HeadOnly): string => {
	const named =
		head.kind === "aggregate"
			? `r.${head.fn}(...) is an aggregate`
			: head.kind === "producer"
				? `r.${head.fn}(...) is a producer`
				: "a head term"
	return `${wanted}: ${named}, which stands only as a column of a find head; to compute with its result, find it in an interior stage (r.interior) and compute over the variable that matches that column`
}

/** A builder's operand that is not the term it wants, `how`, as its refusal names it. */
const termAsText = (
	what: string,
	how: Extract<BuilderFault, { readonly kind: "termAs" }>["how"]
): string => {
	const wanted = `a term as ${what}`
	switch (how.kind) {
		case "predicate":
			return `${wanted}, not a predicate`
		case "leadingLiteral":
			return `${wanted}: a literal never stands first`
		case "headOnly":
			return headOnlyText(wanted, how.head)
	}
}

/** The guard a Logic.when takes, as its refusal names it. */
const guardText =
	"a guard a scalar guard builder made: Num.nonzero, Num.nonnegative, Num.positive, Num.isFinite, Num.within or Text.matches of a literal pattern"

/** A builder's malformed call, as its refusal names it. */
const builderFaultText = (f: BuilderFault): string => {
	switch (f.kind) {
		case "fieldDescriptor":
			return "a field descriptor: int2, int4, int8, numeric, float4, float8, money, bool, inet, cidr, uuid, str.regex, domain, range, closedId or vector"
		case "unreadableDescriptor":
			return "a field descriptor whose properties can be read: no refusing proxy"
		case "undescribedField":
			return "a field descriptor"
		case "termAs":
			return termAsText(f.what, f.how)
		case "guardSubject":
			return "a term as a guard's subject"
		case "matchesSubject":
			return "a term as matches's subject"
		case "predicateAs":
			return f.given.kind === "typed"
				? `a predicate as ${f.what}, or a boolean term: this term is ${f.given.type}`
				: `a predicate as ${f.what}`
		case "scalarOperand":
			return "a scalar operand, not a predicate"
		case "literalOperand":
			return "a term or a parameter here, never a literal"
		case "unknownOperand":
			return "an operand"
		case "plainValue":
			return `a value of a plain SQL type, not ${f.type}`
		case "literalList":
			return "a finite list of literals"
		case "operands":
			return `${f.count} operand${f.count === "one" ? "" : "s"} for ${f.fn}`
		case "scale":
			return `${f.fn}(x, scale)`
		case "integerScale":
			return `an integer scale for ${f.fn}`
		case "terms":
			return `at least one term for ${f.fn}`
		case "sets":
			return `two sets for ${f.fn}`
		case "singleton":
			return "one closed id for singleton"
		case "predicates":
			return `one list of predicates: ${f.spelled}([p, q])`
		case "patternSource":
			return "a pattern source string"
		case "xsdPatternSource":
			return "an XML Schema pattern source string"
		case "patternOperand":
			return "a Pattern as matches's pattern, Text.pattern(source), Text.patternParam(name, flags), or a text term: a string is no pattern"
		case "patternParam":
			return 'a parameter name and its flags for Text.patternParam: "u", "su", "iu" or "isu"'
		case "translateOperands":
			return "three operands for translate: a text term, from and to"
		case "translateStrings":
			return "strings as translate's from and to, which state its map where the call is written"
		case "queryOperand":
			return `one operand for ${f.parser}Query: its text`
		case "searchOperands":
			return `two operands for ${f.fn}: a search document and a query`
		case "searchQuery":
			return `a query Search.websearch or Search.plain made as ${f.fn}'s second operand`
		case "wallOperands":
			return "two operands for Time.wall: an instant and a zone"
		case "replaceWhitespaceOperand":
			return "one operand for replaceWhitespace: a text term"
		case "emptySearchDocument":
			return "a search document of at least one part, each [weight, text]"
		case "searchPart":
			return "a search document's part, [weight, text]: a weight label and a text term"
		case "searchWeight":
			return "a search document's part's weight, one of A, B, C and D"
		case "guard":
			return guardText
		case "whenBranch":
			return `a function of the guarded subject as ${f.fn}'s branch`
		case "rosterMember":
			return `a descriptor that is no roster's: a member of roster ${f.roster} is ${f.roster}.handle(member)`
		case "rangeOperand":
			return `${f.fn}(range)`
		case "makeVariant":
			return "a variant's descriptor as make's variant"
		case "makeArm":
			return `a handle of an arm of variant ${f.variant} as make's arm (${f.handles.join(", ")})`
		case "makeFields":
			return "make's fields whose properties can be read"
		case "makeFieldNames":
			return `make's fields, exactly the arm ${f.handle}'s: ${f.fields.join(", ")}`
		case "keyValueType":
			return `a key value of ${f.field}'s type at its position`
		case "keyValuePredicate":
			return `a key value of ${f.field}, not a predicate`
		case "keyValues":
			return `${f.read}: ${f.count} key value(s), one per key field in key order`
		case "closedPayload":
			return `a payload field of ${f.relation}, a field beside its key, first; ${f.given} is none`
		case "closedField":
			return `a field of ${f.relation}; ${f.field} is none`
		case "termCopy":
			return "a term or predicate a builder made: a copy of one (an object spread) is neither, because a term's phantom types are its builder's"
	}
}

/**
 * A scalar declaration malformed (Malformation `declaration`, scalar/closed-id.ts, domain.ts, registry.ts, range.ts,
 * vector.ts, pg.ts and search.ts), each with the facts its sentence names:
 * - `closedRelation`: no closed relation closed.ordered or closed.unordered built;
 * - `subset`: a closed id's subset malformed (ClosedSubsetFault);
 * - `predicateCallback`, `predicateBuilt`, `provesObject`, `provesFact`, `domainName`, `domainArity`: a domain's
 *   predicate no callback or none built from Logic, its proves no object or naming no fact, its name no declared name,
 *   or its call of another arity;
 * - `unreadableField`, `descriptorCopy`, `unbrandedDescriptor`: a field descriptor a refusing proxy hides, a copy of
 *   one, or none a builder made;
 * - `variantArms`, `armFields`: a variant's arms not each a handle of `closed` once in order (`handles`), or an arm's
 *   fields not each named once;
 * - `rangeWidth`: a range width over `over` out of its range up to `most`; `extraArguments`: `label` given more than
 *   its arguments;
 * - `vectorArguments`, `vectorDimensions`: vector(n) given more than its dimensions, or dimensions out of 1 to `most`;
 * - `numericTypmod`: numeric(p, s) without both;
 * - `searchConfiguration`: no text search configuration of `configurations`.
 */
export type DeclarationFault =
	| { readonly kind: "closedRelation" }
	| { readonly kind: "subset"; readonly subset: ClosedSubsetFault }
	| { readonly kind: "predicateCallback" }
	| { readonly kind: "predicateBuilt" }
	| { readonly kind: "provesObject" }
	| { readonly kind: "provesFact" }
	| { readonly kind: "domainName" }
	| { readonly kind: "domainArity" }
	| { readonly kind: "unreadableField" }
	| { readonly kind: "descriptorCopy" }
	| { readonly kind: "unbrandedDescriptor" }
	| {
			readonly kind: "variantArms"
			readonly closed: string
			readonly handles: ReadonlyArray<string>
	  }
	| { readonly kind: "armFields" }
	| { readonly kind: "rangeWidth"; readonly over: "date" | "int4" | "int8"; readonly most: string }
	| { readonly kind: "extraArguments"; readonly label: string }
	| { readonly kind: "vectorArguments" }
	| { readonly kind: "vectorDimensions"; readonly most: number }
	| { readonly kind: "numericTypmod" }
	| { readonly kind: "searchConfiguration"; readonly configurations: ReadonlyArray<string> }

/**
 * A closed id's subset malformed (DeclarationFault `subset`, scalar/closed-id.ts and registry.ts): no subset object,
 * one of no nonempty list, a handle of no roster `closed`, the handles of `closed` not once each in order or every one
 * (`order`), a call of more arguments, or one a refusing proxy hides.
 */
export type ClosedSubsetFault =
	| { readonly kind: "shape" }
	| { readonly kind: "empty" }
	| { readonly kind: "handles"; readonly closed: string }
	| { readonly kind: "order"; readonly closed: string }
	| { readonly kind: "arity" }
	| { readonly kind: "unreadable" }

/** A closed id's malformed subset, as its refusal names it. */
const closedSubsetFaultText = (f: ClosedSubsetFault): string => {
	switch (f.kind) {
		case "shape":
			return "a closed id's subset as { only: handles } or { except: handles }"
		case "empty":
			return "a closed id's subset of a nonempty list of handles"
		case "handles":
			return `a closed id's subset of handles of ${f.closed}`
		case "order":
			return `a closed id's subset of handles of ${f.closed}, each once in its order, short of every handle`
		case "arity":
			return "closedId(roster) or closedId(roster, { only } or { except })"
		case "unreadable":
			return "a closed id's subset whose properties can be read: no refusing proxy"
	}
}

/** A malformed scalar declaration, as its refusal names it. */
const declarationFaultText = (f: DeclarationFault): string => {
	switch (f.kind) {
		case "closedRelation":
			return "a closed relation, built by closed.ordered(name, handles) or closed.unordered(name, handles)"
		case "subset":
			return closedSubsetFaultText(f.subset)
		case "predicateCallback":
			return "a predicate callback (v) => predicate over the value"
		case "predicateBuilt":
			return "a predicate built from Logic's comparisons over the value, or a boolean term"
		case "provesObject":
			return "{ proves: [...] }, the facts the predicate proves"
		case "provesFact":
			return "facts the predicate proves: nonzero, nonnegative or finite"
		case "domainName":
			return "a domain name: a declared name, the domain's identity; a name given as a string"
		case "domainArity":
			return "domain(key, name, base), domain(key, name, base, predicate) or domain(key, name, base, predicate, { proves })"
		case "unreadableField":
			return "a field descriptor a builder made, whose properties can be read: no refusing proxy"
		case "descriptorCopy":
			return "a field descriptor a builder made: a copy of one (an object spread) is none, because a descriptor's host type is its builder's"
		case "unbrandedDescriptor":
			return "a field descriptor a builder made: one of public/fields.ts's, or a str.regex, str.and or str.bytes text"
		case "variantArms":
			return `a variant's arms, each of a handle of ${f.closed}, each once in its order (${f.handles.join(", ")})`
		case "armFields":
			return "an arm's fields, each named once by a declared name"
		case "rangeWidth":
			return f.over === "date"
				? `a range width over date: a JavaScript integer count of days 1-${f.most}`
				: f.over === "int4"
					? `a range width over int4: a JavaScript integer 1-${f.most}`
					: `a range width over int8: a bigint 1-${f.most}`
		case "extraArguments":
			return `${f.label}: its arguments alone`
		case "vectorArguments":
			return "vector(n): the dimensions alone"
		case "vectorDimensions":
			return `vector dimensions: an integer 1-${f.most}`
		case "numericTypmod":
			return "numeric(p, s): its precision and its scale, both declared"
		case "searchConfiguration":
			return `a text search configuration of pg_catalog's: ${f.configurations.join(", ")}`
	}
}

/**
 * What a backfill draws anew on a relation that may hold rows (DraftRefusal `backfill`): the counts and ends of the
 * family `family` (`family`), the place `relation`.`field` (`place`), or the column `table`.`column` a containment
 * carries from `source`.`value` (`carried`).
 */
export type BackfillDrawn =
	| { readonly kind: "family"; readonly family: FamilyName }
	| { readonly kind: "place"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "carried"
			readonly table: string
			readonly column: string
			readonly source: string
			readonly value: string
	  }

/**
 * Why no backfill draws a drawn column of stored rows (DraftRefusal `backfill`): the member's stored rows have no
 * key the snapshot records (`unkeyed`) or the key they were distinct by is gone (`keyGone`); the family's index is drawn
 * anew while a fold keeps its stored accumulators (`indexAnew`); no order draws the columns, each derivation of a
 * `cycle` reading a column the next draws, each step the cells it draws and the one it reads (`cycle`); or a tree's
 * pre-order `intervals` are drawn anew, which the stored rows determine only by intervals the migration keeps
 * (`intervals`).
 */
export type BackfillWhy =
	| { readonly kind: "unkeyed"; readonly member: string }
	| { readonly kind: "keyGone"; readonly member: string }
	| { readonly kind: "indexAnew" }
	| {
			readonly kind: "cycle"
			readonly cycle: ReadonlyArray<{
				readonly draws: ReadonlyArray<string>
				readonly reading: string
			}>
	  }
	| { readonly kind: "intervals"; readonly intervals: NonEmptyReadonlyArray<string> }

/** What a backfill draws, and why it cannot, as a draft's refusal names it. */
const backfillText = (drawn: BackfillDrawn, why: BackfillWhy): string => {
	const what = ((): string => {
		switch (drawn.kind) {
			case "family":
				return `the family ${drawn.family.owner}.${drawn.family.count} added to relations that may hold rows`
			case "place":
				return `the place ${drawn.relation}.${drawn.field} added to a relation that may hold rows`
			case "carried":
				return `${drawn.table}.${drawn.column}, which a containment carries from ${drawn.source}.${drawn.value}, added to a table that may hold rows`
		}
	})()
	const reason = ((): string => {
		switch (why.kind) {
			case "unkeyed":
				return `${why.member}'s stored rows have no key the snapshot records`
			case "keyGone":
				return `the key ${why.member}'s stored rows were distinct by is gone`
			case "indexAnew":
				return "its index is drawn anew while a fold keeps its stored accumulators"
			case "cycle":
				return `no order draws its columns, each derivation of a cycle reading a column the next draws: ${why.cycle.map((w) => `${w.draws.join(", ")} drawn reading ${w.reading}`).join("; ")}`
			case "intervals":
				return `its rows' pre-order intervals, ${why.intervals.join(", ")}, drawn anew: the stored rows alone determine a tree only by an installed tree's intervals the migration keeps`
		}
	})()
	return `backfilling ${what}: ${reason}`
}

/**
 * A change a migration's draft does not make (UnsupportedCapability `migration`): the installed schema, the migration
 * identity or an extension's schema changed (`installedSchema`); the installed schema, its ledger or the rule judge
 * removed (`removing`); a login and a role exchanging one name (`loginRoleExchange`); a variant's arms changed
 * otherwise than in place (`variantRearranged`); a domain's base type changed (`domainBase`); the key generation
 * `column` of a standing table changed (`keyGeneration`); a backfill of drawn columns no rule draws (`backfill`); two
 * decisions of a draft, the `decided` and the `other`, each its site's role in its file, spelled alike as `spelled`
 * (`decisionsAlike`); a column of `table` past its `limit` attribute numbers, `attnums` counting the dropped ones
 * (`attributes`); or a crossing's rename in place of a schema or role `from` onto `to`, a name the installation holds
 * for another object no rename of the crossing frees first (`renamedOntoHeld`, render/generate.ts inPlaceRenames).
 */
export type DraftRefusal =
	| { readonly kind: "installedSchema" }
	| { readonly kind: "removing"; readonly object: "schema" | "ledger" | "judge" }
	| { readonly kind: "loginRoleExchange" }
	| { readonly kind: "variantRearranged" }
	| { readonly kind: "domainBase" }
	| { readonly kind: "keyGeneration"; readonly column: string }
	| { readonly kind: "backfill"; readonly drawn: BackfillDrawn; readonly why: BackfillWhy }
	| {
			readonly kind: "decisionsAlike"
			readonly decided: { readonly role: string; readonly file: string }
			readonly other: { readonly role: string; readonly file: string }
			readonly spelled: string
	  }
	| {
			readonly kind: "attributes"
			readonly table: string
			readonly limit: number
			readonly attnums: number
	  }
	| {
			readonly kind: "renamedOntoHeld"
			readonly object: "schema" | "role"
			readonly from: string
			readonly to: string
	  }

/** A change a draft does not make, as its refusal names it. */
const draftRefusalText = (m: DraftRefusal): string => {
	switch (m.kind) {
		case "installedSchema":
			return "changing the installed schema, the migration identity or an extension's schema: a new installation"
		case "removing":
			switch (m.object) {
				case "schema":
					return "removing the installed schema"
				case "ledger":
					return "removing the installed schema's ledger"
				case "judge":
					return "removing the rule judge, which every installation holds"
			}
		case "loginRoleExchange":
			return "a login and a role exchanging one name, which no statement turns into each other: rename one of them"
		case "variantRearranged":
			return "a variant's arms changed otherwise than in place: an arm of a code past every arm's (appended to its roster or taken into its subset), an arm of no field taken in or left out, or a field appended to the arm of its greatest code migrate in place; an arm with fields left out of the subset or taken in below an arm's code, and a field removed, retyped or added to another arm, rewrite every stored value: a custom migration"
		case "domainBase":
			return "changing the base type of a domain, which changes the type of every column it types: a custom migration"
		case "keyGeneration":
			return `migrate: the key generation ${m.column} of a table that stands, declared, dropped or generated otherwise; a key generation is part of the primary key every stored row is known by, so it changes only with a table created afresh`
		case "backfill":
			return backfillText(m.drawn, m.why)
		case "decisionsAlike":
			return `a draft whose decisions read apart: ${m.decided.role} in ${m.decided.file} and ${m.other.role} in ${m.other.file} are spelled alike (${m.spelled}), so the reviewed SQL cannot tell the two decisions apart; make the changes in two migrations`
		case "attributes":
			return `a column of ${m.table} past its ${m.limit} attribute numbers, ${m.attnums} counting the dropped columns', which PostgreSQL never reuses: recreate the table`
		case "renamedOntoHeld":
			return `a crossing renaming the ${m.object} ${m.from} in place to ${m.to}, which the installation holds for another ${m.object} that no rename of the crossing frees first: rename or drop that ${m.object} in a migration before it`
	}
}

/**
 * What an approximate search's source is where the search ranks one rule's projection (ApproximateGap `source`,
 * `rankedSource`, `rankedScan`): an aggregate, a union, a bounded subset, another search, a recursion, a query with
 * attachments, an ordered delivery, a probe's navigation step, a declared function's rows, a rule marking an
 * existence, a rule producing ranges (every node kind a projection's own region holds), or the node kind `node`.
 */
export type SourceShape =
	| { readonly kind: "aggregate" }
	| { readonly kind: "union" }
	| { readonly kind: "take" }
	| { readonly kind: "approximate" }
	| { readonly kind: "recursive" }
	| { readonly kind: "attach" }
	| { readonly kind: "ordered" }
	| { readonly kind: "step" }
	| { readonly kind: "call" }
	| { readonly kind: "mark" }
	| { readonly kind: "produce" }
	| { readonly kind: "node"; readonly node: string }

/** A source's shape, as an approximate search's refusal names it. */
const sourceShapeText = (s: SourceShape): string => {
	switch (s.kind) {
		case "aggregate":
			return "an aggregate rule, whose output is a nonlinear fold rather than a distance of one stored vector"
		case "union":
			return "a union of rules, which no single index orders"
		case "take":
			return "a bounded subset, whose own order already selects among the rows"
		case "approximate":
			return "another approximate search"
		case "recursive":
			return "a recursive relation"
		case "attach":
			return "a query with attachments"
		case "ordered":
			return "an ordered delivery"
		case "step":
			return "a navigation step of a rule's probe"
		case "call":
			return "a declared function's rows, which no index of a table orders"
		case "mark":
			return "a rule whose head marks an existence, a column no stored vector's index orders by"
		case "produce":
			return "a rule whose head produces ranges, facts per binding rather than its projection"
		case "node":
			return `a ${s.node} node`
	}
}

/**
 * What a search's `by` names where Distance.cosine stands (ApproximateGap `score`): a plain column, a parameter, a
 * literal, the operation `op`, a cast, a conditional, a cases, a variant's operation, a domain value, a read, a row or
 * a membership test of a closed relation, or a call of a declared function.
 */
export type ScoreLabel =
	| { readonly kind: "column"; readonly column: string }
	| { readonly kind: "param"; readonly param: string }
	| { readonly kind: "literal" }
	| { readonly kind: "operation"; readonly op: string }
	| { readonly kind: "cast" }
	| { readonly kind: "cond" }
	| { readonly kind: "cases" }
	| { readonly kind: "variant" }
	| { readonly kind: "value" }
	| { readonly kind: "closedAt"; readonly relation: string; readonly field: string }
	| { readonly kind: "closedRow"; readonly relation: string }
	| { readonly kind: "closedHas"; readonly relation: string }
	| { readonly kind: "call"; readonly fn: string }

/** A score's term, as an approximate search's refusal names it. */
const scoreLabelText = (l: ScoreLabel): string => {
	switch (l.kind) {
		case "column":
			return `the plain column ${l.column}`
		case "param":
			return `the parameter ${l.param}`
		case "literal":
			return "a literal"
		case "operation":
			return `the operation ${l.op}`
		case "cast":
			return "a cast"
		case "cond":
			return "a conditional"
		case "cases":
			return "a cases"
		case "variant":
			return "a variant's operation"
		case "value":
			return "a domain value"
		case "closedAt":
			return `a read of closed relation ${l.relation}'s ${l.field}`
		case "closedRow":
			return `a row of closed relation ${l.relation}`
		case "closedHas":
			return `a membership test of closed relation ${l.relation}`
		case "call":
			return `a call of declared function ${l.fn}`
	}
}

/**
 * Why an attachment is a statement of its own (ApproximateGap `pipelined`): it is an attachment of an attachment's
 * child (`nested`), or its child delivers bytea, is recursive, is an approximate source, has attachments of its own,
 * or is a heterogeneous union.
 */
export type PipelinedWhy =
	| "nested"
	| "bytea"
	| "recursive"
	| "approximate"
	| "attached"
	| "heterogeneous"

/** Why an attachment is a statement of its own, as its refusal names it. */
const pipelinedWhyText: { readonly [W in PipelinedWhy]: string } = {
	nested: "an attachment of an attachment's child is a statement of its own",
	bytea: "a child delivering bytea delivers each value in chunks, which no array carries",
	recursive: "a recursive child is seeded once from the parent keys",
	approximate: "an approximate source evaluates once per execution",
	attached: "a child with attachments of its own delivers nested sets",
	heterogeneous: "a heterogeneous union delivers one statement per group"
}

/**
 * A use that would read approximate candidates as exact evidence (ApproximateGap `misuse`): recursive feedback, a
 * page, a law's violation query or a derived relation's definition.
 */
export type ApproximateUse = "recursion" | "page" | "law" | "derived"

/** Where the ranked vector is bound from, where a stored relation's scan binds none (ApproximateGap `rankedScan`). */
export type RankedFrom =
	| { readonly kind: "relation"; readonly relationKind: string; readonly relation: string }
	| { readonly kind: "shape"; readonly shape: SourceShape }

/**
 * An approximate search grizzle does not run (UnsupportedCapability `approximate`, check/approximate and
 * lower/shapes/vector), by what it meets:
 * - `parents`, `enclosingRow`, `outer`, `correlated`: a source read per row, at the attachment parent variables
 *   `parents`, a row of the enclosing rule, the outer rows of `outer`, or the attachment `attachment` (`node`)
 *   equating its parent's `parent` with `child` of the search `search`;
 * - `sharedSearch`, `pipelined`: the search `search` read by the attachment `attachment` (`node`) and outside it, or
 *   under its statement of its own, for `why`;
 * - `misuse`: candidates `approximate` under `consumer`, a `use` that reads them as exact evidence;
 * - `source`, `reshaped`, `unknownScore`, `score`, `operands`, `rowVectors`, `queryVector`: a source that is no one
 *   rule's projection, a filter or negation `node` (`nodeKind`) reshaping its heading, a `by` naming no column, one
 *   naming `label`, a cosine distance of other than two operands, two vectors read from rows, or no query vector;
 * - `rankedSource`, `regionVariable`, `binder`, `anchoredQuery`, `rankedScan`, `vectorField`, `dimensions`: the ranked
 *   vector `column` from a `shape`, of no region variable, bound by other than one match, ranked against its own
 *   match's vector, from no stored relation's scan, of no vector field `relation`.`field`, or of `dimensions` past
 *   HNSW's `most`;
 * - `distinctUniverse`, `orderedStream`, `feedbackUniverse`: an eligible universe `member` owing a DISTINCT, the
 *   searched `relation` read through more than its ordered stream, or a universe reading recursive feedback;
 * - `plainScan`: the searched `relation` read by more than one plain scan its ordered stream can bound.
 */
export type ApproximateGap =
	| { readonly kind: "parents"; readonly parents: ReadonlyArray<string> }
	| { readonly kind: "enclosingRow" }
	| { readonly kind: "outer"; readonly outer: ReadonlyArray<string> }
	| {
			readonly kind: "correlated"
			readonly attachment: string
			readonly node: string
			readonly parent: string
			readonly child: string
			readonly search: string
	  }
	| {
			readonly kind: "sharedSearch"
			readonly search: string
			readonly attachment: string
			readonly node: string
	  }
	| {
			readonly kind: "pipelined"
			readonly attachment: string
			readonly node: string
			readonly why: PipelinedWhy
			readonly search: string
	  }
	| {
			readonly kind: "misuse"
			readonly use: ApproximateUse
			readonly approximate: string
			readonly consumer: string
	  }
	| { readonly kind: "source"; readonly score: string; readonly shape: SourceShape }
	| { readonly kind: "reshaped"; readonly node: string; readonly nodeKind: string }
	| { readonly kind: "unknownScore"; readonly score: string }
	| { readonly kind: "score"; readonly score: string; readonly label: ScoreLabel }
	| { readonly kind: "operands" }
	| { readonly kind: "rowVectors"; readonly score: string }
	| { readonly kind: "queryVector" }
	| { readonly kind: "rankedSource"; readonly column: string; readonly shape: SourceShape }
	| { readonly kind: "regionVariable"; readonly column: string }
	| { readonly kind: "binder"; readonly column: string }
	| { readonly kind: "anchoredQuery"; readonly column: string }
	| { readonly kind: "rankedScan"; readonly column: string; readonly from: RankedFrom }
	| { readonly kind: "vectorField"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "dimensions"
			readonly most: number
			readonly relation: string
			readonly field: string
			readonly dimensions: number
	  }
	| { readonly kind: "distinctUniverse"; readonly member: string }
	| { readonly kind: "orderedStream"; readonly relation: string }
	| { readonly kind: "feedbackUniverse" }
	| { readonly kind: "plainScan"; readonly relation: string }

/** A use of approximate candidates as exact evidence, as its refusal names it. */
const approximateMisuseText = (g: Extract<ApproximateGap, { readonly kind: "misuse" }>): string => {
	switch (g.use) {
		case "recursion":
			return `recursion: approximate source ${g.approximate} feeding ${g.consumer}: approximate candidates are not a complete relation, and they never enter recursive feedback`
		case "page":
			return `approximateNearest: approximate candidates ${g.approximate} under the page ${g.consumer}; exact page membership never rests on approximate retrieval, and two searches need not retrieve the same set`
		case "law":
			return `approximateNearest: approximate candidates ${g.approximate} in the violation query ${g.consumer} of a law; approximation never proves a law`
		case "derived":
			return `approximateNearest: approximate candidates ${g.approximate} in a derived relation's definition, whose stored rows and inherited keys every reader takes as exact evidence`
	}
}

/** An approximate search grizzle does not run, as its refusal names it. */
const approximateGapText = (g: ApproximateGap): string => {
	switch (g.kind) {
		case "parents":
			return `approximateNearest: a source evaluated once per execution; this one reads the parent variable${g.parents.length === 1 ? "" : "s"} ${g.parents.join(", ")} of an attachment, so the child's candidates for each parent row are a search of their own, which the first release does not run, and one search over every parent's candidates filtered afterwards would hand each parent an arbitrary share`
		case "enclosingRow":
			return "approximateNearest: a source evaluated once per execution; this one reads a row of the enclosing rule (an import bound to an outer variable), which would run one search per outer row"
		case "outer":
			return `approximateNearest: a source evaluated once per execution; this one reads the outer rows of ${g.outer.join(", ")} (an import bound to an outer variable, or an attachment's parent), which would run one search per outer row`
		case "correlated":
			return `approximateNearest: a source evaluated once per execution; the attachment ${g.attachment} (${g.node}) equates its parent's ${g.parent} with the column ${g.child} of the search ${g.search}, bound by the search's own source, so the child's candidates for each parent row would be a search of their own, and one search over every parent's candidates filtered afterwards would hand each parent an arbitrary share`
		case "sharedSearch":
			return `approximateNearest: a search evaluated once per execution; ${g.search} is read by the attachment ${g.attachment} (${g.node}) and outside its child, and an attachment over an approximate source is a statement of its own, so the two statements would run two searches, which need not retrieve the same set`
		case "pipelined":
			return `approximateNearest: a search evaluated once per execution; the attachment ${g.attachment} (${g.node}) is a statement of its own (${pipelinedWhyText[g.why]}), which computes the rows it attaches to again in the same snapshot, and those rows read the search ${g.search}, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query`
		case "misuse":
			return approximateMisuseText(g)
		case "source":
			return `approximateNearest: a source that is one rule's projection, its ${g.score} a head term; this source is ${sourceShapeText(g.shape)}`
		case "reshaped":
			return `approximateNearest: the rule's filters and negations keeping the projection's heading; ${g.node} (${g.nodeKind}) does not`
		case "unknownScore":
			return `approximateNearest: by names ${g.score}, a column of the source's heading`
		case "score":
			return `approximateNearest: by ${g.score} names ${scoreLabelText(g.label)}, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score`
		case "operands":
			return "approximateNearest: a cosine distance of two operands"
		case "rowVectors":
			return `approximateNearest: a distance from one query vector; ${g.score} compares two vectors read from rows, neither a field of a match whose key the match fixes to parameters or literals, which no index orders`
		case "queryVector":
			return "approximateNearest: a distance between a stored vector the rule matches and one query vector, a parameter, a literal or a field of a match whose key the match fixes to them"
		case "rankedSource":
			return `approximateNearest: the ranked vector ${g.column} read from a relation the scoring rule matches; it comes from ${sourceShapeText(g.shape)}`
		case "regionVariable":
			return `approximateNearest: a variable ${g.column} of the scoring rule's region`
		case "binder":
			return `approximateNearest: the ranked vector ${g.column} bound by exactly one match of a stored relation, and by no equality or outer value, so one index orders it`
		case "anchoredQuery":
			return `approximateNearest: a query vector of another match than the ranked vector ${g.column}'s; its own match, keyed to one row, holds the vector the search would rank its one row by, which no index search serves`
		case "rankedScan":
			return `approximateNearest: the ranked vector ${g.column} read from a stored relation's scan, which an HNSW index serves; it is bound from ${g.from.kind === "relation" ? `the ${g.from.relationKind} relation ${g.from.relation}` : sourceShapeText(g.from.shape)}`
		case "vectorField":
			return `approximateNearest: a vector field ${g.relation}.${g.field}`
		case "dimensions":
			return `approximateNearest: an indexed vector of at most ${g.most} dimensions, HNSW's limit; ${g.relation}.${g.field} has ${g.dimensions}, and the compiler never truncates, casts to halfvec or quantizes a vector`
		case "distinctUniverse":
			return `approximateNearest: the eligible universe below the ranking read without a set boundary of its own; ${g.member} owes a DISTINCT that would hide the vector column from the HNSW index`
		case "orderedStream":
			return `approximateNearest: the searched relation ${g.relation} read through its ordered stream alone`
		case "feedbackUniverse":
			return "approximateNearest: an eligible universe that reads no recursive feedback"
		case "plainScan":
			return `approximateNearest: the searched relation ${g.relation} read by one plain scan its ordered stream can bound`
	}
}

/**
 * Two operands the checker meets of no one type (CheckFault `operands`): the variable bound to `param` of `bound`
 * where `declared` (`boundParam`); `against` that never meets `type` (`never`); `column` of `type` and a binding of
 * `binding` (`binding`); `column` of `type` and `param` declared `declared` (`param`); the variable bound to `param` of
 * `bound` and `column` of `type` (`boundColumn`); the region's `region` of `regionType` and `column` of `type`
 * (`columns`); `column` of `type` alone (`column`).
 */
export type OperandMismatch =
	| {
			readonly kind: "boundParam"
			readonly param: string
			readonly bound: string
			readonly declared: string
	  }
	| { readonly kind: "never"; readonly against: string; readonly type: string }
	| {
			readonly kind: "binding"
			readonly column: string
			readonly type: string
			readonly binding: string
	  }
	| {
			readonly kind: "param"
			readonly column: string
			readonly type: string
			readonly param: string
			readonly declared: string
	  }
	| {
			readonly kind: "boundColumn"
			readonly param: string
			readonly bound: string
			readonly column: string
			readonly type: string
	  }
	| {
			readonly kind: "columns"
			readonly region: string
			readonly regionType: string
			readonly column: string
			readonly type: string
	  }
	| { readonly kind: "column"; readonly column: string; readonly type: string }

/** Two operands of no one type, as the checker's refusal names them. */
const operandMismatchText = (m: OperandMismatch): string => {
	switch (m.kind) {
		case "boundParam":
			return `the variable bound to parameter ${m.param} is ${m.bound}, declared ${m.declared}`
		case "never":
			return `${m.against} never meets ${m.type}`
		case "binding":
			return `${m.column} is ${m.type}, the binding ${m.binding}`
		case "param":
			return `${m.column} is ${m.type}, parameter ${m.param} ${m.declared}`
		case "boundColumn":
			return `the variable bound to parameter ${m.param} is ${m.bound}, ${m.column} is ${m.type}`
		case "columns":
			return `${m.region} is ${m.regionType}, ${m.column} is ${m.type}`
		case "column":
			return `${m.column} is ${m.type}`
	}
}

/** What a declared function's row field or a query's column delivers, where the checker reads one: none, or a type. */
export type Delivered =
	| { readonly kind: "missing" }
	| { readonly kind: "delivers"; readonly type: string }

/** Why a bind map's matches have no order (CheckFault `bindMap`): variables no match binds, or matches that wait on it. */
export type BindMapOrder =
	| { readonly kind: "unbound"; readonly unbound: NonEmptyReadonlyArray<string> }
	| { readonly kind: "waiting"; readonly waiting: ReadonlyArray<string> }

/** A bind map's matches without an order, as the checker's refusal names it. */
const bindMapOrderText = (o: BindMapOrder): string => {
	switch (o.kind) {
		case "unbound": {
			const one = o.unbound.length === 1
			return `a bind map reading variables some match binds; ${o.unbound.join(", ")} ${one ? "is" : "are"} bound by no match before a bind map reads ${one ? "it" : "them"}`
		}
		case "waiting":
			return `an order of the rule's matches in which a bind map reads each variable once a match binding it is resolved, and every other binding it that does not wait on the bind map in turn; ${o.waiting.join(", ")} ${o.waiting.length === 1 ? "waits" : "wait"} on matches that wait on it in turn`
	}
}

/** What a split's arguments miss (CheckFault `splitArguments`): names that are none of them, or one missing. */
export type SplitProblem =
	| { readonly kind: "stray"; readonly stray: ReadonlyArray<string> }
	| { readonly kind: "missing"; readonly argument: string }

/** What a column a source does not deliver is checked against: the union's discriminant, or the source's heading. */
export type SourceColumns =
	| { readonly kind: "union"; readonly discriminant: ReadonlyArray<string> }
	| { readonly kind: "heading"; readonly heading: ReadonlyArray<string> }

/** What compares a column with no equality (CheckGap `noEquality`): a correlation, a join on `variable`, a constant. */
export type ComparedBy =
	| { readonly kind: "correlation" }
	| { readonly kind: "join"; readonly variable: string }
	| { readonly kind: "constant" }

/** What compares a column, as the refusal of its equality names it. */
const comparedByText = (c: ComparedBy): string => {
	switch (c.kind) {
		case "correlation":
			return "no parent's column correlates with it"
		case "join":
			return `variable ${c.variable} binds it and no other column`
		case "constant":
			return "no constant, parameter or term fixes it"
	}
}

/**
 * A relational DAG or term malformed as a lowering reads it (Malformation `lowering`, lower/), each with the facts its
 * sentence names: a context, parameter, delta or column it lacks; a region's outer reference, pair or variable no
 * binding resolves; a producer's or range operator's operands of another carrier (`producerRange`, `producerRanges`,
 * `producerEndpoint`, `producerEndpoints`, `rangeOperands`, `rangeResult`, `rangeSide`, `rangePoint`, `nativeCarriers`,
 * `operands`); a search document, vector IN or feedback reference malformed; a duplicate elimination or pinned set form
 * a placement realizes otherwise (`distinctConsumer`, `pinnedPlain`); a connective without its operand; a window
 * function's call malformed; a page compiled over a query that is not its template (`pageRoot`, `pageOrder`,
 * `pageTemplate`); recursive feedback realized with its UNION.
 */
export type LoweringFault =
	| { readonly kind: "contextFields" }
	| { readonly kind: "scalarParam"; readonly param: string }
	| { readonly kind: "clockTakeBound"; readonly param: string }
	| { readonly kind: "deltaField"; readonly field: string }
	| { readonly kind: "scopeColumn"; readonly node: string; readonly column: string }
	| { readonly kind: "valueOutsideDomain" }
	| { readonly kind: "ambiguousOuter"; readonly reader: string; readonly source: string }
	| { readonly kind: "unresolvedPair"; readonly a: string; readonly b: string }
	| { readonly kind: "unresolvedVariable"; readonly variable: string }
	| { readonly kind: "producerRange"; readonly carrier: string }
	| { readonly kind: "producerRanges"; readonly producer: string }
	| { readonly kind: "producerEndpoint"; readonly carrier: string }
	| { readonly kind: "producerEndpoints"; readonly producer: string }
	| { readonly kind: "rangeOperands"; readonly op: string }
	| { readonly kind: "rangeResult"; readonly op: string }
	| {
			readonly kind: "rangeSide"
			readonly carrier: string
			readonly side: "left" | "right"
			readonly op: string
	  }
	| {
			readonly kind: "rangePoint"
			readonly endpoint: string
			readonly op: string
			readonly carrier: string
	  }
	| {
			readonly kind: "nativeCarriers"
			readonly op: string
			readonly operands: ReadonlyArray<string>
			readonly result: string
	  }
	| { readonly kind: "operands"; readonly op: string }
	| { readonly kind: "searchWeight" }
	| { readonly kind: "searchDocument"; readonly op: string }
	| { readonly kind: "searchConfiguration" }
	| { readonly kind: "feedbackOutside"; readonly recursive: string }
	| { readonly kind: "vectorIn" }
	| { readonly kind: "inOperand" }
	| {
			readonly kind: "distinctConsumer"
			readonly nodeKind: string
			readonly node: string
			readonly heading: ReadonlyArray<string>
	  }
	| { readonly kind: "pinnedPlain" }
	| { readonly kind: "comparisonOperand"; readonly fn: string }
	| { readonly kind: "connectiveOperand"; readonly op: string }
	| { readonly kind: "windowColumns" }
	| { readonly kind: "pageRoot" }
	| { readonly kind: "pageOrder" }
	| { readonly kind: "pageTemplate" }
	| { readonly kind: "feedbackUnion" }

/** A lowering's malformed input, as its refusal names it. */
const loweringFaultText = (f: LoweringFault): string => {
	switch (f.kind) {
		case "contextFields":
			return "a context of at least one field"
		case "scalarParam":
			return `a declared scalar parameter ${f.param}`
		case "clockTakeBound":
			return `a take bound the call states; ${f.param} is bound to the database's clock`
		case "deltaField":
			return `a delta relation that holds the field ${f.field}`
		case "scopeColumn":
			return `a column ${f.node}.${f.column} of a node in scope`
		case "valueOutsideDomain":
			return "VALUE only inside a domain predicate"
		case "ambiguousOuter":
			return `an outer reference from ${f.reader} to one occurrence: the source ${f.source} is matched by several occurrences of the region, so a reference to it names none of them`
		case "unresolvedPair":
			return `a value for ${f.a} or ${f.b}: a binding or a correlation`
		case "unresolvedVariable":
			return `a value for the variable ${f.variable}: a binding, an equality or a correlation`
		case "producerRange":
			return `a range argument of the producer, not a value of ${f.carrier}`
		case "producerRanges":
			return `ranges of one range type for ${f.producer}`
		case "producerEndpoint":
			return `a range endpoint of the producer, not a value of ${f.carrier}`
		case "producerEndpoints":
			return `endpoints of one type for ${f.producer}`
		case "rangeOperands":
			return `two operands for the range operator ${f.op}`
		case "rangeResult":
			return `a boolean result of the range operator ${f.op}`
		case "rangeSide":
			return `a ${f.carrier} range on the ${f.side} of ${f.op}`
		case "rangePoint":
			return `a point of the range's endpoint type ${f.endpoint} in ${f.op}, not ${f.carrier}`
		case "nativeCarriers":
			return `operands and result of the carriers ${f.op} names (${f.operands.join(", ")} to ${f.result})`
		case "operands":
			return `the operands of ${f.op}`
		case "searchWeight":
			return "a search document's part weighted by a literal weight label, A, B, C or D"
		case "searchDocument":
			return `the document of ${f.op}`
		case "searchConfiguration":
			return "a search document of a text search configuration"
		case "feedbackOutside":
			return `a feedback reference read inside the step of ${f.recursive}`
		case "vectorIn":
			return "the members of an IN over vectors, each a vector literal"
		case "inOperand":
			return "the operand of an IN"
		case "distinctConsumer":
			return `a duplicate elimination over the whole heading of ${f.nodeKind} ${f.node} that discharges its consumer's need for (${f.heading.join(", ")})`
		case "pinnedPlain":
			return "a pinned set form realized plainly"
		case "comparisonOperand":
			return `an operand of the comparison ${f.fn}`
		case "connectiveOperand":
			return `an operand of ${f.op}`
		case "windowColumns":
			return "a window over a relation with columns"
		case "pageRoot":
			return "a page over an Ordered query, its root an ordered result"
		case "pageOrder":
			return "a page template whose stated order begins its query's completed order"
		case "pageTemplate":
			return 'a page over a query template compiled for pages (read "page")'
		case "feedbackUnion":
			return "recursive feedback realized with its UNION: no UNION ALL elision applies to it"
	}
}

/** A parameter's other kind, where one of its uses reads it as another (CheckFault `paramKinds`). */
export type ParamKind = "relation" | "scalar" | "bound" | "pattern"

/**
 * A query's description malformed as the checker reads it (Malformation `check`, check/), each with the facts its
 * sentence names:
 * - `notInterior`, `undeclaredInterior`: an interior stage `stage` of none of the rule's (the description's and the
 *   checker's wording);
 * - `selfSource`, `deltaSource`, `rowSource`: a self source outside a recursive step, the delta `side` of `relation`
 *   outside a ChangeSet's read-back, a row source outside a write filter's membership;
 * - `undeclaredVariable`: the variable `variable` declared by another `owner` (rule or scope) or none;
 * - `unboundVariable`: the variable `variable` that no match binds;
 * - `parentOutside`: the parent variable `column` read outside an attachment's own rules;
 * - `rowReference`, `rowReferenceHere`: a `reference` (field or value) where a rule variable, parameter or literal
 *   stands (the description's and the checker's wording);
 * - `paramKinds`: the parameter `param` used as one kind and as `also`;
 * - `incompatibleUses`: the parameter `param` used as `first` and as `second`, of no common type;
 * - `relationHeadings`: the relation parameter `param` declared at two headings;
 * - `uncheckedParam`: the parameter `param` named where none of its uses is checked;
 * - `boundConstant`, `operands`, `armTypes`, `sharedColumnTypes`, `variableTypes`, `bindMapGuarantee`: terms of no one
 *   type (a bound constant, two operands by OperandMismatch, a column across a heading's or a query's arms, a variable
 *   across its columns or ahead of its match);
 * - `rangeEndpoints`, `rangeLiteral`, `rangeTerm`, `rangeArgument`, `rangeTypes`, `allenMask`, `emptyAllenMask`,
 *   `pointInLiteral`, `headLiteral`, `seriesEnd`: a range's, an Allen mask's, a literal's or a series end's term
 *   malformed;
 * - `takeBound`, `orderedPage`, `orderedTake`, `orderColumn`: a take's bound past `most`, a page or take over an
 *   Ordered query, an order column no arm shares;
 * - `attachmentName`, `attachedTwice`, `parentColumn`, `parentPerKey`, `notParent`, `correlationKey`: an attachment's
 *   name, parent variable or head key malformed;
 * - `channelParam`, `patternParam`, `patternFlags`, `importParam`, `scalarParamRows`, `paramRead`, `bindTerm`,
 *   `relationParamTerm`: a parameter bound or read where its kind refuses it, a pattern parameter under two flags among
 *   them;
 * - `unwrittenDelta`, `variantArm`, `fieldlessArm`, `sourceColumn` (by SourceColumns), `armConstants`, `negatedColumn`,
 *   `bindMap` (by BindMapOrder): a source's or a match's reading malformed;
 * - `undeclaredFunction`, `functionArguments`, `argumentType`, `argumentValue`, `rowsFunction`, `nestedRows`,
 *   `rowFunction`, `volatileRow`, `rowField`, `valueArgument`, `rowsArgument`, `nestedArgument`, `argumentColumn` (by
 *   Delivered): a declared function's call or rows malformed;
 * - `splitArguments` (by SplitProblem), `splitText`, `separator`: a text split's call malformed.
 */
export type CheckFault =
	| { readonly kind: "notInterior"; readonly stage: string }
	| { readonly kind: "undeclaredInterior"; readonly stage: string }
	| { readonly kind: "selfSource" }
	| { readonly kind: "deltaSource"; readonly side: string; readonly relation: string }
	| { readonly kind: "rowSource" }
	| {
			readonly kind: "undeclaredVariable"
			readonly variable: string
			readonly owner: "rule" | "scope"
	  }
	| { readonly kind: "unboundVariable"; readonly variable: string }
	| { readonly kind: "parentOutside"; readonly column: string }
	| { readonly kind: "rowReference"; readonly reference: string }
	| { readonly kind: "rowReferenceHere"; readonly reference: string }
	| { readonly kind: "paramKinds"; readonly param: string; readonly also: ParamKind }
	| {
			readonly kind: "incompatibleUses"
			readonly param: string
			readonly first: string
			readonly second: string
	  }
	| { readonly kind: "relationHeadings"; readonly param: string }
	| { readonly kind: "uncheckedParam"; readonly param: string }
	| { readonly kind: "boundConstant"; readonly type: string; readonly stated: string }
	| { readonly kind: "armTypes"; readonly column: string; readonly types: ReadonlyArray<string> }
	| { readonly kind: "rangeEndpoints" }
	| { readonly kind: "takeBound"; readonly most: number }
	| { readonly kind: "channelParam"; readonly param: string }
	| { readonly kind: "patternParam"; readonly param: string }
	| {
			readonly kind: "patternFlags"
			readonly param: string
			readonly first: string
			readonly second: string
	  }
	| { readonly kind: "orderedPage" }
	| { readonly kind: "orderedTake" }
	| { readonly kind: "orderColumn"; readonly column: string }
	| {
			readonly kind: "sharedColumnTypes"
			readonly column: string
			readonly first: string
			readonly second: string
	  }
	| { readonly kind: "attachmentName"; readonly name: string }
	| { readonly kind: "attachedTwice"; readonly name: string }
	| { readonly kind: "parentColumn"; readonly column: string }
	| { readonly kind: "parentPerKey"; readonly name: string }
	| { readonly kind: "importParam"; readonly param: string }
	| { readonly kind: "scalarParamRows"; readonly param: string }
	| { readonly kind: "unwrittenDelta"; readonly relation: string; readonly relationKind: string }
	| { readonly kind: "variantArm"; readonly handle: string }
	| { readonly kind: "fieldlessArm"; readonly handle: string }
	| { readonly kind: "seriesEnd"; readonly end: string; readonly type: string }
	| { readonly kind: "rowsFunction"; readonly fn: string; readonly returns: string }
	| { readonly kind: "nestedRows"; readonly fn: string }
	| { readonly kind: "rowFunction"; readonly fn: string; readonly returns: string }
	| { readonly kind: "volatileRow"; readonly fn: string }
	| {
			readonly kind: "rowField"
			readonly fn: string
			readonly field: string
			readonly holds: Delivered
	  }
	| { readonly kind: "valueArgument"; readonly argument: string }
	| { readonly kind: "rowsArgument"; readonly argument: string }
	| {
			readonly kind: "nestedArgument"
			readonly fn: string
			readonly type: string
			readonly argument: string
	  }
	| {
			readonly kind: "argumentColumn"
			readonly column: string
			readonly type: string
			readonly argument: string
			readonly delivered: Delivered
	  }
	| {
			readonly kind: "splitArguments"
			readonly builder: string
			readonly names: ReadonlyArray<string>
			readonly problem: SplitProblem
	  }
	| {
			readonly kind: "splitText"
			readonly builder: string
			readonly argument: string
			readonly type: string
	  }
	| { readonly kind: "separator"; readonly builder: string; readonly separator: string }
	| { readonly kind: "undeclaredFunction"; readonly name: string }
	| {
			readonly kind: "functionArguments"
			readonly fn: string
			readonly declared: ReadonlyArray<string>
			readonly missing: ReadonlyArray<string>
			readonly stray: ReadonlyArray<string>
	  }
	| {
			readonly kind: "argumentType"
			readonly type: string
			readonly argument: string
			readonly bound: string
	  }
	| { readonly kind: "argumentValue"; readonly type: string; readonly argument: string }
	| { readonly kind: "relationParamTerm"; readonly param: string }
	| { readonly kind: "operands"; readonly mismatch: OperandMismatch }
	| { readonly kind: "rangeLiteral" }
	| { readonly kind: "rangeTerm"; readonly type: string }
	| { readonly kind: "allenMask"; readonly most: number }
	| { readonly kind: "emptyAllenMask" }
	| { readonly kind: "pointInLiteral" }
	| { readonly kind: "headLiteral" }
	| { readonly kind: "notParent"; readonly column: string }
	| { readonly kind: "paramRead"; readonly param: string }
	| {
			readonly kind: "bindMapGuarantee"
			readonly variable: string
			readonly type: string
			readonly column: string
			readonly columnType: string
	  }
	| {
			readonly kind: "variableTypes"
			readonly variable: string
			readonly type: string
			readonly column: string
			readonly columnType: string
	  }
	| { readonly kind: "bindMap"; readonly order: BindMapOrder }
	| { readonly kind: "sourceColumn"; readonly column: string; readonly columns: SourceColumns }
	| { readonly kind: "armConstants"; readonly constants: ReadonlyArray<string> }
	| { readonly kind: "bindTerm"; readonly param: string; readonly term: string }
	| { readonly kind: "negatedColumn"; readonly column: string }
	| { readonly kind: "correlationKey"; readonly column: string }
	| { readonly kind: "rangeArgument"; readonly fn: string; readonly type: string }
	| { readonly kind: "rangeTypes"; readonly fn: string }

/** A query's malformed description, as the checker's refusal names it. */
const checkFaultText = (f: CheckFault): string => {
	switch (f.kind) {
		case "notInterior":
			return `an interior stage of this rule; ${JSON.stringify(f.stage)} is not one`
		case "undeclaredInterior":
			return `an interior stage the rule declares, not ${JSON.stringify(f.stage)}`
		case "selfSource":
			return "a self source inside a recursive step only"
		case "deltaSource":
			return `a delta source inside a ChangeSet read-back only; delta.${f.side}(${f.relation}) reads a change`
		case "rowSource":
			return "a row source inside a write filter's membership only; a query reads no row"
		case "undeclaredVariable":
			return `a variable this rule declares; ${JSON.stringify(f.variable)} is another ${f.owner}'s or no one's`
		case "unboundVariable":
			return `variable ${f.variable} bound by a match: creating a variable with v does not bind it, using it in a match does`
		case "parentOutside":
			return `a parent variable inside an attachment's own rules; ${f.column} is read outside one`
		case "rowReference":
			return `a rule variable, parameter or literal; a ${f.reference} reference belongs to a row check or a domain predicate`
		case "rowReferenceHere":
			return `a rule variable, parameter or literal here; a ${f.reference} reference belongs to a domain predicate or a row check`
		case "paramKinds":
			return f.also === "bound"
				? `relation parameter ${f.param} as one kind: its ChangeSet binds it to a query`
				: `parameter ${f.param} as one kind: it is also a ${f.also} parameter`
		case "incompatibleUses":
			return `compatible uses of parameter ${f.param}: it is used as ${f.first} and as ${f.second}`
		case "relationHeadings":
			return `one heading for relation parameter ${f.param}: every use declares the same heading`
		case "uncheckedParam":
			return `a use of parameter ${f.param}: the query names it where none of its uses is checked`
		case "boundConstant":
			return `a bound constant of ${f.type}, not ${f.stated}`
		case "armTypes":
			return `arms of one heading with one type per column; ${f.column} is ${f.types.join(" and ")}`
		case "rangeEndpoints":
			return "endpoints of one type for range"
		case "takeBound":
			return `a positive integer bound for take, at most ${f.most}`
		case "channelParam":
			return `parameter ${f.param} bound to a column: a channel is read as the column its import binds it to`
		case "patternParam":
			return `parameter ${f.param} read only as Text.matches' pattern: a pattern parameter is no text and binds to nothing but the call's source`
		case "patternFlags":
			return `one flags per pattern parameter ${f.param}: it is read under ${f.first} and under ${f.second}`
		case "orderedPage":
			return "an Ordered query for a page: page reads the completed order of an orderBy"
		case "orderedTake":
			return "take over an Ordered query"
		case "orderColumn":
			return `an order column of the query's heading, over a union one common to every arm; ${f.column} is not one`
		case "sharedColumnTypes":
			return `arms of one query with one type per column they share; ${f.column} is ${f.first} and ${f.second}`
		case "attachmentName":
			return `an attachment name distinct from the parent's columns; ${f.name} is a column`
		case "attachedTwice":
			return `one attachment per name; ${f.name} is attached twice`
		case "parentColumn":
			return `a parent variable of the parent's heading; ${f.column} is not a column of it`
		case "parentPerKey":
			return `one parent variable per head key; ${f.name} delivers two`
		case "importParam":
			return `a bind map that binds parameter ${f.param}: an imported query's parameters are bound completely with bind`
		case "scalarParamRows":
			return `a term for parameter ${f.param}, which is used as a scalar; the import binds it to the rows of a query`
		case "unwrittenDelta":
			return `a delta of an ordinary, stored derived or world relation; ${f.relation} is ${f.relationKind}, which nothing writes`
		case "variantArm":
			return `an arm ${f.handle} of a variant for V.arm`
		case "fieldlessArm":
			return `an arm with a field for V.arm; arm ${f.handle} holds none: compare its tag instead, V.tag`
		case "seriesEnd":
			return `an integer for r.series' ${f.end} end, an int2, int4, int8 or exact integer term; it is ${f.type}`
		case "rowsFunction":
			return `a declared function that returns rows as a source; ${f.fn} returns ${f.returns}`
		case "nestedRows":
			return `a declared function whose rows a query reads, of values alone; a field of ${f.fn}'s rows holds rows or a row, which another function's body reads`
		case "rowFunction":
			return `a declared function that returns one row, whose fields a query reads; ${f.fn} returns ${f.returns}`
		case "volatileRow":
			return `an immutable or stable function, whose one evaluation at its arguments every read of its row's fields shares; ${f.fn} is volatile`
		case "rowField":
			return `a field of ${f.fn}'s row that holds rows of values alone; ${f.holds.kind === "missing" ? `its row has no field ${f.field}` : `${f.field} holds ${f.holds.type}, which another function's body reads`}`
		case "valueArgument":
			return `a value for argument ${f.argument}, not rows`
		case "rowsArgument":
			return `rows for argument ${f.argument}, not a value`
		case "nestedArgument":
			return `an argument a query passes, a value or rows of values alone; ${f.fn} takes ${f.type} at ${f.argument}, of a heading a query builds no rows of, which another function's body passes`
		case "argumentColumn":
			return `a query delivering ${f.column} of ${f.type} for argument ${f.argument}; it ${f.delivered.kind === "missing" ? "delivers no such column" : `delivers ${f.delivered.type}`}`
		case "splitArguments":
			return `the arguments of ${f.builder}, ${f.names.join(", ")}; ${f.problem.kind === "missing" ? `${f.problem.argument} is missing` : `${f.problem.stray.join(", ")} ${f.problem.stray.length === 1 ? "is" : "are"} none of them`}`
		case "splitText":
			return `a text for ${f.builder}'s ${f.argument}; the term given it is ${f.type}`
		case "separator":
			return `a separator of ${f.builder}, one Unicode scalar value but U+0000; ${JSON.stringify(f.separator)} is not one`
		case "undeclaredFunction":
			return `a declared function of the schema; ${f.name} is none`
		case "functionArguments":
			return `the arguments of function ${f.fn}, ${f.declared.length === 0 ? "none" : f.declared.join(", ")}; ${[...f.missing.map((a) => `${a} is missing`), ...f.stray.map((a) => `${a} is none of them`)].join(", ")}`
		case "argumentType":
			return `a value of ${f.type} for argument ${f.argument}; the variable bound to it is ${f.bound}`
		case "argumentValue":
			return `a value of ${f.type} for argument ${f.argument}, not the rows of a query`
		case "relationParamTerm":
			return `relation parameter ${f.param} bound to a relation-valued term: the importer's relation parameter, or the rows of a query`
		case "operands":
			return `operands of one type: ${operandMismatchText(f.mismatch)}`
		case "rangeLiteral":
			return "a range term here; a literal takes the type of the term it meets"
		case "rangeTerm":
			return `a range term, not ${f.type}`
		case "allenMask":
			return `an Allen mask in 1..${f.most}`
		case "emptyAllenMask":
			return "a nonempty Allen mask"
		case "pointInLiteral":
			return "a term on one side of pointIn; a literal takes the type of the term it meets"
		case "headLiteral":
			return "a head literal whose type something fixes: an integer, a bigint, a Numeric, a Money, a boolean or a string, or a typed Type.literal"
		case "notParent":
			return `a parent variable inside an attachment; ${f.column} is not one`
		case "paramRead":
			return `parameter ${f.param} read in this rule`
		case "bindMapGuarantee":
			return `variable ${f.variable} of ${f.type}, read by a bind map before this match binds it to ${f.column} of ${f.columnType}, which ${f.type} does not guarantee: bind it at ${f.columnType} in a match the bind map does not read`
		case "variableTypes":
			return `a variable bound to columns of one type: ${f.variable} is ${f.type}, ${f.column} is ${f.columnType}`
		case "bindMap":
			return bindMapOrderText(f.order)
		case "sourceColumn":
			return f.columns.kind === "union"
				? `a column every arm of the union delivers, or the discriminant (${f.columns.discriminant.join(", ")}) bound to select arms that deliver ${f.column}`
				: `a column of the source's heading (${f.columns.heading.join(", ")}), not ${f.column}`
		case "armConstants":
			return `constants some arm of the source delivers; no arm of the source delivers the bound constants (${f.constants.join(", ")})`
		case "bindTerm":
			return `a bind term that is a parameter, an in-scope variable or a typed constant for parameter ${f.param}, not a ${f.term} expression`
		case "negatedColumn":
			return `a column of the negated source, not ${f.column}`
		case "correlationKey":
			return `a head key distinct from the attachment's correlation column ${f.column}`
		case "rangeArgument":
			return `a range argument for ${f.fn}, not ${f.type}`
		case "rangeTypes":
			return `ranges of one type for ${f.fn}`
	}
}

/**
 * What the checker does not admit (UnsupportedCapability `check`), each with the facts its sentence names:
 * - `storedParam`, `searchParam`: the parameter `param` of `type`, stored only or a search document;
 * - `storedRelationField`: the relation parameter `param`'s field `field` of `type`, stored only;
 * - `noEquality`: `column` of `type`, which has no equality, compared (ComparedBy);
 * - `aggregateBesideProducer`, `producers`, `widening`, `overCarriers`, `sha256Text`: a head or operation the checker
 *   has no node for;
 * - `attachedUnion`, `unionArm`, `sharedArmAttachment`, `attachmentColumnType`, `outerTakeBound`: a union's arm,
 *   attachment or take the delivery does not carry;
 * - `seriesFilter`, `existenceHere`, `existenceRegion`, `headNegation`: a series, existence or negation where it is
 *   not read;
 * - `resolvedWithin`: r.resolvedWithin whose target's operands bound it at `bound`, past `limit`.
 */
export type CheckGap =
	| { readonly kind: "storedParam"; readonly param: string; readonly type: string }
	| { readonly kind: "searchParam"; readonly param: string; readonly type: string }
	| {
			readonly kind: "storedRelationField"
			readonly param: string
			readonly field: string
			readonly type: string
	  }
	| {
			readonly kind: "noEquality"
			readonly column: string
			readonly type: string
			readonly comparedBy: ComparedBy
	  }
	| { readonly kind: "aggregateBesideProducer" }
	| { readonly kind: "producers" }
	| { readonly kind: "widening"; readonly from: string; readonly to: string }
	| { readonly kind: "attachedUnion" }
	| { readonly kind: "outerTakeBound" }
	| { readonly kind: "unionArm" }
	| { readonly kind: "sharedArmAttachment" }
	| { readonly kind: "attachmentColumnType"; readonly column: string }
	| { readonly kind: "seriesFilter" }
	| { readonly kind: "resolvedWithin"; readonly limit: number; readonly bound: ConcatBound }
	| { readonly kind: "sha256Text" }
	| { readonly kind: "overCarriers"; readonly fn: string; readonly carriers: ReadonlyArray<string> }
	| { readonly kind: "existenceHere" }
	| { readonly kind: "existenceRegion" }
	| { readonly kind: "headNegation" }

/** What the checker does not admit, as its refusal names it. */
const checkGapText = (g: CheckGap): string => {
	switch (g.kind) {
		case "storedParam":
			return `storage: parameter ${g.param} of ${g.type}, which is stored only and never a parameter`
		case "searchParam":
			return `textSearch: parameter ${g.param} of ${g.type}, a search document, which PostgreSQL alone makes, a field holds and no parameter carries`
		case "storedRelationField":
			return `storage: relation parameter ${g.param}'s field ${g.field} of ${g.type}, which is stored only and never a parameter`
		case "noEquality":
			return `equality: column ${g.column} is ${g.type}, which has no equality: ${comparedByText(g.comparedBy)}`
		case "aggregateBesideProducer":
			return "aggregate and range producer in one head: a producer yields facts per binding, an aggregate folds them"
		case "producers":
			return "one range producer per head"
		case "widening":
			return `a widening of ${g.from} into ${g.to}`
		case "attachedUnion":
			return "an attached union of several headings: one attachment delivers one heading"
		case "outerTakeBound":
			return "take bound: a bound per outer variable; take's bound is a positive literal or a parameter"
		case "unionArm":
			return "an arm over a union of several headings: only a query's result delivers each heading group, and an arm would deliver the columns they share alone"
		case "sharedArmAttachment":
			return "attachment on an arm of a union whose heading several arms share: a fact can come from several arms, so which arm's attachment it carries is undetermined"
		case "attachmentColumnType":
			return `union arm with an attachment whose column ${g.column} differs in refinement or typmod from the other arms'; cast it to one type with Type.cast`
		case "seriesFilter":
			return "r.series as a relational filter's source: a series is a match of its rule, its element between its ends; compare a value with the ends instead"
		case "resolvedWithin":
			return `r.resolvedWithin over a base and a reference whose patterns bound the target within ${g.limit} bytes: its target is built by concatenation, which PostgreSQL refuses past 1 GB, and a read never fails on a value; ${g.bound.kind === "unbounded" ? "an operand's pattern bounds no length" : `the operands' patterns bound it at ${g.bound.bytes} bytes`}, so bound them`
		case "sha256Text":
			return "sha256 over text"
		case "overCarriers":
			return `${g.fn} over ${g.carriers.join(", ")}`
		case "existenceHere":
			return "an existence or a negation here: each is read in a rule's filter, at any depth of it, or in a head term's value"
		case "existenceRegion":
			return "an existence whose source reads the rule's region beyond the columns it binds"
		case "headNegation":
			return "r.not as a head term: relational negation is a rule-level filter"
	}
}

/** What a compile does not support, as its sentence. */
export const unsupportedCapabilityText = (c: UnsupportedCapability): string => {
	switch (c.kind) {
		case "prose":
			return c.sentence
		case "emptyText": {
			const one = c.patterns.length === 1
			return `${c.patterns.join(" & ")}${c.cut.kind === "within" ? ` within ${c.cut.octets} bytes` : ""} ${one ? "matches" : "match"} no admitted text value${one ? "" : " together"}, so no value is ever of its type`
		}
		case "migration":
			return draftRefusalText(c.migration)
		case "lowering":
			return loweringGapText(c.gap)
		case "term":
			return termGapText(c.gap)
		case "approximate":
			return approximateGapText(c.gap)
		case "check":
			return checkGapText(c.gap)
		case "analysis":
			return analysisGapText(c.gap)
		case "schema":
			return schemaGapText(c.gap)
		case "unboundedResolve":
			return `resolveReference in a query over texts whose patterns bound the target within ${c.limit} bytes: its target is built by concatenation, which PostgreSQL refuses past 1 GB, and a read never fails on a value; ${c.bound.kind === "unbounded" ? "an operand's pattern bounds no length" : `the operands' patterns bound it at ${c.bound.bytes} bytes`}, so bound them, or resolve in a domain predicate, row check or generated field`
	}
}

/**
 * The repair of a law over an aggregate whose probes range a unit (LawCapability aggregateAcrossUnits): group within
 * the unit, adding its fields to the grouping, where the groups themselves cross the units (`groupWithinUnit`); or
 * bind the unit's fields in the law, read at `terms`, which leave them free (`bindUnit`).
 */
export type UnitRemedy =
	| { readonly kind: "groupWithinUnit" }
	| { readonly kind: "bindUnit"; readonly terms: Names }

/** A law's side as a refusal names it: its relation and its terms, each as its author wrote it. */
export interface SideLabel {
	readonly relation: string
	readonly terms: ReadonlyArray<string>
}

/** A side as a refusal spells it: `R(t1, t2)`. */
const sideLabelText = (side: SideLabel): string => `${side.relation}(${side.terms.join(", ")})`

/**
 * A read beyond a definition's own row (DefinitionObstacle `foreign`): a negation below a disjunction, a negation or a
 * scalar expression (`absent`), an existence there (`exists`), a parameter (`param`), a parent's column (`parent`), or
 * a domain's VALUE (`value`).
 */
export type ForeignRead = "absent" | "exists" | "param" | "parent" | "value"

/** What each read beyond a definition's own row reads, in a refusal's words. */
const foreignReadWords: { readonly [F in ForeignRead]: string } = {
	absent: "negates a relation below a disjunction, a negation or a scalar expression",
	exists: "reads a relation's existence below a disjunction, a negation or a scalar expression",
	param: "reads a parameter",
	parent: "reads a parent's column",
	value: "reads a domain's VALUE"
}

/**
 * A source a definition matches or negates that no live reading of one stored relation's rows holds (DefinitionObstacle
 * `source`): an imported query that binds parameters (`boundQuery`), a navigation step, a relation parameter, a
 * context, a declared function's rows, a text's split or a series, which only a unit-local rule reads, or an interior,
 * self, delta or row source (`other`).
 */
export type UnreadSource =
	| { readonly kind: "boundQuery" }
	| { readonly kind: "step" }
	| { readonly kind: "param" }
	| { readonly kind: "context" }
	| { readonly kind: "call" }
	| { readonly kind: "split" }
	| { readonly kind: "series" }
	| { readonly kind: "other"; readonly source: "interior" | "self" | "delta" | "row" }

/** A source a definition `verb`s, in a refusal's words. */
const definitionSourceText = (verb: "matches" | "negates", source: UnreadSource): string => {
	switch (source.kind) {
		case "boundQuery":
			return `${verb} an imported query that binds parameters`
		case "step":
			return `${verb} a navigation step`
		case "param":
			return `${verb} a relation parameter`
		case "context":
			return `${verb} a context`
		case "call":
			return `${verb} a declared function's rows`
		case "split":
			return `${verb} a text's split, which only a unit-local rule reads`
		case "series":
			return `${verb} a series, which only a unit-local rule reads`
		case "other":
			return `${verb} a ${source.source} source`
	}
}

/**
 * Whose definition derives none of a field a definition binds (DefinitionObstacle `underived`): the one it matches
 * (`matched`), or the one it negates, the derived relation `relation` or a query (`negated`).
 */
export type UnderivedBy =
	| { readonly kind: "matched" }
	| {
			readonly kind: "negated"
			readonly of:
				| { readonly kind: "relation"; readonly relation: string }
				| { readonly kind: "query" }
	  }

/**
 * What keeps a derived relation's definition from joining, selecting and projecting stored relations
 * (LawCapability `derivedRule`, analysis/theory/query.ts Flattener): it derives no fact (`noFact`); it nests a stage
 * (`nests`); an arm matches no stored relation (`unmatched`); it binds `field`, which the definition it matches or
 * negates derives none of (`underived`, UnderivedBy); it reads beyond its own row (`foreign`, ForeignRead); or it matches or negates (`verb`) a
 * source no live reading holds (`source`, UnreadSource).
 */
export type DefinitionObstacle =
	| { readonly kind: "noFact" }
	| { readonly kind: "nests" }
	| { readonly kind: "unmatched" }
	| { readonly kind: "underived"; readonly field: string; readonly by: UnderivedBy }
	| { readonly kind: "foreign"; readonly read: ForeignRead }
	| {
			readonly kind: "source"
			readonly verb: "matches" | "negates"
			readonly source: UnreadSource
	  }

/** What a definition does that keeps it from joining, selecting and projecting stored relations. */
const definitionObstacleText = (o: DefinitionObstacle): string => {
	switch (o.kind) {
		case "noFact":
			return "derives no fact"
		case "nests":
			return "nests a stage"
		case "unmatched":
			return "matches no stored relation"
		case "underived":
			return o.by.kind === "matched"
				? `binds ${o.field}, which the definition it matches derives none of`
				: `binds ${o.field}, which ${o.by.of.kind === "relation" ? `the derived relation ${o.by.of.relation}` : "a query"} it negates derives none of`
		case "foreign":
			return foreignReadWords[o.read]
		case "source":
			return definitionSourceText(o.verb, o.source)
	}
}

/**
 * A law family a compile does not support (UnsupportedLawFamily), each with the facts its sentence names:
 * - `aggregateAcrossUnits`: a rule over `relation`, which reads an aggregate grouped by `grouping` whose probes would
 *   fold again every row across the units of `unit.relation`, keyed by `unit.fields`, and its repair (UnitRemedy)
 *   (analysis/theory/query.ts refuseAggregatesAcrossUnits);
 * - `storedKey`: a key over the stored derived relation `relation` whose `side`, over every row or `selected`, holds a
 *   term or a range: a key over one holds its scalar fields over every row;
 * - `coverageRanges`: a coverage law that pairs `ranges` range fields, where one pairs one;
 * - `derivedRule`: a rule over the derived relation `relation`, whose definition does not join, select and project
 *   stored relations (DefinitionObstacle);
 * - `wideRow`: a row of `relation`, its fields and law columns, that can take `bytes` bytes, past one heap tuple's
 *   `limit` (MaxHeapTupleSize);
 * - `predTerm`: a containment into a closed relation whose `side` has a pred term, where it reads fields alone;
 * - `selection`: a containment into a closed relation whose side `select(relation, ...)` selects by another predicate
 *   than conjunctions of field = literal;
 * - `openTarget`: a containment from the closed relation `from` into the open `to`;
 * - `coverageIntoClosed`: a coverage law into `to`, a closed relation, where it goes into a range-keyed stored one;
 * - `openKeyed`: a containment into the closed relation `to`, whose side (`fields`) is keyed by `field`, which is
 *   open-typed, where a closed id keys it;
 * - `rosterApart`: a containment into a closed relation whose key field meets `from`.`field`, no closed id of `roster`;
 * - `unkeyedTarget`: a containment into `side`, which contains no key of `target` and is no side the rule judge holds;
 * - `ungroupedCoverage`: a coverage law from `from` into `to` that pairs only ranges;
 * - `unkeyedCoverage`: a coverage target with no `WITHOUT OVERLAPS` key over its range;
 * - `closedCopies`: the closed member `member`'s copy of `owner`.`column` along the owner axis of `family`, `owner`
 *   mutable, so the copy would change on a closed row;
 * - `familyColumn`: the family `family`'s axis carrying the law column `column`, neither a field nor its family's drawn
 *   column;
 * - `axisTwice`: the `axis` axis of the family `family`, whose foreign key references `column` twice.
 */
export type LawCapability =
	| {
			readonly kind: "aggregateAcrossUnits"
			readonly relation: string
			readonly grouping: Names
			readonly unit: { readonly relation: string; readonly fields: Names }
			readonly remedy: UnitRemedy
	  }
	| {
			readonly kind: "storedKey"
			readonly relation: string
			readonly side: SideLabel
			readonly selected: "whole" | "selected"
	  }
	| { readonly kind: "coverageRanges"; readonly ranges: number }
	| {
			readonly kind: "derivedRule"
			readonly relation: string
			readonly definition: DefinitionObstacle
	  }
	| {
			readonly kind: "wideRow"
			readonly relation: string
			readonly limit: number
			readonly bytes: number
	  }
	| { readonly kind: "predTerm"; readonly side: SideLabel }
	| { readonly kind: "selection"; readonly relation: string }
	| { readonly kind: "openTarget"; readonly from: string; readonly to: string }
	| { readonly kind: "coverageIntoClosed"; readonly to: string }
	| {
			readonly kind: "openKeyed"
			readonly to: string
			readonly fields: ReadonlyArray<string>
			readonly field: string
	  }
	| {
			readonly kind: "rosterApart"
			readonly from: string
			readonly field: string
			readonly roster: string
	  }
	| { readonly kind: "unkeyedTarget"; readonly target: string; readonly side: SideLabel }
	| { readonly kind: "ungroupedCoverage"; readonly from: string; readonly to: string }
	| { readonly kind: "unkeyedCoverage" }
	| {
			readonly kind: "closedCopies"
			readonly member: string
			readonly owner: string
			readonly column: string
			readonly family: string
	  }
	| { readonly kind: "familyColumn"; readonly family: string; readonly column: string }
	| {
			readonly kind: "axisTwice"
			readonly axis: string
			readonly family: string
			readonly column: string
	  }

/** A law family a compile does not support, as its sentence. */
export const lawCapabilityText = (c: LawCapability): string => {
	const intoClosed = "a containment into a closed relation"
	switch (c.kind) {
		case "storedKey":
			return `a key over the stored derived relation ${c.relation} over its scalar fields, over every row: ${c.selected === "selected" ? "selected " : ""}${sideLabelText(c.side)} is not`
		case "coverageRanges":
			return `a coverage law pairs one range field; this one pairs ${c.ranges}`
		case "derivedRule":
			return `a rule over a derived relation whose definition joins, selects and projects stored relations; ${c.relation}'s definition ${definitionObstacleText(c.definition)}`
		case "wideRow":
			return `a relation whose fields and law columns fit one heap tuple of ${c.limit} bytes (MaxHeapTupleSize), every fixed-width column held inline; a row of ${c.relation} can take ${c.bytes}: carry fewer copies or selections on it, or move fields to a relation of their own`
		case "predTerm":
			return `${intoClosed} over fields; ${sideLabelText(c.side)} has a pred term`
		case "selection":
			return `${intoClosed} whose sides select by conjunctions of field = literal; select(${c.relation}, ...) selects by another predicate`
		case "openTarget":
			return `a containment into a closed relation, or between closed ones; ${c.from}'s rows into the open ${c.to} would require rows of an open relation: state those rows as a closed relation`
		case "coverageIntoClosed":
			return `a coverage law into a range-keyed stored relation; ${c.to} is closed`
		case "openKeyed":
			return `${intoClosed} whose side is keyed by closed ids, each a code its column's roster domain keeps in range; ${c.to}(${c.fields.join(", ")}) is keyed by ${c.field}, which is open-typed`
		case "rosterApart":
			return `${intoClosed} whose key fields each meet a field of their roster's type; ${c.from}.${c.field} is no closed id of ${c.roster}`
		case "unkeyedTarget":
			return `a containment into a side that contains a key of ${c.target}, or one the rule judge holds: unit-local, over immutable relations, its sides of field terms selected by comparisons; ${sideLabelText(c.side)} contains no key among its terms and the fields its selection fixes, over a selection within its own, and the containment is not unit-local`
		case "ungroupedCoverage":
			return `coverage grouped by at least one scalar field; ${c.from} into ${c.to} pairs only ranges, an ungrouped range law`
		case "unkeyedCoverage":
			return "a coverage target needs a `WITHOUT OVERLAPS` key over its range; coalesce the ranges, or key them"
		case "closedCopies":
			return `a closed member's copies of a closed owner's columns alone; ${c.member}, closed, copies ${c.owner}.${c.column} along the owner axis of ${c.family}, and ${c.owner} is mutable, so the copy would change on a closed row: declare ${c.member} mutable in ${c.owner}'s unit`
		case "familyColumn":
			return `a family axis carrying fields and its family's drawn columns; ${c.family} carries the law column ${c.column}, which is neither`
		case "axisTwice":
			return `a family axis whose foreign key references each column once; the ${c.axis} axis of ${c.family} carries ${c.column} twice`
		case "aggregateAcrossUnits": {
			const grouping = c.grouping.join(", ")
			const fields = c.unit.fields.join(", ")
			const unit = c.unit.relation
			switch (c.remedy.kind) {
				case "groupWithinUnit":
					return `a rule judged by its probes over an aggregate whose groups lie inside one unit; ${c.relation} reads an aggregate grouped by (${grouping}), whose groups do not hold ${unit}'s unit fields (${fields}), so a write would fold again every row of a group that crosses ${unit}'s units, its work growing with them however few rows it wrote: group within a unit, adding the unit's fields (${fields}) to the grouping`
				case "bindUnit":
					return `a rule judged by its probes over an aggregate read inside one unit; ${c.relation} is read at (${c.remedy.terms.join(", ")}), which leaves ${unit}'s unit fields (${fields}) free in its aggregate grouped by (${grouping}), so each probe would fold again every group at its terms across ${unit}'s units, its work growing with them however few rows a write wrote: bind the unit's fields (${fields}) in the law`
			}
		}
	}
}

/** A leaf a term reads, as a refusal names it: a field, a variable or a parent column by its name, or a domain's value. */
export type LeafName =
	| { readonly kind: "field" | "var" | "parent"; readonly name: string }
	| { readonly kind: "value" }

/** A leaf's spelling in a refusal. */
const leafNameText = (leaf: LeafName): string => {
	switch (leaf.kind) {
		case "field":
			return `field ${leaf.name}`
		case "var":
			return `variable ${leaf.name}`
		case "value":
			return "a domain's value"
		case "parent":
			return `parent column ${leaf.name}`
	}
}

/** A side of a family, a tree or a fold whose terms name fields, as a pred term's refusal names it. */
export type FieldSide =
	| "a family's group"
	| "an ordered family's index"
	| "a tree's side"
	| "a fold's end side"
	| "a fold's step side"

/**
 * A schema's or a law's description malformed as the analysis reads it (Malformation `analysis`), each with the facts
 * its sentence names:
 * - `keyField`, `fieldless`, `baseEntry`, `closedAbove`, `writtenLeaf`, `closedSlots`, `naturalCount`, `domainText`,
 *   `unlistedVariant`, `derivedRelation`: a relation, a role's entry, a generated field, a closed relation's slots, a
 *   domain or a variant of the schema malformed (analysis/schema.ts);
 * - `definitionColumn`, `columnType`, `definitionField`, `definitionFields`, `sideField`, `armHeading`, `wholeRule`:
 *   a derived relation's definition or a law's side over one malformed (analysis/theory/columns.ts, query.ts,
 *   unit.ts);
 * - `familyRelation`, `relationField`, `predTerm`, `undrawn`, `groupGeneration`, `groupWriting`: a family's or a
 *   tree's statement malformed (analysis/theory/families.ts);
 * - `foldMember`, `foldGroup`, `foldOwner`, `foldOwnerKey`, `foldPairs`, `foldFamily`: a fold's sides malformed;
 * - `unnamedDrawn`, `unfilledAccumulated`, `unriddenAccumulated`, `drawnTwice`, `filledTwice`: a drawn or accumulated
 *   field named by no statement or by two (families.ts Namings), each statement `by` as a refusal spells it;
 * - `unknownRelation`, `keyOwnership`, `countTwice`, `orderedTwice`, `domainUse`, `domainLeaf`, `fieldLeaf`,
 *   `catalogEntries`: a law's statement malformed (analysis/theory/laws.ts, theory.ts), each family spelled as a
 *   refusal names it.
 */
export type AnalysisFault =
	| { readonly kind: "keyField"; readonly relation: string; readonly field: string }
	| { readonly kind: "fieldless" }
	| { readonly kind: "baseEntry"; readonly name: string }
	| { readonly kind: "closedAbove"; readonly above: string }
	| { readonly kind: "writtenLeaf"; readonly relation: string; readonly leaf: LeafName }
	| { readonly kind: "closedSlots"; readonly owner: string }
	| { readonly kind: "naturalCount" }
	| { readonly kind: "domainText"; readonly domain: string }
	| { readonly kind: "unlistedVariant"; readonly variant: string }
	| { readonly kind: "derivedRelation" }
	| { readonly kind: "definitionColumn"; readonly relation: string; readonly column: string }
	| { readonly kind: "columnType"; readonly relation: string; readonly column: string }
	| { readonly kind: "definitionField"; readonly relation: string; readonly field: string }
	| { readonly kind: "definitionFields"; readonly relation: string }
	| { readonly kind: "sideField"; readonly field: string }
	| { readonly kind: "armHeading"; readonly field: string }
	| { readonly kind: "wholeRule" }
	| {
			readonly kind: "familyRelation"
			readonly role: "owner" | "member"
			readonly name: string
			readonly is: "none" | "closed"
	  }
	| { readonly kind: "relationField"; readonly relation: string; readonly field: string }
	| { readonly kind: "predTerm"; readonly side: FieldSide; readonly term: string }
	| {
			readonly kind: "undrawn"
			readonly role: "count" | "index"
			readonly relation: string
			readonly field: string
			readonly writing: WritingKind
	  }
	| {
			readonly kind: "groupGeneration"
			readonly member: string
			readonly field: string
			readonly owner: string
			readonly key: string
	  }
	| {
			readonly kind: "groupWriting"
			readonly member: string
			readonly field: string
			readonly writing: WritingKind
	  }
	| { readonly kind: "foldMember"; readonly member: string; readonly relation: string }
	| { readonly kind: "foldGroup"; readonly group: ReadonlyArray<string> }
	| { readonly kind: "foldOwner"; readonly owner: string }
	| { readonly kind: "foldOwnerKey"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "foldPairs"; readonly named: number }
	| { readonly kind: "foldFamily"; readonly slots: string }
	| { readonly kind: "unnamedDrawn"; readonly relation: string; readonly field: string }
	| { readonly kind: "unfilledAccumulated"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "unriddenAccumulated"
			readonly relation: string
			readonly field: string
			readonly by: string
	  }
	| {
			readonly kind: "drawnTwice" | "filledTwice"
			readonly relation: string
			readonly field: string
			readonly by: readonly [string, string]
	  }
	| { readonly kind: "unknownRelation"; readonly name: string }
	| { readonly kind: "keyOwnership"; readonly relation: string }
	| {
			readonly kind: "countTwice"
			readonly slots: string
			readonly families: readonly [string, string]
	  }
	| {
			readonly kind: "orderedTwice"
			readonly member: string
			readonly families: readonly [string, string]
	  }
	| {
			readonly kind: "domainUse"
			readonly relation: string
			readonly field: string
			readonly domain: string
	  }
	| { readonly kind: "domainLeaf"; readonly leaf: string }
	| { readonly kind: "fieldLeaf"; readonly relation: string; readonly leaf: string }
	| { readonly kind: "catalogEntries"; readonly law: string }

/** A malformation the analysis meets, as its refusal names it. */
const analysisFaultText = (f: AnalysisFault): string => {
	switch (f.kind) {
		case "keyField":
			return `a key over fields of ${f.relation}; ${f.field} is not one`
		case "fieldless":
			return "a relation with at least one field"
		case "baseEntry":
			return `a whole entry over a relation of the base, not ${f.name}`
		case "closedAbove":
			return `a closed read of a closed relation of this level or below; ${f.above} is declared above`
		case "writtenLeaf":
			return `a written field of ${f.relation}, not ${leafNameText(f.leaf)}`
		case "closedSlots":
			return `a closed relation ${f.owner}, whose count numbers slots`
		case "naturalCount":
			return "a natural count"
		case "domainText":
			return `a domain ${f.domain} whose descriptor has a canonical text`
		case "unlistedVariant":
			return `variant ${f.variant} listed in a level of the query's schema, as a roster is; no level lists it`
		case "derivedRelation":
			return "a derived relation"
		case "definitionColumn":
			return `a column ${f.column} of ${f.relation}'s definition`
		case "columnType":
			return `a declared type of ${f.relation}.${f.column}`
		case "definitionField":
			return `a field ${f.field} of ${f.relation}`
		case "definitionFields":
			return `a definition of ${f.relation} that derives a field`
		case "sideField":
			return `a side reading fields of its relation; ${f.field} is none`
		case "armHeading":
			return `a definition whose arms derive one heading; an arm derives no ${f.field}`
		case "wholeRule":
			return "a whole rule whose captures hold a side"
		case "familyRelation":
			return `a family's ${f.role} is an ordinary relation of the schema; ${f.name} is ${f.is === "none" ? "none" : "a closed relation"}`
		case "relationField":
			return `a field ${f.relation}.${f.field}`
		case "predTerm":
			return `${f.side} names fields; ${f.term} is a pred term`
		case "undrawn":
			return `a family's ${f.role} is a drawn field grizzle draws; ${f.relation}.${f.field} is written by ${f.writing}`
		case "groupGeneration":
			return `a family's group field generated by its member is the owner's key generation over the member's own reads of the same names; ${f.member}.${f.field} is generated otherwise than ${f.owner}.${f.key}`
		case "groupWriting":
			return `a family's group key is fields of its member that name its owner: caller fields, or a place where its owner's key field is a place, which the member then takes from its owner's stamp; ${f.member}.${f.field} is written by ${f.writing}: declare it a caller field, or a place paired with its owner's place`
		case "foldMember":
			return `a fold's step side is over its family's member ${f.member}; it is over ${f.relation}`
		case "foldGroup":
			return `a fold's step side begins with its family's group, ${f.group.join(", ")}`
		case "foldOwner":
			return `a fold's end side is every fact of its family's owner ${f.owner}`
		case "foldOwnerKey":
			return `a fold's end side begins with its owner's key, ${f.key.join(", ")}`
		case "foldPairs":
			return `a fold's step side names its accumulators in (before, after) pairs; it names ${f.named}`
		case "foldFamily":
			return `a fold over a family an ordered, counted or tree statement states; ${f.slots} counts none`
		case "unnamedDrawn":
			return `a drawn field named by one family or tree, as its index, count, parent, start or end; ${f.relation}.${f.field} is named by none`
		case "unfilledAccumulated":
			return `an accumulated field filled by one fold or one containment along a family axis; ${f.relation}.${f.field} is filled by none`
		case "unriddenAccumulated":
			return `an accumulated field carried along a family axis; ${f.by} carries ${f.relation}.${f.field} but rides no axis: its sides begin with no family axis's key`
		case "drawnTwice":
			return `a drawn field named by one family or tree; ${f.relation}.${f.field} is named by ${f.by[0]} and ${f.by[1]}`
		case "filledTwice":
			return `an accumulated field filled by one statement; ${f.relation}.${f.field} is filled by ${f.by[0]} and ${f.by[1]}`
		case "unknownRelation":
			return `a relation or closed relation named ${f.name}`
		case "keyOwnership":
			return `a key ownership owned over ${f.relation}`
		case "countTwice":
			return `one count counts one family; ${f.slots} counts ${f.families[0]} and ${f.families[1]}`
		case "orderedTwice":
			return `a relation is a member of at most one ordered family or tree, which orders it, and of any number of counted ones; ${f.member} is a member of ${f.families[0]} and of ${f.families[1]}`
		case "domainUse":
			return `${f.relation}.${f.field} of the domain ${f.domain}`
		case "domainLeaf":
			return `a domain predicate reads only its VALUE, not ${f.leaf}`
		case "fieldLeaf":
			return `a field of ${f.relation}, not a ${f.leaf} reference`
		case "catalogEntries":
			return `two catalog entries for the law ${f.law}, which statements of the schema state: one law has one entry`
	}
}

/**
 * What a rule's navigation does not read (Malformation `navigation`, analysis/theory/navigate.ts), each with the facts
 * its sentence names: a rule with interiors or attachments (`interiors`); a match or a filter of a `source` kind it
 * does not navigate (`match`, `filter`); an imported query of one rule (`oneRule`), or of rules binding no parameter
 * filtered (`unboundFilter`); an imported or filtered query whose head derives `field` (`importedHead`,
 * `filteredHead`); a `variable` bound by no match (`unboundVariable`) or never declared (`undeclaredVariable`); a read
 * to place (`unplacedRead`); a condition over variables no read binds (`unboundCondition`).
 */
export type NavigationFault =
	| { readonly kind: "interiors" }
	| { readonly kind: "match" | "filter"; readonly source: string }
	| { readonly kind: "oneRule" }
	| { readonly kind: "unboundFilter" }
	| { readonly kind: "importedHead" | "filteredHead"; readonly field: string }
	| { readonly kind: "unboundVariable" | "undeclaredVariable"; readonly variable: string }
	| { readonly kind: "unplacedRead" }
	| { readonly kind: "unboundCondition" }

/** What a navigation does not read, as its refusal names it after "a navigation: ". */
const navigationFaultText = (f: NavigationFault): string => {
	switch (f.kind) {
		case "interiors":
			return "a rule with interiors or attachments"
		case "match":
			return `a match of a ${f.source} source`
		case "filter":
			return `a filter of a ${f.source} source`
		case "oneRule":
			return "an imported query of one rule"
		case "unboundFilter":
			return "a filter of an imported query of rules binding no parameter"
		case "importedHead":
			return `an imported query whose head derives ${f.field}`
		case "filteredHead":
			return `a filtered query whose head derives ${f.field}`
		case "unboundVariable":
			return `variable ${f.variable} bound by no match`
		case "undeclaredVariable":
			return `a declaration of variable ${f.variable}`
		case "unplacedRead":
			return "a read to place"
		case "unboundCondition":
			return "a condition over variables no read binds"
	}
}

/** What a multiplicity certificate needs of a node it does not certify (AnalysisGap `multiplicity`). */
export type MultiplicityNeed =
	| "nonrecursive"
	| "physicalKey"
	| "semiJoin"
	| "unobservedRight"
	| "union"
	| "discriminant"
	| "recursiveRelation"
	| "recursiveUnion"
	| "directRows"

/** Each multiplicity need's sentence. */
const multiplicityNeeds: { readonly [N in MultiplicityNeed]: string } = {
	nonrecursive: "a nonrecursive node; recursive feedback keeps its recursive UNION",
	physicalKey: "a physical key proving the plain form unique; none survives here",
	semiJoin: "a semi-, anti- or mark join",
	unobservedRight: "a right side whose repeats no consumer observes",
	union: "a union",
	discriminant: "unique arms told apart by a retained literal discriminant",
	recursiveRelation: "a recursive relation",
	recursiveUnion: "a recursive UNION; recursive feedback keeps its global deduplication",
	directRows: "seed and step rows that go directly into the recursive UNION"
}

/**
 * What the analysis does not support (UnsupportedCapability `analysis`), each with the facts its sentence names:
 * - `searchWriting`: a search document `relation.field` of `type` written by `writing`, not searchDocument's generation;
 * - `storedAccumulated`, `storedGenerated`: an accumulated or generated field of a stored-only `type`;
 * - `nativeOp`, `partialOp`, `numericOp`, `numericCarrier`, `nativeCast`: a law's violation query computing what it
 *   does not (analysis/theory/build.ts): no native `fn` over `carriers`, one not defined on every value, a numeric
 *   `fn` other than a difference, a `carrier` with no exact numeric bound, or no total cast from `source` to `target`;
 * - `stableRule`: rule `law` reads a stable value;
 * - `multiplicity`: a multiplicity certificate's `need` (analysis/certificates/builder.ts);
 * - `lockClasses`: an installation's history minted `minted` lock classes, past the `holds` a lock id's class field
 *   holds.
 */
export type AnalysisGap =
	| {
			readonly kind: "searchWriting"
			readonly relation: string
			readonly field: string
			readonly type: string
			readonly writing: WritingKind
	  }
	| {
			readonly kind: "storedAccumulated" | "storedGenerated"
			readonly relation: string
			readonly field: string
			readonly type: string
	  }
	| {
			readonly kind: "nativeOp" | "partialOp"
			readonly fn: string
			readonly carriers: ReadonlyArray<string>
	  }
	| { readonly kind: "numericOp"; readonly fn: string }
	| { readonly kind: "numericCarrier"; readonly carrier: string }
	| { readonly kind: "nativeCast"; readonly source: string; readonly target: string }
	| { readonly kind: "stableRule"; readonly law: string }
	| { readonly kind: "multiplicity"; readonly need: MultiplicityNeed }
	| { readonly kind: "lockClasses"; readonly minted: number; readonly holds: number }

/** What the analysis does not support, as its refusal names it. */
const analysisGapText = (g: AnalysisGap): string => {
	switch (g.kind) {
		case "searchWriting":
			return `textSearch: ${g.relation}.${g.field} of ${g.type} is a search document, which only searchDocument's generation parses from its row's texts; it is ${g.writing}`
		case "storedAccumulated":
			return `storage: accumulated field ${g.relation}.${g.field} of ${g.type}, which is stored only, written by its caller and never by grizzle's fill`
		case "storedGenerated":
			return `storage: generated field ${g.relation}.${g.field} of ${g.type}, which is stored only, written by its caller and never by PostgreSQL from its row`
		case "nativeOp":
			return `a native ${g.fn} over ${g.carriers.join(", ")} (the scalar catalogue)`
		case "partialOp":
			return `a native ${g.fn} over ${g.carriers.join(", ")} defined on every value at its own type: a law's violation query computes only comparisons, connectives and numeric differences`
		case "numericOp":
			return `a native ${g.fn} over numeric: a law's violation query computes only numeric differences`
		case "numericCarrier":
			return `a numeric of an integer, money or numeric; a law compares no ${g.carrier} in numeric`
		case "nativeCast":
			return `a native cast from ${g.source} to ${g.target} defined on every value`
		case "stableRule":
			return `a rule whose violation reads its rows alone, every value immutable; rule ${g.law} reads a stable one, a declared function's or a conversion's that reads a setting of its session, which can change its verdict with no write`
		case "multiplicity":
			return multiplicityNeeds[g.need]
		case "lockClasses":
			return `its history has minted ${g.minted} lock classes, past the ${g.holds} a lock id's class field holds (write/borrow/lock.ts classBits): uninstall the installation and generate it again, which numbers only the kinds it borrows`
	}
}

/** Why a statement's relation is no ordinary relation of the schema, as its refusal says it (SchemaFault ordinary). */
export type OrdinaryWhy =
	| "mutable"
	| "race"
	| "series"
	| "check"
	| "member"
	| "tree"
	| "slots"
	| "transition"

/** Each OrdinaryWhy's clause after the relation's name. */
const ordinaryWhys: { readonly [W in OrdinaryWhy]: string } = {
	mutable: "is a closed relation, immutable by nature",
	race: "has fixed facts, which no insertion races",
	series: "has fixed facts, which no write appends",
	check: "has fixed facts, which no row check constrains",
	member: "is no family's member",
	tree: "is no tree's relation",
	slots: "has no drawn count",
	transition: "has fixed facts, which no write removes"
}

/** A slot's count, fin(owner, count), as a closed relation's slot names it. */
export interface SlotFin {
	readonly owner: string
	readonly count: string
}

/** fin(owner, "count"), as a slot's refusal spells it. */
const slotFinText = (fin: SlotFin): string => `fin(${fin.owner}, ${JSON.stringify(fin.count)})`

/** An entry of the catalog two levels may state differently (schema/declared-entries.ts mergedDeclared). */
export type DeclaredEntryName =
	| { readonly kind: "primaryKey"; readonly relation: string }
	| { readonly kind: "domain"; readonly domain: string }
	| { readonly kind: "pattern"; readonly relation: string; readonly field: string }

/** A catalog entry, as a refusal of two names it. */
const declaredEntryNameText = (n: DeclaredEntryName): string => {
	switch (n.kind) {
		case "primaryKey":
			return `the primary key of ${n.relation}`
		case "domain":
			return `the domain ${n.domain}`
		case "pattern":
			return `the pattern of ${n.relation}.${n.field}`
	}
}

/**
 * A schema's description malformed as its owning reads it (Malformation `schema`, schema/own.ts, record.ts,
 * literals.ts, declared-entries.ts), each with the facts its sentence names; `statement` is a statement as a refusal
 * labels it (own.ts statementLabel), a level as a refusal names it in `level` and `relationLevel`:
 * - `keyHeld`, `unitHeadings`, `unitSealing`, `unitNesting`, `unitLevel`, `seriesImmutable`, `snapshotLevels`: a key,
 *   a unit, a series or a recorded level malformed;
 * - `extendedDerived`, `patternField`, `unlistedVariant`, `variantAbove`, `undeclaredRead`, `parameterless`,
 *   `contextless`, `definitionLevel`, `derivedLevel`: a relation's, a field's, a variant's or a derived relation's
 *   declaration malformed;
 * - `slotOwner`, `slotAbove`, `slotCount`, `slotKey`, `slotPrefix`, `rosterUndeclared`, `rosterAbove`: a closed
 *   relation's slot or a roster read malformed;
 * - `statementTwice`, `higherLevel`, `derivedStatement`, `ordinary`, `statementField`, `predNatural`, `handleValue`,
 *   `keyedOrdinary`, `ownerLevel`, `countedOwn`, `wholeKey`, `rangeKey`, `drawnKey`, `mutableInsertion`,
 *   `familyInsertion`, `closedTransition`, `rangeTransition`, `stepOfKey`, `stepNames`, `stepUnkept`: a statement
 *   malformed;
 * - `catalogEntry`, `emptyBase`, `distinctFields`, `armTypes`: two catalog entries for one, a base of no relation, a
 *   record's parts or a union's arms.
 */
export type SchemaFault =
	| {
			readonly kind: "keyHeld"
			readonly relation: string
			readonly key: ReadonlyArray<string>
			readonly primary: boolean
			readonly held: ReadonlyArray<string>
	  }
	| {
			readonly kind: "unitHeadings"
			readonly unit: string
			readonly first: ReadonlyArray<string>
			readonly second: ReadonlyArray<string>
	  }
	| { readonly kind: "unitSealing"; readonly unit: string }
	| {
			readonly kind: "unitNesting"
			readonly unit: string
			readonly other: string
			readonly otherHeading: ReadonlyArray<string>
			readonly heading: ReadonlyArray<string>
	  }
	| {
			readonly kind: "unitLevel"
			readonly unit: string
			readonly relation: string
			readonly key: ReadonlyArray<string>
			readonly relationLevel: string
			readonly level: string
	  }
	| { readonly kind: "seriesImmutable"; readonly relation: string }
	| {
			readonly kind: "snapshotLevels"
			readonly at: number
			readonly schema: string
			readonly recorded: number
	  }
	| { readonly kind: "extendedDerived"; readonly relation: string }
	| { readonly kind: "patternField" }
	| { readonly kind: "patternColumnField" }
	| { readonly kind: "unlistedVariant"; readonly variant: string }
	| { readonly kind: "variantAbove"; readonly variant: string }
	| { readonly kind: "undeclaredRead"; readonly definition: string; readonly name: string }
	| {
			readonly kind: "parameterless"
			readonly relation: string
			readonly inputs: ReadonlyArray<string>
	  }
	| {
			readonly kind: "contextless"
			readonly relation: string
			readonly contexts: ReadonlyArray<string>
	  }
	| { readonly kind: "definitionLevel"; readonly relation: string; readonly read: string }
	| {
			readonly kind: "derivedLevel"
			readonly relation: string
			readonly level: number
			readonly declared: number
	  }
	| { readonly kind: "slotOwner" | "slotAbove"; readonly fin: SlotFin }
	| { readonly kind: "slotCount"; readonly fin: SlotFin; readonly owner: string }
	| {
			readonly kind: "slotKey"
			readonly fin: SlotFin
			readonly key: ReadonlyArray<string>
			readonly relation: string
	  }
	| {
			readonly kind: "slotPrefix"
			readonly relation: string
			readonly fin: SlotFin
			readonly fields: number
			readonly prefix: number
	  }
	| {
			readonly kind: "rosterUndeclared" | "rosterAbove"
			readonly former: "closedId" | "bits"
			readonly roster: string
	  }
	| { readonly kind: "statementTwice"; readonly statement: string }
	| {
			readonly kind: "higherLevel" | "derivedStatement"
			readonly statement: string
			readonly name: string
	  }
	| {
			readonly kind: "ordinary"
			readonly statement: string
			readonly name: string
			readonly why: OrdinaryWhy
	  }
	| {
			readonly kind: "statementField" | "predNatural"
			readonly statement: string
			readonly relation: string
			readonly field: string
	  }
	| {
			readonly kind: "handleValue"
			readonly statement: string
			readonly field: string
			readonly roster: string
			readonly value: string
	  }
	| { readonly kind: "keyedOrdinary"; readonly relation: string }
	| { readonly kind: "ownerLevel"; readonly statement: string }
	| { readonly kind: "countedOwn"; readonly statement: string; readonly owner: string }
	| {
			readonly kind:
				| "wholeKey"
				| "mutableInsertion"
				| "familyInsertion"
				| "closedTransition"
				| "rangeTransition"
				| "stepOfKey"
				| "stepNames"
				| "stepUnkept"
			readonly statement: string
			readonly relation: string
	  }
	| {
			readonly kind: "rangeKey" | "drawnKey"
			readonly statement: string
			readonly relation: string
			readonly fields: ReadonlyArray<string>
	  }
	| { readonly kind: "catalogEntry"; readonly entry: DeclaredEntryName }
	| { readonly kind: "emptyBase" }
	| { readonly kind: "distinctFields" }
	| {
			readonly kind: "armTypes"
			readonly field: string
			readonly first: string
			readonly second: string
	  }

/** A schema's malformation, as its refusal names it. */
const schemaFaultText = (f: SchemaFault): string => {
	switch (f.kind) {
		case "keyHeld":
			return `each key of ${f.relation} over a set of fields no other key of it holds; key (${f.key.join(", ")}) holds the fields of ${f.primary ? "its primary key" : "its key"} (${f.held.join(", ")}), which holds apart the same rows: state it once`
		case "unitHeadings":
			return `unit ${f.unit} over one heading; it is stated over two, (${f.first.join(", ")}) and (${f.second.join(", ")})`
		case "unitSealing":
			return `unit ${f.unit} stated one way, sealed or not; it is stated both, unit(...) and unit.sealed(...)`
		case "unitNesting":
			return `unit ${f.unit} over a heading no other unit's leads with or leads: unit ${f.other}'s (${f.otherHeading.join(", ")}) and its own (${f.heading.join(", ")}) nest, and a lock on the inner key would not exclude a holder of the outer one; declare one of them`
		case "unitLevel":
			return `unit ${f.unit} stated at or below the level of every relation under it; ${f.relation}, keyed (${f.key.join(", ")}, …), is a relation of ${f.relationLevel}, below ${f.level}, whose writes a process over ${f.relationLevel} compiles without it: state the unit at ${f.relationLevel}`
		case "seriesImmutable":
			return `series ${f.relation} over an immutable relation, whose numbers only grow by appends`
		case "snapshotLevels":
			return `a snapshot.json that records level ${f.at}, schema ${f.schema}: it records ${f.recorded} levels`
		case "extendedDerived":
			return `derived relation ${f.relation} declared in an extension of the schema its definition reads, schema.extend`
		case "patternField":
			return "str.pattern as a closed relation's own field: its values are patterns admitted where the schema compiles, which only a closed relation's rows state"
		case "patternColumnField":
			return "Text.patternColumn as a relation parameter's column (r.relation): its values are patterns a call states, which no stored, closed or variant field holds"
		case "unlistedVariant":
			return `variant ${f.variant} listed in a level of the schema, as a roster is; no level lists it`
		case "variantAbove":
			return `variant ${f.variant} listed at this level or below; it is listed above`
		case "undeclaredRead":
			return `the definition of ${f.definition} names ${f.name}, which no level of the schema declares`
		case "parameterless":
			return `a parameterless definition for ${f.relation}; it reads ${f.inputs.join(", ")}`
		case "contextless":
			return `a definition for ${f.relation} that matches no context, which no session's claims stand for at the COMMIT that keeps it; it matches ${f.contexts.join(", ")}`
		case "definitionLevel":
			return `a definition over the levels below ${f.relation}; ${f.read} is declared at its own level or above`
		case "derivedLevel":
			return `derived level ${f.level} for ${f.relation}, one above the highest derived level it reads, not ${f.declared}`
		case "slotOwner":
			return `${slotFinText(f.fin)} over a closed relation the schema declares; ${f.fin.owner} is not one`
		case "slotAbove":
			return `${slotFinText(f.fin)} over a closed relation of this level or below; ${f.fin.owner} is declared above`
		case "slotCount":
			return `${slotFinText(f.fin)} counted by a natural field of ${f.owner} beside its key; ${f.fin.count} is not one`
		case "slotKey":
			return `${slotFinText(f.fin)} whose key, ${f.key.join(", ")}, pairs with ${f.relation}'s first key fields in order, roster for roster, the slot after them`
		case "slotPrefix":
			return `slots counted over one owner prefix of ${f.relation}'s key; ${slotFinText(f.fin)}'s key has ${f.fields} fields where another slot's has ${f.prefix}`
		case "rosterUndeclared":
			return `${f.former}(${f.roster}) over a roster the schema declares; ${f.roster} is not one`
		case "rosterAbove":
			return `${f.former}(${f.roster}) over a roster of this level or below; ${f.roster} is declared above`
		case "statementTwice":
			return `${f.statement} written twice, with two catalog entries: one statement's laws have one entry`
		case "higherLevel":
			return `${f.statement} names ${f.name}, which a higher level declares`
		case "derivedStatement":
			return `${f.statement} over a stored relation; ${f.name} is a derived relation, whose rows its definition states and no write draws`
		case "ordinary":
			return `${f.statement} over an ordinary relation; ${f.name} ${ordinaryWhys[f.why]}`
		case "statementField":
			return `${f.statement} names ${f.relation}.${f.field}, which is not a field of ${f.relation}`
		case "predNatural":
			return `${f.statement} reads pred(${f.relation}.${f.field}); pred reads a natural field, and ${f.field} is not one`
		case "handleValue":
			return `${f.statement} compares ${f.field} with a handle of ${f.roster}; ${f.value} is not one`
		case "keyedOrdinary":
			return `a key over an ordinary relation; ${f.relation} is keyed by its declaration`
		case "ownerLevel":
			return `${f.statement} over an owner of the member's level or below`
		case "countedOwn":
			return `${f.statement} counted over its own relation; ${f.owner} is another`
		case "wholeKey":
			return `${f.statement} over a relation with a field beside its primary key; ${f.relation}'s key is its whole heading, so every row an insertion meets there is an exact repeat`
		case "rangeKey":
			return `${f.statement} over a primary key of no range; ${f.relation}.${f.fields.join(", ")} is a range, whose exclusion constraint PostgreSQL arbitrates by DO NOTHING alone, which yields no row an insertion met`
		case "drawnKey":
			return `${f.statement} over a primary key its insertions state; ${f.relation}.${f.fields.join(", ")} is drawn, so an insertion that draws it meets stored rows at another key`
		case "mutableInsertion":
			return `${f.statement} over an immutable relation; ${f.relation} is mutable, so a row an insertion met may change`
		case "familyInsertion":
			return `${f.statement} over a relation no family holds; ${f.relation} is a family's member or owner, whose members grizzle writes under the owner an insertion states`
		case "closedTransition":
			return `${f.statement} over an open relation; ${f.relation} is closed, its facts inserted and never changed or deleted, so it has no transition: declare it mutable(R) inside a unit`
		case "rangeTransition":
			return `${f.statement} over a relation keyed by scalars; ${f.relation}'s primary key holds a range, where a put displaces the rows its range overlaps at other keys, so no row keeps its key across a change`
		case "stepOfKey":
			return `${f.statement} over a relation with a field outside its primary key; every field of ${f.relation} is its key, so a row of it never changes at a key and it has no step`
		case "stepNames":
			return `${f.statement} over a relation no key field of which is named old_<f> or new_<f> of another of its fields; ${f.relation}'s is, and step(R) names each other field f's two values so`
		case "stepUnkept":
			return `${f.statement} over a relation whose rows are kept; ${f.relation} is not: state empty(name, exited(${f.relation})) beside it, or a key deleted and inserted again escapes every step law`
		case "catalogEntry":
			return `one catalog entry for ${declaredEntryNameText(f.entry)}: one law has one entry`
		case "emptyBase":
			return "a base with at least one relation"
		case "distinctFields":
			return "distinct field names across a record's parts"
		case "armTypes":
			return `arms that deliver ${f.field} at one type; one arm delivers ${f.first}, the other ${f.second}`
	}
}

/**
 * What a schema's owning does not support (UnsupportedCapability `schema`): a key's field (`keyEquality`) or a
 * statement's side's (`sideEquality`, of `statement`) of a type with no equality; a field stored as exactly the
 * `carrier` literals `values` (`storedLiterals`, schema/literals.ts).
 */
export type SchemaGap =
	| { readonly kind: "keyEquality"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "sideEquality"
			readonly statement: string
			readonly relation: string
			readonly field: string
	  }
	| {
			readonly kind: "storedLiterals"
			readonly carrier: string
			readonly values: ReadonlyArray<string>
	  }

/** What a schema's owning does not support, as its refusal names it. */
const schemaGapText = (g: SchemaGap): string => {
	switch (g.kind) {
		case "keyEquality":
			return `equality: a key over ${g.relation}.${g.field}, of a type with no equality, as bytea is: no key holds one`
		case "sideEquality":
			return `equality: ${g.statement} reads ${g.relation}.${g.field}, of a type with no equality, as bytea is: no rule's side reads one`
		case "storedLiterals":
			return `a stored field whose values are exactly the ${g.carrier} literals ${g.values.join(", ")}`
	}
}
