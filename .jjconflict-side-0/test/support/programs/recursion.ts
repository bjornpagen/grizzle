/**
 * The names the recursion agreement's generated program reads (test/support/agreement/recursion.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export type { Brand } from "effect"
export { int4, uuid } from "#compiler/public/fields.ts"
export type { Marked, Uuid } from "#compiler/public/fields.ts"
export { param, query, v } from "#compiler/public/query.ts"
export type {
	Evidence,
	EvidenceOfQuery,
	HeadOf,
	ParamsOf,
	ParamType,
	RelationParamType
} from "#compiler/public/query.ts"
export type { WorkloadHandles } from "#adapter/types/db.ts"
export type { CallError, InputOf, KeyedList } from "#compiler/live/index.ts"
export { Edge, Graph, Node, Reader } from "#test/support/agreement/recursion-schema.ts"
export { Id } from "#test/support/ids.ts"
export type { IdKey } from "#test/support/ids.ts"
