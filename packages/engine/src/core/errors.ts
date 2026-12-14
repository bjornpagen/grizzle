import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type ChangedColumn,
	type ClaimRule,
	claimRuleText,
	type ColumnName,
	type DerivedReader,
	type DerivedRefusal,
	derivedRefusalText,
	type DiscriminantFault,
	discriminantFaultText,
	type FamilyName,
	type FillAxis,
	type FilledLater,
	type GeneratedRule,
	generatedRuleText,
	type HeadingMismatch,
	headingMismatchText,
	type InstantRule,
	instantRuleText,
	type BtreeFault,
	type DeclaredKeyFault,
	type KeyFault,
	type DigestFault,
	type FoldFault,
	foldFaultText,
	keyFaultText,
	type LawIndexFault,
	type LookupFault,
	type LoginRule,
	loginRuleText,
	type DraftRefusal,
	type PlaceRule,
	placeRuleText,
	type RecursionRefusal,
	recursionRefusalText,
	type RoleRule,
	roleRuleText,
	type ScopeRule,
	scopeRuleText,
	type UncheckedDelta,
	unreachedRuleText,
	type UnsupportedCapability,
	unsupportedCapabilityText,
	type FoldRule,
	type LawCapability,
	lawCapabilityText,
	type Malformation,
	malformationText,
	type StaleCause,
	staleDerivedReadText,
	unfillableText,
	type UnwritableCause,
	unwritableRelationText
} from "#compiler/core/causes.ts"
import type {
	BorrowFault,
	BorrowLock,
	JoinedField,
	MemberAt,
	MemberName,
	OrderEdge,
	RefusedMember
} from "#compiler/core/certificate.ts"
import {
	type FormattedFile,
	formatRefusal,
	type RecordedFormat,
	recordedFormatText
} from "#compiler/core/format.ts"
import type { DeclaredName, InstallationKey } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { LibraryFn } from "#compiler/core/library.ts"
import {
	formatLoc,
	formatPath,
	type LocSite,
	locSite,
	prefixedLoc,
	relabeledLoc,
	type SourceLoc
} from "#compiler/core/loc.ts"
import type { Refused } from "#compiler/core/refusals.ts"

/**
 * PostgreSQL's MaxAllocSize, the largest chunk its allocator hands out, which bounds the messages a backend reads.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one allocation of a backend
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/memutils.h#L40
 * @quote #define MaxAllocSize ((Size) 0x3fffffff)
 * @verified 2026-11-20
 */
export const maxAllocSize = 0x3fff_ffff

/**
 * The bytes of one pg_wchar, the wide character PostgreSQL's regex engine reads a text as: an unsigned int, 32 bits on
 * every platform PostgreSQL 19 builds on.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one pg_wchar, an unsigned int of the platform's C ABI, 32 bits on every platform PostgreSQL builds on
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/mb/pg_wchar.h#L28
 * @quote typedef unsigned int pg_wchar;
 * @verified 2026-11-20
 */
const pgWcharBytes = 4

/**
 * The longest text, in UTF-8 bytes, PostgreSQL's regex engine reads: before it matches, it widens the text into one
 * pg_wchar per byte and one more, and refuses an allocation past MaxAllocSize ("invalid memory alloc request size"). So
 * a query matches by ~, which Text.matches is, only an operand whose pattern bounds its bytes within this, and a
 * check or generated column that matches a longer text fails its write.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope the subject text of one match by ~
 * @derivation RE_execute allocates "data = palloc_array(pg_wchar, dat_len + 1);" over its subject's dat_len bytes for
 *   ~ (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/regexp.c#L332, verified 2026-11-20),
 *   and palloc refuses a size past MaxAllocSize, so the length plus one is at most MaxAllocSize / sizeof(pg_wchar),
 *   rounded down
 * @from {@link maxAllocSize}, {@link pgWcharBytes}
 */
export const regexTextMaxBytes = Math.floor(maxAllocSize / pgWcharBytes) - 1

/**
 * The most bytes a UTF-8 bytea holds (g.bytea.utf8): its column's CHECK reads `encode(VALUE, 'hex')`, two hex digits a
 * byte, by `~`, which reads at most regexTextMaxBytes, so the bytes are at most half of it; encode's own allocation,
 * twice the bytes and a varlena header, is within MaxAllocSize then too. Within it the CHECK never raises, and the text
 * Bytes.utf8Text decodes, at most as many UTF-8 bytes, is a subject `~` reads.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one value of a UTF-8 bytea column
 * @derivation hex_enc_len returns "(uint64) srclen << 1" for binary_encode's 'hex'
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/encode.c), and ~ reads at most
 *   regexTextMaxBytes bytes of its subject, so 2n is at most regexTextMaxBytes
 * @from {@link regexTextMaxBytes}
 */
export const utf8ByteaMaxBytes = Math.floor(regexTextMaxBytes / 2)

/**
 * The longest text, in UTF-8 bytes, PostgreSQL 19 checks for NFC: is_normalized(c, 'NFC') answers every text of at most
 * this many bytes and fails some longer one with "invalid memory alloc request size". A stored text past it is refused:
 * by the host before any SQL (core/text.ts validateText, the fault textBytes), and, where PostgreSQL computes it, by its
 * column's NFC CHECK as one in no NFC (physical/text/storage.ts NfcTest), which reads is_normalized only within it.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one text is_normalized(c, 'NFC') reads
 * @derivation unicode_is_normalized (varlena.c) decodes the text into one char32_t per character and one more, at
 *   most one per byte; a text whose quick check answers Maybe goes on to unicode_normalize (common/unicode_norm.c),
 *   which allocates its canonical decomposition, D code points and one more, of 4 bytes each, so palloc refuses it past
 *   MaxAllocSize unless D is at most MaxAllocSize / 4 - 1, regexTextMaxBytes. In PostgreSQL 19.0's tables a code point
 *   of b UTF-8 bytes decomposes into d with 3b - 2d at least 0 (U+01D5, 2 bytes, into 3), and one whose NFC quick check
 *   is Maybe, which a text must hold to reach unicode_normalize, with 3b - 2d at least 4 (U+0308, 2 bytes, into 1), so
 *   a text of B bytes decomposes into at most floor(3B / 2) - 2, within the bound exactly when B is at most
 *   floor((2 * regexTextMaxBytes + 5) / 3); U+01D5 repeated with one U+0308 and one ASCII letter reaches it
 * @from {@link regexTextMaxBytes}
 */
export const nfcTextMaxBytes = Math.floor((2 * regexTextMaxBytes + 5) / 3)

/** A path inside a value: object keys and array indices. */
type Path = ReadonlyArray<string | number>

/**
 * What grizzle reads back that it wrote, a MalformedArtifact's source: the snapshot (deploy/snapshot, the shell's
 * snapshot.json), the admission manifest, a migration folder's files and meta.json, the migrations ledger's rows, a
 * login's served file (served/json.ts servedFile), and the canonical or fingerprinted value a digest is taken over.
 */
export type Artifact =
	| "snapshot"
	| "served"
	| "manifest"
	| "folder"
	| "meta"
	| "ledger"
	| "canonical"
	| "fingerprint"

/**
 * The limit of PostgreSQL's regex compiler a pattern's ARE passes (ir/pattern-space.ts pastCompileSpace), with the
 * facts it states, each bound a constant:
 * - `anchorLoop`: an unbounded repetition of a body that can match zero-width through an anchor, which PostgreSQL
 *   breaks by cloning states exponentially and which is too large to rewrite as a loop of consuming matches;
 * - `colors`: `needed` colors, the classes of characters its sets hold alike, past `limit` (regexMaxColors);
 * - `depth`: a raw NFA whose longest path is `needed` arcs, past `limit` (regexMaxDepth), which PostgreSQL's
 *   recursive walks of it would descend past max_stack_depth;
 * - `states`: `needed` states held at once while it compiles, past `limit` (regexMaxHeldStates);
 * - `arcs`: more than `limit` arcs held at once while it compiles (regexMaxHeldArcs), counted only until they pass it;
 * - `matchStates`: `needed` states its optimized NFA keeps, past `limit` (regexMaxMatchStates), whose state sets
 *   PostgreSQL allocates at every match;
 * - `matchCells`: `needed` of those states times its colors, past `limit` (regexMaxMatchCells), each a cell of the
 *   arrays PostgreSQL allocates at every match;
 * - `anchors`: `needed` anchors PostgreSQL must move, past `limit` (regexMaxAnchors).
 */
export type RegexSpaceMeasure =
	| { readonly kind: "anchorLoop" }
	| { readonly kind: "colors"; readonly limit: number; readonly needed: number }
	| { readonly kind: "depth"; readonly limit: number; readonly needed: number }
	| { readonly kind: "states"; readonly limit: number; readonly needed: number }
	| { readonly kind: "arcs"; readonly limit: number }
	| { readonly kind: "matchStates"; readonly limit: number; readonly needed: number }
	| { readonly kind: "matchCells"; readonly limit: number; readonly needed: number }
	| { readonly kind: "anchors"; readonly limit: number; readonly needed: number }

/** What a measure past PostgreSQL's regex compile space says of its pattern, as a clause. */
export const regexSpaceText = (measure: RegexSpaceMeasure): string => {
	switch (measure.kind) {
		case "anchorLoop":
			return "repeats without bound a body that can match zero-width through an anchor, too large to write as a loop of consuming matches"
		case "colors":
			return `cuts its characters into ${measure.needed} colors, more than ${measure.limit}`
		case "depth":
			return `compiles to an NFA whose longest path is ${measure.needed} arcs, more than ${measure.limit}`
		case "states":
			return `holds ${measure.needed} NFA states at once while it compiles, more than ${measure.limit}`
		case "arcs":
			return `holds more than ${measure.limit} NFA arcs at once while it compiles`
		case "matchStates":
			return `keeps ${measure.needed} NFA states to match with, more than ${measure.limit}`
		case "matchCells":
			return `keeps NFA states times colors of ${measure.needed} to match with, more than ${measure.limit}`
		case "anchors":
			return `has ${measure.needed} anchors to move, more than ${measure.limit}`
	}
}

/**
 * The bound a ResourceBound crossed, with the facts it states:
 * - `regexCompileSpace`: the pattern `pattern`, which `measure` puts past a limit of PostgreSQL's regex compiler;
 * - `stringLength`: a text grizzle builds as one string, `needed` UTF-16 code units long, past V8's longest string,
 *   `limit` (maxStringLength);
 * - `stringLengthAtLeast`: a text grizzle builds piece by piece, refused at the piece where it passes V8's longest
 *   string, `limit`, so its whole length, which no writer measures, is at least `atLeast` UTF-16 code units (a canonical
 *   text encode builds, core/canonical.ts boundCanonicalText; never one a digest only hashes);
 * - `tableColumns`: the table or view `table`, of `needed`
 *   columns, past PostgreSQL's `limit` (tableMaxColumns);
 * - `selectList`: a select list of `needed` entries, past PostgreSQL's `limit` (selectMaxEntries);
 * - `statementBytes`: a statement `needed` UTF-8 bytes long, past PostgreSQL's longest protocol message, `limit`
 *   (messageMaxBytes);
 * - `statementParams`: a statement of `needed` placeholders, past the `limit` a Bind message counts (
 *   statementMaxParams);
 * - `numericDigits`: a numeric expression whose value may need `needed` integer digits, past numeric's `limit`
 *   (ir/carriers.ts numericMaxIntegerDigits), where PostgreSQL's numeric arithmetic would raise;
 * - `constantCells`: the constant of the closed relation or side `constant`, whose key space holds `needed` cells, past
 *   the `limit` a bigint index counts (physical/ddl/constants.ts constantMaxCells), refused before it is packed;
 * - `payloadCodes`: the constant of the closed relation or side `constant`, whose payload space holds `needed` codes,
 *   past the `limit` a bigint payload code holds (physical/ddl/constants.ts payloadMaxCodes), refused before it is
 *   packed;
 * - `regexInclusion`: whether every value of the language `inner` is a member of the language `outer`, which a cast's
 *   precondition rests on, undecided because comparing their automata passes the text analysis's bounds, `states` DFA
 *   states or `work` NFA-state visits (regexDfaMaxStates, regexDfaMaxWork).
 */
export type CompileBound =
	| {
			readonly kind: "regexCompileSpace"
			readonly pattern: string
			readonly measure: RegexSpaceMeasure
	  }
	| { readonly kind: "stringLength"; readonly limit: number; readonly needed: number }
	| { readonly kind: "stringLengthAtLeast"; readonly limit: number; readonly atLeast: number }
	| {
			readonly kind: "tableColumns"
			readonly table: string
			readonly limit: number
			readonly needed: number
	  }
	| { readonly kind: "selectList"; readonly limit: number; readonly needed: number }
	| { readonly kind: "statementBytes"; readonly limit: number; readonly needed: number }
	| {
			readonly kind: "folderNameBytes"
			readonly folder: string
			readonly limit: number
			readonly needed: number
	  }
	| { readonly kind: "statementParams"; readonly limit: number; readonly needed: number }
	| { readonly kind: "numericDigits"; readonly limit: number; readonly needed: number }
	| {
			readonly kind: "constantCells"
			readonly constant: string
			readonly limit: bigint
			readonly needed: bigint
	  }
	| {
			readonly kind: "payloadCodes"
			readonly constant: string
			readonly limit: bigint
			readonly needed: bigint
	  }
	| {
			readonly kind: "regexInclusion"
			readonly inner: string
			readonly outer: string
			readonly states: number
			readonly work: number
	  }

