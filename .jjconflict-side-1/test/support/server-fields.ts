import type { ReportedName, ReportedText } from "#adapter/errors/failures.ts"

/**
 * The text a field of a server error holds (errors/failures.ts ServerError), none where it is unsaid or unnamed: what a
 * test states a field by.
 */
export const fieldText = (field: ReportedText | ReportedName<string>): string | undefined => {
	switch (field._tag) {
		case "Said":
			return field.text
		case "Named":
			return field.name
		case "Unsaid":
		case "Unnamed":
			return undefined
	}
}
