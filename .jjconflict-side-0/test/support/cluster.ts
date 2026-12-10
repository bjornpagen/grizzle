import {
	checkoutHere,
	type CheckoutFamily,
	type ClusterFailed,
	familyHeld,
	familyOf,
	familyReached,
	homesHere,
	type MemberTls,
	memberAtPort,
	memberBroughtUp,
	type PgMember,
	type Platform,
	unitSettler
} from "@bjornpagen/testing/pg"
import { testWorkers } from "@bjornpagen/testing/workers"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { regex } from "arkregex"
import { Config, Context, Data, Effect, Layer, Option, type Scope } from "effect"
import { pgCluster } from "#test/support/env.ts"

/**
 * How a client verifies a member over TLS: the CA its server's certificate chains to, as its PEM text and its file, and
 * the PEM text of a CA that signed nothing the server presents, for the checks that must refuse a server they cannot
 * verify.
 */
type MemberCa = Extract<MemberTls, { readonly kind: "tls" }>

/**
 * A member as grizzle's tests reach it: over verify-full TLS at localhost, its CA stated (MemberCa), as grizzle's
 * network transport demands, and over its Unix socket beside it (packages/grizzle/src/adapter/types/layer.ts
 * Transport). The tests hold grizzle to both transports, the network's TLS and its refusals among them, so a member of
 * no TLS is no member they can reach.
 */
export type TlsMember = PgMember & Readonly<{ tls: MemberCa }>

/** A member whose cluster states no TLS (its network a socket alone), which no grizzle client reaches. */
class SocketOnlyMember extends Data.TaggedError("SocketOnlyMember")<{
	readonly member: string
}> {
	override get message(): string {
		return `member ${this.member} is reached over its socket alone: grizzle's tests reach a member over verify-full TLS as well as over its socket, so its cluster's network must be tls (pg.config.ts)`
	}
}

/** `member` as grizzle reaches it (TlsMember), or SocketOnlyMember when it states no TLS. */
export const overTls = (member: PgMember): Effect.Effect<TlsMember, SocketOnlyMember> =>
	member.tls.kind === "tls"
		? Effect.succeed({ ...member, tls: member.tls })
		: Effect.fail(new SocketOnlyMember({ member: member.name }))

/**
 * This checkout's family of grizzle's local cluster (pg.config.ts) as a process of a run reaches it: at the run's width
 * (@bjornpagen/testing/pg familyOf, of the checkout and homes checkoutHere and homesHere read, and the run's
 * testWorkers, which a case's child inherits from its run with the run's CPU allowance), whose members the run's
 * workers brought up at that width.
 */
const runFamily: Effect.Effect<CheckoutFamily, ClusterFailed, Platform> = Effect.map(
	Effect.all([checkoutHere, homesHere]),
	([checkout, homes]) => familyOf(pgCluster, checkout, homes, testWorkers)
)

/**
 * This checkout's family of grizzle's local cluster as a process no run started reaches it (a bench, a script): at the
 * width its state records, else at this process's own (@bjornpagen/testing/pg familyReached), since such a process
 * runs no workers, and the members a run of the recorded width holds are never settled at another under it.
 */
const reachedFamily: Effect.Effect<CheckoutFamily, ClusterFailed, Platform> = Effect.flatMap(
	Effect.all([checkoutHere, homesHere]),
	([checkout, homes]) => familyReached(pgCluster, checkout, homes)
)

/**
 * The first member of this checkout's family as a process no run lent a place to reaches it (TlsMember: its port,
 * socket, owner's password and CA): the family held by this process for the enclosing scope (@bjornpagen/testing/pg
 * familyHeld) and the member brought up as a run's worker brings up its own (memberBroughtUp, by its settle unit), so
 * it runs while this process needs it and stops once the last process holding the family has ended, however it ended.
 */
const firstMember: Effect.Effect<
	TlsMember,
	ClusterFailed | SocketOnlyMember,
	Platform | Scope.Scope
