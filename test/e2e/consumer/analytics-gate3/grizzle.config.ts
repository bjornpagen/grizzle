/** The GATE3 end-to-end consumer: its one schema module, importing nothing. */

import type * as g from "@bjornpagen/grizzle"

export default { modules: ["analytics-gate3.schema.ts"], imports: [] } satisfies g.Config
