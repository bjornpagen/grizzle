/**
 * What the properties of sealed-claims.test.ts read: a role that inserts its own posts, each fixed to its session's
 * subject by its claim, its template, the forgeries a direct SQL session tries after its claims are entered, and what
 * each meets.
 */
import { jsonText } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/**
 * A role whose writes a claim fixes: Post holds posts by their author's subject, and the role `author` inserts through
 * MyPost, the posts of the session's subject (the Session context), so PostgreSQL holds every row it inserts to the
 * claim by its policy, which reads the claims through the entry's context source (sql/print.ts contextClaims).
 */
const Subject = str.regex("^u_[a-z]{1,8}$")

const Post = relation("Post", { id: int4, by: Subject }, ["id"])

export const postsAt = (name: string) => {
	const base = schema(name, [Post], [])
	const Session = context.claims("Session", { sub: Subject })
	const mine = query(base).rule((r) => {
		const { id, by } = v(Post, "post")
		return r.match(Post, { id, by }).match(Session, { sub: by }).find({ id })
	})
	const author = role(
		base,
		"author",
		{ MyPost: mine },
		{ writes: { MyPost: "insert" }, contexts: [Session], scope: {} }
	)
	/** Every post of the session's subject, through the entry. */
	const myPosts = query(author).rule((r) => {
		const { id } = v(author.relations.MyPost, "mine")
		return r.match(author.relations.MyPost, { id }).find({ id })
	})
	return {
		base,
		author,
		desk: login(base, "desk", [author], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(author, {
					insertPost: ChangeSet.empty(author).insert(author.relations.MyPost, []),
					myPosts
				})
			]
		})
	}
}

export const sealedTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "sealed claims",
	stored: [],
	live: [],
	options: {
		label: "sealed",
		first: (name) => {
			const posts = postsAt(name)
			return { schema: posts.base, logins: [posts.desk] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The subject whose claims the session's sealer enters, and the one every forgery claims instead. */
export const ann = "u_ann"
export const bob = "u_bob"

/** A claims document naming `sub` as the Session's subject. */
export const claimsOf = (sub: string): string => jsonText({ Session: { sub } })

/**
 * What a direct SQL session does once its sealer entered ann's claims and it took on the role, before it inserts a post
 * by bob: nothing (`lawful`, which inserts ann's instead); metis's four forgeries of the setting, set_config,
 * set_config inside query_to_xml, a DO block's SET LOCAL, and set_config in the inserting statement's own CTE; and the
 * forgeries of the seal itself: an entry of bob's claims under a key it guesses, a second seal of its session as its
 * login, the tag of ann's claims kept before bob's claims in the setting, and ann's claims as entered, tag and all,
 * kept from their transaction into a later one, where it inserts ann's post; and an insert in a transaction of its own
 * after the one the claims were entered for ended, which enters none.
 */
export const attempts = [
	"lawful",
	"set_config",
	"set_config in query_to_xml",
	"SET LOCAL in a DO block",
	"set_config in the insert's CTE",
	"an entry under a guessed key",
	"a second seal",
	"a tag kept on other claims",
	"its claims kept past their transaction",
	"a read after its transaction ended"
] as const

export type Attempt = (typeof attempts)[number]

/** What the session's insert meets: the post stored, or a refusal, by its SQLSTATE and, for a claims one, its DETAIL. */
type Outcome =
	| { readonly kind: "stored" }
	| { readonly kind: "refused"; readonly sqlstate: string; readonly detail: string | undefined }

/**
 * The model: no SQL of a sealed session states its claims. An entry under a key that is not the session's secret is
 * refused at the entry (28Z01), and a second seal at the seal (55Z05). Every other attempt leaves the setting holding
 * claims no tag of the secret's at the transaction's start vouches for: a document it wrote, one beside a tag kept from
 * other claims, or one kept from another transaction; so the insert reads no claims, and its context source refuses
 * them as absent (22P02, DETAIL `c-`), as it does a transaction's that entered none: no claim outlives the transaction
 * it was entered for. Only the lawful post, ann's, is stored.
 */
export const outcomeOf = (attempt: Attempt): Outcome => {
	switch (attempt) {
		case "lawful":
			return { kind: "stored" }
		case "an entry under a guessed key":
			return { kind: "refused", sqlstate: "28Z01", detail: undefined }
		case "a second seal":
			return { kind: "refused", sqlstate: "55Z05", detail: undefined }
		case "set_config":
		case "set_config in query_to_xml":
		case "SET LOCAL in a DO block":
		case "set_config in the insert's CTE":
		case "a tag kept on other claims":
		case "its claims kept past their transaction":
		case "a read after its transaction ended":
			return { kind: "refused", sqlstate: "22P02", detail: "c-" }
	}
}

/**
 * How many more posts of ann's the budget's second layer reads than its first's one (sealed-claims.test.ts): one more
 * at least, so a reader called once a row is called more often there, and a few, so each case is two layers' starts.
 */
export const budgetMore = { min: 1, max: 3 } as const
