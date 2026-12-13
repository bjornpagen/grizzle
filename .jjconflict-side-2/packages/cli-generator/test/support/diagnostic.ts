import type { Advice, DiagnosticOperation, DiagnosticScope } from "#model/diagnostic.ts"
import { subjectName } from "#model/diagnostic.ts"

/** A diagnostic's advice as a suite compares it: its hint's text, empty where its message is all it says. */
export const hintText = (advice: Advice): string => {
	switch (advice.kind) {
		case "advised":
			return advice.hint
		case "plain":
			return ""
	}
}

/** A scope's wire name as a suite compares it: the name, empty where the scope names its element alone. */
export const wireText = (scope: DiagnosticScope): string => subjectName({ element: "", scope })

/** The operation of `method` and `path` a suite reads one at, as one that declares no operationId. */
export const routedOperation = (method: string, path: string): DiagnosticOperation => ({
	_tag: "routed",
	method,
	path
})
