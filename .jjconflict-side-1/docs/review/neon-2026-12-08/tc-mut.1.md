# Neon review: the toolchain's testing library: fuzz, mutation, oracles, matchers, seeds (call 1 of 2)

Call `tc-mut.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/testing/src/fuzz.ts`
- `packages/testing/src/mutants.ts`
- `packages/testing/src/mutate.ts`
- `packages/testing/src/oracle.ts`

## Findings (verbatim)

1. **`packages/testing/src/oracle.ts` — `Equivalence<O>`, `structuralHash`, `set`, `by`, `ordered`, `equivalence`: hash function and formatter are decoupled from equality**
   > **Status:** fixed 6650d787 — oracle.ts Equivalence is { diff, hash, describe }, and set, ordered, by and equivalence build their hash and their words from their parts, so set takes no hash beside the comparison it keys and structuralHash is deleted.
   - **Why it matters:** Violates "make illegal states unrepresentable" and "parse, don't validate". `set(key, item)` forces every caller to pass a separate `key` hash function and documents an unchecked contract that `key` must agree with `item`. Passing `set(structuralHash, by(x => x.id, exact))` or `set(structuralHash, equivalence(customEq, describe))` compiles cleanly and silently fails both ways: duplicates with equal projections but different full values land in different buckets (missed duplicate bug — false negative), while equal sets fail to match (false positive). Nested sets `set(structuralHash, set(structuralHash, exact))` are also silently broken because `Hash.hash` on arrays is order-sensitive (`Hash.hash([1, 2]) !== Hash.hash([2, 1])`). Finally, `set` hardcodes `Formatter.format` and discards `equivalence`'s `describe` callback, printing opaque class instances without their private fields.
   - **Concrete change:** Bundle `hash` and `describe` into `Equivalence<O>` so every combinator preserves hash/equality consistency and domain formatting by construction, and delete `structuralHash` and `set`'s `key` parameter:
     ```ts
     export type Equivalence<O> = Readonly<{
     	diff: (left: O, right: O) => Option.Option<string>
     	hash: (value: O) => number
     	describe: (value: O) => string
     }>

     const mix = (h: number): number => {
     	let x = h | 0
     	x = Math.imul(x ^ (x >>> 16), 0x45d9_f3b)
     	x = Math.imul(x ^ (x >>> 16), 0x45d9_f3b)
     	return (x ^ (x >>> 16)) | 0
     }

     export const exact: Equivalence<unknown> = {
     	diff: (left, right) =>
     		Equal.equals(left, right)
     			? Option.none()
     			: Option.some(`${Formatter.format(left)} is not ${Formatter.format(right)}`),
     	hash: Hash.hash,
     	describe: Formatter.format
     }

     export const equivalence = <O>(
     	equals: (left: O, right: O) => boolean,
     	hash: (value: O) => number,
     	describe: (answer: O) => string
     ): Equivalence<O> => ({
     	diff: (left, right) =>
     		equals(left, right) ? Option.none() : Option.some(`${describe(left)} is not ${describe(right)}`),
     	hash,
     	describe
     })

     export const by = <O, K>(project: (answer: O) => K, inner: Equivalence<K>): Equivalence<O> => ({
     	diff: (left, right) => inner.diff(project(left), project(right)),
     	hash: (value) => inner.hash(project(value)),
     	describe: (value) => inner.describe(project(value))
     })

     export const ordered = <A>(item: Equivalence<A>): Equivalence<ReadonlyArray<A>> => ({
     	diff: (left, right) => { /* same loop calling item.diff */ },
     	hash: (items) => {
     		let h = items.length | 0
     		for (const el of items) h = (Math.imul(h, 31) + item.hash(el)) | 0
     		return h
     	},
     	describe: (items) => `[${Arr.join(Arr.map(items, item.describe), ", ")}]`
     })

     export const set = <A>(item: Equivalence<A>): Equivalence<ReadonlyArray<A>> => ({
     	diff: (left, right) => {
     		const difference = bagDifference(item.hash, (one: A, other: A) => Option.isNone(item.diff(one, other)))(left, right)
     		// format repeated / extra / missing using item.describe instead of Formatter.format
     	},
     	// Order-independent and sensitive to cardinality/repeats
     	hash: (items) => {
     		let sum = 0
     		for (const el of items) sum = (sum + mix(item.hash(el))) | 0
     		return (sum + Math.imul(items.length, 0x9e37_79b1)) | 0
     	},
     	describe: (items) => `{${Arr.join(Arr.map(items, item.describe), ", ")}}`
     })
     ```
   - **What it deletes & prevents:** Deletes the `structuralHash` export and the `key` parameter of `set` (giving `set` and `ordered` one uniform signature). Makes hash/equivalence mismatches across `exact`, `by`, `ordered`, `set`, and nested `set(set(...))` impossible to write, and eliminates opaque `Formatter.format` output for domain values inside sets.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). oracle.ts:9,37,48: `set(key, item)` takes a hash function separate from the equality it keys, so a set over `equivalence`, `by` or a nested set cannot be hashed consistently with its equality. Every caller today pairs `set(structuralHash, exact)` (test/unit/schema/compose.test.ts:264, cli-generator once.test.ts:745, oracle.fixtures.ts:109), so no wrong answer is live. Bundle hash and describe into Equivalence so `set` derives them from the item equivalence. At `vendor/toolchain/packages/testing/src/oracle.ts:9`.

