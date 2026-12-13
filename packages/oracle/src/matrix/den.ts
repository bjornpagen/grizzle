import type { Requirement } from "#oracle/matrix/types.ts"

/** DEN's requirements of grizzle next (see types.ts Requirement). */
export const denRequirements: ReadonlyArray<Requirement> = [
	{
		id: "DEN-001",
		consumer: "den",
		need: "a flow is read and refused as den's flow() refuses: names, reachability from a root, finishes, uses, windows, cron, dues, projections, start cycles, prefix-free stems, acyclic preconditions",
		caller: "den@5ca065c:packages/den/src/algebra/flow.ts:154 flow",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "missing: a Den.Check refusal-corpus test (Den.Check on next since 7ed9c4d052)"
		}
	},
	{
		id: "DEN-002",
		consumer: "den",
		need: "each flow lowers to its relations, integrity constraints and lock groups, a root's graph under DenRoot as insert-only facts",
		caller: "den@5ca065c:packages/den/src/lower/fragment.ts:502 lower",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status:
				"lowered for attempts in slice 1a (Den.Lower.Schema, Den.Lower.Programs); every flow still refused NotImplemented at lowerFlows until admission, spawns and payloads land; no emitted SQL (Lower.Write absent); PG19 probe of the representation only (research/C-DEN-2/v2-probe), not of emitted code"
		}
	},
	{
		id: "DEN-003",
		consumer: "den",
		need: "claim admits at most one unended attempt per task, only while due, without a result, inside its root's window, unpaused, its awaited facts present and its seats free, and reads back its own attempt or the named conflict",
		caller: "den@5ca065c:packages/den/src/lower/print.ts:1138 claimOf",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status:
				"lowered for attempts in slice 1a (Den.Lower.Schema, Den.Lower.Programs); every flow still refused NotImplemented at lowerFlows until admission, spawns and payloads land; no emitted SQL (Lower.Write absent); PG19 probe of the representation only (research/C-DEN-2/v2-probe), not of emitted code"
		}
	},
	{
		id: "DEN-004",
		consumer: "den",
		need: "one result per task, only from the attempt that holds its lease, and exactly one end per attempt (commit, refuse, exhaust, retry, fence, lapse)",
		caller: "den@5ca065c:packages/den/src/lower/print.ts:1200 commitOf",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status:
				"lowered for attempts in slice 1a (Den.Lower.Schema, Den.Lower.Programs); every flow still refused NotImplemented at lowerFlows until admission, spawns and payloads land; no emitted SQL (Lower.Write absent); PG19 probe of the representation only (research/C-DEN-2/v2-probe), not of emitted code"
		}
	},
	{
		id: "DEN-005",
		consumer: "den",
		need: "a resource is never held past its seat count and a claim holds all its seats or none",
		caller: "den@5ca065c:packages/den/src/lower/print.ts:1119 liveHoldsOf",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-006",
		consumer: "den",
		need: "a spent attempt's next attempt is due at the ladder's rung (census period doubling to the longest lease); untilSettled or once, never a counted retry",
		caller: "den@5ca065c:packages/den/src/runtime/turn.ts:287 rungMillis",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-007",
		consumer: "den",
		need: "a commit spawns along declared edges (one, each, by arm) and a start along its spawns, with explicit sha256 identities and computed dues",
		caller: "den@5ca065c:packages/den/src/lower/print.ts:1229 spawnedStepsOf",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-008",
		consumer: "den",
		need: "a root request keeps a given input (another input under one key refused) or derives its input from its key; exclusivity skips or waits in request order; windows and idle preconditions gate admission",
		caller: "den@5ca065c:packages/den/src/lower/print.ts:701 requestOfRoot",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-009",
		consumer: "den",
		need: "eligibility is decided by the database in the claiming statement, never on an earlier reading",
		caller: "den@5ca065c:packages/den/src/runtime/eligible.ts:176 eligible",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-010",
		consumer: "den",
		need: "retire deletes a finished root's graph and keeps its record, what it was requested with and its key, so the key never recurs",
		caller: "den@5ca065c:packages/den/src/runtime/retire.ts:33 retire",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-011",
		consumer: "den",
		need: "pause and resume a resource, pause handle or root kind as insert-only turn chains, at most one live turn each",
		caller: "den@5ca065c:packages/den/src/runtime/seats.ts:256 pauseIn",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-012",
		consumer: "den",
		need: "every call end maps to one runtime action per phase (classifyCallError), credential refusals fence and Behind or Migrating retry in process",
		caller: "den@5ca065c:packages/den/src/runtime/turn.ts:451 unwritten",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "missing: Den.Emit, which waits on Lower.Read and Lower.Write"
		}
	},
	{
		id: "DEN-013",
		consumer: "den",
		need: "claim and commit are each one round trip, at most 50 ms warm and 250 ms cold on PG19",
		caller: "den@5ca065c:packages/den/src/runtime/turn.ts:795 claimSeated",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	},
	{
		id: "DEN-014",
		consumer: "den",
		need: "den-model's trace checker accepts the traces of the lowered programs on PG19",
		caller: "den@5ca065c:packages/den-model/src/properties.ts:1 properties",
		owner: "C-DEN-2",
		coverage: {
			kind: "open",
			status: "NotImplemented: den flow (lowerFlows refuses every flow until its slice lands)"
		}
	}
]