const boundText = (bound: CompileBound): string => {
	switch (bound.kind) {
		case "regexCompileSpace":
			return `${bound.pattern} ${regexSpaceText(bound.measure)}: past a limit of PostgreSQL's regex compiler (REG_MAX_COMPILE_SPACE, MAX_COLOR, max_stack_depth or MaxAllocSize), beyond which PostgreSQL refuses a pattern as "regular expression is too complex" or "too many colors", or fails each match with "invalid memory alloc request size"; write a smaller pattern, or bound the text's length with Text.charLength or Text.octetLength in a domain predicate`
		case "stringLength":
			return `a text of at most ${bound.limit} UTF-16 code units, V8's longest string (needed ${bound.needed})`
		case "stringLengthAtLeast":
			return `a text of at most ${bound.limit} UTF-16 code units, V8's longest string (needed at least ${bound.atLeast})`
		case "tableColumns":
			return `a table of at most ${bound.limit} columns, PostgreSQL's limit; ${bound.table} would have ${bound.needed}`
		case "selectList":
			return `a select list of at most ${bound.limit} entries, PostgreSQL's limit (needed ${bound.needed})`
		case "statementBytes":
			return `a statement of at most ${bound.limit} UTF-8 bytes, PostgreSQL's longest protocol message (needed ${bound.needed})`
		case "folderNameBytes":
			return `a migration folder's name <ordinal>_<name> of at most ${bound.limit} bytes, the file system's NAME_MAX; ${bound.folder} is ${bound.needed}: give a shorter --name`
		case "statementParams":
			return `a statement of at most ${bound.limit} placeholders, what a PostgreSQL Bind message counts (needed ${bound.needed})`
		case "numericDigits":
			return `a numeric value of at most ${bound.limit} integer digits, numeric's limit (this expression's may need ${bound.needed})`
		case "constantCells":
			return `the key space of ${bound.constant} in at most ${bound.limit} cells, what a bigint index counts (needed ${bound.needed}); key it by fewer closed ids, or split it into closed relations of their own`
		case "payloadCodes":
			return `the payload of ${bound.constant} in at most ${bound.limit} codes, what one bigint payload code holds (needed ${bound.needed}); split its payload fields into closed relations of their own`
		case "regexInclusion":
			return `a decision whether every value of ${bound.inner} is a member of ${bound.outer}, which comparing their automata cannot reach within grizzle's text analysis bounds of ${bound.states} DFA states and ${bound.work} NFA-state visits; write the operand's pattern with fewer counted repetitions, or guard the cast with Logic.when(Text.matches(x, <the target's pattern>), (x) => Type.cast(x, <target>), <your value>)`
	}
}

/**
 * What a partial operation needs of its operands beyond their types (scalar/compute/registry.ts Precondition, by
 * kind): a nonzero divisor, a nonnegative radicand, a finite operand, an operand of no fraction digits, a value that
 * fits its target, a domain that
 * holds, a text inside a refinement's language, power's base's sign and its result's range, width_bucket's domain, a
 * parse's lexical form, a regex function's subject within the bytes PostgreSQL's regex engine reads, an instant within
 * PostgreSQL's timestamptz range.
 */
export type ScalarPrecondition =
	| "nonzero"
	| "nonnegative"
	| "finite"
	| "integral"
	| "fits"
	| "domain"
	| "language"
	| "powerDomain"
	| "powerRange"
	| "bucketDomain"
	| "lexical"
	| "bounded"
	| "clock"

/** A precondition of a partial operation: a scalar operation's (ScalarPrecondition), or a closed read's, its key held. */
export type PreconditionKind = ScalarPrecondition | "held"

/**
 * The test a PartialOperation's guard puts in Logic.when over its operand, which fits the operand's type: over a
 * number, Num.nonzero, Num.nonnegative, Num.positive, Num.isFinite, or Num.within between the bounds
 * the operation is defined within, a recursion's state column narrowed by its step's cast among them (`stateWithin`,
 * whose other remedy is a counter a literal bounds); over a text, Text.matches against the target's pattern, its
 * lexical form, the decimal text of a double (float8Text) or a decimal text within numericText's bytes (numericText), or a bound on its UTF-8 bytes at the target's
 * str.bytes bound or a form's, Num.within(Text.octetLength(x), 0, bytes), where octetLength stands; for an operand's
 * fraction digits, which no guard bounds, a value whose type has none, an integer's, numeric(p, 0)'s or a parse into
 * the integer target itself (`integral`);
 * and, where no scalar test proves the precondition of the operand's type (a domain's predicate over a text, a
 * boolean, a uuid or a date), none: a value of the target's own type, a parameter its binding checks or a literal its
 * admission judges.
 * Where a fact precondition's operand is of a domain whose predicate implies the fact but does not declare it, the
 * remedy is no guard but the declaration: the fact added to that domain's `proves`, since a domain's facts are
 * exactly the ones it declares.
 */
export type GuardTest =
	| { readonly kind: "nonzero" }
	| { readonly kind: "nonnegative" }
	| { readonly kind: "positive" }
	| { readonly kind: "isFinite" }
	| { readonly kind: "within"; readonly low: string; readonly high: string }
	| { readonly kind: "chosenWithin" }
	| { readonly kind: "stateWithin"; readonly low: string; readonly high: string }
	| {
			readonly kind: "matches"
			readonly pattern: "target" | "lexicalForm"
			readonly target: string
	  }
	| { readonly kind: "matches"; readonly pattern: "float8Text" }
	| { readonly kind: "matches"; readonly pattern: "numericText" }
	| { readonly kind: "matches"; readonly pattern: "base64Text" }
	| { readonly kind: "octets"; readonly bytes: number }
	| { readonly kind: "integral"; readonly target: string }
	| { readonly kind: "typed" }
	| { readonly kind: "proves"; readonly domain: string }
	| { readonly kind: "has"; readonly relation: string }

/**
 * The Logic.when to write around `operation`, its test `check` over the operand: its branch binds the operand, proved,
 * as `x`, which the operation reads in the operand's place, since only the branch's parameter is proved.
 */
const whenText = (check: string, operation: string): string =>
	`Logic.when(${check}, (x) => …, <your value>), its branch's ${operation} reading x`

/** The guard of a text's language a Text.matches remedy writes over `operand` around `operation`, by its pattern. */
const matchesText = (
	remedy: Extract<GuardTest, { readonly kind: "matches" }>,
	operand: string,
	operation: string
): string => {
	const when = (check: string): string => whenText(check, operation)
	switch (remedy.pattern) {
		case "target":
			return `a text whose type's pattern lies inside ${remedy.target}'s, or ${when(`Text.matches(${operand}, pattern)`)}, pattern the Text.pattern of the source ${remedy.target} is refined by`
		case "lexicalForm":
			return `a text whose type proves ${remedy.target}'s lexical form, str.matches(lexicalForm(${remedy.target})) or a refinement of it, or ${when(`Text.matches(${operand}, lexicalForm(${remedy.target}))`)}`
		case "float8Text":
			return `a text whose type proves a double's decimal text, str.matches(float8Text) or a refinement of it, or ${when(`Text.matches(${operand}, float8Text)`)}`
		case "numericText":
			return `a text whose type proves a decimal text, str.matches(numericText) or a refinement of it, or ${when(`Text.matches(${operand}, numericText)`)}`
		case "base64Text":
			return `a text whose type proves canonical base64, str.matches(base64Text) or a refinement of it, or ${when(`Text.matches(${operand}, base64Text)`)}`
	}
}

/**
 * What a PartialOperation's remedy, its test `remedy` over `operand` around `operation`, states: the declaration to add
 * for a fact `precondition` its domain implies (`proves`), the value to use where no guard stands (`integral`,
 * `typed`), or the guard to write, spelled from the test.
 */
const remedyText = (
	remedy: GuardTest,
	precondition: PreconditionKind,
	operand: string,
	operation: string
): string => {
	const when = (check: string): string => whenText(check, operation)
	switch (remedy.kind) {
		case "proves":
			return `declare it: domain ${remedy.domain}'s predicate implies it, and a domain's facts are the ones it declares: domain("${remedy.domain}", <base>, <predicate>, { proves: [..., "${precondition}"] })`
		case "nonzero":
			return `guard it: ${when(`Num.nonzero(${operand})`)}`
		case "nonnegative":
			return `guard it: ${when(`Num.nonnegative(${operand})`)}`
		case "positive":
			return `guard it: ${when(`Num.positive(${operand})`)}`
		case "isFinite":
			return `guard it: ${when(`Num.isFinite(${operand})`)}`
		case "within":
			return `guard it: ${when(`Num.within(${operand}, ${remedy.low}, ${remedy.high})`)}`
		case "chosenWithin":
			return `guard it: ${when(`Num.within(${operand}, low, high)`)}, at literal bounds low and high within which the operation is defined over every operand`
		case "stateWithin":
			return `guard it: ${when(`Num.within(${operand}, ${remedy.low}, ${remedy.high})`)}, or a counter seeded by literals and bound by a literal the step's filter compares it with`
		case "matches":
			return `guard it: ${matchesText(remedy, operand, operation)}`
		case "octets":
			return `guard it: Logic.when(Num.within(Text.octetLength(${operand}), 0, ${remedy.bytes}), () => ${operation}, <your value>)`
		case "integral":
			return `use a value whose type has no fraction digits (an integer, numeric(p, 0) or an exact integer), or the text ${operand} was parsed from cast into ${remedy.target} itself, Logic.when(Text.matches(text, lexicalForm(${remedy.target})), (t) => Type.cast(t, ${remedy.target}), <your value>) over that text: no guard bounds ${operand}'s fraction digits, and nothing rounds into ${remedy.target}`
		case "typed":
			return `use a value of the target's type, a parameter its binding checks or a literal its admission judges: no scalar test over ${operand}'s type proves the target's domain`
		case "has":
			return `guard it: Logic.whenHolds(${remedy.relation}.has(${operand}), () => <the predicate over ${operation}>, <what holds where the key is absent>) in a predicate, Logic.when(${remedy.relation}.has(${operand}), () => ${operation}, <your value>) in a term, or read it at a key whose every value ${remedy.relation}'s rows hold`
	}
}

const preconditionText = (kind: PreconditionKind, operand: string): string => {
	switch (kind) {
		case "nonzero":
			return `${operand} is never zero`
		case "nonnegative":
			return `${operand} is never negative`
		case "finite":
			return `${operand} is never NaN or an infinity`
		case "integral":
			return `${operand} has no fraction digits, so no cast rounds it`
		case "fits":
			return `${operand} fits its target`
		case "domain":
			return `${operand} satisfies its target's domain`
		case "language":
			return `${operand}'s language lies inside its target's pattern`
		case "powerDomain":
			return `${operand} is never negative, and never zero or raised to no negative power`
		case "powerRange":
			return `power over ${operand} stays inside its result's range`
		case "bucketDomain":
			return `${operand} lies where width_bucket is defined`
		case "lexical":
			return `${operand} is a member of its target's lexical form`
		case "bounded":
			return `${operand} is at most ${regexTextMaxBytes} UTF-8 bytes, the longest text PostgreSQL's regex engine reads`
		case "clock":
			return `${operand} is an instant PostgreSQL's timestamptz holds, in milliseconds since the Unix epoch`
		case "held":
			return `the key ${operand} is one its closed relation holds`
	}
}

/**
 * A relation access a role does not hold, an OutsideRole's: a read of a relation of the role's base the role does not
 * hold (`base` naming the base); a write of a relation outside its insert and write lists; an UPDATE or DELETE of
 * `relation` its grants do not hold, where the role only inserts: `relation` is under its insert list, or owns a family
 * whose open member is, whose recount the program makes (`insert`); a match of `context`, which the role does not declare,
 * so its Db's claims hold no fact of it; a program over the role's base, which is one only for a role holding every
 * relation of it whole; or a lookup of `relation` at the fields `key` its write's borrow statement makes to find the
 * keys it locks (write/borrow/plan.ts lookupIn), which reads every row there, where the role reads `relation` through a
 * query entry or not at all (`lookup`), whose message names the remedy: hold `relation` whole beside any query entry
 * over it.
 */
export type RoleAccess =
	| { readonly kind: "read"; readonly relation: string; readonly base: string }
	| { readonly kind: "write"; readonly relation: string }
	| {
			readonly kind: "insert"
			readonly relation: string
			readonly operation: "UPDATE" | "DELETE"
	  }
	| { readonly kind: "context"; readonly context: string; readonly declared: ReadonlyArray<string> }
	| { readonly kind: "wholeBase"; readonly base: string }
	| {
			readonly kind: "lookup"
			readonly relation: string
			readonly key: NonEmptyReadonlyArray<string>
	  }

const accessText = (role: string, access: RoleAccess): string => {
	switch (access.kind) {
		case "read":
			return `a relation role ${role} holds; ${access.relation} is a relation of its base ${access.base} outside it`
		case "write":
			return `a write in role ${role}'s insert or write list; ${access.relation} is outside both`
		case "insert":
			return `an insert alone where role ${role} holds no ${access.operation} on ${access.relation}, which it only inserts into or owns a family it only inserts into; the program ${access.operation === "DELETE" ? "deletes from" : "updates"} ${access.relation}`
		case "context":
			return `a context role ${role} declares, whose facts its Db's claims hold (${access.declared.length === 0 ? "it declares none" : access.declared.join(", ")}); ${access.context} is none of them`
		case "wholeBase":
			return `a program over a level of role ${role}; its base ${access.base} is one only for a role holding every relation of it whole, and ${role} does not`
		case "lookup":
			return `a lookup of every row a borrow statement of role ${role} can make: of a relation it holds whole; the write's borrow statement looks up ${access.relation} at (${access.key.join(", ")}) to find the keys it locks, and ${role} does not hold ${access.relation} whole: hold ${access.relation} whole in role ${role}, beside any query entry over it`
	}
}

/**
 * A name declared twice differently, a DuplicateIdentity's, with where the earlier declaration is: a relation, a
 * declared function, a domain, a variant, a context matched with another descriptor, or a scope name two calls to v
 * give in one rule, which no type tells apart.
 */
export type Duplicate =
	| { readonly kind: "relation"; readonly name: string; readonly earlier: SourceLoc }
	| { readonly kind: "function"; readonly name: string; readonly earlier: SourceLoc }
	| { readonly kind: "scope"; readonly name: string; readonly earlier: SourceLoc }
	| { readonly kind: "domain"; readonly name: string; readonly earlier: SourceLoc }
	| { readonly kind: "variant"; readonly name: string; readonly earlier: SourceLoc }
	| { readonly kind: "context"; readonly name: string; readonly earlier: SourceLoc }

const duplicateText = (duplicate: Duplicate): string => {
	switch (duplicate.kind) {
		case "relation":
			return `one declaration per relation name; ${duplicate.name} is also declared differently at ${formatLoc(duplicate.earlier)}`
		case "function":
			return `one declaration per function name; function ${duplicate.name} is also declared differently at ${formatLoc(duplicate.earlier)}`
		case "scope":
			return `one scope per name in a rule; scope ${JSON.stringify(duplicate.name)} is also minted at ${formatLoc(duplicate.earlier)}, so give each v call of the rule its own name`
		case "domain":
			return `one descriptor per domain name; domain ${duplicate.name} is also declared differently at ${formatLoc(duplicate.earlier)}`
		case "variant":
			return `one declaration per variant name; variant ${duplicate.name} is also declared differently at ${formatLoc(duplicate.earlier)}`
		case "context":
			return `one descriptor per context name; context ${duplicate.name} is also matched differently at ${formatLoc(duplicate.earlier)}`
	}
}

