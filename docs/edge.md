# The edge: grizzle on Cloudflare Workers

`@bjornpagen/grizzle-edge` (`packages/edge`) serves a generated module's endpoints from a Worker: every HTTP endpoint
and MCP endpoint the engine emitted (Grizzle.Emit.Endpoints, each only with its access proofs), each caller a verified
Clerk session whose typed claims become the program's claims parameters, each call run by grizzle's runtime
(`packages/run`, docs/generated-module.md) over node-postgres through the Worker's transaction pooler. The edge holds
no compiler logic and serves nothing the module does not list.

## Mounting

```ts
// src/worker.ts
import { mount } from "@bjornpagen/grizzle-edge"
import { webEndpoints } from "./qti.schema.g.js"

export default mount({
  modules: [webEndpoints],
  clerk: {
    issuer: "https://clerk.example.com",
    jwtKey: (env: Env) => env.CLERK_JWT_KEY,
    authorizedParties: ["https://app.example.com"],
    tokenLifetimeSeconds: 60,
    backend: {
      tag: "Api",
      apiUrl: "https://api.clerk.com",
      secretKey: (env: Env) => env.CLERK_SECRET_KEY,
      organizations: [],
    },
  },
  mcp: {
    tag: "Served",
    resources: { qti: { uri: "https://api.example.com/mcp/qti", scopes: ["profile"] } },
    settings: { MEDIA_ORIGIN: "https://media.example.com" },
  },
  kind: "workers",
  host: {
    pooler: {
      tag: "Hyperdrive",
      binding: (env: Env) => env.HYPERDRIVE,
      deployToken: (env: Env) => env.GRIZZLE_DEPLOY_TOKEN,
    },
    deployment: (env: Env) => env.CF_VERSION_METADATA.id,
  },
  denWake: { tag: "None" }, // or { tag: "Queue", layer: (env: Env) => R.denCloudflareQueue.layer(env.DEN_QUEUE) } when any mounted write wakes a den flow
})
```

`modules` is one generated module's `<login>Endpoints` export per login the host serves (a Worker serves one).
`jwtKey`, the backend's `secretKey`, the pooler's members and `deployment` read the Worker's bindings off its `env`
per request, typed against its `Env`. `tokenLifetimeSeconds` is the instance's "Token lifetime" setting (60 by default);
`deployment` is the version metadata binding's id, which the runtime's binding lease stores. Every call runs within
the login's SLA (`R.Deadline`), its database service `R.CloudflareDb`: the isolate's part made on its first request,
the request's part (a `pg.Client` over the Worker's pooler, released with the request, background work by
`ctx.waitUntil`) for the request alone. A load (COPY) or a watch is no endpoint's on Workers: an endpoints module
whose writes wake no den flows needs `Query<L>` (`QueryDb<L> | Deadline`) alone and accepts
`denWake: { tag: "None" }`; an endpoints module with any waking HTTP endpoint, MCP tool, or MCP SQL audit carries
`WakingQuery<L>` (`Query<L> | R.DenQueue`) and statically requires `denWake: { tag: "Queue", layer: (env) => ... }`
(a mount that states `None` over a waking module throws when it is built).

`mcp` states the MCP endpoints the mount serves, one of two:

| `mcp` | Carries | Mounts over |
|---|---|---|
| `{ tag: "Unserved" }` | nothing | modules that list no MCP endpoint |
| `{ tag: "Served", resources, settings }` | each MCP endpoint's protected resource by the endpoint's name (its URI, whole, and the scopes every grant must hold), and each setting its apps' content security policies name, bound to its origin for this deployment | modules that list at least one MCP endpoint |

A mount whose statement its modules contradict throws when the Worker's module is evaluated, so it never deploys:
`Unserved` over a module that lists an MCP endpoint, and `Served` over modules that list none. A mount of modules
with no MCP endpoint therefore states `Unserved` and nothing else, never an empty dictionary standing for none.

```jsonc
// wrangler.jsonc
{
  "main": "src/worker.ts",
  "compatibility_date": "2026-12-13",
  "compatibility_flags": ["nodejs_compat"],
  "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<caching-disabled config id>" }]
}
```

