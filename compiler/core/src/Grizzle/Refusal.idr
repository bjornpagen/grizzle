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

||| A refusal code's owner: one tag per code, so per refusal kind, with each reason of AccessRefused its own.
public export
data RefusalTag : Type where
  TagNotImplemented : RefusalTag
  TagNothingGiven : RefusalTag
  TagInvalidLiteral : RefusalTag
  TagUnknownAttribute : RefusalTag
  TagDeclaredTwice : RefusalTag
  TagUnknownDeclaration : RefusalTag
  TagNameTooLong : RefusalTag
  TagIdentifierCollision : RefusalTag
  TagResourceBound : RefusalTag
  TagPartialOperation : RefusalTag
  TagUnstatedKey : RefusalTag
  TagMissingDiscriminant : RefusalTag
  TagAggregateOverProjection : RefusalTag
  TagReservedName : RefusalTag
  TagUnknownBaseLayer : RefusalTag
  TagLayerCycle : RefusalTag
  TagUnreachableLayer : RefusalTag
  TagNotAUserName : RefusalTag
  TagPrivateAcrossInstallations : RefusalTag
  TagNotARecipient : RefusalTag
  TagPublishedDomainChanged : RefusalTag
  TagPublishedKeyUnused : RefusalTag
  TagDerivedNameTooLong : RefusalTag
  TagDuplicateAttribute : RefusalTag
  TagAttributeNotCallerWritten : RefusalTag
  TagAttributeNotUpdatable : RefusalTag
  TagRelationNotMutable : RefusalTag
  TagTypeMismatch : RefusalTag
  TagLiteralOutsideRefinement : RefusalTag
  TagLiteralNotNfc : RefusalTag
  TagPatternRefused : RefusalTag
  TagNumericTypmodOutOfRange : RefusalTag
  TagVectorDimensionsOutOfRange : RefusalTag
  TagComputedNotRowLocal : RefusalTag
  TagComputeAtTypes : RefusalTag
  TagShardCountNotLiteral : RefusalTag
  TagShardCountOutOfRange : RefusalTag
  TagShardNothingToShard : RefusalTag
  TagUnavailableUnderInstaller : RefusalTag
  TagWatchFreshnessNotPositive : RefusalTag
  TagRefinementNotValueLocal : RefusalTag
  TagRangeOverNonInterval : RefusalTag
  TagOverlapNotRange : RefusalTag
  TagPositionRefused : RefusalTag
  TagPatternTooCostly : RefusalTag
  TagTransactionTimeNotTimestamp : RefusalTag
  TagStampNotMicros : RefusalTag
  TagPredecessorNotNatural : RefusalTag
  TagStampOutsideKey : RefusalTag
  TagStampChildless : RefusalTag
  TagStampUnreached : RefusalTag
  TagStampClockDisagrees : RefusalTag
  TagWatchReadsClock : RefusalTag
  TagWatchCallsFunction : RefusalTag
  TagKeyTooWide : RefusalTag
  TagUnboundedKeyText : RefusalTag
  TagKeyRepeatsAttribute : RefusalTag
  TagKeyTooManyAttributes : RefusalTag
  TagUndigestedText : RefusalTag
  TagKeyOverFloat : RefusalTag
  TagInclusionDependencyUnindexed : RefusalTag
  TagInclusionDependencyTypes : RefusalTag
  TagKeyOutsideLockGroup : RefusalTag
  TagInclusionDependencyArity : RefusalTag
  TagConstraintCheckScans : RefusalTag
  TagConstraintCheckNotIncremental : RefusalTag
  TagTupleNotRowLocal : RefusalTag
  TagNotStratified : RefusalTag
  TagNotExactlyOne : RefusalTag
  TagEmptyGroup : RefusalTag
  TagTwoMembersOneKey : RefusalTag
  TagNotRobust : RefusalTag
  TagReadOutsideView : RefusalTag
  TagNoReadPolicy : RefusalTag
  TagNoWritePolicy : RefusalTag
  TagImageOutside : RefusalTag
  TagAttributesOutside : RefusalTag
  TagCascadeOutside : RefusalTag
  TagExistenceChannel : RefusalTag
  TagConflictSelectUnsafe : RefusalTag
  TagAppToolWrites : RefusalTag
  TagUndeclaredRelease : RefusalTag
  TagUnguardedRelease : RefusalTag
  TagClaimNotDeclared : RefusalTag
  TagClaimsNotHeld : RefusalTag
  TagEndpointPathTwice : RefusalTag
  TagEndpointProgramOutsidePrincipal : RefusalTag
  TagEndpointPrincipalNotInLogin : RefusalTag
  TagFlowRefused : RefusalTag
  TagDropNotAuthorized : RefusalTag
  TagRenameUnused : RefusalTag
  TagDropUnused : RefusalTag
  TagFillUnused : RefusalTag
  TagAttributeNeedsFill : RefusalTag
  TagRenameAcrossClasses : RefusalTag
  TagChangeNotOnline : RefusalTag
  TagFillNotScalar : RefusalTag
  TagAuthorizationNameTwice : RefusalTag
  TagAuthorizationConflict : RefusalTag
  TagRenameToItself : RefusalTag
  TagAuthorizationMalformed : RefusalTag
  TagSnapshotUnreadable : RefusalTag

