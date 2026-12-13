/** What the property of refusal-texts.test.ts reads: each arm of a closed cause, and its facts beside the sentence its site wrote. */

import { Array as Arr, Record as Rec } from "effect"
import type {
	BuilderFault,
	DeclarationFault,
	TermFault,
	TermGap,
	ApproximateGap,
	CheckFault,
	CheckGap,
	LoweringFault,
	LoweringGap,
	AnalysisFault,
	NavigationFault,
	AnalysisGap,
	SchemaFault,
	SchemaGap,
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
	| { readonly family: "schemaGap"; readonly kind: SchemaGap["kind"] }
	| { readonly family: "schema"; readonly kind: SchemaFault["kind"] }
	| { readonly family: "analysisGap"; readonly kind: AnalysisGap["kind"] }
	| { readonly family: "navigation"; readonly kind: NavigationFault["kind"] }
	| { readonly family: "analysis"; readonly kind: AnalysisFault["kind"] }
	| {
			readonly family: "loweringGap"
			readonly kind: Extract<
				LoweringGap["kind"],
				"pageUnion" | "pageSeek" | "precondition" | "nativeCast"
			>
	  }
	| { readonly family: "lowering"; readonly kind: LoweringFault["kind"] }
	| { readonly family: "term"; readonly kind: TermFault["kind"] }
	| { readonly family: "termGap"; readonly kind: TermGap["kind"] }
	| { readonly family: "builder"; readonly kind: BuilderFault["kind"] }
	| { readonly family: "declaration"; readonly kind: DeclarationFault["kind"] }
	| { readonly family: "approximate"; readonly kind: ApproximateGap["kind"] }
	| { readonly family: "check"; readonly kind: CheckFault["kind"] }
	| { readonly family: "checkGap"; readonly kind: CheckGap["kind"] }
	| {
			readonly family: "malformation"
			readonly kind: Extract<Malformation["kind"], "approximateBy">
	  }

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
	instantInput: "instantInput",
	predicateLeaf: "predicateLeaf",
	unprovedFact: "unprovedFact"
}

/** Every arm of TermGap (UnsupportedOperation term), complete by its type. */
const termGapKinds: { readonly [K in TermGap["kind"]]: K } = {
	closedRead: "closedRead",
	functionCall: "functionCall",
	storedOnly: "storedOnly",
	callPattern: "callPattern",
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
	neverMatches: "neverMatches",
	unseenPattern: "unseenPattern",
	ownPackage: "ownPackage",
	textFunctionQuery: "textFunctionQuery",
	textDocumentQuery: "textDocumentQuery",
	floatCheck: "floatCheck",
	checkOperation: "checkOperation",
	exactSum: "exactSum",
	numericAggregate: "numericAggregate",
	avgMoney: "avgMoney",
	nativeAggregate: "nativeAggregate",
	minMax: "minMax",
	rangeEndpoint: "rangeEndpoint"
}

/** Every arm of BuilderFault (MalformedDescription builder), complete by its type. */
const builderFaultKinds: { readonly [K in BuilderFault["kind"]]: K } = {
	fieldDescriptor: "fieldDescriptor",
	unreadableDescriptor: "unreadableDescriptor",
	undescribedField: "undescribedField",
	termAs: "termAs",
	predicateAs: "predicateAs",
	guardSubject: "guardSubject",
	matchesSubject: "matchesSubject",
	scalarOperand: "scalarOperand",
	literalOperand: "literalOperand",
	unknownOperand: "unknownOperand",
	plainValue: "plainValue",
	literalList: "literalList",
	operands: "operands",
	scale: "scale",
	integerScale: "integerScale",
	terms: "terms",
	sets: "sets",
	singleton: "singleton",
	predicates: "predicates",
	patternSource: "patternSource",
	xsdPatternSource: "xsdPatternSource",
	patternOperand: "patternOperand",
	patternParam: "patternParam",
	translateOperands: "translateOperands",
	translateStrings: "translateStrings",
	queryOperand: "queryOperand",
	searchOperands: "searchOperands",
	searchQuery: "searchQuery",
	wallOperands: "wallOperands",
	replaceWhitespaceOperand: "replaceWhitespaceOperand",
	emptySearchDocument: "emptySearchDocument",
	searchPart: "searchPart",
	searchWeight: "searchWeight",
	guard: "guard",
	whenBranch: "whenBranch",
	rosterMember: "rosterMember",
	rangeOperand: "rangeOperand",
	makeVariant: "makeVariant",
	makeArm: "makeArm",
	makeFields: "makeFields",
	makeFieldNames: "makeFieldNames",
	termCopy: "termCopy",
	keyValueType: "keyValueType",
	keyValuePredicate: "keyValuePredicate",
	keyValues: "keyValues",
	closedPayload: "closedPayload",
	closedField: "closedField"
}

/** Every arm of DeclarationFault (MalformedDescription declaration), complete by its type. */
const declarationFaultKinds: { readonly [K in DeclarationFault["kind"]]: K } = {
	closedRelation: "closedRelation",
	subset: "subset",
	predicateCallback: "predicateCallback",
	predicateBuilt: "predicateBuilt",
	provesObject: "provesObject",
	provesFact: "provesFact",
	domainName: "domainName",
	domainArity: "domainArity",
	unreadableField: "unreadableField",
	descriptorCopy: "descriptorCopy",
	unbrandedDescriptor: "unbrandedDescriptor",
	variantArms: "variantArms",
	armFields: "armFields",
	rangeWidth: "rangeWidth",
	extraArguments: "extraArguments",
	vectorArguments: "vectorArguments",
	vectorDimensions: "vectorDimensions",
	numericTypmod: "numericTypmod",
	searchConfiguration: "searchConfiguration"
}

/** Every arm of ApproximateGap (UnsupportedOperation approximate), complete by its type. */
const approximateGapKinds: { readonly [K in ApproximateGap["kind"]]: K } = {
	parents: "parents",
	enclosingRow: "enclosingRow",
	outer: "outer",
	correlated: "correlated",
	sharedSearch: "sharedSearch",
	pipelined: "pipelined",
	misuse: "misuse",
	source: "source",
	reshaped: "reshaped",
	unknownScore: "unknownScore",
	score: "score",
	operands: "operands",
	rowVectors: "rowVectors",
	queryVector: "queryVector",
	rankedSource: "rankedSource",
	regionVariable: "regionVariable",
	binder: "binder",
	anchoredQuery: "anchoredQuery",
	rankedScan: "rankedScan",
	vectorField: "vectorField",
	dimensions: "dimensions",
	distinctUniverse: "distinctUniverse",
	orderedStream: "orderedStream",
	feedbackUniverse: "feedbackUniverse",
	plainScan: "plainScan"
}

/** Every arm of Malformation whose facts stand in its own arm, complete by its type. */
const malformationKinds: { readonly [K in Extract<Malformation["kind"], "approximateBy">]: K } = {
	approximateBy: "approximateBy"
}

/** Every arm of CheckFault (MalformedDescription check), complete by its type. */
const checkFaultKinds: { readonly [K in CheckFault["kind"]]: K } = {
	notInterior: "notInterior",
	undeclaredInterior: "undeclaredInterior",
	selfSource: "selfSource",
	deltaSource: "deltaSource",
	rowSource: "rowSource",
	undeclaredVariable: "undeclaredVariable",
	unboundVariable: "unboundVariable",
	parentOutside: "parentOutside",
	rowReference: "rowReference",
	rowReferenceHere: "rowReferenceHere",
	paramKinds: "paramKinds",
	incompatibleUses: "incompatibleUses",
	relationHeadings: "relationHeadings",
	uncheckedParam: "uncheckedParam",
	boundConstant: "boundConstant",
	armTypes: "armTypes",
	rangeEndpoints: "rangeEndpoints",
	takeBound: "takeBound",
	channelParam: "channelParam",
	patternParam: "patternParam",
	patternFlags: "patternFlags",
	orderedPage: "orderedPage",
	orderedTake: "orderedTake",
	orderColumn: "orderColumn",
	sharedColumnTypes: "sharedColumnTypes",
	attachmentName: "attachmentName",
	attachedTwice: "attachedTwice",
	parentColumn: "parentColumn",
	parentPerKey: "parentPerKey",
	importParam: "importParam",
	scalarParamRows: "scalarParamRows",
	unwrittenDelta: "unwrittenDelta",
	variantArm: "variantArm",
	fieldlessArm: "fieldlessArm",
	seriesEnd: "seriesEnd",
	rowsFunction: "rowsFunction",
	nestedRows: "nestedRows",
	rowFunction: "rowFunction",
	volatileRow: "volatileRow",
	rowField: "rowField",
	valueArgument: "valueArgument",
	rowsArgument: "rowsArgument",
	nestedArgument: "nestedArgument",
	argumentColumn: "argumentColumn",
	splitArguments: "splitArguments",
	splitText: "splitText",
	separator: "separator",
	undeclaredFunction: "undeclaredFunction",
	functionArguments: "functionArguments",
	argumentType: "argumentType",
	argumentValue: "argumentValue",
	relationParamTerm: "relationParamTerm",
	operands: "operands",
	rangeLiteral: "rangeLiteral",
	rangeTerm: "rangeTerm",
	allenMask: "allenMask",
	emptyAllenMask: "emptyAllenMask",
	pointInLiteral: "pointInLiteral",
	headLiteral: "headLiteral",
	notParent: "notParent",
	paramRead: "paramRead",
	bindMapGuarantee: "bindMapGuarantee",
	variableTypes: "variableTypes",
	bindMap: "bindMap",
	sourceColumn: "sourceColumn",
	armConstants: "armConstants",
	bindTerm: "bindTerm",
	negatedColumn: "negatedColumn",
	correlationKey: "correlationKey",
	rangeArgument: "rangeArgument",
	rangeTypes: "rangeTypes"
}

/** Every arm of CheckGap (UnsupportedOperation check), complete by its type. */
const checkGapKinds: { readonly [K in CheckGap["kind"]]: K } = {
	storedParam: "storedParam",
	searchParam: "searchParam",
	storedRelationField: "storedRelationField",
	noEquality: "noEquality",
	aggregateBesideProducer: "aggregateBesideProducer",
	producers: "producers",
	widening: "widening",
	attachedUnion: "attachedUnion",
	outerTakeBound: "outerTakeBound",
	unionArm: "unionArm",
	sharedArmAttachment: "sharedArmAttachment",
	attachmentColumnType: "attachmentColumnType",
	seriesFilter: "seriesFilter",
	resolvedWithin: "resolvedWithin",
	sha256Text: "sha256Text",
	overCarriers: "overCarriers",
	existenceHere: "existenceHere",
	existenceRegion: "existenceRegion",
	headNegation: "headNegation"
}

