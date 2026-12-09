# Verdicts: cg-cli-surface
Status: error | Cost: $1.14 (first call $1.14, stream ended with no finish_reason after 1,620 chars, partial; retry-1 identical request ended `length` with no text, the gateway reported no cost: $0)

Partial: the first call's answer stopped inside finding 1; no later finding exists. The skill's error branch stops after one retry, so this slice holds one finding only. Verified against origin/main 854df8cce1.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | A boolean is refused or handled in another form by where it appears and how many times it repeats | PROVED (two of its three sub-claims; the third half proved) | `emit/cli.ts::parameterEntry` refuses a required boolean parameter (`UnsupportedFlag`) for the whole operation; `emit/cli.ts::argumentHead` returns none for `Boolean`, so `positionalEntry` refuses a boolean path parameter (`UnsupportedParameter`), held by `test/emit/refusals.test.ts` ("a boolean path parameter"). The refusals' JSDoc says "no call-expression form today". Effect 4.1.4 has the forms: `Argument.Literals("true","false")` (its Argument.ts doc names it for booleans) and `Flag.optional` with a presence check, which body fields and part headers already use. A repeated body boolean (`flatten.ts`: an array of booleans keeps kind `boolean`, `repeated: true`) is emitted `Flag.Boolean(name).pipe(Flag.atLeast(0))` (`bodyEntry`, `presence`); Effect gives every boolean flag a `--no-<name>` negation (`CommandSpec.ts::toFlag`), but `names/plan.ts::draftBody` reserves `no-<name>` only for `kind === "boolean" && !repeated`, so that negation escapes the collision check. The repeated-boolean parameter or part-header sub-claim is refuted: `parameter-input.ts::parameterInput` makes an array of booleans `String` repeated, and `inputRepeats` is false for `Boolean`. That also shows two forms for an array of booleans: repeated text as a parameter, a repeated negatable flag in a body. No round-1 or round-2 duplicate. | Land |

## 1. A boolean is refused or handled in another form by where it appears and how many times it repeats

**Evidence (origin/main 854df8cce1):**
- `packages/cli-generator/src/emit/cli.ts :: parameterEntry`: `if (parameter.required && input._tag === "Boolean") return Effect.fail(refuseOperation(new UnsupportedFlag(), flag.name))`. The whole operation is dropped, so an ordinary required `?confirm=` boolean query parameter costs the user the command.
- `emit/cli.ts :: argumentHead` returns `Option.none()` for `Boolean`, and `positionalEntry` refuses with `UnsupportedParameter`. `test/emit/refusals.test.ts` keeps this as a refusal family. Effect's `Argument.Literals("true", "false")` mapped to a boolean is the form it says is missing.
- Body fields: `names/flatten.ts` keeps an array of booleans as kind `boolean` with `repeated: true` (`repeatedKind` changes only `file`). `emit/cli.ts :: bodyEntry` and `presence` emit `Flag.Boolean(name)` piped to `Flag.atLeast(0)`. Effect 4.1.4's `CommandSpec.ts :: toFlag` gives every boolean flag the negation `no-<name>` unless `withoutNegation`. `names/plan.ts :: draftBody` sets `boolean = flag.kind === "boolean" && !flag.repeated` and calls `addOwner(owners, "no-" + name)` only then, so the repeated flag's live `--no-<name>` is in no owner set and a sibling field flag named `no-<name>` is not caught.
- Parameters: `names/parameter-input.ts :: parameterInput` turns an array of booleans into `{ _tag: "String", repeated: true }`, and `inputRepeats` is false for `Boolean`. The claim about a repeated boolean parameter or part header is refuted. The same OpenAPI shape, an array of booleans, is still repeated free text in a parameter and a repeated negatable flag in a body.

**Proposed fix (hard cutover, representation-first):** a boolean's CLI form is decided once from its cardinality, not by where it sits:
- one value: a negatable flag that is always `Flag.optional`; a required one fails at handling when absent, as part headers already do;
- a positional: `Argument.Literals("true","false")` mapped to a boolean;
- an array, in a parameter or a body alike: one repeated form whose negation, if any, the plan reserves.

This deletes the `UnsupportedFlag` required-boolean branch, `argumentHead`'s `Boolean` refusal (with its refusals-test family), and the `!flag.repeated` special case in `draftBody`'s `boolean`. `PlannedFlag.boolean` then derives from the one form, and every negation the emitter produces is in the owner set.

**Files:** `packages/cli-generator/src/emit/cli.ts`, `packages/cli-generator/src/names/plan.ts`, `packages/cli-generator/src/names/parameter-input.ts`, `packages/cli-generator/src/names/flatten.ts`, `packages/cli-generator/src/emit/help.ts`, `packages/cli-generator/src/emit/reasons.ts`, `packages/cli-generator/test/emit/refusals.test.ts`.
