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

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export declare const author: R.Role<"author", { readonly sub: string }>
export declare const web: R.Login<"web", { readonly author: typeof author }>
export declare const titles: R.Read<{ readonly standard: string }, ReadonlyArray<string>, "author">
export declare const align: R.Write<
	{ readonly item: string },
	{ readonly item: string; readonly standard: string },
	"Alignment.key" | "Alignment.item",
=======
export declare const author: R.Role<"l_qti_web", "author", { readonly sub: string }>
export declare const web: R.Login<"l_qti_web", { readonly author: typeof author }>
export declare const titles: R.Read<
	{ readonly standard: string },
	ReadonlyArray<string>,
	"l_qti_web",
	"author"
>
export declare const courseTree: R.Read<
	{ readonly org: string },
	ReadonlyArray<{
		readonly id: string
		readonly title: string
		readonly units: ReadonlyArray<{
			readonly id: string
			readonly course: string
			readonly title: string
			readonly lead: { readonly teacher: string }
		}>
	}>,
	"l_qti_web",
	"author"
>
export declare const courseSnapshot: R.Snapshot<
	{ readonly org: string },
	{
		readonly held: ReadonlyArray<string>
		readonly counted: { readonly courses: string }
		readonly tree: ReadonlyArray<{ readonly id: string; readonly units: ReadonlyArray<string> }>
	},
	"l_qti_web",
	"author"
>
export declare const align: R.Write<
	{ readonly item: string },
	{ readonly item: string; readonly standard: string },
	{
		readonly "Alignment.key": { readonly item: string }
		readonly "Alignment.item": { readonly item: string }
	},
	"l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	"author"
>
export declare const itemsPage: R.Page<
	{},
	{ readonly id: string; readonly title: string },
	"Keyset",
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	"l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	"author"
>
export declare const loadItems: R.Load<
	{ readonly items: ReadonlyArray<Item> },
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	bigint,
	"Item.key",
=======
	{ readonly "Item.key": { readonly id: string } },
	"l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	"author"
>
