import type { Array as Arr } from "effect"

/**
 * The real patterns lane MATCHER-DOS's census read (2026-12-10): every well-formed pattern-mask and qti-pattern-match
 * pattern of the 1EdTech QTI 3 examples (qti-examples-0a92fbb), qti-pie's and metis's fixtures and qti-service's
 * examples, and TimeBack's seven qti-pattern-match patterns of response processing carried by 67,330 to 226,133 items
 * each (QTI-service's census). Each is a value an author wrote, read as XML Schema's pattern (regex/xsd.ts).
 */
export const realPatterns: Arr.NonEmptyReadonlyArray<{
	readonly xsd: string
	readonly from: string
}> = [
	{
		xsd: " a",
		from: "qti-pie packages/pantry/src/test/fixtures/processing/guards/padded-processing.xml"
	},
	{
		xsd: "(.|\\n|\\r)*(\\\\|frac|left|right)(.|\\n|\\r)*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "([0-9.\\\\-]{0,10})", from: "1EdTech qti-examples-0a92fbb" },
	{ xsd: "(\\S+\\s+){49}\\S+(\\s+\\S+)*", from: "qti-pie packages/processing/src/grade.test.ts" },
	{
		xsd: ".*\\([^)]*[\\d+\\-*/][^)]*\\).*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: ".*\\d\\.\\d.*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: ".*\\d\\s*%.*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "LETTERS", from: "qti-service conformance/pattern-match/pattern-from-variable.xml" },
	{ xsd: "Paris", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "[0-9\\.]+", from: "1EdTech qti-examples-0a92fbb" },
	{ xsd: "[0-9]+", from: "qti-pie packages/plate/src/model/item.test.ts" },
	{ xsd: "[0-9]+\\.[0-9]", from: "qti-pie packages/processing/src/admission.test.ts" },
	{ xsd: "[0-9]{1,3}(,[0-9]{3})*", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "[0-9]{2,}", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "[A-Za-z]+",
		from: "qti-service src/routes/openapi/examples/assessment-item-text-entry.xml"
	},
	{ xsd: "[\\d.]+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "[^\\\\\\^*/+=<>]*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: "[^\\p{L}\\[\\]]*[0-9][^\\p{L}\\[\\]]*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "[a-z ]*", from: "metis packages/alphatest-import/src/rules/words.fixtures.ts" },
	{ xsd: "[a-z-[aeiou]]+", from: "qti-service conformance/pattern-match/pattern.xml" },
	{
		xsd: "[a-zA-Z0-9\\s\\p{P}]*",
		from: "qti-service src/routes/openapi/examples/assessment-item-extended-text.xml"
	},
	{ xsd: "[a-z]+", from: "qti-pie packages/processing/src/admission.test.ts" },
	{ xsd: "\\P{Lu}+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\\\s*13\\\\s*", from: "qti-pie packages/processing/src/parts.test.ts" },
	{ xsd: "\\d+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\i", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\p{IsGreek}+", from: "qti-service conformance/pattern-match/block-escape.xml" },
	{ xsd: "\\p{L}+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "\\s(.|\\n|\\r)*|(.|\\n|\\r)*\\s",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "\\w+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w",
		from: "qti-service conformance/pattern-match/escapes.xml"
	},
	{ xsd: "^[0-9]+$", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "\\s(.|\\n|\r)*|(.|\\n|\r)*\\s", from: "TimeBack (QTI-service census)" },
	{ xsd: "[^A-Za-z\\[\\]]*[0-9][^A-Za-z\\[\\]]*", from: "TimeBack (QTI-service census)" },
	{ xsd: "(.|\\n|\r)*(\\\\|frac|left|right)(.|\\n|\r)*", from: "TimeBack (QTI-service census)" }
]
