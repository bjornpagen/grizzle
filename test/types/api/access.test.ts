import { property } from "@bjornpagen/testing/property"
/**
 * The access agreement (test/support/agreement/access.ts): over drawn logins, Db.open needs a token, DbLayer.make a
 * verify, a workload over a role its declared contexts, and a role's query entries its declared contexts, exactly
 * where the engine's reading of the role needs them, and a rule over a role reads its base's closed relations and,
 * through the relations their definitions read, its base's derived relations. Each login is a block of one program a
 * batch checks disarmed. Oracle: the engine's reading of each drawn role. The witnesses reach every place a role reads
 * a context, every probe under both verdicts, each derived read under both, and each transport a login's layer
 * connects over.
 */
import { accessCases, accessProgram, accessRequired } from "#test/support/agreement/access.ts"
import { agreement } from "#test/support/types/batch/agreement.ts"

/**
 * Over drawn logins, Db.open needs a token, DbLayer.make a verify, and a workload over a role its contexts exactly as
 * the engine reads the role. Its budget, 60 runs and the runner's 200 steered cases,
 * is the pre-conversion suite's rotating count (60), restored because it costs no more: at TEST_SEED=777, run beside
 * the runner's default of 150, the whole run's process tree took 74.9 CPU-s against 131.4, every situation reached and
 * every kill killed alike (budgets/access.*.txt) (~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets,
 * 2026-11-16, load 470 to 670).
 */
export const access = agreement(
	accessCases,
	{
		budget: { floor: 15, steered: 200 },
		situations: accessRequired,
		notes: (c) => c.notes,
		program: accessProgram,
		oracle: { kind: "second-implementation", name: "the engine's reading of each drawn role" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/types/db.ts",
				original:
					"\tReadsToken<R> extends true ? { readonly token: string } : { readonly token?: string }",
				replacement:
					"\tReadsToken<R> extends true ? { readonly token?: string } : { readonly token?: string }",
				why: "Db.open takes no token for a role that reads a token's context (adapter/types/db.ts TokenOptions); the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/schema/world.ts",
				original:
					"export type DeclaredContexts<C> = C extends ReadonlyArray<infer X> ? NameOf<X> : never\n",
				replacement:
					"export type DeclaredContexts<C> = C extends ReadonlyArray<infer X> ? never : never\n",
				why: "a role's type declares no context: a program over a full role matching a context it declares, which the engine compiles, is refused."
			},
			{
				file: "packages/engine/src/types/schema/world.ts",
				original: "type EntryContextsWithin<Cx, Declared> = [Cx] extends [Declared]\n",
				replacement: "type EntryContextsWithin<Cx, Declared> = [Cx] extends [Cx]\n",
				why: "a role's type admits a query entry matching a context it does not declare, which role(...) refuses (entryContext): the stray role typechecks."
			},
			{
				file: "packages/engine/src/schema/world.ts",
				original:
					"\t\tconst contextBreak = entryContextBreak(contexts, queryUses(query).contexts)\n",
				replacement: "\t\tconst contextBreak = entryContextBreak(contexts, new Map())\n",
				why: "role(...) admits a query entry matching a context the role does not declare, which its type refuses: the stray role builds."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					"\tfor (const c of [...desc.contexts].toSorted((a, b) => compareStrings(a.name, b.name))) {\n",
				replacement:
					"\tfor (const c of [...desc.contexts].slice(1).toSorted((a, b) => compareStrings(a.name, b.name))) {\n",
				why: "the owned role drops its first declared context from what its Db holds: a program over the base matching it, which the full role's type admits, is OutsideRole."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original:
					'type ClosedHolder<S> = S extends { readonly kind: "role"; readonly base: unknown } ? S["base"] : S\n',
				replacement: "type ClosedHolder<S> = S\n",
				why: "a rule over a role holds a closed relation against the role's own entries, none of which is one: a program over a role matching the closed relation, whose rows every role reads, which the engine compiles, is refused."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\t\t\t? [DerivedRelations<R>] extends [keyof RelationsOf<S>]\n",
				replacement: "\t\t\t? [DerivedRelations<R>] extends [DerivedRelations<R>]\n",
				why: "a rule over a role reads a derived relation of its base whatever relations the role holds: a program over a role lacking the relation a definition reads, matching the derived relation, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\t\t\t: ReadThrough<S, R>\n",
				replacement: '\t\t\t: Refusal<"the relation is not in this query\'s schema">\n',
				why: "a rule over a role reads no derived relation of its base, as no role holds one as an entry: a program over a role holding the relation a definition reads, matching the derived relation, which the engine compiles, is refused."
			},
			{
				file: "packages/engine/src/types/derived/derived.ts",
				original: "\t\tDefinitionLevel<Q>,\n\t\tDefinitionRelations<Q>\n",
				replacement: "\t\tDefinitionLevel<Q>,\n\t\tnever\n",
				why: "a derived relation's type records none of the relations its definition reads, so every role reads it: a program over a role lacking the relation the definition reads, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\t\t: [N] extends [string]\n\t\t\t? N\n",
				replacement: "\t\t: [N] extends [string]\n\t\t\t? never\n",
				why: "a rule records no relation it matches by name among those it reads, so a definition reading only relations is read through every role: a program over a role lacking the relation the definition matches, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/engine/src/types/compute/call.ts",
				original: "\tCallContexts<A>,\n",
				replacement: "\tnever,\n",
				why: "a call reads none of the contexts its rows arguments read, so a role's type admits a query entry matching Org through a call's rows argument alone, which role(...) refuses (entryContext): the stray role at the call typechecks."
			},
			{
				file: "packages/engine/src/types/compute/call.ts",
				original: "\tCallRelations<A>\n>",
				replacement: "\tnever\n>",
				why: "a call reads none of the relations its rows arguments read, so a derived relation whose definition reads Task through a call's rows argument alone is read through every role: a program over a role lacking Task, matching TaskedAccounts, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\treadonly params: Params\n\treadonly readsContexts: () => Cx\n",
				replacement: "\treadonly params: Params\n\treadonly readsContexts: (read: Cx) => void\n",
				why: "a rule's contexts are carried contravariantly, so a rule a branch chose, one matching a context and one matching none, reads none: a program over a role whose rule a branch chose, matching a context the role does not declare, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original:
					"\treadonly readsRelations: () => Rl\n\treadonly reads?: Extract<readonly [Sole, Facts], never>\n",
				replacement:
					"\treadonly readsRelations: (read: Rl) => void\n\treadonly reads?: Extract<readonly [Sole, Facts], never>\n",
				why: "a rule's relations are carried contravariantly, so a rule a branch chose, one matching Task and one matching noIds's rows, which read no relation, reads none: BranchedAccounts, whose definition is that rule, records no relation, and a program over a role lacking Task matching it, which the engine refuses (OutsideRole), typechecks."
			},
			{
				file: "packages/grizzle/src/adapter/types/layer.ts",
				original:
					"\t/** No password: a socket connection that states one does not compile, and the parse refuses it. */\n\treadonly password?: never\n",
				replacement:
					"\t/** No password: a socket connection that states one does not compile, and the parse refuses it. */\n\treadonly password: ConnectionPassword\n",
				why: "a connection over the server's Unix socket needs a password (adapter/types/layer.ts UnixSocketConnection): a layer over the socket, which signs in with none, does not compile."
			}
		]
	},
	property.batched
)
