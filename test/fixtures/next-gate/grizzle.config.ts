/** Gate one's QTI project, exactly gate one's control input (control.desc): two layers, written by the public API. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["qti/TimebackStored.schema.ts", "qti/TimebackLists.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
