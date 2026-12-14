/** The end-to-end consumer's refused configuration: the schema module the engine must refuse at its key's line. */

import type * as g from "@bjornpagen/grizzle"

export default { modules: ["wide.schema.ts"], planAdvice: "off" } satisfies g.Config
