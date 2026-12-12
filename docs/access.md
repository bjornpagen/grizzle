# Access reference

The reference grizzle's source and tests cite by heading (test/unit/dev/references.test.ts). A claim here that the code contradicts is a bug of this page, fixed here.

## Permissions

Three declarations, all in the example:

- **`context.claims(name, fields)`, `context.claim(name, claim, fields)`, `context.attested(name, fields)`**: a
  context, read by queries as a table of at most one row, one builder per source of its row: the session token's
  top-level claims, the token's nested object `claim` names, or the facts the server attests. Its fields are text,
  uuid, bool, the integer types, domains over them, and closed ids, whose claim is a handle's name. An absent claim
  object is no row, and a verified payload that is not an object is refused at stage `token` (`PayloadRefused`),
  whatever contexts the role reads. No rule reads a context, and no ChangeSet writes one.
- **`role(schema, name, entries, { writes, contexts, scope })`**: what one kind of user sees. An entry is a table of
  the schema, whole, or a query over it. Each member of the last argument is stated, `{}` or `[]` for none. `writes`
  takes each entry the role writes, by name, to the mode it writes that table by, so a table is written one way:
  `"insert"` for an entry it only adds to, where it holds INSERT and SELECT and no UPDATE or DELETE, and `"write"` for
  an open one it changes, over a table declared `mutable` inside a unit, where it holds UPDATE and DELETE as well. A
  closed table under `"write"` is a type error for a whole entry and `RoleRefused` (`writeClosed`) for any. So one role
  puts an open table and inserts into closed ones in one commit, holding UPDATE and DELETE on the open table alone. A
  ChangeSet of it that deletes from or puts an entry it writes by `"insert"`, or adds an open member it writes by
  `"insert"` to a mutable owner's family, which updates the owner's count, is `OutsideRole` (`insert`) when it
  compiles, naming the table and the operation. `contexts` lists the contexts it declares ([Contexts of a
  role](#contexts-of-a-role)), and `scope` the units its claims bind ([The scope of a role](#the-scope-of-a-role)). A
  role is no schema: `role`, `login`, `schema.extend`, `wholeEntriesOf`, `wholeWritesOf`, `writableNamesOf`, `lawsOf`
  and `lawsByStatement` take a schema, and a role passed to one is a type error.
- **`login(schema, name, roles, { connections, sla, workload })`**: one PostgreSQL user and one pool for some roles of one schema,
  admitting at most `connections` sessions at once (a positive integer, its `CONNECTION LIMIT`; see
  [operations.md](operations.md#login-connection-limits)), each call taking at most `sla`, `{ millis }` (a positive
  integer of milliseconds, its role's transaction timeouts; see [operations.md](operations.md#login-slas)), owning `workload`, its workloads, `[]` for none, each over
  the schema, a schema it extends, or one of the login's roles. Every role is in
  exactly one login, under a name other than the login's, and is reached through it by name, `Web.roles.member`. Two
  programs of one name across a login's workloads are a type error. A login that breaks one of these is
  `LoginRefused`.

Roles:

- **A query entry is a security-barrier view**: its filter runs before anything that could fail on a row outside it.
  It has one flat set of columns. Aggregates, negation, range comparisons, `take`, recursion, contexts and every
  scalar operation are allowed, since no expression fails on a value ([Queries](reads-and-writes.md#queries)), on the rows outside the
  role a view evaluates it on included. Its keys are the ones its query provably has.
- **A role declares no rules**: the schema's rules hold, whoever writes.
- **A role that writes a family's member** reads what grizzle reads of the owner to fill the family and, when the owner
  is mutable and the role writes the member in full (a closed member by `"insert"`, the one way it is written, an open
  one by `"write"`), changes that family's drawn count and accumulated ends on it, and nothing else of the owner unless
  it writes the owner by `"write"` too: `role(Credits, "metering", wholeEntriesOf(Credits), { writes: { Debit:
  "insert" }, contexts: [], scope: {} })` spends grants and edits no grant's amount. An open member written by
  `"insert"` is only added to: its role holds nothing of the owner beyond its reads, so it adds members only beside
  their owner's insertion.
- **A roster among a role's entries has no view:** every query reads its handles as codes.
- **A full role** is `role(S, name, wholeEntriesOf(S), { writes: wholeWritesOf(S), contexts: [], scope: {} })`.
  `wholeEntriesOf(S)` is every table of every level of `S`, whole, under its own name, except the closed relations,
  which every role reads and none holds as an entry. `writableNamesOf(S)` names, in the schema's order, every table a
  role writes whole: all but the rosters, the closed relations and the derived tables. `wholeWritesOf(S)` takes each
  of them to its mode as `S` declares it: `"insert"` every closed table, `"write"` every `mutable` one. Their types are
  exactly these, so `wholeEntriesOf` never holds a closed relation and `wholeWritesOf` never writes a table by a mode
  the role refuses. `writesUnder(mode, names)` is the writes of each of a list of names by one mode, typed by the names,
  so a records value's relations are written as `...writesUnder("insert", X.relations.map((r) => r.name))` beside the
  rest of a role's writes. A role that holds every table whole, such as `role(Blog, "staff", wholeEntriesOf(Blog), { writes:
  {}, contexts: [], scope: {} })`, also runs every query and ChangeSet over the schema itself, such as `postPage`. So
  does a role over a higher level for each level below it whose every table, and every table below it, it holds whole: a role over `Ledger` holding `wholeEntriesOf(Qti)` runs every query over `Qti`
  ([Levels](schema.md#levels)). A role with a scope runs them over its world, each member of a unit its claims bind at the keys
  they name alone ([The scope of a role](#the-scope-of-a-role)).
- **`Refused`**, when you build the role, is a whole entry under another name than its table's, or not the schema's
  own, a whole entry of a live derived table, or a query entry over a role or over any schema but the role's and those
  it extends: the rules the type errors name, in their words.
- **`RoleRefused`**, when you build the role, names the rule it breaks: a query entry reading a table the schema
  lacks, or with parameters, nested results, vector search or an `orderBy` without `take`; `writes` naming no entry
  of the role, a roster, a derived table or an unwritable query entry, or two entries over one table (`writeTwice`); or
  an entry over a closed table written by `"write"` (`writeClosed`).

**Installed names come from the values.** `roleNameOf(Web, connection.roleSpace)` is a login's PostgreSQL role in the
installation `connection` names: the one its pool logs in as, a password is set on and `rds_iam` is granted to.
`roleNameOf(MemberBlog, connection.roleSpace)` is a role's, which a direct SQL writer's `SET ROLE` names. Each is the login's or
role's stem, the name `grizzle generate` commits, under the connection's role space: `{ kind: "stems" }` for an
installation alone on its cluster, or `{ kind: "prefixed", prefix }`, its prefix one `rolePrefixOf` admits, which the
layer and the command line refuse otherwise. `schemaNameOf(Blog)` is a schema's PostgreSQL schema, `wholeSchemaNameOf(Blog)` the schema
of the whole views of its tables, `__blog_` and a digest, and `roleSchemaNameOf(MemberBlog)` a role's schema of its query entries' views (`{ kind: "views", schema }`, or
`{ kind: "wholeOnly" }` for a role that holds every entry whole, which has none),
which the installation creates only for a role holding one; each is the same in every installation. Each is the name the installation creates, minted by the same
function, so take it from there and never spell one. Each throws `CompileError` for a value no builder made and for a
name the installation refuses, as `grizzle generate` does.

`import WebServed from "./migrations/<root>/served/web.ts"` is a login's committed workload, the served module
`served/<login>.ts` `grizzle generate` writes beside its served file `served/<login>.json` (with the file's loader
`served/<login>.json.mjs` and its declaration `served/<login>.json.d.mts`), TypeScript Node runs by type stripping, typed as the configuration's login of its name and served as it; `roleNameOf(WebServed, connection.roleSpace)` is its PostgreSQL role, its file's stem under the connection's
prefix. `WebServed.decoder` is the installation's decoder login as the file names it, typed by the login: a
`DecoderLogin` where its type proves it serves a read, `{ kind: "none" }` where it proves it serves none, either where it
cannot tell; `roleNameOf(WebServed.decoder, connection.roleSpace)` is the role `LiveSource.layer` logs in as. Read the file
through `served`, never as JSON, whose encoding is grizzle's own. There is one `roleNameOf`, in `@bjornpagen/grizzle/runtime`: it reads
the stem a login, a role, a served login or a decoder login carries and loads no schema module. `DbLayer.make({ login: WebServed, ... })` builds the login's pool and loads its workloads, compiling nothing, and
refuses a file of another login than the name it was served as, at stage `config`. It takes `verify` exactly when one
of the login's roles declares a context of a token's claims: the type requires it there and has no `verify` otherwise,
and the layer refuses a config without it beside such a role, or with it beside a login none of whose roles declares
one, at stage `config`.

`Db.open(WebServed.roles.member, { token })` is the only way to open a `Db`, and only where the layer of the role's
login is provided: a role of the login itself (`Web.roles.member`) is a type error, since the app holds the login as a
type alone. Its options hold `token` exactly when the role declares a context of a token's claims, and `attested`
exactly when it declares one its server attests ([Contexts of a role](#contexts-of-a-role)), `{}` for a role that
declares neither: the type requires each there and has no such option otherwise, and `Db.open` refuses options that
do not match the role, before any `verify` runs: a token as `TokenUnmatched` at stage `token`, an HTTP call's bearer
token alike, and attested facts that leave out a context the role declares, or name one it does not, as
`AttestationRefused` at stage `schema`. It runs `verify` once per `Db` and decodes the role's token contexts
from what it returns, and the `Db` keeps those claims. Every verified payload's top-level `exp` is the `Db`'s expiry,
which ends each of its live reads: a NumericDate (seconds since the epoch, RFC 7519), or none where the payload states
no `exp`; `ExpiryRefused` at stage `token` where `exp` is anything else, and `PayloadRefused` where the payload is no
object or reading its top level throws.

**Queries for a role are written over the role.** `query(MemberBlog)` and `ChangeSet.empty(MemberBlog)` see only what
`member` does, write only the entries its `writes` take, an entry it writes by `"insert"` by insertion alone, and
match only the contexts it declares. Anything else is a
type error, and another context, from a caller the types don't reach, is refused before any SQL.

### Contexts of a role

A role states the contexts its `Db`'s facts hold: `contexts: [Session, Org]` on `member`. They are the role's boundary,
read once where a `Db` opens, each from its context's one source: a `context.claims(...)` or `context.claim(...)` from
the token's claims, `Db.open` decoding exactly those from what `verify` returns, each from its own claim (`Org` from the
nested object `o`, so a token without `o` has no `Org` row); a `context.attested(...)` from the facts the server itself
attests where it opens the `Db`.
`Db.open` takes a token exactly when the role declares a context of a token's claims, and `attested` exactly when it
declares an attested one, `{}` where the server attests no fact. Every query entry of the role, and every program on a `Db` of it, matches only the contexts it
declares, and nothing else makes a context available:

- **A program over the schema matches them on a full role.** `role(Blog, "staff", wholeEntriesOf(Blog), { writes:
  wholeWritesOf(Blog), contexts: [Session], scope: {} })` runs every query and ChangeSet over `Blog` itself, those matching
  `Session` among them, so one program serves every role that declares what it matches and needs no copy written over
  each role.
- **A query entry matching a context the role does not declare** is a type error naming the rule, and
  `RoleRefused` (`entryContext`) for a JavaScript caller, when you build the role.
- **A program matching one** is a type error in a workload over the role, and `OutsideRole` (`context`) when it
  compiles for the role, before any SQL: in `grizzle generate` for each role of a login whose workload holds it.
- **Two contexts of one name that differ**, among the declared ones or between one and what a program matches, are
  `DuplicateIdentity`; a context of a token's claims and an attested one of one name differ.
- **An attested context is the server's alone.** `context.attested("Origin", { address: inet })` is a fact the server states,
  `Db.open(WebServed.roles.student, { token, attested: { Origin: { address } } })` with `address` read by
  `Inet.parse` from its edge's header of the address a request reached it from, and an HTTP handler's
  `httpHandler({ logins, heartbeatMs, attest: (request) => ({ Origin: … }) })` for each request it serves, which the
  handler's config requires exactly when a served role declares one. No token's claim, request body or other client
  input reaches an attested context, so a client-stated address is no fact of one, and a token's claim of the same name
  is the token's alone. The server states the fact of every attested context the role declares: one it leaves out
  (`absent`), a member naming a context no served role attests, a fact of other fields, or a value its field refuses
  is `AttestationRefused`, at stage `schema`.

### The scope of a role

A role's `scope` keys each unit its claims bind, by the unit's name, to its owner: a query over the schema whose head
is that unit's heading, by name and type, the keys the session's claims name. The role's world holds every member of each such unit at
those keys alone, and every read on the role means its evaluation over that world: a program over the schema, every
import, negation, aggregate and take in it, every derived table it reads, live or stored, and every query entry's view.
Below, `Sittings` is a level of a sitting's tables, every fact of a child's keyed leading with `child` under
`unit("Learner", { child: LearnerId }, "keyed")`, `ClerkAccount` among its tables, and `Session` the context of the token's claims
above.

```ts
/** The children the signed-in Clerk user signs in as: the Learner unit's keys the token names. */
const learners = g.query(Sittings).rule((r) => {
	const { sub } = g.v(Session, "session")
	const { child } = g.v(ClerkAccount, "account")
	return r.match(Session, { sub }).match(ClerkAccount, { clerk: sub, child }).find({ child })
})

export const Student = g.role(Sittings, "student", g.wholeEntriesOf(Sittings), {
	writes: studentWrites,
	contexts: [Session],
	scope: { Learner: learners }
})

/** A student's assignment by its number, with its status: no sign-in, no child, no guard. */
export const myAssignment = g.query(Sittings).rule((r) => {
	const { number, test } = g.v(Assignment, "assignment")
	const { status } = g.v(AssignmentStatus, "status")
	return r
		.match(Assignment, { number, test })
		.match(AssignmentStatus, { number, status })
		.where(Logic.eq(number, param("number", g.natural)))
		.find({ number, test, status })
})
```

- **The owner** reads the role's contexts, and tables at a prefix of one of their keys that literals, the contexts and
  the tables before it bind, each a table the role holds whole: `ClerkAccount` at its key `clerk`, the sign-in's one
  child; a coach's grants, `CoachOf` keyed `(coach, child)` at `coach`, every child granted. It binds the unit its key
  names, one the schema declares, its head exactly that unit's heading, each field bound at the unit's type, so two
  units keyed by fields of one name are each scoped by their own owner; a role binds each unit by one owner, whose rules
  are every way it binds it. No negation, aggregate, import or interior. Any other owner is `ScopeRefused`, naming the
  rule (`owner`, `noUnit`, `unit`, `unitType`); an owner matching a context the role does not declare, or reading a table it
  does not hold whole, is `OutsideRole`.
- **The members are the unit's.** Every table whose primary key leads with the unit's heading, as the unit's own lock
  holds it ([Units](schema.md#units)), and every stored derived table the unit holds, unit-local by its admission, so its rows at
  a key are its definition's over the world's. A table keyed otherwise, such as `Grade(number)`, is no member: every
  role reads it whole. A table the schema adds later keyed by `child` joins the world as it joins the lock; none can be
  left out. A stored derived table of another unit is no member, yet where its definition reads a member by reference
  ([Derived tables](schema.md#derived-tables)), a learner's credit over the items of a package sealed at founding, its
  table holds rows the world lacks: a read of it reads the table at the owner's keys of the columns its definition
  carries the unit's key to, the credit's package, and where it carries the key to none, a negation of the items or a
  head that projects the package away, reads its definition over the world in its place.
- **A read is the world's.** `myAssignment` reads `Assignment` and `AssignmentStatus`, a live derived table over the
  student's events, at the student's child: the child is bound nowhere in it, and its every read of a member is a probe
  at the child, inside each derivation too. A count of every `SittingEvent` counts the student's own; a take of the latest
  assignment takes theirs; a negation decides by their rows. A session whose claims name no child reads no member's row.
- **A write is held to the world.** A fact of a member a write states outside the units its claims bind is
  `outsideWorld`, judged before the statement that writes it, and the write stores nothing: an insert's, a put's and a
  delete's, a unit's delete and a family member's among them, whole or through a query entry. A unit's delete from a
  query reads the query once, for its judgment and its delete alike. A write whose every fact stems from the world's
  rows, an insert from a query whose child a member's row gives, states none outside it, and no statement checks it. Laws hold over every row: a key a row outside the world already holds is `refused` on that key, with the
  key you submitted as its witness.

What a scope is not: a PostgreSQL view or policy. A scope installs neither, so a direct SQL session as the role reads
what its entries give it, every row of each table it holds whole and each query entry's rows through that entry's view,
whatever the claims bind; a scope binds what the role's programs mean. The login is the boundary
([Security model](#security-model)): whoever holds its password can open any of its roles with any claims, so no
policy on the claims could hold them.

### Writing through a role

A query entry a role writes is writable when it has one rule, all its columns come straight from one table, every column
of that table it leaves out, a key column included, is fixed by the query to a constant or a claim, and every other
match only filters. A field the table's family draws (a count, an end, an index, a tree's start) is the exception: the
entry holds it among its columns, or leaves it out unfixed. `myPosts` qualifies: its columns come from `Post`, and the
token fixes `author` and `org`. Writes naming any other query entry are `RoleRefused` (`writeUnwritable`), with the
reason.

- **An insert fills the fixed columns.** A row the query could never return (a filter it fails, an absent claim) is
  the error `outsideWorld`.
- **A delete of a row outside the entry does nothing**: for this role, that row does not exist.
- **An entry over a member of a unit the role's scope binds is held to the world too**, as a whole write is
  ([The scope of a role](#the-scope-of-a-role)): a fact it states outside the units the claims bind is `outsideWorld`,
  under the entry's name, a delete's among them.
- **An entry over a family's owner writes the owner as a write of the table does.** No row states its counts and ends,
  and a put updates the entry's own columns in place and leaves the family as it is. An insert through it of a closed
  owner takes its families' appends in its stratum as an insert of the table does, its rows carrying the owner's counts
  and ends beside the entry's columns by their names, so an entry naming a column as one of them is
  `UnsupportedOperation` when the ChangeSet compiles. grizzle draws a fresh owner's counts from the rows the call
  states, and those hold no claim: such an insert through an entry that fixes to a claim a column its family groups
  its members by is `UnsupportedOperation`, and one whose members copy such a column `UnfillableField` (`claimed`). A
  role writing an owner through an entry whose filter narrows it, and members of its families whose filters admit
  other owners, members written whole among them, is `UnsupportedOperation` when it installs where the owner is open,
  or its members hold an accumulated copy of a column of it: one policy holds the role on the owner, and its member
  writes read the owner's rows under it. Any other closed owner is held to its entry's filter alone, its family fixed
  when it is inserted, so a member naming a stored owner the filter hides is `refused` as one naming an owner it shows
  is. The entry's filter may read no field its family draws (a count, an end, an index, a tree's start), and no key of
  the table may hold one, else the role is `RoleRefused` (`writeUnwritable`) with `why` `filterReadsFamily` or
  `keyHoldsFamily`, naming the field. A tree's table is keyed by its root fields and its drawn start, so no query entry
  writes it. Such an entry is put-only: a delete of an owner removes its rows whole with every row nested under them
  ([Families](schema.md#families)), which a role does only through a whole entry of the owner, so the role holds no
  DELETE on the owner's table, and a delete through the entry is `UnsupportedOperation` when the ChangeSet compiles.
- **An entry over a table keyed by a key generation writes it as a write of the table does.** A key generation, a
  generated field of the primary key such as `draft: g.generated(g.sha256, g.Crypto.sha256(row.text))`, is the host's
  to fill from a row's fields before any key is compared: the entry holds it among its columns with every field it
  reads, its rows state those fields and never the generation, which the host computes, the insert writes and the row's
  CHECK proves, and its precheck probes the key at it. An entry that leaves the generation, or a field it reads, out of
  its columns, fixing it to a constant or a claim, is `RoleRefused` (`writeUnwritable`) with `why`
  `generationOutsideHead`, naming the generation.
- **An entry over a counted family's member inserts the member as an insert of the table does**, from an array, beside
  its owner or into a stored one: grizzle draws the family's counts from the rows the call states, and its family
  statement writes each member as the entry's fill gives it, its fixed columns the constants' and the claims', after
  the entry's precheck, under its row policy. So metis's `MyVersionFramework`, its filter fixing `by` to the session's
  subject and gated on its power, inserts a version's frameworks: a session outside it is `outsideWorld`, and a
  direct writer's row of another subject's is refused by the policy with 42501. A put or a delete of a member through
  an entry is `UnsupportedOperation` when the ChangeSet compiles: it is the family's edit of stored rows, written whole.
- **A collision with a row outside the entry**, by a put or an insert, on a key over the table or over a side of it,
  is `refused` on that rule. The witness is the key you submitted, in the entry's fields, never the other
  row. An error PostgreSQL still raises there is a typed failure, never an outcome.
- **A role writes some arms of a variant** through an entry whose filter holds the variant's tag to them,
  `.where(Logic.in(Provenance.tag(madeBy), ["history"]))` over every field of the table: the entry's row policy refuses
  every other arm, a served write's `outsideWorld` and a direct writer's INSERT 42501, and a whole entry of the table
  beside it reads every row. Name the arms the role may write, never the ones it may not: an arm the roster gains
  later is then outside the entry until the role names it.
- **A column the query binds directly to a claim**, like `author`, holds the claim's value in every row and is never
  updatable: the role holds no UPDATE on it, so a direct writer's `SET author = author` is refused with 42501. A
  column tied to a claim only through a join stays updatable.
- **One stratum may not write a query entry and a table its filter reads**: it is refused when the ChangeSet compiles.
  `ChangeSet.sequence` orders them.
- **A ChangeSet that writes a row outside the entry and breaks a rule** reports one of the two; which is not promised.

## CLIs for logins

`grizzle generate` writes one OpenAPI 3.2 document per login, `openapi/<login>.json` beside `served/` in each migration folder: every program of each of the login's roles as one operation, its input and its events as their schemas, and at its root the wire the client reads (`x-grizzle-wire`): its format, the login, each role's witness, whether its calls send the bearer token, and each of its programs' wire form. `packages/cli-generator` turns that document, or any OpenAPI 3.0, 3.1 or 3.2 document, into the source of a standalone command-line application on Effect and Node 26, one command per operation:

```sh
node packages/cli-generator/src/bin.ts generate migrations/<folder>/openapi/app.json --config acme-app.json --out acme-app
cd acme-app && pnpm install && pnpm build
```

A login's CLI is `acme-app <role> <program>`: its input's members are flags, or the whole input is `--body`; a call prints one JSON line per event, a read its `reset`, an `upsert` per row and `ready`, and `--follow` keeps it reading the live changes. The document names no server, so the base URL is `--base-url` or `<PREFIX>_BASE_URL`, and a role's bearer token is sent only to an origin the author config binds. The generated package depends on no grizzle package: it calls the login's server over HTTP as any client does. Its properties hold a generated CLI to what grizzle's own HTTP handler answers the same calls, over a login installed on the local cluster (`packages/cli-generator/test/grizzle`). [packages/cli-generator/README.md](packages/cli-generator/README.md) has the author config, the generated package and what the generator refuses.

Every parameter and field of a declared domain, `domain(key, name, base, ...)`, names the domain by its identity `<schema>.<name>` in the served file (`served/<login>.json`) and in the OpenAPI document (`openapi/<login>.json`): `<name>` the domain's declared name as written, `<schema>` the installation's root schema (the served file's `schema`, one for every login of the installation). So does every such leaf at any depth: a scalar parameter, a relation parameter's column, a fact's field, a read's field and key column, a witness's field, a variant arm's field and a range's endpoint. Its wire is `{ "carrier": "domain", "domains": ["app.Title", "app.Prose"], "base": { "carrier": "text" } }`: `domains` the declared domain first, then each of the application's domains it is over, never empty; `base` its carrier's spec, never another domain, which its values are spelled by. The OpenAPI document states it twice, in its root `x-grizzle-wire` as the served file does, and on the leaf's Schema Object (behind a `$ref` where the schema is shared) as `x-grizzle-domains` with the same list, beside its carrier's schema, whose `format` stays the carrier's (a uuid's, a date's). A leaf of no declared domain (a carrier, a refined text, grizzle's own `natural` and `instant`) states its carrier's spec and no `x-grizzle-domains`, and a domain over `natural` names itself alone. A door in front of a login tells free text from an opaque id by what the schema declares: a leaf is of `app.Prose`, or of a domain over it, exactly when `domains` holds `app.Prose`, and `domains[0]` is its own declared domain.

## Direct SQL access

psql, scripts and other services may write grizzle's tables directly, under the same rules and roles as the app. Log in
as a login's role, `roleNameOf(login, connection.roleSpace)`, seal the session once, before anything else runs on it
(`SELECT <schema>.__seal_session()`, which returns the session's secret, once), `SET ROLE` to one of its roles,
`roleNameOf(role, connection.roleSpace)`, enter the claims in each transaction for a role that declares contexts
(`SELECT <schema>.__enter_claims('<secret>', '{"Session":{"sub":"user_123"}}')`, `<schema>` the installation's,
`schemaNameOf` of its root level), and write, READ COMMITTED or at any level the session states
([Direct SQL](errors-and-concurrency.md#read-committed-writes)). Send the secret as a bound parameter, never inside a
query text another statement of the session could read back from pg_stat_activity ([The claims](#the-claims)). The
schema's tables are in `schemaNameOf(schema)`; a role reads a table it holds whole through the table's whole view, under
the table's name in `wholeSchemaNameOf(schema)` of the schema that declares it, which every role holding it whole reads,
and its query entries' views in `roleSchemaNameOf(role)`'s schema.
A readable name spells what it is, and `constraintNamesOf(schema)` gives a check's from its rule
([Errors and outcomes](errors-and-concurrency.md#errors-and-outcomes)); `grizzle names` lists each hashed one with its COMMENT, which says what
it is, read offline from the committed snapshot. PostgreSQL answers:

| SQLSTATE            | When                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 42501               | a table outside the role; a row its filter refuses; an UPDATE of a closed table, or a DELETE of one through a role, or an UPDATE through a query entry of a column outside it, in a key or fixed by a claim |
| 42501               | an UPDATE or a DELETE of a table the role writes only through an entry it writes by `"insert"`, beyond the columns its families' upkeep updates (below) |
| 42501               | `SET ROLE` to another login's role or the owner; `SET SESSION AUTHORIZATION` to anyone but the login; a call of another role's filter or probe function |
| 22023               | `SET ROLE` or `SET SESSION AUTHORIZATION` to a role that does not exist                                                                                      |
| 23502               | a NULL in a column, such as one an INSERT leaves out that is not generated (every column a writer supplies is NOT NULL, a family's hidden ones included), reported by its table and column alone; grizzle's own writes raise none, as it writes no NULL and every generated field's term has a value at every row, so one it meets is a defect of grizzle's |
| 22P02, 22003, 23514 | claims PostgreSQL cannot read, or none entered in the transaction, or a document no tag of the session's secret vouches for, where a statement reads them ([The claims](#the-claims))                            |
| 28Z01               | an entry of claims under a key that is not the session's secret, or in a session no seal sealed ([The claims](#the-claims)) |
| 55Z05               | a seal of a session sealed already ([The claims](#the-claims))                                                                                              |
| 25Z01               | a transaction that writes a holder of a stored table at REPEATABLE READ or SERIALIZABLE, at its judge, at COMMIT or at a `SET CONSTRAINTS ALL IMMEDIATE` sent after the write; it stores nothing ([Derived tables](schema.md#derived-tables)) |
| 23514               | a row check, a family's CHECK or a rule over a closed relation, each named by its rule; a value its domain or pattern refuses, or a code or set its roster's domain refuses, as the statement casts it, before row-level security and the row's constraints |
| 23514               | a clock stated at an instant its transaction did not stamp at its scope's key: an INSERT at the statement's end (`__clocked`), an UPDATE that moves one at COMMIT (`__clock_moved`); stamp first, `SELECT * FROM <schema>.<stamp>(ARRAY[<key>])`, which `grizzle names` lists, and state the `__instant` it returns ([Instants](reads-and-writes.md#instants)) |
| 23505               | at the statement: a duplicate key, over a table or over a side of one, an exact repeat included; or a key a concurrent transaction committed after this one's snapshot, which is retryable |
| 23P01               | at the statement: an overlap under a no-overlap key; or a range a concurrent transaction committed after this one's snapshot, which is retryable               |
| 23503               | a foreign key, a containment into a closed relation, between sides included: at COMMIT when deferred (below), at the statement otherwise                     |
| 23503, 23505, 23514 | at COMMIT, or at a `SET CONSTRAINTS ALL IMMEDIATE` sent after the write, never at the write's own statement, a standing one's included: a rule over a query, a containment into an open relation or another grizzle probes, a key or a check, named by the rule ([Rules over queries](schema.md#rules-over-queries)) |
| 40P01               | a deadlock: run the transaction again                                                                                                                        |
| 55000               | at COMMIT, a transaction that reset its settings (`RESET ALL`, `DISCARD`) after a write of a table a rule over a query reads: the rule judge refuses it rather than judge it over less than it wrote; write again in a transaction that resets nothing |

### Deferred foreign keys

a family's key as its proof needs (a counted family's predecessor key, every last-slot
key); a family's key a refill writes around (the owner key of every family whose
members a refill can rewrite or whose owner a put or a delete can re-place, and the predecessor key of an ordered
family or tree and a tree's owner key a refill rewrites); any key on a cycle of the foreign keys that order a write's
statements, a family's owner key among them, as a containment from an owner into its members closes one; and any
other whose target has a field that is not one of the columns it references.

### The claims

A session's claims are its sealer's alone. Any SQL of a session sets any setting, and returns to its login by
`RESET ROLE` whatever role it took, so no setting alone can hold a claim. Three functions of the installation's schema,
each running as the installation's owner, hold them over a table only the owner reads or writes, `__sessions`, one row
a backend:

- **`__seal_session()`** seals the session, once: it writes the backend's row, keyed by its pid and holding its start
  and a random secret, and returns the secret. A second seal of the same backend is refused (55Z05), whatever its SQL
  did meanwhile. A pool seals each session as it first leases it, before any statement of yours runs on it. A seal
  writes a row, so it runs outside a READ ONLY transaction.
- **`__enter_claims(secret, document)`** enters the transaction's claims under the session's secret: refused (28Z01)
  where the key is not the secret of the backend's row, none where no seal sealed it. It sets `grizzle.claims`, for the
  transaction, to the document after a tag, a SHA-256 over the secret and the transaction's start, which no one without
  the secret computes. Every `Db` transaction's prologue enters its claims so, the one check of its key.
- **`__claims()`** returns the transaction's claims document where the setting's tag is the one the session's secret
  gives it at the transaction's start, and no claims otherwise. Every object the installation creates that reads a
  context, a query entry's view, a filter or a probe, reads it through `__claims()` once a statement, however many rows
  it reads: one read of the backend's row by its key.

A `Db` verifies its claims once a transaction, in its prologue's entry, and its own statements read them from what it
entered: the same prologue sets each field of every context its role declares in a setting of its own, local to the
transaction (`grizzle.__claim_<digest>`, an array of the field's claim, empty where the `Db` holds no fact of the
context), and every statement it sends reads its contexts there, with no call of `__claims()`, no probe, no digest and
no JSON. Each claim is still cast to its field's type, its domain, pattern or roster included, where a statement reads
it. A statement that reads a context in a transaction whose prologue entered no claims so is refused.

So no SQL of a sealed session states its claims: a document it sets, by `set_config`, inside `query_to_xml`, by a
`DO` block's `SET LOCAL` or in a statement's own CTE, carries no tag of the secret's; a tag it keeps from the entered
claims vouches for no other document; claims it keeps from one transaction carry that transaction's start and are no
claims in the next; an entry without the secret and a second seal are refused. Whoever seals a session, a pool or a
direct writer, is who states its claims; a direct writer that runs SQL it does not trust on a session seals it first
and keeps the secret out of that SQL's reach.

The claims are readable exactly when they have the shape a `Db` enters: a JSON object with no key repeated
at any depth whose every member is an object of JSON strings, `{}` where it holds no fact. A transaction that entered
none, entered the empty text, or holds a document no tag of its session's secret vouches for, is 22P02 with constraint `grizzle.claims` and DETAIL `c-` where a statement reads them,
never read as a document of no fact. Anything else, non-JSON text
included, is 22P02 with constraint `grizzle.claims` and DETAIL `c[]`. A context's member holding other keys than exactly its fields
is 22P02 with DETAIL `c["<Context>"]`; a member of a context the statement does not read is never judged. Each claim
is then cast to its field's type, a closed id's claim being its handle's code: one its type refuses (not a uuid, an
integer or a boolean) is 22P02, an integer out of range 22003, and a value its domain, pattern or roster refuses
23514. No DETAIL carries a claim's value. A plan that drops the row through a join or condition before reading the
claims gives that judgment's answer: 42501 for a write, no rows for a read, false from a function.

- **COMMIT** of a transaction a refusal aborted rolls it back, without an error.
- **A family's values** are the writer's to fill, as grizzle fills them: each member's hidden index, its copy of its
  owner's count and each fold's running values, and the owner's count and ends, under their installed names
  (`grizzle names` lists the hashed ones).
  PostgreSQL refuses every value that breaks the family, with 23505, 23514 or 23503.
- **A float's `-0` is a value, a vector component's a spelling.** A writer may store `-0` in a float field, and grizzle
  reads it back as `-0`, a value of its own: equal to `0` under `=`, `DISTINCT` and PostgreSQL's equality, so a key
  over the field holds `-0` and `0` as one key (23505), and apart from it as a fact's identity. A vector component's
  `-0` is a spelling of `0`: grizzle reads it as `0`, no query result depends on the spelling stored, and `[-0,1]` and
  `[0,1]` in a vector key field collide (23505).
- **A login without `SET ROLE`** holds only USAGE on its schema, SELECT on the ledger and its head, and EXECUTE on
  the snapshot guard, the lock and the check that every `Db` transaction takes, and on the session's seal, claims entry and claims
  reader ([The claims](#the-claims)).
- **The owner and superusers bypass** every rule and role, and the owner is reserved for migrations.

## Security model

- **The login is the boundary.** Whoever holds a login's password can seal a session of its own and open any of its
  roles there with any claims: a claim is what `verify` returned, and PostgreSQL cannot check a token's signature. A
  session someone else sealed is not theirs to restate: its claims are its sealer's ([The claims](#the-claims)). The web login can be any user of the web
  app, but it never reaches `PostViews`, which only another login's role writes. Give each trust domain its own login.
- **A role's scope is its programs' meaning.** Every read a role's programs make of a member of a unit its claims bind
  reads the claimed keys' rows alone, and every write of one refuses a fact outside them, in the compiled statements
  themselves ([The scope of a role](#the-scope-of-a-role)). No view or policy of its own holds it: a raw SQL session as the role
  reads what its entries give it, every row of a table it holds whole, whatever claims it holds. Only a query entry's
  view, a security-barrier view over the claims, holds raw SQL to them, so a session another sealed, which holds its
  claims and no password, reads its whole tables in full all the same.
- **A session's claims are its sealer's.** Its pool seals each session as it first leases it and keeps the secret, and
  every transaction enters its claims under it, so no SQL a session runs states or changes them where the database
  enforces them ([The claims](#the-claims)). The claims alone: the rest of a backend's state outlives a transaction, its session's
  settings, temporary tables, prepared statements and session advisory locks, which SQL a session runs can set and the
  next transaction on that backend meets.
- **A login's sessions are one another's.** Any SQL of a session acts as its login once it returns to it, as
  `RESET ROLE` or `set_config('role', 'none', true)` does, in a read-only transaction too, and PostgreSQL 19 lets a
  role read the statement text of every backend of a role it has the privileges of, and cancel or terminate it
  (`pg_stat_activity`, `pg_cancel_backend`, `pg_terminate_backend`: REL_19_0 pgstatfuncs.c HAS_PGSTAT_PERMISSIONS,
  signalfuncs.c pg_signal_backend), whatever the login is granted. A `Db` binds every value it sends, its claims and
  its session's secret among them, so another session's text shows `$n`, never them; and a backend another session
  of the login ends rolls its transaction back whole. SQL grizzle did not compile states its values as literals, which
  every session of its login reads in `pg_stat_activity`, and after `RESET ROLE` it takes any role of its login by
  `SET ROLE`, each granted to the login `WITH SET TRUE`, with that role's every privilege. So SQL you do not trust, an
  agent's tool among it, runs under a login of its own, never one an application's pool shares: its worst is all its
  login's roles may do, reading every statement text of its login's sessions and ending them.
- **The login is the boundary of what claims enforce.** A claim a statement a `Db` sends reads, from the settings its
  prologue entered, shapes that statement alone: its sender is the session's sealer, who could send any other SQL of
  the login, so a setting SQL of the session states gains nothing SQL of the login lacks. Everything the database itself
  enforces on claims, row security, a query entry's view, a filter, a probe, a rule's judge and a law, is an object the
  installation creates, and reads them through `__claims()`, verified under the session's secret, never from those
  settings ([The claims](#the-claims)).
- **Claims are verified once, then decoded.** `verify` decides the token. grizzle decodes the value it returns, never
  the token's JSON text (so a key the token repeats is `verify`'s to refuse), through the contexts' fields, and reads
  its top-level `exp` as the `Db`'s expiry for every role, refusing any `exp` that is no finite number of seconds as
  `ExpiryRefused` at stage `token`. A present
  claim object missing a field or holding a value its field's encoder refuses (a text holding NUL or a lone surrogate,
  or in no NFC, among them) is refused at stage `token`, on the host. A claim's pattern or domain is PostgreSQL's to judge, by the
  field's domain, where a statement reads the claim: a claim it refuses fails that call with the server's
  `ServerError`. The transaction's entered claims hold the decoded claims, one member per context that has a row,
  `{"<Context>":{"<field>":"<text>"}}`, each holding exactly its context's fields as JSON strings. They never hold the
  token, and they end with the transaction.
- **PostgreSQL enforces every role.** A role holds no privilege on a table it neither writes nor holds whole. Its
  statements read a table it holds whole by the table itself, the role holding SELECT on exactly the table's declared
  columns, every row and column it holds and no column grizzle adds beside them, so a call locks the table and no view
  (PostgreSQL locks each view a statement names at every run of its plan); Direct SQL reads it through the table's one
  whole view, in its schema's schema of whole views, which PostgreSQL lets exactly the roles holding the table whole
  read, by its own grants, and which adds each closed id's decoded name. It reads each query entry through a view of its
  own, in its own schema. A table some role writes through a query entry that leaves rows out is under row-level security, with
  a policy for each role that writes it: the entry's filter, or true for a role that writes every row. A table every
  writer writes whole has no row-level security and no policy, since each policy would be true: the grants alone decide
  its writes. A query entry's view is a security-barrier view; a whole-table entry hides
  nothing, so its view is plain and PostgreSQL plans through it onto the table's indexes. On a table under row-level security, constraint messages
  omit row and key detail.
- **The rule judge's settings are its own.** A transaction holds the rows it wrote of each table a rule over a query
  reads in transaction-local settings ([Rules over queries](schema.md#rules-over-queries)), each named under a prefix
  drawn from the installation's secret, a table only the judge's definer reads, through a function no other role may
  run. PostgreSQL lists no such setting in `pg_settings` or `pg_show_all_settings`, so no role reads, sets or forges
  one. A reset empties them: `RESET ALL` or `DISCARD ALL` after a write, and the transaction's COMMIT is refused, 55000,
  since the judge finds the nonce its marker row carries no longer the transaction's, where it would judge the write
  over less than it wrote. The marker table is the definer's alone: no role but it reads or writes a row of it, and no
  row of it outlives the statement that wrote it.
- **What a role can learn.** Rules hold across the whole database. A delete refused by a comment you cannot see, or a
  limit that counts rows outside your view, tells you such rows exist; a collision at a key tells you a row exists at
  the key you submitted (one overlapping the range you submitted, for a no-overlap key), never any of its other columns.
- **Not offered.** A write-only role (an insert reads its rows back), a browser connecting straight to PostgreSQL (which
  cannot verify an RS256 token), and a role in two logins.
- **The owner bypasses every role.** The migration role owns the tables and bypasses row-level security. It is for
  migrations, never for the app.

<details>
<summary>Exactly what a role holds</summary>

- USAGE on the schema, the schema of whole views of each table it holds whole, its own schema where it holds a query
  entry, and the vector extension's schema when a column it reads or writes is a vector; on no domain. PostgreSQL checks
  a type's USAGE only where a statement creates an object of it, and a role creates none: a write's carriers travel in
  its transaction's settings, every column its value's base type, a set's bit(n) of its roster's width, and a value
  reaches its table through the column's domain, which judges it there.
- SELECT on the whole view of each table it holds whole and on each of its query entries' views, and on no other view;
  and column SELECT on the declared columns of each table it holds whole, a stored derived relation's and a stored
  canonical relation's its programs read among them, beyond what its writes hold of it. USAGE on a schema only resolves
  its names: every view's own grants decide who reads it.
- On a table it writes through a whole entry by `"insert"`: SELECT and INSERT. By `"write"`, which writes only a
  mutable table: SELECT, INSERT, UPDATE and DELETE.
- On a table it writes through a query entry: column SELECT on every column and column INSERT on every column but a
  generated one, each with the hidden columns grizzle draws for it, which a member's family statement reads at its
  group's last member; by `"write"`, column UPDATE on each of the entry's
  columns outside every key that its table's family does not draw, no claim fixes directly and PostgreSQL does not
  generate, and DELETE but on a family's owner, which an entry writes put-only; by `"insert"`, neither. Never
  table-level SELECT, INSERT or UPDATE.
- On the owner of a family whose member it writes, where it writes the owner through no entry: column SELECT on what
  grizzle reads of the owner to fill the family (its key, its count and ends, and the fields its members copy). Where
  the owner is mutable and the role writes the member in full (a closed member by `"insert"`, an open one by
  `"write"`), column UPDATE on that family's count and ends, the owner's whole entry written by `"insert"` among the
  ways it writes it. Nothing else of the owner unless it writes the owner by `"write"`.
- On a member it writes of a mutable owner's family, but a tree's, that it recounts (it writes the member in full, or
  the owner whole by `"write"`): column UPDATE on the member's successor, which an append to a group sets on the one
  stored member it follows, unless it holds UPDATE on the member whole.
- Where an owner it updates copies a column into its family's members: column SELECT on the owner's group key and
  copied columns and on the members' group and copies, and column UPDATE on the members' copies, which its update writes
  in the same statement.
- EXECUTE on:
  - one key probe (a function that looks a key up across the whole table) per key of such a table, and one unique
    probe per key over a selected side or a `pred` term whose collisions no other probe finds, for each writable query
    entry;
  - the entry's filter function, exactly when its filter reads a table besides the written row;
  - the refusal function, whatever it writes, which only raises, in the caller's own statement: a write's refusals,
    a context's unreadable claims and a read-back's check of the bare children and options it delivers call it, and
    any role serves a read-back, one that writes nothing among them;
  - every constant a statement it runs evaluates, since PostgreSQL checks EXECUTE as the invoker: each constant reached
    through constants' bodies and through the CHECKs of every domain a value is written or cast into (a roster's names
    constant, a set's live constant), from every type its served statements name and every function they call, read
    off the statements themselves (a claim decoded into its field's type, a parameter, a carrier's column and a cast
    among them, whatever its relations hold), from the domains of its columns, from every CHECK, generated field,
    default and index of a table it writes, a cast into a domain inside them included, and from its policies and its
    views; and the closed constants its queries read.
- EXECUTE on the claims entry and the claims reader ([The claims](#the-claims)), never on the seal.
- Nothing else: no TRUNCATE, no sequence, and no other role's view or function.

</details>
