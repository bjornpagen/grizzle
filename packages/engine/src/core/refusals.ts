/**
 * The one vocabulary of grizzle's named refusals: every message a type's Refusal or Requires names. An engine site that
 * refuses by one of these rules states the same message as its reason (CompileReason Refused), so the types' reason and
 * the engine's compare by equality. A message outside it does not compile (TS2344), and the type tests read it to tell
 * a named refusal from an incidental mismatch.
 */
export const refusals = [
	"ChangeSet.over takes a ChangeSet over one of its target's levels",
	"PostgreSQL has no cast between these types that grizzle admits",
	"a ChangeSet writes a family's members in one stratum: each stratum's family statements are proved against one stratum's edits alone",
	"a ChangeSet writes only relations its role's write list names",
	"a ChangeSet writes only the ordinary relations of its schema and the world relations its role writes",
	"a bind map names only the imported query's parameters",
	"a bound query reads no parameter its own bind binds",
	"a bound query's parameter is the ChangeSet's parameter of its name, at its one type",
	"a boolean term is a predicate itself: write the term where it holds and Logic.not of it where it fails, never its comparison with a literal",
	"a closed id of a closed.unordered roster has no order: declare its roster closed.ordered to compare or order by its handles",
	"a closed id's subset holds some handle: except leaves none",
	"a closed id's subset lists each handle once",
	"a closed relation's field is a closed id, or a value of a type that is no range, set, vector, bytea, exact value or variant, and no field grizzle or PostgreSQL writes",
	"a computed insert computes at least one field: insert writes rows that state every field",
	"a concat fold names its (before, after) pair after its value: its law reads each member's running value",
	"a containment into a transition reads a transition on its source too: a transition is read only positively, and a state's tuples are no one call's change",
	"a domain is over a value a caller brands; an instant is the database's clock's alone, so no domain is over one",
	"a domain over another is under a key of its own, apart from its base's",
	"a domain proves each declared fact once",
	"a key is one domain's: declare each domain under a key of its own, Symbol(name), as a domain's values are of its key's host type",
	"a domain's name is apart from natural and instant, grizzle's own types",
	"a domain's name is one literal, the brand of its values",
	"a step law over a relation whose rows are kept: step(R) needs empty(name, exited(R)) beside it, or a key deleted and inserted again escapes every step law",
	"lexicalForm of a type of no domain: a domain's values are fewer than its base's lexical form names",
	"a counted family's count is a drawn natural, as its hidden index is",
	"a counted family's side is its owner's key",
	"a search document is PostgreSQL's parse of texts, which searchDocument's generation makes or its caller writes as a read delivered it: no accumulated field is of its type",
	"a value type, which no field of a writing of its own is",
	"mirrors over a transition: a transition is read only positively, so state each containment from it apart",
	"no domain is over a search document: it is PostgreSQL's parse of its row's texts, which no predicate reads",
	"an argument the function declares",
	"an argument a query passes: a value, or rows of values to a function that returns rows; any other only another function's body passes",
	"a declared function takes and returns values of a base type, a closed id, a digest, a domain or a refined text over one, or a variant: no serial, money, exact value, numeric.within bound, pattern, bytes, set, range, vector or search document",
	"a declared name: ASCII letters, digits and underscores, a letter first",
	"a declared function's closed id is of its whole roster: no function's body is a value of a subset",
	"a variant arm's field is a value of a type that is no variant, bytea, search document, vector or money",
	"a variant arm's field is named apart from tag, which names its arm",
	"a variant holds at least one arm, each named by a handle of its roster",
	"a variant's value made of its arm's fields, V.make(tag, { …fields }), its one spelling, never a literal",
	"a delete of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact",
	"a delete of a relation never exited: empty(name, exited(R)) states no write removes its rows, so a change of one is a put of its new value",
	"a derived definition attaches no nested query: a stored table holds flat facts",
	"a derived definition has at least one field",
	"a derived definition has one heading: a stored table holds one heading group",
	"a derived definition is a query over a level of the schema it extends",
	"a derived definition reads no context: no session's claims stand at the COMMIT that keeps it",
	"a derived definition reads no parameter: its rows are one relation's, the same at every read",
	"a divisor proved nonzero: guard it with Logic.when(Num.nonzero(x), (x) => …, otherwise)",
	"a family counts by an ordinary relation's drawn count: a closed relation's count numbers the slots of its key",
	"a family's member side is a relation, never a selection: its members are every fact of the relation",
	"a family's member that owns a sequence is written by inserting its owner with its rows nested",
	"a family's slots are fin(owner, count), the owner's count",
	"a field the database writes states no law of its own: its type's is the law, law(entry, natural) or law(entry, instant.stored)",
	"a fold over a counted family combines in a commutative monoid: concat folds an ordered family or a tree",
	"a fold over a counted family hides its accumulators: name the step's value alone",
	"a count reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	"a max reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	"a mean reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	"a min reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	"a sum reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	"a fold's accumulators and ends are of its plane's type: another integer width, numeric typmod or domain is another type",
	"a fold's end names one accumulated field of the owner per plane",
	"a fold's step is its family's member: its group, its value, then an accumulated pair per plane",
	"a generated field is named apart from the relation's written fields",
	"a generic source's relations share one heading",
	"a host's key is a unique symbol: its module's own Symbol(name), never a registered one, which any module reads",
	"a host's key is one unique symbol: a union of keys mints under each of them, another module's among them, with one alone held",
	"a key lists each field once",
	"a key lists no set: a set's bit string is too wide for an index entry",
	"a login's roles share its base",
	"a login's roles are named apart from it: give the role or the login another name",
	"a login's workload is over its base, a level of it, or one of its roles",
	"a member fact is not a fact of the relation",
	"a member typed any, which every check admits: type each member of the list or record",
	"a member's head writes each field at its type: an exact value re-enters a plain field only by Type.cast",
	"a new field name for the attachment",
	"a page over a bounded heterogeneous union: a group statement cannot tell which of its rows are among the union's first k",
	"a parameter map names only its program's parameters",
	"a pattern for Text.matches is a Pattern, Text.pattern(source), or a term whose every value the schema holds: a literal is any text, no pattern",
	"a power's base proved nonnegative, and nonzero or its exponent nonnegative: guard it with Logic.when(Num.positive(x), (x) => …, otherwise)",
	"a program on a Db of a role matches only the contexts the role declares, whose facts its claims hold",
	"a program over no level of the database's schema",
	"a put of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact",
	"an update of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact",
	"a put or a delete names its rows by their key, and no fact states a key field grizzle writes: key the relation by fields its caller writes",
	"a put or a delete states every instant of its rows from a stored instant: write it from a query",
	"a query binds a relation parameter, whose rows are any number; a scalar parameter takes one value",
	"a query entry is a query over the role's base",
	"a radicand proved nonnegative: guard it with Logic.when(Num.nonnegative(x), (x) => …, otherwise)",
	"a read-back name reads one query: the ChangeSets read one name over rows of two types",
	"a read-back name reads one query: this ChangeSet already reads this name, over rows of another type",
	"a recursion has at least one base arm and at least one recursive arm",
	"a relation parameter binds a query over a level of the schema it is bound in, or over a schema that schema is a level of",
	"a relation parameter binds a query that delivers exactly its heading's fields",
	"a relation parameter binds a relation-valued term: a relation parameter of the importing rule, r.relation(name, heading), or a query or a bound query",
	"a relation parameter has at least one field, as a relation does",
	"a relation's name is one string literal, the key its schema's types hold it under",
	"a role holds no closed relation: every role reads its rows",
	"a role holds no derived relation: it reads one through the relations its definition reads",
	"a role's query entry matches only the contexts the role declares",
	"a role writes its own ordinary relations and query entries, each by its name",
	"a role writes by write only open relations, each declared mutable inside a unit: it writes a closed one, whose facts are inserted, never changed or deleted, by insert",
	"a roster lists each handle once",
	"a served module serves a login its configuration lists, by its declared name",
	"a rule over a role reads a derived relation through the relations its definition reads: the role holds each of them",
	"a rule reads a derived relation whose definition joins, selects and projects: this one approximates a search",
	"a rule reads a derived relation whose definition joins, selects and projects: this one attaches a nested query",
	"a rule reads a derived relation whose definition joins, selects and projects: this one orders and takes",
	"a rule reads a derived relation whose definition joins, selects and projects: this one produces ranges",
	"a rule reads a recursion only where every relation it reads sits in one sealed declared unit, every match of it within one unit and every step carrying the unit from self into its head, so the founding write that writes the unit reads it whole: declare the unit sealed (unit.sealed) where one transaction founds its rows",
	"a schema predicate reads no parameter",
	"a sequence's member is written under its owner: nest it in order at the owner's count field",
	"a served ChangeSet's facts hold one array for each op and relation: merge the strata's array members of this op and relation into one",
	"a served ChangeSet's facts name only the ops of its array members: insert, put and delete",
	"a served ChangeSet's facts name, under each op, only the relations of its array members of that op",
	"a series is a stored relation, whose rows its writes append",
	"a series' relation is keyed by one field alone, the series' numbers, of a type grizzle draws: natural or a domain over an integer",
	"a set lists each of its handles once",
	"a side lists each term once",
	"a range term is required",
	"a statement names a relation no level of the schema declares",
	"a stratum puts no row its deletes remove whole: a delete of a tree or of a family's owner removes every row nested under it, so put in another stratum (ChangeSet.sequence), or insert the rows again whole",
	"a term first: a literal takes its place opposite a term, never first",
	"a transition of a relation keyed by scalars: a range key's put displaces the rows its range overlaps at other keys, so no row keeps its key across a change",
	"a transition of an open relation: entered(R), step(R) and exited(R) read a relation mutable(R) opens inside its unit, and a closed relation's facts are never changed or deleted",
	"a tree is a family of T over itself, tree(T, parent, at, children), keyed by its root fields then start, with drawn parent, at, children, start and end",
	"a tree is rewritten whole: insert its root with the whole tree nested",
	"a tree whose nodes are another family's members is deleted with that family's owner",
	"a tree's root fields are distinct caller fields of its relation",
	"a unit's field is a value its caller writes, which no field grizzle writes is",
	"a unit's field is of a type a key holds, one with equality",
	"a unit's heading holds a field at least: a unit is a key",
	"a union's arms deliver each field at one type",
	"a value its domain refuses: it lacks a fact the domain declares",
	"a value proved finite: guard it with Logic.when(Num.isFinite(x), (x) => …, otherwise)",
	"a whole entry is a relation of the base under its own name",
	"aggregate and range producer in one head: a producer yields facts per binding, an aggregate folds them",
	"an accumulated field is of a value type: no range, vector or field of a writing of its own",
	"an arm over a union of several headings: only a query's result delivers each heading group",
	"an arm's head delivers the row: each of its fields, at a type that meets the field's",
	"an attached heterogeneous union; one attachment statement delivers one heading",
	"an attachment on an arm of a union whose heading several arms share",
	"an immutable owner's family is fixed when its owner is inserted: declare the owner mutable to change it",
	"an immutable owner's family takes an append only beside an insert of its owner in the same stratum: insert the owner with it, or declare it mutable",
	"an input holds its params and facts, and a paged member's window, alone",
	"an unsealed unit states no law: the seal is a sealed unit's, law(entry, unit.sealed(name, heading, borrows))",
	"an instant is the database's clock's alone: no parameter, literal, constant, cast, domain or range is of its type",
	"an integer for each end of r.series: an int2, int4, int8 or exact integer term, parameter or typed constant",
	"an operation the host evaluates: a domain predicate, a row check and a generated field compute no quot, round, trunc, ceil, floor, gcd, lcm, power, sqrt, widthBucket, minScale, cosineDistance, textMatches, textRank or textRankCd, and call no declared function",
	"an ordered family's index is of its count's type",
	"an ordered family's side is its owner's key, then its drawn index",
	"answered takes a read: a query, an ordered query, a paged one or a relation's key",
	"approximateNearest over one rule's projection; this source is a bounded subset, whose own order already selects among the rows",
	"approximateNearest over one rule's projection; this source is a query with attachments",
	"approximateNearest over one rule's projection; this source is a recursive relation",
	"approximateNearest over one rule's projection; this source is a rule whose head produces ranges, facts per binding rather than its projection",
	"approximateNearest over one rule's projection; this source is a union of rules, which no single index orders",
	"approximateNearest over one rule's projection; this source is an aggregate rule, whose output is a nonlinear fold rather than a distance of one stored vector",
	"approximateNearest over one rule's projection; this source is another approximate search",
	"arms of different headings share a field that holds a different constant in each",
	"bind the query's parameters before matching it or passing it as rows: Q.bind({ ... })",
	"bytea is stored only, written and read back whole: no key, rule, computation, parameter or filter reads them",
	"a digest is never a domain's base: its one predicate is its length, which its domain holds",
	"clocked binds at least one parameter of the program to the database's clock",
	"clocked binds only parameters of the program whose values are bigints: int8 or natural to its unit, one consumer's domain over either to { unit, keys }, every key of its chain",
	"deleteWhere deletes no family's member: grizzle edits a family from the rows a ChangeSet states, so delete a member from an array",
	"deleteWhere names each relation by a required key: an optional key may delete nothing",
	"deleteWhere selects by the fields its delete's rows state: a tree's root fields, any other relation's written fields",
	"deleteWhere selects by at least one field: delete every fact of a relation by a query that selects none",
	"delta.met names no family's members: their additions are their family statement's, which meets no stored fact at an arbiter key",
	"drawn(type): natural or a domain over an integer, the types a family's index and count are of",
	"grizzle mints no ids: key a row by its natural identity, its parent's key and its own name or place, a content digest, a published name and version, or an outside system's id under a domain of its own",
	"insertAll names each relation by a required key: an optional key may insert nothing",
	"mutable over a relation under a unit, whose every change is a write its unit's borrow holds alone: declare the unit its primary key leads with, unit(name, { …its leading key fields }), or keep it closed and record each change as an inserted fact",
	"mutable over a relation under a sealed unit, whose every row is inserted by the transaction that founds its unit: a sealed unit's relations are closed, so keep it closed and record each change as an inserted fact, or declare its unit unsealed",
	"no arm of the source delivers the bound constants",
	"no domain is over an exact value of any size: declare it over int8, numeric(p, s) or money",
	"no domain is over a variant: its domain holds its arms, and each arm field's type holds its own predicate",
	"no domain is over a set over a roster, whose hole and padding bits no predicate keeps apart",
	"not a field of the arms the bindings select",
	"one literal name",
	"one range producer per head",
	"one take over a union of several headings: each heading group is a statement of its own, which one take bounds and the merge across them keeps",
	"operands of one type: an exact value beside a plain value of its family; Type.cast the exact one into the plain one's type",
	"page needs an ordered query",
	"putAllComputed names each relation by a required key: an optional key may put nothing",
	"rows arguments over levels of one schema, each a level of the highest of them",
	"step(R) of a relation no key field of which is named old_<f> or new_<f> of another of its fields: step(R) names each other field f's two values so",
	"step(R) of a relation with a field outside its primary key: a relation all of whose fields are its key never changes a row at a key",
	'say whose id this is: domain(key, "ClerkUserId", uuid)',
	"schema.extend takes its bases as a list: schema.extend([base], name, relations, statements)",
	"schema.extend's bases are an antichain over one root: each level once, none a level of another, every one over the installation's one root schema",
	"schema.extend extends a schema: the empty level is below every root, the base of none",
	"take's k is a positive integer of at most 2147483647, int4's, or a parameter's nonempty name",
	"the ChangeSets' schemas are not levels of one another",
	"the monoid admits the step value's type: sum an exact number, or and twos a set, max an ordered value with a least one, concat a text",
	"the one child needs a child the evidence proves exactly one per parent",
	"the query is not over a level of this query's schema",
	"the query's head is not a fact of the relation",
	"the relation is not in this query's schema",
	"the sides' field types differ",
	"two facts of one relation share a key with different values; a key names one fact",
	"two programs of one name across a login's workloads",
	"two relations of one name across a schema's levels"
] as const