/** Every arm of LoweringFault (MalformedDescription lowering), complete by its type. */
const loweringKinds: { readonly [K in LoweringFault["kind"]]: K } = {
	contextFields: "contextFields",
	scalarParam: "scalarParam",
	clockTakeBound: "clockTakeBound",
	deltaField: "deltaField",
	scopeColumn: "scopeColumn",
	valueOutsideDomain: "valueOutsideDomain",
	ambiguousOuter: "ambiguousOuter",
	unresolvedPair: "unresolvedPair",
	unresolvedVariable: "unresolvedVariable",
	producerRange: "producerRange",
	producerRanges: "producerRanges",
	producerEndpoint: "producerEndpoint",
	producerEndpoints: "producerEndpoints",
	rangeOperands: "rangeOperands",
	rangeResult: "rangeResult",
	rangeSide: "rangeSide",
	rangePoint: "rangePoint",
	nativeCarriers: "nativeCarriers",
	operands: "operands",
	searchWeight: "searchWeight",
	searchDocument: "searchDocument",
	searchConfiguration: "searchConfiguration",
	feedbackOutside: "feedbackOutside",
	vectorIn: "vectorIn",
	inOperand: "inOperand",
	distinctConsumer: "distinctConsumer",
	pinnedPlain: "pinnedPlain",
	comparisonOperand: "comparisonOperand",
	connectiveOperand: "connectiveOperand",
	windowColumns: "windowColumns",
	pageRoot: "pageRoot",
	pageOrder: "pageOrder",
	pageTemplate: "pageTemplate",
	feedbackUnion: "feedbackUnion"
}

/** The arms of LoweringGap (UnsupportedOperation lowering) whose sentences this property holds, complete by their type. */
const loweringGapKinds: {
	readonly [
		K in Extract<LoweringGap["kind"], "pageUnion" | "pageSeek" | "precondition" | "nativeCast">
	]: K
} = {
	pageUnion: "pageUnion",
	pageSeek: "pageSeek",
	precondition: "precondition",
	nativeCast: "nativeCast"
}

/** Every arm of AnalysisFault (MalformedDescription analysis), complete by its type. */
const analysisKinds: { readonly [K in AnalysisFault["kind"]]: K } = {
	keyField: "keyField",
	fieldless: "fieldless",
	baseEntry: "baseEntry",
	closedAbove: "closedAbove",
	writtenLeaf: "writtenLeaf",
	closedSlots: "closedSlots",
	naturalCount: "naturalCount",
	domainText: "domainText",
	unlistedVariant: "unlistedVariant",
	derivedRelation: "derivedRelation",
	definitionColumn: "definitionColumn",
	columnType: "columnType",
	definitionField: "definitionField",
	definitionFields: "definitionFields",
	sideField: "sideField",
	armHeading: "armHeading",
	wholeRule: "wholeRule",
	familyRelation: "familyRelation",
	relationField: "relationField",
	predTerm: "predTerm",
	undrawn: "undrawn",
	groupGeneration: "groupGeneration",
	groupWriting: "groupWriting",
	foldMember: "foldMember",
	foldGroup: "foldGroup",
	foldOwner: "foldOwner",
	foldOwnerKey: "foldOwnerKey",
	foldPairs: "foldPairs",
	foldFamily: "foldFamily",
	unnamedDrawn: "unnamedDrawn",
	unfilledAccumulated: "unfilledAccumulated",
	unriddenAccumulated: "unriddenAccumulated",
	drawnTwice: "drawnTwice",
	filledTwice: "filledTwice",
	unknownRelation: "unknownRelation",
	keyOwnership: "keyOwnership",
	countTwice: "countTwice",
	orderedTwice: "orderedTwice",
	domainUse: "domainUse",
	domainLeaf: "domainLeaf",
	fieldLeaf: "fieldLeaf",
	catalogEntries: "catalogEntries"
}

/** Every arm of NavigationFault (MalformedDescription navigation), complete by its type. */
const navigationKinds: { readonly [K in NavigationFault["kind"]]: K } = {
	interiors: "interiors",
	match: "match",
	filter: "filter",
	oneRule: "oneRule",
	unboundFilter: "unboundFilter",
	importedHead: "importedHead",
	filteredHead: "filteredHead",
	unboundVariable: "unboundVariable",
	undeclaredVariable: "undeclaredVariable",
	unplacedRead: "unplacedRead",
	unboundCondition: "unboundCondition"
}

/** Every arm of AnalysisGap (UnsupportedOperation analysis), complete by its type. */
const analysisGapKinds: { readonly [K in AnalysisGap["kind"]]: K } = {
	searchWriting: "searchWriting",
	storedAccumulated: "storedAccumulated",
	storedGenerated: "storedGenerated",
	nativeOp: "nativeOp",
	partialOp: "partialOp",
	numericOp: "numericOp",
	numericCarrier: "numericCarrier",
	nativeCast: "nativeCast",
	stableRule: "stableRule",
	multiplicity: "multiplicity",
	lockClasses: "lockClasses"
}

/** Every arm of SchemaFault (MalformedDescription schema), complete by its type. */
const schemaKinds: { readonly [K in SchemaFault["kind"]]: K } = {
	keyHeld: "keyHeld",
	unitHeadings: "unitHeadings",
	unitSealing: "unitSealing",
	unitNesting: "unitNesting",
	unitLevel: "unitLevel",
	seriesImmutable: "seriesImmutable",
	snapshotLevels: "snapshotLevels",
	extendedDerived: "extendedDerived",
	patternField: "patternField",
	patternColumnField: "patternColumnField",
	unlistedVariant: "unlistedVariant",
	variantAbove: "variantAbove",
	undeclaredRead: "undeclaredRead",
	parameterless: "parameterless",
	contextless: "contextless",
	definitionLevel: "definitionLevel",
	derivedLevel: "derivedLevel",
	slotOwner: "slotOwner",
	slotAbove: "slotAbove",
	slotCount: "slotCount",
	slotKey: "slotKey",
	slotPrefix: "slotPrefix",
	rosterUndeclared: "rosterUndeclared",
	rosterAbove: "rosterAbove",
	statementTwice: "statementTwice",
	higherLevel: "higherLevel",
	derivedStatement: "derivedStatement",
	ordinary: "ordinary",
	statementField: "statementField",
	predNatural: "predNatural",
	handleValue: "handleValue",
	keyedOrdinary: "keyedOrdinary",
	ownerLevel: "ownerLevel",
	countedOwn: "countedOwn",
	wholeKey: "wholeKey",
	mutableInsertion: "mutableInsertion",
	familyInsertion: "familyInsertion",
	closedTransition: "closedTransition",
	rangeTransition: "rangeTransition",
	stepOfKey: "stepOfKey",
	stepNames: "stepNames",
	stepUnkept: "stepUnkept",
	rangeKey: "rangeKey",
	drawnKey: "drawnKey",
	catalogEntry: "catalogEntry",
	emptyBase: "emptyBase",
	distinctFields: "distinctFields",
	armTypes: "armTypes"
}

/** Every arm of SchemaGap (UnsupportedOperation schema), complete by its type. */
const schemaGapKinds: { readonly [K in SchemaGap["kind"]]: K } = {
	keyEquality: "keyEquality",
	sideEquality: "sideEquality",
	storedLiterals: "storedLiterals"
}

/** Every arm of the closed causes whose sites wrote a sentence, each of its family. */
export const refusalArms: ReadonlyArray<RefusalArm> = [
	...Arr.map(Rec.values(termFaultKinds), (kind): RefusalArm => ({ family: "term", kind })),
	...Arr.map(Rec.values(termGapKinds), (kind): RefusalArm => ({ family: "termGap", kind })),
	...Arr.map(Rec.values(builderFaultKinds), (kind): RefusalArm => ({ family: "builder", kind })),
	...Arr.map(Rec.values(declarationFaultKinds), (kind): RefusalArm => ({
		family: "declaration",
		kind
	})),
	...Arr.map(Rec.values(approximateGapKinds), (kind): RefusalArm => ({
		family: "approximate",
		kind
	})),
	...Arr.map(Rec.values(malformationKinds), (kind): RefusalArm => ({
		family: "malformation",
		kind
	})),
	...Arr.map(Rec.values(checkFaultKinds), (kind): RefusalArm => ({ family: "check", kind })),
	...Arr.map(Rec.values(checkGapKinds), (kind): RefusalArm => ({ family: "checkGap", kind })),
	...Arr.map(Rec.values(loweringKinds), (kind): RefusalArm => ({ family: "lowering", kind })),
	...Arr.map(Rec.values(loweringGapKinds), (kind): RefusalArm => ({ family: "loweringGap", kind })),
	...Arr.map(Rec.values(analysisKinds), (kind): RefusalArm => ({ family: "analysis", kind })),
	...Arr.map(Rec.values(navigationKinds), (kind): RefusalArm => ({ family: "navigation", kind })),
	...Arr.map(Rec.values(analysisGapKinds), (kind): RefusalArm => ({ family: "analysisGap", kind })),
	...Arr.map(Rec.values(schemaKinds), (kind): RefusalArm => ({ family: "schema", kind })),
	...Arr.map(Rec.values(schemaGapKinds), (kind): RefusalArm => ({ family: "schemaGap", kind }))
]

