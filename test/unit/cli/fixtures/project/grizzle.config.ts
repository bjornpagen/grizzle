/**
 * The command line tests' project: one installation of one schema module, its migrations under migrations/ (none
 * yet).
 */

import type * as g from "@bjornpagen/grizzle"

export default { shop: { modules: ["app.schema.ts"] } } satisfies g.Config