`wrangler secret put CLERK_JWT_KEY` holds the instance's PEM public key (Clerk Dashboard, API keys, "JWKS Public
Key"); while Clerk rotates, put both keys' PEM blocks in it, one after the other. `wrangler secret put
CLERK_SECRET_KEY` holds the instance's secret key, by which an MCP endpoint's grants are verified and callers
attested; a deployment whose `clerk.backend` is `None` ("Clerk", below) holds none.

### Hosts

One `mount`, three hosts, the same module and Clerk configuration; `kind` picks the host and what `mount` answers:

| `kind` | `host` | Answers | Database service |
|---|---|---|---|
| `workers` | `pooler` (below), `deployment(env)` | `{ fetch(request, env, ctx), direct(env, ctx) }`: `fetch` the Worker's export, `direct` a request's direct part (below) | `R.CloudflareDb`: a `pg.Client` per request over the Worker's pooler |
| `node` | `env`, `reach`, `credential`, `deploymentId`, `sqlTools` | `{ fetch(request), dispose() }`; serve `fetch` with the Node entry's `listen` | `R.NodeDb` on a `LongLived` host |
| `vercel` | `env`, `reach`, `credential`, `deploymentId`, `sqlTools`, `waitUntil` (from `@vercel/functions`) | `{ fetch(request), dispose() }`; export `fetch` as the route's `POST` | `R.NodeDb` on a `Freezable` host |

The Node listener is an entry of its own, `@bjornpagen/grizzle-edge/node` (`@bjornpagen/grizzle/edge/node`):
`listen(mounted.fetch, port)` serves a mount's handler on 127.0.0.1 until its scope closes and answers the origin. It
is the edge's one module that needs a Node HTTP server (`@effect/platform-node`, and `ws` under it), and the edge's
entry, which every host imports, loads none of it: a Worker's bundle evaluates every module its entry imports and
resolves `ws` to that package's browser entry, which exports no `WebSocket` for `@effect/platform-node`'s `NodeWS` to
extend, so a Worker that imported the listener would not start (packages/edge/test/worker-graph.test.ts).

No host keeps a session past its call: each call leases one from the login's connection limit, one budget every
instance of every deployment draws from (packages/run/src/lessor.ts), so a frozen Vercel instance holds none and no
host states a share of the login's connections; every call runs within the login's SLA. A long-lived host's reach
(`node`, `vercel`) is the server itself: its socket, the server over TLS, or the gate (`R.Reach`), never a transaction
pooler, and so is an SQL tool's. A Worker alone reaches PostgreSQL through a transaction pooler, the one its host
states.

```ts
// app/api/[...grizzle]/route.ts (Vercel)
import { waitUntil } from "@vercel/functions"
const mounted = mount({ modules: [webEndpoints], clerk, mcp, kind: "vercel",
  host: { env: process.env, reach, credential, deploymentId: process.env.VERCEL_DEPLOYMENT_ID, sqlTools: [], waitUntil } })