/**
 * A side of a law as a key refusal names it: its relation, the rows it reads, `every` row or those its selection
 * `selected`, and its terms, a field by its name and pred of one as `pred(field)`.
 */
export interface SideSubject {
	readonly relation: string
	readonly rows: "every" | "selected"
	readonly terms: NonEmptyReadonlyArray<string>
}

/** A family as a key refusal names it: a tree by its member, a family by its order and its slots, fin(owner, count). */
export type FamilySubject =
	| { readonly kind: "tree"; readonly member: string }
	| { readonly kind: "family"; readonly order: "ordered" | "counted"; readonly id: FamilyName }

/**
 * A fold's accumulator a family axis carries, as its UNIQUE's refusal names it: the step's `before` or `after` value,
 * the column that holds it, and its fold, by its monoid and the owner field it ends in.
 */
export interface CarriedSubject {
	readonly side: "before" | "after"
	readonly accumulator: string
	readonly monoid: string
	readonly owner: string
	readonly end: string
}

/**
 * An index the law model plans (laws/model/plan.ts), by what it serves, `relation` the relation it is on:
 * - `key`: the UNIQUE or WITHOUT OVERLAPS of a key over a side, a stored derived relation's or a selection's;
 * - `containmentUnique`: the UNIQUE of the target of the containment of `from` in `to` the containment references;
 * - `containmentIndex`: the index over the columns that containment references from;
 * - `coverageIndex`: the GiST index over the columns the coverage of `from` in `to` references from;
 * - `numbering`: the UNIQUE a family numbers its members by;
 * - `holdingUnique`: the UNIQUE of the owner a family's members name an owner of a member by;
 * - `holdingIndex`: the index over the group a family's members name an owner of a member by;
 * - `axisUnique`: the UNIQUE of an axis's target, `axis` the family's axis, with the accumulators it carries;
 * - `axisIndex`: the index over the columns the axis references its target's key from.
 */
export type LawIndexSubject =
	| { readonly kind: "key"; readonly side: SideSubject }
	| {
			readonly kind: "containmentUnique" | "containmentIndex" | "coverageIndex"
			readonly relation: string
			readonly from: SideSubject
			readonly to: SideSubject
	  }
	| {
			readonly kind: "numbering" | "holdingUnique" | "holdingIndex"
			readonly relation: string
			readonly family: FamilySubject
	  }
	| {
			readonly kind: "axisUnique"
			readonly relation: string
			readonly axis: string
			readonly family: FamilySubject
			readonly carried: ReadonlyArray<CarriedSubject>
	  }
	| {
			readonly kind: "axisIndex"
			readonly relation: string
			readonly axis: string
			readonly family: FamilySubject
	  }

/**
 * A fold whose running value a refusal names: its monoid, its step, one per member or a member's `field` of
 * `relation`, and the owner field it ends in.
 */
export interface FoldSubject {
	readonly monoid: string
	readonly step:
		| { readonly kind: "one" }
		| { readonly kind: "value"; readonly relation: string; readonly field: string }
	readonly owner: string
	readonly end: string
}

/**
 * An index request the index engine refused before it planned an index (physical/indexes/engine.ts
 * refusedUndigested): a workload's access request, over the rows of `rows`, for its use; or a law's maintenance
 * request, for its use and why it is asked, a rule's law or a stored derived relation's enforcement.
 */
export type RequestSubject =
	| {
			readonly role: "access"
			readonly relation: string
			readonly columns: ReadonlyArray<string>
			readonly rows:
				| { readonly kind: "every" }
				| { readonly kind: "partial"; readonly predicate: string }
			readonly use: string
	  }
	| {
			readonly role: "lawMaintenance"
			readonly relation: string
			readonly columns: ReadonlyArray<string>
			readonly use: string
			readonly justification:
				| { readonly kind: "law"; readonly law: LawId }
				| { readonly kind: "enforcement"; readonly of: string }
	  }

/**
 * A key or index with no representable index entry, where the compile met it, `at`: one of the keys an
 * UnrepresentableKey refusal names, each arm a producer's subject beside the faults that producer meets. Each check
 * that judges an index entry records one where the entry does not fit (core/canonical.ts KeyLedger):
 * - `declaredKey`: ownership's of a declared key of `relation` over `key` (schema/own.ts ownKey);
 * - `textBeside`: keyTextBytes's of a text beside its fields, `key` (public/text.ts);
 * - `lawIndex`: the law model's of an index it plans, `index`, over `key` (laws/model/plan.ts);
 * - `fold`: the law model's of a fold whose running value rides its family's axes (laws/model/plan.ts);
 * - `createdIndex`: the index engine's of an index it creates for a request of `role` on `relation` over `key`
 *   (physical/indexes/engine.ts createIndex);
 * - `undigestedRequest`: the index engine's of a request that binds a text of no byte bound by equality and no digest
 *   of it (physical/indexes/engine.ts refusedUndigested);
 * - `setUnique`: the installation's of a UNIQUE of `relation` over `key`, over a set its roster's codes size
 *   (physical/ddl/tables.ts setUniqueBound).
 */
export type KeyRefusal =
	| {
			readonly kind: "declaredKey"
			readonly at: SourceLoc
			readonly relation: string
			readonly key: NonEmptyReadonlyArray<string>
			readonly fault: DeclaredKeyFault
	  }
	| {
			readonly kind: "textBeside"
			readonly at: SourceLoc
			readonly key: ReadonlyArray<string>
			readonly fault: KeyFault
	  }
	| {
			readonly kind: "lawIndex"
			readonly at: SourceLoc
			readonly index: LawIndexSubject
			readonly key: NonEmptyReadonlyArray<string>
			readonly fault: LawIndexFault
	  }
	| {
			readonly kind: "fold"
			readonly at: SourceLoc
			readonly fold: FoldSubject
			readonly fault: FoldFault
	  }
	| {
			readonly kind: "createdIndex"
			readonly at: SourceLoc
			readonly role: "access" | "lawMaintenance"
			readonly relation: string
			readonly key: ReadonlyArray<string>
			readonly fault: LookupFault
	  }
	| {
			readonly kind: "undigestedRequest"
			readonly at: SourceLoc
			readonly request: RequestSubject
			readonly fault: DigestFault
	  }
	| {
			readonly kind: "setUnique"
			readonly at: SourceLoc
			readonly relation: string
			readonly key: NonEmptyReadonlyArray<string>
			readonly fault: BtreeFault
	  }

/** The refusal naming every key of `keys`, in the order the compile met them. */
export const unrepresentableKeys = (keys: NonEmptyReadonlyArray<KeyRefusal>): CompileError =>
	new CompileError({ _tag: "UnrepresentableKey", keys })

/** A side's words: its relation, `selected` where its selection selects, and its terms. */
export const sideSubjectText = (side: SideSubject): string =>
	`${side.rows === "selected" ? "selected " : ""}${side.relation}(${side.terms.join(", ")})`

/** A family's words: the tree of its member, or the family of its order and slots, fin(owner, count). */
export const familySubjectText = (family: FamilySubject): string =>
	family.kind === "tree"
		? `the tree of ${family.member}`
		: `the ${family.order} family fin(${family.id.owner}, ${family.id.count})`

/** The accumulators an axis's UNIQUE carries, as the tail of its name: none where it carries none. */
const carriedText = (carried: ReadonlyArray<CarriedSubject>): string =>
	carried
		.map(
			(c, i) =>
				`${i === 0 ? ", which carries" : " and"} the ${c.side} accumulator ${c.accumulator} of the ${c.monoid} fold into ${c.owner}.${c.end}`
		)
		.join("")

/** A planned index's name in a refusal. */
export const lawIndexSubjectText = (index: LawIndexSubject): string => {
	switch (index.kind) {
		case "key":
			return `key ${sideSubjectText(index.side)}`
		case "containmentUnique":
			return `the UNIQUE of ${index.relation} the containment of ${sideSubjectText(index.from)} in ${sideSubjectText(index.to)} references`
		case "containmentIndex":
			return `the index of ${index.relation} over the columns the containment of ${sideSubjectText(index.from)} in ${sideSubjectText(index.to)} references from`
		case "coverageIndex":
			return `the index of ${index.relation} over the columns the coverage of ${sideSubjectText(index.from)} in ${sideSubjectText(index.to)} references from`
		case "numbering":
			return `the UNIQUE of ${index.relation} that ${familySubjectText(index.family)} numbers its members by`
		case "holdingUnique":
			return `the UNIQUE of ${index.relation} that ${familySubjectText(index.family)}'s members name an owner of a member by`
		case "holdingIndex":
			return `the index of ${index.relation} over the group its members name an owner of a member of ${familySubjectText(index.family)} by`
		case "axisUnique":
			return `the UNIQUE of ${index.relation} the ${index.axis} axis of ${familySubjectText(index.family)} references${carriedText(index.carried)}`
		case "axisIndex":
			return `the index of ${index.relation} over the columns the ${index.axis} axis of ${familySubjectText(index.family)} references its target's key from`
	}
}

/** A fold's name in a refusal: its monoid, the member field it steps, where it steps one, and the end it folds into. */
const foldSubjectText = (fold: FoldSubject): string =>
	`the ${fold.monoid} fold ${fold.step.kind === "value" ? `of ${fold.step.relation}.${fold.step.field} ` : ""}into ${fold.owner}.${fold.end}`

/** A refused request's name: its role, relation, columns, rows and use, and why it is asked. */
const requestSubjectText = (r: RequestSubject): string => {
	const head = `${r.role} index request on ${r.relation}(${r.columns.join(", ")})`
	switch (r.role) {
		case "access":
			return `${head}${r.rows.kind === "partial" ? ` where ${r.rows.predicate}` : ""} for ${r.use} (the workload's access)`
		case "lawMaintenance":
			return `${head} for ${r.use} (${r.justification.kind === "law" ? `law ${r.justification.law}` : `enforcement derived relation ${r.justification.of}`})`
	}
}

/** A key's sentence after its location: its subject's name, then its fault's text. */
const keyRefusalText = (key: KeyRefusal): string => {
	switch (key.kind) {
		case "declaredKey":
			return keyFaultText(`key (${key.key.join(", ")}) of ${key.relation}`, key.fault)
		case "textBeside":
			return keyFaultText("a key of a text beside the fields", key.fault)
		case "lawIndex":
			return keyFaultText(lawIndexSubjectText(key.index), key.fault)
		case "fold":
			return foldFaultText(foldSubjectText(key.fold), key.fault)
		case "createdIndex":
			return keyFaultText(`${key.role} index (${key.key.join(", ")}) of ${key.relation}`, key.fault)
		case "undigestedRequest":
			return keyFaultText(requestSubjectText(key.request), key.fault)
		case "setUnique":
			return keyFaultText(
				`the UNIQUE (${key.key.join(", ")}) of ${key.relation}, over a set its roster's codes size`,
				key.fault
			)
	}
}

/**
 * The rule a law of a level breaks where it reaches a relation of a level below it (LevelRefused), each with its fix:
 *
 * - `decides`: a key, mutable, race, series, a family, a tree or a fold decides how the relation's writes are written
 *   (an insertion's arbiter, a put's displacement, a fill) and how the lower level's own containments into it lower,
 *   which a write compiled below must know: state it at the relation's level.
 * - `changing`: a containment from a lower relation into a target some write changes, mutable or in a unit, whose
 *   triggers' witness, or whose foreign key check of a replaced row, the inserting write below must borrow: state it
 *   at the level of the lower relation, or into a target no write changes.
 * - `terms`: a lower side read by a pred or a range term, or a target no key holds, which no foreign key is: read the
 *   lower side by its fields into a declared key, or state the law as a rule over a query.
 */
export type LevelReach = "decides" | "changing" | "terms"

/** A LevelReach's rule and fix, for `relation` of the level `below`. */
const levelReachText = (reach: LevelReach, relation: string, below: string): string => {
	switch (reach) {
		case "decides":
			return `the statement decides how ${relation} is written; state it at ${below}`
		case "changing":
			return `a write of ${relation} compiled over ${below} would have to borrow rows the law reads, which change; state the law at ${below}, or into a target no write changes`
		case "terms":
			return `a lower side is read by its fields of no range, selected or not, into a declared key, which its foreign key is; read it so, or state the law as a rule over a query`
	}
}

/**
 * The constructs by which a value over one level reads another level (RootsApart, CrossInstallation), the roster every
 * such refusal names one of: a level's bases (`base`), a rule's match or negation of a query (`match`), an attachment's
 * child (`attachment`), a relation parameter's binding (`binding`), a call's rows arguments (`rows`), a ChangeSet's
 * member or read-back (`member`), ChangeSet.union and sequence (`union`), ChangeSet.over (`over`), a program served or
 * compiled against a schema or a role (`workload`), a derived relation's definition (`derived`) and a login's roles
 * (`login`), each of which reads levels of one root, and of one installation, alone.
 */
export const crossings = [
	"base",
	"match",
	"attachment",
	"binding",
	"rows",
	"member",
	"union",
	"over",
	"workload",
	"derived",
	"login"
] as const
export type Crossing = (typeof crossings)[number]

/**
 * What a refused read across installations reads (CrossInstallation): a level of the installation of key
 * `installation`, through the construct `by`.
 */
export interface InstallationRead {
	readonly kind: "installation"
	readonly installation: InstallationKey
	readonly by: Crossing
}

/**
 * What a declared function's body reaches past its text (BodyReach): a schema it qualifies a name by, `schema`, which is
 * not pg_catalog and no name the body binds; or a spelling, `by`, by which it runs SQL its text does not state
 * (EXECUTE, DO, CREATE) or moves the search_path its unqualified names resolve by (search_path, UESCAPE).
 */
export type BodyReached =
	| { readonly kind: "schema"; readonly schema: string }
	| { readonly kind: "dynamic"; readonly by: UnstatedSpelling }