> = reachedFamily.pipe(
	Effect.flatMap(familyHeld),
	Effect.flatMap((held) => memberBroughtUp(held, 0, unitSettler)),
	Effect.flatMap(overTls)
)

/**
 * The member of this checkout's family at `port`, its family's claim, as a process of a run reaches it (runFamily: a
 * case's runner worker or a child its case started) and a client reaches it (TlsMember), read alone,
 * writing nothing and reading no other member (memberAtPort), so a process reaches the one member its parent's case runs
 * on at the cost of that member's read: a command line child reads one member a command, where it read every member of
 * the family (commandLineWorkflow's steered case 12 at cbafe522 spent its process tree's 60 s CPU budget on those
 * reads). It is read through a hold of the family this process makes for the read (@bjornpagen/testing/pg
 * familyHeld), so never mid-stop; the run's worker that started the case holds the family past it. A port no member is
 * at fails, naming the members' ports.
 */
export const memberAt = (
	port: number
): Effect.Effect<TlsMember, ClusterFailed | SocketOnlyMember, Platform> =>
	runFamily.pipe(
		Effect.flatMap(familyHeld),
		Effect.flatMap((held) => memberAtPort(held, port)),
		Effect.scoped,
		Effect.flatMap(overTls)
	)

/**
 * The variable a case's child process is lent its parent's place on the cluster by (shared.ts lend):
 * `<port>:<width>:<database>`, the member the case runs on, the permits of the case's budget it set aside for the child,
 * which the child draws from instead of a budget of its own (so the worker and its children hold no more than the
 * worker's budget, connections.ts workerConnections), and the case's database, which the child works in.
 */
export const lentVariable = "GRIZZLE_PG_LENT"

/** A place on the cluster a parent lent this process (lentVariable): the member's port, its permits, its database. */
interface Lent {
	readonly port: number
	readonly width: number
	readonly database: string
}

const lentText = regex("^([1-9][0-9]{0,4}):([1-9][0-9]*):([a-z_][a-z0-9_]*)$")

/**
 * The place this process's parent lent it (lentVariable), read through Config once: none for a process that holds a
 * budget of its own (a Vitest file, a runner worker, a bench), and a defect for a variable that names no place, which
 * only a broken parent writes.
 */
export const lentPlace: Effect.Effect<Option.Option<Lent>> = Config.String(lentVariable).pipe(
	Config.option,
	Effect.orDie,
	Effect.map(
		Option.map((text) => {
			const parsed = lentText.exec(text)
			if (parsed === null) {
				throw new Error(
					`${lentVariable}=${text} names no place: <port>:<width>:<database> it must be`
				)
			}
			return { port: Number(parsed[1]), width: Number(parsed[2]), database: parsed[3] }
		})
	)
)

/**
 * The member of grizzle's local cluster this process reaches, read once: a child its parent lent a place to reaches the
 * parent's member (lentPlace, memberAt); any other process, a bench's or a CLI child's, the first.
 */
const selectedMember: Effect.Effect<
	TlsMember,
	ClusterFailed | SocketOnlyMember,
	Platform | Scope.Scope
> = Effect.flatMap(lentPlace, (lent) =>
	Option.match(lent, {
		onNone: () => firstMember,
		onSome: (place) => memberAt(place.port)
	})
)

/**
 * The member of grizzle's local cluster this process reaches, read once when the layer is built, and where no parent
 * lent it one, the first, held up for the layer's life (firstMember). Nothing reads the cluster when a module loads:
 * code that reaches a member's facts needs this service, or the substrate built from it (substrate/substrate.ts), so a
 * test that provides neither cannot reach them, and a member that cannot be brought up is the typed failure of the
 * layer's build. The database tier provides it: Substrate's layers build it, a
 * bench's sweep, and a CLI child's configuration (cli/config.child.ts).
 */
export class InitializedCluster extends Context.Service<InitializedCluster, TlsMember>()(
	"grizzle-workspace/test/support/cluster/InitializedCluster"
) {
	static readonly layer = Layer.effect(InitializedCluster, selectedMember).pipe(
		Layer.provide(NodeServices.layer)
	)
}
