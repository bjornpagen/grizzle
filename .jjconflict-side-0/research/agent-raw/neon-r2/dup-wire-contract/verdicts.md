# Verdicts: dup-wire-contract
Status: stop | Cost: $1.75 (sum across all attempts)

First call ended length with 18,400 chars ($1.16); cont-1 finished it (stop, $0.59); combined.md is both. Checked against grizzle origin/main 7f53010b.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | Wire frames and the unrouted CallError encoded outside the engine's event table (`packages/grizzle/src/http/handler.ts :: routeErrorJson; packages/grizzle/src/client/call.ts :: framesOf, Reading.whole`) | PROVED | handler.ts routeErrorJson writes `{ _tag, retry, message }` by hand, a copy of engine live/codec.ts encodeError (`{ [wireTag]: error._tag, retry, ...callErrors[tag].payload by slot }`) for live/events.ts callErrors.route (`payload: { message: 'text' }`), so a change to the route error's payload or to wireTag reaches the coded errors and not this one. client/call.ts framesOf has the descriptor's role but returns `{ kind: 'event' }` for both 'item' and 'ready', so advance re-identifies the whole-making event by the string `reading.whole` ('ready' / 'outcome'). | Land |
| 2 | ItemOf excludes on `kind` while events discriminate on `_tag`: error and end leak into Watched.events (`packages/grizzle/src/client/client.ts :: ItemOf, Watched`) | PROVED | client.ts: `export type ItemOf<X> = Exclude<EventOf<X>, { readonly kind: 'error' \| 'end' }>`; engine live/events.ts EventNamed is `{ readonly _tag: Name } & PayloadOf<...>` (EventOfShape over every name of events[S], error and end included), and no event has `kind`, so the Exclude removes nothing and `Watched<X>['events']` admits the error and end events the runtime never yields. | Land |
| 3 | The OpenAPI document's wire envelope has no format and documentWire trusts unknown input (`packages/openapi/src/document.ts :: documentWire, referenced; packages/openapi/src/openapi.ts :: openApiDocument`) | PROVED | document.ts documentWire(document: unknown) starts `const read = trusted<WiredDocument>(document)` and trusts every RoleWitness and MemberWire inside; openapi.ts writes no formatKey (only served/json.ts writes `[formatKey]: formatOf.served`, and core/format.ts formatOf lists snapshot, meta, served), so an openapi/<login>.json of another grizzle is read as this one's; referenced parses the shared index with `Number(target.slice(sharedPointer.length))`. clientCalls and the public clientOf take the document as unknown. Settled migration bankruptcy (AGENTS.md): grizzle reads exactly its own format and refuses another's. | Land |
| 4 | The route path /<login>/<role>/<program> is spelled in three places and re-parsed by the client (`packages/openapi/src/openapi.ts :: operationOf; packages/grizzle/src/http/routes.ts :: routeLine; packages/grizzle/src/client/client.ts :: routeOf`) | PROVED | openapi.ts writes `path: `/${file.login}/${role.name}/${member.name}``; http/routes.ts routeLine writes `POST /${route.login}/${route.role}/${route.program}`; documentWire hands the client operations keyed by the raw path, and client.ts routeOf splits it on '/' again, a defect on any other shape. No symbol is shared between them. | Land |
| 5 | A role with no served program is absent from the runtime client but typed present (`packages/grizzle/src/client/client.ts :: clientCalls, Client`) | PROVED | clientCalls builds `roles` only inside `for (const [path, wire] of read.operations)` with `roles[route.role] ?? {}`, so a role with no operation never appears, while Client<L, E> maps every role of L to RoleClient; openapi.ts roleDescription writes 'it serves no program' for `programs.length === 0`, so such roles exist in documents. | Land |
| 6 | The document's per-role bearer requirement is dropped by its reader; the client sends the token to every role (`packages/openapi/src/document.ts :: DocumentWire; packages/grizzle/src/client/client.ts :: clientCalls`) | PROVED | openapi.ts sets each operation's security from readsContext(role) (`security: []` for a role that reads no token context); document.ts DocumentWire carries no such fact; clientCalls computes one `token = tokenOf(options)` and passes it to every memberCalls. Server side, adapter/db/served.ts dbClaims runs `verified(check.verify, token)` whenever a token is given and the layer has a verify, whatever the role's contexts, so an expired login token refuses a call to a role the document states needs none. Neon's server-side alignment is not judged a defect here (verifying a given token fails closed). | Land |
| 7 | The client reads any 200 as an event stream; a malformed frame dies as a defect, not a typed CallError (`packages/grizzle/src/client/call.ts :: exchange, framesOf, answer`) | PROVED | exchange maps `response.status === 200 ? sseEvents(response.stream) : Stream.fail(...)` with no content-type check; framesOf does `trustedJson(frame.data)` and `Option.getOrThrowWith(descriptorOf(...), () => defect(...))` inside Stream.map, so a proxy's 200 text/html or a corrupt frame is a die, never reading.cut's transport / commitUnknown (CONTRIBUTING.md: foreign input needs a narrowing reader that fails closed with a typed error). | Land |
| 8 | An end before the first whole value is a silent end for watch and a defect for once (`packages/grizzle/src/client/call.ts :: Batch, advance, callsOf`) | PROVED | advance's `case 'ended': return [{ ...batch, over: true }, [{ kind: 'ended' }]]` whatever batch.pending holds or whether any value was whole; once then hits `onNone: () => Effect.sync(() => defect('an answer ended before its first value'))` (call.ts:337). Batch is `{ state, pending, over: boolean }`. | Land |
| 9 | HttpConfig has an optional `attest`; Attesting holds attest and names as independent fields (`packages/grizzle/src/http/handler.ts :: HttpConfig, Attesting, attestingOf, openingAttested`) | PROVED | HttpConfig (public via @bjornpagen/grizzle/http) is `... & ({ readonly attest?: Attest<Ls> } \| ... \| { readonly attest?: never })`; CONTRIBUTING.md Total records: 'A public input has no optional property either'. Attesting is `{ attest: Option; names: ReadonlySet<string> }`, so attest none with names nonempty is expressible and openingAttested re-checks it per request; attestingOf accepts an attest no role reads. | Land |
| 10 | http and client bypass the plan facades; maxStackDepth defined in a facade (`packages/grizzle/src/http/events.ts, handler.ts, request.ts; packages/grizzle/src/client/client.ts; packages/engine/src/plan/migrate.ts :: maxStackDepth`) | DISPROVED | Every import of #compiler/live/index.ts and #compiler/plan/common.ts from http/ and client/ is `import type` (grep), and engine plan/migrate.ts's header states the rule: 'Types are read from any facade: a type loads no module'; the facades govern what loads. maxStackDepth is a published-limit constant with its @limitKind evidence in the module that exports it to its one consumer (adapter/admission/expectation.ts), which the bound rule allows. | Drop |
| 11 | An answer refused before its member runs never resolves pending (`packages/grizzle/src/http/handler.ts :: answerProgress, answerEvents`) | PROVED | answerProgress starts `read = { kind: 'unasked' }` and only progress.reading (attached on routeCall's success) moves it; a RouteUnserved or a routeCall refusal streams refusedFrames without it, and readReached(unasked, n) is false for every n, so pending(0) waits forever. httpAnswers is internal (http/index.ts exports httpHandler only) and used by test/pg/http/stream.test.ts and test/unit/adapter/services.test.ts. The production-overhead part (a Deferred per pull on every request) is a cost, not a correctness defect, and is not judged here. | Land |
| 12 | The Node bridge resolves a `//host/...` target as an authority and routes its path (`packages/grizzle/src/http/node.ts :: fetchRequest`) | PROVED | fetchRequest builds `new URL(target, 'http://grizzle.invalid')`; `node -e` shows `new URL('//ignored/login/role/program', origin)` has host 'ignored' and pathname '/login/role/program', which requestLine routes as `POST /login/role/program`. The lowercase-method part is unreached (Node's llhttp parser admits only upper-case methods) and the synchronous-throw part was not established. | Land |
| 13 | Schema sharing may hoist a $ref node; deedOf falls back to no relations (`packages/openapi/src/openapi.ts :: schemaSharing, deedOf`) | PROVED | schemaSharing.parts shares any non-list object, a `{ $ref }` component reference included, while wireSharing.parts refuses a node holding referenceKey; engine core/share.ts hoists any repeated node whose canonical text is longer than its reference, so a component name longer than `shared.<digest>` referenced twice becomes a $ref to a $ref. deedOf: `relations: shape.shape === 'write' ? shape.outcome.relations : []`, a fallback for a change member whose shape is not write. The keyword-allowlist and allOf-overwrite parts were not established. | Land |

## 1. Wire frames and the unrouted CallError encoded outside the engine's event table

Evidence: handler.ts routeErrorJson writes `{ _tag, retry, message }` by hand, a copy of engine live/codec.ts encodeError (`{ [wireTag]: error._tag, retry, ...callErrors[tag].payload by slot }`) for live/events.ts callErrors.route (`payload: { message: 'text' }`), so a change to the route error's payload or to wireTag reaches the coded errors and not this one. client/call.ts framesOf has the descriptor's role but returns `{ kind: 'event' }` for both 'item' and 'ready', so advance re-identifies the whole-making event by the string `reading.whole` ('ready' / 'outcome').

Proposed fix: Export from live/codec.ts an encoder for the witness-free door errors derived from callErrors (the route error's JSON) and delete routeErrorJson; have framesOf return the descriptor's role as its arrival kind (item | whole | failed | ended), deleting Reading.whole's string.

Files: `packages/grizzle/src/http/handler.ts`, `packages/grizzle/src/client/call.ts`, `packages/engine/src/live/codec.ts`, `packages/engine/src/plan/runtime.ts`, `packages/engine/src/plan/client.ts`

## 2. ItemOf excludes on `kind` while events discriminate on `_tag`: error and end leak into Watched.events

Evidence: client.ts: `export type ItemOf<X> = Exclude<EventOf<X>, { readonly kind: 'error' | 'end' }>`; engine live/events.ts EventNamed is `{ readonly _tag: Name } & PayloadOf<...>` (EventOfShape over every name of events[S], error and end included), and no event has `kind`, so the Exclude removes nothing and `Watched<X>['events']` admits the error and end events the runtime never yields.

Proposed fix: Define the value-bearing event type in live/events.ts from the events table's roles (item and ready), export it through plan/client.ts and use it for Watched.events, deleting ItemOf's Exclude; a type test pins that it holds no error or end.

Files: `packages/grizzle/src/client/client.ts`, `packages/engine/src/live/events.ts`, `packages/engine/src/plan/client.ts`

## 3. The OpenAPI document's wire envelope has no format and documentWire trusts unknown input

Evidence: document.ts documentWire(document: unknown) starts `const read = trusted<WiredDocument>(document)` and trusts every RoleWitness and MemberWire inside; openapi.ts writes no formatKey (only served/json.ts writes `[formatKey]: formatOf.served`, and core/format.ts formatOf lists snapshot, meta, served), so an openapi/<login>.json of another grizzle is read as this one's; referenced parses the shared index with `Number(target.slice(sharedPointer.length))`. clientCalls and the public clientOf take the document as unknown. Settled migration bankruptcy (AGENTS.md): grizzle reads exactly its own format and refuses another's.

Proposed fix: Make the openapi document a formatted file (formatOf.openapi, written into the root x-grizzle-wire by the one envelope type both writer and reader use) and have documentWire return a Result that refuses another format or a malformed envelope as ClientDocumentRefused before trusting any payload.

Files: `packages/openapi/src/document.ts`, `packages/openapi/src/openapi.ts`, `packages/engine/src/core/format.ts`, `packages/grizzle/src/client/client.ts`

## 4. The route path /<login>/<role>/<program> is spelled in three places and re-parsed by the client

Evidence: openapi.ts writes `path: `/${file.login}/${role.name}/${member.name}``; http/routes.ts routeLine writes `POST /${route.login}/${route.role}/${route.program}`; documentWire hands the client operations keyed by the raw path, and client.ts routeOf splits it on '/' again, a defect on any other shape. No symbol is shared between them.

Proposed fix: One route module (the HttpRoute value and its path) that openapi.ts, routes.ts and the client all use, with documentWire returning operations by their structured route; delete routeOf.

Files: `packages/openapi/src/openapi.ts`, `packages/openapi/src/document.ts`, `packages/grizzle/src/http/routes.ts`, `packages/grizzle/src/client/client.ts`

## 5. A role with no served program is absent from the runtime client but typed present

Evidence: clientCalls builds `roles` only inside `for (const [path, wire] of read.operations)` with `roles[route.role] ?? {}`, so a role with no operation never appears, while Client<L, E> maps every role of L to RoleClient; openapi.ts roleDescription writes 'it serves no program' for `programs.length === 0`, so such roles exist in documents.

Proposed fix: Seed the client's roles from the document's role table (read.roles), every role an entry, and refuse an operation of a role not in it; delete the `?? {}` fallback.

Files: `packages/grizzle/src/client/client.ts`

## 6. The document's per-role bearer requirement is dropped by its reader; the client sends the token to every role

Evidence: openapi.ts sets each operation's security from readsContext(role) (`security: []` for a role that reads no token context); document.ts DocumentWire carries no such fact; clientCalls computes one `token = tokenOf(options)` and passes it to every memberCalls. Server side, adapter/db/served.ts dbClaims runs `verified(check.verify, token)` whenever a token is given and the layer has a verify, whatever the role's contexts, so an expired login token refuses a call to a role the document states needs none. Neon's server-side alignment is not judged a defect here (verifying a given token fails closed).

Proposed fix: Carry each role's token requirement in the wire envelope from the same readsContext the security block uses, and have the client attach the token only to operations of roles that read one.

Files: `packages/openapi/src/openapi.ts`, `packages/openapi/src/document.ts`, `packages/grizzle/src/client/client.ts`

## 7. The client reads any 200 as an event stream; a malformed frame dies as a defect, not a typed CallError

Evidence: exchange maps `response.status === 200 ? sseEvents(response.stream) : Stream.fail(...)` with no content-type check; framesOf does `trustedJson(frame.data)` and `Option.getOrThrowWith(descriptorOf(...), () => defect(...))` inside Stream.map, so a proxy's 200 text/html or a corrupt frame is a die, never reading.cut's transport / commitUnknown (CONTRIBUTING.md: foreign input needs a narrowing reader that fails closed with a typed error).

Proposed fix: Admit the response at exchange only as text/event-stream, and decode each frame (JSON, kind, members) into a Result whose failure is an Unanswered cut, so every malformed answer reaches reading.cut; delete the trustedJson and the defects on the network path.

Files: `packages/grizzle/src/client/call.ts`

## 8. An end before the first whole value is a silent end for watch and a defect for once

Evidence: advance's `case 'ended': return [{ ...batch, over: true }, [{ kind: 'ended' }]]` whatever batch.pending holds or whether any value was whole; once then hits `onNone: () => Effect.sync(() => defect('an answer ended before its first value'))` (call.ts:337). Batch is `{ state, pending, over: boolean }`.

Proposed fix: Make Batch a union (open with state and pending | over) and treat an end that leaves pending events or precedes the first whole value as reading.cut, so once fails with transport / commitUnknown; delete the defect.

Files: `packages/grizzle/src/client/call.ts`

## 9. HttpConfig has an optional `attest`; Attesting holds attest and names as independent fields

Evidence: HttpConfig (public via @bjornpagen/grizzle/http) is `... & ({ readonly attest?: Attest<Ls> } | ... | { readonly attest?: never })`; CONTRIBUTING.md Total records: 'A public input has no optional property either'. Attesting is `{ attest: Option; names: ReadonlySet<string> }`, so attest none with names nonempty is expressible and openingAttested re-checks it per request; attestingOf accepts an attest no role reads.

Proposed fix: HttpConfig as a union of total variants (with attest | without), Attesting as none | active(attest, nonempty names), and each ServedRole's token and attested-context needs computed once at build; delete the per-request re-checks.

Files: `packages/grizzle/src/http/handler.ts`

## 11. An answer refused before its member runs never resolves pending

Evidence: answerProgress starts `read = { kind: 'unasked' }` and only progress.reading (attached on routeCall's success) moves it; a RouteUnserved or a routeCall refusal streams refusedFrames without it, and readReached(unasked, n) is false for every n, so pending(0) waits forever. httpAnswers is internal (http/index.ts exports httpHandler only) and used by test/pg/http/stream.test.ts and test/unit/adapter/services.test.ts. The production-overhead part (a Deferred per pull on every request) is a cost, not a correctness defect, and is not judged here.

Proposed fix: Give a refused answer its own CallRead variant (refused, no call), set when answerEvents streams refusal frames, which readReached counts as reached; pending then ends for every answer.

Files: `packages/grizzle/src/http/handler.ts`

## 12. The Node bridge resolves a `//host/...` target as an authority and routes its path

Evidence: fetchRequest builds `new URL(target, 'http://grizzle.invalid')`; `node -e` shows `new URL('//ignored/login/role/program', origin)` has host 'ignored' and pathname '/login/role/program', which requestLine routes as `POST /login/role/program`. The lowercase-method part is unreached (Node's llhttp parser admits only upper-case methods) and the synchronous-throw part was not established.

Proposed fix: Parse the request target as origin-form only (a path starting with one '/'), anything else answered as an unrouted request; delete the resolution against a placeholder origin.

Files: `packages/grizzle/src/http/node.ts`

## 13. Schema sharing may hoist a $ref node; deedOf falls back to no relations

Evidence: schemaSharing.parts shares any non-list object, a `{ $ref }` component reference included, while wireSharing.parts refuses a node holding referenceKey; engine core/share.ts hoists any repeated node whose canonical text is longer than its reference, so a component name longer than `shared.<digest>` referenced twice becomes a $ref to a $ref. deedOf: `relations: shape.shape === 'write' ? shape.outcome.relations : []`, a fallback for a change member whose shape is not write. The keyword-allowlist and allOf-overwrite parts were not established.

Proposed fix: Make a $ref node a leaf of schemaSharing (no parts), and derive Deed from the member shape alone by an exhaustive switch on shape.shape, deleting the `[]` fallback.

Files: `packages/openapi/src/openapi.ts`