export const POST = mounted.fetch
```

### A Worker's pooler

A Worker's `host.pooler` states the transaction pooler between it and PostgreSQL (the runtime's `R.CloudflarePooler`),
each with what it alone needs, read off the Worker's `env` per request:

| `pooler` | Carries | Cold isolate | Probe route |
|---|---|---|---|
| `{ tag: "Hyperdrive", binding, deployToken }` | the Hyperdrive binding and the Worker's deploy token (a secret) | proves the binding caches nothing (the cache probe) before its first call | `POST /.well-known/grizzle/cache-probe`, admitted by the deploy token |
| `{ tag: "Pooled", connectionString }` | the pooler's connection string (a secret) | runs no probe | none: the path is no route (404) |

`Pooled` is a transaction pooler that caches no read, reached directly: PgBouncer, as at PlanetScale's port 6432. It
has no cache to prove empty, so a cold isolate's first call costs its handshake, its lease and the call, with no probe
statement and no row lock on the installation's probe row (packages/edge/test/pg/pooler.test.ts), and the Worker
holds no deploy token and no Hyperdrive binding. The edge takes the statement as given: a deployment that states
`Pooled` for a pooler that caches reads is never refused, since the cache probe is the one proof that a pooler caches
nothing and `Hyperdrive` alone runs it.

Over Hyperdrive:

- **Caching disabled, always.** Hyperdrive caches read results for `max_age` (60 s by default) and does not invalidate
  them when the application writes [hd-cache]; a read after a write could answer the state before it, and the fence
  could pass an installation that moved. Create the configuration with `--caching-disabled` (or `wrangler hyperdrive
  update <id> --caching-disabled`). `checkHyperdrive` (`@bjornpagen/grizzle-edge/deploy`) refuses a deployment whose
  configuration caches, or connects as another role than the module's login, reading the configuration from the
  Cloudflare API [cf-api], then calls the deployed Worker's cache probe: `POST /.well-known/grizzle/cache-probe` with the
  Worker's deploy token (the pooler's `deployToken`, a secret), which runs `R.probeCache` (read, bump, read in one pipeline)
  and answers 204 only when the second read sees the bump; the runtime's Cloudflare layer runs the same probe once per
  isolate (docs/generated-module.md 7).
- **Transaction-mode pooling.** Hyperdrive pools in transaction mode, resets session state between transactions,
  supports node-postgres's named prepared statements and transaction advisory locks, and none held across a session
  [hd-pool]. grizzle's programs need nothing else: a write is one function call, a read one statement or one READ ONLY
  transaction.
- **A client per request.** A Worker may not use an I/O object of one request in another [hd-trouble]; Cloudflare's
  node-postgres guide creates a `Client` per request, cheap since Hyperdrive holds the pool [hd-pg]. The edge builds
  each request's database service from the pooler's connection string (the runtime's `R.CloudflareDb`) and closes it
  before the answer is written. node-postgres 8.16.3 or newer, with `nodejs_compat` [hd-pg]; the catalog pins `pg >= 8.23.1`.
- **What a Worker cannot run.** Hyperdrive serves no COPY and no replication, and a Worker's database service is
  `QueryDb` alone over either pooler, so a load or a watch is no endpoint's on Cloudflare: an endpoint's program is `R.ProgramOf<"QueryCap">` (a read, a page or a write), and a module naming
  another does not typecheck. Live reads on Workers wait on the Durable Object broker (DESIGN-FINAL).

### A Worker's direct part

A Worker's mount also answers `direct(env, ctx)`: one request's direct part, for an application whose own fetch handler
serves the module's login beside the mount (a page's loader that inspects the verified session or rewrites an endpoint's
output without verifying the Clerk JWT a second time, or a program the application runs itself).

```ts
// src/worker.ts
const edge = mount({ modules: [webEndpoints], clerk, mcp: { tag: "Unserved" }, kind: "workers", host })

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const direct = edge.direct(env, ctx)
    const verified = await Effect.runPromise(Effect.result(direct.verify(request)))
    if (Result.isFailure(verified)) return edge.fetch(request, env, ctx)
    const session = verified.success
    const answer = await Effect.runPromise(direct.call(request, session))
    return webResponse(answer)
  },
}
```

| `direct(env, ctx)` | Is |
|---|---|
| `verify(request)` | verifies `request`'s `Authorization: Bearer` Clerk session token once using the mount's own Clerk keys (networkless WebCrypto RS256, zero Clerk Backend API calls) and mints an opaque, nominal, mount-bound `VerifiedSession` holding `subject`, `expiresAtSeconds` (RFC 7519 `exp`), and the verified JWT `payload`. |
| `caller(session, role)` | decodes a `VerifiedSession` minted by this mount into a typed `Caller` (`{ principal, claims }`) for one of login `L`'s roles without verifying the JWT a second time; attested roles are admitted only on a mount reaching Clerk's Backend API (`backend: Api`). |
| `call(request, session)` | the request answered as `fetch` answers it, by the same tables: the same route, method, role's claims (attesting memberships only when the role reads them under `backend: Api`), body bound, input decoding, SLA, statuses and bodies ("Answers"). It takes a `VerifiedSession` minted by this mount's `verify` (passing a raw `JsonObject` is a type error, and a session minted by another mount is refused 401 `unauthenticated`), so the JWT is verified once. It answers a `DirectAnswer`: `Answer` (status, headers, and unwritten JSON body, which `webResponse` writes as a `Response`) beside `route` (`Matched { method, path, role, program }` or `Unmatched`). |
| `db` | the login's `R.QueryDb` layer over the host's pooler, for a program the application runs itself within `R.Deadline`. |

Both are made over the mount's one isolate state per deployment, the one `fetch` uses, so a cold isolate handshakes,
and over Hyperdrive probes, once, whichever of the three its requests take
(packages/edge/test/pg/pooler.test.ts). An application that built a second `R.CloudflareDb.isolate` beside the mount
would pay both twice.

`VerifiedSession` is minted by `direct.verify` alone: no public cast turns an unverified `JsonObject` into a caller,
and a session minted by one mount is refused by another. A session is what `verify` found when it ran: `caller` and
`call` read its claims as verified, for whatever request `call` is given and whenever it is called, and check neither
its expiry again nor that the request is the one it was minted from. The application holds it for the request it
verified; one that keeps it longer keeps it no longer than its `expiresAtSeconds`. An MCP endpoint's caller is a
Clerk OAuth grant for its resource, never a session token, so `call` answers an MCP endpoint's path 401
`unauthenticated`; MCP is `fetch`'s alone.

### Clerk

Verification is networkless: the token is checked against the PEM keys of the Worker's secret, never by fetching the
JWKS per request [clerk-manual]. The edge uses Effect's JOSE (`effect/jose`, WebCrypto, which Workers hold) rather
than `@clerk/backend`, so the Worker carries no Clerk SDK; it performs the checks Clerk's manual verification states
[clerk-manual] and its `verifyToken` defaults [clerk-verify]:

- the `Authorization: Bearer` token (RFC 6750), at most 4,096 bytes, the most a cookie holds (RFC 6265 6.1), Clerk's
  session token travelling in the `__session` cookie;
- RS256 pinned, signed by one of the secret's keys (2,048 or 3,072 bits: newer Clerk instances sign with 3,072-bit
  keys [clerk-verify]);
- the payload read strictly: UTF-8, one JSON object, no key twice (a reader taking the first and one taking the last
  of a duplicated `sub` would disagree on who called);
- `iss` exactly the instance's Frontend API URL [clerk-session];
- `azp` present and one of `authorizedParties` (Clerk: "highly recommended", against CSRF and the subdomain cookie
  leaking attack) [clerk-manual]; a token minted without an Origin is refused;
- `sts` `active`: a `pending` session, which Clerk's `authenticateRequest` treats as signed out, is refused;
- `sub` a text; `exp`, `nbf`, `iat` safe integers, `exp − iat` at most the instance's token lifetime, now within
  `[nbf − 5 s, exp + 5 s)` (Clerk's `clockSkewInMs` default).

Every one of these failing is 401; a verified session whose claims the role refuses is 403.

The verified payload goes to the endpoint's role's `claims` decoder (docs/generated-module.md 4); a payload it refuses
is not the role's session (403).

`clerk.backend` states whether the deployment reaches the instance's Backend API, one of two:

| `backend` | Carries | The deployment |
|---|---|---|
| `{ tag: "None" }` | nothing: no secret key, no Organization | verifies session tokens alone for roles that read `token` claims alone (`readsAttestation: false`), and makes no call to Clerk. It verifies no grant and attests no membership: its `mcp` is `Unserved`, every mounted module states `readsAttestation: false`, and its `callerPrincipal` admits `{ kind: "sessions" }` for token-only roles alone |
| `{ tag: "Api", apiUrl, secretKey, organizations }` | the Backend API's origin (`https://api.clerk.com`), the Worker's secret holding the instance's secret key, and the Organizations whose memberships every caller's attestation states, each `{ id, role }` (none, and no caller is attested any) | also verifies an MCP endpoint's grants, and attests the memberships of a caller whose role reads them, by the Backend API on every such call where it states any Organization |

