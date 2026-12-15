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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export declare const author: R.Role<"author", { readonly sub: string }>
export declare const web: R.Login<"web", { readonly author: typeof author }>
export declare const titles: R.Read<{ readonly standard: string }, ReadonlyArray<string>, "author">
export declare const align: R.Write<
	{ readonly item: string },
	{ readonly item: string; readonly standard: string },
	"Alignment.key" | "Alignment.item",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"author"
>
export declare const itemsPage: R.Page<
	{},
	{ readonly id: string; readonly title: string },
	"Keyset",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	"l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"l_qti_web",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"l_qti_web",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"l_qti_web",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"author"
>
export declare const loadItems: R.Load<
	{ readonly items: ReadonlyArray<Item> },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	bigint,
	"Item.key",
=======
	{ readonly "Item.key": { readonly id: string } },
	"l_qti_web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	{ readonly "Item.key": { readonly id: string } },
	"l_qti_web",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	{ readonly "Item.key": { readonly id: string } },
	"l_qti_web",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	{ readonly "Item.key": { readonly id: string } },
	"l_qti_web",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"author"
>