||| Each tag's code number.
public export
tagCode : RefusalTag -> CodeNumber
tagCode TagNotImplemented = MkBelow32 90 Refl
tagCode TagNothingGiven = MkBelow32 101 Refl
tagCode TagInvalidLiteral = MkBelow32 102 Refl
tagCode TagUnknownAttribute = MkBelow32 103 Refl
tagCode TagDeclaredTwice = MkBelow32 104 Refl
tagCode TagUnknownDeclaration = MkBelow32 105 Refl
tagCode TagNameTooLong = MkBelow32 106 Refl
tagCode TagIdentifierCollision = MkBelow32 120 Refl
tagCode TagResourceBound = MkBelow32 91 Refl
tagCode TagPartialOperation = MkBelow32 520 Refl
tagCode TagUnstatedKey = MkBelow32 521 Refl
tagCode TagMissingDiscriminant = MkBelow32 522 Refl
tagCode TagAggregateOverProjection = MkBelow32 523 Refl
tagCode TagReservedName = MkBelow32 107 Refl
tagCode TagUnknownBaseLayer = MkBelow32 108 Refl
tagCode TagLayerCycle = MkBelow32 109 Refl
tagCode TagUnreachableLayer = MkBelow32 110 Refl
tagCode TagNotAUserName = MkBelow32 111 Refl
tagCode TagPrivateAcrossInstallations = MkBelow32 901 Refl
tagCode TagNotARecipient = MkBelow32 902 Refl
tagCode TagPublishedDomainChanged = MkBelow32 903 Refl
tagCode TagPublishedKeyUnused = MkBelow32 904 Refl
tagCode TagDerivedNameTooLong = MkBelow32 112 Refl
tagCode TagDuplicateAttribute = MkBelow32 201 Refl
tagCode TagAttributeNotCallerWritten = MkBelow32 202 Refl
tagCode TagAttributeNotUpdatable = MkBelow32 203 Refl
tagCode TagRelationNotMutable = MkBelow32 204 Refl
tagCode TagTypeMismatch = MkBelow32 205 Refl
tagCode TagLiteralOutsideRefinement = MkBelow32 206 Refl
tagCode TagLiteralNotNfc = MkBelow32 207 Refl
tagCode TagPatternRefused = MkBelow32 208 Refl
tagCode TagNumericTypmodOutOfRange = MkBelow32 209 Refl
tagCode TagVectorDimensionsOutOfRange = MkBelow32 210 Refl
tagCode TagComputedNotRowLocal = MkBelow32 211 Refl
tagCode TagComputeAtTypes = MkBelow32 225 Refl
tagCode TagShardCountNotLiteral = MkBelow32 226 Refl
tagCode TagShardCountOutOfRange = MkBelow32 227 Refl
tagCode TagShardNothingToShard = MkBelow32 228 Refl
tagCode TagUnavailableUnderInstaller = MkBelow32 229 Refl
tagCode TagWatchFreshnessNotPositive = MkBelow32 230 Refl
tagCode TagRefinementNotValueLocal = MkBelow32 212 Refl
tagCode TagRangeOverNonInterval = MkBelow32 231 Refl
tagCode TagOverlapNotRange = MkBelow32 232 Refl
tagCode TagPositionRefused = MkBelow32 214 Refl
tagCode TagPatternTooCostly = MkBelow32 215 Refl
tagCode TagTransactionTimeNotTimestamp = MkBelow32 216 Refl
tagCode TagStampNotMicros = MkBelow32 217 Refl
tagCode TagPredecessorNotNatural = MkBelow32 218 Refl
tagCode TagStampOutsideKey = MkBelow32 219 Refl
tagCode TagStampChildless = MkBelow32 220 Refl
tagCode TagStampUnreached = MkBelow32 221 Refl
tagCode TagStampClockDisagrees = MkBelow32 222 Refl
tagCode TagWatchReadsClock = MkBelow32 223 Refl
tagCode TagWatchCallsFunction = MkBelow32 224 Refl
tagCode TagKeyTooWide = MkBelow32 301 Refl
tagCode TagUnboundedKeyText = MkBelow32 302 Refl
tagCode TagKeyRepeatsAttribute = MkBelow32 303 Refl
tagCode TagKeyTooManyAttributes = MkBelow32 304 Refl
tagCode TagUndigestedText = MkBelow32 305 Refl
tagCode TagKeyOverFloat = MkBelow32 306 Refl
tagCode TagInclusionDependencyUnindexed = MkBelow32 401 Refl
tagCode TagInclusionDependencyTypes = MkBelow32 402 Refl
tagCode TagKeyOutsideLockGroup = MkBelow32 403 Refl
tagCode TagInclusionDependencyArity = MkBelow32 404 Refl
tagCode TagConstraintCheckScans = MkBelow32 405 Refl
tagCode TagConstraintCheckNotIncremental = MkBelow32 406 Refl
tagCode TagTupleNotRowLocal = MkBelow32 407 Refl
tagCode TagNotStratified = MkBelow32 501 Refl
tagCode TagNotExactlyOne = MkBelow32 502 Refl
tagCode TagEmptyGroup = MkBelow32 503 Refl
tagCode TagTwoMembersOneKey = MkBelow32 601 Refl
tagCode TagNotRobust = MkBelow32 602 Refl
tagCode TagReadOutsideView = MkBelow32 701 Refl
tagCode TagNoReadPolicy = MkBelow32 702 Refl
tagCode TagNoWritePolicy = MkBelow32 703 Refl
tagCode TagImageOutside = MkBelow32 704 Refl
tagCode TagAttributesOutside = MkBelow32 705 Refl
tagCode TagCascadeOutside = MkBelow32 706 Refl
tagCode TagExistenceChannel = MkBelow32 707 Refl
tagCode TagConflictSelectUnsafe = MkBelow32 708 Refl
tagCode TagAppToolWrites = MkBelow32 709 Refl
tagCode TagUndeclaredRelease = MkBelow32 710 Refl
tagCode TagUnguardedRelease = MkBelow32 711 Refl
tagCode TagClaimNotDeclared = MkBelow32 712 Refl
tagCode TagClaimsNotHeld = MkBelow32 713 Refl
tagCode TagEndpointPathTwice = MkBelow32 801 Refl
tagCode TagEndpointProgramOutsidePrincipal = MkBelow32 802 Refl
tagCode TagEndpointPrincipalNotInLogin = MkBelow32 803 Refl
tagCode TagFlowRefused = MkBelow32 810 Refl
tagCode TagDropNotAuthorized = MkBelow32 1001 Refl
tagCode TagRenameUnused = MkBelow32 1002 Refl
tagCode TagDropUnused = MkBelow32 1003 Refl
tagCode TagFillUnused = MkBelow32 1004 Refl
tagCode TagAttributeNeedsFill = MkBelow32 1005 Refl
tagCode TagRenameAcrossClasses = MkBelow32 1006 Refl
tagCode TagChangeNotOnline = MkBelow32 1007 Refl
tagCode TagFillNotScalar = MkBelow32 1008 Refl
tagCode TagAuthorizationNameTwice = MkBelow32 1009 Refl
tagCode TagAuthorizationConflict = MkBelow32 1010 Refl
tagCode TagRenameToItself = MkBelow32 1011 Refl
tagCode TagAuthorizationMalformed = MkBelow32 1012 Refl
tagCode TagSnapshotUnreadable = MkBelow32 1013 Refl