An attestation is one request, however many Organizations the deployment states (none where it states none): `GET
/v1/users/{user_id}/organization_memberships` with `limit=500`, the most Clerk lists [clerk-bapi], which answers every
membership of the caller. Each stated Organization's `role` states what a membership of it attests:

- `"held"`: Clerk's role key as Clerk holds it (`org:admin`, `org:member` or a custom role's);
- `"member"`: `org:member`, whatever role Clerk holds, so no one is ever attested `org:admin` by that Organization, its
  own admins included.

```ts
organizations: [
  { id: "org_staff", role: "held" },
  { id: "org_authors", role: "member" },
]
```

The memberships stand in the order the Organizations are stated, and a caller is called as the first one its role
admits, so a person of several keeps what the first gives; the database sees that one membership. A membership of any
other Organization is not attested. An Organization Clerk does not hold attests no one, and changes nothing for the
members of the others. The answer is this user's or none: the request's path names the user, an item naming another
user is refused, and one naming none (Clerk's description does not require `public_user_data`) is the path's. A user
Clerk does not hold (its 404 `resource_not_found`), deleted since the credential was issued, is a member of nothing.
Any other answer is 503 `verifierUnavailable`, a list shorter than its `total_count` included, so a caller of more than
500 Organizations is refused, never attested in part.

A grant is verified and a membership attested by the Backend API alone, so `Served` MCP endpoints over `None`, a mounted
module whose endpoints read attested memberships (`readsAttestation: true`) over `None`, and `callerPrincipal` admitting
grants or attested roles over `None` are type errors, and a mount so stated throws when the Worker's module is evaluated.
A deployment whose callers are token-only sessions states exactly what it uses, and no placeholder for the rest:

```ts
const clerk = {
  issuer: "https://clerk.example.com",
  jwtKey: (env: Env) => env.CLERK_JWT_KEY,
  authorizedParties: ["https://app.example.com"],
  tokenLifetimeSeconds: 60,
  backend: { tag: "None" },
} as const

const edge = mount({ modules: [webEndpoints], clerk, mcp: { tag: "Unserved" }, kind: "workers", host })
```

## Endpoints

The module's `endpoints` export (packages/edge/src/generated.ts) lists each HTTP endpoint with its role, its program
(a read, a page or a write), its JSON Schemas, its body's byte bound and `authorize`: the endpoint's whole typed path,
printed by the engine with the edge's helpers (`authorize.read`, `authorize.page`, `authorize.write`, each taking the
program, its role and its JSON codecs), so the edge calls nothing at an unknown type and a generated module holds no
Effect of its own. `authorize(payload)` decodes the role's claims
from the verified session (refused: 403) and returns the call, its principal fixed (`R.principal`); the call's `input` decodes the body's JSON into the program's
input (refused: `InputRefused` with the member's path) before anything runs, and its `run` runs it (`R.read`,
`R.page`, `R.write`) and encodes its output. A module the engine never emits is refused when the Worker's module is
evaluated, so it never deploys: an endpoint whose program its role may not run, two endpoints or MCP endpoints at one path, a
tool naming no endpoint, two tools of one name, a view outside `ui://` or two at one URI, a tool rendering a view its
MCP endpoint lacks, and an MCP endpoint whose apps may only read (`appAccess: "reads"`) with an app-callable tool whose program writes.

