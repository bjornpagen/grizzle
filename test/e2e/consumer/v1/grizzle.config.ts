/** The end-to-end consumer's configuration: its one installation, of one schema module. */

import type * as g from "@bjornpagen/grizzle"

export default { shop: { modules: ["shop.schema.ts"] } } satisfies g.Config