2. **`packages/testing/src/mutants.ts` — `holderOf`, `nameOf`, and `pipeStage`: curried `Effect.fn("name")(body, ...pipeables)` is completely missed (plus `MethodDeclaration` and `PropertyAssignment` in `nameOf`)**
   > **Status:** fixed 09aea971 — mutants.ts names a mutant by the function it is in wherever that function is held (a method, an object literal's property, a class field, the body of a traced and curried Effect.fn("span")(body, ...pipeables)), and drops each of a traced making's pipeables, never its span's options.
   - **Why it matters:** Real bug affecting `mutantsOf` on line 346 of `mutants.ts` itself and every traced `Effect.fn("...")` across the repository, plus duplicated recognition logic. Both `holderOf` and `pipeStage` use `method(call)` expecting `call.expression` to be a `PropertyAccessExpression`. For traced `Effect.fn("span.name")(body, ...pipeables)`, `call.expression` is a `CallExpression`, so `method(call)` returns `undefined`. Consequently:
     1. `pipeStage` produces **zero mutants** for every pipeable attached to any traced `Effect.fn("...")(body, p1, p2)` (leaving `Effect.retry`, `Effect.mapError`, `Effect.ensuring`, etc. completely unmutated).
     2. `holderOf` returns the outer call instead of the enclosing `VariableDeclaration`, so `nameOf` returns `undefined` and every mutant inside every traced `Effect.fn` gets `fn: "<module>"`. Because mutant ordinals are keyed by `(file, operator, fn, original, replacement)`, every traced `Effect.fn` in a file shares one `<module>` counter, breaking mutant-ID stability across unrelated edits and invalidating `Equivalent` judgments.
     3. `nameOf` also ignores `MethodDeclaration` (even though `isFunctionLike` handles it) and `PropertyAssignment` handler tables (`{ foo: () => ... }`), collapsing those to `"<module>"` too.
   - **Concrete change:** Collapse both `Effect.fn` checks into one `effectFnCall` recognizer (excluding the inner call of a curried `Effect.fn("name", opts)(...)` so span options are never mistaken for pipeables), use it in both `holderOf` and `pipeStage`, and resolve method and property-assignment names in `nameOf`:
     ```ts
     type EffectFnCall = Readonly<{
     	callee: ts.Expression
     	body: ts.Expression
     	pipeables: ReadonlyArray<ts.Expression>
     }>

     const isEffectFnMethod = (node: ts.Node, names: ReadonlyArray<string>): boolean => {
     	const found = method(node)
     	return found !== undefined && names.includes(found.callee.name.text)
     }

     const effectFnCall = (node: ts.Node): Option.Option<EffectFnCall> => {
     	if (!ts.isCallExpression(node)) return Option.none()
     	const isTraced =
     		ts.isCallExpression(node.expression) && isEffectFnMethod(node.expression, ["fn"])
     	const isDirect =
     		isEffectFnMethod(node, ["fn", "fnUntraced"]) &&
     		!(ts.isCallExpression(node.parent) && node.parent.expression === node)
     	if (!isTraced && !isDirect) return Option.none()
     	const [body, ...pipeables] = node.arguments
     	return body === undefined
     		? Option.none()
     		: Option.some({ callee: node.expression, body, pipeables })
     }

     const holderOf = (fn: ts.ArrowFunction | ts.FunctionExpression): ts.Node =>
     	Option.match(effectFnCall(fn.parent), {
     		onSome: (matched) => (matched.body === fn ? fn.parent.parent : fn.parent),
     		onNone: () => fn.parent
     	})

     const nameOf = (node: ts.Node): string | undefined => {
     	if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name !== undefined && ts.isIdentifier(node.name)) {
     		return node.name.text
     	}
     	if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return undefined
     	const holder = holderOf(node)
     	return (ts.isVariableDeclaration(holder) || ts.isPropertyAssignment(holder)) &&
     		ts.isIdentifier(holder.name)
     		? holder.name.text
     		: undefined
     }
     ```
     In `pipeStage`, replace the `fnUntraced`/`fn` branch with `Option.match(effectFnCall(node), ...)` emitting `${slice(matched.callee)}(${Arr.join([slice(matched.body), ...without(stages, index)], ", ")})` uniformly for direct and curried calls.
   - **What it deletes & prevents:** Deletes the duplicated `"fnUntraced" || "fn"` checks in `holderOf` and `pipeStage`. Eliminates silent omission of `pipe-stage` mutants on traced `Effect.fn` declarations and prevents cross-function mutant-ID collisions under `"<module>"`.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). mutants.ts:86-112 and :230-259 recognize a holder or pipe stage only through a PropertyAccess callee, so the traced form `Effect.fn('name')(body, ...pipeables)` (158 uses in the repo) gets no holder name (its mutants fall to '<module>' or the outer name, colliding ordinal keys at :559) and no pipe-stage mutants for its pipeables; the inner `Effect.fn('name')` call is matched with the string as its body. nameOf also ignores MethodDeclaration and PropertyAssignment. Recognize the curried call and those declarations. At `vendor/toolchain/packages/testing/src/mutants.ts:86`.