## Answers

Every endpoint is `POST <path>` with the program's input as a JSON body; a 200 carries the program's output as JSON.
A refusal or error carries `{ _tag, ... }`:

| Status | `_tag` (and `kind`) | When |
|---|---|---|
| 404 | `RequestRefused` `route` | no endpoint or MCP endpoint at the path |
| 405 | `RequestRefused` `method` | a method other than POST (`Allow: POST`) |
| 401 | `RequestRefused` `unauthenticated` | no bearer token, or one Clerk did not sign for this application (`WWW-Authenticate: Bearer`) |
| 401 | `RequestRefused` `tokenExpired` | `exp` passed or `nbf` not come; a fresh token may pass (`WWW-Authenticate: Bearer error="invalid_token"`) |
| 403 | `RequestRefused` `forbidden` | the session's claims are not the endpoint's role's |
| 403 | `RequestRefused` `origin` | an MCP request from an Origin that is no authorized party |
| 413 | `RequestRefused` `inputTooLarge` | the body passes the endpoint's `maxBodyBytes`; reading stops there |
| 400 | `RequestRefused` `input` | the body is not UTF-8, no JSON text, or holds a key twice in an object |
| 400 | `InputRefused` | the endpoint's decoder or the program's encoder refused the input, with the member's path |
| 409 | `Refused` | the write's constraint refused it, with its counterexample |
| 403 / 404 / 409 / 412 / 422 | `ExpectedRefusal` | a declared expected schema constraint arm refused the write: `{ "_tag": "ExpectedRefusal", "code": "<arm>", "constraint": "<constraint>" }` |
| 403 / 404 / 409 / 412 / 422 | `OutcomeRefusal` | a pre-state refused outcome arm (`GZ006`) refused the write: `{ "_tag": "OutcomeRefusal", "code": "<arm>" }` |
| 503 | `Stale` | the installation does not serve this binding |
| 503 | `Unavailable` | nothing committed; a retry is safe |
| 500 | `CommitUnknown` | a write was sent and no answer came; never retry blindly |

