/** What the property of refusal-texts.test.ts reads: each arm of a closed cause, and its facts beside the sentence its site wrote. */

import { Array as Arr, Record as Rec } from "effect"
import type {
	TermFault,
	TermGap,
	Malformation,
	UnsupportedCapability
} from "#compiler/core/causes.ts"

/** A refusal's cause, a malformation or a capability the compiler lacks, by its facts. */
export type RefusalCause =
	| { readonly kind: "malformation"; readonly what: Malformation }
	| { readonly kind: "capability"; readonly capability: UnsupportedCapability }

/** A cause beside the sentence its refusal site wrote in words before the cause held its facts. */
interface RefusalText {
	readonly reason: RefusalCause
	readonly sentence: string
}

/** An arm of a closed cause: its family, the cause it is an arm of, and its kind. */
type RefusalArm =
	| { readonly family: "term"; readonly kind: TermFault["kind"] }
	| { readonly family: "termGap"; readonly kind: TermGap["kind"] }

/** Every arm of TermFault (MalformedDescription term), complete by its type. */
const termFaultKinds: { readonly [K in TermFault["kind"]]: K } = {
	wanted: "wanted",
	epochDaysExact: "epochDaysExact",
	missing: "missing",
	translateLiteral: "translateLiteral",
	translateMap: "translateMap",
	unknownClosed: "unknownClosed",
	payloadField: "payloadField",
	exactBesidePlain: "exactBesidePlain",
	unlikeOperands: "unlikeOperands",
	retype: "retype",
	leadingLiteral: "leadingLiteral",
	literalWithoutTerm: "literalWithoutTerm",
	exactDigits: "exactDigits",
	searchDocumentType: "searchDocumentType",
	searchConfiguration: "searchConfiguration",
	emptySearchDocument: "emptySearchDocument",
	searchWeight: "searchWeight",
	rosterSets: "rosterSets",
	keyTermCount: "keyTermCount",
	keyTerms: "keyTerms",
	undeclaredFunction: "undeclaredFunction",
	functionReturns: "functionReturns",
	functionArguments: "functionArguments",
	functionArgumentType: "functionArgumentType",
	variantSubject: "variantSubject",
	armField: "armField",
	armValue: "armValue",
	madeField: "madeField",
	casesArms: "casesArms",
	casesTerm: "casesTerm",
	finiteByType: "finiteByType",
	withinBounds: "withinBounds",
	arity: "arity",
	widthBucketArity: "widthBucketArity",
	bareLiteral: "bareLiteral",
	literalArgument: "literalArgument",
	payloadPattern: "payloadPattern",
	instantInput: "instantInput"
}

/** Every arm of TermGap (UnsupportedOperation term), complete by its type. */
const termGapKinds: { readonly [K in TermGap["kind"]]: K } = {
	closedRead: "closedRead",
	functionCall: "functionCall",
	storedOnly: "storedOnly",
	widening: "widening",
	conversion: "conversion",
	noOperation: "noOperation",
	sign: "sign",
	netContainment: "netContainment",
	wallMicros: "wallMicros",
	textSearch: "textSearch",
	setAlgebra: "setAlgebra",
	singleton: "singleton",
	rosterSet: "rosterSet",
	volatileTerm: "volatileTerm",
	lacks: "lacks",
	castNone: "castNone",
	castUnlike: "castUnlike",
	castSubset: "castSubset",
	castBound: "castBound",
	castLexical: "castLexical",
	cosine: "cosine",
	allocation: "allocation",
	emptyPattern: "emptyPattern",
	unseenPattern: "unseenPattern",
	ownPackage: "ownPackage",
	textFunctionQuery: "textFunctionQuery",
	textDocumentQuery: "textDocumentQuery",
	floatCheck: "floatCheck",
	checkOperation: "checkOperation"
}

