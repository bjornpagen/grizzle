/**
 * The declarations of web.schema.g.js, in the form docs/generated-module.md "The declarations" states.
 */
import type * as R from "@bjornpagen/grizzle-run"

/** An item as a load takes it. */
export interface Item {
	readonly id: string
	readonly title: string
	readonly standard: string
}

export declare const author: R.Role<"author", { readonly sub: string }>
export declare const web: R.Login<"web", { readonly author: typeof author }>
export declare const titles: R.Read<{ readonly standard: string }, ReadonlyArray<string>, "author">
export declare const align: R.Write<
	{ readonly item: string },
	{ readonly item: string; readonly standard: string },
	"Alignment.key" | "Alignment.item",
	"author"
>
export declare const itemsPage: R.Page<
	{},
	{ readonly id: string; readonly title: string },
	"Keyset",
	"author"
>
export declare const loadItems: R.Load<
	{ readonly items: ReadonlyArray<Item> },
	bigint,
	"Item.key",
	"author"
>
export declare const itemsLive: R.Watch<
	{},
	{ readonly id: string; readonly title: string },
	"author"
>