Write outcome arms and `onCommit`:

- **Pre-state refused arms** (`g.refuseWhen`, `g.refuseUnless`, status `403 | 404 | 409 | 412 | 422`) roll back with
  `GZ006`, answer their declared 4xx status with `{ "_tag": "OutcomeRefusal", "code": "<arm>" }`, ring no Den wakes,
  and do not fire `onCommit`.
- **Pre-state unchanged arms** (`g.unchangedWhen`, `g.unchangedUnless`, status `200`) roll back with `GZ006`, answer
  HTTP `200` with `{ "tag": "<arm>" }`, ring no Den wakes, and do not fire `onCommit`.
- **Committed arms** (`g.outcomeArm`) answer the route's success status with `{ "tag": "<arm>", ...fields, "row": ... }`,
  ring the write's `wakes`, and fire `onCommit` once (`writeCommitted` checks `program.commitTags` when present, and
  `"committed"` for plain writes carrying `expected` arms).
- Generated OpenAPI documents emit a discriminated `oneOf` response schema (`discriminator.propertyName = "tag"`) for
  armed writes and `{ "_tag": "OutcomeRefusal", "code": "<arm>" }` per 4xx status; generated browser clients emit
  `OutcomeRefusal<Code>` when at least one route declares a 4xx pre-state refused arm.

The order is fixed: route, method, token, claims, body, input, run. The body is read only after the session is
verified, and only up to its bound.

## MCP

An MCP endpoint is `POST /mcp/<name>`, Streamable HTTP without sessions, answering JSON (no SSE stream: no tool of grizzle's
streams progress). It speaks MCP 2026-07-28 statelessly and, for plain tool calls, the 2025-11-25 and 2025-06-18 revisions after
`initialize`, since some Claude connections still open with it; the revision is one exhaustive sum type in the handler
[mcp-versioning]:

- the bearer token is verified before the body is read; an Origin header must be an authorized party
  [mcp-transport];
- modern requests: `MCP-Protocol-Version` must equal `_meta["io.modelcontextprotocol/protocolVersion"]`,
  `Mcp-Method` the method, and `Mcp-Name` (Base64 sentinel decoded) the tool's name or resource's URI, else 400 and
  `HeaderMismatch` (-32020); an unknown method is 404 and -32601; results carry `resultType: "complete"`;
  `server/discover` answers 2026-07-28, the capabilities and the server info [mcp-discover];
- 2025 requests: a request with no header is a 2025 client's, answered as 2025-11-25 (its `initialize` negotiates
  2025-06-18 where it asks for it); a client's error is a JSON-RPC error in a 200, as those revisions answer;