/**
 * A spelling by which a declared function's body runs SQL its own text does not state (EXECUTE, DO, CREATE) or resolves
 * names its pinned search_path does not (search_path, UESCAPE): schema/function-own.ts unstatedSql.
 */
export const unstatedSpellings = ["EXECUTE", "DO", "CREATE", "search_path", "UESCAPE"] as const
export type UnstatedSpelling = (typeof unstatedSpellings)[number]

/** A Crossing as its sentence names it, of the level it reads. */
const crossingReadText = (by: Crossing): string => {
	switch (by) {
		case "base":
			return "a level over bases of both"
		case "match":
			return "a rule matching or negating a query over a level of it"
		case "attachment":
			return "an attachment whose child is a query over a level of it"
		case "binding":
			return "a relation parameter bound to a query over a level of it"
		case "rows":
			return "a call whose rows arguments are queries over levels of both"
		case "member":
			return "a ChangeSet member or read-back reading a query over a level of it"
		case "union":
			return "a ChangeSet combining ChangeSets over levels of both"
		case "over":
			return "ChangeSet.over taking a ChangeSet over a level of it"
		case "workload":
			return "serving or compiling a program written over a level of it"
		case "derived":
			return "a derived relation whose definition is a query over a level of it"
		case "login":
			return "a login holding a role over a level of it"
	}
}

/**
 * The kinds of object the crossing to installation keys carries by name (CrossingRecreates): a schema, a table, a
 * sequence, a view or a role, each of which PostgreSQL renames in place, keeping its OID and everything held by it.
 */
export const crossingObjects = ["schema", "table", "sequence", "view", "role"] as const
export type CrossingObject = (typeof crossingObjects)[number]

/**
 * Why a crossing would drop an installed object it carries by name (CrossingRecreates): `recreated`, the migration
 * creates an object of its kind and name again, which a rename in place carries instead; or `retired`, the target holds
 * no object to carry it to, a state table this grizzle no longer installs, whose rows no migration may drop unseen; or
 * `untyped`, a stored derived relation's table a format before typed stored columns made by CREATE TABLE AS, a column of
 * which the target types otherwise (a domain, a typmod, a collation), which PostgreSQL retypes under no view over it.
 */
export type CrossingArm = "recreated" | "retired" | "untyped"

/** What renaming an object of the kind `object` keeps, which dropping and creating it would lose. */
const crossingKeeps = (object: CrossingObject): string => {
	switch (object) {
		case "schema":
			return "its OID, every object in it and every grant on it"
		case "table":
			return "its OID, its rows, its constraints, its indexes, its owned sequences, its grants and every view over it"
		case "sequence":
			return "its OID, its value, its owner column and its grants"
		case "view":
			return "its OID, its grants and every view over it"
		case "role":
			return "its OID, its memberships, its grants, the objects it owns and its password"
	}
}

/** A refused read across installations, as its sentence states it (CrossInstallation). */
const crossText = (installation: InstallationKey, read: InstallationRead): string =>
	`installation ${installation} reads installation ${read.installation} by ${crossingReadText(read.by)}: an installation reads no relation, view or program of another, whatever their levels are named or hold`

/** A value over levels of two roots, as its sentence states it (RootsApart). */
const rootsApartText = (reader: string, read: string, by: Crossing): string =>
	`a value over a level of the root ${reader} reads a level of ${reader === read ? `another root named ${read}, of other content` : `the root ${read}`} by ${crossingReadText(by)}: every level a value is over stands over one root, and a root is one installation's`

/** A body's reach past its text, as its sentence states it (BodyReach). */
const bodyReachText = (fn: string, reached: BodyReached): string => {
	switch (reached.kind) {
		case "schema":
			return `the body of function ${fn} qualifies a name by ${reached.schema}, which is neither pg_catalog nor a name the body binds: a body qualifies a name by pg_catalog or a name it binds (an argument, an alias after AS, a loop variable, a label or a declared variable) alone, and reaches its own installation's objects unqualified, since every schema an installation installs leads with its key`
		case "dynamic":
			return `the body of function ${fn} spells ${reached.by}, by which it runs SQL its text does not state or resolves names its pinned search_path does not: a body states its SQL in its own text, under its own search_path`
	}
}

/**
 * Why a compilation refused, as plain data: each variant carries where it refused (`at`, a location in the user's
 * description or program; a path inside the artifact for MalformedArtifact and ArtifactFormat) and exactly the facts it
 * states, and renders its own sentence (compileReasonText).
 *
 * - `Refused`: the user's schema or program value breaks a rule the types name too, `refusal`, the message of the one
 *   vocabulary (core/refusals.ts) the type's Refusal names, verbatim; `at` locates what it names.
 * - `MalformedDescription`: the user's schema or program value is malformed: `what` is the rule it breaks, with the
 *   facts it names (core/causes.ts Malformation).
 * - `MalformedArtifact`: what grizzle reads back (Artifact) is malformed at `at`: `what` is the rule it breaks.
 * - `ArtifactFormat`: a file grizzle reads back, a committed snapshot, a migration's meta.json or a served file
 *   (core/format.ts FormattedFile), records another format than this grizzle's, `expected`, or none: `recorded`, what
 *   it records, refused at its format member before anything else of it is read, its fix the file's own
 *   (core/format.ts formatRefusal).
 * - `UnsupportedOperation`: a capability the compiler does not have, `capability`. A new diagnostic for a missing
 *   capability is one; no variant is added for it.
 * - `UnsupportedLawFamily`: a law of a family the compiler does not lower, `capability`.
 * - `UnrepresentableKey`: every key and index the compile met with no representable index entry (KeyRefusal), in the
 *   order it met them, located at the first: a compile goes on past each such key (core/canonical.ts KeyLedger), so one
 *   refusal names them all.
 * - `FoldOverProjection`: an aggregate, `aggregate` as its author wrote it (the head's first, where it holds several),
 *   whose rule matches `source` without binding every field of one of its keys, so it would read a projection of its
 *   facts; `key` is the key to bind.
 * - `QueriedOwnerAppend`: a write at `at` of the owner of `family` from a query, its `op` an insert or a put, which may
 *   insert an owner of `family`, in a ChangeSet that appends `member` to that family.
 * - `UnstatedKey`: a put or a delete, `op`, of `relation`, whose `key` holds the fields `unstated`, which grizzle writes
 *   and no fact states (UnstatedKeyOf): its primary key, which names no row then, or a declared key a put's same-key
 *   check compares.
 * - `MissingDiscriminant`: a union whose arms of different headings no literal discriminant tells apart
 *   (DiscriminantFault).
 * - `AttachedParentUnbound`: the attachment `attachment` whose child reads none of its parent's columns, `parent`, so
 *   it is the same child under every parent row.
 * - `AttachedPage`: a page over a query an attachment reads, its parent variable `variable` correlating it to a parent.
 * - `DescribedHeadingMismatch`: a ChangeSet member query whose result is not its relation's heading (HeadingMismatch).
 * - `DomainLiteral`: a literal of the type `type` (a type label) that its regex refinement or its domain, `by`, refuses.
 * - `DuplicateIdentity`: a name declared twice differently (Duplicate), with the earlier declaration's location.
 * - `OutsideRole`: a program over `role` makes an access the role does not hold (RoleAccess).
 * - `IdentifierCollision`: two declarations whose `what` names, `declaration` and `otherDeclaration`, both convert to
 *   the identifier `identifier`; the one refused is `at`, the other `other`.
 * - `IdentifierTooLong`: a declaration, `declaration` (its kind and name), whose identifier, `identifier`, takes
 *   `bytes` bytes, past PostgreSQL's `limit` (core/identity.ts maxIdentifierBytes), which PostgreSQL would cut short:
 *   a declared name's conversion, refused where the name is written (admitDeclaredName) and where it is declared, or a
 *   login's or role's PostgreSQL role, `<key>__<name>` (fitted), under the installation's role prefix where it
 *   has one (roleInSpace).
 * - `DecodedColumnTooLong`: a closed-id field `field` of the relation `relation`, whose conversion, `conversion`, takes
 *   `bytes` bytes, past `limit`, PostgreSQL's maxIdentifierBytes less `_name`: its decoded column, `<field>_name`, which
 *   each role view shows beside the code, would pass PostgreSQL's identifier. Refused where the relation is built.
 * - `DigestCollision`: two distinct objects, `display` and `otherDisplay`, whose hashed names share the stem and the
 *   digest of `identifier` (core/identity.ts digestChars): two of one installation (censusOf), or a migration's
 *   temporary and an object standing while it runs or another temporary (TemporaryCensus); renaming a declaration
 *   either is built from gives it another.
 * - `ResourceBound`: a bound crossed (CompileBound).
 * - `PartialOperation`: an operation defined only where its precondition holds, which neither the operands' facts and
 *   bounds nor a Logic.cond around it proves: `operation` names it, `operand` the operand the precondition reads, and
 *   `guard` the remedy, its test over the operand by the operand's type (GuardTest): the Logic.when to write, whose
 *   other branch is the caller's value for the undefined case, or the fact its domain's predicate implies and its
 *   `proves` leaves out.
 * - `RecursionRefused`: recursion admission refused (check/recursion), for `cause`.
 * - `DerivedRefused`: derived analysis refused a derived relation (analysis/derived), for `cause`.
 * - `ForeignLevel`: a rule over `over`, a schema or a role, matches a query or a bound import of one written over
 *   `written`, which is none of `over`'s levels: a query reads what its own schema declares, so a rule reads a query only
 *   over a level of its schema, whatever relations the two share.
 * - `CrossInstallation`: a login, role, workload or program of the installation of key `installation` is over a level
 *   of another installation's root value (InstallationRead), judged where a configuration keys its installations: an
 *   installation is its key, never its levels' names, and grizzle v1 reads no relation, view or program across
 *   installations.
 * - `RootsApart`: a value over a level of the root `reader` reads a level of another root, `read`, of another name or of
 *   the same name and other content, by `by` (Crossing): every level a value is over stands over one root, judged where
 *   the value is built, before any key names an installation.
 * - `BodyReach`: the body of the declared function `fn` reaches past its own text (BodyReached): a schema it qualifies a
 *   name by, or SQL it runs that its text does not state.
 * - `CrossingRecreates`: the crossing that carries an installation to installation keys would drop the installed
 *   `object` `name`, by its `arm` (CrossingArm): `recreated`, created again where PostgreSQL renames it in place,
 *   keeping its OID and what it holds (CrossingObject), so the crossing renames, never recreates; or `retired`, state
 *   the target holds nowhere, dropped only where a declaration names it (`--drop !<schema>.<table>`) and it holds no
 *   row, never unseen.
 * - `LevelRefused`: `statement`, stated at the level `level`, reaches `relation`, a relation of the level `below` under
 *   it, in a way a write compiled over `below` would have to know, by the rule `reach` (LevelReach): a process over a
 *   lower level holds none of the levels above it, so a law above reaches its relations only where every write of them
 *   meets the law by an object PostgreSQL runs on their tables, as one above it (schema/own.ts checkLevels).
 * - `FragmentRefused`: `statement`, a statement of a schema that lists the fragment `fragment` and none of the
 *   fragment's own, decides how `relation`, a relation of the fragment, is written: a key, mutable, race, a unit or a
 *   series, a family, a tree or a fold over it. A program over a fragment is compiled in every schema that lists it and means
 *   there what it means over the fragment, so only the fragment states how its relations are written, and a schema that
 *   lists it may add over them only what refuses: a containment, a row check, a rule over a query.
 * - `RoleRefused`, `LoginRefused`, `ContextRefused`: a role, a login or a context breaks the rule `rule`.
 * - `ScopeRefused`: the scope of role `role` breaks the rule `rule` (ScopeRule).
 * - `GeneratedRefused`: generated field `field` of `relation` breaks the rule `rule`.
 * - `UnfillableField`: the column `field` of `relation`, which grizzle fills by the law `law`, reads the column
 *   `source` along the `axis` of `family`, which its row fills only after it, for `later` (FilledLater), so no write
 *   fills it, or, the source stamped or fixed to a claim, no write that stamps it or writes its row through that entry.
 * - `UnwritableRelation`: no write fills `relation`'s rows, or no delete removes them whole, for `cause`
 *   (UnwritableCause).
 * - `InstantRefused`: instant field `field` of `relation` breaks the rule `rule` (InstantRule): as the schema declares
 *   it, a clock outside its primary key, or as a ChangeSet writes it.
 * - `PlaceRefused`: place field `field` of `relation` breaks the rule `rule` (PlaceRule): as the schema declares it,
 *   outside the end of its primary key or ordered by no key, or as a ChangeSet writes it.
 * - `CascadedCopyAppend`: a write at `at` of `member`, an `op`, edits `family`, whose copy `copy` reads its owner's
 *   `through`, which the owner copies from `changed`, a relation the same stratum puts from a query: grizzle never sees
 *   the query's rows, so it cannot draw the copy the put's change reaches the owner with.
 * - `StaleDerivedRead`: a write at `at` of `member`, an `op`, changes `changed` on rows already stored, by a put of its
 *   relation or by an edit of a family it owns or is a member of, and the cascade carries the change on into `copies`,
 *   in order; the value `reader`, which a family draws from the last of them, reads it, and grizzle cannot draw it
 *   again by refilling the family (analysis/theory/refill.ts) for `cause` (StaleCause). Of a put from a query whose
 *   cascade reaches rows a refill rewrites (`queryCascade`), `reader` is the value of the refill that rewrites them,
 *   which need not read the change.
 * - `UnorderableStratum`: a stratum's writes `cycle`, each of which an immediate key or foreign key between them must
 *   run before the next, and the last before the first (write/frontend/schedule.ts), so no order of the stratum's
 *   statements keeps every key at every statement: an action's insert, put or delete, or a family statement's: an
 *   additions' insert of its member's rows, or its count of an owner's where it appends none, or a removals' delete.
 * - `ReadBackCrossesStatements`: the ChangeSet's read-back `read` reads `delta`, a side of a relation's delta no one
 *   statement of the write makes whole, for `crossing` (ReadBackCrossing): two statements make it, or a statement of
 *   another stratum makes the side it nets against, so it is the rows of no statement, which a read-back reads inside
 *   that statement or carries to the end of the write (write/schedule/plan.ts placeReadBacks).
 * - `UndeclaredDrop`: a migration drops `dropped`, which the previous installation holds and the schema no longer
 *   declares, and no declaration of the draft (`--rename`, `--drop`) names it.
 * - `Misdeclared`: a declaration of the draft names what the previous snapshot and the target do not bear out, as
 *   `misdeclared` says (Misdeclaration): the converse of UndeclaredDrop, each declaration standing for exactly the
 *   change it names.
 * - `BorrowRefused`: every change member of `refused` (core/certificate.ts RefusedMember), in login, role and member
 *   order, has sites the borrow rules do not prove (analysis/isolation/borrows.ts memberBorrows), each of its `faults`'
 *   (BorrowFault): every write runs READ COMMITTED, so a site no borrow holds is a race another call can win, and
 *   generate serves no such member. One refusal names them all, so one run of generate reports every member to fix.
 * - `UnrankedLock`: a write compiled beside the installation's served writes, a test's ChangeSet, borrows `lock`, which
 *   the installation's lock order ranks not at all (core/certificate.ts LockOrder), so no rank of it keeps every call's
 *   locks in one order: serve the ChangeSet from a workload of the login and run grizzle generate.
 * - `LockOrderCycle`: the borrows of the installation's change members need their locks in an order that cycles
 *   (core/certificate.ts LockOrder, analysis/isolation/borrows.ts lockOrder), each edge `cycle`'s as the first member
 *   that needs it states it, so two calls could each wait on a lock the other holds.
 * - `UninstalledDomain`: a statement at `at` casts a value to `domain` (UninstalledType), a domain the installation it is
 *   compiled for installs none of: a statement is served only over the domains its installation holds, so a value cast
 *   to another is refused where it is compiled, never by PostgreSQL where it runs.
 * - `UninstalledFunction`: a statement at `at` calls `fn`, a function of grizzle's library (core/library.ts LibraryFn)
 *   the installation it is compiled for installs none of, since none of its artifacts and no program of its served
 *   workload calls it (physical/install/plan.ts artifactObjects, ServedTypes `library`): a statement is served only
 *   over the functions its installation holds, so a call of another is refused where it is compiled, never by
 *   PostgreSQL where it runs (42883).
 * - `UninstalledIndex`: a statement at `at` reads through an index serving `request`, a request on `relation`
 *   (physical/indexes/coverage.ts landingIn, `why` none serves it, UnservedWhy) that the installation it is compiled for, as its snapshot.json records it, holds
 *   none of, since no program of the installation's served workload read so when it was planned: a statement is served
 *   only through the indexes its installation holds, so a read through another is refused where it is compiled, never
 *   planned by PostgreSQL around an index it lacks.
 */
