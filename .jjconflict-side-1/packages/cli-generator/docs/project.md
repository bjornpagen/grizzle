# Project direction

`effect-openapi-cli-generator` reads an OpenAPI 3.0, 3.1 or 3.2 document and writes the source of a standalone command-line application built on Effect and Node. Each API operation becomes a command. A later input adapter will read Effect `HttpApi` definitions into the same pipeline.

This file is the committed direction: what the generator does, how it is built, and what a generated CLI guarantees. The full design, with the alternatives, reasons and sources behind each item, is kept outside the repository. If code and this file disagree, correct one of them in the same change.

## Status labels

Each section carries one or more labels:

- **decided**: chosen by the design and accepted.
- **measured**: decided by a measurement against the pinned toolchain or a real API specification.
- **provisional**: waits on a named measurement and changes only when that measurement reports.
- **operator default**: applies until the project owner decides otherwise.

## Terms

- **Model**: the normalized description of an API that sits between input adapters and the emitter.
- **Trust boundary**: the line the model draws. A value taken from the input specification enters the model only after a `Schema` codec has decoded it into a branded value or a `Schema.Class` entity. Naming, emission and writing read the model only, never the source document, so a reviewer can check by import graph that no emitter reads untrusted input.
- **Document set**: the files the operator names for one generation run. `$ref` resolution reaches only these files.
- **Author config**: a JSON file the API author passes to the generator. It holds overrides, accepted servers and origins, extra security schemes, custom commands and the base tsconfig the generated package extends.
- **Refusal**: a diagnostic for input the generator will not implement. Its scope says what is omitted: `document` (nothing is generated), `operation` (that operation is omitted) or `element` (that element, such as one parameter or one security scheme, is omitted and the rest is generated). A **notice** records a choice or a loss that does not omit anything.
- **Corpus**: the pinned public API specifications the project generates against on every change.

## Pipeline

Labels: decided; the JSON and YAML parsers are measured.

The OpenAPI adapter runs one stage per directory under `src/`:

1. **load**: JSON through `JSON.parse` plus a scanner that rejects duplicate keys, or strict YAML 1.2 through `yaml` plus a check after parsing. A document is its own user's choice, so neither refuses one for its size, its nesting or its count of values.
2. **validate**: against the OpenAPI Initiative's official JSON Schema for the document's line (3.0, 3.1 or 3.2). Where that schema and the specification text disagree, the text wins. Each such disagreement is listed, with its reason, in a table the validator owns.
3. **resolve**: `$ref` resolution over the document set, without network access.
4. **check**: the rules in the specification text that no JSON Schema expresses.
5. **normalize**: builds the model.
6. **names**: plans command, flag and identifier names.
7. **emit**: prints the generated source from the model.
8. **write**: writes the generated package.
9. **report**: prints diagnostics and writes the generation report and the corpus verdict.

The later `HttpApi` adapter reads a definition with `HttpApi.reflect` and lowers its schemas with `Schema.toJsonSchemaDocument` into the same JSON Schema 2020-12 slot the OpenAPI adapter fills.

## Ownership

Label: decided.

