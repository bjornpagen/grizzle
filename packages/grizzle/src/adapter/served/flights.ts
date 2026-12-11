import { Array as Arr, Order } from "effect"
import {
	type FlightCall,
	flightCallOf,
	type FlightContext,
	type FlightGeneration,
	type FlightKey,
	type FlightSource,
	flightGeneration,
	generationFlightOf,
	routineAdviceUnder,
	type ServableWrite,
	writerGrants,
	writerRole
} from "#compiler/plan/change.ts"
import {
	type CompileError,
	Engine,
	type Identifier,
	type SqlStatement
} from "#compiler/plan/common.ts"

/**
 * The flights of one login's served file (adapter/served/project.ts loginFlights): each of its ChangeSet variants' flight
 * (FlightSource), its body's reach among it, which the writer's grants are read off.
 */
export interface LoginFlights {
	readonly flights: ReadonlyArray<FlightSource>
}

/**
 * What names a generation's installation: its root level's schema, every level's schema, which its functions'
 * search_path holds (the root's first, then the others in code point order, generationOver, so a compile that knows the
 * levels as a chain and one that knows them as a set name one path), and the fingerprint of the snapshot its flights run
 * against.
 */
export interface GenerationInstallation {
	readonly root: Identifier<"schema">
	/** Every level's schema of the installation, the root's among them, in any order. */
	readonly levels: ReadonlyArray<string>
	readonly fingerprint: string
	readonly grants: GenerationGrants
}

/**
 * Where a generation's writer grants come from: `folded` over the installation's statements, what creates each relation
 * and function a flight reaches (physical/ddl/writer.ts writerGrants), for a generation generate writes and migrate
 * installs; or none, `inProcess`, for a generation a served file compiled in process names, which no migrate installs.
 */
export type GenerationGrants =
	| { readonly kind: "folded"; readonly statements: ReadonlyArray<SqlStatement> }
	| { readonly kind: "inProcess" }

/**
 * The generation of `installation`'s flights, every login's of `logins` (physical/ddl/flights.ts flightGeneration),
 * under its writer and its grants, the fold over every flight's reach (physical/ddl/writer.ts writerGrants).
 */
export const generationOver = (
	installation: GenerationInstallation,
	logins: ReadonlyArray<LoginFlights>
): Engine.Result<FlightGeneration, CompileError> =>
	flightGeneration({
		schema: installation.root,
		fingerprint: installation.fingerprint,
		schemas: [
			installation.root,
			...Arr.sort(
				Arr.filter(Arr.dedupe(installation.levels), (level) => level !== installation.root),
				Order.String
			)
		],
		writer: writerRole(installation.root),
		flights: Arr.flatMap(logins, (l) => l.flights),
		grants:
			installation.grants.kind === "folded"
				? writerGrants(
						Arr.flatMap(logins, (l) => Arr.map(l.flights, (f) => f.body.reach)),
						installation.grants.statements
					)
				: []
	})

/**
 * How the served write `compiled` is called as `generation` installs its flight `key` (generationFlightOf, flightCallOf):
 * the generation's schema, the flight's function, input and output, the body's line map and the call's text. Every call
 * of a flight is made here, a served file's (adapter/served/project.ts) and a generation a test installs alike.
 */
export const calledFlight = (
	generation: FlightGeneration,
	compiled: ServableWrite,
	key: FlightKey
): FlightCall => flightCallOf(compiled, generation.schema, generationFlightOf(generation, key))

/**
 * Where a write compiled now through a role, one no served file carries, names its flight (ownFlight): its
 * installation, holding no grants (GenerationGrants `inProcess`), its login and role by their declared names, the
 * theory role that calls the flight, and the installation's plan advice, which its routine runs under
 * (routineAdviceUnder).
 */
export interface FlightOrigin {
	readonly installation: GenerationInstallation
	readonly login: string
	readonly role: string
	readonly grantee: string
	readonly planAdvice: keyof typeof routineAdviceUnder
}

/**
 * A write compiled now as the one flight of a generation of its own (ownFlight): the flight's source, the installation
 * it was named under and the call of it. Its generation holds no grants, which no part of G is (physical/ddl
 * flights.ts flightGeneration), so whoever installs it names the same G with the grants folded over the installation's
 * own statements (GenerationGrants `folded`), as a test's harness does before the write runs.
 */
export interface OwnFlight {
	readonly source: FlightSource
	readonly installation: GenerationInstallation
	readonly call: FlightCall
}

/**
 * `compiled`, a write compiled now through `origin`'s role for the contexts `claims` holds a fact of, as the one flight
 * of a generation of its own (generationOver, calledFlight): its key the login's and role's, the program `program`, its
 * variant the claims in code point order, each held, so equal writes name one generation; its advice its plan's under
 * the installation's (routineAdviceUnder).
 */
export const ownFlight = (
	origin: FlightOrigin,
	compiled: ServableWrite,
	program: string,
	claims: ReadonlySet<string>,
	advice: Parameters<(typeof routineAdviceUnder)["pinned"]>[0]
): Engine.Result<OwnFlight, CompileError> => {
	const variant: ReadonlyArray<FlightContext> = Arr.map(
		Arr.sort([...claims], Order.String),
		(context) => ({ context, holding: true })
	)
	const key: FlightKey = { login: origin.login, role: origin.role, program, variant }
	const source: FlightSource = {
		key,
		grantee: origin.grantee,
		body: compiled.flight,
		advice: routineAdviceUnder[origin.planAdvice](advice)
	}
	return Engine.map(generationOver(origin.installation, [{ flights: [source] }]), (generation) => ({
		source,
		installation: origin.installation,
		call: calledFlight(generation, compiled, key)
	}))
}