/** A named refusal: one message of the vocabulary. */
export type Refused = (typeof refusals)[number]

/**
 * The refusal of an aggregate whose rule matches a source without binding a key of it, by the aggregate as its author
 * wrote it: the aggregate would read a projection of the facts, whose repeats a set no longer holds. The types refuse
 * the aggregate's head term by it (types/query/rule.ts FoldKeyed), and the engine's FoldOverProjection names the same
 * aggregate (core/errors.ts), so the agreements read one from the other.
 */
export const unkeyedAggregateRefusals = {
	count:
		"a count reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	sum: "a sum reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	mean: "a mean reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	min: "a min reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values",
	max: "a max reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values"
} as const satisfies Readonly<Record<"count" | "sum" | "mean" | "min" | "max", Refused>>

/**
 * The refusal of a change of a closed relation, by its op: a closed relation's facts are inserted, never changed or
 * deleted, and only an open one, mutable inside a unit, takes a put, an update or a delete. The engine's front end refuses a member
 * by it (write/frontend/compile.ts) and the types a ChangeSet's member (types/changeset), one message an op.
 */
export const closedChangeRefusals = {
	put: "a put of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact",
	delete:
		"a delete of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact",
	update:
		"an update of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact"
} as const satisfies Readonly<Record<"put" | "delete" | "update", Refused>>

/**
 * The refusal of an update of a relation beside another write of it in one stratum: an update's facts are held at keys
 * its relation holds before the stratum writes, which its held check reads (write/frontend/compile.ts HeldCheck), and an
 * insert, a put or a delete of the relation in the same stratum would change what it holds there. The engine's front
 * end refuses it.
 */
export const updateBesideRefusal = (relation: string): string =>
	`an update of ${relation} beside another write of ${relation} in one stratum: an update's every key is one ${relation} holds before its stratum writes, so write ${relation} otherwise in another stratum (ChangeSet.sequence)`

/**
 * The refusal of a delete of a relation its schema never exits (empty(name, exited(R))): its rows are kept for good, so
 * a key's lifetime is one and every step law over it holds across it. The engine's front end refuses a delete member
 * and a delete that nests its rows by it (write/frontend/compile.ts), and the types a ChangeSet's delete (types/changeset
 * EditOf, KeptBelow).
 */
export const keptDeleteRefusal =
	"a delete of a relation never exited: empty(name, exited(R)) states no write removes its rows, so a change of one is a put of its new value" as const satisfies Refused