/** The arm a cause is, by its family and its kind: the key refusalTexts' entries are found by. */
export const armKey = (reason: RefusalCause): string => {
	if (reason.kind === "capability") {
		if (reason.capability.kind === "schema") {
			return `schemaGap:${reason.capability.gap.kind}`
		}
		if (reason.capability.kind === "analysis") {
			return `analysisGap:${reason.capability.gap.kind}`
		}
		if (reason.capability.kind === "lowering") {
			return `loweringGap:${reason.capability.gap.kind}`
		}
		if (reason.capability.kind === "check") {
			return `checkGap:${reason.capability.gap.kind}`
		}
		if (reason.capability.kind === "approximate") {
			return `approximate:${reason.capability.gap.kind}`
		}
		return reason.capability.kind === "term"
			? `termGap:${reason.capability.gap.kind}`
			: `capability:${reason.capability.kind}`
	}
	const what = reason.what
	if (what.kind === "schema") {
		return `schema:${what.fault.kind}`
	}
	if (what.kind === "navigation") {
		return `navigation:${what.fault.kind}`
	}
	if (what.kind === "analysis") {
		return `analysis:${what.fault.kind}`
	}
	if (what.kind === "lowering") {
		return `lowering:${what.fault.kind}`
	}
	if (what.kind === "check") {
		return `check:${what.fault.kind}`
	}
	if (what.kind === "term") {
		return `term:${what.fault.kind}`
	}
	if (what.kind === "builder") {
		return `builder:${what.fault.kind}`
	}
	if (what.kind === "declaration") {
		return `declaration:${what.fault.kind}`
	}
	return `malformation:${what.kind}`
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
			capability: {
				kind: "term",
				gap: { kind: "callPattern", type: "pattern of a call under isu" }
			}
		},
		sentence:
			"a match's pattern: pattern of a call under isu is read only as Text.matches' pattern, so no operation, comparison, join, head or write reads it"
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
			capability: { kind: "term", gap: { kind: "castLexical", to: "uuid" } }
		},
		sentence:
			"cast: uuid has no lexical form a text parses into; the forms are an integer type's, an exact integer's, numeric(p, s) with 0 <= s <= p, float8's, bool's and date's; Text.parseNumeric(x) reads any decimal text into numeric exactly"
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
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "unreadableDescriptor" } }
		},
		sentence: "a field descriptor whose properties can be read: no refusing proxy"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "fieldDescriptor" } } },
		sentence:
			"a field descriptor: int2, int4, int8, numeric, float4, float8, money, bool, inet, cidr, uuid, str.regex, domain, range, closedId or vector"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: { kind: "termAs", what: "x's operand", how: { kind: "predicate" } }
			}
		},
		sentence: "a term as x's operand, not a predicate"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: {
					kind: "termAs",
					what: "w",
					how: { kind: "headOnly", head: { kind: "aggregate", fn: "count" } }
				}
			}
		},
		sentence:
			"a term as w: r.count(...) is an aggregate, which stands only as a column of a find head; to compute with its result, find it in an interior stage (r.interior) and compute over the variable that matches that column"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: {
					kind: "termAs",
					what: "w",
					how: { kind: "headOnly", head: { kind: "producer", fn: "unnest" } }
				}
			}
		},
		sentence:
			"a term as w: r.unnest(...) is a producer, which stands only as a column of a find head; to compute with its result, find it in an interior stage (r.interior) and compute over the variable that matches that column"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: { kind: "termAs", what: "w", how: { kind: "headOnly", head: { kind: "term" } } }
			}
		},
		sentence:
			"a term as w: a head term, which stands only as a column of a find head; to compute with its result, find it in an interior stage (r.interior) and compute over the variable that matches that column"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: { kind: "termAs", what: "w", how: { kind: "leadingLiteral" } }
			}
		},
		sentence: "a term as w: a literal never stands first"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: { kind: "predicateAs", what: "w", given: { kind: "typed", type: "int4" } }
			}
		},
		sentence: "a predicate as w, or a boolean term: this term is int4"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "builder",
				fault: { kind: "predicateAs", what: "w", given: { kind: "untyped" } }
			}
		},
		sentence: "a predicate as w"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "scalarOperand" } } },
		sentence: "a scalar operand, not a predicate"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "literalOperand" } } },
		sentence: "a term or a parameter here, never a literal"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "unknownOperand" } } },
		sentence: "an operand"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "undescribedField" } }
		},
		sentence: "a field descriptor"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "plainValue", type: "R" } }
		},
		sentence: "a value of a plain SQL type, not R"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "literalList" } } },
		sentence: "a finite list of literals"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "operands", count: "one", fn: "abs" } }
		},
		sentence: "one operand for abs"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "operands", count: "two", fn: "gcd" } }
		},
		sentence: "two operands for gcd"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "operands", count: "three", fn: "between" } }
		},
		sentence: "three operands for between"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "operands", count: "two", fn: "Net.within" } }
		},
		sentence: "two operands for Net.within"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "scale", fn: "round" } }
		},
		sentence: "round(x, scale)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "integerScale", fn: "round" } }
		},
		sentence: "an integer scale for round"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "terms", fn: "greatest" } }
		},
		sentence: "at least one term for greatest"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "sets", fn: "union" } }
		},
		sentence: "two sets for union"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "singleton" } } },
		sentence: "one closed id for singleton"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "predicates", spelled: "Logic.and" } }
		},
		sentence: "one list of predicates: Logic.and([p, q])"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "xsdPatternSource" } }
		},
		sentence: "an XML Schema pattern source string"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "neverMatches", source: "[a-z]" } }
		},
		sentence:
			"a pattern some text matches: the XML Schema pattern [a-z] matches no text value, so the match could never hold"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "matchesSubject" } } },
		sentence: "a term as matches's subject"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "patternOperand" } } },
		sentence:
			"a Pattern as matches's pattern, Text.pattern(source), Text.patternParam(name, flags), or a text term: a string is no pattern"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "patternParam" } } },
		sentence: 'a parameter name and its flags for Text.patternParam: "u", "su", "iu" or "isu"'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "translateOperands" } }
		},
		sentence: "three operands for translate: a text term, from and to"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "translateStrings" } }
		},
		sentence: "strings as translate's from and to, which state its map where the call is written"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "queryOperand", parser: "plain" } }
		},
		sentence: "one operand for plainQuery: its text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "searchOperands", fn: "rank" } }
		},
		sentence: "two operands for rank: a search document and a query"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "searchQuery", fn: "rank" } }
		},
		sentence: "a query Search.websearch or Search.plain made as rank's second operand"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "wallOperands" } } },
		sentence: "two operands for Time.wall: an instant and a zone"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "emptySearchDocument" } }
		},
		sentence: "a search document of at least one part, each [weight, text]"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "searchPart" } } },
		sentence: "a search document's part, [weight, text]: a weight label and a text term"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "searchWeight" } } },
		sentence: "a search document's part's weight, one of A, B, C and D"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "replaceWhitespaceOperand" } }
		},
		sentence: "one operand for replaceWhitespace: a text term"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "rosterMember", roster: "Grade" } }
		},
		sentence: "a descriptor that is no roster's: a member of roster Grade is Grade.handle(member)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "rangeOperand", fn: "lower" } }
		},
		sentence: "lower(range)"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "makeVariant" } } },
		sentence: "a variant's descriptor as make's variant"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "makeArm", variant: "V", handles: ["a", "b"] } }
		},
		sentence: "a handle of an arm of variant V as make's arm (a, b)"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "makeFields" } } },
		sentence: "make's fields whose properties can be read"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "makeFieldNames", handle: "a", fields: ["x", "y"] } }
		},
		sentence: "make's fields, exactly the arm a's: x, y"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "whenBranch", fn: "when" } }
		},
		sentence: "a function of the guarded subject as when's branch"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "keyValueType", field: "k" } }
		},
		sentence: "a key value of k's type at its position"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "keyValuePredicate", field: "k" } }
		},
		sentence: "a key value of k, not a predicate"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "keyValues", read: "R.at", count: 2 } }
		},
		sentence: "R.at: 2 key value(s), one per key field in key order"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "closedPayload", relation: "R", given: '"p"' } }
		},
		sentence: 'a payload field of R, a field beside its key, first; "p" is none'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "closedField", relation: "R", field: "p" } }
		},
		sentence: "a field of R; p is none"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "termCopy" } } },
		sentence:
			"a term or predicate a builder made: a copy of one (an object spread) is neither, because a term's phantom types are its builder's"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "predicateLeaf", leaf: "column" } }
		},
		sentence: "a domain predicate reads only its VALUE, not a column reference"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "unprovedFact", fact: "nonzero", domain: "Pos" } }
		},
		sentence:
			"a predicate that proves the declared fact nonzero (VALUE <> 0, VALUE > 0, or a bound that excludes zero): domain Pos declares it, and its predicate does not state it"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "guard" } } },
		sentence:
			"a guard a scalar guard builder made: Num.nonzero, Num.nonnegative, Num.positive, Num.isFinite, Num.within or Text.matches of a literal pattern"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "patternSource" } } },
		sentence: "a pattern source string"
	},
	{
		reason: { kind: "malformation", what: { kind: "builder", fault: { kind: "guardSubject" } } },
		sentence: "a term as a guard's subject"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "builder", fault: { kind: "whenBranch", fn: "whenHolds" } }
		},
		sentence: "a function of the guarded subject as whenHolds's branch"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "exactSum", type: "text" } }
		},
		sentence: "an exact sum over text"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "numericAggregate", type: "text" } }
		},
		sentence: "a numeric aggregate over text"
	},
	{
		reason: { kind: "capability", capability: { kind: "term", gap: { kind: "avgMoney" } } },
		sentence:
			"avg: PostgreSQL does not define AVG(money); an explicit cast to numeric expresses a numeric mean"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "nativeAggregate", fn: "sum", type: "text" } }
		},
		sentence: "sum: text has no native SUM"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "nativeAggregate", fn: "avg", type: "text" } }
		},
		sentence: "avg: text has no native AVG"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "minMax", fn: "max", type: "bool" } }
		},
		sentence: "minMax: PostgreSQL has no max over bool"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "closedRelation" } }
		},
		sentence:
			"a closed relation, built by closed.ordered(name, handles) or closed.unordered(name, handles)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "predicateCallback" } }
		},
		sentence: "a predicate callback (v) => predicate over the value"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "predicateBuilt" } }
		},
		sentence: "a predicate built from Logic's comparisons over the value, or a boolean term"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "provesObject" } }
		},
		sentence: "{ proves: [...] }, the facts the predicate proves"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "provesFact" } }
		},
		sentence: "facts the predicate proves: nonzero, nonnegative or finite"
	},
	{
		reason: { kind: "malformation", what: { kind: "declaration", fault: { kind: "domainName" } } },
		sentence: "a domain name: a declared name, the domain's identity; a name given as a string"
	},
	{
		reason: { kind: "malformation", what: { kind: "declaration", fault: { kind: "domainArity" } } },
		sentence:
			"domain(key, name, base), domain(key, name, base, predicate) or domain(key, name, base, predicate, { proves })"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "numericTypmod" } }
		},
		sentence: "numeric(p, s): its precision and its scale, both declared"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "rangeWidth", over: "date", most: "3652059" } }
		},
		sentence: "a range width over date: a JavaScript integer count of days 1-3652059"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "rangeWidth", over: "int4", most: "2147483647" } }
		},
		sentence: "a range width over int4: a JavaScript integer 1-2147483647"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "declaration",
				fault: { kind: "rangeWidth", over: "int8", most: "9223372036854775807" }
			}
		},
		sentence: "a range width over int8: a bigint 1-9223372036854775807"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "extraArguments", label: "range4" } }
		},
		sentence: "range4: its arguments alone"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "unreadableField" } }
		},
		sentence: "a field descriptor a builder made, whose properties can be read: no refusing proxy"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "declaration",
				fault: { kind: "variantArms", closed: "C", handles: ["a", "b"] }
			}
		},
		sentence: "a variant's arms, each of a handle of C, each once in its order (a, b)"
	},
	{
		reason: { kind: "malformation", what: { kind: "declaration", fault: { kind: "armFields" } } },
		sentence: "an arm's fields, each named once by a declared name"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "declaration",
				fault: { kind: "subset", subset: { kind: "order", closed: "C" } }
			}
		},
		sentence: "a closed id's subset of handles of C, each once in its order, short of every handle"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "declaration",
				fault: { kind: "searchConfiguration", configurations: ["simple"] }
			}
		},
		sentence: "a text search configuration of pg_catalog's: simple"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "vectorArguments" } }
		},
		sentence: "vector(n): the dimensions alone"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "vectorDimensions", most: 16000 } }
		},
		sentence: "vector dimensions: an integer 1-16000"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "subset", subset: { kind: "shape" } } }
		},
		sentence: "a closed id's subset as { only: handles } or { except: handles }"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "subset", subset: { kind: "empty" } } }
		},
		sentence: "a closed id's subset of a nonempty list of handles"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "declaration",
				fault: { kind: "subset", subset: { kind: "handles", closed: "C" } }
			}
		},
		sentence: "a closed id's subset of handles of C"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "subset", subset: { kind: "arity" } } }
		},
		sentence: "closedId(roster) or closedId(roster, { only } or { except })"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "subset", subset: { kind: "unreadable" } } }
		},
		sentence: "a closed id's subset whose properties can be read: no refusing proxy"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "descriptorCopy" } }
		},
		sentence:
			"a field descriptor a builder made: a copy of one (an object spread) is none, because a descriptor's host type is its builder's"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "declaration", fault: { kind: "unbrandedDescriptor" } }
		},
		sentence:
			"a field descriptor a builder made: one of public/fields.ts's, or a str.regex, str.and or str.bytes text"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "rangeEndpoint", type: "T", endpoint: "instant" } }
		},
		sentence:
			"rangeEndpoint: T is an instant, the database's alone, stamped by an insert or read from a stored row, where a range's ends are values a caller states; ranges are over int4, int8, date and domains over them"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "rangeEndpoint", type: "T", endpoint: "money" } }
		},
		sentence: "rangeEndpoint: T is money, for which no range is admitted"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "term", gap: { kind: "rangeEndpoint", type: "T", endpoint: "other" } }
		},
		sentence:
			"rangeEndpoint: T is not an admitted range endpoint; ranges are over int4, int8, date and domains over them"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "parents", parents: ["x"] } }
		},
		sentence:
			"approximateNearest: a source evaluated once per execution; this one reads the parent variable x of an attachment, so the child's candidates for each parent row are a search of their own, which the first release does not run, and one search over every parent's candidates filtered afterwards would hand each parent an arbitrary share"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "parents", parents: ["x", "y"] } }
		},
		sentence:
			"approximateNearest: a source evaluated once per execution; this one reads the parent variables x, y of an attachment, so the child's candidates for each parent row are a search of their own, which the first release does not run, and one search over every parent's candidates filtered afterwards would hand each parent an arbitrary share"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "enclosingRow" } }
		},
		sentence:
			"approximateNearest: a source evaluated once per execution; this one reads a row of the enclosing rule (an import bound to an outer variable), which would run one search per outer row"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "outer", outer: ["n1", "n3"] } }
		},
		sentence:
			"approximateNearest: a source evaluated once per execution; this one reads the outer rows of n1, n3 (an import bound to an outer variable, or an attachment's parent), which would run one search per outer row"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: {
					kind: "correlated",
					attachment: "kids",
					node: "n4",
					parent: "p",
					child: "c",
					search: "n2"
				}
			}
		},
		sentence:
			"approximateNearest: a source evaluated once per execution; the attachment kids (n4) equates its parent's p with the column c of the search n2, bound by the search's own source, so the child's candidates for each parent row would be a search of their own, and one search over every parent's candidates filtered afterwards would hand each parent an arbitrary share"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "sharedSearch", search: "n2", attachment: "kids", node: "n4" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; n2 is read by the attachment kids (n4) and outside its child, and an attachment over an approximate source is a statement of its own, so the two statements would run two searches, which need not retrieve the same set"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "pipelined", attachment: "kids", node: "n4", why: "nested", search: "n2" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (an attachment of an attachment's child is a statement of its own), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "pipelined", attachment: "kids", node: "n4", why: "bytea", search: "n2" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (a child delivering bytea delivers each value in chunks, which no array carries), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "pipelined", attachment: "kids", node: "n4", why: "recursive", search: "n2" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (a recursive child is seeded once from the parent keys), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "pipelined", attachment: "kids", node: "n4", why: "approximate", search: "n2" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (an approximate source evaluates once per execution), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "pipelined", attachment: "kids", node: "n4", why: "attached", search: "n2" }
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (a child with attachments of its own delivers nested sets), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: {
					kind: "pipelined",
					attachment: "kids",
					node: "n4",
					why: "heterogeneous",
					search: "n2"
				}
			}
		},
		sentence:
			"approximateNearest: a search evaluated once per execution; the attachment kids (n4) is a statement of its own (a heterogeneous union delivers one statement per group), which computes the rows it attaches to again in the same snapshot, and those rows read the search n2, so the search would run twice and need not retrieve the same set; query the nearest rows first, then attach to their keys in a second query"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "misuse", use: "recursion", approximate: "n2", consumer: "n7" }
			}
		},
		sentence:
			"recursion: approximate source n2 feeding n7: approximate candidates are not a complete relation, and they never enter recursive feedback"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "misuse", use: "page", approximate: "n2", consumer: "n7" }
			}
		},
		sentence:
			"approximateNearest: approximate candidates n2 under the page n7; exact page membership never rests on approximate retrieval, and two searches need not retrieve the same set"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "misuse", use: "law", approximate: "n2", consumer: "n7" }
			}
		},
		sentence:
			"approximateNearest: approximate candidates n2 in the violation query n7 of a law; approximation never proves a law"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "misuse", use: "derived", approximate: "n2", consumer: "n7" }
			}
		},
		sentence:
			"approximateNearest: approximate candidates n2 in a derived relation's definition, whose stored rows and inherited keys every reader takes as exact evidence"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "aggregate" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is an aggregate rule, whose output is a nonlinear fold rather than a distance of one stored vector"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "union" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a union of rules, which no single index orders"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "take" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a bounded subset, whose own order already selects among the rows"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "approximate" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is another approximate search"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "recursive" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a recursive relation"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "attach" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a query with attachments"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "ordered" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is an ordered delivery"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "step" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a navigation step of a rule's probe"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "call" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a declared function's rows, which no index of a table orders"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "mark" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a rule whose head marks an existence, a column no stored vector's index orders by"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "produce" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a rule whose head produces ranges, facts per binding rather than its projection"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "source", score: "dist", shape: { kind: "node", node: "Window" } }
			}
		},
		sentence:
			"approximateNearest: a source that is one rule's projection, its dist a head term; this source is a Window node"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "reshaped", node: "n5", nodeKind: "Filter" } }
		},
		sentence:
			"approximateNearest: the rule's filters and negations keeping the projection's heading; n5 (Filter) does not"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "unknownScore", score: "dist" } }
		},
		sentence: "approximateNearest: by names dist, a column of the source's heading"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "column", column: "c" } }
			}
		},
		sentence:
			"approximateNearest: by dist names the plain column c, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "param", param: "p" } }
			}
		},
		sentence:
			"approximateNearest: by dist names the parameter p, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "literal" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a literal, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "operation", op: "add(int4,int4)" } }
			}
		},
		sentence:
			"approximateNearest: by dist names the operation add(int4,int4), not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "cast" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a cast, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "cond" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a conditional, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "cases" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a cases, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "variant" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a variant's operation, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "value" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a domain value, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: {
					kind: "score",
					score: "dist",
					label: { kind: "closedAt", relation: "R", field: "f" }
				}
			}
		},
		sentence:
			"approximateNearest: by dist names a read of closed relation R's f, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "closedRow", relation: "R" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a row of closed relation R, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "closedHas", relation: "R" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a membership test of closed relation R, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "score", score: "dist", label: { kind: "call", fn: "f" } }
			}
		},
		sentence:
			"approximateNearest: by dist names a call of declared function f, not Distance.cosine over vectors; approximate retrieval never ranks by an arbitrary score"
	},
	{
		reason: { kind: "capability", capability: { kind: "approximate", gap: { kind: "operands" } } },
		sentence: "approximateNearest: a cosine distance of two operands"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "rowVectors", score: "dist" } }
		},
		sentence:
			"approximateNearest: a distance from one query vector; dist compares two vectors read from rows, neither a field of a match whose key the match fixes to parameters or literals, which no index orders"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "queryVector" } }
		},
		sentence:
			"approximateNearest: a distance between a stored vector the rule matches and one query vector, a parameter, a literal or a field of a match whose key the match fixes to them"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "aggregate" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from an aggregate rule, whose output is a nonlinear fold rather than a distance of one stored vector"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "union" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a union of rules, which no single index orders"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "take" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a bounded subset, whose own order already selects among the rows"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "approximate" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from another approximate search"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "recursive" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a recursive relation"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "attach" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a query with attachments"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "ordered" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from an ordered delivery"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "step" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a navigation step of a rule's probe"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "call" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a declared function's rows, which no index of a table orders"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "mark" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a rule whose head marks an existence, a column no stored vector's index orders by"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "produce" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a rule whose head produces ranges, facts per binding rather than its projection"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedSource", column: "v", shape: { kind: "node", node: "Window" } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a relation the scoring rule matches; it comes from a Window node"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "regionVariable", column: "v" } }
		},
		sentence: "approximateNearest: a variable v of the scoring rule's region"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "binder", column: "v" } }
		},
		sentence:
			"approximateNearest: the ranked vector v bound by exactly one match of a stored relation, and by no equality or outer value, so one index orders it"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "anchoredQuery", column: "v" } }
		},
		sentence:
			"approximateNearest: a query vector of another match than the ranked vector v's; its own match, keyed to one row, holds the vector the search would rank its one row by, which no index search serves"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: {
					kind: "rankedScan",
					column: "v",
					from: { kind: "relation", relationKind: "derived", relation: "R" }
				}
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a stored relation's scan, which an HNSW index serves; it is bound from the derived relation R"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "rankedScan", column: "v", from: { kind: "shape", shape: { kind: "step" } } }
			}
		},
		sentence:
			"approximateNearest: the ranked vector v read from a stored relation's scan, which an HNSW index serves; it is bound from a navigation step of a rule's probe"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "vectorField", relation: "R", field: "e" } }
		},
		sentence: "approximateNearest: a vector field R.e"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "approximate",
				gap: { kind: "dimensions", most: 2000, relation: "R", field: "e", dimensions: 3000 }
			}
		},
		sentence:
			"approximateNearest: an indexed vector of at most 2000 dimensions, HNSW's limit; R.e has 3000, and the compiler never truncates, casts to halfvec or quantizes a vector"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "distinctUniverse", member: "n9" } }
		},
		sentence:
			"approximateNearest: the eligible universe below the ranking read without a set boundary of its own; n9 owes a DISTINCT that would hide the vector column from the HNSW index"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "orderedStream", relation: "R" } }
		},
		sentence: "approximateNearest: the searched relation R read through its ordered stream alone"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "feedbackUniverse" } }
		},
		sentence: "approximateNearest: an eligible universe that reads no recursive feedback"
	},
	{
		reason: { kind: "malformation", what: { kind: "approximateBy", by: "dist" } },
		sentence: 'approximateNearest: by naming a column of the source\'s heading; "dist" is none'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "notInterior", stage: "st" } }
		},
		sentence: 'an interior stage of this rule; "st" is not one'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "undeclaredInterior", stage: "st" } }
		},
		sentence: 'an interior stage the rule declares, not "st"'
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "selfSource" } } },
		sentence: "a self source inside a recursive step only"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "deltaSource", side: "after", relation: "R" } }
		},
		sentence: "a delta source inside a ChangeSet read-back only; delta.after(R) reads a change"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "rowSource" } } },
		sentence: "a row source inside a write filter's membership only; a query reads no row"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "undeclaredVariable", variable: "x", owner: "scope" } }
		},
		sentence: "a variable this rule declares; \"x\" is another scope's or no one's"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "undeclaredVariable", variable: "x", owner: "rule" } }
		},
		sentence: "a variable this rule declares; \"x\" is another rule's or no one's"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "unboundVariable", variable: "x" } }
		},
		sentence:
			"variable x bound by a match: creating a variable with v does not bind it, using it in a match does"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "parentOutside", column: "c" } }
		},
		sentence: "a parent variable inside an attachment's own rules; c is read outside one"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rowReference", reference: "field" } }
		},
		sentence:
			"a rule variable, parameter or literal; a field reference belongs to a row check or a domain predicate"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rowReferenceHere", reference: "value" } }
		},
		sentence:
			"a rule variable, parameter or literal here; a value reference belongs to a domain predicate or a row check"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "paramKinds", param: "p", also: "relation" } }
		},
		sentence: "parameter p as one kind: it is also a relation parameter"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "paramKinds", param: "p", also: "scalar" } }
		},
		sentence: "parameter p as one kind: it is also a scalar parameter"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "paramKinds", param: "p", also: "bound" } }
		},
		sentence: "relation parameter p as one kind: its ChangeSet binds it to a query"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "incompatibleUses", param: "p", first: "int4", second: "text" }
			}
		},
		sentence: "compatible uses of parameter p: it is used as int4 and as text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "relationHeadings", param: "p" } }
		},
		sentence: "one heading for relation parameter p: every use declares the same heading"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "uncheckedParam", param: "p" } }
		},
		sentence: "a use of parameter p: the query names it where none of its uses is checked"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "storedParam", param: "p", type: "bytea" } }
		},
		sentence: "storage: parameter p of bytea, which is stored only and never a parameter"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "searchParam", param: "p", type: "tsvector" } }
		},
		sentence:
			"textSearch: parameter p of tsvector, a search document, which PostgreSQL alone makes, a field holds and no parameter carries"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "storedRelationField", param: "p", field: "b", type: "bytea" }
			}
		},
		sentence:
			"storage: relation parameter p's field b of bytea, which is stored only and never a parameter"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "noEquality", column: "b", type: "bytea", comparedBy: { kind: "correlation" } }
			}
		},
		sentence:
			"equality: column b is bytea, which has no equality: no parent's column correlates with it"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: {
					kind: "noEquality",
					column: "b",
					type: "bytea",
					comparedBy: { kind: "join", variable: "x" }
				}
			}
		},
		sentence:
			"equality: column b is bytea, which has no equality: variable x binds it and no other column"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "noEquality", column: "b", type: "bytea", comparedBy: { kind: "constant" } }
			}
		},
		sentence:
			"equality: column b is bytea, which has no equality: no constant, parameter or term fixes it"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "aggregateBesideProducer" } }
		},
		sentence:
			"aggregate and range producer in one head: a producer yields facts per binding, an aggregate folds them"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "producers" } } },
		sentence: "one range producer per head"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "widening", from: "int4", to: "int8" } }
		},
		sentence: "a widening of int4 into int8"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "attachedUnion" } } },
		sentence: "an attached union of several headings: one attachment delivers one heading"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "outerTakeBound" } } },
		sentence:
			"take bound: a bound per outer variable; take's bound is a positive literal or a parameter"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "unionArm" } } },
		sentence:
			"an arm over a union of several headings: only a query's result delivers each heading group, and an arm would deliver the columns they share alone"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "sharedArmAttachment" } }
		},
		sentence:
			"attachment on an arm of a union whose heading several arms share: a fact can come from several arms, so which arm's attachment it carries is undetermined"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "check", gap: { kind: "attachmentColumnType", column: "c" } }
		},
		sentence:
			"union arm with an attachment whose column c differs in refinement or typmod from the other arms'; cast it to one type with Type.cast"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "seriesFilter" } } },
		sentence:
			"r.series as a relational filter's source: a series is a match of its rule, its element between its ends; compare a value with the ends instead"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "resolvedWithin", limit: 9, bound: { kind: "unbounded" } }
			}
		},
		sentence:
			"r.resolvedWithin over a base and a reference whose patterns bound the target within 9 bytes: its target is built by concatenation, which PostgreSQL refuses past 1 GB, and a read never fails on a value; an operand's pattern bounds no length, so bound them"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "resolvedWithin", limit: 9, bound: { kind: "bounded", bytes: 12 } }
			}
		},
		sentence:
			"r.resolvedWithin over a base and a reference whose patterns bound the target within 9 bytes: its target is built by concatenation, which PostgreSQL refuses past 1 GB, and a read never fails on a value; the operands' patterns bound it at 12 bytes, so bound them"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "sha256Text" } } },
		sentence: "sha256 over text"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "check",
				gap: { kind: "overCarriers", fn: "eq", carriers: ["bytes", "text"] }
			}
		},
		sentence: "eq over bytes, text"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "existenceHere" } } },
		sentence:
			"an existence or a negation here: each is read in a rule's filter, at any depth of it, or in a head term's value"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "existenceRegion" } } },
		sentence: "an existence whose source reads the rule's region beyond the columns it binds"
	},
	{
		reason: { kind: "capability", capability: { kind: "check", gap: { kind: "headNegation" } } },
		sentence: "r.not as a head term: relational negation is a rule-level filter"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "boundConstant", type: "int4", stated: "text" } }
		},
		sentence: "a bound constant of int4, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "armTypes", column: "c", types: ["int4", "text"] } }
		},
		sentence: "arms of one heading with one type per column; c is int4 and text"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "rangeEndpoints" } } },
		sentence: "endpoints of one type for range"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "channelParam", param: "p" } }
		},
		sentence:
			"parameter p bound to a column: a channel is read as the column its import binds it to"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "patternParam", param: "p" } }
		},
		sentence:
			"parameter p read only as Text.matches' pattern: a pattern parameter is no text and binds to nothing but the call's source"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "patternFlags", param: "p", first: "u", second: "iu" } }
		},
		sentence: "one flags per pattern parameter p: it is read under u and under iu"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "orderedPage" } } },
		sentence: "an Ordered query for a page: page reads the completed order of an orderBy"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "orderedTake" } } },
		sentence: "take over an Ordered query"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "orderColumn", column: "c" } }
		},
		sentence:
			"an order column of the query's heading, over a union one common to every arm; c is not one"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "sharedColumnTypes", column: "c", first: "int4", second: "text" }
			}
		},
		sentence: "arms of one query with one type per column they share; c is int4 and text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "attachmentName", name: "a" } }
		},
		sentence: "an attachment name distinct from the parent's columns; a is a column"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "attachedTwice", name: "a" } }
		},
		sentence: "one attachment per name; a is attached twice"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "parentColumn", column: "c" } }
		},
		sentence: "a parent variable of the parent's heading; c is not a column of it"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "parentPerKey", name: "k" } }
		},
		sentence: "one parent variable per head key; k delivers two"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "importParam", param: "p" } }
		},
		sentence:
			"a bind map that binds parameter p: an imported query's parameters are bound completely with bind"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "scalarParamRows", param: "p" } }
		},
		sentence:
			"a term for parameter p, which is used as a scalar; the import binds it to the rows of a query"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "unwrittenDelta", relation: "R", relationKind: "closed" }
			}
		},
		sentence:
			"a delta of an ordinary, stored derived or world relation; R is closed, which nothing writes"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "variantArm", handle: "h" } }
		},
		sentence: "an arm h of a variant for V.arm"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "fieldlessArm", handle: "h" } }
		},
		sentence: "an arm with a field for V.arm; arm h holds none: compare its tag instead, V.tag"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "seriesEnd", end: "first", type: "text" } }
		},
		sentence:
			"an integer for r.series' first end, an int2, int4, int8 or exact integer term; it is text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rowsFunction", fn: "fn", returns: "int4" } }
		},
		sentence: "a declared function that returns rows as a source; fn returns int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "nestedRows", fn: "fn" } }
		},
		sentence:
			"a declared function whose rows a query reads, of values alone; a field of fn's rows holds rows or a row, which another function's body reads"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rowFunction", fn: "fn", returns: "rows" } }
		},
		sentence:
			"a declared function that returns one row, whose fields a query reads; fn returns rows"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "volatileRow", fn: "fn" } }
		},
		sentence:
			"an immutable or stable function, whose one evaluation at its arguments every read of its row's fields shares; fn is volatile"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "rowField", fn: "fn", field: "x", holds: { kind: "missing" } }
			}
		},
		sentence: "a field of fn's row that holds rows of values alone; its row has no field x"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "rowField", fn: "fn", field: "x", holds: { kind: "delivers", type: "row" } }
			}
		},
		sentence:
			"a field of fn's row that holds rows of values alone; x holds row, which another function's body reads"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "valueArgument", argument: "a" } }
		},
		sentence: "a value for argument a, not rows"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rowsArgument", argument: "a" } }
		},
		sentence: "rows for argument a, not a value"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "nestedArgument", fn: "fn", type: "rows", argument: "a" }
			}
		},
		sentence:
			"an argument a query passes, a value or rows of values alone; fn takes rows at a, of a heading a query builds no rows of, which another function's body passes"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "argumentColumn",
					column: "c",
					type: "int4",
					argument: "a",
					delivered: { kind: "missing" }
				}
			}
		},
		sentence: "a query delivering c of int4 for argument a; it delivers no such column"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "argumentColumn",
					column: "c",
					type: "int4",
					argument: "a",
					delivered: { kind: "delivers", type: "text" }
				}
			}
		},
		sentence: "a query delivering c of int4 for argument a; it delivers text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "splitArguments",
					builder: "Text.split",
					names: ["text", "separator"],
					problem: { kind: "stray", stray: ["x"] }
				}
			}
		},
		sentence: "the arguments of Text.split, text, separator; x is none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "splitArguments",
					builder: "Text.split",
					names: ["text", "separator"],
					problem: { kind: "stray", stray: ["x", "y"] }
				}
			}
		},
		sentence: "the arguments of Text.split, text, separator; x, y are none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "splitArguments",
					builder: "Text.split",
					names: ["text", "separator"],
					problem: { kind: "missing", argument: "text" }
				}
			}
		},
		sentence: "the arguments of Text.split, text, separator; text is missing"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "splitText", builder: "Text.split", argument: "text", type: "int4" }
			}
		},
		sentence: "a text for Text.split's text; the term given it is int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "separator", builder: "Text.split", separator: "ab" } }
		},
		sentence: 'a separator of Text.split, one Unicode scalar value but U+0000; "ab" is not one'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "undeclaredFunction", name: "fn" } }
		},
		sentence: "a declared function of the schema; fn is none"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "functionArguments", fn: "fn", declared: [], missing: [], stray: ["x"] }
			}
		},
		sentence: "the arguments of function fn, none; x is none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "functionArguments",
					fn: "fn",
					declared: ["a", "b"],
					missing: ["b"],
					stray: ["x"]
				}
			}
		},
		sentence: "the arguments of function fn, a, b; b is missing, x is none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "argumentType", type: "int4", argument: "a", bound: "text" }
			}
		},
		sentence: "a value of int4 for argument a; the variable bound to it is text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "argumentValue", type: "int4", argument: "a" } }
		},
		sentence: "a value of int4 for argument a, not the rows of a query"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "relationParamTerm", param: "p" } }
		},
		sentence:
			"relation parameter p bound to a relation-valued term: the importer's relation parameter, or the rows of a query"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "operands",
					mismatch: { kind: "boundParam", param: "p", bound: "int4", declared: "text" }
				}
			}
		},
		sentence: "operands of one type: the variable bound to parameter p is int4, declared text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "operands", mismatch: { kind: "never", against: "int4", type: "text" } }
			}
		},
		sentence: "operands of one type: int4 never meets text"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "rangeLiteral" } } },
		sentence: "a range term here; a literal takes the type of the term it meets"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rangeTerm", type: "int4" } }
		},
		sentence: "a range term, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "allenMask", most: 8191 } }
		},
		sentence: "an Allen mask in 1..8191"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "emptyAllenMask" } } },
		sentence: "a nonempty Allen mask"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "pointInLiteral" } } },
		sentence: "a term on one side of pointIn; a literal takes the type of the term it meets"
	},
	{
		reason: { kind: "malformation", what: { kind: "check", fault: { kind: "headLiteral" } } },
		sentence:
			"a head literal whose type something fixes: an integer, a bigint, a Numeric, a Money, a boolean or a string, or a typed Type.literal"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "notParent", column: "c" } }
		},
		sentence: "a parent variable inside an attachment; c is not one"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "paramRead", param: "p" } }
		},
		sentence: "parameter p read in this rule"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "bindMapGuarantee",
					variable: "v",
					type: "int4",
					column: "c",
					columnType: "int8"
				}
			}
		},
		sentence:
			"variable v of int4, read by a bind map before this match binds it to c of int8, which int4 does not guarantee: bind it at int8 in a match the bind map does not read"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "variableTypes",
					variable: "v",
					type: "int4",
					column: "c",
					columnType: "text"
				}
			}
		},
		sentence: "a variable bound to columns of one type: v is int4, c is text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "bindMap", order: { kind: "unbound", unbound: ["x"] } }
			}
		},
		sentence:
			"a bind map reading variables some match binds; x is bound by no match before a bind map reads it"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "bindMap", order: { kind: "unbound", unbound: ["x", "y"] } }
			}
		},
		sentence:
			"a bind map reading variables some match binds; x, y are bound by no match before a bind map reads them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "bindMap", order: { kind: "waiting", waiting: ["m"] } }
			}
		},
		sentence:
			"an order of the rule's matches in which a bind map reads each variable once a match binding it is resolved, and every other binding it that does not wait on the bind map in turn; m waits on matches that wait on it in turn"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "bindMap", order: { kind: "waiting", waiting: ["m", "n"] } }
			}
		},
		sentence:
			"an order of the rule's matches in which a bind map reads each variable once a match binding it is resolved, and every other binding it that does not wait on the bind map in turn; m, n wait on matches that wait on it in turn"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "sourceColumn",
					column: "c",
					columns: { kind: "union", discriminant: ["k"] }
				}
			}
		},
		sentence:
			"a column every arm of the union delivers, or the discriminant (k) bound to select arms that deliver c"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "sourceColumn",
					column: "c",
					columns: { kind: "heading", heading: ["a", "b"] }
				}
			}
		},
		sentence: "a column of the source's heading (a, b), not c"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "armConstants", constants: ["a", "b"] } }
		},
		sentence:
			"constants some arm of the source delivers; no arm of the source delivers the bound constants (a, b)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "bindTerm", param: "p", term: "op" } }
		},
		sentence:
			"a bind term that is a parameter, an in-scope variable or a typed constant for parameter p, not a op expression"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "operands",
					mismatch: { kind: "binding", column: "c", type: "int4", binding: "text" }
				}
			}
		},
		sentence: "operands of one type: c is int4, the binding text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "operands",
					mismatch: { kind: "param", column: "c", type: "int4", param: "p", declared: "text" }
				}
			}
		},
		sentence: "operands of one type: c is int4, parameter p text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "operands",
					mismatch: { kind: "boundColumn", param: "p", bound: "int4", column: "c", type: "text" }
				}
			}
		},
		sentence: "operands of one type: the variable bound to parameter p is int4, c is text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "negatedColumn", column: "c" } }
		},
		sentence: "a column of the negated source, not c"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: {
					kind: "operands",
					mismatch: { kind: "columns", region: "r", regionType: "int4", column: "c", type: "text" }
				}
			}
		},
		sentence: "operands of one type: r is int4, c is text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "check",
				fault: { kind: "operands", mismatch: { kind: "column", column: "c", type: "int4" } }
			}
		},
		sentence: "operands of one type: c is int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "correlationKey", column: "c" } }
		},
		sentence: "a head key distinct from the attachment's correlation column c"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rangeArgument", fn: "overlaps", type: "int4" } }
		},
		sentence: "a range argument for overlaps, not int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "rangeTypes", fn: "overlaps" } }
		},
		sentence: "ranges of one type for overlaps"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "check", fault: { kind: "takeBound", most: 2147483647 } }
		},
		sentence: "a positive integer bound for take, at most 2147483647"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "contextFields" } } },
		sentence: "a context of at least one field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "scalarParam", param: "p" } }
		},
		sentence: "a declared scalar parameter p"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "clockTakeBound", param: "p" } }
		},
		sentence: "a take bound the call states; p is bound to the database's clock"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "deltaField", field: "x" } }
		},
		sentence: "a delta relation that holds the field x"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "scopeColumn", node: "n1", column: "c" } }
		},
		sentence: "a column n1.c of a node in scope"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "valueOutsideDomain" } }
		},
		sentence: "VALUE only inside a domain predicate"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "ambiguousOuter", reader: "n2", source: "n3" } }
		},
		sentence:
			"an outer reference from n2 to one occurrence: the source n3 is matched by several occurrences of the region, so a reference to it names none of them"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "unresolvedPair", a: "x", b: "y" } }
		},
		sentence: "a value for x or y: a binding or a correlation"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "unresolvedVariable", variable: "x" } }
		},
		sentence: "a value for the variable x: a binding, an equality or a correlation"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "producerRange", carrier: "int4" } }
		},
		sentence: "a range argument of the producer, not a value of int4"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "producerRanges", producer: "series" } }
		},
		sentence: "ranges of one range type for series"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "producerEndpoint", carrier: "text" } }
		},
		sentence: "a range endpoint of the producer, not a value of text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "producerEndpoints", producer: "series" } }
		},
		sentence: "endpoints of one type for series"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "rangeOperands", op: "overlaps" } }
		},
		sentence: "two operands for the range operator overlaps"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "rangeResult", op: "overlaps" } }
		},
		sentence: "a boolean result of the range operator overlaps"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "lowering",
				fault: { kind: "rangeSide", carrier: "int4range", side: "left", op: "overlaps" }
			}
		},
		sentence: "a int4range range on the left of overlaps"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "lowering",
				fault: { kind: "rangeSide", carrier: "int4range", side: "right", op: "overlaps" }
			}
		},
		sentence: "a int4range range on the right of overlaps"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "lowering",
				fault: { kind: "rangePoint", endpoint: "int4", op: "contains", carrier: "text" }
			}
		},
		sentence: "a point of the range's endpoint type int4 in contains, not text"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "lowering",
				fault: { kind: "nativeCarriers", op: "add", operands: ["int4", "int4"], result: "int4" }
			}
		},
		sentence: "operands and result of the carriers add names (int4, int4 to int4)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "operands", op: "matches" } }
		},
		sentence: "the operands of matches"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "searchWeight" } } },
		sentence: "a search document's part weighted by a literal weight label, A, B, C or D"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "searchDocument", op: "matches" } }
		},
		sentence: "the document of matches"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "searchConfiguration" } }
		},
		sentence: "a search document of a text search configuration"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "feedbackOutside", recursive: "n4" } }
		},
		sentence: "a feedback reference read inside the step of n4"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "vectorIn" } } },
		sentence: "the members of an IN over vectors, each a vector literal"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "inOperand" } } },
		sentence: "the operand of an IN"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "windowColumns" } } },
		sentence: "a window over a relation with columns"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "pageRoot" } } },
		sentence: "a page over an Ordered query, its root an ordered result"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "pageOrder" } } },
		sentence: "a page template whose stated order begins its query's completed order"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "pageTemplate" } } },
		sentence: 'a page over a query template compiled for pages (read "page")'
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "feedbackUnion" } } },
		sentence: "recursive feedback realized with its UNION: no UNION ALL elision applies to it"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "lowering",
				fault: { kind: "distinctConsumer", nodeKind: "Group", node: "n5", heading: ["a", "b"] }
			}
		},
		sentence:
			"a duplicate elimination over the whole heading of Group n5 that discharges its consumer's need for (a, b)"
	},
	{
		reason: { kind: "malformation", what: { kind: "lowering", fault: { kind: "pinnedPlain" } } },
		sentence: "a pinned set form realized plainly"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "comparisonOperand", fn: "eq" } }
		},
		sentence: "an operand of the comparison eq"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "lowering", fault: { kind: "connectiveOperand", op: "not" } }
		},
		sentence: "an operand of not"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "approximate", gap: { kind: "plainScan", relation: "R" } }
		},
		sentence:
			"approximateNearest: the searched relation R read by one plain scan its ordered stream can bound"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "lowering", gap: { kind: "precondition", op: "div" } }
		},
		sentence: "div needs the proof of its precondition"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "lowering", gap: { kind: "nativeCast", from: "int8", to: "int4" } }
		},
		sentence: "a native cast from int8 to int4"
	},
	{
		reason: { kind: "capability", capability: { kind: "lowering", gap: { kind: "pageUnion" } } },
		sentence:
			"a page over a bounded heterogeneous union: a group statement cannot tell which of its rows are among the union's first k, which only the merge across groups decides"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "lowering", gap: { kind: "pageSeek", field: "f" } }
		},
		sentence:
			"ordering: a page seeks by f, of a type no parameter carries; retain a key of the result in find"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "keyField", relation: "R", field: "x" } }
		},
		sentence: "a key over fields of R; x is not one"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "baseEntry", name: "R" } }
		},
		sentence: "a whole entry over a relation of the base, not R"
	},
	{
		reason: { kind: "malformation", what: { kind: "analysis", fault: { kind: "fieldless" } } },
		sentence: "a relation with at least one field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "closedAbove", above: "C" } }
		},
		sentence: "a closed read of a closed relation of this level or below; C is declared above"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "writtenLeaf", relation: "R", leaf: { kind: "var", name: "v" } }
			}
		},
		sentence: "a written field of R, not variable v"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "writtenLeaf", relation: "R", leaf: { kind: "field", name: "x" } }
			}
		},
		sentence: "a written field of R, not field x"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "writtenLeaf", relation: "R", leaf: { kind: "value" } }
			}
		},
		sentence: "a written field of R, not a domain's value"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "writtenLeaf", relation: "R", leaf: { kind: "parent", name: "p" } }
			}
		},
		sentence: "a written field of R, not parent column p"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "closedSlots", owner: "C" } }
		},
		sentence: "a closed relation C, whose count numbers slots"
	},
	{
		reason: { kind: "malformation", what: { kind: "analysis", fault: { kind: "naturalCount" } } },
		sentence: "a natural count"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "domainText", domain: "D" } }
		},
		sentence: "a domain D whose descriptor has a canonical text"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "unlistedVariant", variant: "V" } }
		},
		sentence: "variant V listed in a level of the query's schema, as a roster is; no level lists it"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "derivedRelation" } }
		},
		sentence: "a derived relation"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "definitionColumn", relation: "D", column: "c" } }
		},
		sentence: "a column c of D's definition"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "columnType", relation: "D", column: "c" } }
		},
		sentence: "a declared type of D.c"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "definitionField", relation: "D", field: "c" } }
		},
		sentence: "a field c of D"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "familyRelation", role: "owner", name: "O", is: "none" }
			}
		},
		sentence: "a family's owner is an ordinary relation of the schema; O is none"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "familyRelation", role: "member", name: "M", is: "closed" }
			}
		},
		sentence: "a family's member is an ordinary relation of the schema; M is a closed relation"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "relationField", relation: "R", field: "x" } }
		},
		sentence: "a field R.x"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "predTerm", side: "a tree's side", term: "pred(i)" }
			}
		},
		sentence: "a tree's side names fields; pred(i) is a pred term"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "undrawn", role: "count", relation: "O", field: "n", writing: "caller" }
			}
		},
		sentence: "a family's count is a drawn field grizzle draws; O.n is written by caller"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "groupGeneration", member: "M", field: "o", owner: "O", key: "k" }
			}
		},
		sentence:
			"a family's group field generated by its member is the owner's key generation over the member's own reads of the same names; M.o is generated otherwise than O.k"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "groupWriting", member: "M", field: "o", writing: "drawn" }
			}
		},
		sentence:
			"a family's group key is fields of its member that name its owner: caller fields, or a place where its owner's key field is a place, which the member then takes from its owner's stamp; M.o is written by drawn: declare it a caller field, or a place paired with its owner's place"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldMember", member: "M", relation: "X" } }
		},
		sentence: "a fold's step side is over its family's member M; it is over X"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldGroup", group: ["a", "b"] } }
		},
		sentence: "a fold's step side begins with its family's group, a, b"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldOwner", owner: "O" } }
		},
		sentence: "a fold's end side is every fact of its family's owner O"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldOwnerKey", key: ["a", "b"] } }
		},
		sentence: "a fold's end side begins with its owner's key, a, b"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldPairs", named: 3 } }
		},
		sentence: "a fold's step side names its accumulators in (before, after) pairs; it names 3"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "unnamedDrawn", relation: "R", field: "i" } }
		},
		sentence:
			"a drawn field named by one family or tree, as its index, count, parent, start or end; R.i is named by none"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "unfilledAccumulated", relation: "R", field: "s" } }
		},
		sentence:
			"an accumulated field filled by one fold or one containment along a family axis; R.s is filled by none"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "unriddenAccumulated", relation: "R", field: "s", by: "rule c" }
			}
		},
		sentence:
			"an accumulated field carried along a family axis; rule c carries R.s but rides no axis: its sides begin with no family axis's key"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "drawnTwice", relation: "R", field: "i", by: ["fin(O, n)", "fin(P, m)"] }
			}
		},
		sentence: "a drawn field named by one family or tree; R.i is named by fin(O, n) and fin(P, m)"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "filledTwice", relation: "R", field: "s", by: ["fold a", "fold b"] }
			}
		},
		sentence: "an accumulated field filled by one statement; R.s is filled by fold a and fold b"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "unknownRelation", name: "X" } }
		},
		sentence: "a relation or closed relation named X"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "keyOwnership", relation: "R" } }
		},
		sentence: "a key ownership owned over R"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "countTwice", slots: "O.n", families: ["fin(O, n) of P", "fin(O, n) of M"] }
			}
		},
		sentence: "one count counts one family; O.n counts fin(O, n) of P and fin(O, n) of M"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "orderedTwice", member: "M", families: ["A", "B"] } }
		},
		sentence:
			"a relation is a member of at most one ordered family or tree, which orders it, and of any number of counted ones; M is a member of A and of B"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "foldFamily", slots: "O.n" } }
		},
		sentence: "a fold over a family an ordered, counted or tree statement states; O.n counts none"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "analysis",
				fault: { kind: "domainUse", relation: "R", field: "x", domain: "D" }
			}
		},
		sentence: "R.x of the domain D"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "domainLeaf", leaf: "field" } }
		},
		sentence: "a domain predicate reads only its VALUE, not field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "fieldLeaf", relation: "R", leaf: "var" } }
		},
		sentence: "a field of R, not a var reference"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "definitionFields", relation: "D" } }
		},
		sentence: "a definition of D that derives a field"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "sideField", field: "x" } }
		},
		sentence: "a side reading fields of its relation; x is none"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "armHeading", field: "x" } }
		},
		sentence: "a definition whose arms derive one heading; an arm derives no x"
	},
	{
		reason: { kind: "malformation", what: { kind: "analysis", fault: { kind: "wholeRule" } } },
		sentence: "a whole rule whose captures hold a side"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "analysis", fault: { kind: "catalogEntries", law: "R.k" } }
		},
		sentence:
			"two catalog entries for the law R.k, which statements of the schema state: one law has one entry"
	},
	{
		reason: { kind: "malformation", what: { kind: "navigation", fault: { kind: "interiors" } } },
		sentence: "a navigation: a rule with interiors or attachments"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "match", source: "series" } }
		},
		sentence: "a navigation: a match of a series source"
	},
	{
		reason: { kind: "malformation", what: { kind: "navigation", fault: { kind: "oneRule" } } },
		sentence: "a navigation: an imported query of one rule"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "importedHead", field: "x" } }
		},
		sentence: "a navigation: an imported query whose head derives x"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "unboundVariable", variable: "v" } }
		},
		sentence: "a navigation: variable v bound by no match"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "undeclaredVariable", variable: "v" } }
		},
		sentence: "a navigation: a declaration of variable v"
	},
	{
		reason: { kind: "malformation", what: { kind: "navigation", fault: { kind: "unplacedRead" } } },
		sentence: "a navigation: a read to place"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "unboundCondition" } }
		},
		sentence: "a navigation: a condition over variables no read binds"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "unboundFilter" } }
		},
		sentence: "a navigation: a filter of an imported query of rules binding no parameter"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "filteredHead", field: "x" } }
		},
		sentence: "a navigation: a filtered query whose head derives x"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "navigation", fault: { kind: "filter", source: "row" } }
		},
		sentence: "a navigation: a filter of a row source"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "analysis",
				gap: {
					kind: "searchWriting",
					relation: "R",
					field: "d",
					type: "tsvector",
					writing: "caller"
				}
			}
		},
		sentence:
			"textSearch: R.d of tsvector is a search document, which only searchDocument's generation parses from its row's texts; it is caller"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "analysis",
				gap: { kind: "storedAccumulated", relation: "R", field: "a", type: "bytea" }
			}
		},
		sentence:
			"storage: accumulated field R.a of bytea, which is stored only, written by its caller and never by grizzle's fill"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "analysis",
				gap: { kind: "storedGenerated", relation: "R", field: "g", type: "bytea" }
			}
		},
		sentence:
			"storage: generated field R.g of bytea, which is stored only, written by its caller and never by PostgreSQL from its row"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "analysis",
				gap: { kind: "nativeOp", fn: "add", carriers: ["int4", "text"] }
			}
		},
		sentence: "a native add over int4, text (the scalar catalogue)"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "analysis",
				gap: { kind: "partialOp", fn: "div", carriers: ["int4", "int4"] }
			}
		},
		sentence:
			"a native div over int4, int4 defined on every value at its own type: a law's violation query computes only comparisons, connectives and numeric differences"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "numericOp", fn: "mul" } }
		},
		sentence: "a native mul over numeric: a law's violation query computes only numeric differences"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "numericCarrier", carrier: "float8" } }
		},
		sentence: "a numeric of an integer, money or numeric; a law compares no float8 in numeric"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "nativeCast", source: "int8", target: "int4" } }
		},
		sentence: "a native cast from int8 to int4 defined on every value"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "stableRule", law: "r" } }
		},
		sentence:
			"a rule whose violation reads its rows alone, every value immutable; rule r reads a stable one, a declared function's or a conversion's that reads a setting of its session, which can change its verdict with no write"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "lockClasses", minted: 300, holds: 256 } }
		},
		sentence:
			"its history has minted 300 lock classes, past the 256 a lock id's class field holds (write/borrow/lock.ts classBits): uninstall the installation and generate it again, which numbers only the kinds it borrows"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "nonrecursive" } }
		},
		sentence: "a nonrecursive node; recursive feedback keeps its recursive UNION"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "physicalKey" } }
		},
		sentence: "a physical key proving the plain form unique; none survives here"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "semiJoin" } }
		},
		sentence: "a semi-, anti- or mark join"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "unobservedRight" } }
		},
		sentence: "a right side whose repeats no consumer observes"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "union" } }
		},
		sentence: "a union"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "discriminant" } }
		},
		sentence: "unique arms told apart by a retained literal discriminant"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "recursiveRelation" } }
		},
		sentence: "a recursive relation"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "recursiveUnion" } }
		},
		sentence: "a recursive UNION; recursive feedback keeps its global deduplication"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "analysis", gap: { kind: "multiplicity", need: "directRows" } }
		},
		sentence: "seed and step rows that go directly into the recursive UNION"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "term", fault: { kind: "instantInput", what: "value a query carries" } }
		},
		sentence:
			"a value a query carries of a caller's type; an instant is the database's alone, stamped by the insert that adds its row or read from a stored one, never a value a caller states"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "keyHeld", relation: "R", key: ["a", "b"], primary: true, held: ["a"] }
			}
		},
		sentence:
			"each key of R over a set of fields no other key of it holds; key (a, b) holds the fields of its primary key (a), which holds apart the same rows: state it once"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "keyHeld", relation: "R", key: ["a"], primary: false, held: ["a", "b"] }
			}
		},
		sentence:
			"each key of R over a set of fields no other key of it holds; key (a) holds the fields of its key (a, b), which holds apart the same rows: state it once"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "unitHeadings", unit: "U", first: ["x"], second: ["y", "z"] }
			}
		},
		sentence: "unit U over one heading; it is stated over two, (x) and (y, z)"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "unitSealing", unit: "U" } }
		},
		sentence:
			"unit U stated one way, sealed or not; it is stated both, unit(...) and unit.sealed(...)"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: {
					kind: "unitNesting",
					unit: "U",
					other: "V",
					otherHeading: ["x"],
					heading: ["x", "y"]
				}
			}
		},
		sentence:
			"unit U over a heading no other unit's leads with or leads: unit V's (x) and its own (x, y) nest, and a lock on the inner key would not exclude a holder of the outer one; declare one of them"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: {
					kind: "unitLevel",
					unit: "U",
					relation: "R",
					key: ["k"],
					relationLevel: "level 0",
					level: "level 1"
				}
			}
		},
		sentence:
			"unit U stated at or below the level of every relation under it; R, keyed (k, …), is a relation of level 0, below level 1, whose writes a process over level 0 compiles without it: state the unit at level 0"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "seriesImmutable", relation: "S" } }
		},
		sentence: "series S over an immutable relation, whose numbers only grow by appends"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "snapshotLevels", at: 2, schema: "S", recorded: 1 } }
		},
		sentence: "a snapshot.json that records level 2, schema S: it records 1 levels"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "extendedDerived", relation: "D" } }
		},
		sentence:
			"derived relation D declared in an extension of the schema its definition reads, schema.extend"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "patternColumnField" } }
		},
		sentence:
			"Text.patternColumn as a relation parameter's column (r.relation): its values are patterns a call states, which no stored, closed or variant field holds"
	},
	{
		reason: { kind: "malformation", what: { kind: "schema", fault: { kind: "patternField" } } },
		sentence:
			"str.pattern as a closed relation's own field: its values are patterns admitted where the schema compiles, which only a closed relation's rows state"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "unlistedVariant", variant: "V" } }
		},
		sentence: "variant V listed in a level of the schema, as a roster is; no level lists it"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "variantAbove", variant: "V" } }
		},
		sentence: "variant V listed at this level or below; it is listed above"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "undeclaredRead", definition: "D", name: "X" } }
		},
		sentence: "the definition of D names X, which no level of the schema declares"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "parameterless", relation: "D", inputs: ["parameter p", "clock"] }
			}
		},
		sentence: "a parameterless definition for D; it reads parameter p, clock"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "contextless", relation: "D", contexts: ["a", "b"] } }
		},
		sentence:
			"a definition for D that matches no context, which no session's claims stand for at the COMMIT that keeps it; it matches a, b"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "definitionLevel", relation: "D", read: "E" } }
		},
		sentence: "a definition over the levels below D; E is declared at its own level or above"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "derivedLevel", relation: "D", level: 2, declared: 1 }
			}
		},
		sentence: "derived level 2 for D, one above the highest derived level it reads, not 1"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "slotOwner", fin: { owner: "C", count: "n" } } }
		},
		sentence: 'fin(C, "n") over a closed relation the schema declares; C is not one'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "slotAbove", fin: { owner: "C", count: "n" } } }
		},
		sentence: 'fin(C, "n") over a closed relation of this level or below; C is declared above'
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "slotCount", fin: { owner: "C", count: "n" }, owner: "C" }
			}
		},
		sentence: 'fin(C, "n") counted by a natural field of C beside its key; n is not one'
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "slotKey", fin: { owner: "C", count: "n" }, key: ["k", "j"], relation: "R" }
			}
		},
		sentence:
			'fin(C, "n") whose key, k, j, pairs with R\'s first key fields in order, roster for roster, the slot after them'
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: {
					kind: "slotPrefix",
					relation: "R",
					fin: { owner: "C", count: "n" },
					fields: 2,
					prefix: 1
				}
			}
		},
		sentence:
			"slots counted over one owner prefix of R's key; fin(C, \"n\")'s key has 2 fields where another slot's has 1"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "rosterUndeclared", former: "closedId", roster: "K" } }
		},
		sentence: "closedId(K) over a roster the schema declares; K is not one"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "rosterAbove", former: "bits", roster: "K" } }
		},
		sentence: "bits(K) over a roster of this level or below; K is declared above"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "statementTwice", statement: "check c" } }
		},
		sentence: "check c written twice, with two catalog entries: one statement's laws have one entry"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "higherLevel", statement: "mutable R", name: "R" } }
		},
		sentence: "mutable R names R, which a higher level declares"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "derivedStatement", statement: "race D", name: "D" } }
		},
		sentence:
			"race D over a stored relation; D is a derived relation, whose rows its definition states and no write draws"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "mutable" }
			}
		},
		sentence: "mutable C over an ordinary relation; C is a closed relation, immutable by nature"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "race" }
			}
		},
		sentence: "mutable C over an ordinary relation; C has fixed facts, which no insertion races"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "series" }
			}
		},
		sentence: "mutable C over an ordinary relation; C has fixed facts, which no write appends"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "check" }
			}
		},
		sentence:
			"mutable C over an ordinary relation; C has fixed facts, which no row check constrains"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "member" }
			}
		},
		sentence: "mutable C over an ordinary relation; C is no family's member"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "tree" }
			}
		},
		sentence: "mutable C over an ordinary relation; C is no tree's relation"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "ordinary", statement: "mutable C", name: "C", why: "slots" }
			}
		},
		sentence: "mutable C over an ordinary relation; C has no drawn count"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "statementField", statement: "check c", relation: "R", field: "x" }
			}
		},
		sentence: "check c names R.x, which is not a field of R"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "predNatural", statement: "check c", relation: "R", field: "i" }
			}
		},
		sentence: "check c reads pred(R.i); pred reads a natural field, and i is not one"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "handleValue", statement: "check c", field: "k", roster: "K", value: '"zz"' }
			}
		},
		sentence: 'check c compares k with a handle of K; "zz" is not one'
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "keyedOrdinary", relation: "R" } }
		},
		sentence: "a key over an ordinary relation; R is keyed by its declaration"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "ownerLevel", statement: "family f" } }
		},
		sentence: "family f over an owner of the member's level or below"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "countedOwn", statement: "tree t", owner: "O" } }
		},
		sentence: "tree t counted over its own relation; O is another"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "statementField", statement: "tree t", relation: "R", field: "x" }
			}
		},
		sentence: "tree t names R.x, which is not a field of R"
	},
	{
		reason: {
			kind: "malformation",
			what: { kind: "schema", fault: { kind: "wholeKey", statement: "race R", relation: "R" } }
		},
		sentence:
			"race R over a relation with a field beside its primary key; R's key is its whole heading, so every row an insertion meets there is an exact repeat"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "rangeKey", statement: "race R", relation: "R", fields: ["p", "q"] }
			}
		},
		sentence:
			"race R over a primary key of no range; R.p, q is a range, whose exclusion constraint PostgreSQL arbitrates by DO NOTHING alone, which yields no row an insertion met"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "drawnKey", statement: "race R", relation: "R", fields: ["i"] }
			}
		},
		sentence:
			"race R over a primary key its insertions state; R.i is drawn, so an insertion that draws it meets stored rows at another key"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "mutableInsertion", statement: "race R", relation: "R" }
			}
		},
		sentence:
			"race R over an immutable relation; R is mutable, so a row an insertion met may change"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "familyInsertion", statement: "race R", relation: "R" }
			}
		},
		sentence:
			"race R over a relation no family holds; R is a family's member or owner, whose members grizzle writes under the owner an insertion states"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "closedTransition", statement: "empty Kept", relation: "R" }
			}
		},
		sentence:
			"empty Kept over an open relation; R is closed, its facts inserted and never changed or deleted, so it has no transition: declare it mutable(R) inside a unit"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "rangeTransition", statement: "empty Kept", relation: "R" }
			}
		},
		sentence:
			"empty Kept over a relation keyed by scalars; R's primary key holds a range, where a put displaces the rows its range overlaps at other keys, so no row keeps its key across a change"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "stepOfKey", statement: "empty Still over step(R)", relation: "R" }
			}
		},
		sentence:
			"empty Still over step(R) over a relation with a field outside its primary key; every field of R is its key, so a row of it never changes at a key and it has no step"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "stepNames", statement: "empty Still over step(R)", relation: "R" }
			}
		},
		sentence:
			"empty Still over step(R) over a relation no key field of which is named old_<f> or new_<f> of another of its fields; R's is, and step(R) names each other field f's two values so"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "stepUnkept", statement: "check Grows over step(R)", relation: "R" }
			}
		},
		sentence:
			"check Grows over step(R) over a relation whose rows are kept; R is not: state empty(name, exited(R)) beside it, or a key deleted and inserted again escapes every step law"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "catalogEntry", entry: { kind: "primaryKey", relation: "R" } }
			}
		},
		sentence: "one catalog entry for the primary key of R: one law has one entry"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "catalogEntry", entry: { kind: "domain", domain: "D" } }
			}
		},
		sentence: "one catalog entry for the domain D: one law has one entry"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "catalogEntry", entry: { kind: "pattern", relation: "R", field: "f" } }
			}
		},
		sentence: "one catalog entry for the pattern of R.f: one law has one entry"
	},
	{
		reason: { kind: "malformation", what: { kind: "schema", fault: { kind: "emptyBase" } } },
		sentence: "a base with at least one relation"
	},
	{
		reason: { kind: "malformation", what: { kind: "schema", fault: { kind: "distinctFields" } } },
		sentence: "distinct field names across a record's parts"
	},
	{
		reason: {
			kind: "malformation",
			what: {
				kind: "schema",
				fault: { kind: "armTypes", field: "k", first: "int4", second: "text" }
			}
		},
		sentence: "arms that deliver k at one type; one arm delivers int4, the other text"
	},
	{
		reason: {
			kind: "capability",
			capability: { kind: "schema", gap: { kind: "keyEquality", relation: "R", field: "b" } }
		},
		sentence: "equality: a key over R.b, of a type with no equality, as bytea is: no key holds one"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "schema",
				gap: { kind: "sideEquality", statement: "check c", relation: "R", field: "b" }
			}
		},
		sentence:
			"equality: check c reads R.b, of a type with no equality, as bytea is: no rule's side reads one"
	},
	{
		reason: {
			kind: "capability",
			capability: {
				kind: "schema",
				gap: { kind: "storedLiterals", carrier: "int4", values: ["1", "2"] }
			}
		},
		sentence: "a stored field whose values are exactly the int4 literals 1, 2"
	}
]
