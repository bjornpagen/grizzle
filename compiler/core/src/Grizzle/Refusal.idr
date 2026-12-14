||| The refusals of the engine: one sum of every mistake an author can make that the engine refuses, each arm
||| carrying what its message names, and the internal compiler error, the engine's own fault.
|||
||| A refusal stands at a node of the schema description the refusing pass read, by its path under `description`;
||| the pipeline maps it to the author's node and its preorder index (docs/desc.md section 1.10), and the command
||| line locates that node through the span table, so the message lands on the author's line. The message text is
||| `Grizzle.Refusal.Format`'s, shared by the engine and the Idris API. Codes are `GZ` and four digits, banded by area:
||| GZ00xx the engine's limits and its readers (`Grizzle.Json`), GZ01xx declarations and names, GZ02xx attributes and
||| types, GZ03xx keys and indexes, GZ04xx constraints, GZ05xx queries, GZ06xx writes, GZ07xx access, GZ08xx endpoints
||| and flows, GZ10xx migrations; GZ09xx are the command line's. GZ0101 to GZ0104 are the TypeScript writer's too.
module Grizzle.Refusal

import Grizzle.Base.Prelude
import Grizzle.Types

%default total

||| The nearest declared name to a misspelt one, when some name is near enough to suggest.
public export
data Nearest : Type where
  NearestName : String -> Nearest
  NoNearest : Nearest

||| What a migration drops: a whole relation or one of its attributes.
public export
data AttributePart : Type where
  WholeRelation : AttributePart
  Attribute : String -> AttributePart

||| Why a pattern is refused: ECMAScript (flag u) itself refuses it, or it is valid ECMAScript outside the regular
||| subset PostgreSQL's ARE shares.
public export
data PatternReason : Type where
  UnmatchedClose : PatternReason
  UnterminatedGroup : PatternReason
  UnterminatedClass : PatternReason
  NothingToRepeat : PatternReason
  IncompleteQuantifier : PatternReason
  LoneBracket : PatternReason
  QuantifierOutOfOrder : PatternReason
  TrailingBackslash : PatternReason
  InvalidEscape : PatternReason
  InvalidUnicodeEscape : PatternReason
  InvalidHexEscape : PatternReason
  InvalidControlEscape : PatternReason
  InvalidGroup : PatternReason
  ClassRangeOutOfOrder : PatternReason
  ClassRangeOfSet : PatternReason
  Lookahead : PatternReason
  Lookbehind : PatternReason
  NamedGroup : PatternReason
  InlineModifiers : PatternReason
  LazyQuantifier : PatternReason
  Backreference : PatternReason
  NamedBackreference : PatternReason
  PropertyEscape : PatternReason
  WhitespaceClass : PatternReason
  WordBoundary : PatternReason
  NulCharacter : PatternReason
  LoneSurrogate : PatternReason
  FlagOutsideGrammar : PatternReason
  UnicodeFlagMissing : PatternReason

||| Where and why a pattern is refused: the construct as written, its offset in code points, and the reason.
public export
record PatternFault where
  constructor MkPatternFault
  offset : Nat
  construct : String
  reason : PatternReason

||| Which row image of an update a policy's condition reads.
public export
data ImageSide : Type where
  OldImage : ImageSide
  NewImage : ImageSide

||| The operations that write a relation.
public export
data WriteOp : Type where
  WriteInsert : WriteOp
  WriteUpdate : WriteOp
  WriteDelete : WriteOp

||| The row image of a write a policy's condition reads: an insert's new row, a delete's old row, or either image of an update.
public export
data WriteImage : Type where
  InsertedRow : WriteImage
  DeletedRow : WriteImage
  UpdatedRow : ImageSide -> WriteImage

||| The writes that give attributes: an insert's or an update's.
public export
data AttributeWrite : Type where
  InsertAttributes : AttributeWrite
  UpdateAttributes : AttributeWrite

||| What a read outside every view lacks against the nearest policy branch: attributes it may not see, conditions
||| it does not state, or both.
public export
data ViewGap : Type where
  MissingAttributes : NonEmpty String -> ViewGap
  MissingConditions : NonEmpty String -> ViewGap
  MissingAttributesAndConditions : NonEmpty String -> NonEmpty String -> ViewGap

||| Why an `INSERT ... ON CONFLICT` read is unsafe under a policy.
public export
data ConflictSelectReason : Type where
  SelectDisclosed : ConflictSelectReason
  SelectOutsideLockGroup : ConflictSelectReason