||| What a code number names: the tag owning it, or no tag.
public export
data CodeOwner : Type where
  OwnedBy : RefusalTag -> CodeOwner
  Ownerless : CodeOwner

||| The tag owning a code number: tagCode's left inverse.
public export
codeOwner : Bits32 -> CodeOwner
codeOwner 90 = OwnedBy TagNotImplemented
codeOwner 101 = OwnedBy TagNothingGiven
codeOwner 102 = OwnedBy TagInvalidLiteral
codeOwner 103 = OwnedBy TagUnknownAttribute
codeOwner 104 = OwnedBy TagDeclaredTwice
codeOwner 105 = OwnedBy TagUnknownDeclaration
codeOwner 106 = OwnedBy TagNameTooLong
codeOwner 120 = OwnedBy TagIdentifierCollision
codeOwner 91 = OwnedBy TagResourceBound
codeOwner 520 = OwnedBy TagPartialOperation
codeOwner 521 = OwnedBy TagUnstatedKey
codeOwner 522 = OwnedBy TagMissingDiscriminant
codeOwner 523 = OwnedBy TagAggregateOverProjection
codeOwner 107 = OwnedBy TagReservedName
codeOwner 108 = OwnedBy TagUnknownBaseLayer
codeOwner 109 = OwnedBy TagLayerCycle
codeOwner 110 = OwnedBy TagUnreachableLayer
codeOwner 111 = OwnedBy TagNotAUserName
codeOwner 901 = OwnedBy TagPrivateAcrossInstallations
codeOwner 902 = OwnedBy TagNotARecipient
codeOwner 903 = OwnedBy TagPublishedDomainChanged
codeOwner 904 = OwnedBy TagPublishedKeyUnused
codeOwner 112 = OwnedBy TagDerivedNameTooLong
codeOwner 201 = OwnedBy TagDuplicateAttribute
codeOwner 202 = OwnedBy TagAttributeNotCallerWritten
codeOwner 203 = OwnedBy TagAttributeNotUpdatable
codeOwner 204 = OwnedBy TagRelationNotMutable
codeOwner 205 = OwnedBy TagTypeMismatch
codeOwner 206 = OwnedBy TagLiteralOutsideRefinement
codeOwner 207 = OwnedBy TagLiteralNotNfc
codeOwner 208 = OwnedBy TagPatternRefused
codeOwner 209 = OwnedBy TagNumericTypmodOutOfRange
codeOwner 210 = OwnedBy TagVectorDimensionsOutOfRange
codeOwner 211 = OwnedBy TagComputedNotRowLocal
codeOwner 225 = OwnedBy TagComputeAtTypes
codeOwner 226 = OwnedBy TagShardCountNotLiteral
codeOwner 227 = OwnedBy TagShardCountOutOfRange
codeOwner 228 = OwnedBy TagShardNothingToShard
codeOwner 229 = OwnedBy TagUnavailableUnderInstaller
codeOwner 230 = OwnedBy TagWatchFreshnessNotPositive
codeOwner 212 = OwnedBy TagRefinementNotValueLocal
codeOwner 231 = OwnedBy TagRangeOverNonInterval
codeOwner 232 = OwnedBy TagOverlapNotRange
codeOwner 214 = OwnedBy TagPositionRefused
codeOwner 215 = OwnedBy TagPatternTooCostly
codeOwner 216 = OwnedBy TagTransactionTimeNotTimestamp
codeOwner 217 = OwnedBy TagStampNotMicros
codeOwner 218 = OwnedBy TagPredecessorNotNatural
codeOwner 219 = OwnedBy TagStampOutsideKey
codeOwner 220 = OwnedBy TagStampChildless
codeOwner 221 = OwnedBy TagStampUnreached
codeOwner 222 = OwnedBy TagStampClockDisagrees
codeOwner 223 = OwnedBy TagWatchReadsClock
codeOwner 224 = OwnedBy TagWatchCallsFunction
codeOwner 301 = OwnedBy TagKeyTooWide
codeOwner 302 = OwnedBy TagUnboundedKeyText
codeOwner 303 = OwnedBy TagKeyRepeatsAttribute
codeOwner 304 = OwnedBy TagKeyTooManyAttributes
codeOwner 305 = OwnedBy TagUndigestedText
codeOwner 306 = OwnedBy TagKeyOverFloat
codeOwner 401 = OwnedBy TagInclusionDependencyUnindexed
codeOwner 402 = OwnedBy TagInclusionDependencyTypes
codeOwner 403 = OwnedBy TagKeyOutsideLockGroup
codeOwner 404 = OwnedBy TagInclusionDependencyArity
codeOwner 405 = OwnedBy TagConstraintCheckScans
codeOwner 406 = OwnedBy TagConstraintCheckNotIncremental
codeOwner 407 = OwnedBy TagTupleNotRowLocal
codeOwner 501 = OwnedBy TagNotStratified
codeOwner 502 = OwnedBy TagNotExactlyOne
codeOwner 503 = OwnedBy TagEmptyGroup
codeOwner 601 = OwnedBy TagTwoMembersOneKey
codeOwner 602 = OwnedBy TagNotRobust
codeOwner 701 = OwnedBy TagReadOutsideView
codeOwner 702 = OwnedBy TagNoReadPolicy
codeOwner 703 = OwnedBy TagNoWritePolicy
codeOwner 704 = OwnedBy TagImageOutside
codeOwner 705 = OwnedBy TagAttributesOutside
codeOwner 706 = OwnedBy TagCascadeOutside
codeOwner 707 = OwnedBy TagExistenceChannel
codeOwner 708 = OwnedBy TagConflictSelectUnsafe
codeOwner 709 = OwnedBy TagAppToolWrites
codeOwner 710 = OwnedBy TagUndeclaredRelease
codeOwner 711 = OwnedBy TagUnguardedRelease
codeOwner 712 = OwnedBy TagClaimNotDeclared
codeOwner 713 = OwnedBy TagClaimsNotHeld
codeOwner 801 = OwnedBy TagEndpointPathTwice
codeOwner 802 = OwnedBy TagEndpointProgramOutsidePrincipal
codeOwner 803 = OwnedBy TagEndpointPrincipalNotInLogin
codeOwner 810 = OwnedBy TagFlowRefused
codeOwner 1001 = OwnedBy TagDropNotAuthorized
codeOwner 1002 = OwnedBy TagRenameUnused
codeOwner 1003 = OwnedBy TagDropUnused
codeOwner 1004 = OwnedBy TagFillUnused
codeOwner 1005 = OwnedBy TagAttributeNeedsFill
codeOwner 1006 = OwnedBy TagRenameAcrossClasses
codeOwner 1007 = OwnedBy TagChangeNotOnline
codeOwner 1008 = OwnedBy TagFillNotScalar
codeOwner 1009 = OwnedBy TagAuthorizationNameTwice
codeOwner 1010 = OwnedBy TagAuthorizationConflict
codeOwner 1011 = OwnedBy TagRenameToItself
codeOwner 1012 = OwnedBy TagAuthorizationMalformed
codeOwner 1013 = OwnedBy TagSnapshotUnreadable
codeOwner _ = Ownerless

