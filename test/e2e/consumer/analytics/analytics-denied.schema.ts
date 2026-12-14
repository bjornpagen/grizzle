/**
 * Refusal R1 (compile): a principal the exports are not released to reads an import.
 * Expected: refused at deniedRead's import atom, ExportReleased missing for {installation: "analytics", principal:
 * "TitlesDenied"} on metis.IssuedItem g1. Code: ACCESS/C-CHECK's not-released code (GZ0801 if that is the one minted).
 */
import * as g from "@bjornpagen/grizzle-schema"
import { Analytics, Issued } from "./analytics.schema.ts"

export const deniedRead = Analytics.query("deniedRead", (q) => {
	const i = q.atom(Issued)
	return { child: i.child, stage: i.stage, place: i.place }
})
export const TitlesDenied = Analytics.principal("TitlesDenied", [], [deniedRead], [], [], [])
export const TitlesDeniedLogin = Analytics.loginRole("titles_denied", [TitlesDenied], 1, 1_000)