- any other revision is 400 and `UnsupportedProtocolVersion` (-32022), listing the three;
- a notification is 202 with no body; GET and DELETE are 405;
- `tools/list` lists each tool with its endpoint's JSON Schemas and its MCP Apps `_meta.ui`: a tool rendering an
  app states `resourceUri` and `visibility`, a viewless tool `visibility` alone, a tool of no ui nothing [mcp-apps];
- resources are a text (`grizzle://<login>/<name>`, `text/plain`) or an app (`ui://<login>/<name>`,
  `text/html;profile=mcp-app`, an HTML5 document) whose `_meta.ui` states its CSP (connect, resource, frame and
  base-URI domains, its empty lists left out), the permissions it asks and its border (`prefersBorder`, left out
  where the host decides). A CSP source is an origin as written (`https://` and a DNS host, no address, path or port)
  or a setting `mount`'s `mcp.settings` binds at deploy (a media host fixed per deployment); a setting left unbound,
  bound to no origin, or bound where no app names it throws at mount, as do an app that is no HTML5 document and a
  tool rendering an app its MCP endpoint lacks;
- a write's tool may ask a person to confirm each call (`confirm: { kind: "elicit", message, fields }`): over
  2026-07-28 to a client declaring form elicitation, the first call answers `input_required` with an
  `elicitation/create` form whose message states the tool's words and the call's exact arguments, verbatim, and no
  `requestState`; the retry carries the accept (`inputResponses.confirm`) and the arguments in one request, and the
  write runs on exactly those. A decline, a cancel or content the form did not ask is the tool's error (`Unconfirmed`,
  `why`); an answer that is no elicitation result is -32602; a 2025 request or a client without form elicitation is
  -32021 naming the capability, and nothing runs. The input is decoded before anything is asked;
- `tools/call` is the endpoint's call; a runtime error or a refused input is the tool's result with `isError: true`
  and the error as `structuredContent`; an unauthenticated call is the HTTP 401.

## Sources

- [hd-pg] https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/
- [hd-cache] https://developers.cloudflare.com/hyperdrive/concepts/query-caching/
- [hd-pool] https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/
- [hd-how] https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/
- [hd-trouble] https://developers.cloudflare.com/hyperdrive/observability/troubleshooting/
- [cf-api] https://developers.cloudflare.com/api/resources/hyperdrive/subresources/configs/methods/get/
- [cf-limits] https://developers.cloudflare.com/workers/platform/limits/
- [clerk-manual] https://clerk.com/docs/backend-requests/manual-jwt
- [clerk-verify] https://clerk.com/docs/references/backend/verify-token
- [clerk-session] https://clerk.com/docs/backend-requests/resources/session-tokens
- [clerk-bapi] https://github.com/clerk/openapi-specs/blob/main/bapi/2026-11-18.yml (UsersGetOrganizationMemberships)
- [mcp-transport] https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- [mcp-versioning] https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
- [mcp-discover] https://modelcontextprotocol.io/specification/2026-07-28/server/discover
- [mcp-apps] https://modelcontextprotocol.io/docs/extensions/apps and https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx
- Effect's HTTP and JOSE modules: `effect/http` (HttpEffect.toWebHandlerWith, the Web handler a Worker's fetch calls)
  and `effect/jose` (Jwk.importSpki, Jws.verify), effect 4.1.7; JSON through `@bjornpagen/grizzle-text/json` (numbers
  kept as their text, duplicate keys refused)

## The oracle's test host

`@bjornpagen/grizzle-edge/oracle` is a separate entry for the differential oracle (packages/oracle, tier 2's HTTP and
MCP workloads), never a production host: `serveOracle(endpoints, services, port)` serves the same handler on Node
(`@effect/platform-node`) at 127.0.0.1, port 0 for a free one, and answers `{ http, mcp }` (`<origin>` and
`<origin>/mcp`), which `grizzle serve <config> --port 0` prints as `listening <http> <mcp>`. Its session source is the
request's `x-oracle-claims` header, one JSON object read strictly, instead of a Clerk token. `mount` takes Clerk's
sessions alone and no production module imports the oracle entry; a production host answers a request bearing that
header and no Clerk token 401 (packages/edge/test/edge.test.ts).