||| Every tag's code reads back as that tag, so tagCode is injective: no two tags share a code.
0 codesDistinct : (t : RefusalTag) -> codeOwner (value (tagCode t)) = OwnedBy t
codesDistinct TagNotImplemented = Refl
codesDistinct TagNothingGiven = Refl
codesDistinct TagInvalidLiteral = Refl
codesDistinct TagUnknownAttribute = Refl
codesDistinct TagDeclaredTwice = Refl
codesDistinct TagUnknownDeclaration = Refl
codesDistinct TagNameTooLong = Refl
codesDistinct TagIdentifierCollision = Refl
codesDistinct TagResourceBound = Refl
codesDistinct TagPartialOperation = Refl
codesDistinct TagUnstatedKey = Refl
codesDistinct TagMissingDiscriminant = Refl
codesDistinct TagAggregateOverProjection = Refl
codesDistinct TagReservedName = Refl
codesDistinct TagUnknownBaseLayer = Refl
codesDistinct TagLayerCycle = Refl
codesDistinct TagUnreachableLayer = Refl
codesDistinct TagNotAUserName = Refl
codesDistinct TagPrivateAcrossInstallations = Refl
codesDistinct TagNotARecipient = Refl
codesDistinct TagPublishedDomainChanged = Refl
codesDistinct TagPublishedKeyUnused = Refl
codesDistinct TagDerivedNameTooLong = Refl
codesDistinct TagDuplicateAttribute = Refl
codesDistinct TagAttributeNotCallerWritten = Refl
codesDistinct TagAttributeNotUpdatable = Refl
codesDistinct TagRelationNotMutable = Refl
codesDistinct TagTypeMismatch = Refl
codesDistinct TagLiteralOutsideRefinement = Refl
codesDistinct TagLiteralNotNfc = Refl
codesDistinct TagPatternRefused = Refl
codesDistinct TagNumericTypmodOutOfRange = Refl
codesDistinct TagVectorDimensionsOutOfRange = Refl
codesDistinct TagComputedNotRowLocal = Refl
codesDistinct TagComputeAtTypes = Refl
codesDistinct TagShardCountNotLiteral = Refl
codesDistinct TagShardCountOutOfRange = Refl
codesDistinct TagShardNothingToShard = Refl
codesDistinct TagUnavailableUnderInstaller = Refl
codesDistinct TagWatchFreshnessNotPositive = Refl
codesDistinct TagRefinementNotValueLocal = Refl
codesDistinct TagRangeOverNonInterval = Refl
codesDistinct TagOverlapNotRange = Refl
codesDistinct TagPositionRefused = Refl
codesDistinct TagPatternTooCostly = Refl
codesDistinct TagTransactionTimeNotTimestamp = Refl
codesDistinct TagStampNotMicros = Refl
codesDistinct TagPredecessorNotNatural = Refl
codesDistinct TagStampOutsideKey = Refl
codesDistinct TagStampChildless = Refl
codesDistinct TagStampUnreached = Refl
codesDistinct TagStampClockDisagrees = Refl
codesDistinct TagWatchReadsClock = Refl
codesDistinct TagWatchCallsFunction = Refl
codesDistinct TagKeyTooWide = Refl
codesDistinct TagUnboundedKeyText = Refl
codesDistinct TagKeyRepeatsAttribute = Refl
codesDistinct TagKeyTooManyAttributes = Refl
codesDistinct TagUndigestedText = Refl
codesDistinct TagKeyOverFloat = Refl
codesDistinct TagInclusionDependencyUnindexed = Refl
codesDistinct TagInclusionDependencyTypes = Refl
codesDistinct TagKeyOutsideLockGroup = Refl
codesDistinct TagInclusionDependencyArity = Refl
codesDistinct TagConstraintCheckScans = Refl
codesDistinct TagConstraintCheckNotIncremental = Refl
codesDistinct TagTupleNotRowLocal = Refl
codesDistinct TagNotStratified = Refl
codesDistinct TagNotExactlyOne = Refl
codesDistinct TagEmptyGroup = Refl
codesDistinct TagTwoMembersOneKey = Refl
codesDistinct TagNotRobust = Refl
codesDistinct TagReadOutsideView = Refl
codesDistinct TagNoReadPolicy = Refl
codesDistinct TagNoWritePolicy = Refl
codesDistinct TagImageOutside = Refl
codesDistinct TagAttributesOutside = Refl
codesDistinct TagCascadeOutside = Refl
codesDistinct TagExistenceChannel = Refl
codesDistinct TagConflictSelectUnsafe = Refl
codesDistinct TagAppToolWrites = Refl
codesDistinct TagUndeclaredRelease = Refl
codesDistinct TagUnguardedRelease = Refl
codesDistinct TagClaimNotDeclared = Refl
codesDistinct TagClaimsNotHeld = Refl
codesDistinct TagEndpointPathTwice = Refl
codesDistinct TagEndpointProgramOutsidePrincipal = Refl
codesDistinct TagEndpointPrincipalNotInLogin = Refl
codesDistinct TagFlowRefused = Refl
codesDistinct TagDropNotAuthorized = Refl
codesDistinct TagRenameUnused = Refl
codesDistinct TagDropUnused = Refl
codesDistinct TagFillUnused = Refl
codesDistinct TagAttributeNeedsFill = Refl
codesDistinct TagRenameAcrossClasses = Refl
codesDistinct TagChangeNotOnline = Refl
codesDistinct TagFillNotScalar = Refl
codesDistinct TagAuthorizationNameTwice = Refl
codesDistinct TagAuthorizationConflict = Refl
codesDistinct TagRenameToItself = Refl
codesDistinct TagAuthorizationMalformed = Refl
codesDistinct TagSnapshotUnreadable = Refl

