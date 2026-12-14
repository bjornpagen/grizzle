/** The analytics end-to-end case's exporter, metis: its one schema module, importing nothing. */

import type * as g from "@bjornpagen/grizzle"

export default { modules: ["metis.schema.ts"], imports: [] } satisfies g.Config
