/**
 * A generated program's call takes a principal of the program's own role and no other (packages/run's read and page
 * take `who: Principal<NoInfer<R>>`, R pinned by the program; a write's and a load's R is already their program's), so
 * a call passing another role's principal is a compile-time error, TS2345 at the call, and a call passing its own
 * typechecks. Each case is a source over the
 * checkout's generated modules (compiler/lower/test/golden: QTI media's reader read and loader write, the boundary's
 * reader page), all checked by one strict tsc run. Type safety only: the database enforces each role apart from it.
 *
 * Oracle: the specification, a call's principal is its program's role.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import {
	callGen,
	callLine,
	diagnosticsOf,
	featureOf,
	type RoleFeature
} from "#test/unit/run/roles.fixtures.ts"

/** A call typechecks exactly when its principal is its program's role; any other is TS2345 at the call. */
export const aCallTypechecksExactlyWhenItsPrincipalIsItsProgramsRole = property.exhaust(
	finite(callGen),
	{
		box: "a read, a page and a write, each with its own role's principal and with another role's",
		needs: { checkout: Checkout.dir, dir: Scratch.dir },
		situations: [
			"a read with its own role's principal",
			"a read with another role's principal",
			"a page with its own role's principal",
			"a page with another role's principal",
			"a write with its own role's principal",
			"a write with another role's principal"
		] satisfies ReadonlyArray<Reached<RoleFeature>>,
		check: (resources, c: Case<RoleFeature>) => (rc) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const dir = yield* resources.dir
				c.note(featureOf(rc))
				const found = yield* diagnosticsOf(checkout, dir, rc)
				assert.deepEqual(
					found,
					rc.whose === "its own role's" ? [] : [`${callLine}:TS2345`],
					featureOf(rc)
				)
			}),
		oracle: { kind: "specification", name: "a call's principal is its program's role" },
		show: featureOf,
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					"\tprogram: Read<I, O, R>,\n\tinput: I,\n\twho: Principal<NoInfer<R>>\n): Effect.Effect<O, ReadError, QueryDb | Deadline> =>",
				replacement:
					"\tprogram: Read<I, O, R>,\n\tinput: I,\n\twho: Principal<R>\n): Effect.Effect<O, ReadError, QueryDb | Deadline> =>",
				why: "A read's role is inferred from its principal as well as its program, so the reader's read with the loader's principal widens R to both roles and typechecks."
			}
		]
	}
)