||| A refusal kind's tag.
export
refusalTag : RefusalKind -> RefusalTag
refusalTag (NotImplemented _) = TagNotImplemented
refusalTag (NothingGiven _) = TagNothingGiven
refusalTag (InvalidLiteral _ _) = TagInvalidLiteral
refusalTag (UnknownAttribute _ _ _) = TagUnknownAttribute
refusalTag (DeclaredTwice _ _ _) = TagDeclaredTwice
refusalTag (UnknownDeclaration _ _ _) = TagUnknownDeclaration
refusalTag (NameTooLong _) = TagNameTooLong
refusalTag (IdentifierCollision _ _ _) = TagIdentifierCollision
refusalTag (ResourceBound _ _ _ _ _) = TagResourceBound
refusalTag (PartialOperation _ _) = TagPartialOperation
refusalTag (UnstatedKey _ _) = TagUnstatedKey
refusalTag (MissingDiscriminant _) = TagMissingDiscriminant
refusalTag (AggregateOverProjection _ _ _) = TagAggregateOverProjection
refusalTag (ReservedName _ _) = TagReservedName
refusalTag (UnknownBaseLayer _) = TagUnknownBaseLayer
refusalTag (LayerCycle _) = TagLayerCycle
refusalTag (UnreachableLayer _) = TagUnreachableLayer
refusalTag (NotAUserName _ _) = TagNotAUserName
refusalTag (PrivateAcrossInstallations _ _ _) = TagPrivateAcrossInstallations
refusalTag (NotARecipient _ _ _ _) = TagNotARecipient
refusalTag (PublishedDomainChanged _ _ _ _) = TagPublishedDomainChanged
refusalTag (PublishedKeyUnused _ _ _) = TagPublishedKeyUnused
refusalTag (DerivedNameTooLong _ _) = TagDerivedNameTooLong
refusalTag (DuplicateAttribute _ _) = TagDuplicateAttribute
refusalTag (AttributeNotCallerWritten _ _) = TagAttributeNotCallerWritten
refusalTag (AttributeNotUpdatable _ _) = TagAttributeNotUpdatable
refusalTag (RelationNotMutable _) = TagRelationNotMutable
refusalTag (TypeMismatch _ _) = TagTypeMismatch
refusalTag (LiteralOutsideRefinement _ _) = TagLiteralOutsideRefinement
refusalTag (LiteralNotNfc _) = TagLiteralNotNfc
refusalTag (PatternRefused _ _) = TagPatternRefused
refusalTag (NumericTypmodOutOfRange _ _) = TagNumericTypmodOutOfRange
refusalTag (VectorDimensionsOutOfRange _) = TagVectorDimensionsOutOfRange
refusalTag (ComputedNotRowLocal _ _ _) = TagComputedNotRowLocal
refusalTag (ComputeAtTypes _ _) = TagComputeAtTypes
refusalTag ShardCountNotLiteral = TagShardCountNotLiteral
refusalTag (ShardCountOutOfRange _) = TagShardCountOutOfRange
refusalTag ShardNothingToShard = TagShardNothingToShard
refusalTag (UnavailableUnderInstaller _ _) = TagUnavailableUnderInstaller
refusalTag (WatchFreshnessNotPositive _) = TagWatchFreshnessNotPositive
refusalTag (PositionRefused _ _ _) = TagPositionRefused
refusalTag (RefinementNotValueLocal _ _) = TagRefinementNotValueLocal
refusalTag (RangeOverNonInterval _) = TagRangeOverNonInterval
refusalTag (OverlapNotRange _ _) = TagOverlapNotRange
refusalTag (PatternTooCostly _ _) = TagPatternTooCostly
refusalTag (TransactionTimeNotTimestamp _ _) = TagTransactionTimeNotTimestamp
refusalTag (StampNotMicros _ _) = TagStampNotMicros
refusalTag (PredecessorNotNatural _ _) = TagPredecessorNotNatural
refusalTag (StampOutsideKey _ _) = TagStampOutsideKey
refusalTag (StampChildless _ _) = TagStampChildless
refusalTag (StampUnreached _ _) = TagStampUnreached
refusalTag (StampClockDisagrees _ _) = TagStampClockDisagrees
refusalTag (WatchReadsClock _) = TagWatchReadsClock
refusalTag (WatchCallsFunction _ _) = TagWatchCallsFunction
refusalTag (KeyTooWide _ _ _ _ _) = TagKeyTooWide
refusalTag (UnboundedKeyText _ _) = TagUnboundedKeyText
refusalTag (KeyRepeatsAttribute _ _) = TagKeyRepeatsAttribute
refusalTag (KeyTooManyAttributes _ _ _ _) = TagKeyTooManyAttributes
refusalTag (UndigestedText _ _) = TagUndigestedText
refusalTag (KeyOverFloat _ _) = TagKeyOverFloat
refusalTag (InclusionDependencyUnindexed _ _) = TagInclusionDependencyUnindexed
refusalTag (InclusionDependencyTypes _ _ _) = TagInclusionDependencyTypes
refusalTag (KeyOutsideLockGroup _ _) = TagKeyOutsideLockGroup
refusalTag (InclusionDependencyArity _ _) = TagInclusionDependencyArity
refusalTag (ConstraintCheckScans _ _ _) = TagConstraintCheckScans
refusalTag (ConstraintCheckNotIncremental _ _) = TagConstraintCheckNotIncremental
refusalTag (TupleNotRowLocal _ _) = TagTupleNotRowLocal
refusalTag (NotStratified _) = TagNotStratified
refusalTag (NotExactlyOne _) = TagNotExactlyOne
refusalTag (EmptyGroup _) = TagEmptyGroup
refusalTag (TwoMembersOneKey _) = TagTwoMembersOneKey
refusalTag (NotRobust _) = TagNotRobust
refusalTag (AccessRefused _ _ (ReadOutsideView _ _ _)) = TagReadOutsideView
refusalTag (AccessRefused _ _ (NoReadPolicy _)) = TagNoReadPolicy
refusalTag (AccessRefused _ _ (NoWritePolicy _ _)) = TagNoWritePolicy
refusalTag (AccessRefused _ _ (ImageOutside _ _ _)) = TagImageOutside
refusalTag (AccessRefused _ _ (AttributesOutside _ _ _)) = TagAttributesOutside
refusalTag (AccessRefused _ _ (CascadeOutside _ _ _)) = TagCascadeOutside
refusalTag (AccessRefused _ _ (ExistenceChannel _ _)) = TagExistenceChannel
refusalTag (AccessRefused _ _ (ConflictSelectUnsafe _ _)) = TagConflictSelectUnsafe
refusalTag (AccessRefused _ _ (AppToolWrites _)) = TagAppToolWrites
refusalTag (AccessRefused _ _ (UndeclaredRelease _)) = TagUndeclaredRelease
refusalTag (AccessRefused _ _ (UnguardedRelease _)) = TagUnguardedRelease
refusalTag (ClaimNotDeclared _ _) = TagClaimNotDeclared
refusalTag (ClaimsNotHeld _ _) = TagClaimsNotHeld
refusalTag (EndpointPathTwice _) = TagEndpointPathTwice
refusalTag (EndpointProgramOutsidePrincipal _ _ _) = TagEndpointProgramOutsidePrincipal
refusalTag (EndpointPrincipalNotInLogin _ _ _) = TagEndpointPrincipalNotInLogin
refusalTag (FlowRefused _ _) = TagFlowRefused
refusalTag (DropNotAuthorized _ _) = TagDropNotAuthorized
refusalTag (RenameUnused _ _) = TagRenameUnused
refusalTag (DropUnused _) = TagDropUnused
refusalTag (FillUnused _) = TagFillUnused
refusalTag (AttributeNeedsFill _ _) = TagAttributeNeedsFill
refusalTag (RenameAcrossClasses _ _) = TagRenameAcrossClasses
refusalTag (ChangeNotOnline _ _ _) = TagChangeNotOnline
refusalTag (FillNotScalar _) = TagFillNotScalar
refusalTag (AuthorizationNameTwice _ _) = TagAuthorizationNameTwice
refusalTag (AuthorizationConflict _) = TagAuthorizationConflict
refusalTag (RenameToItself _) = TagRenameToItself
refusalTag (AuthorizationMalformed _) = TagAuthorizationMalformed
refusalTag (SnapshotUnreadable _) = TagSnapshotUnreadable

