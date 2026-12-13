import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { type CompileReason, prose } from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"

/**
 * The located refusals a kernel test plants, each by its reason's tag, built at `at` from its own facts with `word`
 * among them, so a report of it states the word.
 */
export const locatedReasons = {
	MalformedDescription: (at: SourceLoc, word: string): CompileReason =>
		prose("MalformedDescription", at, word),
	UnsupportedOperation: (at: SourceLoc, word: string): CompileReason =>
		prose("UnsupportedOperation", at, word),
	UnsupportedLawFamily: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "UnsupportedLawFamily",
		at,
		capability: { kind: "selection", relation: word }
	}),
	MissingDiscriminant: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "MissingDiscriminant",
		at,
		discriminant: { kind: "alike", fields: [word] }
	}),
	AttachedParentUnbound: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "AttachedParentUnbound",
		at,
		attachment: word,
		parent: ["id"]
	}),
	AttachedPage: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "AttachedPage",
		at,
		variable: word
	}),
	DescribedHeadingMismatch: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "DescribedHeadingMismatch",
		at,
		mismatch: { kind: "attachment", relation: "R", attachment: word }
	}),
	DomainLiteral: (at: SourceLoc, word: string): CompileReason => ({
		_tag: "DomainLiteral",
		at,
		type: word,
		by: "domain"
	})
} as const

/** A located refusal's tag (locatedReasons). */
export type LocatedTag = keyof typeof locatedReasons

/** Every located refusal's tag, in one order. */
export const locatedTags: NonEmptyReadonlyArray<LocatedTag> = [
	"MalformedDescription",
	"UnsupportedOperation",
	"UnsupportedLawFamily",
	"MissingDiscriminant",
	"AttachedParentUnbound",
	"AttachedPage",
	"DescribedHeadingMismatch",
	"DomainLiteral"
]