/** Every arm of the closed causes whose sites wrote a sentence, each of its family. */
export const refusalArms: ReadonlyArray<RefusalArm> = [
	...Arr.map(Rec.values(termFaultKinds), (kind): RefusalArm => ({ family: "term", kind })),
	...Arr.map(Rec.values(termGapKinds), (kind): RefusalArm => ({ family: "termGap", kind }))
]

/** The arm a cause is, by its family and its kind: the key refusalTexts' entries are found by. */
export const armKey = (reason: RefusalCause): string => {
	if (reason.kind === "capability") {
		return reason.capability.kind === "term"
			? `termGap:${reason.capability.gap.kind}`
			: reason.capability.kind
	}
	const what = reason.what
	if (what.kind === "term") {
		return `term:${what.fault.kind}`
	}
	return what.kind
}

/**
 * The facts of each arm and each branch of a sentence its facts choose (a bound or none, a closed id or none, every key
 * read), each beside the sentence its site wrote, as main rendered it from the same facts when the site held a sentence.
 */
export const refusalTexts: ReadonlyArray<RefusalText> = [
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "missing", missing: { kind: "argument", index: 2, fn: "abs" } }
			}
		},
		sentence: "argument 2 for abs"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "translateLiteral", which: "from", got: "param" } }
		},
		sentence:
			"a text literal as translate's from, which states its map when the schema compiles, not a param"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: { kind: "closedRead", read: "C.at", why: "domainPredicate" }
			}
		},
		sentence: "C.at here: a domain predicate reads no closed relation of the schema"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "unknownClosed", relation: "Grade" } }
		},
		sentence: 'a closed relation named "Grade"'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "number" }, got: "text" } }
		},
		sentence: "a number, not text"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "exactBesidePlain" } } },
		sentence:
			"operands of one type: an exact value beside a plain value of its family; Type.cast the exact one into the plain one's type"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "storedOnly", type: "bytea" } }
		},
		sentence:
			"storage: bytea is stored only, read whole as a head or a written value, so no scalar operation, rule, selection or filter reads it"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "leadingLiteral" } } },
		sentence: "a term here: a literal takes the type of the term it meets and never stands first"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "unlikeOperands", against: "int4", term: "text" } }
		},
		sentence: "operands of one type: int4 never meets text without Type.base"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "retype", from: "int4", to: "text" } }
		},
		sentence: "a retype within one base carrier: int4 is of another than text"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "widening", from: "int8", to: "int4" } }
		},
		sentence: "no widening of int8 into int4"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: { kind: "noOperation", fn: "gcd", carriers: ["int4", "text"] }
			}
		},
		sentence: "gcd: PostgreSQL has no gcd over int4, text that grizzle admits"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "noOperation", fn: "abs", carriers: ["text"] } }
		},
		sentence: "abs: PostgreSQL has no abs over text that grizzle admits"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "exactDigits", fn: "mul" } }
		},
		sentence: "numeric operands of mul, whose exact result has the digits they bound"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "searchDocumentType", fn: "rank" } }
		},
		sentence:
			"rank's search document, whose type is the configuration it is parsed under, which its typing states"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "text", fn: "startsWith" }, got: "int4" }
			}
		},
		sentence: "a text term for startsWith, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "textOperand", fn: "startsWith" }, got: "int4" }
			}
		},
		sentence: "a text operand for startsWith, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "floatBits" }, got: "int4" } }
		},
		sentence: "a float4 or float8 term for floatBits, not int4"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: { kind: "netContainment", spelling: "Net.within", got: "text" }
			}
		},
		sentence: "netContainment: Net.within reads an inet or a cidr on each side, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "sha256" }, got: "int4" } }
		},
		sentence: "a bytea or text term for sha256, not int4"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "wallMicros", instant: "x" } }
		},
		sentence:
			"Time.wall over an instant's microseconds: it reads milliseconds since the Unix epoch, Type.cast(Num.div(Type.base(x), 1000n), int8)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "wallMillis" }, got: "text" } }
		},
		sentence: "an int8 term of milliseconds since the Unix epoch for Time.wall, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "wallZone" }, got: "text" } }
		},
		sentence:
			"a closed id of a zone roster, closed.zones(name, zones), for Time.wall's zone, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "epochDay" }, got: "text" } }
		},
		sentence: "a date term for Time.epochDay, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "epochDays" }, got: "text" } }
		},
		sentence: "an int4 or int8 term of days after 1970-01-01 for Time.dateOfEpochDay, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "epochDaysExact", got: "exact" } }
		},
		sentence:
			"an int4 or int8 term of days after 1970-01-01 for Time.dateOfEpochDay, not exact: cast an exact integer into one, Type.cast(n, int8)"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "searchConfiguration", configurations: ["simple", "english"] }
			}
		},
		sentence:
			"a text search configuration of pg_catalog's as textDocument's first argument: simple, english"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "emptySearchDocument" } }
		},
		sentence: "a search document of at least one part, each a weight label and a text term"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "searchWeight" } } },
		sentence: "a weight label of a search document's part: A, B, C or D"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "missing", missing: { kind: "searchPartText" } } }
		},
		sentence: "a text term of a search document's part"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "searchPart" }, got: "int4" } }
		},
		sentence: "a text term of a search document's part, not int4"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "textSearch", fn: "rank", got: "text" } }
		},
		sentence: "textSearch: rank reads a search document, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "query", fn: "rank" }, got: "int4" }
			}
		},
		sentence: "a query's text for rank, not int4"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "setAlgebra", fn: "union", type: "int4" } }
		},
		sentence: "setAlgebra: int4 has no union; it is a set over a roster's"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "singleton", type: "int4" } }
		},
		sentence: "setAlgebra: int4 has no singleton; it is a closed id's"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "rosterSets", fn: "union", a: "A", b: "B" } }
		},
		sentence: "sets of one roster for union: A never meets B"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "keyTermCount" } } },
		sentence: "a term per key field, and no more"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: {
					kind: "wanted",
					want: { kind: "keyField", field: "id", type: "int4" },
					got: "text"
				}
			}
		},
		sentence: "a term of key field id's type int4, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "keyTerms", count: 2, relation: "R", read: "at" } }
		},
		sentence: "2 key terms for R.at, one per key field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "keyTerms", count: 2, relation: "R", read: "has" } }
		},
		sentence: "2 key terms for R.has, one per key field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "payloadField", relation: "R", field: "x" } }
		},
		sentence: 'a payload field of R named "x"'
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "functionCall", fn: "f", why: "host" } }
		},
		sentence:
			"a call of declared function f: PostgreSQL alone evaluates a declared function, and the host evaluates a check, a domain predicate and a generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "functionCall", fn: "f", why: "builder" } }
		},
		sentence:
			"a call of declared function f: a builder types its term over its operands, which hold any call already built"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "undeclaredFunction", fn: "f" } }
		},
		sentence: "a declared function of the schema; f is none"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "functionReturns", fn: "f", returns: "setof R" } }
		},
		sentence: "a declared function that returns a value as a term; f returns setof R"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "volatileTerm", fn: "f" } }
		},
		sentence:
			"an immutable or stable function as a term, a function of its operands; f is volatile, which a match calls as a source"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: {
					kind: "functionArguments",
					fn: "f",
					declared: ["a", "b"],
					missing: ["b"],
					stray: ["c"]
				}
			}
		},
		sentence: "the arguments of function f, a, b; b is missing, c is none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "functionArguments", fn: "f", declared: [], missing: [], stray: ["c"] }
			}
		},
		sentence: "the arguments of function f, none; c is none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "functionArgumentType", fn: "f", arg: "r", type: "relation R" }
			}
		},
		sentence: "a function of value arguments as a term; f takes relation R at r"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "argument", arg: "a", type: "int4" }, got: "text" }
			}
		},
		sentence: "a term of argument a's type int4, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "keyTerms", count: 2, relation: "R", read: "row" } }
		},
		sentence: "2 key terms for R.row, one per key field but the last"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: { kind: "rosterSet", relation: "R", field: "k", type: "int4" }
			}
		},
		sentence: "a set over a roster: R's last key field k is int4, no closed id"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "predicate" }, got: "int4" } }
		},
		sentence: "a predicate, not int4"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "literalWithoutTerm" } } },
		sentence:
			"a literal that meets no term: an integer, a bigint, a Numeric, a Money, a boolean or a string"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "missing", missing: { kind: "operand", fn: "eq" } } }
		},
		sentence: "an operand for eq"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: { kind: "lacks", capability: "ordering", type: "bool", fn: "lt" }
			}
		},
		sentence: "ordering: bool has no lt"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "variantSubject", op: "is" } }
		},
		sentence: "a variant's is of one subject"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "variantValue", op: "is" }, got: "int4" }
			}
		},
		sentence: "a variant's is of a variant's value, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "armField", field: "x", handle: "a", variant: "V" } }
		},
		sentence: "the field x of an arm a of variant V"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "armValue", handle: "a" } }
		},
		sentence: "a value of an arm a of a variant, one term for each of its fields"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "madeField", field: "x", type: "S", got: "T" } }
		},
		sentence:
			"a made value's field x of S, a value within its subset: T is not, and a value of the subset comes from a value of that subset"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "casesArms", subject: { kind: "noClosedId", type: "int4" } }
			}
		},
		sentence:
			"a cases over a closed id, one arm for each handle it takes, in its roster's order: int4 is no closed id"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "casesArms", subject: { kind: "handles", handles: ["a", "b"] } }
			}
		},
		sentence:
			"a cases over a closed id, one arm for each handle it takes, in its roster's order: a, b"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "casesTerm" } } },
		sentence: "a term in some branch of a cases, which its type is read from"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "conversion", from: "int4", to: "text" } }
		},
		sentence: "no conversion of int4 into text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "within" }, got: "text" } }
		},
		sentence: "Num.within over a number, not text"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "withinBounds" } } },
		sentence: "Num.within's bounds: two finite literals"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "castNone", from: "int4", to: "bytea" } }
		},
		sentence: "cast: PostgreSQL has no cast from int4 to bytea that grizzle admits"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "castUnlike", from: "int4", to: "bytea" } }
		},
		sentence: "cast: int4 and bytea are different types with no cast between them"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "castSubset", from: "T", to: "S" } }
		},
		sentence:
			"cast: into S, a closed id of a subset T is not within: no cast narrows a subset, and a value of the subset comes from a value of that subset"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "castBound", from: "numeric", to: "numeric(4, 2)" } }
		},
		sentence:
			"cast: into numeric(4, 2), a computed numeric's bound, which no conversion rounds into: its operand's bounds prove no value of numeric within it; cast into numeric, or into numeric(p, s) under a guard that proves the value fits"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "castLexical", to: "uuid", repeat: 1000 } }
		},
		sentence:
			"cast: uuid has no lexical form a text parses into; the forms are an integer type's, an exact integer's, numeric(p, s) with 0 <= s <= p and at most 1000 digits on either side of its point, float8's, bool's and date's; Text.parseNumeric(x) reads any decimal text into numeric exactly"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "arity", expected: 2, fn: "abs", got: 3 } }
		},
		sentence: "2 argument(s) for abs, not 3"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "bareLiteral", fn: "least" } }
		},
		sentence: "least takes terms or parameters, never a bare literal"
	},
	{
		reason: { kind: "capability", capability: { kind: "term", gap: { kind: "cosine" } } },
		sentence: "vectorDistance: cosine distance is defined only over a vector"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "numeric", fn: "round" }, got: "text" }
			}
		},
		sentence: "a numeric term for round, not text"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "sign", type: "text" } }
		},
		sentence: "sign: PostgreSQL has no sign over text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "literalArgument", fn: "widthBucket" } }
		},
		sentence: "widthBucket takes a term or a parameter, never a literal"
	},
	{
		reason: { kind: "malformation", what: { kind: "term", fault: { kind: "widthBucketArity" } } },
		sentence: "4 argument(s) for widthBucket"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "count" }, got: "text" } }
		},
		sentence: "an integer count, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "wanted", want: { kind: "range" }, got: "int4" } }
		},
		sentence: "a range term, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "instantInput", what: "literal" } }
		},
		sentence:
			"a literal of a caller's type; an instant is the database's alone, stamped by the insert that adds its row or read from a stored one, never a value a caller states"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "ownPackage", predicate: "nearest" } }
		},
		sentence: "nearest: lowered by its own package, not the scalar catalogue"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "regex", what: "Text.matches" },
					limit: 100,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"Text.matches in a query over a text whose pattern bounds it within 100 bytes: PostgreSQL's regex engine widens its subject to four bytes for every byte and refuses past 1 GB, and a read never fails on a value; the subject's pattern bounds no length, so bound it, or read it in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "regex", what: "Text.matches" },
					limit: 100,
					bound: { kind: "bounded", bytes: 400 }
				}
			}
		},
		sentence:
			"Text.matches in a query over a text whose pattern bounds it within 100 bytes: PostgreSQL's regex engine widens its subject to four bytes for every byte and refuses past 1 GB, and a read never fails on a value; the subject's pattern bounds it at 400 bytes, so bound it, or read it in a domain predicate, row check or generated field"
	},
	{
		reason: { kind: "capability", capability: { kind: "term", gap: { kind: "emptyPattern" } } },
		sentence:
			"a pattern of at least one value: the closed relation it reads holds no row, so the match could never be stated"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "unseenPattern", what: "param" } }
		},
		sentence:
			"a pattern whose every value is seen when the schema compiles: matches's pattern is a text literal, a closed relation's str.pattern payload (C.at) or a Logic.cond of them, each value admitted inside PostgreSQL's regex compile space; a param can be any text, so no measure bounds it"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "payloadField", relation: "R", field: "p" } }
		},
		sentence: 'a payload field of R named "p"'
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "payloadPattern", relation: "R", field: "p", type: "text" }
			}
		},
		sentence:
			"a str.pattern payload as matches's pattern, whose values the schema admits as patterns: R.p is text"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "concat" },
					limit: 9,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"concat in a query over texts whose patterns bound the concatenation within 9 bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; an operand's pattern bounds no length, so bound them, compare a text with the concatenation, which a query decides over texts of any length, or concatenate in a domain predicate, row check, generated field or fold"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "concat" },
					limit: 9,
					bound: { kind: "bounded", bytes: 12 }
				}
			}
		},
		sentence:
			"concat in a query over texts whose patterns bound the concatenation within 9 bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the operands' patterns bound it at 12 bytes, so bound them, compare a text with the concatenation, which a query decides over texts of any length, or concatenate in a domain predicate, row check, generated field or fold"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "replace" },
					limit: 9,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"replace in a query over texts whose patterns bound its result within 9 bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the subject's or the replacement's pattern bounds no length, so bound them, or replace in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "replace" },
					limit: 9,
					bound: { kind: "bounded", bytes: 12 }
				}
			}
		},
		sentence:
			"replace in a query over texts whose patterns bound its result within 9 bytes: it allocates its result, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the operands' patterns bound it at 12 bytes, so bound them, or replace in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "translate" },
					limit: 9,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"translate in a query over a text whose pattern bounds it within 9 bytes: PostgreSQL's translate allocates four bytes for every byte of its operand and refuses past 1 GB, and a read never fails on a value; the operand's pattern bounds no length, so bound it, or translate in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "translate" },
					limit: 9,
					bound: { kind: "bounded", bytes: 12 }
				}
			}
		},
		sentence:
			"translate in a query over a text whose pattern bounds it within 9 bytes: PostgreSQL's translate allocates four bytes for every byte of its operand and refuses past 1 GB, and a read never fails on a value; the operand's pattern bounds it at 12 bytes, so bound it, or translate in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "lower" },
					limit: 9,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"lower in a query over a text whose pattern bounds its lowercase within 9 bytes: lower allocates its result, up to three halves of its operand's bytes, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the operand's pattern bounds no length, so bound it, or lower in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "lower" },
					limit: 9,
					bound: { kind: "bounded", bytes: 12 }
				}
			}
		},
		sentence:
			"lower in a query over a text whose pattern bounds its lowercase within 9 bytes: lower allocates its result, up to three halves of its operand's bytes, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the operand's lowercase may take 12 bytes, so bound it, or lower in a domain predicate, row check or generated field"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "textQuery", fn: "matchesQuery", strings: 7 },
					limit: 9,
					bound: { kind: "unbounded" }
				}
			}
		},
		sentence:
			"matchesQuery in a query over a text whose pattern bounds it within 9 bytes: PostgreSQL refuses a query whose operands pass 7 bytes, and a read never fails on a value; the query's pattern bounds no length, so bound it by its type or by Logic.when(Num.within(Text.octetLength(q), 0, 9), ...)"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "term",
				gap: {
					kind: "allocation",
					allocation: { kind: "textQuery", fn: "matchesQuery", strings: 7 },
					limit: 9,
					bound: { kind: "bounded", bytes: 12 }
				}
			}
		},
		sentence:
			"matchesQuery in a query over a text whose pattern bounds it within 9 bytes: PostgreSQL refuses a query whose operands pass 7 bytes, and a read never fails on a value; the query's pattern bounds it at 12 bytes, so bound it by its type or by Logic.when(Num.within(Text.octetLength(q), 0, 9), ...)"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "textFunctionQuery", fn: "utf16Length" } }
		},
		sentence:
			"utf16Length in a query: it exists only in domain predicates and row checks, because queries have no text functions"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "textFunctionQuery", fn: "charLength" } }
		},
		sentence:
			"charLength in a query: it exists only in domain predicates and row checks, because queries have no text functions"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "textDocumentQuery" } }
		},
		sentence:
			"textDocument in a query: a search document is a generated field's, which PostgreSQL parses where it writes its row, and a query matches and ranks the document the field stores"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "checkOperation", fn: "power" } }
		},
		sentence:
			"power in a domain predicate or row check: a check admits the operations the host evaluates for the DomainLiteral check, which are comparisons, between, in, boolean composition, abs, sign, arithmetic, Logic.cond, Logic.when, casts, charLength, octetLength, utf16Length, range endpoints, greatest and the set algebra"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "floatCheck", fn: "add", type: "float8" } }
		},
		sentence:
			"add over float8 in a domain predicate or row check: float arithmetic renders through a scalar subquery and money arithmetic through money's STABLE cast to numeric, and a CHECK holds neither"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "translateMap", map: { kind: "length", from: 2, to: 3 } }
			}
		},
		sentence:
			"from and to of one length in characters, which replaces each character of from by one of to and deletes none: from holds 2 and to 3"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "translateMap", map: { kind: "characters" } } }
		},
		sentence:
			"from and to of text characters: no NUL and no unpaired surrogate, which no text holds"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "translateMap", map: { kind: "repeated", character: "a" } }
			}
		},
		sentence:
			'from holding each character once: "a" is repeated, and PostgreSQL maps a repeated character by its first occurrence alone'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "finiteByType", type: "int4" } }
		},
		sentence:
			"Num.isFinite over a term that may be NaN or infinite, not int4, which is finite by its type"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "term",
				fault: { kind: "wanted", want: { kind: "guard", guard: "Num.nonzero" }, got: "text" }
			}
		},
		sentence: "Num.nonzero over a number, not text"
	}
]