||| A refusal's code number: `GZ` and these four digits.
export
refusalCodeNumber : RefusalKind -> CodeNumber
refusalCodeNumber k = tagCode (refusalTag k)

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

||| The refusals and internal errors of several checks, gathered: the one way to collect them. Nothing gathered, the
||| refusals gathered in order, or the first internal error, which wins: an internal error is never dropped because
||| another node was refused, and nothing gathers after it.
public export
data Gathered : Type where
  Clear : Gathered
  GatheredRefusals : NonEmpty Refusal -> Gathered
  GatheredIce : Ice -> Gathered

export
Semigroup Gathered where
  Clear <+> g = g
  GatheredIce i <+> _ = GatheredIce i
  GatheredRefusals rs <+> Clear = GatheredRefusals rs
  GatheredRefusals rs <+> GatheredRefusals ss = GatheredRefusals (rs <+> ss)
  GatheredRefusals _ <+> GatheredIce i = GatheredIce i

export
Monoid Gathered where
  neutral = Clear

||| An outcome's refusals or internal error (a Done one gathers nothing).
export
gathered : Outcome a -> Gathered
gathered (Done _) = Clear
gathered (Refused rs) = GatheredRefusals rs
gathered (Internal i) = GatheredIce i

||| Refusals decided outside any outcome.
export
refusing : List Refusal -> Gathered
refusing [] = Clear
refusing (r :: rs) = GatheredRefusals (MkNonEmpty r rs)

||| A gather closed: its internal error, else its refusals, else the continuation.
export
closeWith : Gathered -> Lazy (Outcome a) -> Outcome a
closeWith (GatheredIce i) _ = Internal i
closeWith (GatheredRefusals rs) _ = Refused rs
closeWith Clear k = k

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
