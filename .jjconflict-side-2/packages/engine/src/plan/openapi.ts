/**
 * The OpenAPI plan: every engine name @bjornpagen/grizzle-openapi's writer reads (packages/openapi/src/openapi.ts),
 * each re-exported from the one module that holds it: a login's served file, the live event model its answers stream,
 * the wire's shapes its schemas interpret, the schemas of its leaves and the sharing that writes each repeated schema
 * once (live/schema.ts), the canonical JSON its text is, and the sharing that writes each repeated wire node once. The package's reader, which a browser
 * loads, reads the engine through plan/client.ts. The engine imports nothing of the package.
 */
export { type Json, writeArtifactJson } from "#compiler/core/canonical.ts"
export type { CompileError } from "#compiler/core/errors.ts"
export { formatKey } from "#compiler/core/format.ts"
export { formatOf } from "#compiler/core/format-version.ts"
export { compareStrings } from "#compiler/core/order.ts"
export { isList } from "#compiler/core/record.ts"
export {
	asJson,
	type Parts,
	referenceKey,
	type SharingFormat,
	shareRepeated
} from "#compiler/core/share.ts"
export {
	type EventDescriptor,
	events,
	type Retry,
	type Role,
	wireHeader,
	wireRefusals
} from "#compiler/live/events.ts"
export { type DocumentWire, routePath } from "#compiler/live/document.ts"
export {
	memberShape,
	roleWitness,
	type ServedLeaf,
	type ServedWire
} from "#compiler/live/member.ts"
export {
	canonicalText,
	type DefinitionPointer,
	LeafSchemas,
	pointerReference,
	shareSchemas
} from "#compiler/live/schema.ts"
export {
	answerSchema,
	inputSchema,
	type MemberShape,
	type SchemaReference,
	slotSchemas,
	type WireFacts,
	type WireInput,
	type WireParam,
	witnessSchema
} from "#compiler/live/shape.ts"
export type { WireSchema } from "#compiler/live/wire.ts"
export type { ServedFile, ServedMember, ServedRoleForm } from "#compiler/served/forms.ts"
export type { ClaimLocation } from "#compiler/ir/desc.ts"
export { tokenReadingOf } from "#compiler/ir/token.ts"