3. **`packages/testing/src/oracle.ts` — `agree`: accepts a 1-side array (a check that cannot fail) and inverts left/right in its failure message**
   > **Status:** fixed 6650d787 — agree takes Sides<O>, a first side and at least one other, so a one-sided check does not compile, and Disagreement's message names the first side first, derived, never stored.
   - **Why it matters:** Real bug ("a check that cannot fail") and violation of "make illegal states unrepresentable". `sides: Arr.NonEmptyReadonlyArray<Side<O>>` accepts `agree([["impl", answer]], comparison)`, for which `Arr.tailNonEmpty(sides)` is empty and `agree` unconditionally returns `Effect.void` without running `comparison` even once (not even catching a duplicate element under `set`). Additionally, `agree` compares `comparison(firstAnswer, answer)` (`firstName` = left, `name` = right) yet formats `message` as `${name} disagrees with ${firstName}: ${difference.value}`, putting the right side first in the sentence while `only left` / `left holds` / `${left} is not ${right}` refers to `firstName` — misdirecting anyone reading a failure to the wrong side.
   - **Concrete change:** Require at least two sides in the type and align the message's left-to-right side order with `comparison(firstAnswer, answer)`:
     ```ts
     export type Sides<O> = readonly [Side<O>, Side<O>, ...ReadonlyArray<Side<O>>]

     export const agree = <O>(
     	sides: Sides<O>,
     	comparison: Equivalence<O>
     ): Effect.Effect<void, Disagreement> => {
     	const [[firstName, firstAnswer], ...rest] = sides
     	for (const [name, answer] of rest) {
     		const difference = comparison.diff(firstAnswer, answer)
     		if (Option.isSome(difference)) {
     			return Effect.fail(
     				Disagreement.make({
     					first: firstName,
     					second: name,
     					difference: difference.value,
     					message: `${firstName} disagrees with ${name}: ${difference.value}`
     				})
     			)
     		}
     	}
     	return Effect.void
     }
     ```
   - **What it deletes & prevents:** Deletes `Arr.headNonEmpty` and `Arr.tailNonEmpty` calls. Makes 0-side and 1-side vacuous `agree` calls a compile error, and eliminates left/right misattribution in `Disagreement.message`.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). oracle.ts:110-126: `agree` takes a NonEmpty array of sides, so a one-side call compares nothing and always passes; no caller does it today. Require at least two sides in the type (a first side plus a non-empty rest). The message naming is a wording nit: 'left' is the first side, not an inversion. At `vendor/toolchain/packages/testing/src/oracle.ts:110`.

