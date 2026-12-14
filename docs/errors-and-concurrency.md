# Errors and concurrency reference

The reference grizzle's source and tests cite by heading (test/unit/dev/references.test.ts). A claim here that the code contradicts is a bug of this page, fixed here.

## Errors and outcomes

A call answers its value or fails with one `CallError`, the same in process and over HTTP: `{ _tag, retry, message }`
and the members its tag holds. `_tag` is one of a closed set, so `Effect.catchTag` selects it, `retry` says whether the
same call may succeed run again
(`"safe"`: nothing committed, and the failure was not the call's own) or meets the same answer (`"never"`), and
`message` is the failure's own words, the server's report where the database refused. A broken rule is a refusal of
the write, `refused`, which names the rules it broke and a row that breaks them.

**Outcomes** of a ChangeSet member's `once`, plain values a test of your code writes as they are:

- **`accepted`**: `counts`, a record under the name of every table the write writes (a query entry's table its own,
  a family's members' among them, zero counts included) of its `added`, `deleted` and `put`, and `reads`, the
  read-backs.
- **`unchanged`**: `reads`, the read-backs; nothing was written.

**Refusals** of a write, each a `CallError` whose `retry` is `"never"`:

- **`refused`**: `refused`, the broken rules, and `witness`. Each entry of `refused.laws` is `{ law, id,
  by }`: the rule as your schema states it, which you match directly, `law` being
  `{ kind: "check", relation: "Grant", name: "WithinGrant" }`; its identity, the one the snapshot records; and the
  installed object that refused it, a table's `constraint` or a `domain`'s by table or domain and name, or a write
  `statement`.
- **`outsideWorld`**: `relation`, the role's table a row cannot belong to.

`refused.laws` is never empty where it stands: every refusal but an `above` one whose `own` is `none` or `unjudged`,
which names its laws in `refused.above` alone. `every`, `first` and `some` name only the laws of your Db's own level and the levels
below it, and a table's checks are theirs, whatever check a level above installs on the table. `refused.kind` says how
grizzle decided them:

- **`every`**: each rule is decided broken. A row check refusing a row you stated names every rule of that table's
  checks the row breaks as the write fills it (counts, ends, indexes and copies at the values grizzle draws), once
  each, in canonical order (primary keys, then statements, as the snapshot lists them, however you wrote the schema),
  whichever check PostgreSQL tried first. A domain refusing a value of a row you stated names the rule of each field of
  that row it types whose value it refuses: a pattern rule names its relation and field, so of two fields of one
  pattern it names the one you broke, or both. A row check refusing a row grizzle does not find breaking it, on a table
  whose checks state rules through that one check alone, names its rules: no other check could have refused. Any other
  refusal names the one rule its constraint states.
- **`some`**: one PostgreSQL object that discharges two rules or more refused the write, and nothing grizzle holds says
  which: at least one is broken, maybe more, each named once, in the order of their identities, however you wrote the
  schema. The object is a family's foreign key, which carries every containment merged into it, a key's index that
  serves several rules (a counted family's numbering under a count's fold), or a domain serving every field of one
  pattern or of one domain's definition, where grizzle
  judges no row you stated whole (a row a query computes, or a value it cannot evaluate on the host); a domain names
  the rules of the fields it types in the tables the statement writes, or, where a row you stated breaks it and one of
  that row's fields it types holds a value grizzle cannot evaluate, the rules of the fields it types in that row's table.
- **`first`**: a row check refused a row grizzle cannot judge: one only PostgreSQL computes, which no ChangeSet states
  (a query's, or one grizzle fills on a family), a row you stated whose table has a check reading a value the host
  does not hold, such as a count or an end a put keeps from the stored row, or one of two rows you stated that grizzle
  cannot tell apart (see the witness below). It names the rules of the check PostgreSQL tried first, never more.
  PostgreSQL orders a table's checks by installed name, which no version of grizzle keeps, so the row may break others
  too, and another version may name another.
- **`above`**: PostgreSQL refused the write by an object of a level above your Db's, and `refused.above` names every
  law of those levels it serves, each `{ kind: "above", level, law }` as that level states it, which your process holds
  no predicate of: one where the object serves one, and where it serves several, such as a key's index under a count's
  fold and its family's counted law, at least one of them broken, as `some` says of your own. Nothing is said of any
  other law above. `refused.own` is what grizzle finds of your own levels' checks on the rows of that table the refused
  statement states: `every`, `refused.laws`, every rule of them the first stated row breaking one breaks, as `every`
  would name them were the level's check not installed, that row `refused.witness`; `none`, every row the statement
  writes is one you stated and holds them all; `unjudged`, nothing is said of them: a refusal at COMMIT, by a foreign
  key or a rule over a query of the level above, or a row grizzle cannot judge. Only `every` carries `refused.laws` and
  `refused.witness`. The outcome's own witness is the row the object above refused: where that object is a check, a row
  check or a containment into a closed relation alike, the one row of its table the statement writes, where the
  statement writes only rows you stated, and `unreported` otherwise.

**Witness**: `{ kind: "key", relation, values }`, the key of one row that breaks the rule and never another column;
`{ kind: "drawn", relation, values, drawn }`, that key where the database supplies a field of it as its statement
writes the row, `values` the key's other fields and `drawn` each such field by what supplies it, never a value guessed
for it: `"clock"`, an instant its clock stamps or a field the call computes from its reading of the clock
(transaction_timestamp, one value a call); `"place"`, a place its insert stamps; `"call"`, a field the call computes
by a term grizzle does not evaluate, which the statement does; `{ kind: "unreported" }` or `{ kind: "unreproduced" }`.
A field the call computes (`ChangeSet.insertAllComputed`, `ChangeSet.putAllComputed`) is in the key at the value its term takes over the call's
parameters wherever grizzle evaluates the term, once a call, as the statement fills it. Every insert, a family's members and a tree's nodes included, checks each key and unique of its
table in the statement that writes the rows: a declared key, a key over a side, a family's (owner, index) and a tree's
(root, start), against the stored rows and between the rows the statement writes. That is one index lookup per row and
key beside PostgreSQL's own check, the same cost on every insert. So a row that breaks a key and another law at once is
refused on the key: the statement judges its keys before PostgreSQL writes its rows, so no check, foreign key or rule
over that row is reached, a family's axis among them. A nested member stands in the group of the owner it is nested
under, a group field generated from the member's own fields included, so a member whose own fields generate another
value, such as a line whose path is not its document's or a node off its root's path, is refused on its key, whose
CHECK holds each key generation equal to its generation. Of two statements a write sends, each breaking a law, the first refused is the one named. So a key (over a table or a side of one) that a row you
stated breaks, by two rows you submitted or by a stored row inside or outside your role's view, is grizzle's own
finding, witnessed by that row's values at the key's fields, an index or a start at the value grizzle drew and a
generated field at the value PostgreSQL computes. A row check, domain, pattern or generated field is refused by
PostgreSQL, which states the row only in its message, never read by grizzle: grizzle judges on the host the rows your
ChangeSet states for the refused statement (an inserted or put row, a query entry's row, a nested member) as the write
fills them, and the witness is the key of the first that breaks the rule. Either key is in the fields you wrote it in.
A foreign key grizzle installs deferred, such as a family's predecessor key, which PostgreSQL checks at COMMIT, refuses
the write once every statement ran, and PostgreSQL states the row only in its message. Only
then does grizzle send a second flight: the write's statements again, then that key's query for the least row, by its
primary key, that it leaves matching nothing, in a transaction that ends in ROLLBACK. The witness is that row's
primary key. The second flight is a write like the first, with the same admission, taking the same locks in the same
order, and it leaves nothing: no row, no drawn value, nothing a live query sees. A write that commits sends nothing
more. Where another write committed between the two flights and left no such row, the witness is
`{ kind: "unreproduced" }`, never a guess. grizzle sends the second flight only for a key on a table the write changes,
where your role writes that table and the key's target through whole entries. Otherwise the witness is `unreported`.
That covers a query entry, as PostgreSQL itself states the key to no role that cannot read it, and a key a
delete from its target breaks on a table the write leaves alone. A drawn key, such as an instant from the database clock, is the one the
second flight drew. The witness is `unreported` for a foreign key PostgreSQL checks at the statement, and where no
row you stated breaks the rule: a row only PostgreSQL computes,
a query's, or a rule reading a value the host does not hold or over what the host does not evaluate. A family member you put is such a row: its running values are PostgreSQL's, folded again in the
write's own statement from the stored members before it, and its counts and ends stay as stored, so grizzle holds none
of them, and a rule only they break is refused with the witness `unreported`. A family's owner that you insert and the
write never reads, such as one with no members in the ChangeSet or an ordered one, could be new or a stored one you
insert again, which the write leaves as it is: grizzle names it only where it is the one row of the refused statement
that can break the rule, and where two such rows can, the witness is `unreported`.

**The parse, then PostgreSQL.** grizzle checks nothing on the host that PostgreSQL enforces. A value is parsed once, as
its field's or parameter's type exactly ([Tables and types](schema.md#tables-and-types)), and a value no such type holds is an
`EncodingFailure` before any SQL. Every law over the values is PostgreSQL's: keys, containments, checks, domains,
patterns and rosters, each refusal classified into the typed outcome or error below, one round trip in, never an
earlier refusal of the host's. The one rule the host judges is a relation's rows as a set: two rows one stratum adds at
one key that differ elsewhere are `refused` on that key before any SQL, since the input is no set of its facts.

**Domains and patterns.** The encoder checks only the base type, so a value its domain or pattern refuses is refused
by its domain's CHECK as the statement casts it, before the row's constraints and row-level security. A parameter's
value is cast as PostgreSQL binds it, to its domain or to its own pattern domain, one per parameter and
pattern, which `grizzle generate` installs for every domain and every pattern a served parameter names: a value
outside them is refused
there, before the statement reads a row. A write binds every such parameter in the first statement each call sends,
and sends no statement for it: each parameter is an entry no query reads, leading every statement before the first
one the write sends wherever the parameter may hold a refused value (a scalar's in every call, a relation parameter's
where it holds a fact) and that one, its placeholders the statement's first; where no statement is sent so, the
write's first statement is sent there besides, writing nothing. So the refusal comes before any other statement of the
write runs, whichever stratum reads the parameter, and no law a stratum breaks answers first. A read binds every one
in its statement, those its query leaves unread too (a rule under the constant false `Logic.or([])`), so a call is refused
for the parameters it declares, never only for those its logic reads. A
domain's refusal of a parameter is `refused` on the domain's law, its
witness `unreported`, a write's and a read's (`LawRejected`) alike; a pattern's refusal of a parameter, a
`str.bytes` bound's among them, is `paramRejected` (`ParamRejected`), its `param` where: `{ kind: "scalar", name }`
for a scalar parameter, `{ kind: "field", name, field }` for a field of a relation parameter's facts. A caller names
the field it refused from that data, never from the message, which spells the place `<parameter>.<field>` with its
pattern: a parameter's name may hold a `.`, so that text can name two places. The outcome names
the domain's rule or the field's pattern rule. Fields of one pattern share a domain, as do fields whose patterns
grizzle proves match the same texts, and PostgreSQL reports the domain, never the column, so grizzle judges the row on
the host to name the field, its rule spelled as that field spells its patterns:
`{ kind: "pattern", relation: "Item", field: "slug", patterns: [{ source: "^[a-z-]{1,64}$", flags: "u" }] }`. A
`str.and` field's rule lists every pattern, in order: its domain is one CHECK, which PostgreSQL refuses as a whole, so
no outcome tells which pattern a value missed. A value PostgreSQL
generates into a refined field, or grizzle fills into a fold's accumulator or end, is refused the same way; its witness
is `unreported` where grizzle does not hold the value: where only a refill writes the row, such as a stored owner whose
family the write appends to, and at a family member you put, whose running values PostgreSQL folds again from the
stored members.

<details>
<summary>Every rule an outcome can name</summary>

| `law.kind`   | Its fields                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| `primaryKey` | `relation`, `fields` (a range field makes it a no-overlap key)                                                  |
| `key`        | `side`: a key statement, a candidate key of its relation when its side reads every row and its terms are fields |
| `check`      | `relation`, `name`                                                                                              |
| `contained`  | `from`, `to`: a containment, foreign keys included; a `mirrors` is two containments                              |
| `coverage`   | `from`, `to`: a containment whose sides pair a range field                                                      |
| `family`     | `order` (`"ordered"` or `"counted"`), `member` (a side), `slots` (`{ owner, count }`)                           |
| `tree`       | `member`, `slots`, `root` (the root fields, a list)                                                             |
| `fold`       | `family` (its slots), `monoid`, `step` and `end` (sides)                                                        |
| `domain`     | `domain`                                                                                                        |
| `pattern`    | `relation`, `field`, `patterns`: each `{ source, flags }` as that field spells it, one rule per field           |
| `variant`    | `relation`, `field`, `variant`: a variant field's value is of one arm, each field of its type and its arm's check holding, one rule per field |
| `generated`  | `relation`, `field`: a generated field whose term has no value at a row, a closed read at a key its relation lacks |
| `sealed`     | `unit`: a sealed unit's seal, every row under it at a key inserted by the one transaction that founds it there   |
| `above`      | `level`, `law`: a law of a level above the Db's, as that level states it, only ever in `refused.above` of an `above` refusal |

A side is `{ relation, terms, selection }`. `terms` are in the order the rule pairs them, each `{ kind: "field", field }`
or `{ kind: "pred", field }`.
`selection` is `{ conjuncts }`, row predicates in canonical form (a literal second, `gt` and `ge` between two terms as
`lt` and `le`, `eq` and `ne` with their terms in canonical order, an IN list's values a set, and an IN list of one value
the `eq` with it) and canonical order; a side that reads every row has none.

</details>

Every rule carries its catalog entry, `entry: { kind, name, source }`, the same shape whatever its kind and no part of
what it is: the rule's `id`, the schema's fingerprint and the installation do not read it, so a changed entry
drafts no migration and only rewrites the snapshot's record and the served files. Declare one with
`law({ name, source }, declaration)`, any two nonempty texts (a catalog's name for the rule and the specification
section it reads, say), at the declaration the rule comes from: a statement, for every rule it states, a sealed unit's seal and a series' containment among them; a relation, for
its primary key's rule; a `str.regex`, `str.and` or `str.bytes`
type, for the pattern rule of every stored field it types, one entry for the type whatever field it types, a drawn,
accumulated or generated field of it included; and a domain, grizzle's own `natural` among them, for its rule. No
declaration names a variant field's rule, which carries the entry grizzle derives. `law(...)` returns a copy of the declaration carrying the entry and leaves the declaration as it
was, so declare the copy where you use it. Every rule so declared carries `{ kind: "declared", name, source }`, in
`lawsOf`, in `lawsByStatement` and in every refusal that names it, a refusal by a rule of a level above included. A rule
nothing declares one for carries `{ kind: "derived", name, source }`: a check and a domain by their own names, any
other rule by its shape as grizzle names it (`key Grant(id)`, `Grant(owner) in Owner(id)`), and its source the statement
that states it, as grizzle spells it. One rule takes one entry: two declarations of it that declare two entries are
refused as `MalformedDescription`, and so is `law(...)` of a `mutable`, a `race` or a `generated(type, term)` field,
which states no rule, its term having a value at every row, of a value that
declares none, or of a declaration already given one.

The names are types too. `law(...)`'s copy states its name (`LawNamed<N>`), and `LawNameOf<typeof S>` is every name the
schema's levels declare, at each place above, a listed fragment's and a level below's included. A Db's refusals name
its own rules by them: a declared entry's `name` is one of its schema's `LawNameOf`, so a comparison with a name no
level declares fails to compile, and a derived entry's is any text. `namedLaws(refused)`, from
`@bjornpagen/grizzle/runtime`, lists every rule a refusal names, a refusal by a level above's first, then an `above`
refusal's own where its `own` is `every`. `refusedBy(refused, name)` says what the refusal says of the Db's own rules of
that name, the name one of its schema's: `"broken"` where grizzle decided the write broke one (an `every` refusal's, an
`above` one's own where it judged them, or a `first` refusal of one rule), `"possible"` where it is one of the rules one
object discharges, at least one of which the write broke (a `some` refusal's, or a `first` one's of several), and
`"unnamed"` otherwise. `lawIdOf(schema)(rule)`, from `@bjornpagen/grizzle/compile`, is the `id` `lawsOf` lists beside the
rule a value states, whatever entry it carries; `derivedLaw(rule)` is the rule with the entry grizzle derives.

`lawsOf(schema)`, from `@bjornpagen/grizzle/compile` as `lawsByStatement`, `constraintNamesOf` and `rowEvaluator` are,
lists every rule the schema states, each once, as `{ law, id }`: `law` exactly as an outcome names
it, its entry included, so every rule an outcome over the schema names is one of them, and `id` the one a refusal names it by, a refused
law's own. Name the rules you handle by their ids once, then read a refusal's `laws` by `id`, with no search and no
table of ids of your own. In order, however you declared the schema: each table's primary key, by table
name, level by level; the rules of the schema's statements in canonical order, one for a key, check, containment,
series, family, tree or fold, two containments for a mirrors, none for `mutable`, `race` or a unit; each domain's, by
name, level by level; then each stored field's pattern rule, then each variant field's rule, each level by level, by table name and each table's fields in declared order; then each sealed unit's seal rule,
by unit name. A rule two statements state, such as a key over a table's primary key, is listed once. A pattern every
text matches, such as `"^.*$"` under `"su"`, states no rule: grizzle drops it, and the column is plain text. Neither
does a domain's pattern, whose refusal names the domain, nor a closed relation's, whose rows the schema fixes. A
domain only a login's context field names is the login's, never the schema's: PostgreSQL checks a claim against it where a
statement reads it, and no write is refused by it. Each call compiles the rules, so call it once and keep the list.

`lawsByStatement(schema)` compiles the rules once and gives a lookup: bind it once,
`const lawsOfStatement = lawsByStatement(schema)`, then `lawsOfStatement(statement)` lists the rules that statement
states, each a `{ law, id }` of `lawsOf(schema)`'s list, in its order, so a statement's rule is matched to a refusal's
`laws` by `id`: two containments for a mirrors, a sealed unit's seal rule, none for `mutable`, `race` or an unsealed
unit, and a rule two statements state is each one's. A statement is its canonical form, so
an equal statement built again is the same one, at any level. A lookup compiles nothing, and throws `CompileError` for a
statement no level of the schema states.

A rule's `id` is its one identity: for `rule` an entry of `lawsOf(schema)`, `refused.laws.some((e) => e.id === rule.id)`
says whether a refusal names it, and a handler for each entry of `lawsOf(schema)` handles every refusal that holds
`laws`. An `above` refusal whose `own` is `none` or `unjudged` holds none: it names the laws of the levels above in
`refused.above` alone.
`constraintNamesOf(schema)` compiles the rules once and gives a lookup of the name PostgreSQL holds each check under:
bind it once, `const constraintNameOf = constraintNamesOf(Credits)`, then
`constraintNameOf({ kind: "check", relation: "Grant", name: "WithinGrant" })` is `"within_grant"`, and a row check
declared as `E1_derived` is `"e_1_derived"`. A check over a stored derived relation is its table's CHECK, named as
declared. A check over a live derived relation is held by a trigger on each table its query reads, named from its rule (`__<readable part>_<digest>`), since its own name could be a table's check's. A direct
writer's refusal by the check names it, so take it from grizzle and never spell it. A lookup compiles nothing, and
throws `CompileError` for a rule that is no check of the schema.

`rowEvaluator(schema)` compiles the schema once and gives the host's evaluation of a row: what PostgreSQL computes of
it, by the one evaluator grizzle judges a refused write's rows by. Bind it once,
`const evaluate = rowEvaluator(Accounts)`, a `Result` whose failure is the schema's `CompileError`: every `Result`
grizzle answers, here and in `codecText`, `insertPreview` and `indexesOf`, is Effect's (`effect/Result`), read with
`Result.isSuccess`, `Result.match` or `Effect.fromResult`. A row is admitted
once, `evaluate.admit(Account, row)`, then evaluated as a row of any source of its relation, `evaluate(Account,
admitted)` or `evaluate(select(Account, (a) => Logic.gt(a.units, 3)), admitted)` for a selection. A source is any relation of
the schema, stored, derived or closed, a roster among the closed ones, or a selection of one. The row is typed off the
relation: every field but the generated ones, each its codec's value, so a domain's value is its host's, `toUnits(5)`,
and an instant, the database's or a stored one, the `bigint` it is: an evaluation writes nothing, so a row it judges
holds any instant, and an admitted row's instant is no `Instant`, which only a read delivers.
PostgreSQL reads each value as its column's type and holds it to its domain before anything else, which a mint does
not check, and so does admit: `{ _tag: "ValueRefused", field, fault }`, a field whose value its type's input function
refuses (an integer that is none or past its type's range, a text holding NUL, a date no calendar holds, a numeric past
its typmod), by the codec's fault, the word `codecText` refuses the value by; `{ _tag: "DomainRefused", field }`, a
field a domain refuses, its own or its pattern's; or the `AdmittedRow<S, R>`, which only admit makes, `admitted.row`
the row as stated, a row of `R` in the schema `S`: every evaluator of that schema value evaluates it, and an evaluator of
another schema, one that extends it among them, does not take it. Its domains judged once, an admitted row is evaluated as `{ generated,
checks, selected }`, each item its own `Result`, computed where it is first read and kept on the admitted row, so every
source of the relation over it shares the generated values and verdicts it reads:

- `generated`: each generated field's value, by name, which every row inside its domains has, as a generated field's
  term reads a closed relation only at a key it is proved to hold;
- `checks`: each row check of the relation, by name, `"holds"` or `"breaks"`, as the database judges it, NULL breaking
  it: a table's by its `CHECK ((p) IS TRUE)`, a derived relation's by its rule's violation query, `WHERE (p) IS NOT
  TRUE` over the derived row;
- `selected`: whether the source keeps the row, its predicate true, as `WHERE` reads it; a relation keeps every row,
  being `select(R, TRUE)`.

A closed relation's row is evaluated as any other: its facts are rows of its heading, and a selection of it is a side a
rule reads, by its fields' literals in a containment into it and by any predicate in one between closed relations. It
has no generated field, since `closed.relation` refuses a field grizzle writes, and no check, since the schema refuses a
row check over facts it fixes, so its evaluation is its domains and `selected`: each of `PlanLimits.rows`, admitted and
evaluated as a row of `PlanLimits`, gives no generated value, no verdict, and `selected` true.

An item whose expression the host does not lower or evaluate, such as float arithmetic in a derived relation's check,
is `{ _tag: "Unevaluated", why }`, the other items keeping theirs. Nothing is thrown, and nothing stands in for a value. Each source is read where it is first evaluated,
and once.

`codecText(field)` reads a field descriptor once and gives the one text of each value of its type, a function of the
value alone: bind `const startText = codecText(Node.fields.start)`, then `startText(row.start)` is a `Result` of the
value's text, or the `CodecFault` of a value its type does not admit. Two values have one text exactly when they are
one value: numeric 1.0 and 1.00 are one, as NaN and NaN are, and a float's -0 and +0, equal under PostgreSQL's
equality, are two, `-0` and `0`. A closed id's text
is its handle, its host value, and a set's its handles in its roster's declared order as a JSON array: a code is a
storage detail of one installation, so a text is the same in every installation, and readable in a message. Every other
carrier's is the codec's own, which PostgreSQL's input function reads as the value: an integer's digits, a numeric's
`numeric_out` text, a double's shortest round-trip decimal, `true` or `false`, a date's ISO 8601 text, a text itself.
Key a set or a map of rows by these texts, and never by `String()` of a host value. A bytea field is a type error.

`rowText(query)` reads a query's decoder once and gives the one text of each row it delivers: bind
`const text = rowText(lessons)`, a `Result` whose failure is the `CompileError` of a query no builder can decode (one
rebuilt from its Description), then `text(row)` is a `Result` of the row's text, or the `CodecFault` of a value its type
does not admit. Each column's value is written as `codecText` writes it, a set's handles in declared order as a list, a
bytea value as its SHA-256 digest, and each attachment's children in delivered order; every
piece is framed by its length and every list by its count, with no JSON, so two rows have one text exactly where they
are one row, value for value under each type's equality, attachments member by member. A digest of it keys a found row
by its content ([Records of a query](schema.md#records-of-a-query)).

`insertPreview(schema)` gives the rows `ChangeSet.empty(schema).insertAll(rows)` stores as the first write of an
installation holding no row, closed relations aside, with nothing sent: bind `const preview = insertPreview(BoxOffice)`,
a `Result` whose failure is the schema's `CompileError`, then call `preview(rows)`. `rows` is insertAll's record over
every top-level relation: a preview states every value, and PostgreSQL draws nothing in it. Binding compiles the
schema's law model, the one `rowEvaluator` and `lawsOf` read of the same schema value, and nothing else: each call
compiles, the first time a call writes them, the insert of the families its rows write (the relations it states rows
of, every relation a write of them writes, their families' owners and members, and the clock each instant they stamp by
reference is stamped from), the host half of the compile the write takes, no statement built, kept for every later call
that writes the same families. So a call's compile is the insert of what it previews, whatever else the schema holds.
Each call is the write's own binding of its rows, the one every application of it runs before any SQL, so every count,
index, interval, fold end and copy the write draws, a fresh counted group's whole among them, is the preview's. It is a
`Result` of `PreviewRows<S>`: every writable relation by name, an empty array where the write stores none of it, each
row (`PreviewRow`) every field the relation stores but those PostgreSQL generates and those its insert stamps, a
clock's instant and a place, which no preview knows, each its codec's host value, a closed id its handle, so
`rowEvaluator(schema)` admits and evaluates a row as it is where its relation has neither, its generated fields and
its checks in one place, and a row with a clock or a place once its caller states them; the types refuse one without. A
relation's rows are a set, each once, in no order that means anything. Or it is the refusal the write meets before any
SQL, a tagged value, never thrown:

- `InputRefused`: `failure`, the `EncodingFailure` of a value outside its type or a fact of another shape, or the `MessageBound` or `LiteralBound` of an input past what one statement carries, which
  the write meets as `input`;
- `KeyConflict`: two rows of one relation at one key that differ, `law` the key's, `id` its id and `witness` its
  values, as the write's `refused` names them;
- `OwnerAbsent`: a counted family's member whose owner the call does not insert, which no installation holding no row
  stores, `law` the family's and `id` its id, as `lawsOf` lists them.
- `Uncompiled`: `error`, the `CompileError` the insert of the call's families refuses as it compiles, a relation no
  insert can write, such as an instant no one clock stamps; each call that writes those families meets it.

A law PostgreSQL judges once the statements run, a check, a containment, a rule over a query, refuses no preview: its rows are the rows the write would send, which `rowEvaluator` and
the laws judge. A code is a storage detail of one installation: a preview binds under its rosters' declared order and
gives handles alone, so its rows are the same whatever codes an installation holds
(test/pg/write/preview/preview.test.ts holds them to a fresh installation's and to one migrated past a dropped handle).

**Errors**: `DbLayer.make` and `Db.open` fail with `OpenError` in the Effect's error channel; every call of a member
fails with its `CallError`, by its `_tag`:

| `_tag`          | `retry` | What happened                                                                                                   |
| --------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `input`         | `never` | a parameter, a fact or a window the member's codecs or input boundary refuse, past a bound of its transport included (`reason`) |
| `paramRejected` | `never` | PostgreSQL refused a parameter's value outside its pattern, a `str.bytes` bound included, as it bound it (`param`) |
| `tokenRefused`  | `never` | no token where the role declares a token's context, a token `verify` refuses, or claims that do not decode      |
| `tokenExpired`  | `safe`  | the token expired, before the call or while it streamed                                                         |
| `refused`       | `never` | the schema's laws refused the call, a write's facts or a read's or a write's value cast to a domain (`refused`, `witness`) |
| `outsideWorld`  | `never` | a row the write adds lies outside the written world relation (`relation`)                                       |
| `transient`     | `safe`  | the attempt changed nothing, refused by a concurrent transaction (`reason`)                                     |
| `credentialRefused` | `never` | no session could be had: its connection was not authenticated, either way (`reason`)                       |
| `unavailable`   | `safe`  | no session could be had for now: the network, the server, a released layer, `verify`'s verifier, or the call's deadline passed before anything committed (`reason`) |
| `transport`     | `safe`  | a connection broke before the call's end: a read's, which commits nothing, or a write's whose flight never left the process |
| `stale`         | `never` | the database is not at the Db's snapshot ([Deploying](operations.md#deploying)), or the call's wire names another form, so the call ran nothing (`reason`) |
| `commitUnknown` | `never` | a write's flight, its COMMIT with it, was sent, no answer said its fate (a lost connection, a FATAL, a router's 08006, the call's deadline passed), and settling it proved neither (`message` says what it left): it may have committed |
| `failed`        | `never` | the server refused a statement, or answered rows grizzle cannot read                                            |
| `route`         | `never` | over HTTP, no served member at the path                                                                         |

- **`OpenError`**'s `reason` is what happened, a tagged value, so `Effect.catchReason`, `catchReasons` and
  `unwrapReason` reach it; `stage` follows from the reason, and `message` is a sentence naming it. Every error and
  reason class is exported as a value, the class grizzle builds it with, so a test of your code builds the exact value
  an open fails with, never a cast. Your `password` or `bearer` Effect fails with `CredentialRefused` where its provider refuses the role a credential, or
  `CredentialUnavailable` where its provider could not answer now, and your `verify` with
  `TokenRefused` where its verifier refuses the token, or `VerifierUnavailable` where none could judge it now (the
  verifier's service down or unreachable): `OpenError`'s `retry` is `safe` for that one reason and `never` for every
  other, and over HTTP the call's error is `unavailable`, reason `verifierUnavailable`, retried safely, so an outage of
  your verifier never reads as a refused token.
- **`transient`**: its `reason` is a `{ _tag }` record, as every `CallError`'s reason is: `{ _tag: "Deadlock" }` (40P01), this transaction and a concurrent one each waiting for a lock
  the other held; `LookupMoved`, a concurrent transaction's commit that moved a row the call read to key its locks,
  before it held the lock that row is held under ([READ COMMITTED writes](#read-committed-writes)), carrying the
  `relation`; `PutTargetConflict`, a concurrent transaction's commit at a key a put had deleted, carrying the
  `relation`; or `UnseenOccupant`, a
  concurrent transaction's commit at a key after an insert's snapshot. An insert probes every key
  it writes in the same statement, so an occupant its snapshot holds is a typed refusal by that key's law; only a fact
  committed after the snapshot reaches PostgreSQL's own check of the key, its 23505 or, at a range key, 23P01, which
  is `UnseenOccupant`, carrying the `relation` and the unique or exclusion object, `constraint`. The call run again reads that
  occupant: it answers `unchanged` where the occupant is the fact it inserts, and otherwise is refused by the key's law,
  witnessed by the key it submitted, the outcome of the two writes run one after the other. grizzle never runs a call
  again: running it again is the caller's (a den step runs again past one). Each refusal changed nothing, and a call
  run again starts past the work it met, by a deadline of its own ([Deadlines](#deadlines)).
- **`input`**: the call ran nothing. Its `reason` is a `{ _tag }` record, one of: `wireAbsent`, `bodyUnreadable` or
  `bodyNoJson`, the HTTP door's refusal of a call naming no wire digest, a body it could not read, or one that is no
  JSON text; `{ _tag: "unparsed", kind, at }`, the body or a typed client's input does not parse as the member's wire
  input, the fault's `kind` at its path `at`; `{ _tag: "encoding", place, fault }`, a codec refused a value, `place`
  `{ _tag: "Slot", name }` or `{ _tag: "Fact" }` and `fault` the codec's word, never the value; `{ _tag: "tooLarge",
  bound }`, the input is past a bound of its transport (`InputTooLarge`'s `bound`, below): split it across calls; `{
  _tag: "refused", fault }`, a part of the input is no shape of its own or names no parameter of its program
  (`CallInputRefused`'s `fault`, below); `{ _tag: "pattern", param, refusal }`, a pattern parameter's source the read
  refused, or a pattern column's row's, its `param` the row, `filters[2].pattern` (`PatternRefused`, below), `refusal` `{ kind: "construct", offset, construct }` for a construct outside
  grizzle's grammar at its code-point offset in the source, or `{ kind: "compileSpace" }` for a pattern past
  PostgreSQL's regex compile space.
- **`stale`**: the call ran nothing. Its `reason` is `{ _tag }`, one of: `migrating`, a migration is running or
  stopped part-way, so the same call may pass once it completes and the server runs its snapshot; `migrated`, a
  migration to another snapshot completed, a live read's source among those that saw it, so deploy the server with the
  files generate wrote for it; `wireOther`, the call's wire header names another form of its member than the one
  served, so build the client against the served document again.
- **`commitUnknown`**: a write's flight was sent whole, its COMMIT behind its statements, no answer came that says what
  the server did, and settling it could not prove its fate. The server runs the statements and the COMMIT without
  waiting on the client, so it may commit after the loss reached it: a connection that ended after that write, before a
  statement's refusal or COMMIT's answer came (the transport failed, a FATAL report, or a class 08 report such as
  PlanetScale's proxy's 08006 "no primary available", which a router sends for queries the server may already have run),
  or the call's deadline passed once the flight left ([Deadlines](#deadlines)). Before the call answers, grizzle settles
  such a COMMIT. Each write's flight reads its transaction id right before its COMMIT, and on a session of the same
  login, outside the pool, grizzle ends the flight's backend while it still holds that id (`pg_terminate_backend`,
  awaited), then reads the transaction's status (`pg_xact_status`). It then commits an empty transactional logical
  message under the fixed prefix `grizzle.settle` (`pg_logical_emit_message`), whose own wait for synchronous
  replication proves the write's commit replicated as far as a COMMIT's own answer would. Any logical decoding of the
  database sees that message. A write that committed and is proven replicated answers as committed; one that never
  committed answers `transport` (`unavailable`, `timedOut` once its deadline passed), safe to run again. Only what is
  left is `commitUnknown`, and its `message` says what settling left. It may say the backend has exited, so a read back
  decides. It may say the commit stands on the primary but no standby is proven to hold it. It may say the login may not
  settle it until a named grant is made, or that no session could settle it within the login's transaction_timeout. In
  the last two cases the old backend may still commit, so wait, then read back. Settling adds at most one
  transaction_timeout to the call, and only on this path. A refusal that came first is the call's answer, since it
  rolled the write back. A write whose socket failed before its flight's last byte left the process is `transport`
  instead: COMMIT never reached the server.
- **`credentialRefused`**: no session could be had, and the same call meets the same refusal until the connection's
  configuration changes, so it is never to retry. Its `reason` is `{ _tag }`, one of:
  - `providerRefused`: your `password` or `bearer` Effect refused the role a credential (`CredentialRefused`), so none
    was offered;
  - `passwordRefused`: the server refused the password, SQLSTATE 28P01;
  - `loginRefused`: the server refused the login with any other SQLSTATE of class 28, 28000 among them: no
    `pg_hba.conf` entry admits it, or its role does not exist or may not log in;
  - `tlsUnverified`: TLS did not come up verified: the server's certificate does not chain to `ca` or does not name
    the host, the handshake failed with a code no system error has, or the server does not meet grizzle's TLS policy
    (TLS 1.3, the key exchange X25519MLKEM768, the ciphersuites TLS_AES_256_GCM_SHA384 and
    TLS_CHACHA20_POLY1305_SHA256, the ALPN protocol `postgresql`), the refusal naming what it lacks;
  - `driverRefused`: pg ended the startup itself, with no SQLSTATE and no code: a SCRAM exchange whose server proof
    does not verify, a mechanism it does not support, a server that asks a password of a role given none; a bearer token the server refused (its error as the
    server sent it), a server that offered no OAUTHBEARER, or a token that is no b64token; or the
    server asked for a password over its Unix socket or a WebSocket, where grizzle sends none (`PasswordAsked`).
- **`unavailable`**: no session could be had for now, for a cause that may pass. Its `reason` is `{ _tag }`, a cause
  of a closed set read off the server's SQLSTATE, the socket's code, or the state of grizzle's own layer, live source
  or verifier, never off a message:
  - `connectionRefused`: nothing accepted the connection at its address, ECONNREFUSED or ENOENT (a Unix socket's file
    that is not there);
  - `hostUnreachable`: no route reaches the host, EHOSTUNREACH, ENETUNREACH, EHOSTDOWN or ENETDOWN;
  - `hostUnresolved`: the host's name did not resolve, ENOTFOUND or EAI_AGAIN;
  - `timedOut`: the operating system gave up on the connection, ETIMEDOUT; or the call's deadline passed
    ([Deadlines](#deadlines)) before a session was had (`AcquireTimedOut`, at its `stage`: `lease`, waiting for a
    permit of its pool; `cooling`, waiting to ask again after its login's role was full; `connect`, the connection,
    its TLS and its startup; `seal`, the session's first read or its probe), or before a flight that sends no write's
    COMMIT was answered (`FlightTimedOut`): a read's, which commits nothing, or a write's before its flight was sent.
    Nothing committed, and the session was destroyed;
  - `connectionClosed`: the connection closed before the session was ready, with no ErrorResponse
    (`ConnectionClosed`), ECONNRESET, EPIPE or ECONNABORTED, a TLS handshake's among them, or a WebSocket's connection
    failed, closed or sent a text message (`WebSocketFailed`);
  - `serverDown`: 57P01 (admin_shutdown), 57P02 (crash_shutdown), 57P03 (cannot_connect_now: starting, recovering
    or stopping) or 08006 (connection_failure: a router in front of the server reaching none now, as PlanetScale's
    proxy answers "no primary available" during a failover) or 25006 (read_only_sql_transaction: a write on a node a
    failover left read-only, or a standby; the session is retired, so the next call opens one to the writer, and the
    write committed nothing);
  - `tooManyConnections`: 53300 for every slot taken, the server's `max_connections`, its reserved slots or a
    database's connection limit. The login's own `connections` reached (PostgreSQL's `too many connections for role`)
    is no refusal: the pool asks again until a session of the login frees, and the call waits as long as you let it
    ([Login connection limits](operations.md#login-connection-limits));
  - `providerUnavailable`: your `password` or `bearer` Effect's provider could not answer now (`CredentialUnavailable`),
    so nothing was sent;
  - `layerReleased`: the `DbLayer` the Db was opened under, a live read's among them, or the `LiveSource` layer a live
    read registered on, was released: releasing a `DbLayer` ends every live read of its Dbs;
  - `verifierUnavailable`: the layer's `verify` could not judge the call's token now (`VerifierUnavailable`), its
    verifier's service down or unreachable: no token was refused, and the same call may pass once it answers;
  - `sessionLost`: a session of a live read's source, its listener's or its leader's, was lost with no report of the
    server's (one the server ended with a report reads by its SQLSTATE, 57P01 as `serverDown`), its connection having
    ended; pg's own refusal of a query on a connection still standing is `failed`, never a lost session;
  - `slotInvalidated`: the installation's replication slot was invalidated: its live leader makes it again;
  - `leaderFailed`: the live leader's replication stream was ended by the server; a cause every candidacy meets again,
    an answer, a message or a secret it cannot read, a statement past a bound, is `failed`, as at a live read's
    listener.

  A refusal with any other SQLSTATE, wherever the server reports it (a connection's startup, a read's or a write's
  statement, a live source's or its leader's), such as 3D000 for a database that does not exist, 42501 for a privilege
  the role lacks or 55000 for a setting, and a socket's failure with any other code, such as EACCES, is `failed`: no
  name says it passes, so it is never retried.
- **`credentialRefused`**, **`unavailable`** and **`transport`** change nothing. Waiting for a session ends at the
  call's deadline, `unavailable`, `timedOut`, or at its interruption. A server that reaches ReadyForQuery without a cancellation key
  (`NoCancelKey`) is `failed`: every attempt meets it.
- **The server's report** is in the `message` of every call PostgreSQL's refusal ends, `SQLSTATE <code>: <message>`, its
  message exactly as the server gave it. The server writes in the language of `lc_messages`, the database owner's
  setting; grizzle classifies a refusal by its SQLSTATE and the fields it names, never its words. A message can quote
  the values a statement was given, though never a value outside the role's view, so what you log is your choice:
  grizzle logs nothing.

<details>
<summary>Every error reason</summary>

**`OpenError`**, by stage:

| Stage        | Reason                                                                                                                                                                                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config`     | `DbConfigRefused`; `ConnectionEnvironmentRefused`, a process environment that sets `PGREPLICATION`; `ServedLoginRefused`, a `DbLayer` handed the served file of another login; `LiveSourceMissing`, a `DbLayer` of a login that serves a read where no `LiveSource.layer` of its installation is provided                                                                                                                                                                                                                |
| `role`       | `RoleOutsideLayers`                                                                                                                                                                                                                                                                                                 |
| `token`      | `TokenMalformed`, a token that is no token68 (a JWT is one), refused before `verify` runs; `TokenUnmatched`, a token where the role declares no token's context or none where it declares one, refused before `verify` runs; `TokenRefused`, `verify`'s refusal or throw (the throw is its `cause`); `VerifierUnavailable`, `verify` unable to judge the token now, the one reason whose `retry` is `safe`; `PayloadRefused`, a verified payload that is no object, whatever contexts the role reads; `ClaimRefused`, a payload that does not decode through the role's contexts; `ExpiryRefused`, an `exp` that is no number of seconds since the epoch whose milliseconds are finite |
| `schema`     | `CompileError`; `AttestationRefused`, attested facts that are not one fact of each of the role's attested contexts, each decoding through its context |

`Db.open` contacts nothing, so a connection that can't be had is the first call's failure, never the open's.

**`RecordsUnserved`** is thrown by `recordedOf(served, stem)` where the login's served file carries no records of `stem`
(`login`, `stem`): none of its programs reads or writes their relations, or `grizzle generate` has not written the file
since they joined them.

A call's `CallError` is read from the reason that failed it, each reason a class of grizzle's own
(adapter/live/call-error.ts), and a member's `explain`, `explainAnalyze` and `measure` fail with the `CallError` its `once` would:

| Reason                                                                                                                                                                       | `_tag`          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| the server's `ServerError`, `BeginRefused` and `RollbackRefused` (its refusal of a statement, of a transaction's BEGIN or of its ROLLBACK) and `StartupRefused`, each read by its SQLSTATE alike: class 28 `credentialRefused`, a code `unavailable` names (57P01, 57P02, 57P03, 08006, 53300) `unavailable`, any other, 53200 and 54001 among them, `failed`; `SocketFailed` of a code `unavailable` names none of; `StatementTooLarge`, below; `UnreadableAnswer`, rows grizzle cannot read or its compiled proof says the query cannot deliver; `CompileError`; `DriverFailure`, pg's refusal of a query on a connection still standing; `AdviceUnloaded`, a session that does not load `pg_plan_advice` ([Install](../README.md#install)) | `failed`        |
| `CredentialRefused`; a server's report of SQLSTATE class 28; `TlsRefused`; `DriverRefused`; `PasswordAsked`, a password asked over a Unix socket or a WebSocket; `BearerUnoffered`, `BearerChannelUnverified`, `BearerMalformed` and `BearerRefused`, an OAUTHBEARER startup the server did not offer, over a channel it did not verify, with a token that is no b64token, or refused | `credentialRefused` |
| `CredentialUnavailable`; a server's report of a code `unavailable` names; `SocketFailed` of a code it names, a socket that failed under the TLS handshake among them; `ConnectionClosed`; `WebSocketFailed`; `LayerReleased`, a layer whose scope has closed; `AcquireTimedOut`, the call's deadline passed before a session was had, and `FlightTimedOut`, before a flight that sends no write's COMMIT was answered, each `timedOut` | `unavailable`   |
| `NoCancelKey`                                                                                                                                                                 | `failed`        |
| `ConnectionLost`, a read's `CommitLost`                                                                                                                                      | `transport`     |
| `EncodingFailure`; `InputTooLarge`, below; `CallInputRefused`, below; `PatternRefused`, below                                                                                      | `input`         |
| `ParamRejected`, a parameter's value outside its pattern, its `param` the `CallError`'s                                                                                      | `paramRejected` |
| `InvariantRejected`, a write the schema's laws refused, its `refused` and `witness` the `CallError`'s; `LawRejected`, the laws a domain's or a pattern's domain discharges, which refused a value a statement cast to it; `InputRejected`, below                                 | `refused`       |
| `OutsideWorld`, a fact a write adds outside the written world relation, its `relation` the `CallError`'s | `outsideWorld` |
| `TransientFailure`, its reason the `CallError`'s `reason`                                                                                                                    | `transient`     |
| `StaleSnapshot`: `Migrating`, `Migrated` or `Behind` ([Deploying](operations.md#deploying))                                                                                                       | `stale`         |
| `CommitUnknown`, a write's COMMIT sent and never answered (its `CommitLost`, `lost` or `timedOut`): the change may have committed                                          | `commitUnknown` |
| a live read's source, or `LeaderFailed`, its leader's candidacy failed, by its reason: `ListenerLost`, its listener's session lost, `sessionLost`; `SourceInvalidated`, its replication slot invalidated, `slotInvalidated`; `SourceClosed`, its layer released, `layerReleased`; its leader's `ReplicationEnded`, `leaderFailed`, and `CommitLost` or `ReplicationSilent`, `sessionLost`; its leader's `ServerError`, `BatchRefused`, `BeginRefused`, `CommitRefused` and `RollbackRefused` by their SQLSTATE | `unavailable`, or by the SQLSTATE |
| a live read's source: `UnreadableAnswer`, `DriverFailure`, `SecretUnreadable`, `InputTooLarge`, `StatementTooLarge`, and its leader's `LeaderDied`, `MessageUnreadable`, `ChangesUnroutable` and `SenderTimeoutUnreadable`, causes every candidacy meets again; `Unsourced`, a layer whose login's served file holds no live source | `failed` |
| a live read's `SourceMigrated`, a migration of the installation                                                                                                              | `stale`         |
| a live read's `TokenExpired`, its token's expiry while it streamed                                                                                                           | `tokenExpired`  |
| the HTTP door's: `RouteUnserved`, `route`; `TokenUnreadable` and `TokenAbsent`, `tokenRefused`; `BodyUnreadable`, `BodyNoJson` and `InputUnparsed`, `input`; `WireAbsent`, a wire header naming no digest, `input`, and `WireOther`, one naming another form of the member, `stale` | as listed       |
| an `OpenError` of a call that opened its own Db, over HTTP: `VerifierUnavailable` `unavailable`, its reason `verifierUnavailable`; every other token reason `tokenRefused`; a role no layer serves `route`; the rest `failed` | as listed       |

**`InputRejected`** is a ChangeSet member's `explain` of a call whose `once` would be `refused` before any SQL, by two
rows one stratum adds at one key, or a nested row's generated field with no value: its `refused` and `witness` are
that refusal's.

**`InputTooLarge`** is found on the host before the call's flight is sent. Its `bound`, which never counts rows:

- `message`: one statement's Bind message is longer than PostgreSQL reads (1,073,741,822 bytes,
  `PQ_LARGE_MESSAGE_LIMIT`), with the statement and its length. Split the input across calls. Every statement of a
  call is one execution over every fact of the call; the largest real call, pantry's QTI publish at 161.8 MB, is about
  6 times under it.
- `literal`: one column of a relation input is a binary array longer than the message limit, with the input and its
  column. Split the input across calls.
- `input`: a ChangeSet member's arrays, or one row of a nested write, would make a Bind message past that limit, with
  the input and the least length its statement would take. It is counted from your values' lengths before any of
  their bytes is read or copied. Split the input across calls.
- `flight`: the call's flight, every byte the driver writes for it in its one write, is longer than one write over
  TLS carries (1,908,342,784 bytes), with its length. Nothing was sent, so nothing ran. Split the input across calls.

**`StatementTooLarge`**: a statement's Parse message, its text with its name and fields, is longer than PostgreSQL
reads (1,073,741,822 bytes), with its length and the limit. Its text sizes it, never your input, so it reads as
`failed`, not `input`. Nothing was sent, so nothing ran.

**`CompileError`**'s reason holds where it refused, `at`, and:

| Reason                                          | Details                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Refused`                                       | the `refusal`, a rule the type errors name too, in their words                                           |
| `MalformedDescription`                          | the rule `what` your schema or program breaks                                                            |
| `MalformedArtifact`                             | what grizzle reads back (the snapshot, a migration folder or its meta.json, the ledger's rows) malformed at the path `at` |
| `ArtifactFormat`                                | a committed snapshot, a migration's `meta.json` or a served file, `artifact`, of another format than this grizzle's, `expected`: `recorded`, what its `format` member holds, `{ kind: "none" }` or `{ kind: "recorded", text }` |
| `UnsupportedOperation`, `UnsupportedLawFamily`  | a `capability` grizzle lacks, by its `kind`, with the facts it names ([Limits](limits.md#limits)) |
| `ResourceBound`                                 | its `bound`                                                                                              |
| `OutsideRole`                                   | the `role` and the `access` it doesn't hold                                                              |
| `DuplicateIdentity`                             | the `earlier` declaration                                                                                |
| `IdentifierCollision`                           | the `other` declaration and the `identifier` both convert to                                             |
| `IdentifierTooLong`                             | the `declaration` whose `identifier`, a name's conversion or a login's or role's role, takes `bytes` past PostgreSQL's `limit` |
| `DecodedColumnTooLong`                        | the `relation`'s closed-id `field` whose `conversion` takes `bytes` past `limit`, PostgreSQL's 63 less `_name`, so its decoded column `<field>_name` would not fit |
| `DigestCollision`                               | two objects, `display` and `otherDisplay`, whose hashed names share the stem and digest of `identifier`; renaming a declaration either is built from gives it another |
| `UnrepresentableKey`                            | every key the compile met whose entry no index holds, in `keys`, each with its `fault`                   |
| `PartialOperation`                              | an `operation` whose `precondition` on `operand` nothing proves, and the `guard` to write                |
| `RecursionRefused`, `DerivedRefused`            | their `cause`                                                                                            |
| `ForeignLevel`                                  | a rule over `over` (a schema or a role) reading a query written over `written`, none of `over`'s levels  |
| `CrossInstallation`                             | the key `installation` of the installation whose login, role, workload or program is over a level of another installation's root value, and the `read`: that installation's key, `installation`, and the construct `by` |
| `RootsApart`                                    | a value over a level of the root `reader` reading a level of another root, `read`, of another name or of the same name and other content, by `by` |
| `BodyReach`                                     | the body of the declared function `fn` reaching past its own text, `reached`: a `schema` it qualifies a name by, or SQL it runs that its text does not state, by the spelling `by` |
| `RoleRefused`, `LoginRefused`, `ContextRefused` | the `rule` broken                                                                                        |
| `ScopeRefused`                                  | the `role` whose scope breaks the `rule`: `owner` (`why`), `noUnit`, `unit` or `unitType` |
| `GeneratedRefused`                              | the generated `field` of a `relation` and the `rule` it breaks                                           |
| `FoldOverProjection`                            | the match's `source` and the `key` it must bind for an aggregate to read each row once                   |
| `QueriedOwnerAppend`                            | an insert or put (`op`), at `at`, of the owner of `family` (`{ owner, count }`) from a query beside an append of `member` to that family |
| `CascadedCopyAppend`                            | a write (`op`) of `member` of its `family` (`{ owner, count }`) whose `copy` reads the owner's `through`, which the owner copies from `changed`, a relation the same stratum puts from a query, whose rows grizzle never sees |
| `StaleDerivedRead`                              | a write (`op`) of `member` changing a stored row's column (`changed`: `relation`, `column`, and `by`: `put`, `owner` or `member`), which the cascade carries into `copies`, read by `reader` (`{ kind, family, relation, column }`: a fold, a predecessor, a last or a tree's copy), which grizzle cannot refill for `cause`: `{ kind: "query" }`, a put from a query; `{ kind: "queryCascade", relation }`, a put from a query whose cascade reaches rows of `relation` a refill rewrites, `reader` being that refill's value; `{ kind: "cycle", refills }`, refills reaching a family they refill again; `{ kind: "immutable", relation }`, a refill of a closed owner's family or a closed relation's rows; `{ kind: "tree", tree }`, a refill of the values of the tree `tree` (`{ owner, count }`), which grizzle draws only when a node is written; `{ kind: "chained", refill }`, a refill of a value that reads what the refill of the family `refill` (`{ owner, count }`) itself changes; or `{ kind: "edit", family }`, a refill of a value of `family` (`{ owner, count }`) that a family member's own put, delete or append reaches beyond the two values such a write refills |
| `UnfillableField`                               | the `relation`'s `field`, the `law` filling it, the `source` column it reads along `axis` of its `family`, and why that column is filled `later` |
| `UnwritableRelation`                            | the `relation` no write fills, and its `cause`                                                           |
| `BorrowRefused`                                 | `refused`, every change member with sites no borrow proves, in login, role and member order: each its `member` (`login`, `role`, `member`) and its `faults`, each with its `statement`, `relation` and `kind` ([READ COMMITTED writes](#read-committed-writes)) |
| `LockOrderCycle`                                | the `cycle` of edges between locks the installation's borrows need in order, each with the member that needs it |
| `UnrankedLock`                                  | the `lock` a ChangeSet compiled outside generate borrows that the installation's lock order does not rank |
| `ReadBackCrossesStatements`                     | the read-back `read`, `delta` (`relation`, `side`), a side of a table's delta no one statement makes whole, and the `crossing`: `{ kind: "several", makers }`, the statements that each make rows of it, or `{ kind: "netted", maker, against }`, the one that makes it and those that make the side it nets against; each maker `{ kind: "action", stratum, action }` or `{ kind: "family", stratum }` |
| `UnorderableStratum`                            | the `cycle` of a stratum's writes (`{ relation, op }`: an insert, put or delete, or a family's insert, update or delete of its members' rows or count of its owners), each of which immediate keys order before the next and the last before the first, so no order of the stratum's statements keeps them all |
| `UnstatedKey`                                   | a put or delete (`op`) of a `relation` whose `key` (`{ kind, fields }`: its primary key, or, of a put alone, a declared one it compares) holds fields grizzle writes (`unstated`) |
| `UndeclaredDrop`                                | the name a migration would drop, which no `--drop` or `--rename` declares                                |
| `Misdeclared`                                   | a `--drop` or `--rename` the previous snapshot and the target do not bear out, by its `kind`: `dropUnheld`, `dropKept`, `renameUnheld`, `renameUndeclared`, `renameAcross`, `renamedTwice`, `renamedOnto` or `writesUndeclared`, with the names it speaks of |
| `CrossingRecreates`                             | the installed `object` (`schema`, `table`, `sequence`, `view` or `role`) and its `name`, which the crossing to installation keys would drop and create where PostgreSQL renames it in place |
| `LevelRefused`                                  | the `statement`, stated at `level`, that reaches `relation` of the level `below` under it by the rule `reach`: `decides`, `changing` or `terms` |
| `FragmentRefused`                               | the `statement` of a schema listing the `fragment` that decides how the fragment's `relation` is written |
| `InstantRefused`, `PlaceRefused`                | the instant or place `field` of `relation` and the `rule` it breaks, as the schema declares it or as a ChangeSet writes it |
| `UninstalledDomain`                             | the `domain` a statement casts to that its installation installs none of: `{ kind: "domain", domain }`, `{ kind: "param", param, pattern }` or `{ kind: "text", pattern }` |
| `UninstalledFunction`                           | the library function `fn` a statement calls that its installation installs none of |
| `UninstalledIndex`                              | the `request` on `relation` a statement reads through that no index its installation holds serves, and `why`: `{ kind: "unindexed" }`, `{ kind: "unheld" }`, or `{ kind: "refused", refusal }`, the reason its table refuses it |
| `MissingDiscriminant`                           | the union's `discriminant` fault: `{ kind: "unbound" }`, no shared field bound to a literal in every head, or `{ kind: "alike", fields }`, shared literal fields alike between arms of different headings |
| `AttachedParentUnbound`                         | the `attachment` whose child reads none of its `parent`'s columns |
| `AttachedPage`                                  | the parent `variable` that correlates a page over a query an attachment reads to its parent |
| `DescribedHeadingMismatch`                      | a member query's `mismatch` with its relation's heading, by its `kind`: an `attachment` on its result, several `headings`, other `fields` than the `expected` ones, or a column's `type` |
| `DomainLiteral`                                 | a literal of `type` that its regex refinement or its domain (`by`) refuses |

**`EncodingFailure`**'s reason is its codec's fault word, never the value, the word of the exact parse that refused it:
`numericScale` for a `Numeric` past its field's scale and `float4Inexact` for a `number` no binary32 value is among them;
its `place` is the `Slot` the value fills, by `name`, or a whole `Fact`. **`CallInputRefused`**'s `fault`, by its `kind`, names what
of a call's input it refuses: `envelope`, no record of exactly `params` and `facts` (and a paged member's `window`);
`params`, params that are no record; `undeclared`, with `program` and `parameter`, a key of the params that names none of the member's
parameters, `assignByGradeBypassingGate declares no parameter titles`, so a parameter misspelled, or one another
member takes, is refused as itself and never binds nothing; `facts`, facts given to a member that takes none;
`window`, a paged member's window that is no record of exactly an anchor and a size; `size`, a window's size that is
no safe integer of at least 1; `anchor`, an anchor that is no start, end, or after or before with one key value per
column of the page's order, each its column's. **`PatternRefused`** is a read's pattern parameter
([Pattern parameters](reads-and-writes.md#pattern-parameters)), or a row of a relation parameter's pattern column, whose
source the read refused where the call's parameters are read, before any SQL: `param` the parameter, or the first
refused row's column, `filters[2].pattern`, `source` the call's text, `flags` the flags the read reads it under,
and `refusal` why, `{ kind: "diagnostic", diagnostic }`, a construct outside grizzle's grammar (its `reason`,
`offset`, `construct` and `message`), or `{ kind: "compileSpace", measure }`, a pattern past PostgreSQL's regex compile
space. No source PostgreSQL could refuse reaches the server, so no read meets 2201B. A source that is no string is
`EncodingFailure` `textType`, and one left out `nullValue`, as a text parameter's are.

</details>

## Transactions and concurrency

- **Every transaction grizzle opens names its level, and none is SERIALIZABLE.** A write runs READ COMMITTED read
  write, under the unit borrows generate proves it needs ([READ COMMITTED writes](#read-committed-writes)); a read runs
  READ COMMITTED READ ONLY, one statement ([Reading](reads-and-writes.md#reading)); the drift check runs REPEATABLE
  READ and rolls back. A migration file runs READ COMMITTED under the ledger's ACCESS EXCLUSIVE lock, and a statement
  grizzle sends outside a transaction, a `-- grizzle: no-transaction` file's among them, runs READ COMMITTED, since
  every session of the migration identity starts with READ COMMITTED as its default. grizzle sets no database default:
  a foreign session starts at the server's.
- **Every write is proved before it is served.** `grizzle generate` reads every statement each ChangeSet of every
  login's workload can send and proves each site it reads, writes or checks by the borrow rules; a ChangeSet with a
  site no borrow proves is refused, `BorrowRefused`, naming each fault and its fix ([READ COMMITTED
  writes](#read-committed-writes)).
- **One call, one transaction, one round trip.** A call sends BEGIN, its statements and its end in one pipelined
  flight, each statement once, over every fact of the call, a write's COMMIT among them, so the server runs the whole
  transaction without waiting on the client and holds its locks for its own time alone, however busy the client is. A
  refused statement aborts the transaction, so the COMMIT behind it rolls it back; a connection lost once the flight
  left, before a refusal or COMMIT's answer came, is `commitUnknown`; a write that continues stored values (a family edit of a group already
  stored, or a refill of a value a change leaves stale) reads them inside its own statements. There are no interactive transactions: a read that decides a write is a query inside the ChangeSet, and reads that
  must agree are one query with nested results.
- **No retries.** A refusal from outside the call's inputs is a `transient` `CallError` (a migration's is `stale`)
  and changes nothing: a deadlock (40P01), a concurrent transaction's commit that moved a row the call read to key its
  locks before it held them (`LookupMoved`), which the call run again reads under its lock, one at a key a put had
  deleted (`PutTargetConflict`), or one at a key after an insert's snapshot (`UnseenOccupant`), which the call run again
  reads as a repeat or as the key's refusal. Running the call again is the caller's.
- **Deadlines, yours.** Every call runs by the deadline its caller states ([Deadlines](#deadlines)), and grizzle
  states no bound of its own: no `statement_timeout`, `lock_timeout` or connect timeout of grizzle's. Interrupting the
  Effect cancels a call too: a call interrupted while its statements run sends a
  CancelRequest, then waits on its own connection for the server to end the statement. PostgreSQL ignores a
  CancelRequest that reaches the backend before it has read the statement, so each time the server answers another
  statement of the call while it has not ended, the call sends another; a statement a CancelRequest missed runs to its
  own end, whose answer sends the next. The interruption ends only once the server has stopped the statement: its
  locks and snapshot are released, a write's COMMIT has run or never will, and a read after the interruption sees the
  outcome. The session is never used again. A write's COMMIT rides its flight, so a write interrupted while its statements run may still commit: the server may run COMMIT before it reads the CancelRequest. A CancelRequest that cannot reach the server (refused, reset or timed out,
  as the operating system reports it) counts it unreachable: the call destroys the connection and ends, and what the
  server then runs of the statement is unknown. A server that goes silent without the operating system noticing ends
  the call at its deadline. Treat an interrupted write like `commitUnknown`: it may have committed.

### Deadlines

A server that accepts a connection and never answers it, a failover's proxy that holds a connection, or a half-open
connection whose answers never come would hold a call for good; so every served call runs by a deadline its caller
states, which its types require:

- **`Sla.parse(duration)`** reads your bound on one call, once, at your boundary: strictly positive, finite and at most
  2,147,483,647 ms, the longest delay a Node timer keeps (`SlaRefused` otherwise). grizzle states none of its own.
- **`Deadline.provide(sla)`** discharges `CallDeadline`, which every `once`, a write's `watch`, a fitted call's `run`,
  `explain`, `explainAnalyze` and `measure` require: the call's deadline is `sla` after the moment the Effect runs, each
  time it runs, on Effect's monotonic clock, so a request handler provides it per request and every call of the
  request, in helpers or fibers it forks, shares the one deadline. `Deadline.provideStream(sla)` does the same for a
  Stream. There is no `Layer` of it, so a deadline is never built once for a process.
- **`Deadline.within(sla)`** narrows the deadline of a part of a call to `sla` from now, where that is earlier: never
  wider.
- **`Deadline.perRead(sla)`** discharges `ReadSla`, which a read's `watch` requires: a live read runs until its
  consumer stops it, so each read it runs, its first and each a change wakes, is bound by `sla` from its start.

One deadline bounds every wait of a call: the pool's permit, its cooling after the login's role was full, the
connection, its TLS, its startup and its seal, and every flight's answers, the ReadyForQuery after the last and a
write's COMMIT's among them, one timer each, which destroys the session where the deadline passes, so every wait on
it ends at once and its permit comes back. Where it passes:

- before a session was had, `unavailable`, `timedOut` (`AcquireTimedOut`, at its `stage`), nothing sent;
- before a write's flight was sent, or in a read, which commits nothing, `unavailable`, `timedOut` (`FlightTimedOut`),
  nothing committed: safe to run again;
- once a write's flight, its COMMIT with it, was sent and before a refusal or COMMIT's answer, the COMMIT settled
  (see `commitUnknown`): committed, the write's answer; never committed, `unavailable`, `timedOut`, safe to run again;
  else `commitUnknown`, so read back before running it again.

`httpHandler`'s `sla` bounds every request it serves: each call, and each read of a live read's watch.

### READ COMMITTED writes

Every write runs READ COMMITTED and behaves as if every call ran alone, one after another, in the order they
committed. What makes it so is the unit ([Units](schema.md#units)): a ChangeSet that writes a unit's rows holds their key
exclusively, from before its first read until it commits, and one that reads them and writes none holds the key
shared, so a read inside a unit the call holds sees every earlier holder's commit and no concurrent writer. A real
conflict outside every unit is a key's law, refused by the unique check that decides it. Nothing is retried.

**What generate proves.** generate reads every statement each ChangeSet of every login's workload can send, in every
variant, its read-backs and foreign key checks included, against what every role of every login may do to each
relation. Each site takes a borrow, needs none, or is a fault:

- **A write.** An update or a delete is admitted only inside a unit: the statement reads the rows it changes at the
  unit's whole key, bound to the call, so the call borrows the unit exclusively there; `mutable(R)` is admitted only
  where R's key leads with a unit's heading. An insert into a unit's relation borrows the unit exclusively at the key it
  binds. A family member outside every unit is written under its owner's unit at its group: every write of a member
  there writes its owner there, exclusively. A write of a relation a series is declared over borrows the series' one
  lock exclusively, at no key, from before its first statement ([The series](schema.md#the-series)). Where a served
  member reads a group of a relation's rows, the rows whose foreign key references one row, every served write of the
  relation borrows that row's place exclusively at the group of each row it makes or changes: the referenced row's
  declared unit, or else its derived unit at the referenced key ([Units](schema.md#units)). Any other insert outside
  every unit is an append to a relation no role updates or deletes, arbitrated at a whole declared key, which PostgreSQL's unique check decides, or at a primary key
  holding a range by its exclusion constraint, whose 23P01 at a row another call committed after the statement's
  snapshot is `UnseenOccupant`, which the call run again reads.
- **A read.** A read of a unit's rows at the unit's whole key is held, whatever its shape, negated, counted or grouped:
  the key bound to the call's parameters, input or context, or to the fields of a row a point lookup finds at a whole
  declared key, the call borrowing the unit shared there. No rule, a read's or a law's, borrows a sealed unit shared at
  a key the call's borrow statement looks up in a row that a containment the schema states carries into a relation of
  the unit there: that row is another call's, committed, so the unit's founding there committed before the call
  began, every row at once, none changing after, and no founding there races the call. A key the call holds by its own
  values, a parameter, an input or a context, proves no founding and is borrowed. A read of a family's members at its group is held under the
  owner's unit shared there. A read of a relation a series is declared over, by a call that writes it, is held by the
  series' lock, whatever its shape; a call that only reads it takes no lock, its read judged as any below. A read of a
  group of a relation's rows, positive, negated or counted, borrows the group's place shared there, where every write
  of the relation is a ChangeSet's, which borrows that place exclusively. Outside every unit, a read is sealed where it reads a
  relation no role writes, an arbitration, the row an arbitration fixed, or the one row a declared containment carries
  from the row another read of its statement finds; a positive read at a whole declared key of a relation every role
  only inserts into is an immutable fact, gated: every row the write writes is joined with each such fact its
  statement reads, so a call that finds nothing writes nothing, and a write after a statement that read one is joined
  with a row its call wrote, which a row it holds under a unit or a series is not, since that row may have been
  committed before the call. Any other read of rows another call can write, and any read of the absence or a count of
  a relation a role inserts outside every unit, series and group, is a fault; where such a read binds a group of a relation that roles
  write by direct SQL, which borrows no lock where a ChangeSet's write of the group would, the fault is those roles',
  `direct`. A stored derived relation is one every role only inserts into exactly where its upkeep only
  inserts: its unit sealed, or its definition monotone, negating and folding nothing a write can change, over closed
  relations, so no served write withdraws a fact of it ([Derived tables](schema.md#derived-tables)).
- **A law a trigger holds.** A rule over a query is judged at COMMIT. Of each way a write can break it, every row it
  reads beside the written one is one no role's write can make true, or a row of a unit the write borrows exclusively
  at the key the rule ties to the written row, which every other write of it borrows too, so the judge sees every such
  write that committed before and none commits until the call ends. A write of a sealed unit's rows, an insert of a
  base fact or of a relation a law reads through its copy, is its founding there: a way to break the rule that also
  needs a row of a relation a containment the schema states carries into a relation of the unit at the founded key
  needs no borrow of the founding: another call's row of it there follows the founding, by an immediate foreign key,
  which passes only once the founding has committed, at the end of its statement, before its own judge runs, or, for a
  containment checked at COMMIT, which a judge may precede, by that call's shared borrow of the unit at the key, which
  every served write of the contained relation takes. A way that needs no such row is held as any other.
- **A foreign key check.** PostgreSQL's own, by row locks on both sides: the check finds its row and holds it, or
  refuses the call. A check of a unit's row some role updates or deletes is held where the referencing row sits in
  that unit and its key references the unit's key, which the write borrows.

Every call takes all its locks in one statement before its first read, in one order generate gives every unit, derived
unit and series of the installation, so two calls never wait on each other in a cycle; the locks the commit's law judge takes
come after them, so an installation whose borrows need an order that cycles, a lock one ChangeSet takes before its
judge's and another at its judge, is refused, `LockOrderCycle`, naming each edge and the ChangeSet that needs it: hold
one of the keys under another unit. That statement reads every key at its own snapshot, before its locks, so where a
key is a column of a row held under a lock, which a concurrent call may move until this one holds that lock, the call
reads it again once every lock is held, in a statement sent in the same flight, and is refused `transient`,
`LookupMoved`, where it now keys a lock the call does not hold; the call run again reads it under the lock, and a call
no commit raced is never so refused. A ChangeSet compiled outside generate (a test's) whose lock the order does not rank is refused,
`UnrankedLock`: serve it from a workload of the login and run `grizzle generate`.

**Reading a refusal.** `BorrowRefused` names every ChangeSet generate refuses, in one refusal, each by its login, role and
name, and each of its faults by the statement it sits in, by its place among the statements a call sends, and the relation it reads, writes or checks:

| Fault              | What fails                                                                                                   | Fix                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `update`, `delete` | an update or a delete of a relation outside every unit, whose rows no lock holds                              | declare the unit the relation's key leads with, which `mutable` needs, and bind its key |
| `key`              | a read or write of a unit's rows that binds no key of it, the unit's fields it leaves unbound                | bind them to the call's parameters, input or context, or, where it binds other fields, declare that those determine them: a key over those fields of an insert-only relation that holds them, the relation itself or one a chain of its declared containments reaches |
| `borrow`           | a read of rows another call can write, outside every unit, series and group, at no whole key of an immutable fact | read it inside a unit the call borrows, or at a whole declared key of an insert-only relation |
| `direct`           | a read of rows at a group, outside every unit, that the roles it names write by direct SQL, which borrows no lock | write the relation in those roles through a ChangeSet, whose writes borrow the group's lock |
| `absence`          | a negated or counted read of a relation a role inserts, outside every unit, series and group                 | read it inside a unit the call borrows, or arbitrate a whole declared key               |
| `gate`             | a write not joined with an immutable fact its statement reads (`unjoined`), one after a statement that read such a fact, joined with no row its call wrote (`unowned`), or one before the statement that first reads it (`early`) | join the write with the fact in one statement                                           |
| `law`              | a rule a trigger holds reads a row another call can make true unseen, joined to the written row at the fields it names, a group no single row both reference holds | declare a unit holding both relations at those fields; where it names none, hold it in the unit that holds the rule's rows, or key it to the written row |
| `check`            | a foreign key check of a unit's row a role changes, at referencing fields the call binds to none of its values | bind the referencing fields to the call's parameters, input or context                 |
| `sweep`            | a read of a sealed unit's rows at no key of it, where a change member that founds the unit reads a relation this one writes | bind the unit's key, or found the unit with no read of that relation                    |
| `facts`            | a table or function the ChangeSet names that is no relation of the installation                              | name only the installation's relations; where grizzle named it, report the line          |

**Reads.** A query, a key and a window run READ COMMITTED READ ONLY, each one statement, one snapshot. A ChangeSet's
read-backs run in its own transaction, after its writes or inside the statement that makes what they read.

**compileServed proves each write as generate did, and refuses a role the installation does not install.** A file
`compileServed` compiles proves each ChangeSet it compiles by the borrow facts `snapshot.json` records and ranks its
locks under the installation's recorded lock order, as the file `grizzle generate` commits serves it. A login or a role
no configuration lists has no grants and no views, so no file of it can run: `compileServed` refuses it, a
`ServedRefusal` at the role whose error is `UninstalledRole`, naming the login and the role. List the login with the
role in the configuration's logins and run `grizzle generate`.

**compileServed refuses a write the installation's proofs never saw.** Every served write `grizzle generate` proves is
proved against the writes the installation's ChangeSets make of each relation, which `snapshot.json` records (a write
through a query entry counted as a write of its target). A ChangeSet `compileServed` compiles in place of the
committed ones is proved against the same writes, and is a `ServedRefusal` at the program whose error is
`UnrecordedWrite`, naming the login, each relation and each write of it (an insert, an update, a deletion), where one
of its writes would change what any of those proofs read of how another call writes the relation: a law a trigger
holds reads a row of it another call could then make true or remove unseen. A write no proof reads, of a relation no
such law reads or already written so by a served ChangeSet, compiles; a relation a role writes by direct SQL takes any
write. List the ChangeSet in the login's workload and run `grizzle generate`.

**compileServed refuses a read the live source does not serve.** A watch of a read whose table the installation's
publication leaves out, or whose routing column its live source does not route by, would miss its changes, and a watch
over an installation with no live source would miss the migration that ends it `stale`, so `compileServed` refuses that
program, a `ServedRefusal` at the program whose error is `UncoveredRead`, naming the missing source, or each table and
column. Only a snapshot of a database migrated without the program's workload has one, since `grizzle generate` builds
the publication from the same workload.

**compileServed refuses a domain or a function the installation lacks.** `grizzle generate` installs the domain of
every refinement and every domain any artifact of the installation or any program of its served workload types a
value by, the pattern domain of every pattern parameter, one per parameter and pattern, and every library function they
call, and `snapshot.json` records them. A program that `compileServed` compiles names only those, so a program that
types a value by a refinement or a domain, or calls a function, that the committed workload never served is a
`ServedRefusal` at the program whose error is `UninstalledDomain` or `UninstalledFunction`, naming the domain, the
pattern, the parameter or the function, never a `type ... does not exist` from PostgreSQL. Serve the program from a
workload of the login and run `grizzle generate`, which drafts the migration that installs them.

**Direct SQL.** A direct writer, psql included, writes READ COMMITTED, or at whatever level its session states:
nothing refuses it for its level. It writes as a role, so it meets the role's grants and every law of the table, each
a constraint PostgreSQL checks or a rule its judge holds at COMMIT, but it takes no unit borrow, so nothing orders it
against a served call beyond the locks PostgreSQL itself takes. A constraint PostgreSQL checks, a key, a CHECK, a
domain or a foreign key into a closed relation, holds against it as against every writer. So a row it commits at a key
a served insertion through a query entry proposes, after the entry's check read that key and found it free, is a row
the insertion meets that its role cannot see, which row security refuses with 42501; grizzle then sends the write
again in a transaction that ends in ROLLBACK, whose check reads that row, and the call is refused on the key's law, the
refusal the two writes run one after the other give, as though the row had been there first. Where the second flight
meets no such row, the call fails with the 42501.

**A rule its judge holds at COMMIT need not hold between it and a served call.** Each judge reads at its own
transaction's snapshot, and a served call's borrows hold no unit against a writer that takes none, so a direct writer
and a served call that each keep a rule can break it together, both committing, wherever the judge takes no borrow of
its own; a stored relation's upkeep takes one, and runs only at READ COMMITTED: a direct transaction that writes a
holder of a stored relation at REPEATABLE READ or SERIALIZABLE is refused by its judge, SQLSTATE `25Z01`, and stores
nothing ([Derived tables](schema.md#derived-tables)). A containment into an open
relation is such a rule, held by its own row trigger's probes, which borrow nothing
([Rules over queries](schema.md#rules-over-queries)): a direct delete of a document beside a served insertion of a
note on it can commit with the note standing, at READ COMMITTED where both judges read before either commits, and at
REPEATABLE READ or SERIALIZABLE wherever the call commits between the direct transaction's snapshot, which its first
query takes, the claims' entry among them, and its commit. SERIALIZABLE orders it against no served call, since
PostgreSQL's serializable checks see only SERIALIZABLE transactions and every served write runs READ COMMITTED. No
borrow is offered to a direct writer: a borrow orders only the READ COMMITTED statements after it, each reading at a
snapshot taken as it starts, once the borrow's locks are held, where REPEATABLE READ and SERIALIZABLE read at the
snapshot their first query took, before them. A writer that must be ordered against served calls is a served call, a
ChangeSet of a login's workload.

**A direct writer and a served call can deadlock at a row both write.** Where a direct transaction writes rows a stored
relation's upkeep reads, its judge borrows their unit ([Derived tables](schema.md#derived-tables)) where it runs, at
COMMIT or at a `SET CONSTRAINTS ALL IMMEDIATE` sent after its writes: after the rows the transaction wrote,
which a concurrent write at one of their keys waits on until the transaction ends. A served call borrows before it
writes. So a served call that borrows the unit and then writes at a key the direct transaction wrote waits on that
transaction, whose judge waits on the call's borrow, and PostgreSQL refuses one of them with 40P01. The call's refusal
is `transient`, `Deadlock`, and changes nothing, and the call run again meets the row the direct transaction
committed; the direct transaction's refusal rolls it back. This is by design, and no earlier borrow is offered: the
judge run at a checkpoint already borrows after the statement's rows, and closes the same cycle. Only a
borrow before each row would precede them, and it would hold the unit from the transaction's first write of it until
the transaction ends, across every round trip of its session, so a psql transaction left open would stall every
served write of the unit; it would take the transaction's units in the order it writes them, not the order of their
ids, and so could deadlock with a served call that borrows two of them; and it would cost every write of the unit's
relations a row trigger, a served write's included, which holds the borrow already. A writer that must never so meet
a served call is a served call.

**Referencing content another role writes.** A ChangeSet that inserts rows referencing content another role maintains
(an author edits questions, a learner's answer names a question) reads that content in its foreign key checks. Content
that only ever gains rows, written by roles that write it by `"insert"`, needs nothing more: each check finds a row that
never changes, or refuses the call. Content some role deletes or updates sits in a unit ([Removing a unit's
rows](schema.md#removing-a-units-rows)), and a foreign key check of it is held only where the referencing row sits in
the same unit, its key leading with the unit's, so the write borrows that key and a removal of the content, which
borrows it exclusively, never runs beside the check; anywhere else the check is the `check` fault.

### Races

`race(R)` among a schema's rules makes R's primary key first come, first held. The first insertion at a key holds it,
and every later insertion at that key meets the row that holds it, whatever that row holds: nothing is refused, the row
it met is in `delta.met(R)`, and the call's outcome is `accepted` or `unchanged` as its other members decide. Without
`race`, a row another insertion holds is an exact repeat, which changes nothing, or that key's refusal.

- **Which tables race.** An ordinary table whose primary key has a field beside it and holds no range and no field the
  database or grizzle draws, that is neither `mutable` nor a family's owner or member. generate refuses any other
  `race` as MalformedDescription, and a `race` over a table a lower level declares as LevelRefused.
- **Adding or dropping it is a migration.** `race` changes the schema's fingerprint as `mutable` does, so generate
  drafts a migration with no SQL, which moves the installation to the new fingerprint; once it is applied, a `Db` of
  the old snapshot fails with `StaleSnapshot`.
- **Its other keys stay laws.** An insertion that would hold another of R's keys that another row holds is refused by
  that key, and the whole call with it. A `put` of R asserts its row and never races. A key held by a row outside the
  role's query entry is never met, race or not.

A claim of work, keyed by the work it claims and never searched for:

```ts
const instantKey = Symbol("Instant")
export const Instant = g.domain(instantKey, "Instant", g.int8)
/** A step, by its name in its flow, and a claimer, by its own name: its host and its process. */
const StepName = g.str.regex("^[0-9A-Za-z:_-]{1,96}$")
const Worker = g.str.regex("^[0-9a-z.-]{1,64}:[0-9]{1,10}$")
export const Step = g.relation("Step", { id: StepName }, ["id"])
export const Claim = g.relation(
	"Claim",
	{ step: StepName, attempt: g.natural, holder: Worker, at: Instant, ttl: g.int8 },
	["step", "attempt"]
)
export const Finished = g.relation(
	"Finished",
	{ step: StepName, attempt: g.natural, holder: Worker },
	["step"]
)
export const Work = g.schema(
	"Work",
	[Step, Claim, Finished],
	[
		g.race(Claim),
		g.contained(g.on(Claim, "step"), g.on(Step, "id")),
		g.contained(g.on(Claim, "step", g.pred("attempt")), g.on(Claim, "step", "attempt")),
		g.contained(
			g.on(Finished, "step", "attempt", "holder"),
			g.on(Claim, "step", "attempt", "holder")
		)
	]
)
```

- **One holder per key.** A claimer names its work by key, `(step, attempt)`, from the message that woke it or a read
  that found it, and its own name as `holder`, and inserts Claim there. Exactly one claimer of a key
  holds it; every other meets the holder's row in `delta.met(Claim)`. A claimer that sends its call again after
  `commitUnknown` meets its own row, its own holder in it.
- **Only the winner goes on.** A member that runs for the winner alone reads Claim back at the key in a later statement
  of the same ChangeSet, `holder` equal to its own, and writes from that read: a loser finds no row and writes nothing.
  generate proves that read sealed, the row the race fixed, where the read binds the key as the insertion bound it and
  nothing before the insertion read rows another call can write.
- **Expiry is a new fact.** A claim never changes. A reclaim inserts Claim at the next attempt from the previous
  attempt's row, read by its whole key, where `at + ttl` is before `now` (Num.add over Type.base of each); a
  claim stamps `at` with `now`, and serving both `clocked(…, { now: "micros" })` judges both ends by the database's
  clock ([The database's clock](reads-and-writes.md#the-databases-clock)). Nothing revokes the earlier attempt, so two attempts' holders
  may run at once: Finished's key decides which commits, and a later commit of the step is refused by that key, nothing
  of its call written.
- **All of it is proved outside every unit.** The claim, the winner's read, the reclaim and a commit held by
  Finished's containment into Claim each read only arbitrations, the rows they fixed and immutable facts at whole
  keys, so none takes a borrow, and a lost race answers on its first try. Searching for work inside the claim is
  refused: taking the next due item reads rows a concurrent call can add, skipping claimed items reads their absence,
  and allowing fewer than W running counts them (`borrow`, `absence`).
- **Two races in two statements are two races.** A call that races two tables, each in its own statement, can win one
  and meet the other. It then holds the key it won, and `delta.met` says which it met. To win both or neither, put
  both keys on one row, the primary key raced and the other a key of the table, so a held other key refuses the call
  whole; or race the first and insert the second, into a table that does not race, joined with the winner's read of
  the first, so a held second key refuses the call and the first with it.
- **Deadlocks.** A call that inserts one row into each table it races never waits on another in a cycle. A call that
  inserts several rows into a table with two unique keys, or claims several keys in an order another call reverses,
  can meet a deadlock (40P01), a `transient` failure, at any isolation level.
