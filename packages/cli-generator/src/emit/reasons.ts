import { Data } from "effect"

/**
 * Why an emitter cannot express what the plan, the model or the author config holds: one class per reason, shared by
 * every emitter that meets it. Earlier stages refuse every input that reaches one, so each is a defect of the generator
 * or a refusal its emitter states (design 8.4 EMT-1 for the operation reasons); the error that carries one names its
 * subject.
 */

/** Two bindings of one module would print under one name. */
export class NameClash extends Data.TaggedError("NameClash") {
	override get message(): string {
		return "two names of one module are one binding"
	}
}

/** A group's file segment is a module the package always owns. */
export class ReservedSegment extends Data.TaggedError("ReservedSegment") {
	override get message(): string {
		return "a group's file segment is a module the package owns"
	}
}

/** A group names a parent the plan holds no group for. */
export class UnknownParent extends Data.TaggedError("UnknownParent") {
	override get message(): string {
		return "a group's parent is no planned group"
	}
}

/** A command's operation has no primary command whose api module builds it. */
export class UnknownPrimary extends Data.TaggedError("UnknownPrimary") {
	override get message(): string {
		return "a command's operation has no primary command"
	}
}

/** A security scheme the plan names is not among the model's schemes. */
export class UnknownScheme extends Data.TaggedError("UnknownScheme") {
	override get message(): string {
		return "a planned scheme is no scheme of the document"
	}
}

/** A parameter the operation declares has no planned flag or positional. */
export class UnplannedParameter extends Data.TaggedError("UnplannedParameter") {
	override get message(): string {
		return "a parameter has no planned flag or positional"
	}
}

/** A name, member or doc text the module would print is none the printer admits. */
export class UnprintableName extends Data.TaggedError("UnprintableName") {
	override get message(): string {
		return "a name is none the printer admits"
	}
}

/** A schema key the module reads is no key of the domain module. */
export class UnresolvedSchema extends Data.TaggedError("UnresolvedSchema") {
	override get message(): string {
		return "a schema key is no domain schema"
	}
}

/** The author config's `commands.module` leaves the package root. */
export class UnsafeCommandsModule extends Data.TaggedError("UnsafeCommandsModule") {
	override get message(): string {
		return "the commands module is no path inside the package"
	}
}

/** An operation's body the cli layer cannot send (an SSE body, a multipart body the writer cannot send exactly). */
export class UnsupportedBody extends Data.TaggedError("UnsupportedBody") {
	override get message(): string {
		return "the request body cannot be sent"
	}
}

/** A flag with no call-expression form: an integer field of unsettled width, a required boolean parameter. */
export class UnsupportedFlag extends Data.TaggedError("UnsupportedFlag") {
	override get message(): string {
		return "a flag has no form the cli layer writes"
	}
}

/** A parameter the api layer does not build, a boolean path parameter, or a path array before another positional. */
export class UnsupportedParameter extends Data.TaggedError("UnsupportedParameter") {
	override get message(): string {
		return "a parameter has no form the generated layers write"
	}
}

/** A reason that refuses one operation alone: its command is not emitted, the rest of the package is. */
export type OperationReason = UnsupportedBody | UnsupportedFlag | UnsupportedParameter

/** The EMT-1 rule each operation reason's refusal is reported under (design 8.4). */
export const operationRules = {
	UnsupportedBody: "unsupported-body",
	UnsupportedFlag: "unsupported-flag",
	UnsupportedParameter: "unsupported-parameter"
} as const satisfies Record<OperationReason["_tag"], string>

/** A key of the code-generation copy has no export name, or two keys share one. */
export class IdentifierMismatch extends Data.TaggedError("IdentifierMismatch") {
	override get message(): string {
		return "a definition has no export name of its own"
	}
}

/** A `$ref` names no definition of the code-generation copy. */
export class UnresolvedReference extends Data.TaggedError("UnresolvedReference") {
	override get message(): string {
		return "a reference names no definition"
	}
}

/** A schema position holds neither an object nor a boolean, or a `const` or an `enum` holds an object or an array. */
export class UnsupportedDefinition extends Data.TaggedError("UnsupportedDefinition") {
	override get message(): string {
		return "a definition holds a schema the reader library cannot read"
	}
}