export type CompileReason =
	| { readonly _tag: "Refused"; readonly at: SourceLoc; readonly refusal: Refused }
	| { readonly _tag: "MalformedDescription"; readonly at: SourceLoc; readonly what: Malformation }
	| {
			readonly _tag: "MalformedArtifact"
			readonly artifact: Artifact
			readonly at: Path
			readonly what: string
	  }
	| {
			readonly _tag: "ArtifactFormat"
			readonly artifact: FormattedFile
			readonly at: Path
			readonly recorded: RecordedFormat
			readonly expected: string
	  }
	| {
			readonly _tag: "UnsupportedOperation"
			readonly at: SourceLoc
			readonly capability: UnsupportedCapability
	  }
	| { readonly _tag: "UndeclaredDrop"; readonly at: SourceLoc; readonly dropped: Named }
	| { readonly _tag: "Misdeclared"; readonly at: SourceLoc; readonly misdeclared: Misdeclaration }
	| {
			readonly _tag: "UnsupportedLawFamily"
			readonly at: SourceLoc
			readonly capability: LawCapability
	  }
	| { readonly _tag: "UnrepresentableKey"; readonly keys: NonEmptyReadonlyArray<KeyRefusal> }
	| {
			readonly _tag: "FoldOverProjection"
			readonly at: SourceLoc
			readonly aggregate: "count" | "sum" | "mean" | "min" | "max"
			readonly source: string
			readonly key: ReadonlyArray<string>
	  }
	| ({
			readonly _tag: "UnstatedKey"
			readonly at: SourceLoc
			readonly relation: string
			readonly unstated: ReadonlyArray<string>
	  } & UnstatedKeyOf)
	| {
			readonly _tag: "QueriedOwnerAppend"
			readonly at: SourceLoc
			readonly op: "insert" | "put"
			readonly family: FamilyName
			readonly member: string
	  }
	| {
			readonly _tag: "MissingDiscriminant"
			readonly at: SourceLoc
			readonly discriminant: DiscriminantFault
	  }
	| {
			readonly _tag: "AttachedParentUnbound"
			readonly at: SourceLoc
			readonly attachment: string
			readonly parent: NonEmptyReadonlyArray<string>
	  }
	| { readonly _tag: "AttachedPage"; readonly at: SourceLoc; readonly variable: string }
	| {
			readonly _tag: "DescribedHeadingMismatch"
			readonly at: SourceLoc
			readonly mismatch: HeadingMismatch
	  }
	| {
			readonly _tag: "DomainLiteral"
			readonly at: SourceLoc
			readonly type: string
			readonly by: "refinement" | "domain"
	  }
	| { readonly _tag: "DuplicateIdentity"; readonly at: SourceLoc; readonly duplicate: Duplicate }
	| {
			readonly _tag: "OutsideRole"
			readonly at: SourceLoc
			readonly role: string
			readonly access: RoleAccess
	  }
	| {
			readonly _tag: "IdentifierCollision"
			readonly at: SourceLoc
			readonly other: SourceLoc
			readonly identifier: string
			readonly what: string
			readonly declaration: string
			readonly otherDeclaration: string
	  }
	| {
			readonly _tag: "IdentifierTooLong"
			readonly at: SourceLoc
			readonly declaration: string
			readonly identifier: string
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly _tag: "DecodedColumnTooLong"
			readonly at: SourceLoc
			readonly relation: string
			readonly field: string
			readonly conversion: string
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly _tag: "DigestCollision"
			readonly at: SourceLoc
			readonly identifier: string
			readonly display: string
			readonly otherDisplay: string
	  }
	| { readonly _tag: "ResourceBound"; readonly at: SourceLoc; readonly bound: CompileBound }
	| {
			readonly _tag: "PartialOperation"
			readonly at: SourceLoc
			readonly operation: string
			readonly precondition: PreconditionKind
			readonly operand: string
			readonly guard: GuardTest
	  }
	| { readonly _tag: "RecursionRefused"; readonly at: SourceLoc; readonly cause: RecursionRefusal }
	| { readonly _tag: "DerivedRefused"; readonly at: SourceLoc; readonly cause: DerivedRefusal }
	| {
			readonly _tag: "ForeignLevel"
			readonly at: SourceLoc
			readonly written: string
			readonly over: string
	  }
	| {
			readonly _tag: "CrossInstallation"
			readonly at: SourceLoc
			readonly installation: InstallationKey
			readonly read: InstallationRead
	  }
	| {
			readonly _tag: "RootsApart"
			readonly at: SourceLoc
			readonly reader: string
			readonly read: string
			readonly by: Crossing
	  }
	| {
			readonly _tag: "BodyReach"
			readonly at: SourceLoc
			readonly fn: string
			readonly reached: BodyReached
	  }
	| {
			readonly _tag: "CrossingRecreates"
			readonly at: SourceLoc
			readonly object: CrossingObject
			readonly name: string
			readonly arm: CrossingArm
	  }
	| {
			readonly _tag: "LevelRefused"
			readonly at: SourceLoc
			readonly statement: string
			readonly level: string
			readonly relation: string
			readonly below: string
			readonly reach: LevelReach
	  }
	| {
			readonly _tag: "FragmentRefused"
			readonly at: SourceLoc
			readonly statement: string
			readonly relation: string
			readonly fragment: string
	  }
	| {
			readonly _tag: "GeneratedRefused"
			readonly at: SourceLoc
			readonly relation: string
			readonly field: string
			readonly rule: GeneratedRule
	  }
	| {
			readonly _tag: "RoleRefused"
			readonly at: SourceLoc
			readonly role: string
			readonly rule: RoleRule
	  }
	| {
			readonly _tag: "LoginRefused"
			readonly at: SourceLoc
			readonly login: string
			readonly rule: LoginRule
	  }
	| {
			readonly _tag: "ContextRefused"
			readonly at: SourceLoc
			readonly context: string
			readonly rule: ClaimRule
	  }
	| {
			readonly _tag: "ScopeRefused"
			readonly at: SourceLoc
			readonly role: string
			readonly rule: ScopeRule
	  }
	| {
			readonly _tag: "UnfillableField"
			readonly at: SourceLoc
			readonly relation: string
			readonly field: string
			readonly law: LawId
			readonly axis: FillAxis
			readonly family: FamilyName
			readonly source: { readonly relation: string; readonly column: string }
			readonly later: FilledLater
	  }
	| {
			readonly _tag: "UnwritableRelation"
			readonly at: SourceLoc
			readonly relation: string
			readonly cause: UnwritableCause
	  }
	| {
			readonly _tag: "InstantRefused"
			readonly at: SourceLoc
			readonly relation: string
			readonly field: string
			readonly rule: InstantRule
	  }
	| {
			readonly _tag: "PlaceRefused"
			readonly at: SourceLoc
			readonly relation: string
			readonly field: string
			readonly rule: PlaceRule
	  }
	| {
			readonly _tag: "CascadedCopyAppend"
			readonly at: SourceLoc
			readonly op: "insert" | "put" | "delete"
			readonly member: string
			readonly family: FamilyName
			readonly copy: string
			readonly through: string
			readonly changed: string
	  }
	| {
			readonly _tag: "StaleDerivedRead"
			readonly at: SourceLoc
			readonly op: "insert" | "put" | "delete"
			readonly member: string
			readonly changed: ChangedColumn
			readonly copies: ReadonlyArray<ColumnName>
			readonly reader: DerivedReader
			readonly cause: StaleCause
	  }
	| {
			readonly _tag: "UnorderableStratum"
			readonly at: SourceLoc
			readonly cycle: NonEmptyReadonlyArray<{
				readonly relation: string
				readonly op: "insert" | "put" | "delete" | "count"
			}>
	  }
	| {
			readonly _tag: "ReadBackCrossesStatements"
			readonly at: SourceLoc
			readonly read: string
			readonly delta: NamedSide
			readonly crossing: ReadBackCrossing
	  }
	| {
			readonly _tag: "BorrowRefused"
			readonly at: SourceLoc
			readonly refused: NonEmptyReadonlyArray<RefusedMember>
	  }
	| {
			readonly _tag: "UnrankedLock"
			readonly at: SourceLoc
			readonly lock: BorrowLock
	  }
	| {
			readonly _tag: "LockOrderCycle"
			readonly at: SourceLoc
			readonly cycle: NonEmptyReadonlyArray<OrderEdge>
	  }
	| { readonly _tag: "UninstalledDomain"; readonly at: SourceLoc; readonly domain: UninstalledType }
	| { readonly _tag: "UninstalledFunction"; readonly at: SourceLoc; readonly fn: LibraryFn }
	| {
			readonly _tag: "UninstalledIndex"
			readonly at: SourceLoc
			readonly request: string
			readonly relation: string
			readonly why: UnservedWhy
	  }
export type CompileReasonTag = CompileReason["_tag"]

/**
 * A domain a statement casts a value to that its installation does not install (UninstalledDomain): the domain of the
 * domain `domain`, or the structural text domain of `pattern`, which none of the installation's artifacts and no
 * program of its served workload types a value by; or the pattern domain of the parameter `param` over `pattern`, the
 * patterns' text, which no program of the installation's served workload declares at that place.
 */
export type UninstalledType =
	| { readonly kind: "domain"; readonly domain: string }
	| { readonly kind: "param"; readonly param: string; readonly pattern: string }
	| { readonly kind: "text"; readonly pattern: string }

/** What an installation would need to install `domain`, and what installs it (UninstalledDomain). */
const uninstalledText = (domain: UninstalledType): string => {
	switch (domain.kind) {
		case "domain":
			return `the installation installs no domain ${domain.domain}, which none of its artifacts and no program of its served workload types a value by: serve the program from a workload of a login of the installation and run grizzle generate`
		case "param":
			return `the installation installs no pattern domain of parameter ${domain.param} over ${domain.pattern}, which no program of its served workload declares: serve the program from a workload of a login of the installation and run grizzle generate`
		case "text":
			return `the installation installs no text domain of ${domain.pattern}, which none of its artifacts and no program of its served workload types a value by: serve the program from a workload of a login of the installation and run grizzle generate`
	}
}

/**
 * Why no index of an installation serves a request on `relation` (UninstalledIndex, sql/index-ref.ts UnservedRequest):
 * the installation indexes none of the relation (`unindexed`); the relation's table refuses the request, for `refusal`
 * (`refused`); or no index the installation holds on the table serves it (`unheld`).
 */
export type UnservedWhy =
	| { readonly kind: "unindexed" }
	| { readonly kind: "refused"; readonly refusal: CompileReason }
	| { readonly kind: "unheld" }

/** Why no index serves a request on `relation`, the clause after "served by no index". */
export const unservedText = (relation: string, why: UnservedWhy): string => {
	switch (why.kind) {
		case "unindexed":
			return `of ${relation}, which the installation indexes none of`
		case "refused":
			return `of ${relation}, whose table refuses it: ${compileErrorMessage(why.refusal)}`
		case "unheld":
			return `the installation holds on ${relation}`
	}
}

/** Why a definition's delta form bounds no upkeep (UncheckedDelta), as manifest.json's report states where. */
export const uncheckedDeltaText = (why: UncheckedDelta): string => {
	switch (why.reason) {
		case "arms":
			return compileErrorMessage(why.refusal)
		case "match":
			return "an arm matches a definition of several rules or a fold's groups, read as a query"
		case "negation":
			return "an arm negates a query, not one relation"
		case "unreached":
			return unreachedRuleText(why.unreached)
		case "loss":
			return "a fact a write may withdraw leaves a field of its heading free"
		case "open":
			return `it holds ${why.relation}, open or stored, whose rows a served write removes`
	}
}

/** One side of a relation's delta a read-back names: `side` of `relation`'s, the relation a stored one, a query entry's
 * delta named by its target. */
export interface NamedSide {
	readonly relation: string
	readonly side: "added" | "removed" | "met"
}