||| What a tuple constraint's predicate reads that its own row does not hold. A tuple constraint is a table CHECK, an
||| immutable predicate over the row's attributes alone, so each of these is refused at its term.
public export
data RowForeign : Type where
  ReadsParameter : RowForeign
  ReadsClaim : RowForeign
  ReadsTransactionTime : RowForeign
  ||| A rule's atom or a nested relation's parent row: a term of a query, not of a row.
  ReadsRuleTerm : RowForeign
  ||| A refinement's checked value or a flow's input, output or element.
  ReadsForeignContext : RowForeign
  ||| A declared function, by name (its body reads what it reads).
  CallsFunction : (function : String) -> RowForeign
  ||| Another relation's rows: a semijoin or an antijoin.
  ReadsRelation : (relation : String) -> RowForeign
  ||| A built-in function PostgreSQL holds stable, not immutable (a cast through the session's time zone).
  CallsStable : (function : String) -> RowForeign
  ||| Another computed attribute of the row: PostgreSQL computes a generated column from the row's stored columns
  ||| alone (42P17), so a computed attribute reads no computed attribute.
  ReadsComputed : (attribute : String) -> RowForeign
  ||| An attribute of a row, by name: a refinement type's predicate reads its checked value, and no row.
  ReadsRowAttribute : (attribute : String) -> RowForeign

||| What a pattern's CHECK passes of PostgreSQL 19.0's limits on compiling it in a write (Grizzle.PgAxiom): a path of
||| consuming copies longer than a write at max_stack_depth = 100kB compiles (AxAreCompileLimits, pgAreMaxDepth), or a
||| compile cost above a write's budget for one pattern (pgAreCompileBudgetNs), both in the measure Grizzle.Regex.Are
||| gives.
public export
data PatternCost : Type where
  PastStackFloor : (depth : Integer) -> (limit : Integer) -> PatternCost
  PastCompileBudget : (compileNs : Integer) -> (budgetNs : Integer) -> PatternCost

||| Why a position attribute is refused: it is not its relation's primary key's last attribute, or no attribute stands
||| before it there (it has no group), or it is no natural; or the order a migration numbers its group by names the
||| position itself, or an attribute that, with the group, is no key (the key it would need).
public export
data PositionRule : Type where
  PositionOutsideKey : PositionRule
  PositionNotLast : PositionRule
  PositionGroupless : PositionRule
  PositionNotNatural : PositionRule
  PositionByItself : PositionRule
  PositionByUnkeyed : (key : NonEmpty String) -> PositionRule

||| Why a program of a role is refused by the access proofs.
public export
data AccessReason : Type where
  ||| A read outside every authorization view of the relation: the attributes and conditions it lacks, against the
  ||| nearest policy branch.
  ReadOutsideView : (relation : QualName) -> (gap : ViewGap) -> (branch : Nat) -> AccessReason
  NoReadPolicy : (relation : QualName) -> AccessReason
  NoWritePolicy : (relation : QualName) -> (op : WriteOp) -> AccessReason
  ||| A write whose row image leaves the policy.
  ImageOutside : (relation : QualName) -> (image : WriteImage) -> (missingConditions : NonEmpty String) -> AccessReason
  AttributesOutside : (relation : QualName) -> (write : AttributeWrite) -> (attributes : NonEmpty String) -> AccessReason
  ||| A cascade from a parent the role may write into a child it may not.
  CascadeOutside : (parent : QualName) -> (child : QualName) -> (missingConditions : NonEmpty String) -> AccessReason
  ||| A constraint whose refusal discloses a row's existence the role may not read. The fixes: a key leading with a
  ||| claim-bound attribute, an explicit SHA-256 digest over a claim, or declaring the disclosure.
  ExistenceChannel : (constraint : DeclPath) -> (relation : QualName) -> AccessReason
  ConflictSelectUnsafe : (constraint : DeclPath) -> (reason : ConflictSelectReason) -> AccessReason
  ||| An MCP endpoint whose apps may call only reads, with an app-callable tool whose program writes.
  AppToolWrites : (tool : DeclPath) -> AccessReason
  ||| A read policy on a derived relation reveals rows the role's base views do not determine, and the schema
  ||| declares no release.
  UndeclaredRelease : (relation : QualName) -> AccessReason
  ||| A declared, non-interactive release whose inputs the role writes: it could probe hidden rows.
  UnguardedRelease : (relation : QualName) -> AccessReason

||| Why a literal is invalid: an integer outside the safe range [-(2^53 - 1), 2^53 - 1], or a text that is not the
||| description's decimal spelling.
public export
data LiteralFault : Type where
  IntegerOutsideSafeRange : Integer -> LiteralFault
  NotADecimal : String -> LiteralFault

||| What den refuses of a flow, each naming the declaration it is about.
public export
data FlowRefusal : Type where
  BadName : (what : String) -> (name : String) -> FlowRefusal
  Twice : (what : String) -> (name : String) -> FlowRefusal
  NoRoot : FlowRefusal
  UnknownKind : (site : String) -> (kind : String) -> FlowRefusal
  SpawnsRoot : (site : String) -> (root : String) -> FlowRefusal
  StartsItself : (group : String) -> FlowRefusal
  DeadEdge : (edge : String) -> FlowRefusal
  EdgeSpawnsOther : (edge : String) -> (kind : String) -> FlowRefusal
  Unowned : (kind : String) -> FlowRefusal
  FinishReadsAlien : (group : String) -> (kind : String) -> FlowRefusal
  UnknownUse : (kind : String) -> (use : String) -> FlowRefusal
  NoSeats : (resource : String) -> FlowRefusal
  BadWindow : (root : String) -> FlowRefusal
  BadCron : (root : String) -> (field : String) -> FlowRefusal
  ScheduleNotDerived : (root : String) -> FlowRefusal
  BadDue : (task : String) -> FlowRefusal
  BadProjection : (site : String) -> (what : String) -> FlowRefusal
  BadArm : (site : String) -> (field : String) -> FlowRefusal
  BadAwait : (task : String) -> (relation : String) -> FlowRefusal
  StemsMeet : (a : String) -> (b : String) -> FlowRefusal
  BadPrecondition : (root : String) -> (flow : String) -> FlowRefusal

||| Why a text is not an author's name under the one naming rule, [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)* of at most 63
||| bytes.
public export
data NameFault : Type where
  NameEmpty : NameFault
  NameNotLetterFirst : Char -> NameFault
  ||| A character that is neither an ASCII letter, a digit nor `_`.
  NameBadChar : Char -> NameFault
  ||| An underscore last, or two in a row.
  NameUnderscoreMisplaced : NameFault
  ||| More bytes than PostgreSQL keeps of a name.
  NameTooManyBytes : Nat -> NameFault

||| What a reserved name is reserved for.
public export
data Reserved : Type where
  GeneratedProgram : Reserved
  ||| A PostgreSQL system column's name (xmin, xmax, cmin, cmax, ctid, tableoid), which no table's attribute may take.
  SystemColumn : Reserved

||| The precondition a partial operation needs of an operand: what nothing in a read proved.
public export
data PartialPrecondition : Type where
  ||| A divisor or modulus other than zero.
  NonZero : PartialPrecondition
  ||| An argument of at least zero (a square root, a logarithm's base cases).
  NonNegative : PartialPrecondition
  ||| An argument above zero (a logarithm).
  Positive : PartialPrecondition
  ||| A finite float (a cast to an exact type).
  Finite : PartialPrecondition
  ||| A value within the target's bounds, each as its literal (a narrowing cast).
  Within : (low : String) -> (high : String) -> PartialPrecondition
  ||| A text of the target's lexical form (a cast from text).
  LexicalForm : (target : ScalarTy) -> PartialPrecondition

||| What a resource bound counts.
public export
data ResourceKind : Type where
  IdentifierBytes : ResourceKind
  TableColumns : ResourceKind
  ResultColumns : ResourceKind
  FunctionArguments : ResourceKind
  StatementParameters : ResourceKind
  IndexEntryBytes : ResourceKind
  RegexCompileSpace : ResourceKind
  LocksPerTransaction : ResourceKind
  WireBytes : ResourceKind
  HeldBytes : ResourceKind
  ArrayElements : ResourceKind

||| How a union's arms of different headings fail to name their arm.
public export
data DiscriminantFault : Type where
  ||| No attribute is bound to a literal in every arm's head.
  DiscriminantUnbound : DiscriminantFault
  ||| The attributes bound to literals in every head take one literal in two arms.
  DiscriminantAlike : (attributes : NonEmpty String) -> DiscriminantFault

||| The aggregate an aggregation over a projection names.
public export
data AggregateKind = AggregateCount | AggregateSum | AggregateMean | AggregateMin | AggregateMax

||| Every refusal of an author's schema description.
public export
data RefusalKind : Type where
  -- GZ00xx: the engine's own limits
  ||| A construct this engine does not implement yet, refused at its node: never compiled to an unproved claim.
  NotImplemented : (construct : String) -> RefusalKind
  -- GZ01xx: declarations and names
  ||| Nothing given where at least one is needed: an empty name, a key, heading or tool list with no member.
  NothingGiven : (what : String) -> RefusalKind
  ||| A literal the schema description cannot hold.
  InvalidLiteral : (what : String) -> (fault : LiteralFault) -> RefusalKind
  ||| A name no declaration of the kind declares.
  UnknownDeclaration : (kind : DeclKind) -> (name : String) -> (nearest : Nearest) -> RefusalKind
  ||| A name PostgreSQL cannot hold as an identifier: past NAMEDATALEN - 1 bytes.
  NameTooLong : (name : String) -> RefusalKind
  ||| Two declarations whose names convert to one PostgreSQL identifier.
  IdentifierCollision : (identifier : String) -> (first : DeclPath) -> (second : DeclPath) -> RefusalKind
  ||| A count past a PostgreSQL or engine bound: what is counted, of what, how many, and the bound.
  ResourceBound : (kind : ResourceKind) -> (subject : String) -> (actual : Nat) -> (limit : Nat) -> (0 past : LtNat limit actual) -> RefusalKind
  ||| A partial operation whose precondition nothing in the read proves.
  PartialOperation : (operation : String) -> (precondition : PartialPrecondition) -> RefusalKind
  ||| An order over a relation whose attributes name none of its keys, so rows it ties come back in no stated order.
  UnstatedKey : (relation : QualName) -> (order : List String) -> RefusalKind
  ||| A union of arms of different headings that no literal attribute tells apart.
  MissingDiscriminant : (fault : DiscriminantFault) -> RefusalKind
  ||| An aggregate over a match that binds none of its source's keys, so a fact matched twice counts twice.
  AggregateOverProjection : (aggregate : AggregateKind) -> (source : QualName) -> (key : NonEmpty String) -> RefusalKind
  ||| A name the engine makes itself: spelt like one of its identifiers, or the name of a program it generates from a
  ||| policy. The engine never overwrites or renames the author's declaration.
  ReservedName : (name : String) -> (reserved : Reserved) -> RefusalKind
  ||| An attribute the relation does not hold.
  UnknownAttribute : (relation : QualName) -> (attribute : String) -> (nearest : Nearest) -> RefusalKind
  ||| A name declared twice in one namespace; the refusal stands at the later declaration, and names the schema
  ||| layer of the first.
  DeclaredTwice : (kind : DeclKind) -> (name : QualName) -> (first : SchemaName) -> RefusalKind
  ||| A schema layer extending a layer the description does not hold.
  UnknownBaseLayer : (base : String) -> RefusalKind
  ||| A layer the installation lists that its root does not reach through bases.
  UnreachableLayer : (layer : String) -> RefusalKind
  ||| A declared name outside the one naming rule, refused at its declaration.
  -- GZ09xx: reads across installations
  ||| A read of another installation's relation it does not publish: no installation reads another's private relation.
  PrivateAcrossInstallations : (reader : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  ||| A read of a published relation by a principal it is not published to.
  NotARecipient : (reader : String) -> (principal : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  ||| A read of an attribute the publication does not hold at the domain the reader reads it at.
  PublishedDomainChanged : (reader : String) -> (publisher : String) -> (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A read binding attributes that are no key of the publication.
  PublishedKeyUnused : (reader : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  NotAUserName : (name : String) -> (fault : NameFault) -> RefusalKind
  ||| A name grizzle derives from a declaration's (its parts joined by `__`) past PostgreSQL's 63 bytes, refused at the
  ||| declaration: never truncated.
  DerivedNameTooLong : (declaration : String) -> (derived : String) -> RefusalKind
  ||| Schema layers extending each other in a cycle, from the refused one back to it.
  LayerCycle : (cycle : NonEmpty SchemaName) -> RefusalKind
  -- GZ02xx: attributes and types
  DuplicateAttribute : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| An attribute a write gives that the caller does not write (computed, stamped, maintained or a position).
  AttributeNotCallerWritten : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| An attribute an update sets that is part of the key or not the caller's.
  AttributeNotUpdatable : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| An update or delete of an insert-only or derived relation.
  RelationNotMutable : (relation : QualName) -> RefusalKind
  ||| An expression of one type where another is required.
  TypeMismatch : (expected : ScalarTy) -> (found : ScalarTy) -> RefusalKind
  ||| A literal its refinement type's predicate or patterns refuse.
  LiteralOutsideRefinement : (refinement : QualName) -> (literal : String) -> RefusalKind
  ||| A literal text that is not in Unicode Normalization Form C (refused, never normalized).
  LiteralNotNfc : (literal : String) -> RefusalKind
  ||| A pattern outside grizzle's regular-expression grammar (the subset ECMAScript and PostgreSQL share).
  PatternRefused : (pattern : String) -> (fault : PatternFault) -> RefusalKind
  ||| An attribute written as the transaction time whose declared type is no timestamp.
  TransactionTimeNotTimestamp : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| An attribute written as a stamp whose declared type is not a domain of microseconds since the Unix epoch:
  ||| int8, or a refinement over int8.
  StampNotMicros : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A predecessor term over an attribute whose values are not naturals: `pred(a)` is a natural less one.
  PredecessorNotNatural : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A declared stamp no inclusion carries (so a clock) that its relation's primary key does not hold.
  StampOutsideKey : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A declared stamp no inclusion carries (so a clock) that stands first in its primary key: no child orders it.
  StampChildless : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A declared stamp its inclusions carry to no parent stamp, to two clocks or keys, or round a cycle.
  StampUnreached : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A declared stamp whose clock another stamp holds at another domain or key types.
  StampClockDisagrees : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A watch of a read over the transaction time: time passing is no change a write makes.
  WatchReadsClock : (watch : QualName) -> RefusalKind
  ||| A watch of a read calling a declared function, whose body's reads are not in the read's plan.
  WatchCallsFunction : (watch : QualName) -> (function : String) -> RefusalKind
  ||| A `numeric(precision, scale)` PostgreSQL refuses: precision outside 1..1000 or scale outside -1000..1000.
  NumericTypmodOutOfRange : (precision : Bits32) -> (scale : Int32) -> RefusalKind
  ||| A `vector(dimensions)` outside 1..16000.
  VectorDimensionsOutOfRange : (dimensions : Bits32) -> RefusalKind
  ||| A compute applied to arguments of types no function of its name takes (`fn` and the argument types, in order).
  ComputeAtTypes : (fn : String) -> (args : List String) -> RefusalKind
  ||| A `shard(count, ...)` whose count is not an integer literal (an int4 literal, or an integer written as one).
  ShardCountNotLiteral : RefusalKind
  ||| A `shard(count, ...)` whose count is outside 1..2147483647.
  ShardCountOutOfRange : (count : Integer) -> RefusalKind
  ||| A `shard(count)` with nothing after its count to shard by.
  ShardNothingToShard : RefusalKind
  ||| A construct the installation's stated installer cannot make take effect (`what`, under installer class
  ||| `installer`), though the description admits it; e.g. a REVOKE on pg_catalog by a non-superuser revokes nothing.
  UnavailableUnderInstaller : (what : String) -> (installer : String) -> RefusalKind
  ||| A watch whose freshness is no positive count of milliseconds.
  WatchFreshnessNotPositive : (watch : QualName) -> RefusalKind
  ||| A computed attribute's expression reading what its own row's stored attributes do not hold.
  ComputedNotRowLocal : (relation : QualName) -> (attribute : String) -> (reads : RowForeign) -> RefusalKind
  ||| A position attribute its relation's key or type does not hold (PositionRule).
  PositionRefused : (relation : QualName) -> (attribute : String) -> (rule : PositionRule) -> RefusalKind
  ||| A pattern whose CHECK a write cannot compile within PostgreSQL's limits (Grizzle.Regex.Are's areFit).
  PatternTooCostly : (pattern : String) -> (cost : PatternCost) -> RefusalKind
  ||| A refinement type's predicate reading what its checked value is not: it is the type's domain CHECK, an
  ||| immutable predicate over the value alone.
  RefinementNotValueLocal : (refinement : QualName) -> (reads : RowForeign) -> RefusalKind
  ||| A range over a refinement type whose predicate is no interval of its value: PostgreSQL holds a range by its two
  ||| bounds, so only an interval's members are exactly those between a range's bounds.
  RangeOverNonInterval : (refinement : QualName) -> RefusalKind
  ||| An overlap term over an attribute that is no range: only a range's values overlap.
  OverlapNotRange : (relation : QualName) -> (attribute : String) -> RefusalKind
  -- GZ03xx: keys and indexes
  ||| A key whose widest entry can pass the btree entry limit; the fix is an explicit SHA-256 digest attribute.
  KeyTooWide : (relation : QualName) -> (attribute : String) -> (bytes : Bits32) -> (limit : Bits32) -> (0 past : Lt32 limit bytes) -> RefusalKind
  ||| A key over a text of no byte bound; the fix is a byte bound, or an explicit SHA-256 digest attribute.
  UnboundedKeyText : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A key naming an attribute twice.
  KeyRepeatsAttribute : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| More key attributes than an index holds.
  KeyTooManyAttributes : (relation : QualName) -> (count : Bits32) -> (limit : Bits32) -> (0 past : Lt32 limit count) -> RefusalKind
  ||| A read that binds a text of no byte bound by equality, binds no key, and whose relation declares no digest of
  ||| the text to seek by; the fix is a SHA-256 digest field beside it, read by it.
  UndigestedText : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A key over a float, whose equality holds -0 equal to 0; the fix is a numeric or an integer.
  KeyOverFloat : (relation : QualName) -> (attribute : String) -> RefusalKind
  -- GZ04xx: constraints
  ||| An inclusion dependency whose referenced side no key or unique constraint covers.
  InclusionDependencyUnindexed : (from : QualName) -> (to : QualName) -> RefusalKind
  ||| An inclusion dependency whose two sides' attribute types differ.
  InclusionDependencyTypes : (from : QualName) -> (to : QualName) -> (attribute : String) -> RefusalKind
  ||| An inclusion dependency whose two sides name different numbers of attributes.
  InclusionDependencyArity : (from : Nat) -> (to : Nat) -> RefusalKind
  ||| A write program whose check of the constraint would read these relations at no attribute of its changed rows:
  ||| they need an index from the changed rows, or a stored relation.
  ConstraintCheckScans : (constraint : QualName) -> (program : DeclPath) -> (relations : NonEmpty QualName) -> RefusalKind
  ||| A constraint whose violation query has no incremental form in the program (a recursion that loses rows).
  ConstraintCheckNotIncremental : (constraint : QualName) -> (program : DeclPath) -> RefusalKind
  ||| A tuple constraint's predicate reading what its own row does not hold.
  TupleNotRowLocal : (constraint : QualName) -> (reads : RowForeign) -> RefusalKind
  ||| A mutable relation's key that does not lead with its lock group's key.
  KeyOutsideLockGroup : (relation : QualName) -> (lockGroup : String) -> RefusalKind
  -- GZ05xx: queries
  ||| A rule whose negation reaches its own relation: no stratification exists.
  NotStratified : (cycle : NonEmpty QualName) -> RefusalKind
  ||| A query declared to yield exactly one row the engine cannot prove yields one.
  NotExactlyOne : (query : QualName) -> RefusalKind
  ||| An aggregation over a group the engine cannot prove non-empty, where the result requires one.
  EmptyGroup : (query : QualName) -> RefusalKind
  -- GZ06xx: writes
  ||| Two members of one write over one relation's key.
  TwoMembersOneKey : (relation : QualName) -> RefusalKind
  ||| A catalogue of writes the engine cannot prove robust against READ COMMITTED.
  NotRobust : (writes : NonEmpty QualName) -> RefusalKind
  -- GZ07xx: access
  ||| A program of a role the access proofs refuse.
  AccessRefused : (role : DeclPath) -> (program : DeclPath) -> (reason : AccessReason) -> RefusalKind
  ||| A policy reading a claim its claims declaration does not hold.
  ClaimNotDeclared : (claims : String) -> (claim : String) -> RefusalKind
  ||| A policy or program reading claims its principal does not hold.
  ClaimsNotHeld : (holder : DeclPath) -> (claims : QualName) -> RefusalKind
  -- GZ08xx: endpoints and flows
  ||| A den flow refused.
  FlowRefused : (flow : String) -> (refusal : FlowRefusal) -> RefusalKind
  ||| Two endpoints at one path.
  EndpointPathTwice : (path : String) -> RefusalKind
  ||| A route or tool calling a program its endpoint's principal does not name (no read or update entry of it).
  EndpointProgramOutsidePrincipal : (endpoint : DeclPath) -> (principal : DeclPath) -> (program : DeclPath) -> RefusalKind
  ||| An endpoint whose login role does not hold its principal.
  EndpointPrincipalNotInLogin : (endpoint : DeclPath) -> (principal : DeclPath) -> (login : DeclPath) -> RefusalKind
  -- GZ10xx: migrations
  ||| A relation or attribute the next snapshot loses that no `--drop` names.
  DropNotAuthorized : (relation : QualName) -> (part : AttributePart) -> RefusalKind
  ||| A `--rename` the plan never used.
  RenameUnused : (from : String) -> (to : String) -> RefusalKind
  ||| A `--drop` the plan never used.
  DropUnused : (name : String) -> RefusalKind
  ||| A `--fill` the plan never used.
  FillUnused : (attribute : String) -> RefusalKind
  ||| An attribute added to a relation that holds rows, with no constant, computed value or `--fill`.
  AttributeNeedsFill : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A rename between names of different classes (a relation to an attribute, or back).
  RenameAcrossClasses : (from : String) -> (to : String) -> RefusalKind
  ||| A change with no online schedule (PostgreSQL rewrites the table under ACCESS EXCLUSIVE).
  ChangeNotOnline : (relation : QualName) -> (attribute : String) -> (change : String) -> RefusalKind
  ||| A name given twice among the renames, drops or fills.
  AuthorizationNameTwice : (member : String) -> (name : String) -> RefusalKind
  ||| A name both renamed and dropped, or renamed and filled.
  AuthorizationConflict : (name : String) -> RefusalKind
  ||| A rename of a name to itself.
  RenameToItself : (name : String) -> RefusalKind
  ||| An authorization member of the wrong shape (not `<schema>.<relation>[.<attribute>]`, a fill naming a
  ||| relation, an object where a list is due).
  AuthorizationMalformed : (detail : String) -> RefusalKind
  ||| The installation's committed snapshot does not read as Next's snapshot format at the refusal's node (InSnapshot):
  ||| what was expected there.
  SnapshotUnreadable : (expected : String) -> RefusalKind
  ||| A `--fill` whose value is an object or an array, where a fill is one scalar literal.
  FillNotScalar : (attribute : String) -> RefusalKind

||| Where a refusal stands: a node of the schema description (its path under `description`), a value of the
||| request's migration authorization (`--rename`, `--drop`, `--fill`), a node of the committed snapshot, or a
||| declaration of an Idris program.
public export
data RefusalAt : Type where
  InDescription : JsonPath -> RefusalAt
  InAuthorization : JsonPath -> RefusalAt
  InSnapshot : JsonPath -> RefusalAt
  ||| A declaration of an Idris program, refused while the Idris API builds its description, before any node of
  ||| it has a path.
  InDeclaration : DeclPath -> RefusalAt

||| A refusal: what was refused, and where.
public export
record Refusal where
  constructor MkRefusal
  at : RefusalAt
  kind : RefusalKind

||| An internal compiler error: the engine's own bug (an unproved obligation the checker should have refused, a missed
||| index), never the author's.
public export
record Ice where
  constructor MkIce
  iceMessage : String

||| A refusal code's number: four decimal digits.
public export
CodeNumber : Type
CodeNumber = Below32 10000

||| Every refusal code and the one kind that owns it. A kind's code is stated against this table (`coded`), and the
||| table's codes are proved distinct (`codesDistinct`), so two kinds on one code do not compile.
public export
refusalCodes : List (Bits32, String)
refusalCodes =
  [ (90, "NotImplemented")
  , (101, "NothingGiven")
  , (102, "InvalidLiteral")
  , (103, "UnknownAttribute")
  , (104, "DeclaredTwice")
  , (105, "UnknownDeclaration")
  , (106, "NameTooLong")
  , (120, "IdentifierCollision")
  , (91, "ResourceBound")
  , (520, "PartialOperation")
  , (521, "UnstatedKey")
  , (522, "MissingDiscriminant")
  , (523, "AggregateOverProjection")
  , (107, "ReservedName")
  , (108, "UnknownBaseLayer")
  , (109, "LayerCycle")
  , (110, "UnreachableLayer")
  , (111, "NotAUserName")
  , (901, "PrivateAcrossInstallations")
  , (902, "NotARecipient")
  , (903, "PublishedDomainChanged")
  , (904, "PublishedKeyUnused")
  , (112, "DerivedNameTooLong")
  , (201, "DuplicateAttribute")
  , (202, "AttributeNotCallerWritten")
  , (203, "AttributeNotUpdatable")
  , (204, "RelationNotMutable")
  , (205, "TypeMismatch")
  , (206, "LiteralOutsideRefinement")
  , (207, "LiteralNotNfc")
  , (208, "PatternRefused")
  , (209, "NumericTypmodOutOfRange")
  , (210, "VectorDimensionsOutOfRange")
  , (211, "ComputedNotRowLocal")
  , (225, "ComputeAtTypes")
  , (226, "ShardCountNotLiteral")
  , (227, "ShardCountOutOfRange")
  , (228, "ShardNothingToShard")
  , (229, "UnavailableUnderInstaller")
  , (230, "WatchFreshnessNotPositive")
  , (212, "RefinementNotValueLocal")
  , (231, "RangeOverNonInterval")
  , (232, "OverlapNotRange")
  , (214, "PositionRefused")
  , (215, "PatternTooCostly")
  , (216, "TransactionTimeNotTimestamp")
  , (217, "StampNotMicros")
  , (218, "PredecessorNotNatural")
  , (219, "StampOutsideKey")
  , (220, "StampChildless")
  , (221, "StampUnreached")
  , (222, "StampClockDisagrees")
  , (223, "WatchReadsClock")
  , (224, "WatchCallsFunction")
  , (301, "KeyTooWide")
  , (302, "UnboundedKeyText")
  , (303, "KeyRepeatsAttribute")
  , (304, "KeyTooManyAttributes")
  , (305, "UndigestedText")
  , (306, "KeyOverFloat")
  , (401, "InclusionDependencyUnindexed")
  , (402, "InclusionDependencyTypes")
  , (403, "KeyOutsideLockGroup")
  , (404, "InclusionDependencyArity")
  , (405, "ConstraintCheckScans")
  , (406, "ConstraintCheckNotIncremental")
  , (407, "TupleNotRowLocal")
  , (501, "NotStratified")
  , (502, "NotExactlyOne")
  , (503, "EmptyGroup")
  , (601, "TwoMembersOneKey")
  , (602, "NotRobust")
  , (701, "AccessRefused.ReadOutsideView")
  , (702, "AccessRefused.NoReadPolicy")
  , (703, "AccessRefused.NoWritePolicy")
  , (704, "AccessRefused.ImageOutside")
  , (705, "AccessRefused.AttributesOutside")
  , (706, "AccessRefused.CascadeOutside")
  , (707, "AccessRefused.ExistenceChannel")
  , (708, "AccessRefused.ConflictSelectUnsafe")
  , (709, "AccessRefused.AppToolWrites")
  , (710, "AccessRefused.UndeclaredRelease")
  , (711, "AccessRefused.UnguardedRelease")
  , (712, "ClaimNotDeclared")
  , (713, "ClaimsNotHeld")
  , (801, "EndpointPathTwice")
  , (802, "EndpointProgramOutsidePrincipal")
  , (803, "EndpointPrincipalNotInLogin")
  , (810, "FlowRefused")
  , (1001, "DropNotAuthorized")
  , (1002, "RenameUnused")
  , (1003, "DropUnused")
  , (1004, "FillUnused")
  , (1005, "AttributeNeedsFill")
  , (1006, "RenameAcrossClasses")
  , (1007, "ChangeNotOnline")
  , (1008, "FillNotScalar")
  , (1009, "AuthorizationNameTwice")
  , (1010, "AuthorizationConflict")
  , (1011, "RenameToItself")
  , (1012, "AuthorizationMalformed")
  , (1013, "SnapshotUnreadable") ]

public export
listedCode : Bits32 -> String -> List (Bits32, String) -> Bool
listedCode _ _ [] = False
listedCode n k ((m, j) :: rest) = if andB (m == n) (j == k) then True else listedCode n k rest

public export
codeFree : Bits32 -> List (Bits32, String) -> Bool
codeFree _ [] = True
codeFree n ((m, _) :: rest) = andB (m /= n) (codeFree n rest)

public export
distinctCodes : List (Bits32, String) -> Bool
distinctCodes [] = True
distinctCodes ((n, _) :: rest) = andB (codeFree n rest) (distinctCodes rest)

0 codesDistinct : distinctCodes Grizzle.Refusal.refusalCodes = True
codesDistinct = Refl

-- A kind's code, as the table of refusal codes states it.
coded : (n : Bits32) -> (kind : String) -> (0 _ : listedCode n kind Grizzle.Refusal.refusalCodes = True) -> (0 _ : (n < 10000) = True)
     -> Below32 10000
coded n _ _ lt = MkBelow32 n lt

||| A refusal's code number: `GZ` and these four digits.
export
refusalCodeNumber : RefusalKind -> CodeNumber
refusalCodeNumber (NotImplemented _) = coded 90 "NotImplemented" Refl Refl
refusalCodeNumber (NothingGiven _) = coded 101 "NothingGiven" Refl Refl
refusalCodeNumber (InvalidLiteral _ _) = coded 102 "InvalidLiteral" Refl Refl
refusalCodeNumber (UnknownAttribute _ _ _) = coded 103 "UnknownAttribute" Refl Refl
refusalCodeNumber (DeclaredTwice _ _ _) = coded 104 "DeclaredTwice" Refl Refl
refusalCodeNumber (UnknownDeclaration _ _ _) = coded 105 "UnknownDeclaration" Refl Refl
refusalCodeNumber (NameTooLong _) = coded 106 "NameTooLong" Refl Refl
refusalCodeNumber (IdentifierCollision _ _ _) = coded 120 "IdentifierCollision" Refl Refl
refusalCodeNumber (ResourceBound _ _ _ _ _) = coded 91 "ResourceBound" Refl Refl
refusalCodeNumber (PartialOperation _ _) = coded 520 "PartialOperation" Refl Refl
refusalCodeNumber (UnstatedKey _ _) = coded 521 "UnstatedKey" Refl Refl
refusalCodeNumber (MissingDiscriminant _) = coded 522 "MissingDiscriminant" Refl Refl
refusalCodeNumber (AggregateOverProjection _ _ _) = coded 523 "AggregateOverProjection" Refl Refl
refusalCodeNumber (ReservedName _ _) = coded 107 "ReservedName" Refl Refl
refusalCodeNumber (UnknownBaseLayer _) = coded 108 "UnknownBaseLayer" Refl Refl
refusalCodeNumber (LayerCycle _) = coded 109 "LayerCycle" Refl Refl
refusalCodeNumber (UnreachableLayer _) = coded 110 "UnreachableLayer" Refl Refl
refusalCodeNumber (NotAUserName _ _) = coded 111 "NotAUserName" Refl Refl
refusalCodeNumber (PrivateAcrossInstallations _ _ _) = coded 901 "PrivateAcrossInstallations" Refl Refl
refusalCodeNumber (NotARecipient _ _ _ _) = coded 902 "NotARecipient" Refl Refl
refusalCodeNumber (PublishedDomainChanged _ _ _ _) = coded 903 "PublishedDomainChanged" Refl Refl
refusalCodeNumber (PublishedKeyUnused _ _ _) = coded 904 "PublishedKeyUnused" Refl Refl
refusalCodeNumber (DerivedNameTooLong _ _) = coded 112 "DerivedNameTooLong" Refl Refl
refusalCodeNumber (DuplicateAttribute _ _) = coded 201 "DuplicateAttribute" Refl Refl
refusalCodeNumber (AttributeNotCallerWritten _ _) = coded 202 "AttributeNotCallerWritten" Refl Refl
refusalCodeNumber (AttributeNotUpdatable _ _) = coded 203 "AttributeNotUpdatable" Refl Refl
refusalCodeNumber (RelationNotMutable _) = coded 204 "RelationNotMutable" Refl Refl
refusalCodeNumber (TypeMismatch _ _) = coded 205 "TypeMismatch" Refl Refl
refusalCodeNumber (LiteralOutsideRefinement _ _) = coded 206 "LiteralOutsideRefinement" Refl Refl
refusalCodeNumber (LiteralNotNfc _) = coded 207 "LiteralNotNfc" Refl Refl
refusalCodeNumber (PatternRefused _ _) = coded 208 "PatternRefused" Refl Refl
refusalCodeNumber (NumericTypmodOutOfRange _ _) = coded 209 "NumericTypmodOutOfRange" Refl Refl
refusalCodeNumber (VectorDimensionsOutOfRange _) = coded 210 "VectorDimensionsOutOfRange" Refl Refl
refusalCodeNumber (ComputedNotRowLocal _ _ _) = coded 211 "ComputedNotRowLocal" Refl Refl
refusalCodeNumber (ComputeAtTypes _ _) = coded 225 "ComputeAtTypes" Refl Refl
refusalCodeNumber ShardCountNotLiteral = coded 226 "ShardCountNotLiteral" Refl Refl
refusalCodeNumber (ShardCountOutOfRange _) = coded 227 "ShardCountOutOfRange" Refl Refl
refusalCodeNumber ShardNothingToShard = coded 228 "ShardNothingToShard" Refl Refl
refusalCodeNumber (UnavailableUnderInstaller _ _) = coded 229 "UnavailableUnderInstaller" Refl Refl
refusalCodeNumber (WatchFreshnessNotPositive _) = coded 230 "WatchFreshnessNotPositive" Refl Refl
refusalCodeNumber (PositionRefused _ _ _) = coded 214 "PositionRefused" Refl Refl
refusalCodeNumber (RefinementNotValueLocal _ _) = coded 212 "RefinementNotValueLocal" Refl Refl
refusalCodeNumber (RangeOverNonInterval _) = coded 231 "RangeOverNonInterval" Refl Refl
refusalCodeNumber (OverlapNotRange _ _) = coded 232 "OverlapNotRange" Refl Refl
refusalCodeNumber (PatternTooCostly _ _) = coded 215 "PatternTooCostly" Refl Refl
refusalCodeNumber (TransactionTimeNotTimestamp _ _) = coded 216 "TransactionTimeNotTimestamp" Refl Refl
refusalCodeNumber (StampNotMicros _ _) = coded 217 "StampNotMicros" Refl Refl
refusalCodeNumber (PredecessorNotNatural _ _) = coded 218 "PredecessorNotNatural" Refl Refl
refusalCodeNumber (StampOutsideKey _ _) = coded 219 "StampOutsideKey" Refl Refl
refusalCodeNumber (StampChildless _ _) = coded 220 "StampChildless" Refl Refl
refusalCodeNumber (StampUnreached _ _) = coded 221 "StampUnreached" Refl Refl
refusalCodeNumber (StampClockDisagrees _ _) = coded 222 "StampClockDisagrees" Refl Refl
refusalCodeNumber (WatchReadsClock _) = coded 223 "WatchReadsClock" Refl Refl
refusalCodeNumber (WatchCallsFunction _ _) = coded 224 "WatchCallsFunction" Refl Refl
refusalCodeNumber (KeyTooWide _ _ _ _ _) = coded 301 "KeyTooWide" Refl Refl
refusalCodeNumber (UnboundedKeyText _ _) = coded 302 "UnboundedKeyText" Refl Refl
refusalCodeNumber (KeyRepeatsAttribute _ _) = coded 303 "KeyRepeatsAttribute" Refl Refl
refusalCodeNumber (KeyTooManyAttributes _ _ _ _) = coded 304 "KeyTooManyAttributes" Refl Refl
refusalCodeNumber (UndigestedText _ _) = coded 305 "UndigestedText" Refl Refl
refusalCodeNumber (KeyOverFloat _ _) = coded 306 "KeyOverFloat" Refl Refl
refusalCodeNumber (InclusionDependencyUnindexed _ _) = coded 401 "InclusionDependencyUnindexed" Refl Refl
refusalCodeNumber (InclusionDependencyTypes _ _ _) = coded 402 "InclusionDependencyTypes" Refl Refl
refusalCodeNumber (KeyOutsideLockGroup _ _) = coded 403 "KeyOutsideLockGroup" Refl Refl
refusalCodeNumber (InclusionDependencyArity _ _) = coded 404 "InclusionDependencyArity" Refl Refl
refusalCodeNumber (ConstraintCheckScans _ _ _) = coded 405 "ConstraintCheckScans" Refl Refl
refusalCodeNumber (ConstraintCheckNotIncremental _ _) = coded 406 "ConstraintCheckNotIncremental" Refl Refl
refusalCodeNumber (TupleNotRowLocal _ _) = coded 407 "TupleNotRowLocal" Refl Refl
refusalCodeNumber (NotStratified _) = coded 501 "NotStratified" Refl Refl
refusalCodeNumber (NotExactlyOne _) = coded 502 "NotExactlyOne" Refl Refl
refusalCodeNumber (EmptyGroup _) = coded 503 "EmptyGroup" Refl Refl
refusalCodeNumber (TwoMembersOneKey _) = coded 601 "TwoMembersOneKey" Refl Refl
refusalCodeNumber (NotRobust _) = coded 602 "NotRobust" Refl Refl
refusalCodeNumber (AccessRefused _ _ (ReadOutsideView _ _ _)) = coded 701 "AccessRefused.ReadOutsideView" Refl Refl
refusalCodeNumber (AccessRefused _ _ (NoReadPolicy _)) = coded 702 "AccessRefused.NoReadPolicy" Refl Refl
refusalCodeNumber (AccessRefused _ _ (NoWritePolicy _ _)) = coded 703 "AccessRefused.NoWritePolicy" Refl Refl
refusalCodeNumber (AccessRefused _ _ (ImageOutside _ _ _)) = coded 704 "AccessRefused.ImageOutside" Refl Refl
refusalCodeNumber (AccessRefused _ _ (AttributesOutside _ _ _)) = coded 705 "AccessRefused.AttributesOutside" Refl Refl
refusalCodeNumber (AccessRefused _ _ (CascadeOutside _ _ _)) = coded 706 "AccessRefused.CascadeOutside" Refl Refl
refusalCodeNumber (AccessRefused _ _ (ExistenceChannel _ _)) = coded 707 "AccessRefused.ExistenceChannel" Refl Refl
refusalCodeNumber (AccessRefused _ _ (ConflictSelectUnsafe _ _)) = coded 708 "AccessRefused.ConflictSelectUnsafe" Refl Refl
refusalCodeNumber (AccessRefused _ _ (AppToolWrites _)) = coded 709 "AccessRefused.AppToolWrites" Refl Refl
refusalCodeNumber (AccessRefused _ _ (UndeclaredRelease _)) = coded 710 "AccessRefused.UndeclaredRelease" Refl Refl
refusalCodeNumber (AccessRefused _ _ (UnguardedRelease _)) = coded 711 "AccessRefused.UnguardedRelease" Refl Refl
refusalCodeNumber (ClaimNotDeclared _ _) = coded 712 "ClaimNotDeclared" Refl Refl
refusalCodeNumber (ClaimsNotHeld _ _) = coded 713 "ClaimsNotHeld" Refl Refl
refusalCodeNumber (EndpointPathTwice _) = coded 801 "EndpointPathTwice" Refl Refl
refusalCodeNumber (EndpointProgramOutsidePrincipal _ _ _) = coded 802 "EndpointProgramOutsidePrincipal" Refl Refl
refusalCodeNumber (EndpointPrincipalNotInLogin _ _ _) = coded 803 "EndpointPrincipalNotInLogin" Refl Refl
refusalCodeNumber (FlowRefused _ _) = coded 810 "FlowRefused" Refl Refl
refusalCodeNumber (DropNotAuthorized _ _) = coded 1001 "DropNotAuthorized" Refl Refl
refusalCodeNumber (RenameUnused _ _) = coded 1002 "RenameUnused" Refl Refl
refusalCodeNumber (DropUnused _) = coded 1003 "DropUnused" Refl Refl
refusalCodeNumber (FillUnused _) = coded 1004 "FillUnused" Refl Refl
refusalCodeNumber (AttributeNeedsFill _ _) = coded 1005 "AttributeNeedsFill" Refl Refl
refusalCodeNumber (RenameAcrossClasses _ _) = coded 1006 "RenameAcrossClasses" Refl Refl
refusalCodeNumber (ChangeNotOnline _ _ _) = coded 1007 "ChangeNotOnline" Refl Refl
refusalCodeNumber (FillNotScalar _) = coded 1008 "FillNotScalar" Refl Refl
refusalCodeNumber (AuthorizationNameTwice _ _) = coded 1009 "AuthorizationNameTwice" Refl Refl
refusalCodeNumber (AuthorizationConflict _) = coded 1010 "AuthorizationConflict" Refl Refl
refusalCodeNumber (RenameToItself _) = coded 1011 "RenameToItself" Refl Refl
refusalCodeNumber (AuthorizationMalformed _) = coded 1012 "AuthorizationMalformed" Refl Refl
refusalCodeNumber (SnapshotUnreadable _) = coded 1013 "SnapshotUnreadable" Refl Refl

digitChar : Bits32 -> Char
digitChar d = chr (cast d + 48)

||| A code's text: `GZ` and its four decimal digits.
export
codeText : CodeNumber -> String
codeText (MkBelow32 n _) =
  let d0 = n `div` 1000
      d1 = (n `div` 100) `mod` 10
      d2 = (n `div` 10) `mod` 10
      d3 = n `mod` 10
   in pack ['G', 'Z', digitChar d0, digitChar d1, digitChar d2, digitChar d3]

||| A refusal's code: `GZ` and four digits.
export
refusalCode : Refusal -> String
refusalCode r = codeText (refusalCodeNumber (kind r))

------------------------------------------------------------------------------
-- The one result of every deciding pass
------------------------------------------------------------------------------

||| What a pass decides: its result, the author's refusals (every one it found, each at its node), or an internal
||| compiler error.
public export
data Outcome : Type -> Type where
  Done : a -> Outcome a
  Refused : NonEmpty Refusal -> Outcome a
  Internal : Ice -> Outcome a

export
andThen : Outcome a -> (a -> Outcome b) -> Outcome b
andThen (Done x) f = f x
andThen (Refused rs) _ = Refused rs
andThen (Internal i) _ = Internal i

export
mapOutcome : (a -> b) -> Outcome a -> Outcome b
mapOutcome f (Done x) = Done (f x)
mapOutcome _ (Refused rs) = Refused rs
mapOutcome _ (Internal i) = Internal i

namespace CertainResult
  ||| The result of a pass that cannot refuse the author but can detect its own bug: a value, or an internal error.
  public export
  data Certain : Type -> Type where
    Sure : a -> Certain a
    Internal : Ice -> Certain a

  export
  andThen : Certain a -> (a -> Certain b) -> Certain b
  andThen (Sure x) f = f x
  andThen (Internal i) _ = Internal i

  export
  mapCertain : (a -> b) -> Certain a -> Certain b
  mapCertain f (Sure x) = Sure (f x)
  mapCertain _ (Internal i) = Internal i

  ||| A pass over every element, until an internal error, which wins.
  export
  gatherAll : (a -> Certain b) -> List a -> Certain (List b)
  gatherAll f xs = go xs []
    where
      go : List a -> List b -> Certain (List b)
      go [] acc = Sure (reverse acc)
      go (y :: ys) acc = case f y of
        Sure z => go ys (z :: acc)
        Internal i => Internal i

  ||| A certain result read where a pass may refuse.
  export
  asOutcome : Certain a -> Outcome a
  asOutcome (Sure x) = Done x
  asOutcome (Internal i) = Grizzle.Refusal.Internal i

||| Both outcomes, each decided on its own: every refusal of both is kept, in order; an internal error wins.
export
both : Outcome a -> Outcome b -> Outcome (a, b)
both (Internal i) _ = Internal i
both _ (Internal i) = Internal i
both (Done x) (Done y) = Done (x, y)
both (Refused rs) (Done _) = Refused rs
both (Done _) (Refused rs) = Refused rs
both (Refused rs) (Refused ss) = Refused (rs <+> ss)

||| The refusals and internal errors of several checks, gathered: the one way to collect them. Opaque, so nothing reads
||| a gather's refusals apart from its internal errors; closing it answers the first internal error if there is one,
||| else every refusal in order, else the continuation. An internal error is never dropped because another node was
||| refused.
export
record Gathered where
  constructor MkGathered
  ices : List Ice
  refusals : List Refusal

export
Semigroup Gathered where
  MkGathered a r <+> MkGathered b q = MkGathered (a ++ b) (r ++ q)

export
Monoid Gathered where
  neutral = MkGathered [] []

||| An outcome's refusals or internal error (a Done one gathers nothing).
export
gathered : Outcome a -> Gathered
gathered (Done _) = MkGathered [] []
gathered (Refused (MkNonEmpty r rs)) = MkGathered [] (r :: rs)
gathered (Internal i) = MkGathered [i] []

||| Refusals decided outside any outcome.
export
refusing : List Refusal -> Gathered
refusing rs = MkGathered [] rs

||| Whether a gather holds nothing: no internal error and no refusal.
export
isClear : Gathered -> Bool
isClear (MkGathered [] []) = True
isClear _ = False

||| A gather closed: its first internal error, else its refusals, else the continuation.
export
closeWith : Gathered -> Lazy (Outcome a) -> Outcome a
closeWith (MkGathered (i :: _) _) _ = Internal i
closeWith (MkGathered [] (r :: rs)) _ = Refused (MkNonEmpty r rs)
closeWith (MkGathered [] []) k = k

||| A pass over every element: each runs (until an internal error, which wins), every refusal is gathered in order.
export
gatherAll : (a -> Outcome b) -> List a -> Outcome (List b)
gatherAll f xs = done xs []
  where
    -- every refusal after the first, reversed
    refused : List a -> Refusal -> List Refusal -> Outcome (List b)
    refused [] r rest = Refused (MkNonEmpty r (reverse rest))
    refused (y :: ys) r rest = case f y of
      Done _ => refused ys r rest
      Refused (MkNonEmpty r' rs) => refused ys r (reverseOnto (r' :: rest) rs)
      Internal i => Internal i
    done : List a -> List b -> Outcome (List b)
    done [] acc = Done (reverse acc)
    done (y :: ys) acc = case f y of
      Done z => done ys (z :: acc)
      Refused (MkNonEmpty r rs) => refused ys r (reverse rs)
      Internal i => Internal i
