/**
 * The declarations of live-shapes.schema.g.js: six live reads of metis's den watch shapes, each a row of texts by column.
 */
import type * as R from "@bjornpagen/grizzle-run"

/** A live shape's input: none. */
export type NoInput = Readonly<Record<string, never>>

/** A row of a live shape: its columns' texts by name. */
export type ShapeRow = Readonly<Record<string, string>>

export declare const holds: R.Watch<NoInput, ShapeRow, "author">
export declare const pending: R.Watch<NoInput, ShapeRow, "author">
export declare const running: R.Watch<NoInput, ShapeRow, "author">
export declare const requested: R.Watch<NoInput, ShapeRow, "author">
export declare const exclusives: R.Watch<NoInput, ShapeRow, "author">
export declare const pausedAll: R.Watch<NoInput, ShapeRow, "author">
export declare const attempts: R.Watch<NoInput, ShapeRow, "author">
export declare const unpublished: R.Watch<NoInput, ShapeRow, "author">
