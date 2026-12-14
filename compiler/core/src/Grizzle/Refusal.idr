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

||| What a reserved name is reserved for.
public export
data Reserved : Type where
  EngineIdentifier : Reserved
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
  ||| A `numeric(precision, scale)` PostgreSQL refuses: precision outside 1..1000 or scale outside -1000..1000.
  NumericTypmodOutOfRange : (precision : Bits32) -> (scale : Int32) -> RefusalKind
  ||| A `vector(dimensions)` outside 1..16000.
  VectorDimensionsOutOfRange : (dimensions : Bits32) -> RefusalKind
  ||| The database can fill a transaction-time attribute only at type timestamp.
  TransactionTimeType : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A stamped instant's attribute has type instant (microseconds since the Unix epoch, comparable only with instants).
  InstantType : (relation : QualName) -> (attribute : String) -> RefusalKind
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
  ||| A stamped instant whose relation's key does not lead with its lock group's key and then hold the instant, so a
  ||| write could restamp a stored row or two rows could share a key; the fix is the key (group key, ..., instant, ...).
  InstantOutsideKey : (relation : QualName) -> (attribute : String) -> (lockGroup : String) -> RefusalKind
  ||| A stamped instant's relation holds an attribute of its lock group's key at another type than the group's.
  InstantKeyType : (relation : QualName) -> (attribute : String) -> (lockGroup : String) -> RefusalKind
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