Effect owns commands and flags (`effect/cli`), validation and typed errors (`Schema`), files and standard streams (`FileSystem`, `Stdio`), streams (`Stream`, `Sse.makeParser`), retries (`Schedule` and `HttpClient.transform`), timeouts, configuration and credentials (`Config`, `Redacted`), wiring (`Layer`) and the HTTP client (`effect/http` over `@effect/platform-node`'s undici client).

The generated `runtime/` modules add only what Effect lacks, each with a written reason: OpenAPI parameter serialization, a streamed multipart writer, NDJSON line and JSON-seq record framing that never re-parses values, retries that respect idempotency, credentials bound to origins across redirects, standard input and inputs read whole, and the output, exit-code and error-rendering policy.

`@effect/openapi-generator` is a reference only. Schema code comes from Effect core `JsonSchema` and `SchemaRepresentation`.

## Generated package

Labels: decided; module granularity and `domain/` contents are measured; the second layout is provisional.

A generated package has this layout:

- `src/domain/`: transport-free schemas and the CLI's tagged error classes.
- `src/api/`: pure request builders and response tables per operation. It knows nothing about flags. It is a request-builder layer, not an `HttpApi` definition.
- `src/cli/`: the `effect/cli` commands.
- `src/runtime/`: the gap-filling modules. They depend on `effect` services only and never name the platform.
- `src/main.ts`: runs the command, catches the final cause and sets runtime defaults.
- `src/bin.ts`: the only module that names the platform. It provides platform services, the HTTP client layer and its options, logging, the presenter and the CLI configuration.
- `tsconfig.json`: extends the author config's `tsconfig.extends`, the consumer's base, and states only what the package's code needs: NodeNext resolution, `.ts` imports, ESNext and Node types. Every other option and every language service plugin is the base's, so the package is checked as the consumer's own code is.

There is one `api/` module and one `cli/` module per tag group. Commands call `api/` builders and execute through the runtime. Generated CLIs never use `HttpApi` or `HttpApiClient` as their transport.

On the Cloudflare specification, the largest in the corpus, per-group modules missed the 500 ms start-up bound. A table form met it: one `api/table.ts` row per operation, and a `runtime/interpret.ts` that builds the commands at start-up (measured). The table form is a second layout. It is built only if a first-milestone measurement shows that lazy loading of per-group modules also misses the bound on Cloudflare. If lazy loading meets the bound, per-group modules with lazy loading are the only layout and the table form is never emitted. If the table form is built, it serves specifications above a measured operation count. Both layouts then give the same command paths, flags, help and `--describe` output and send the same request bytes. Each table row holds every fact about its operation, request encodings included, in one row type the runtime owns. A golden fixture compares the two layouts, including the request bytes of a JSON, a form-urlencoded and a multipart operation. Until that measurement reports, generation emits per-group modules only, and Cloudflare-sized specifications wait for its result (provisional).

Regeneration writes file by file (a temporary sibling file, then `rename`), records the manifest last, and deletes only files the manifest lists whose hash still matches. Do not edit generated files by hand.

Emitted object keys are sorted, with no lint exception. Order that carries meaning (parameters, media and response alternatives, servers, security alternatives, form and multipart parts, diagnostics) is carried by arrays.

`domain/` is one module holding only the schemas a request can reach, with fields sorted and without `examples`, `example` or `default`. Response schemas join it with `--validate-response` (measured).

Single-file bodies stream from the file system with their size as `Content-Length` (`HttpBody.file`).

## Runtime target

Labels: decided.

Generated CLIs run on Node 26 and later, the Node versions the generator itself admits. Each is a member of a pnpm workspace whose catalog holds every package it names: its `dependencies` name `effect`, `@effect/platform-node` and `arkregex`, and its `devDependencies` `typescript` and `@types/node`, each as `catalog:` (emit/package.ts `cataloged`), so the workspace states their versions and its lockfile pins everything beneath them. A workspace whose catalog lacks one of the five refuses to install the package. The corpus's `installed` build and the generated-package tests install each package as the root of a workspace carrying grizzle's own catalog (corpus/tools/workspace.ts). `bin.ts` is the only module that names the platform: it provides the runtime's `Transport`, one Effect undici client per way a hop travels, each over its own connection pool that never follows a redirect: `environment` (an undici `EnvHttpProxyAgent`, routed by the proxy variables) and `direct` (an undici `Agent`, for loopback hops), plus the same pair presenting the client certificate when the package has a `mutualTLS` scheme. It turns trace propagation off and sends logs to stderr. Nothing under `runtime/` names Node.

## Requests

Labels: decided; uploads, bodies on `GET`, `HEAD` and `DELETE`, and method tokens are measured.

- Method, path, parameter locations, serialization, body encoding and security are preserved exactly. Command names never imply HTTP verbs.
- Where a later OpenAPI line explicitly corrects text of an earlier line, the correction applies to the earlier lines too, with a notice per occurrence. Header values are never percent-encoded in any line, and `deepObject` ignores `explode` in every line.
- A merged body is checked against its schema, never decoded, and the original value is sent. When no field flag overrides it, the operator's bytes are sent unchanged.
- No path segment may be `.` or `..` after expansion.
- These are usage errors, raised before any connection: a value the encoding cannot represent unambiguously (an item containing its style's delimiter, a lone surrogate), and an empty `[]` or `{}` for a required parameter.
- The range of an integer outside the safe range is not checked client-side (see Schemas). The value passes as a digit string and is serialized as a bare JSON number.
- A required body with no input is sent as an empty object (`{}`) or an empty multipart body. An optional body with no input is omitted.
- Content type and `Accept` come from the declared media types. `--content-type` and `--accept` choose among them.
- Bodies on `GET`, `HEAD`, `DELETE`, `OPTIONS` and `TRACE`: OpenAPI 3.0 ignores them, with a notice. OpenAPI 3.1 and later send them, since undici sends a body on any method.
- Fixed-field methods (`get` through `trace`, and the 3.2 `query`) are sent uppercase. A 3.2 `additionalOperations` key is sent as spelled: undici sends every RFC 9110 method token verbatim. A key that is not a token, or is `CONNECT`, which asks for a tunnel instead of a response, is refused at `operation` scope. The 3.2 `query` method sends `QUERY`, with or without a body.
- XML bodies are opaque: they come from a file or standard input and are sent byte for byte. XML serialization driven by a schema is refused.
- Multipart bodies are streamed by the runtime's writer, never buffered through `FormData`. Names and filenames are escaped as the WHATWG `FormData` encoder escapes them, and `filename` is the file's basename. Single-file bodies keep `Content-Length`.

## Servers and credentials

Labels: decided; the redirect mechanism is measured.

- Spec servers become defaults only when the API author accepts them in the author config. The bound origin set is the concrete origins of their expansions. A scheme or authority variable needs an `enum`, or the author lists `acceptedOrigins`.
- Base URL precedence is `--base-url`, then the environment, then `--server`, then the accepted default. The environment value counts as chosen by the operator, like `--base-url`. A `--server` URL whose origin is outside the bound set is a usage error.
- Credentials come from a file flag, the environment (default name `<PREFIX>_<SCHEME>`, overridable per scheme in the author config) or a terminal prompt. They are never taken from the command line by default. They stay `Redacted`, are attached only to bound origins, and their values are removed from every rendered error body, URL and summary.
- A `mutualTLS` client certificate is bound the same way: it is presented only to bound origins, never on a cross-origin redirect or to an unbound base URL.
- The runtime follows redirects with its own loop and attaches credentials on each hop only to bound origins. A redirect to a request the chain already sent, the same method and URL, is a loop and is refused before it is sent; a chain of new URLs ends only at the attempt's `--timeout`. A `Location` must be `http` or `https` without userinfo. A cross-origin body re-send, a 307 or 308 re-send of a body that can be read only once, and a move from `https` to `http` are refused.
- No flag value, `--base-url` included, is echoed in an error message.

## Security schemes

Labels: decided; the operator decides the scope of token acquisition.

- Implemented: `apiKey` (header, query, cookie), `http` basic and bearer (the scheme name is matched case-insensitively) and `mutualTLS`.
- `oauth2` and `openIdConnect`: the operator supplies the token and the CLI passes it through. Token acquisition flows are refused at `element` scope for now. `password` and `implicit` are refused permanently.
- Other `http` schemes are refused.

## Responses and errors

Label: decided.

- Output preserves the server's bytes. Sequential media types emit one JSON value per line as items arrive.
- A `text/event-stream` response is read by the runtime's own WHATWG parser, on bytes, so `--raw` can stop where an event ends. Its `itemSchema` union is the stream's event contract: each branch names an event by its `event` property's one value, says its data is JSON by its `data` property's `contentMediaType`, and may carry an `x-stream` role, `ready`, `end`, or `error` with an optional `retryWhen` pointer and value. A `ready` may name the one event that follows it (`next`), as grizzle writes `next: "end"` for a read at its call's instant alone: such a ready is no stop point, the command reads that next event, and any other event there fails `unexpectedEvent` (exit 5). A union whose every branch names its event is closed: an event of another type fails `unexpectedEvent`; otherwise other events print as items. Each event prints as one JSON line, JSON data as the server's text compacted. JSON data whose `data` property also has a `contentSchema` is checked against that schema first, every closed object's excess member refused: data the schema refuses fails `invalidData` (exit 5) and never prints. Normalize stores each such JSON `contentSchema` as a schema of its own, and the domain module exports it. The command stops after the first `ready` event unless `--follow`, which only a command whose stream names a ready without a `next` declares; an `end` event ends it, and an `error` event, printed first, fails it with exit 1. A stream whose contract names a role and that ends before a terminal event or its stop point is truncated (exit 5). A malformed `x-stream`, or a `next` naming no event of the contract, refuses the operation.
- Binary output never goes to a terminal unless the operator passes `--output -`. `--force` only lets `--output` replace an existing file.
- Response precedence is an explicit status code, then a range, then `default`. Success is decided by the 2xx status class.
- Errors are shared tagged classes in `domain/` that carry the matched response key. One class per operation and status exceeded the 4 GiB type-check memory ceiling on the Cloudflare specification (measured).
- Errors render on stderr as text or JSON. An error body prints whole, and always sanitized. Under `--error-format json`, a failure event whose contract says its data is JSON prints that data as `data`, the JSON value itself with its numbers and key order as sent, when it is still one JSON text after scrubbing; otherwise as the `body` text. Retry hints appear only for methods the retry policy would retry.
- Exit codes: 0 success, 1 API error, 2 usage, 3 authentication, 4 transport, 5 response or output handling, 70 internal, 130 interrupted.

## Retries and timeouts

Labels: decided.

- A generated CLI never retries on its own initiative. `--retries <n>`, any whole number, is the one door: no environment variable, author default or built-in count stands in for it, and without it nothing is retried. One run's retries share that budget, whatever failed.
- Within the budget, idempotent methods and `QUERY` retry transient failures with jittered backoff and `Retry-After`. Transient failures are connection, DNS and timeout failures (never TLS failures or interrupts) and the statuses 408, 429, 500, 502, 503 and 504. `Retry-After` is not waited beyond the timeout: retrying stops and the error reports the server's value.
- Unsafe methods retry only with `--retry-unsafe` or an operator-supplied declared `Idempotency-Key`.
- A streamed response whose event contract names an error event with a `retryWhen` rule is retried, whatever the method, when the event's data holds the rule's value: the server reports that nothing took effect. The stream's SSE reconnection time, when it set one, is the wait, capped by the timeout as `Retry-After` is. Every other error event fails at once.
- An operation whose stream contract names a `ready` event reads state: calling it again reads its state anew (its reset, its rows, its ready), so within the budget its call is retried on a transient failure whatever its method, and a read stream cut by its transport (its body ending, or its connection reset, before its terminal event or stop point) is what a retry-safe `unavailable` event says: the operation is called again and its stream read anew, as after the server restarts. A cut without a budget exits 5. A write's cut stream is never called again, since what it committed is unknown.
- Bodies read from standard input never retry and are never re-sent on a redirect. File bodies are read again.
- A timeout per attempt bounds the wait for response headers, the attempt's redirects included, only when the operator sets one, with `--timeout <seconds>` or `<PREFIX>_TIMEOUT`, the flag first: it is a fact of the operator's network path, so no author default or built-in number stands in for it. Without one, or with `0`, an attempt waits as long as its server takes.
- An idle timeout bounds the wait for a body's next chunk only when the operator sets one, with `--idle-timeout <seconds>` or `<PREFIX>_IDLE_TIMEOUT`: it is a fact of the operator's network path, so no author default or built-in number stands in for it. Without one, a body waits as long as its server takes, and a followed stream lives on the server's heartbeats.

## Schemas

Label: decided.

- Shape keywords drive flags and serialization.
- Constraint keywords are checked client-side, but the server-validated ones the copy used for checking removes (`pattern` among them), which are sent unchecked and recorded as notices.
- A union whose branches are all constant values is read as an enum.
- A `$ref` into a location that is not a schema position, and a schema that aliases itself through a one-branch `allOf`, are refused.
- Integers outside the safe range (`int64`) are typed as `number` in the copy used for checking, so their range is not checked client-side (notice). The request sends the digit string (see Requests).
- Enum members outside the declared type are dropped with a notice. A 3.0 `nullable` in a 3.1 or later document is a notice and has no effect.
- `$dynamicRef` and dialects other than the OpenAPI dialect are refused.
- Annotations become help text. `default` is never sent.

## Naming and customization

Label: decided.

- Commands are grouped by tag and named from `operationId` by one ASCII fold.
- Path parameters are positionals. The operator may choose flags instead.
- A required parameter whose schema admits exactly one value (`const`, or a one-member `enum`, a string, number or boolean) is a constant of the operation, not an input: the request sends that value and no flag reads one. Help lists it under CONSTANTS, `--describe` under `constants`, and the generation report notes it. An optional one stays a flag, since sending it or not is the operator's choice.
- Booleans have three states: `--x`, `--no-x` and absent.
- Body fields flatten to depth 2 as dotted flags such as `--address.city`, which `effect/cli` parses (measured). `--body` and `--body-file` pass the whole body instead. At most one input reads standard input per invocation.
- Collisions of visible names (flags and their `no-` negations, commands, file segments, credential names) are refused at `operation` scope with an override hint, never renamed. Colliding internal identifiers are renamed deterministically with a notice.
- Flags and commands are two namespaces. The CLI's own flags (Effect's built-ins, the runtime's flags and their `no-` negations) are reserved against body, parameter and credential flags only. The CLI's own command words (`help`, `version`, `completions`) are reserved against group and command names only. An operation that folds to a runtime flag's name, such as `follow` or `timeout`, is a command like any other.
- Help descriptions are source prose only: `description`, else `summary`, else `title`. A command table (a group's list of its commands) shows each command's `summary`, the short line OpenAPI's summary is, else its description's first sentence; the description is the command's own help. Generated facts go in separate help sections, and flags are listed alphabetically.
- The author config keys overrides by `operationId`, or by JSON Pointer for operations without one. An override that matches nothing is a notice, or a refusal under `--strict`.
- Vendor extensions are informational.

## Refusals

Label: decided.

- Every refusal is a diagnostic with a stable code, the OpenAPI feature it concerns, a scope, the document, the JSON Pointer (RFC 6901) of the place where the element is used, and the specification section.
- Diagnostics, verdict files and `--describe` output share `Schema` codecs.
- Generation emits everything it can implement. `--strict` makes any refusal fatal.
- A feature a later milestone implements is refused with a diagnostic until then, never dropped.
- A corpus verdict is `accepted`, `partly-refused` or `refused`.

## Generator dependencies

Labels: decided; YAML and the validator are measured.

- `@hyperjump/json-schema` 1.18.0, pinned exactly, for official-schema validation, with no result cache. It validates a copy of the document in which the 3.1 dialect identifier the specification text uses is replaced by the dated identifier. Its error locations are percent-decoded before they are compared with JSON Pointers.
- `yaml` 2.9.1, pinned exactly, for YAML. JSON uses `JSON.parse` plus the duplicate-key scanner. Effect `Yaml` is not used.
- The official OpenAPI schemas are vendored with their sha256.
- Nothing else.

## Corpus and coverage

Label: decided.

- Corpus specifications are pinned by sha256. A specification a public source publishes is pinned by commit SHA and fetched by pin, not committed. One that no source publishes, because a tool writes it from another repository's code, is committed under `corpus/specs/` with what wrote it: the tool's and the input's commits, the command, and any edit made beyond those commits.
- The `ci` tier is Stripe, GitHub (3.0 and 3.1), Cloudflare, OpenAI, Kubernetes `core/v1`, Discord and Resend, and qti-pie's `author_app` login, the OpenAPI 3.2 document grizzle writes for it. Sources without a license or a stable pin are in the `extended` tier only.
- One verdict file per pinned specification is committed and checked for drift.
- The benchmark, a task of `pnpm check`, needs no network: every committed `ci` specification is generated, built against the installed dependencies, held to its verdict, and every command's `--help` and `--dry-run` is held to what its document describes.
- An independent coverage checker joins its own walk of the specification with the built CLI's `--describe` output (introspection for operators, with a versioned schema) and with the refusal and informational records of the generation report. The join key is the JSON Pointer of the place where each element is used.

## Open decisions

Label: operator default. These defaults apply until the project owner decides otherwise:

- Stripe-style nested `deepObject` values: refused.
- Path parameters: positionals rather than flags.
- Authentication for specifications without security schemes: none; the author config may add one.
- Secrets on the command line: not offered.
- Features only OpenAPI 3.2 has: implemented.
- OAuth token acquisition: the operator supplies tokens.
- Static pass-through for other `http` schemes: refused.
- YAML input and the reach of `$ref` resolution: to be confirmed.

## Clean break

The current line started from effect-openapi-cli-generator's `main`, whose history this package carries. An earlier implementation existed on another branch of that repository; nothing of it survives but what a review kept, element by element, with the reason recorded.

## Package layout

The generator is grizzle's package `packages/cli-generator`: one directory per pipeline stage, a model directory, the generated runtime's source, a library entry and a generator CLI. Its checks, lint, architecture and runner are grizzle's, at the workspace root. Some paths do not exist yet.

```text
packages/cli-generator/
  package.json  tsconfig.json  LICENSE  README.md
  docs/
    project.md                   # this file
    printer.md                   # the deterministic printer's short spec
  src/
    index.ts                     # library entry: generate(input, config)
    main.ts                      # generator CLI: generate, validate, verdict (effect/cli commands)
    bin.ts                       # shebang, NodeServices, NodeRuntime.runMain
    load/  validate/  resolve/  check/  normalize/  names/  emit/  write/  report/   # one per pipeline stage
    model/                       # branded values, entities, diagnostic and verdict readers, author config
    runtime-src/                 # the generated runtime's source, emitted verbatim and tested directly
      domain/errors.ts           #   the CLI's tagged error classes, which runtime/ imports
      runtime/*.ts               #   serialize, input, auth, client, output, multipart, describe,
                                 #   base-url, negotiate, response, sequential, sse
  scripts/
    runtime-gate.ts              # the generated runtime's typecheck and lint bans, in pnpm check
  test/                          # the properties, by the stage they cover; test/grizzle, the grizzle tier
  corpus/                        # pinned corpus specifications, configs, verdicts and tools
```

`runtime-src/` mirrors the generated package's `src/` subtree, so relative imports hold in both places. `runtime/describe.ts` is the only home of the `--describe` codec; the coverage checker imports it from there, never from `model/`.

Why this shape: the stages map one to one to the pipeline and to the trust boundary, so "no emitter reads the source document" can be checked from the import graph. The `main.ts` and `bin.ts` split is Effect's own convention.