/** A side as a read-back names it: `delta.added(R)`. */
const namedSideText = (named: NamedSide): string => `delta.${named.side}(${named.relation})`

/**
 * A statement of a write that makes a side of a relation's delta, as a crossing names it: the write of the ChangeSet's
 * action `action` of its stratum `stratum` (`action`), or a family statement of stratum `stratum` (`family`), each a
 * position from 0 among the ChangeSet's occupied strata and the stratum's actions.
 */
export type SideMaker =
	| { readonly kind: "action"; readonly stratum: number; readonly action: number }
	| { readonly kind: "family"; readonly stratum: number }

/**
 * Why no one statement makes a read-back's delta side whole (ReadBackCrossesStatements): `several` statements each make
 * some of its rows (`makers`, in plan order); or one statement makes it, `maker`, and each of `against` makes the side it
 * nets against and may cancel its rows, a statement of another stratum or a family statement.
 */
export type ReadBackCrossing =
	| { readonly kind: "several"; readonly makers: readonly [SideMaker, SideMaker, ...SideMaker[]] }
	| {
			readonly kind: "netted"
			readonly maker: SideMaker
			readonly against: NonEmptyReadonlyArray<SideMaker>
	  }

/** A statement that makes a delta side, as a crossing names it. */
const sideMakerText = (maker: SideMaker): string => {
	switch (maker.kind) {
		case "action":
			return `the write of action ${maker.action} of stratum ${maker.stratum}`
		case "family":
			return `a family statement of stratum ${maker.stratum}`
	}
}

/** Which statements keep a delta side from being one statement's rows. */
const crossingText = (crossing: ReadBackCrossing): string => {
	switch (crossing.kind) {
		case "several":
			return `${crossing.makers.map(sideMakerText).join(" and ")} each make rows of it`
		case "netted":
			return `${sideMakerText(crossing.maker)} makes it and ${crossing.against.map(sideMakerText).join(" and ")} ${crossing.against.length === 1 ? "makes" : "make"} the side it nets against`
	}
}

/**
 * A read-back reads a delta side inside the one statement that makes it whole, or carries it from there to the end of
 * the write: say which statements keep `delta` from being one's, and the rewrites that give it one.
 */
const readBackCrossingText = (
	read: string,
	delta: NamedSide,
	crossing: ReadBackCrossing
): string => {
	const side = namedSideText(delta)
	return `read-back ${read} reads ${side}, and ${crossingText(crossing)}, so it is the rows of no one statement, inside which the read-back would read it or out of which it would carry it: write ${delta.relation} in one action of one stratum, or read ${delta.relation} back by its key after the change`
}

/**
 * The reasons whose sentence is one kind of their fact, `prose`, beside the kinds that name their facts (Malformation,
 * UnsupportedCapability). Built by prose (a check's or builder's refusal helper).
 */
export type ProseTag = "MalformedDescription" | "UnsupportedOperation"

/**
 * A name a draft's declarations speak of, as `--rename` and `--drop` spell it (namedSpelling): a relation
 * (`Relation`), a field of one (`Relation.field`), a roster's handle (`Roster#handle`), a login (`@login`), or a level (`%level`). What a
 * declaration names, what a migration drops (UndeclaredDrop) and what a refused declaration names (Misdeclared) are
 * each one.
 */
export type Named =
	| { readonly kind: "relation"; readonly relation: DeclaredName }
	| { readonly kind: "field"; readonly relation: DeclaredName; readonly field: DeclaredName }
	| { readonly kind: "handle"; readonly roster: DeclaredName; readonly handle: string }
	| { readonly kind: "login"; readonly login: DeclaredName }
	| { readonly kind: "level"; readonly level: DeclaredName }
	/** A table grizzle installed that this grizzle installs no more (CrossingRecreates `retired`), by its schema and its
	 * name as the record holds them, which only `--drop` names: its drop stated, and run only where it holds no row. */
	| { readonly kind: "retired"; readonly schema: string; readonly table: string }

/** A name a declaration speaks of, spelled as `--rename` and `--drop` spell it. */
export const namedSpelling = (n: Named): string => {
	switch (n.kind) {
		case "relation":
			return n.relation
		case "field":
			return `${n.relation}.${n.field}`
		case "handle":
			return `${n.roster}#${n.handle}`
		case "login":
			return `@${n.login}`
		case "level":
			return `%${n.level}`
		case "retired":
			return `!${n.schema}.${n.table}`
	}
}

/**
 * What makes a draft's declaration one the previous snapshot and the target do not bear out (Misdeclared), each naming
 * what it declares as `--rename` and `--drop` spell it:
 * - `dropUnheld`: a drop of `dropped`, which the previous snapshot does not hold: no such relation, field or login, or
 *   a handle whose code it holds as a hole, as it does once a migration of the chain dropped the handle, so a draft
 *   run again over the folder it wrote meets it;
 * - `dropKept`: a drop of `dropped`, which the target keeps: it declares it still, under its name or the one a
 *   declared rename gives it;
 * - `renameUnheld`: a rename of `from`, which the previous snapshot does not hold, a handle live;
 * - `renameUndeclared`: a rename of `from` to `to`, which the target does not declare, a handle live;
 * - `renameAcross`: a rename of `from` to `to` where the two do not correspond: a stored relation and a roster, a
 *   field onto a relation, or a handle into a roster, other than the one its own continues as;
 * - `renamedTwice`: two renames of `from`;
 * - `renamedOnto`: two renames to `to`;
 * - `writesUndeclared`: a write of `written`, a relation or one of its fields the target does not declare as an
 *   ordinary relation's.
 */
export type Misdeclaration =
	| { readonly kind: "dropUnheld"; readonly dropped: Named }
	| { readonly kind: "dropKept"; readonly dropped: Named }
	| { readonly kind: "renameUnheld"; readonly from: Named; readonly to: Named }
	| { readonly kind: "renameUndeclared"; readonly from: Named; readonly to: Named }
	| { readonly kind: "renameAcross"; readonly from: Corresponding; readonly to: Named }
	| { readonly kind: "renamedTwice"; readonly from: Named }
	| { readonly kind: "renamedOnto"; readonly to: Named }
	| { readonly kind: "writesUndeclared"; readonly written: Named }

/** A name whose rename may name what does not correspond to it (renameAcross): every kind but a login and a level, each
 * one kind of its own, and a retired table, which only a drop names. */
type Corresponding = Exclude<Named, { readonly kind: "login" | "level" | "retired" }>

/** Why a rename of `from` to a name that does not correspond is refused (Misdeclaration renameAcross), and its repair. */
const acrossText = (from: Corresponding): string => {
	switch (from.kind) {
		case "relation":
			return "a stored relation and a roster are each renamed to one of their own kind"
		case "field":
			return `a field is renamed on the relation ${from.relation} continues as, under its declared rename or its own name`
		case "handle":
			return `a handle is renamed in the roster ${from.roster} continues as, under its declared rename or its own name`
	}
}

/** A misdeclaration's sentence: what the declaration names, what the snapshots hold of it, and its repair. */
const misdeclaredText = (m: Misdeclaration): string => {
	switch (m.kind) {
		case "dropUnheld":
			return `--drop ${namedSpelling(m.dropped)} drops nothing: the previous snapshot holds no ${namedSpelling(m.dropped)}${m.dropped.kind === "handle" ? " live" : ""}: a migration of the chain dropped it already, as a draft run again over the folder it wrote finds, or the chain never held it; remove the --drop`
		case "dropKept":
			return `--drop ${namedSpelling(m.dropped)} drops what the schema keeps: it still declares ${namedSpelling(m.dropped)}, under its name or the one a declared rename gives it; remove the --drop, or remove it from the schema`
		case "renameUnheld":
			return `--rename ${namedSpelling(m.from)}=${namedSpelling(m.to)} renames nothing: the previous snapshot holds no ${namedSpelling(m.from)}${m.from.kind === "handle" ? " live" : ""}; remove the --rename`
		case "renameUndeclared":
			return `--rename ${namedSpelling(m.from)}=${namedSpelling(m.to)} renames to what the schema does not declare: it declares no ${namedSpelling(m.to)}; name the new side as the schema declares it`
		case "renameAcross":
			return `--rename ${namedSpelling(m.from)}=${namedSpelling(m.to)} renames across: ${acrossText(m.from)}`
		case "renamedTwice":
			return `${namedSpelling(m.from)} is renamed twice: a declaration renames a name once`
		case "renamedOnto":
			return `two names are renamed to ${namedSpelling(m.to)}: a rename gives each name its own`
		case "writesUndeclared":
			return `--writes names ${namedSpelling(m.written)}, which the schema does not declare as an ordinary relation's: name each relation and field as the schema declares it`
	}
}

/**
 * An aggregate reads each fact its rule matches once, by a key, so a match that binds no key of its source would fold a
 * projection of its facts: name the aggregate as its author wrote it, the key to bind, and the form that folds distinct
 * values.
 */
const foldOverProjectionText = (
	aggregate: string,
	source: string,
	key: ReadonlyArray<string>
): string =>
	`a ${aggregate} reads each fact it matches once, by its key, and this match of ${source} binds none of its keys: bind (${key.join(", ")}) in the match, or, to ${aggregate} distinct values, match a query of them as the source`

/**
 * An owner inserted in the ChangeSet that appends to its family holds its final count and ends in its own row, since
 * PostgreSQL checks a row's CHECKs as it inserts the row, and grizzle fills them on the host from the facts the
 * ChangeSet states; a query's facts are the statement's alone, so its owner would be inserted at its starts: name the
 * two ways to state the owner first.
 */
const queriedOwnerAppendText = (op: "insert" | "put", family: FamilyName, member: string): string =>
	`${op === "put" ? "a put of" : "an insert into"} ${family.owner} from a query, which may insert an owner of the family ${family.owner}.${family.count}, in a ChangeSet that appends ${member} to that family: an inserted owner holds its final count and ends in its own row, which grizzle fills only from the facts a ChangeSet states, so state ${family.owner}'s facts in this ChangeSet from an array, or ${op} ${family.owner} in a ChangeSet that ChangeSet.sequence runs before the one that appends`

/**
 * The write an UnstatedKey refuses and the key it names, by its fields: a delete's primary key, or a put's primary key
 * or a key a `key` statement declares, which only a put's same-key check compares.
 */
export type UnstatedKeyOf =
	| {
			readonly op: "delete"
			readonly key: { readonly kind: "primary"; readonly fields: ReadonlyArray<string> }
	  }
	| {
			readonly op: "put"
			readonly key: {
				readonly kind: "primary" | "declared"
				readonly fields: ReadonlyArray<string>
			}
	  }

/**
 * A put names each row by its primary key, and a family's edit names each member by it, so a primary key holding a field
 * grizzle writes, which no fact states (a sequence's index), names no row: name the key to declare instead. A put's
 * same-key check compares its facts at every declared key too, so a declared key holding one is compared by no fact.
 */
const unstatedKeyText = (
	{ op, key }: UnstatedKeyOf,
	relation: string,
	unstated: ReadonlyArray<string>
): string => {
	const fields = `(${key.fields.join(", ")})`
	const missing = `no fact of ${relation} states ${unstated.join(" or ")}, which grizzle writes itself`
	switch (key.kind) {
		case "primary":
			return `a ${op} of ${relation} names each row by its primary key ${fields}, and ${missing}: give ${relation} a primary key of fields its caller writes, such as an id, to ${op} a row by it`
		case "declared":
			return `a ${op} of ${relation} checks its facts at its key ${fields} before it is sent, and ${missing}: declare that key over fields ${relation}'s caller writes, or drop it where a family's own key already holds it`
	}
}

/**
 * What a fold's rule finds broken, before where: a rule the types name too, `refusal` (Refused), or one only the engine
 * names, `rule` (FoldRule, a MalformedDescription).
 */
export type RuleBreach =
	| { readonly kind: "named"; readonly refusal: Refused }
	| { readonly kind: "fold"; readonly rule: FoldRule }

/** A breach of a rule the types name too. */
export const namedBreach = (refusal: Refused): RuleBreach => ({ kind: "named", refusal })

/** A breach of a fold's rule only the engine names. */
export const foldBreach = (rule: FoldRule): RuleBreach => ({ kind: "fold", rule })

/** The reason a breach found at `at` is. */
export const breachReason = (at: SourceLoc, breach: RuleBreach): CompileReason =>
	breach.kind === "named"
		? { _tag: "Refused", at, refusal: breach.refusal }
		: { _tag: "MalformedDescription", at, what: { kind: "fold", rule: breach.rule } }

/** A reason whose one fact is the sentence `text`, at `at`. */
export const prose = (tag: ProseTag, at: SourceLoc, text: string): CompileReason => {
	switch (tag) {
		case "MalformedDescription":
			return { _tag: tag, at, what: { kind: "prose", sentence: text } }
		case "UnsupportedOperation":
			return { _tag: tag, at, capability: { kind: "prose", sentence: text } }
	}
}

/** A lock kind as a borrow fault or a lock order names it. */
const lockText = (lock: BorrowLock): string => {
	switch (lock.kind) {
		case "unit":
			return `unit ${lock.unit}`
		case "series":
			return `the series lock of ${lock.relation}`
		case "rows":
			return `the derived unit of ${lock.relation} at its primary key`
	}
}

/** A law fault's joined fields (core/certificate.ts JoinedField) as `pick` names each, comma-separated. */
const fieldsText = (
	joined: NonEmptyReadonlyArray<JoinedField>,
	pick: (j: JoinedField) => string
): string => joined.map(pick).join(", ")

/** A member's words, as an error names it. */
export const memberNameText = (member: MemberName): string => {
	switch (member.kind) {
		case "workload":
			return `change member ${member.name}`
		case "compiledNow":
			return "a ChangeSet compiled now"
	}
}

/** A member's place in words, as an error names it: what it is, of its login and role. */
const memberAtText = (at: MemberAt): string =>
	`${memberNameText(at.member)} of login ${at.login}, role ${at.role}`

/** A refused change member (core/certificate.ts RefusedMember): where it is, then every site of it no borrow proves. */
const refusedMemberText = ({ member, faults }: RefusedMember): string =>
	`${memberAtText(member)} runs READ COMMITTED with sites no borrow proves: ${faults.map(borrowFaultText).join("; ")}`