||| A refusal's code number: `GZ` and these four digits.
export
refusalCodeNumber : RefusalKind -> CodeNumber
refusalCodeNumber (NotImplemented _) = MkBelow32 90 Refl
refusalCodeNumber (NothingGiven _) = MkBelow32 101 Refl
refusalCodeNumber (InvalidLiteral _ _) = MkBelow32 102 Refl
refusalCodeNumber (UnknownAttribute _ _ _) = MkBelow32 103 Refl
refusalCodeNumber (DeclaredTwice _ _ _) = MkBelow32 104 Refl
refusalCodeNumber (UnknownDeclaration _ _ _) = MkBelow32 105 Refl
refusalCodeNumber (NameTooLong _) = MkBelow32 106 Refl
refusalCodeNumber (IdentifierCollision _ _ _) = MkBelow32 120 Refl
refusalCodeNumber (ResourceBound _ _ _ _ _) = MkBelow32 91 Refl
refusalCodeNumber (PartialOperation _ _) = MkBelow32 520 Refl
refusalCodeNumber (UnstatedKey _ _) = MkBelow32 521 Refl
refusalCodeNumber (MissingDiscriminant _) = MkBelow32 522 Refl
refusalCodeNumber (AggregateOverProjection _ _ _) = MkBelow32 523 Refl
refusalCodeNumber (ReservedName _ _) = MkBelow32 107 Refl
refusalCodeNumber (UnknownBaseLayer _) = MkBelow32 108 Refl
refusalCodeNumber (LayerCycle _) = MkBelow32 109 Refl
refusalCodeNumber (UnreachableLayer _) = MkBelow32 110 Refl
refusalCodeNumber (DuplicateAttribute _ _) = MkBelow32 201 Refl
refusalCodeNumber (AttributeNotCallerWritten _ _) = MkBelow32 202 Refl
refusalCodeNumber (AttributeNotUpdatable _ _) = MkBelow32 203 Refl
refusalCodeNumber (RelationNotMutable _) = MkBelow32 204 Refl
refusalCodeNumber (TypeMismatch _ _) = MkBelow32 205 Refl
refusalCodeNumber (LiteralOutsideRefinement _ _) = MkBelow32 206 Refl
refusalCodeNumber (LiteralNotNfc _) = MkBelow32 207 Refl
refusalCodeNumber (PatternRefused _ _) = MkBelow32 208 Refl
refusalCodeNumber (NumericTypmodOutOfRange _ _) = MkBelow32 209 Refl
refusalCodeNumber (VectorDimensionsOutOfRange _) = MkBelow32 210 Refl
refusalCodeNumber (TransactionTimeType _ _) = MkBelow32 211 Refl
refusalCodeNumber (InstantType _ _) = MkBelow32 212 Refl
refusalCodeNumber (KeyTooWide _ _ _ _ _) = MkBelow32 301 Refl
refusalCodeNumber (UnboundedKeyText _ _) = MkBelow32 302 Refl
refusalCodeNumber (KeyRepeatsAttribute _ _) = MkBelow32 303 Refl
refusalCodeNumber (KeyTooManyAttributes _ _ _ _) = MkBelow32 304 Refl
refusalCodeNumber (UndigestedText _ _) = MkBelow32 305 Refl
refusalCodeNumber (KeyOverFloat _ _) = MkBelow32 306 Refl
refusalCodeNumber (InstantOutsideKey _ _ _) = MkBelow32 307 Refl
refusalCodeNumber (InstantKeyType _ _ _) = MkBelow32 308 Refl
refusalCodeNumber (InclusionDependencyUnindexed _ _) = MkBelow32 401 Refl
refusalCodeNumber (InclusionDependencyTypes _ _ _) = MkBelow32 402 Refl
refusalCodeNumber (KeyOutsideLockGroup _ _) = MkBelow32 403 Refl
refusalCodeNumber (InclusionDependencyArity _ _) = MkBelow32 404 Refl
refusalCodeNumber (ConstraintCheckScans _ _ _) = MkBelow32 405 Refl
refusalCodeNumber (ConstraintCheckNotIncremental _ _) = MkBelow32 406 Refl
refusalCodeNumber (TupleNotRowLocal _ _) = MkBelow32 407 Refl
refusalCodeNumber (NotStratified _) = MkBelow32 501 Refl
refusalCodeNumber (NotExactlyOne _) = MkBelow32 502 Refl
refusalCodeNumber (EmptyGroup _) = MkBelow32 503 Refl
refusalCodeNumber (TwoMembersOneKey _) = MkBelow32 601 Refl
refusalCodeNumber (NotRobust _) = MkBelow32 602 Refl
refusalCodeNumber (AccessRefused _ _ (ReadOutsideView _ _ _)) = MkBelow32 701 Refl
refusalCodeNumber (AccessRefused _ _ (NoReadPolicy _)) = MkBelow32 702 Refl
refusalCodeNumber (AccessRefused _ _ (NoWritePolicy _ _)) = MkBelow32 703 Refl
refusalCodeNumber (AccessRefused _ _ (ImageOutside _ _ _)) = MkBelow32 704 Refl
refusalCodeNumber (AccessRefused _ _ (AttributesOutside _ _ _)) = MkBelow32 705 Refl
refusalCodeNumber (AccessRefused _ _ (CascadeOutside _ _ _)) = MkBelow32 706 Refl
refusalCodeNumber (AccessRefused _ _ (ExistenceChannel _ _)) = MkBelow32 707 Refl
refusalCodeNumber (AccessRefused _ _ (ConflictSelectUnsafe _ _)) = MkBelow32 708 Refl
refusalCodeNumber (AccessRefused _ _ (AppToolWrites _)) = MkBelow32 709 Refl
refusalCodeNumber (AccessRefused _ _ (UndeclaredRelease _)) = MkBelow32 710 Refl
refusalCodeNumber (AccessRefused _ _ (UnguardedRelease _)) = MkBelow32 711 Refl
refusalCodeNumber (ClaimNotDeclared _ _) = MkBelow32 712 Refl
refusalCodeNumber (EndpointPathTwice _) = MkBelow32 801 Refl
refusalCodeNumber (EndpointProgramOutsidePrincipal _ _ _) = MkBelow32 802 Refl
refusalCodeNumber (EndpointPrincipalNotInLogin _ _ _) = MkBelow32 803 Refl
refusalCodeNumber (FlowRefused _ _) = MkBelow32 810 Refl
refusalCodeNumber (DropNotAuthorized _ _) = MkBelow32 1001 Refl
refusalCodeNumber (RenameUnused _ _) = MkBelow32 1002 Refl
refusalCodeNumber (DropUnused _) = MkBelow32 1003 Refl
refusalCodeNumber (FillUnused _) = MkBelow32 1004 Refl
refusalCodeNumber (AttributeNeedsFill _ _) = MkBelow32 1005 Refl
refusalCodeNumber (RenameAcrossClasses _ _) = MkBelow32 1006 Refl
refusalCodeNumber (ChangeNotOnline _ _ _) = MkBelow32 1007 Refl
refusalCodeNumber (FillNotScalar _) = MkBelow32 1008 Refl
refusalCodeNumber (AuthorizationNameTwice _ _) = MkBelow32 1009 Refl
refusalCodeNumber (AuthorizationConflict _) = MkBelow32 1010 Refl
refusalCodeNumber (RenameToItself _) = MkBelow32 1011 Refl
refusalCodeNumber (AuthorizationMalformed _) = MkBelow32 1012 Refl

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
