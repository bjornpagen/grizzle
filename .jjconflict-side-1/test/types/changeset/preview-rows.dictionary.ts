import { dictionary } from "@bjornpagen/testing/dictionary"
import { previewRowsBoxItems } from "#test/types/changeset/preview-rows.ts"

/** The box: every way a caller may hand a preview's row to rowEvaluator's admit. */
export const previewRowsBox = dictionary(previewRowsBoxItems)