/** What one unproven site of a member is (core/certificate.ts BorrowFault), its statement first, and its one fix. */
const borrowFaultText = (fault: BorrowFault): string => {
	const at = `statement ${fault.statement + 1}, ${fault.relation}`
	switch (fault.kind) {
		case "update":
		case "delete":
			return `${at}: an ${fault.kind === "update" ? "update" : "delete"} of a relation outside every declared unit, which no unit's lock holds against another call, so only an insert writes it: declare the unit ${fault.relation}'s primary key leads with, declare ${fault.relation} mutable in it, and bind the unit's key to the call's parameters, input or context`
		case "key": {
			const missing = fault.missing.join(", ")
			const binds = fault.binds.join(", ")
			return fault.binds.length === 0
				? `${at}: a read or write of unit ${fault.unit}'s rows that binds no key of it, its fields ${missing} unbound: bind them to the call's parameters, input or context`
				: `${at}: a read or write of unit ${fault.unit}'s rows that binds no key of it, its fields ${missing} unbound where it binds ${binds}: bind them to the call's parameters, input or context, or declare that ${binds} determine them: a key over ${binds} of an insert-only relation that holds ${missing}, ${fault.relation} itself or one a chain of its declared containments reaches`
		}
		case "facts":
			return `${at}: a relation the installation states no fact of, which no borrow can be proved for: name no table or function in the ChangeSet that is no relation of the installation; where grizzle named it (a function of its own, named __), report the line to grizzle`
		case "borrow":
			return `${at}: a read of rows another call can write, outside every unit, at no whole key of an immutable fact (${fault.detail}): read it inside a unit the call borrows, or at a whole declared key of an insert-only relation`
		case "absence":
			return `${at}: a ${fault.mode} read of a relation a role inserts, outside every unit, which another call's insert can change: read it inside a unit the call borrows, or arbitrate a whole declared key`
		case "direct": {
			const several = fault.roles.length > 1
			const roles = `${several ? "roles" : "role"} ${fault.roles.join(", ")}`
			return `${at}: a ${fault.mode} read of rows at a group, outside every unit, that ${roles} ${several ? "write" : "writes"} by direct SQL, which borrows no lock, so another call's write of the group can change what the read found: write ${fault.relation} in ${roles} through a ChangeSet, whose writes borrow the group's lock`
		}
		case "gate":
			return `${at}: a write ${fault.why === "unjoined" ? "not joined with an immutable fact its statement reads" : fault.why === "unowned" ? "after a statement that read an immutable fact, joined with no row its call wrote" : "before a statement that first reads an immutable fact"}: join the write with the fact in one statement`
		case "law":
			return isNonEmpty(fault.joined)
				? `${at}: the law ${fault.law} reads ${fault.occurrence}, which another call can make true unseen, joined to the written row at ${fault.relation}(${fieldsText(fault.joined, (j) => j.field)}) = ${fault.occurrence}(${fieldsText(fault.joined, (j) => j.occurrence)}), a group no single row both reference holds: declare a unit holding ${fault.relation} at (${fieldsText(fault.joined, (j) => j.field)}) and ${fault.occurrence} at (${fieldsText(fault.joined, (j) => j.occurrence)})`
				: `${at}: the law ${fault.law} reads ${fault.occurrence}, which another call can make true unseen at no field of the written row: hold it in the unit that holds the law's rows, or key it to the written row`
		case "check":
			return `${at}: a foreign key check of a row of ${fault.relation}, in unit ${fault.unit}, which a role changes, at referencing fields the call binds to none of its values, so no borrow of the unit holds the row the check reads: bind the referencing fields to the call's parameters, input or context`
		case "sweep":
			return `${at}: a read of sealed unit ${fault.unit}'s rows at no key of it, which ${memberAtText(fault.founder)} founds while it reads ${fault.edge}, which this member writes, so a founding the read misses follows the call in no serial order: bind the unit's key, or found the unit with no read of ${fault.edge}`
	}
}

/** The lock order's cycle (LockOrderCycle), each edge by the member that needs it. */
const lockCycleText = (cycle: NonEmptyReadonlyArray<OrderEdge>): string =>
	`the installation's borrows need their locks in an order that cycles: ${cycle.map((e) => `${lockText(e.from)} before ${lockText(e.to)} (${memberAtText(e.by)}, borrowed in flight, then at the judge)`).join(", then ")}; so two calls could each wait on a lock the other holds: hold one of these keys under another unit`

/** The sentence a reason states after its tag and location. */
export const compileReasonText = (reason: CompileReason): string => {
	switch (reason._tag) {
		case "Refused":
			return reason.refusal
		case "MalformedDescription":
			return malformationText(reason.what)
		case "MalformedArtifact":
			return reason.what
		case "ArtifactFormat": {
			const { problem, fix } = formatRefusal[reason.artifact]
			return `${problem}: ${recordedFormatText(reason.recorded, reason.expected)}: ${fix}`
		}
		case "UnsupportedOperation":
			return unsupportedCapabilityText(reason.capability)
		case "UnsupportedLawFamily":
			return lawCapabilityText(reason.capability)
		case "MissingDiscriminant":
			return discriminantFaultText(reason.discriminant)
		case "AttachedParentUnbound":
			return `a child that binds a parent variable: attachment ${reason.attachment} reads none of ${reason.parent.join(", ")}`
		case "AttachedPage":
			return `a page over a query read by an attachment: parent variable ${reason.variable} correlates it to a parent, and a long child list is its own top-level query keyed by the parent`
		case "DescribedHeadingMismatch":
			return headingMismatchText(reason.mismatch)
		case "DomainLiteral":
			return `a literal of ${reason.type}: the literal violates its ${reason.by === "refinement" ? "regex refinement" : "domain"}`
		case "UnrepresentableKey": {
			const [first, ...rest] = reason.keys
			return [
				keyRefusalText(first),
				...rest.map((k) => `${reason._tag} at ${formatLoc(k.at)}: ${keyRefusalText(k)}`)
			].join("\n")
		}
		case "FoldOverProjection":
			return foldOverProjectionText(reason.aggregate, reason.source, reason.key)
		case "UnstatedKey":
			return unstatedKeyText(reason, reason.relation, reason.unstated)
		case "QueriedOwnerAppend":
			return queriedOwnerAppendText(reason.op, reason.family, reason.member)
		case "DuplicateIdentity":
			return duplicateText(reason.duplicate)
		case "OutsideRole":
			return accessText(reason.role, reason.access)
		case "IdentifierCollision":
			return `${reason.what} names that convert apart; ${reason.declaration} and ${reason.otherDeclaration} both convert to ${reason.identifier}`
		case "IdentifierTooLong":
			return `a name whose identifier fits PostgreSQL's ${reason.limit} bytes; the ${reason.declaration}'s identifier ${reason.identifier} takes ${reason.bytes}`
		case "DecodedColumnTooLong":
			return `a closed-id field whose decoded column ${reason.conversion}_name fits PostgreSQL's identifier, its field's conversion within ${reason.limit} bytes; ${reason.relation}.${reason.field}'s conversion ${reason.conversion} takes ${reason.bytes}`
		case "DigestCollision":
			return `distinct hashed names for distinct objects; ${reason.display} and ${reason.otherDisplay} are both ${reason.identifier}: rename a declaration either is built from`
		case "ResourceBound":
			return boundText(reason.bound)
		case "PartialOperation":
			return `${reason.operation} is defined only where ${preconditionText(reason.precondition, reason.operand)}, which nothing here proves; ${remedyText(reason.guard, reason.precondition, reason.operand, reason.operation)}`
		case "RecursionRefused":
			return recursionRefusalText(reason.cause)
		case "DerivedRefused":
			return derivedRefusalText(reason.cause)
		case "ForeignLevel":
			return `a query over a level of ${reason.over}; it is written over ${reason.written}, which is none of its levels`
		case "CrossInstallation":
			return crossText(reason.installation, reason.read)
		case "RootsApart":
			return rootsApartText(reason.reader, reason.read, reason.by)
		case "BodyReach":
			return bodyReachText(reason.fn, reason.reached)
		case "CrossingRecreates":
			switch (reason.arm) {
				case "recreated":
					return `the crossing to installation keys would drop and create the ${reason.object} ${reason.name}: it renames an installed object in place (ALTER ${reason.object.toUpperCase()} ... RENAME), which keeps ${crossingKeeps(reason.object)}; declare the object under the name the installation key gives it, or migrate it at the old pin first, so the crossing finds it to rename`
				case "retired":
					return `the crossing to installation keys would drop the ${reason.object} ${reason.name}, which this grizzle no longer installs, and with it ${crossingKeeps(reason.object)}: empty it at the old pin, then declare its drop with --drop !${reason.name} and run grizzle generate again`
				case "untyped":
					return `the crossing to installation keys would drop and create the ${reason.object} ${reason.name}, a stored derived relation's table CREATE TABLE AS typed from its definition, and every view over it, to give its columns the types the target declares: migrate at a pin after e40af629 first, which creates it of its typed columns, then run grizzle generate again`
			}
		case "LevelRefused":
			return `${reason.statement}, stated at level ${reason.level}, reaches ${reason.relation}, a relation of ${reason.below}, a level below it, whose writes are compiled over ${reason.below} alone: ${levelReachText(reason.reach, reason.relation, reason.below)}`
		case "FragmentRefused":
			return `${reason.statement} decides how ${reason.relation} is written, which only ${reason.fragment}, the fragment that declares it, states: state it in the fragment, or state over ${reason.relation} only what refuses, a containment, a row check or a rule over a query`
		case "GeneratedRefused":
			return `generated field ${reason.relation}.${reason.field}: ${generatedRuleText(reason.rule)}`
		case "RoleRefused":
			return `role ${reason.role}: ${roleRuleText(reason.rule)}`
		case "LoginRefused":
			return `login ${reason.login}: ${loginRuleText(reason.rule)}`
		case "ContextRefused":
			return `context ${reason.context}: ${claimRuleText(reason.rule)}`
		case "ScopeRefused":
			return `the scope of role ${reason.role}: ${scopeRuleText(reason.rule)}`
		case "UnfillableField":
			return unfillableText(reason)
		case "InstantRefused":
			return `instant ${reason.relation}.${reason.field}: ${instantRuleText(reason.rule)}`
		case "PlaceRefused":
			return `place ${reason.relation}.${reason.field}: ${placeRuleText(reason.rule)}`
		case "UnwritableRelation":
			return unwritableRelationText(reason.relation, reason.cause)
		case "CascadedCopyAppend":
			return `${reason.op === "put" ? "a put of" : reason.op === "insert" ? "an insert into" : "a delete of"} ${reason.member} edits the family ${reason.family.owner}.${reason.family.count}, whose copy ${reason.copy} reads ${reason.family.owner}'s ${reason.through}, which ${reason.family.owner} copies from ${reason.changed}; the same stratum puts ${reason.changed} from a query, whose rows grizzle never sees, so it cannot draw the copy the change reaches ${reason.family.owner} with: put ${reason.changed} from an array, or in a ChangeSet applied before this one`
		case "StaleDerivedRead":
			return staleDerivedReadText(reason)
		case "UnorderableStratum":
			return `the stratum's ${reason.cycle.map((w) => `${w.op} of ${w.relation}`).join(", then ")} must each run before the next, and the last before the first, by the immediate keys and foreign keys between them, so no order of its statements keeps them all: write one of them in another stratum (ChangeSet.sequence)`
		case "ReadBackCrossesStatements":
			return readBackCrossingText(reason.read, reason.delta, reason.crossing)
		case "BorrowRefused":
			return reason.refused.map(refusedMemberText).join("\n")
		case "LockOrderCycle":
			return lockCycleText(reason.cycle)
		case "UnrankedLock":
			return `the write borrows ${lockText(reason.lock)}, which the installation's lock order ranks not at all: serve the ChangeSet from a workload of the login and run grizzle generate`
		case "UninstalledDomain":
			return uninstalledText(reason.domain)
		case "UninstalledFunction":
			return `the installation installs no library function ${reason.fn}, which none of its artifacts and no program of its served workload calls: serve the program from a workload of a login of the installation and run grizzle generate`
		case "UninstalledIndex":
			return `the ${reason.request} is served by no index ${unservedText(reason.relation, reason.why)}: the program reads through an index snapshot.json does not hold, since no program of the installation's served workload read so when it was planned; serve the program from a workload of a login of the installation and run grizzle generate`
		case "Misdeclared":
			return misdeclaredText(reason.misdeclared)
		case "UndeclaredDrop": {
			const spelled = namedSpelling(reason.dropped)
			return `${spelled} is dropped but not declared: declare it with --drop ${spelled}, or --rename it`
		}
	}
}

/** A refusal of a file grizzle reads back, located by a path inside the file, never by a source location. */
type ArtifactReason = Extract<
	CompileReason,
	{ readonly _tag: "MalformedArtifact" | "ArtifactFormat" }
>

/** The one site of the fact "this reason is located inside an artifact": its tag is an artifact's refusal. */
const isArtifactReason = (reason: CompileReason): reason is ArtifactReason =>
	reason._tag === "MalformedArtifact" || reason._tag === "ArtifactFormat"

/** A refusal of several keys, each at its own location (KeyRefusal). */
type KeysReason = Extract<CompileReason, { readonly _tag: "UnrepresentableKey" }>

/** A refusal located at one place in the user's description or program. */
type SourcedReason = Exclude<CompileReason, ArtifactReason | KeysReason>

/**
 * How a reason is located: inside an artifact by a path, at each of its keys' locations, or at one location in the
 * user's description or program.
 */
type Located =
	| { readonly kind: "artifact"; readonly reason: ArtifactReason }
	| { readonly kind: "keys"; readonly reason: KeysReason }
	| { readonly kind: "sourced"; readonly reason: SourcedReason }

const located = (reason: CompileReason): Located =>
	isArtifactReason(reason)
		? { kind: "artifact", reason }
		: reason._tag === "UnrepresentableKey"
			? { kind: "keys", reason }
			: { kind: "sourced", reason }

/**
 * Where a refusal was built, which the shell shows a person beside its text (core/loc.ts siteText): its location's
 * site, a refusal of keys' first key's; none for a refusal inside an artifact, located by a path in the file.
 */
export const refusalSite = (error: CompileError): LocSite => {
	const at = located(error.reason)
	switch (at.kind) {
		case "artifact":
			return { kind: "none" }
		case "keys":
			return locSite(at.reason.keys[0].at)
		case "sourced":
			return locSite(at.reason.at)
	}
}

