import { refuseWith } from "#compiler/core/canonical.ts"
import type { AnalysisFault, AnalysisGap, NavigationFault } from "#compiler/core/causes.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"

/** A schema's or a law's description malformed as the analysis reads it, refused at `loc` (AnalysisFault). */
export function refuseAnalysis(loc: SourceLoc, fault: AnalysisFault): never {
	return refuseWith({ _tag: "MalformedDescription", at: loc, what: { kind: "analysis", fault } })
}

/** What the analysis does not support, refused at `loc` (AnalysisGap). */
export function refuseAnalysisGap(loc: SourceLoc, gap: AnalysisGap): never {
	return refuseWith({
		_tag: "UnsupportedOperation",
		at: loc,
		capability: { kind: "analysis", gap }
	})
}

/** What a rule's navigation does not read, refused at `loc` (NavigationFault). */
export function refuseNavigation(loc: SourceLoc, fault: NavigationFault): never {
	return refuseWith({ _tag: "MalformedDescription", at: loc, what: { kind: "navigation", fault } })
}