4. **`packages/testing/src/fuzz.ts` — `FuzzTime` and `budgetOf`: validates and discards proof, then re-parses an untyped `string` with a silent fallback to `Duration.hours(NaN)`**
   > **Status:** fixed 2e1ab0ec — FuzzTime decodes Go's -fuzztime text once into a FuzzBudget arm (CPU milliseconds or a count of cases), which the run's wire carries to each test process; budgetOf and its Duration.hours catch-all are deleted.
   - **Why it matters:** Violates "parse, don't validate", "no fallbacks", and "closed vocabularies live at their owner". `FuzzTime` checks `^[0-9]{1,9}(x|ms|s|m|h)$` and returns a plain `string`, discarding both the proof and the matched `(count, unit)`. `budgetOf` accepts any raw `string` ("once `FuzzTime` admitted it"), probes suffixes in a fragile order-dependent ternary chain (`"ms"` must precede `"s"`), and falls through unconditionally to `Duration.hours(count)`. Any invalid input passed to `budgetOf` silently succeeds: `"10d"` becomes 10 hours, and `"abc"` becomes `Duration.hours(NaN)`, where `cpu >= NaN` in `spent` is always `false` — silently turning a malformed budget into an infinite `"until-failure"` fuzz run.
   - **Concrete change:** Parse once at the Schema boundary from `string` directly into `FuzzBudget` using one capture regex and a closed `DURATION_UNITS` dispatch table, and delete `budgetOf`:
     ```ts
     const FUZZ_TIME = regex("^([0-9]{1,9})(x|ms|s|m|h)$")

     const DURATION_UNITS = {
     	ms: Duration.millis,
     	s: Duration.seconds,
     	m: Duration.minutes,
     	h: Duration.hours
     } as const

     const parseFuzzTime = (input: string): Option.Option<FuzzBudget> => {
     	const match = FUZZ_TIME.exec(input)
     	if (match === null) return Option.none()
     	const [, digits, unit] = match
     	const count = Number.parseInt(digits, 10)
     	return Option.some(
     		unit === "x"
     			? { kind: "cases", cases: count }
     			: { kind: "cpu", duration: DURATION_UNITS[unit](count) }
     	)
     }
     ```
     Expose `FuzzTime` as a `Schema` decoding `Schema.String` directly into `FuzzBudget` via `parseFuzzTime` (failing decoding on `Option.none()`).
   - **What it deletes & prevents:** Deletes `budgetOf` and the 4-way `Str.endsWith` ternary chain with its silent `: Duration.hours(count)` catch-all. Makes passing unparsed strings to budget construction, misordering `"ms"` vs `"s"`, and silently converting garbage into `Duration.hours(NaN)` infinite loops impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). fuzz.ts:36-52: FuzzTime validates the text, then budgetOf re-parses the string with a Duration.hours catch-all arm. Every caller decodes first (runner/fuzz.ts:57, vitest/global-setup.ts:49), but vitest/run.ts:102 re-reads the wire text. Decode into a FuzzBudget value in the schema and pass that, deleting the re-parse. At `vendor/toolchain/packages/testing/src/fuzz.ts:36`.

5. **`packages/testing/src/mutants.ts` — `site.add` in `locatedOf`: deduplication keys on `operator`, contradicting its contract and emitting duplicate identical mutants**
   > **Status:** fixed 09aea971 — two edits that make one text are one mutant, the first proposed, a site keyed on its span and replacement alone.
   - **Why it matters:** Real bug contradicting the stated contract on `Site` ("records an edit once however many rules propose it") and `locatedOf` ("An edit proposed twice, by two rules or by two visits, is one mutant"). Because `edit` is `[operator, String(start), String(end), replacement]`:
     - `const f = () => true` and `const f = () => false` emit two identical mutants (one `"boolean-return"`, one `"boolean"`) on the exact same span and replacement.
     - `const f = () => { return true }` emits two mutants producing the exact same file text (`

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). mutants.ts:536 keys a site's dedup on its operator as well as span and replacement, so `() => true` gets a boolean-return mutant (:488) and a boolean mutant (:364) with the same span and replacement, each judged. Key on span plus replacement (the resulting text), as the contract states. At `vendor/toolchain/packages/testing/src/mutants.ts:536`.