/**
 * The text a CompileError prints: its reason's tag, where it refused and its sentence, and a collision's other location;
 * a refusal of several keys, one such line for each, in the order the compile met them.
 */
const compileErrorMessage = (reason: CompileReason): string => {
	const at = located(reason)
	switch (at.kind) {
		case "artifact":
			return `${reason._tag} in the ${at.reason.artifact}${at.reason.at.length === 0 ? "" : ` at ${formatPath(at.reason.at)}`}: ${compileReasonText(reason)}`
		case "keys":
			return `${reason._tag} at ${formatLoc(at.reason.keys[0].at)}: ${compileReasonText(reason)}`
		case "sourced": {
			const text = `${reason._tag} at ${formatLoc(at.reason.at)}: ${compileReasonText(reason)}`
			return at.reason._tag === "IdentifierCollision"
				? `${text} (colliding with ${formatLoc(at.reason.other)})`
				: text
		}
	}
}

/**
 * A compilation's refusal: its `reason` says why, as plain tagged data (CompileReason), so Effect.catchReason,
 * catchReasons and unwrapReason reach it as they reach the shell's errors; its message is the reason's tag, where it
 * refused and its sentence. within(e, path) is the same refusal found inside the value at `path`.
 *
 * It is a plain class with no runtime dependency, an Error so a thrown one keeps its stack, told apart by its `_tag`.
 * Compiler passes return it in a Result (grizzle-text's base/result.ts) and never throw it for an expected refusal; the public
 * builders throw it at the user's call, and the shell carries the same value in Effect's error channel. A defect stays
 * a defect (core/invariant.ts).
 */
export class CompileError extends Error {
	readonly _tag = "CompileError" as const
	readonly reason: CompileReason

	constructor(reason: CompileReason) {
		super(compileErrorMessage(reason))
		this.reason = reason
	}

	static {
		Object.defineProperty(this.prototype, "name", {
			value: "CompileError",
			writable: true,
			configurable: true
		})
	}

	static make(reason: CompileReason): CompileError {
		return new CompileError(reason)
	}
}

/** The same reason found inside the value at `path`: its location's path, each key's of a refusal of keys, prefixed by
 * `path`. */
const relocated = (reason: CompileReason, path: Path): CompileReason => {
	const at = located(reason)
	switch (at.kind) {
		case "artifact":
			return { ...at.reason, at: [...path, ...at.reason.at] }
		case "keys":
			return {
				...at.reason,
				keys: mapNonEmpty(at.reason.keys, (k) => ({ ...k, at: prefixedLoc(path, k.at) }))
			}
		case "sourced":
			return { ...at.reason, at: prefixedLoc(path, at.reason.at) }
	}
}

/** The user's schema or program value, refused at `at` for `refusal`, a rule the types name too. */
export const ruleRefused = (at: SourceLoc, refusal: Refused): CompileError =>
	new CompileError({ _tag: "Refused", at, refusal })

/**
 * The refusal of a statement at `at` that names the relation `name`, which no level of the schema declares: located at
 * the statement, under a label that names the relation, so a statement over several relations says which one it is.
 */
export const undeclaredRelation = (at: SourceLoc, name: string): CompileReason => ({
	_tag: "Refused",
	at: relabeledLoc(at, `the relation ${name} of ${at.label}`),
	refusal: "a statement names a relation no level of the schema declares"
})

/** The user's schema or program value, malformed at `at`: `what` is the rule it breaks. */
export const malformedDescription = (at: SourceLoc, what: string): CompileError =>
	new CompileError(prose("MalformedDescription", at, what))

/** The refusal at `at` of a crossing that would drop the installed `object` `name`, by its `arm` (CrossingRecreates). */
export const crossingRecreates = (
	at: SourceLoc,
	object: CrossingObject,
	name: string,
	arm: CrossingArm
): CompileError => new CompileError({ _tag: "CrossingRecreates", at, object, name, arm })

/** The refusal at `at` of a read by the installation of key `installation` of another (CrossInstallation), `read`. */
export const crossInstallation = (
	at: SourceLoc,
	installation: InstallationKey,
	read: InstallationRead
): CompileError => new CompileError({ _tag: "CrossInstallation", at, installation, read })

/** The refusal at `at` of a value over a level of the root `reader` reading one of the root `read` by `by` (RootsApart). */
export const rootsApart = (
	at: SourceLoc,
	reader: string,
	read: string,
	by: Crossing
): CompileError => new CompileError({ _tag: "RootsApart", at, reader, read, by })

/** The refusal at `at` of the body of `fn` reaching past its text (BodyReach), `reached`. */
export const bodyReach = (at: SourceLoc, fn: string, reached: BodyReached): CompileError =>
	new CompileError({ _tag: "BodyReach", at, fn, reached })

/** The user's schema or program value, malformed at `at`: `what` is the rule it breaks, by its facts. */
export const malformedBy = (at: SourceLoc, what: Malformation): CompileError =>
	CompileError.make({ _tag: "MalformedDescription", at, what })

/** A capability the compiler does not have, refused at `at` by its facts (UnsupportedCapability). */
export const unsupportedBy = (at: SourceLoc, capability: UnsupportedCapability): CompileError =>
	CompileError.make({ _tag: "UnsupportedOperation", at, capability })

/** What grizzle reads back, `artifact`, malformed at the path `at`: `what` is the rule it breaks. */
export const malformedArtifact = (artifact: Artifact, at: Path, what: string): CompileError =>
	new CompileError({ _tag: "MalformedArtifact", artifact, at, what })

/** A capability the compiler does not have, refused at `at`. */
/** A change a migration's draft does not make, refused at `at` (UnsupportedOperation, DraftRefusal). */
export const unsupportedMigration = (at: SourceLoc, migration: DraftRefusal): CompileError =>
	CompileError.make({
		_tag: "UnsupportedOperation",
		at,
		capability: { kind: "migration", migration }
	})

export const unsupported = (at: SourceLoc, capability: string): CompileError =>
	new CompileError(prose("UnsupportedOperation", at, capability))

/** A drop no declaration names, at `at`. */
export const undeclaredDrop = (at: SourceLoc, dropped: Named): CompileError =>
	new CompileError({ _tag: "UndeclaredDrop", at, dropped })

/** A declaration the previous snapshot and the target do not bear out, at `at`. */
export const misdeclared = (at: SourceLoc, misdeclaration: Misdeclaration): CompileError =>
	new CompileError({ _tag: "Misdeclared", at, misdeclared: misdeclaration })

/** A bound crossed at `at`. */
export const resourceBound = (at: SourceLoc, bound: CompileBound): CompileError =>
	new CompileError({ _tag: "ResourceBound", at, bound })

/** A recursion that admission refused at `at`, for `cause`. */
export const recursionRefused = (at: SourceLoc, cause: RecursionRefusal): CompileError =>
	new CompileError({ _tag: "RecursionRefused", at, cause })

/** A derived relation that derived analysis refused at `at`, for `cause`. */
export const derivedRefused = (at: SourceLoc, cause: DerivedRefusal): CompileError =>
	new CompileError({ _tag: "DerivedRefused", at, cause })

/**
 * The same refusal reported at `at`: a refusal of the user's description or program found where `at` names it. An
 * artifact's refusal names no source location, so it stays as it is.
 */
export const reportedAt = (e: CompileError, at: SourceLoc): CompileError => {
	const reason = located(e.reason)
	switch (reason.kind) {
		case "artifact":
			return e
		case "keys":
			return new CompileError({
				...reason.reason,
				keys: mapNonEmpty(reason.reason.keys, (k) => ({ ...k, at }))
			})
		case "sourced":
			return new CompileError({ ...reason.reason, at })
	}
}

/**
 * Whether `value` is a CompileError: an instance of the class, whose one constructor holds its reason, so an Error that
 * only carries the tag is none.
 */
export const isCompileError = (value: unknown): value is CompileError =>
	value instanceof CompileError

/** The same refusal found inside the value at `path`: its location's path prefixed by `path`. */
export const within = (e: CompileError, path: Path): CompileError =>
	new CompileError(relocated(e.reason, path))

/** The exact value carriers' refusal words (scalar/values/fault.ts). */
export const valueFaultWords = [
	"decimalNumber",
	"decimalType",
	"decimalSyntax",
	"decimalRange",
	"numericTypmod",
	"numericScale",
	"numericOverflow",
	"numericInfinity",
	"numericNaN",
	"numericBound",
	"moneyType",
	"moneyRange",
	"moneySpecial",
	"integerType",
	"integerRange",
	"instantRange",
	"floatType",
	"float4Inexact",
	"float4Overflow",
	"float4Underflow",
	"boolType",
	"uuidSyntax",
	"dateSyntax",
	"inetSyntax",
	"cidrSyntax",
	"cidrHostBits",
	"textType",
	"textNul",
	"textSurrogate",
	"textNotNfc",
	"textBytes",
	"byteaType",
	"byteaLength",
	"byteaBound",
	"byteaUtf8",
	"byteaCollision",
	"byteaChanged",
	"byteaLiteral",
	"sha256Value",
	"sha256Syntax",
	"codeHandle",
	"codeSubset",
	"bitType",
	"bitMember",
	"rangeType",
	"rangeEndpoint",
	"rangeOrder",
	"rangeWidth",
	"vectorType",
	"vectorDimensions",
	"vectorNonFinite",
	"vectorNorm",
	"searchLiteral",
	"untypedLiteral",
	"variantType",
	"variantTag",
	"factShape"
] as const
export type ValueFault = (typeof valueFaultWords)[number]
/** A codec's refusal words: the value faults and the null ban (codec/fault.ts). */
export type CodecFault = ValueFault | "nullValue"
/**
 * The engine's classification of a transient refusal, which the shell turns into the reason class of its
 * TransientFailure (adapter/outcomes classifyServerError): a concurrent transaction's work met the attempt. Each
 * carries the facts every occurrence of it has, the relation and the constraint involved where it has them. Every write
 * runs READ COMMITTED, borrow-checked (analysis/isolation/borrows.ts), and no transaction runs SERIALIZABLE, so none
 * meets 40001.
 * - `Deadlock`: SQLSTATE 40P01: this transaction and a concurrent one each waited for a lock the other held.
 * - `LockTableFull`: SQLSTATE 53200 at the call's borrow statement: the server's shared lock table, which holds
 *   max_locks_per_transaction × (max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2
 *   + max_prepared_transactions) locked objects for every session at once, had no room for the advisory lock of one of
 *   the call's locks (write/borrow/function.ts), the locks other transactions held taking the rest: sessions grizzle
 *   does not serve, or a server below the installation's least max_locks_per_transaction, since every transaction of
 *   the installation holds at most max_locks_per_transaction entries, escalating past its budget. The call run again
 *   meets a table they have released.
 * - `LookupMoved`: a row of `relation` the call's borrow statement read to key its locks, at its snapshot, before the
 *   lock the row is held under (core/certificate.ts KeySite `held`), a concurrent transaction moved and committed before
 *   that lock was taken: the call's guard (write/borrow/statement.ts buildGuard), reading it again once every lock is
 *   taken, found it keys a lock the call does not hold at its mode. The call run again reads it under the lock.
 * - `PutTargetConflict`: a put into `relation` deleted the fact at its key, and a concurrent transaction then committed
 *   a fact at that key: met as a conflict on the put's insert, or as the unique violation a MERGE raised there.
 * - `UnseenOccupant`: an insert into `relation` met, at the unique or exclusion object `constraint`, a fact a concurrent
 *   transaction committed after the statement's snapshot: the statement's probe of that object saw no occupant there,
 *   so its INSERT ran, and PostgreSQL's own check raised the object's 23505 or 23P01 (write/insert/statement.ts
 *   InsertResult `unseen`). The call run again reads the occupant, and answers as it would after that commit: a repeat
 *   where the occupant is the requested fact, else the object's law refused, witnessed by the key the call submitted.
 */
export type TransientReason =
	| { readonly _tag: "Deadlock" }
	| { readonly _tag: "LockTableFull" }
	| { readonly _tag: "LookupMoved"; readonly relation: string }
	| { readonly _tag: "PutTargetConflict"; readonly relation: string }
	| { readonly _tag: "UnseenOccupant"; readonly relation: string; readonly constraint: string }
export type TransientTag = TransientReason["_tag"]

/**
 * A codec's refusal as a reason: its fault word as its tag, which is all it states (never the value), so
 * Effect.catchReason reaches each word.
 */
export interface CodecReason {
	readonly _tag: CodecFault
}

/**
 * Where a value an encoder refused sits: the parameter or member slot `name` (`parameter.field` for a member's field),
 * a whole fact, whose shape belongs to no slot, or a stored relation's field a write computes, which neither the
 * caller's slots nor its facts state (a generated or computed text in no NFC, runtime/write/fill.ts storedComputed, or
 * its column's NFC CHECK's refusal).
 */
export type EncodingPlace =
	| { readonly _tag: "Slot"; readonly name: string }
	| { readonly _tag: "Fact" }
	| { readonly _tag: "Field"; readonly relation: string; readonly field: string }

/** How a refusal's message names where its value sits: a slot's value, a stored field's, or a value of a fact. */
const placeText = (place: EncodingPlace): string => {
	switch (place._tag) {
		case "Slot":
			return `the value of ${place.name}`
		case "Field":
			return `the value of ${place.relation}.${place.field}`
		case "Fact":
			return "a value"
	}
}

/**
 * A fact or parameter that fails its codec. `reason` is the codec's fault (CodecReason), never the value, and `place`
 * where the refused value sits. Its message names both, never the value.
 */
export class EncodingFailure extends Error {
	readonly _tag = "EncodingFailure" as const
	readonly reason: CodecReason
	readonly place: EncodingPlace

	constructor(fields: { readonly reason: CodecReason; readonly place: EncodingPlace }) {
		super(`${placeText(fields.place)} was refused: ${fields.reason._tag}`)
		this.reason = fields.reason
		this.place = fields.place
	}

	static {
		Object.defineProperty(this.prototype, "name", {
			value: "EncodingFailure",
			writable: true,
			configurable: true
		})
	}

	static make(fields: {
		readonly reason: CodecReason
		readonly place: EncodingPlace
	}): EncodingFailure {
		return new EncodingFailure(fields)
	}
}
