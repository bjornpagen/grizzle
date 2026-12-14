import { blueprintRequirements } from "#oracle/matrix/blueprint.ts"
import { denRequirements } from "#oracle/matrix/den.ts"
import { metisRequirements } from "#oracle/matrix/metis.ts"
import { qtiSuiteRequirements } from "#oracle/matrix/qti-suites.ts"
import { qtiRequirements } from "#oracle/matrix/qti.ts"
import type { Requirement } from "#oracle/matrix/types.ts"

export {
	coverageGaps,
	globDirectory,
	includedBy,
	matrixFaults,
	readableGlob,
	referencedFiles
} from "#oracle/matrix/check.ts"
export { consumers, prefixOf, type Requirement } from "#oracle/matrix/types.ts"

/**
 * The requirement-to-test matrix of grizzle next's four consumers: every requirement each puts on it, traced to its
 * caller, with the tests that hold it or what stands in their way. Each consumer's rows are its owner's file (qti.ts
 * CONSUMER-QTI, qti-suites.ts NEXT-ORACLE (qti-pie's database suites, G209), den.ts C-DEN, blueprint.ts CONSUMER-BLUEPRINT, metis.ts CONSUMER-METIS). The matrix's test (matrix.test.ts, beside the oracle's other tests) holds every row to its form and every test it names to one a run of the properties runs.
 */
export const requirements: ReadonlyArray<Requirement> = [
	...qtiRequirements,
	...qtiSuiteRequirements,
	...denRequirements,
	...blueprintRequirements,
	...metisRequirements
]
