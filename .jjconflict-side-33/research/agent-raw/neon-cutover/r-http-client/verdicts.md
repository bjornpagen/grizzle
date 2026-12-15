# Verdicts: r-http-client
Status: stop (v2 done) | Neon answers used: v2 | Cost: $1.07

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Routes are the served roles' members only (routes.ts); the role is fixed by the route, its token matched (pool/served.ts roleToken) and verified with its contexts (db/served.ts servedContext -> dbClaims); attested facts are filtered to the role's own and checked complete and declared (db/claims.ts attestedFacts: undeclared and absent refused). Dot-segment normalization by new URL reaches the same route under the same role check (neon-A2). |
| 2 | Breaks | own-1 (from neon-Q2): the body is read whole with no bound, before the token is verified. Values are not altered: int8, numeric and money are JSON strings (live/wire.ts bigIntegerOf, numericOf), float8 JSON numbers are their nearest double as float8in reads them. |
| 3 | Holds | Within the slice: refusals are fixed prose, the caller's own request line or input path, JSON-escaped in one data line; attest and body exceptions are caught without their messages; a failed body ends the connection (node.ts writeAnswer). How server errors map to CallError is live/call-error.ts, outside the slice. |
| 4 | Holds | Each call is its own POST with its own digest and fresh state (client/call.ts); no retry or reconnect, a cut before a write's outcome is commitUnknown; readSse ignores id/retry. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | The handler reads a request body whole, with no bound and before the token is verified: an unauthenticated client can hold any amount of memory | PROVED | other | `packages/grizzle/src/http/request.ts :: bodyJson; http/handler.ts :: routeCall; http/node.ts :: bodyOf`: routeCall runs wireNamed, authorizationCredential (parse only: any token68), roleToken, openingAttested, then bodyJson (request.arrayBuffer(), whole), and only then servedContext, where the layer's verify runs. The wire digest is public in the OpenAPI document. node.ts bodyOf streams the socket with no cap. So a request with a syntactically valid, unverified bearer token and a large body is buffered, decoded and JSON.parsed in full. A stalled body is bounded only by Node's own requestTimeout (300 s default on node:http, none on node:http2 compat); the 200 and heartbeats are already flowing. Availability, pre-authentication; no data or role crossing. | Record |
| neon-Q2 | Oversized/stalled body OOM or hang; duplicate keys and over-precise numbers altered by JSON.parse | PROVED | other | `packages/grizzle/src/http/request.ts :: bodyJson`: Unbounded, pre-verify body read: PROVED, recorded as own-1. Number precision: DISPROVED, the wire spells int8, numeric and money as strings (live/wire.ts bigIntegerOf, numericOf, moneyOf) and a float's JSON number is read as float8in would round it. Duplicate keys keep the last (RFC 8259 leaves them undefined; grizzle's client never writes them): no value grizzle's own client sends is changed. | Record |
| neon-A1 | writeAnswer: a synchronous throw from writeHead/write/end is a defect Effect.catch does not catch, so response.destroy() is skipped | PROVED | other | `packages/grizzle/src/http/node.ts :: writeAnswer, written`: Effect.gen body and Effect.callback run the Node calls; a throw is a defect, and Effect.catch handles failures only; the fiber dies under runFork with the response left open. No reachable throw was found: Node's write/end on a destroyed stream report by 'error', not by throwing, and headers are grizzle's fixed sseHeaders. | Record |
| neon-A2 | new URL normalizes dot-segments and a bare trailing '?', so non-canonical targets match routes | PROVED | other | `packages/grizzle/src/http/node.ts :: originForm; http/request.ts :: requestLine`: '/a/../web/member/p' and '/web/member/p?' route to POST /web/member/p. The route alone fixes the role, and the token is verified against it whatever spelling reached it, so no authorization changes; the doc's 'any query finds none' is untrue for a bare '?'. | Record |
| neon-A3 | 200 and heartbeats are sent while the POST body is still being read, breaking half-duplex clients/proxies | DISPROVED | other | `packages/grizzle/src/http/handler.ts :: httpAnswers; http/sse.ts :: sseStream`: HTTP/1.1 and HTTP/2 permit a response before the request body ends; a client that sends its whole body first (grizzle's client, client/call.ts posting a complete JSON body; a browser fetch) reads the response after, unaffected. No failing client is shown. | Drop |
| neon-A4 | answerProgress: a routeCall interrupted before it resolves leaves read 'unasked', so HttpAnswer.pending waits forever | PROVED | other | `packages/grizzle/src/http/handler.ts :: answerProgress, httpAnswers`: step() is called only by reading/refusing; an interruption during routeCall calls neither, so pending(n) never resolves. httpAnswers is not exported by http/index.ts (only httpHandler, which drops written/pending), so only grizzle's own tests can wait on it. | Record |
| neon-A5 | clientCalls keeps a query string of options.url, so every call is RouteUnserved | PROVED | other | `packages/grizzle/src/client/client.ts :: urlOf`: urlOf clones base.href and sets pathname only; the server's requestLine includes url.search, which no route holds. A caller's misconfiguration answered by a loud refusal, not a wrong answer. | Record |
| neon-A6 | credentialOf uses 'token' in options, so {url, token: undefined} from JavaScript becomes a bearer of undefined | PROVED | other | `packages/grizzle/src/client/client.ts :: credentialOf`: The 'in' test is true for an own undefined member; call.ts then treats undefined as the token. Unreachable from TypeScript (Token<E> is required in TokenClientOptions); a JavaScript misuse failing at call time. | Record |

### own-1: The handler reads a request body whole, with no bound and before the token is verified: an unauthenticated client can hold any amount of memory

- Severity: other
- Evidence and trigger: routeCall runs wireNamed, authorizationCredential (parse only: any token68), roleToken, openingAttested, then bodyJson (request.arrayBuffer(), whole), and only then servedContext, where the layer's verify runs. The wire digest is public in the OpenAPI document. node.ts bodyOf streams the socket with no cap. So a request with a syntactically valid, unverified bearer token and a large body is buffered, decoded and JSON.parsed in full. A stalled body is bounded only by Node's own requestTimeout (300 s default on node:http, none on node:http2 compat); the 200 and heartbeats are already flowing. Availability, pre-authentication; no data or role crossing.
- Proposed fix: Order routeCall so servedContext (token verify, claims) precedes bodyJson, so no unverified request reads a body; read the body as a stream refused past the largest body a call can lawfully send (the PostgreSQL message bound core/wire.ts messageMaxBytes the call's parameters must fit), cancelling the stream on refusal.
- Files: packages/grizzle/src/http/handler.ts, packages/grizzle/src/http/request.ts
- Witness sketch: test/pg/http: POST a served route with the right grizzle-wire digest, 'Bearer x' (refused by verify) and a body stream that never ends: at main the handler pulls the body (count chunks read > 0) before answering TokenRefused; fixed, it answers TokenRefused having read 0 body bytes.

### neon-Q2: Oversized/stalled body OOM or hang; duplicate keys and over-precise numbers altered by JSON.parse

- Severity: other
- Evidence and trigger: Unbounded, pre-verify body read: PROVED, recorded as own-1. Number precision: DISPROVED, the wire spells int8, numeric and money as strings (live/wire.ts bigIntegerOf, numericOf, moneyOf) and a float's JSON number is read as float8in would round it. Duplicate keys keep the last (RFC 8259 leaves them undefined; grizzle's client never writes them): no value grizzle's own client sends is changed.
- Proposed fix: As own-1.
- Files: packages/grizzle/src/http/request.ts, packages/grizzle/src/http/handler.ts
- Witness sketch: As own-1.

### neon-A1: writeAnswer: a synchronous throw from writeHead/write/end is a defect Effect.catch does not catch, so response.destroy() is skipped

- Severity: other
- Evidence and trigger: Effect.gen body and Effect.callback run the Node calls; a throw is a defect, and Effect.catch handles failures only; the fiber dies under runFork with the response left open. No reachable throw was found: Node's write/end on a destroyed stream report by 'error', not by throwing, and headers are grizzle's fixed sseHeaders.
- Proposed fix: Run each Node call through Effect.try mapped to Unanswered, so the one catch destroys the response on any failure of writing.
- Files: packages/grizzle/src/http/node.ts
- Witness sketch: A NodeResponse whose writeHead throws: at main destroy is never called; fixed, it is.

### neon-A2: new URL normalizes dot-segments and a bare trailing '?', so non-canonical targets match routes

- Severity: other
- Evidence and trigger: '/a/../web/member/p' and '/web/member/p?' route to POST /web/member/p. The route alone fixes the role, and the token is verified against it whatever spelling reached it, so no authorization changes; the doc's 'any query finds none' is untrue for a bare '?'.
- Proposed fix: Route by the request's raw origin-form target (no URL resolution), so only the one spelling routePath writes is a route.
- Files: packages/grizzle/src/http/request.ts
- Witness sketch: POST '/web/member/p?' answers RouteUnserved; red at main.

### neon-A4: answerProgress: a routeCall interrupted before it resolves leaves read 'unasked', so HttpAnswer.pending waits forever

- Severity: other
- Evidence and trigger: step() is called only by reading/refusing; an interruption during routeCall calls neither, so pending(n) never resolves. httpAnswers is not exported by http/index.ts (only httpHandler, which drops written/pending), so only grizzle's own tests can wait on it.
- Proposed fix: Mark the read ended in an onExit of the answer's stream, so every end, interruption included, is a step.
- Files: packages/grizzle/src/http/handler.ts
- Witness sketch: httpAnswers answer whose request aborts during bodyJson: pending(1) resolves; red at main (hangs).

### neon-A5: clientCalls keeps a query string of options.url, so every call is RouteUnserved

- Severity: other
- Evidence and trigger: urlOf clones base.href and sets pathname only; the server's requestLine includes url.search, which no route holds. A caller's misconfiguration answered by a loud refusal, not a wrong answer.
- Proposed fix: Refuse a base URL carrying a query or fragment when the client is built (ClientDocumentRefused's sibling for options).
- Files: packages/grizzle/src/client/client.ts
- Witness sketch: clientCalls(doc, name, { url: new URL('http://h/?x=1') }) is refused at build; red at main (calls answer RouteUnserved).

### neon-A6: credentialOf uses 'token' in options, so {url, token: undefined} from JavaScript becomes a bearer of undefined

- Severity: other
- Evidence and trigger: The 'in' test is true for an own undefined member; call.ts then treats undefined as the token. Unreachable from TypeScript (Token<E> is required in TokenClientOptions); a JavaScript misuse failing at call time.
- Proposed fix: Read options once at the boundary as data (as readConfig reads HttpConfig), refusing a token that is neither a Redacted nor an Effect.
- Files: packages/grizzle/src/client/client.ts
- Witness sketch: clientCalls(doc, name, { url, token: undefined }) refused at build; red at main.
