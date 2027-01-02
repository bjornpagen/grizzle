||| The refusals of the engine: one sum of every mistake an author can make that the engine refuses, each arm
||| carrying what its message names, and the internal compiler error, the engine's own fault.
|||
||| A refusal stands at a node of the schema description the refusing pass read, by its path under `description`;
||| the pipeline maps it to the author's node and its preorder index (docs/desc.md section 1.10), and the command
||| line locates that node through the span table, so the message lands on the author's line. The message text is
||| `Grizzle.Refusal.Format`'s, shared by the engine and the Idris API. Codes are `GZ` and four digits, banded by area:
||| GZ00xx the engine's limits and its readers (`Grizzle.Json`), GZ01xx declarations and names, GZ02xx attributes and
||| types, GZ03xx keys and indexes, GZ04xx constraints, GZ05xx queries, GZ06xx writes, GZ07xx access, GZ08xx endpoints
||| and flows, GZ10xx migrations, GZ11xx reads across installations, GZ12xx the crossing of a v1 installation into Next; GZ09xx are the command line's alone
||| (`outsideCliBand`). GZ0101 to GZ0104 are the TypeScript writer's too, for the same refusals.
module Grizzle.Refusal

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.UserName
import Grizzle.PgAxiom
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Encoding.Sha256
import public Grizzle.Ice
import public Grizzle.Regex.Source

%default total

||| The nearest declared name to a misspelt one, when some name is near enough to suggest.
public export
data Nearest : Type where
  NearestName : String -> Nearest
  NoNearest : Nearest

||| The class of name a migration's authorization names: a relation, or an attribute of one.
public export
data TargetClass = ClassRelation | ClassAttribute

||| A name a migration's authorization targets, parsed from its `<schema>.<relation>[.<attribute>]`, indexed by its
||| class, so a refusal that takes only an attribute (a fill) cannot be handed a relation.
public export
data MigrationTarget : TargetClass -> Type where
  RelTarget : QualName -> MigrationTarget ClassRelation
  AttrTarget : (relation : QualName) -> (attribute : String) -> MigrationTarget ClassAttribute

||| A target of either class.
public export
data AnyTarget : Type where
  MkTarget : {c : TargetClass} -> MigrationTarget c -> AnyTarget

||| A member of a migration's authorization.
public export
data AuthMember = AuthRenames | AuthDrops | AuthFills | AuthReshapes

||| The target a member's entries name: a fill names an attribute, a reshape a relation, a rename or a drop either class.
public export
AuthMemberTarget : AuthMember -> Type
AuthMemberTarget AuthRenames = AnyTarget
AuthMemberTarget AuthDrops = AnyTarget
AuthMemberTarget AuthFills = MigrationTarget ClassAttribute
AuthMemberTarget AuthReshapes = MigrationTarget ClassRelation

||| Two entries of an authorization that cannot both hold, refused at the later one, by what each states.
public export
data AuthConflict : Type where
  ||| A name both renamed and dropped.
  RenamedAndDropped : AnyTarget -> AuthConflict
  ||| A relation dropped while one of its attributes is renamed.
  DroppedWithAttributeRenamed : MigrationTarget ClassRelation -> AuthConflict
  ||| An attribute both filled and a rename's new name.
  RenamedAndFilled : MigrationTarget ClassAttribute -> AuthConflict
  ||| An attribute both dropped and filled.
  DroppedAndFilled : MigrationTarget ClassAttribute -> AuthConflict
  ||| An attribute dropped or filled of a relation the same authorization drops.
  WithinDropped : MigrationTarget ClassAttribute -> AuthConflict
  ||| A relation both dropped and reshaped.
  DroppedAndReshaped : MigrationTarget ClassRelation -> AuthConflict
  ||| A relation both renamed and reshaped.
  RenamedAndReshaped : MigrationTarget ClassRelation -> AuthConflict
  ||| An attribute dropped or filled of a relation the same authorization reshapes.
  WithinReshaped : MigrationTarget ClassAttribute -> AuthConflict

||| An authorization object's shape: the members it holds exactly.
public export
data AuthShape = ShapeAuthorization | ShapeRename | ShapeFill

||| A member of an authorization entry that holds a string.
public export
data AuthField = FieldFrom | FieldTo | FieldColumn

||| A key of an authorization's objects: its members and its entries' members.
public export
data AuthKey = KeyContract | KeyRenames | KeyDrops | KeyFills | KeyReshapes | KeyFrom | KeyTo | KeyColumn | KeyValue

||| What an authorization's malformed node fails to be.
public export
data AuthMalformed : Type where
  ||| An object that does not hold exactly its shape's members.
  NotShape : AuthShape -> AuthMalformed
  ||| The `contract` member is not a boolean.
  ContractNotBoolean : AuthMalformed
  ||| A member that is not a string.
  FieldNotString : AuthField -> AuthMalformed
  ||| A drop that is not a string.
  DropNotString : AuthMalformed
  ||| A reshape that is not a string.
  ReshapeNotString : AuthMalformed
  ||| A member of the authorization that is not an array.
  MemberNotArray : AuthMember -> AuthMalformed
  ||| The author's text, which is not `<schema>.<relation>[.<attribute>]`.
  NotQualified : (text : String) -> AuthMalformed
  ||| The author's text, `<schema>.<relation>[.<attribute>]` with a part that is no identifier.
  NotIdentifiers : (text : String) -> AuthMalformed
  ||| A fill naming a relation, where it names an attribute.
  FillOfRelation : MigrationTarget ClassRelation -> AuthMalformed
  ||| A reshape naming an attribute, where it names a relation.
  ReshapeOfAttribute : MigrationTarget ClassAttribute -> AuthMalformed
  ||| A fill whose text holds NUL, which no text attribute stores.
  FillHoldsNul : MigrationTarget ClassAttribute -> AuthMalformed

||| What scalar literal form a column type expects of a `--fill` value.
public export
data FillExpects
  = FillExpectsBool
  | FillExpectsInt2
  | FillExpectsInt4
  | FillExpectsInt8
  | FillExpectsNumber
  | FillExpectsText
  | FillExpectsTyped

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

||| Where missing view conditions were checked: on the read itself, or inside a materialized `Let` bound that may raise
||| before its readers' filters run (so the bound cannot inherit its readers' pins and must state the pin itself).
public export
data MissingPinSite : Type where
  InRead : MissingPinSite
  InRaisingBound : MissingPinSite

||| What a read outside every view lacks against the nearest policy branch: attributes it may not see, conditions
||| it does not state, or both.
public export
data ViewGap : Type where
  MissingAttributes : NonEmpty String -> ViewGap
  MissingConditions : MissingPinSite -> NonEmpty String -> ViewGap
  MissingAttributesAndConditions : NonEmpty String -> NonEmpty String -> ViewGap

||| Why an `INSERT ... ON CONFLICT` read is unsafe under a policy.
public export
data ConflictSelectReason : Type where
  SelectDisclosed : ConflictSelectReason
  SelectOutsideLockGroup : ConflictSelectReason

||| How a case's arms fail to be its sum's arms each once: an arm the sum has not, an arm named twice, or the sum's arms
||| no arm names.
public export
data CaseArmFault = UnknownArm String | RepeatedArm String | MissingArms (NonEmpty String)

||| Why an update program's expected constraint is no arm it can answer: the constraint is named by two entries; it is
||| proved by construction and never raises at run time (dense sequence, first-writer-wins, fold, proved tuple or
||| proved denial); no change of the program writes where it can be met; or its arm also answers another constraint one
||| change can meet beside it, so the arm would not say which was met; or it raises under the constraint name and
||| SQLSTATE of another entry (one index enforcing both keys, say) that answers another arm or status, so only one of
||| the two arms could answer a call.
public export
data ExpectedFault : Type where
  ExpectedTwice : ExpectedFault
  NoConflict : ExpectedFault
  NoChangeMeets : ExpectedFault
  ArmOverlaps : (arm : Name) -> (other : QualName) -> (change : Nat) -> ExpectedFault
  RaisesAs : (other : QualName) -> ExpectedFault
  ||| Its arm is named `committed`, the tag of a call that commits stating no outcome arm.
  ExpectedArmCommitted : ExpectedFault

||| Why an update program's outcome arm is refused. An outcome is the first arm whose body yields a row in the call's final
||| state, so each arm's body yields at most one row, and the last arm's yields exactly one, whatever the state.
public export
data OutcomeFault : Type where
  ||| The arm's name is an earlier outcome arm's or an expected conflict's: an arm names one outcome.
  OutcomeArmTwice : OutcomeFault
  ||| The arm's body may yield two rows: an atom of `relation` its parameters and literals do not fix by a key.
  ArmRowsOf : (relation : QualName) -> OutcomeFault
  ||| The arm's body may yield two rows: a union, a recursion or a dependent join, or an atom of rows (a parameter's, a
  ||| let's) no key fixes.
  ArmRowsUnfixed : OutcomeFault
  ||| The last arm's body may yield no row: the last arm is a constant row or an aggregate of no grouping.
  LastArmPartial : OutcomeFault
  ||| A nested or paged body: an arm's fields are one flat row.
  ArmNotFlat : OutcomeFault
  ||| The arm is named `committed`, the tag of a call that commits stating no outcome arm.
  ArmNamedCommitted : OutcomeFault
  ||| A field of the arm is named as a read-back is: a call ending in the arm answers both, side by side.
  ArmFieldIsReadBack : (field : IdentName) -> OutcomeFault
  ||| A field of a committed arm takes `tag` or `row`, reserved by the outcome union's shape (`{ tag, ...fields, row }`).
  ArmFieldReserved : (field : IdentName) -> OutcomeFault

||| Why a program's lookup in a constant relation is refused: the relation it names is no constant (a derived relation
||| of a values body), its key is stated by another count of terms than the constant's key has attributes, or (for
||| `constantAt`, which yields the attribute of the one tuple of its key) the checker cannot prove a tuple of that key
||| is held: a literal key no tuple holds, or a key bound by neither literals nor one atom over the constant itself.
public export
data ConstantFault : Type where
  NotAConstant : ConstantFault
  KeyArity : (expected : Nat) -> (stated : Nat) -> ConstantFault
  KeyAbsent : ConstantFault
  KeyUnproved : ConstantFault

||| What an erasable lock group's rule refuses (N-KEYS's erasure): every column of the group's identity type belongs to
||| the group, so the group's one erase program removes it.
public export
data ErasureFault : Type where
  ||| The identity names a refinement that types no column of the group's key, or more than one.
  IdentityNotOneKeyColumn : (group : QualName) -> (identity : QualName) -> ErasureFault
  ||| Two erasable groups name one identity refinement.
  IdentityClaimedTwice : (identity : QualName) -> (first : QualName) -> (second : QualName) -> ErasureFault
  ||| An erasable group whose first insert is its only one: an erase frees its key, so write-once cannot hold.
  ErasableWriteOnce : (group : QualName) -> ErasureFault
  ||| A lock group whose key holds another erasable group's identity (nesting is not supported).
  GroupKeyHoldsIdentity : (group : QualName) -> (other : QualName) -> ErasureFault
  ||| A relation holding the group's identity that does not belong to the group: not written under it (mutable or
  ||| clocked under it), its key not led by the group's key, or the identity outside that lead.
  ||| (The refusal's path names the attribute.)
  HeldOutsideGroup : (relation : QualName) -> (group : QualName) -> ErasureFault
  ||| A relation holding the identities of two erasable groups.
  HeldByTwoGroups : (relation : QualName) -> (first : QualName) -> (second : QualName) -> ErasureFault
  ||| An inclusion into a member of the group from a relation outside it, or not equating the group's key.
  InclusionIntoGroup : (constraint : QualName) -> (group : QualName) -> ErasureFault
  ||| A term widening the identity to its base type (its value would leave the group unerased).
  IdentityWidened : (group : QualName) -> ErasureFault
  ||| An erasable link names a lock group whose retention is kept, not erasable.
  LinkGroupNotErasable : (constraint : QualName) -> (group : QualName) -> ErasureFault
  ||| An erasable link names a derived or imported relation rather than a base relation.
  LinkNotBaseRelation : (constraint : QualName) -> (relation : QualName) -> ErasureFault
  ||| An erasable link names a relation already written under the same erasable lock group.
  LinkAlreadyInGroup : (constraint : QualName) -> (relation : QualName) -> (group : QualName) -> ErasureFault
  ||| An erasable link names a relation written under a write-once lock group (erasing would break write-once).
  LinkWriteOnceGroup : (constraint : QualName) -> (relation : QualName) -> (group : QualName) -> ErasureFault
  ||| A relation is declared as an erasable link more than once.
  LinkDeclaredTwice : (constraint : QualName) -> (relation : QualName) -> ErasureFault
  ||| An erasable link's columns do not match its erasable lock group's key in length and type.
  LinkKeyMismatch : (constraint : QualName) -> (relation : QualName) -> (group : QualName) -> ErasureFault
  ||| An erase guard names a lock group whose retention is kept, not erasable.
  GuardGroupNotErasable : (constraint : QualName) -> (group : QualName) -> ErasureFault
  ||| An erase guard's blocker terms are not plain attributes matching its erasable lock group's key in length and type.
  GuardKeyMismatch : (constraint : QualName) -> (relation : QualName) -> (group : QualName) -> ErasureFault

||| Where a locally checked term stands, which decides what it may read: one row of a relation (a tuple constraint's
||| table CHECK, a constraint side's selection), one stored row (a computed attribute, a generated column PostgreSQL
||| computes from the row's stored columns alone, 42P17), or one value (a refinement type's domain CHECK).
public export
data LocalScope = RowScope | StoredRowScope | ValueScope

||| Whether a scope is a value's: a value scope holds the refinement's checked value, so it never reads one foreign.
public export
isValueScope : LocalScope -> Bool
isValueScope ValueScope = True
isValueScope RowScope = False
isValueScope StoredRowScope = False

||| A built-in PostgreSQL holds STABLE, not IMMUTABLE: a cast whose result depends on DateStyle, TimeZone or
||| lc_monetary (pg_proc), so no CHECK or generated column reads it.
public export
data StableBuiltin : Type where
  CastTimestampText : StableBuiltin
  CastTextTimestamp : StableBuiltin
  CastDateText : StableBuiltin
  CastTextDate : StableBuiltin
  CastTimestampDate : StableBuiltin
  CastDateTimestamp : StableBuiltin
  ||| money to any type.
  CastFromMoney : (to : TypeSpelling) -> StableBuiltin
  ||| Any type but money to money.
  CastToMoney : (from : TypeSpelling) -> StableBuiltin
  ||| A range to text.
  CastRangeText : (range : TypeSpelling) -> StableBuiltin
  ||| Text to a range.
  CastTextRange : (range : TypeSpelling) -> StableBuiltin

||| What a locally checked term reads that its scope does not hold, each refused at its term. A scope's own reads are
||| no arm of it: a row reads its attributes (only a value scope reads a row's attribute foreign), a stored row its
||| stored attributes (only a stored row reads a computed attribute foreign), a value itself (only a row reads a
||| refinement's value foreign).
public export
data ForeignRead : LocalScope -> Type where
  ReadsParameter : {0 s : LocalScope} -> ForeignRead s
  ReadsClaim : {0 s : LocalScope} -> ForeignRead s
  ReadsTransactionTime : {0 s : LocalScope} -> ForeignRead s
  ||| A rule's atom or a nested relation's parent row: a term of a query, not of a row.
  ReadsRuleTerm : {0 s : LocalScope} -> ForeignRead s
  ||| A flow's input, output or element.
  ReadsFlowTerm : {0 s : LocalScope} -> ForeignRead s
  ||| A refinement's checked value, read where no value is checked.
  ReadsRefinementValue : {0 s : LocalScope} -> {auto 0 notValue : isValueScope s = False} -> ForeignRead s
  ||| A declared function (its body reads what it reads).
  CallsFunction : {0 s : LocalScope} -> (function : QualName) -> ForeignRead s
  ||| Another relation's or a query's rows: a semijoin, an antijoin, a constant lookup.
  ReadsRelation : {0 s : LocalScope} -> (relation : QualName) -> ForeignRead s
  ||| A built-in function PostgreSQL holds stable, not immutable.
  CallsStable : {0 s : LocalScope} -> (function : StableBuiltin) -> ForeignRead s
  ||| Another computed attribute of the row: PostgreSQL computes a generated column from the row's stored columns
  ||| alone (42P17), so a computed attribute reads no computed attribute.
  ReadsComputed : (attribute : String) -> ForeignRead StoredRowScope
  ||| An attribute of a row, by name: a refinement type's predicate reads its checked value, and no row.
  ReadsRowAttribute : (attribute : String) -> ForeignRead ValueScope

||| What a pattern's CHECK passes of PostgreSQL 19.0's limits on compiling it in a write (Grizzle.PgAxiom): a path of
||| consuming copies longer than a write at max_stack_depth = 100kB compiles (AxAreCompileLimits, pgAreMaxDepth), or a
||| compile cost above a write's budget for one pattern (pgAreCompileBudgetNs), both in the measure Grizzle.Regex.Are
||| gives. Each carries the proof it passes its limit, so a cost within it is no refusal.
public export
data PatternCost : Type where
  PastStackFloor : (depth : Integer) -> (0 past : (depth > Grizzle.PgAxiom.pgAreMaxDepth.bound) = True) -> PatternCost
  PastCompileBudget : (compileNs : Integer) -> (0 past : (compileNs > Grizzle.PgAxiom.pgAreCompileBudgetNs) = True)
                   -> PatternCost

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

||| What is wrong with who owns an accumulated attribute: no fold names it, or two do.
public export
data AccumulatorFault = AccumulatorUnowned | AccumulatorOwnedTwice

||| Why a sequence or a fold is refused: the rule of its family, its sides or its accumulators it breaks. A sequence is
||| the count fold of its members: its owner's count accumulates one per member, each member's position the count
||| before it.
public export
data FamilyRule : Type where
  ||| A sequence's member terms do not end with a position after a group that pairs, in order and type, with its
  ||| owner's primary key.
  SequenceGroupNotOwnerKey : FamilyRule
  ||| A sequence's position is no natural written as the sequence states, or its count no natural written as accumulated
  ||| from 0.
  SequenceSlotsMiswritten : FamilyRule
  ||| Its `family` names no sequence constraint of its layer.
  FoldFamilyNotSequence : (family : Name) -> FamilyRule
  ||| Its `family` names a sequence of its layer that is refused.
  FoldFamilyRefused : (family : Name) -> FamilyRule
  ||| Its step is over another relation than its family's member.
  FoldStepNotMember : FamilyRule
  ||| Its end is over another relation than its family's owner.
  FoldEndNotOwner : FamilyRule
  ||| A side term other than a plain attribute, or a side filtered by a `where`.
  FoldSideNotPlain : FamilyRule
  ||| Its step does not lead with its family's group, in the family's order.
  FoldStepNotGrouped : FamilyRule
  ||| Its end does not lead with its owner's primary key, in the key's order.
  FoldEndNotKeyed : FamilyRule
  ||| Its step names a value where its monoid reads none (count) or none where it reads one, or after the value names
  ||| other than nothing or one (before, after) pair.
  FoldStepShape : (monoid : MonoidDesc) -> FamilyRule
  ||| Its end names other than one attribute after its owner's key.
  FoldEndShape : FamilyRule
  ||| Its monoid admits no plane of its step value's type.
  FoldCarrier : (monoid : MonoidDesc) -> (value : Name) -> FamilyRule
  ||| An accumulator of another type than its plane's.
  FoldPlaneType : (attribute : Name) -> (plane : TypeSpelling) -> FamilyRule
  ||| An accumulator not written as accumulated.
  FoldNotAccumulated : (attribute : Name) -> FamilyRule
  ||| An accumulator whose start is not its monoid's identity on its type.
  FoldStartNotIdentity : (attribute : Name) -> FamilyRule
  ||| A fold over a counted family names a running (before, after) pair: its members have no order to run in.
  FoldRunningOverCounted : FamilyRule
  ||| A dense sequence its caller writes over an attribute that is neither a natural nor a refinement over natural written
  ||| by its caller.
  DenseSequenceMiswritten : (attribute : Name) -> FamilyRule
  ||| A dense sequence its caller writes over an attribute no key of its relation holds alone, so two tuples could share a
  ||| value.
  DenseSequenceUnkeyed : (attribute : Name) -> FamilyRule
  ||| A hierarchy whose member terms are not its parent then its position, plain attributes of every row of its relation,
  ||| or whose slots are owned by another relation than its members'.
  HierarchyMemberShape : FamilyRule
  ||| A hierarchy whose relation is not keyed by its root's attributes and one more, the start each row is numbered by.
  HierarchyNotKeyedByRoot : FamilyRule
  ||| A hierarchy whose start, parent or position is no natural its caller writes, or whose count is no natural
  ||| accumulated from 0.
  HierarchySlotsMiswritten : FamilyRule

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
  ||| A constraint whose refusal discloses a row's existence the role may not read. The fixes: a key leading with a
  ||| claim-bound attribute, an explicit SHA-256 digest over a claim, or declaring the disclosure.
  ExistenceChannel : (constraint : DeclPath) -> (relation : QualName) -> AccessReason
  ConflictSelectUnsafe : (constraint : DeclPath) -> (reason : ConflictSelectReason) -> AccessReason
  ||| An MCP endpoint whose apps may call only reads, with an app-callable tool whose program writes.
  AppToolWrites : (tool : DeclPath) -> AccessReason
  ||| A program served under a scope with a parameter reaching the scope's refinement: the scoped attribute is pinned
  ||| only from the claim (directly, or through the scope's mapping), so no caller states another subject's value.
  ParameterOfScope : (refinement : QualName) -> (param : Name) -> AccessReason
  ||| A principal governed by a roster-backed policy on `governed` holds a write program that changes the roster
  ||| relation `roster`, itself or through a member of a family it owns (whose change moves the roster's
  ||| accumulators): refused to preserve non-escalation by construction.
  RosterEscalation : (roster : QualName) -> (governed : QualName) -> AccessReason

||| How a route's path fails its program's parameters: a segment naming no parameter of the program, or a rows
||| parameter (which a body carries); a parameter bound twice; a GET leaving a parameter unbound (a GET has no body).
||| Each carries the parameter's name.
public export
data PathFault : Type where
  PathParamUnknown : (param : Name) -> PathFault
  PathLiteralInvalid : (segment : Name) -> PathFault
  PathParamNotScalar : (param : Name) -> PathFault
  PathParamTwice : (param : Name) -> PathFault
  GetParamUnbound : (param : Name) -> PathFault
  QueryNameTwice : (name : Name) -> PathFault
  QueryDefaultInvalid : (name : Name) -> (value : PgText) -> PathFault
  StatusNotAllowed : (status : SuccessStatus) -> PathFault
  ReadServedByWriteMethod : (method : Method) -> PathFault
  RouteOverlap : (method : Method) -> PathFault
  RouteOverlapEndpoint : (method : Method) -> (other : DeclPath) -> PathFault
  CacheNotAllowed : PathFault
  ValidatorParamNotPlainText : (param : Name) -> (type : TypeSpelling) -> PathFault
  IfMatchOnGet : PathFault

||| How an MCP endpoint's tools and resources fail to fit: a tool rendered in a view no app resource of its endpoint
||| names; a confirmation field naming no member of its tool's input; a confirmation of a tool whose program does not
||| write; two resources of one name; a confirmation of no message; a resource name outside the naming rule.
public export
data McpFault : Type where
  ViewUnknown : (tool : Name) -> (view : Name) -> McpFault
  ConfirmFieldUnknown : (tool : Name) -> (field : Name) -> McpFault
  ConfirmOfRead : (tool : Name) -> McpFault
  ResourceTwice : (resource : Name) -> McpFault
  ResourceUnnamed : (resource : Name) -> McpFault
  ||| No login holds a principal serving the tool's program, so the door can run it on none.
  ToolUnserved : (tool : Name) -> McpFault
  ||| A principal the door's tools run under, held by two of their logins: a caller's claims choose the principal, so
  ||| the door could not choose which login's connection serves it.
  PrincipalTwoLogins : (principal : DeclPath) -> (login : DeclPath) -> (other : DeclPath) -> McpFault
  ||| A program a tool confirms (MCP elicitation) that an HTTP route `route` of endpoint `on` also calls: the route would
  ||| run it unconfirmed, so a confirmed program is served by its doors alone.
  ConfirmedRouted : (tool : Name) -> (on : DeclPath) -> (route : Nat) -> McpFault
  ||| A program a tool confirms that another tool, of endpoint `on`, serves without that same confirmation: a
  ||| confirmation is its program's, stated alike by every tool serving it.
  ConfirmDiffers : (tool : Name) -> (on : DeclPath) -> McpFault

||| Why an MCP endpoint's SQL tool is refused: its name is another tool's of the endpoint (a program's, or another SQL
||| tool's); or its audit is a query, or a program whose parameters are not one relation of one text
||| attribute.
public export
data SqlToolFault : Type where
  SqlToolNamedTwice : SqlToolFault
  SqlToolAuditUnshaped : (program : DeclPath) -> SqlToolFault

||| Why a claims sum's arms cannot be decoded as declared: an arm naming an attribute the claims do not declare, an
||| attribute no arm carries (never decoded), two arms of one name, an arm no token can reach (an earlier arm's
||| attributes are a subset of its own, so the earlier one decodes first whenever it would), or an attribute named
||| `arm`, which a sum holds as the name of its decoded arm.
public export
data ClaimArmFault : Type where
  ArmUnknownAttribute : (arm : Name) -> (attribute : Name) -> ClaimArmFault
  AttributeInNoArm : (attribute : Name) -> ClaimArmFault
  ArmNamedTwice : (arm : Name) -> ClaimArmFault
  ArmUnreachable : (arm : Name) -> (after : Name) -> ClaimArmFault
  ArmAttributeReserved : ClaimArmFault

||| Why a principal's release of a relation is refused: it names a base relation (a base relation is read through a
||| policy, never released); or a relation the principal's Read policy already reads (one read, one grant); or it is guarded and the principal writes a relation the released body reads, so its
||| writes could probe rows the release hides (the architecture's WriteProbeGuard: declare it interactive instead); or it
||| is gated (by the claims each gate reads, none for a constant gate) and a psql login reads the principal's reads: a
||| psql caller's claims are no verified token's but its own choice, so no psql entry reads a gated relation.
public export
data ReleaseFault : Type where
  ReleaseOfBase : ReleaseFault
  ReleaseBesidePolicy : ReleaseFault
  GuardedReleaseWrites : (written : QualName) -> ReleaseFault
  GatedUnderPsql : (claims : List QualName) -> ReleaseFault

||| The value a scope rule compares its refinement by: its claim (`claims.attribute`), or its mapping's source or target.
public export
data ScopeValue : Type where
  ScopeClaim : (claims : Name) -> (attribute : Name) -> ScopeValue
  ScopeSource : (source : Name) -> ScopeValue
  ScopeTarget : (target : Name) -> ScopeValue

||| Why a principal's policy or scope rule is refused: a policy over a relation no program the principal's logins serve
||| touches, and no psql login of it reads (a dead policy: it would grant nothing); a policy over a relation a scope rule
||| of the principal already covers (the relation holds an attribute of the scope's refinement: one rule reaches its
||| rows); a scope through a mapping whose source is not the mapping's whole key (one claim would reach many values); or a
||| scope whose claim, mapping source or target is of another type than the rule compares it at.
public export
data PolicyFault : Type where
  DeadPolicy : PolicyFault
  BesideScope : (refinement : QualName) -> PolicyFault
  ScopeSourceNotKey : (mapping : QualName) -> (source : Name) -> PolicyFault
  ScopeTypeMismatch : (refinement : QualName) -> (by : ScopeValue) -> PolicyFault
  ||| An opened layer whose relation holds an attribute of one of the principal's scope refinements.
  OpenBesideScope : (layer : SchemaName) -> (refinement : QualName) -> PolicyFault
  ||| A roster-backed policy reading a base roster relation that the principal does not list in its `hiddenReads`.
  RosterNotHiddenRead : (roster : QualName) -> PolicyFault
  ||| A write admission of a principal that calls no update program: there is no write to admit.
  AdmissionWithoutWrites : PolicyFault

||| Which digit count of a `numeric` literal exceeds PostgreSQL 19's storage format: integer digits before the decimal
||| point (`pgNumericMaxIntegerDigits`, 131072) or fraction digits after it (`pgNumericMaxFractionDigits`, 16383).
public export
data NumericDigitPart = NumericIntegerDigits | NumericFractionDigits

||| The PostgreSQL 19 digit limit of a numeric literal part.
public export
numericDigitLimit : NumericDigitPart -> Bits32
numericDigitLimit NumericIntegerDigits = pgNumericMaxIntegerDigits
numericDigitLimit NumericFractionDigits = pgNumericMaxFractionDigits

||| Why a literal is invalid: an integer outside the safe range [-(2^53 - 1), 2^53 - 1], a text that is not the
||| description's decimal spelling, a numeric literal whose digit count exceeds PostgreSQL 19's storage format, or an
||| integer that must be positive.
public export
data LiteralFault : Type where
  IntegerOutsideSafeRange : Integer -> LiteralFault
  NotADecimal : String -> LiteralFault
  NumericDigitsPastLimit : (part : NumericDigitPart) -> (actual : Bits32) -> (0 past : Lt32 (numericDigitLimit part) actual) -> LiteralFault
  NumericExponentPastLimit : (actual : Integer) -> (0 past : (Grizzle.PgAxiom.pgNumericMaxExponent < actual) = True) -> LiteralFault
  NumericOutsideFixedPrecision : (text : String) -> (precision : Bits32) -> (scale : Int32) -> LiteralFault
  ||| An integer that must be at least 1 (a row bound, a count) and is not.
  NotPositive : Integer -> LiteralFault

export
checkNumericLimit : (part : NumericDigitPart) -> (actual : Bits32) -> Lookup LiteralFault
checkNumericLimit part actual with (numericDigitLimit part < actual) proof q
  _ | True = Found (NumericDigitsPastLimit part actual q)
  _ | False = Missing

export
checkNumericExponent : (actual : Integer) -> Lookup LiteralFault
checkNumericExponent actual with (Grizzle.PgAxiom.pgNumericMaxExponent < actual) proof q
  _ | True = Found (NumericExponentPastLimit actual q)
  _ | False = Missing

||| Checks significant integer digits and total fraction digits against PostgreSQL 19's numeric format limits.
export
numericPartsFault : List Char -> List Char -> Lookup LiteralFault
numericPartsFault ip fp =
  let intCount : Bits32 = cast (length (dropWhile (== '0') ip))
      fracCount : Bits32 = cast (length fp) in
  case checkNumericLimit NumericIntegerDigits intCount of
    Found f => Found f
    Missing => checkNumericLimit NumericFractionDigits fracCount

||| If `s` is a canonical integer or decimal text (`-`? digits (`.` digits)?) whose digit count exceeds PostgreSQL 19's
||| numeric format bounds, returns the tagged `NumericDigitsPastLimit` fault naming the exceeded part and actual count.
export
numericTextFault : String -> Lookup LiteralFault
numericTextFault s =
  let body = case unpack s of
        ('-' :: rest) => rest
        cs => cs
      isAscDigit : Char -> Bool
      isAscDigit c = c >= '0' && c <= '9' in
  case break (== '.') body of
    (ip, []) =>
      if not (isNil ip) && all isAscDigit ip then numericPartsFault ip [] else Missing
    (ip, '.' :: fp) =>
      if not (isNil ip) && not (isNil fp) && all isAscDigit ip && all isAscDigit fp
        then numericPartsFault ip fp
        else Missing
    _ => Missing

||| What is wrong with who owns a position attribute: no dense sequence, sequence or hierarchy written as its position
||| owns it; two do; or a dense sequence written as a position names an attribute written otherwise.
public export
data PositionFault : Type where
  PositionUnowned : PositionFault
  PositionOwnedTwice : PositionFault
  PositionOwnerOverUnpositioned : PositionFault

||| Which of a kind's ends a payload relation holds.
public export
data PayloadRole = PayloadOutput | PayloadError

||| Where in a payload an attribute stands: a flat field, a sequence's element, or a tagged field's arm.
public export
data PayloadPart = FlatPart | SequencePart | ArmPart

||| The kind of declaration a flow's name names, as a flow refusal names it.
public export
data FlowItemKind : Type where
  ItemFlow : FlowItemKind
  ItemTask : FlowItemKind
  ItemGroup : FlowItemKind
  ItemRoot : FlowItemKind
  ItemEdge : FlowItemKind
  ItemResource : FlowItemKind
  ItemPauseHandle : FlowItemKind
  ||| A group's or root's finish, the task kind `<Join>Finish`.
  ItemFinish : FlowItemKind
  ||| A task, group, root or finish: the kinds of one flow share a namespace.
  ItemKind : FlowItemKind
  ||| A resource, pause handle or root: an operator pauses each by its name.
  ItemPauseTarget : FlowItemKind
  ItemRead : FlowItemKind
  ||| A literal union's handle.
  ItemHandle : FlowItemKind
  ItemField : FlowItemKind
  ItemTag : FlowItemKind
  ||| A `byArm` spawn's arm.
  ItemArm : FlowItemKind
  ItemUse : FlowItemKind
  ItemScheduleMember : FlowItemKind
  ||| An attribute of a task's or group's input relation.
  ItemInputAttribute : FlowItemKind
  ||| An attribute of a kind's output or error relation: of a flat field, of a sequence's element, of a tagged arm.
  ItemPayloadAttribute : PayloadRole -> PayloadPart -> FlowItemKind
  ||| A relation or program name den composes for the flow.
  ItemDenName : FlowItemKind
  ||| An attribute of a commanded root's request relation.
  ItemRequestAttribute : FlowItemKind
  ||| A relation parameter a task read binds to rows of a sequence.
  ItemRowsParam : FlowItemKind
  ||| A relation a task's input is founded on.
  ItemFounded : FlowItemKind

||| The declaration of a flow a refusal stands at.
public export
data FlowSite : Type where
  SiteTask : (task : Name) -> FlowSite
  SiteEdge : (edge : Name) -> FlowSite
  SiteGroupStart : (group : Name) -> FlowSite
  SiteGroupFinish : (group : Name) -> FlowSite
  SiteRootStart : (root : Name) -> FlowSite
  SiteRootFinish : (root : Name) -> FlowSite
  ||| A root's exclusive key.
  SiteRootExclusive : (root : Name) -> FlowSite

||| The five fields of a schedule's cron.
public export
data ScheduleField = CronMinute | CronHour | CronDayOfMonth | CronMonth | CronDayOfWeek

||| Why a root's UTC window is none: an hour outside a day's 0 to 24, opening at or after it closes, or the whole day
||| (which is no window: a root of no window runs always).
public export
data WindowFault = WindowHourOutsideDay | WindowEmpty | WindowWholeDay

||| Why a task's due is none: a field that is no flat timestamp field of its input, a delay below a millisecond, or
||| one past den's longest.
public export
data DueFault : Type where
  DueNotTimestamp : (field : Name) -> DueFault
  DueNotPositive : DueFault
  DuePastLongestDelay : DueFault

||| Why a `byArm` spawn is none: its field is no tagged output field, the tag is none of the field's, or a listed arm
||| spawns nothing (an arm that spawns nothing is left unlisted).
public export
data ArmFault : Type where
  ArmNoTaggedField : (field : Name) -> ArmFault
  ArmNoTag : (field : Name) -> (tag : Name) -> ArmFault
  ArmSpawnsNothing : (field : Name) -> (tag : Name) -> ArmFault

||| Why a spawn's bindings are not its target's input, each field bound once: a field bound by none of them, a
||| binding of a field the target's input does not hold, a field bound twice.
public export
data BindFault : Type where
  BindUnbound : (target : Name) -> (field : Name) -> BindFault
  BindNoField : (target : Name) -> (field : Name) -> BindFault
  BindTwice : (target : Name) -> (field : Name) -> BindFault

||| Why a projection reaches outside its context.
public export
data FlowProjectionFault : Type where
  NoInputField : (field : Name) -> FlowProjectionFault
  NoOutput : FlowProjectionFault
  NoOutputField : (field : Name) -> FlowProjectionFault
  NoValueSequence : FlowProjectionFault
  NoTupleSequence : FlowProjectionFault
  NoElementAttribute : (attribute : Name) -> FlowProjectionFault
  NoArmMatched : FlowProjectionFault
  NoArmAttribute : (attribute : Name) -> FlowProjectionFault
  NoSequenceField : (field : Name) -> FlowProjectionFault
  ||| A start ranging over an output: a start has none.
  StartRangesOutput : FlowProjectionFault
  ||| An arm whose spawn is not one spawn of its edge's target.
  ArmSpawnsMany : FlowProjectionFault
  ||| A leaf of the description's expressions den's projections do not have.
  NotAProjection : FlowProjectionFault

||| Why a root's precondition is none: it names no flow of the installation, its own flow, or a flow whose
||| preconditions lead back to it.
public export
data PreconditionFault : Type where
  PreconditionUnknownFlow : (flow : Name) -> PreconditionFault
  PreconditionOwnFlow : PreconditionFault
  PreconditionCycle : (flow : Name) -> PreconditionFault

||| What makes a migration statement unsafe inside one transaction, each op by its number and a table by its key's
||| identifier parts.
public export
data UnsafeStatement : Type where
  OpStopsTraffic : (op : Bits32) -> (table : List String) -> UnsafeStatement
  OpLacksPrecondition : (op : Bits32) -> UnsafeStatement
  OpNamesNoLockSubject : (op : Bits32) -> UnsafeStatement
  OpLocksUnknownDomainHolders : (op : Bits32) -> UnsafeStatement
  ForeignKeyDroppedAsConstraint : (table : List String) -> UnsafeStatement
  StopsTrafficTouchingRows : UnsafeStatement
  OpValidatesUnadded : (op : Bits32) -> UnsafeStatement
  OpLeavesNotValid : (op : Bits32) -> UnsafeStatement
  OpGuardAfterNonAtomicCommit : (op : Bits32) -> UnsafeStatement
  MultipleExclusiveTables : (firstTable : List String) -> (firstOp : Bits32) -> (secondTable : List String) -> (secondOp : Bits32) -> UnsafeStatement
  OpValidateNotIsolated : (table : List String) -> (op : Bits32) -> UnsafeStatement

||| Why a new generation's write functions cannot serve beside the committed ones: a dangerous cycle through a
||| counterflow link on a relation, or row locks taken in a cycle over relations.
public export
data BesideConflict : Type where
  BesideNotRobust : (relation : String) -> BesideConflict
  BesideRowCycle : (relations : NonEmpty String) -> BesideConflict
  BesideSchemaMoved : (from : String) -> (to : String) -> BesideConflict
  BesideColumnRenamed : (relation : String) -> (from : String) -> (to : String) -> BesideConflict

||| Why a declared retirePredecessor retires nothing: the installation has no committed generation, the draft serves the
||| committed contract again (the data-only arm retires the predecessor by its own rule), or the two generations' write
||| functions run together (the window stays adjacent).
public export
data RetireNeedless = NoCommittedGeneration | ServesCommittedContract | GenerationsRunTogether

||| Why an object a drop depends on stays installed past the folder:
||| - `StatedByNext`: the next schema states it;
||| - `KeptByWindow`: a generation the installation's compatibility window still serves beside keeps it (released by
|||   drafting this folder without the drop, draining that generation's deployments, then drafting the drop with
|||   `--contract`);
||| - `KeptByConsumer`: another installation's committed reads keep it (released once those readers move off it in a
|||   coordinated migration);
||| - `HoldsRows`: a content-addressed table holds rows and is never released by a migration (the object itself or a
|||   content-addressed dependency kept for one).
public export
data DropHolder = StatedByNext | KeptByWindow | KeptByConsumer | HoldsRows

||| Which literal of the description is invalid.
public export
data LiteralSite : Type where
  LiteralNumeric : LiteralSite
  LiteralQueryDefault : Name -> LiteralSite
  LiteralRowBound : LiteralSite
  LiteralByteBound : LiteralSite
  LiteralTakeCount : LiteralSite
  LiteralWatchFreshness : LiteralSite

||| What bears a name an author left empty.
public export
data NameBearer : Type where
  BearsRelation : NameBearer
  BearsRelationParameter : NameBearer
  BearsSchemaLayer : NameBearer
  BearsBaseLayer : NameBearer
  BearsClaimsDeclaration : NameBearer
  BearsConfirmationField : NameBearer
  BearsConstraint : NameBearer
  BearsFunction : NameBearer
  BearsLockGroup : NameBearer
  BearsLoginRole : NameBearer
  BearsNamedType : NameBearer
  BearsNestedRelation : NameBearer
  BearsPrincipal : NameBearer
  BearsProjectedAttribute : NameBearer
  BearsPsqlLogin : NameBearer
  BearsQuery : NameBearer
  BearsReadBack : NameBearer
  BearsRefinementType : NameBearer
  BearsSumType : NameBearer
  BearsSumTag : NameBearer
  BearsTokenClaim : NameBearer
  BearsWatch : NameBearer
  BearsAttribute : NameBearer
  BearsEndpoint : NameBearer
  BearsEnumeratedType : NameBearer
  BearsEnumeratedValue : NameBearer
  BearsExpectedArm : NameBearer
  BearsUpdateProgram : NameBearer

||| What is given empty where at least one is needed.
public export
data EmptySubject : Type where
  NameOfBearer : NameBearer -> EmptySubject
  TermsOfSide : EmptySubject
  LoginPrincipals : EmptySubject
  McpEndpointTools : EmptySubject
  HttpEndpointRoutes : EmptySubject
  RelationParameterAttributes : EmptySubject
  UpdateProgramChanges : (program : QualName) -> EmptySubject
  AtomBindingVariable : (variable : Name) -> EmptySubject
  RuleProjection : EmptySubject
  SumArms : (sum : QualName) -> EmptySubject
  RelationAttributes : EmptySubject
  ConstantHeading : EmptySubject
  LockGroupKey : EmptySubject
  OrderTerms : EmptySubject
  TakeTuples : EmptySubject
  ClaimsAttributes : EmptySubject
  HeadingOfDerived : EmptySubject
  RelationParameterHeading : EmptySubject
  FunctionTuples : EmptySubject

||| A wire met where one scalar stands (a COPY column, a page order, a claim): a field of another wire, or a sum inside a sum's arm.
public export
data NonScalarWire = WireComposite | WireArray | WireSum | WireEnumeration | WireNestedSum | WireSet

||| What a load reads that its laws do not judge yet, beside its relation inputs' rows: each names the relation it reads where
||| one is read.
public export
data LoadReadFault : Type where
  ||| A change's input beyond one relation input's rows, keyed reads and keyed tests of them (an atom of another kind, a union,
  ||| a dependent join other than a test, a test of more than one relation).
  ReadBeyondKeyedTests : LoadReadFault
  ||| A relation read beside a relation input's rows whose primary key no equality binds: it would be scanned.
  UnkeyedRead : (relation : QualName) -> LoadReadFault
  ||| A term reading two of the relations a change reads beside its relation input.
  ReadOfReads : LoadReadFault
  ||| An inserted row taking a value of a relation read beside its relation input.
  RowFromRead : (relation : QualName) -> LoadReadFault
  ||| A relation read beside a relation input that a change over a relation input writes: whether it holds would depend
  ||| on the documents before it.
  ReadOfStagedWrite : (relation : QualName) -> LoadReadFault
  ||| A change over a relation input reading another relation in a stratum after the load's first.
  ReadAfterFirstStratum : LoadReadFault
  ||| A relation the load writes once (a change reading no relation input) that a law of an insert over a relation input
  ||| judges.
  LawOverLoadWrite : (relation : QualName) -> LoadReadFault

||| A construct this engine does not implement yet, one arm each, carrying what its message names.
public export
data Unimplemented : Type where
  -- access proofs and endpoints
  ReadNoPrincipalServes : Unimplemented
  WriteNoPrincipalServes : Unimplemented
  CallWhereAccessProofReads : Unimplemented
  RaisingTermOverHiddenRow : Unimplemented
  UndecidedOrderOverHiddenRow : Unimplemented
  ChangeUnderCascade : Unimplemented
  PolicyOutsideClaimEqualities : Unimplemented
  ClaimBoundReadPolicyOnDerived : Unimplemented
  CallWhereConcurrencyProofReads : (function : String) -> Unimplemented
  -- derived relations, keys and constraints
  DerivedOverShapedBody : Unimplemented
  DerivedReadsItself : Unimplemented
  ConstraintSideOverImported : Unimplemented
  ReadOfImported : Unimplemented
  ||| A keyset page of a read of an imported relation (each principal's pages over its own barrier view).
  PageOfImport : Unimplemented
  ||| One imported relation read twice in one statement (its barrier view's body subplan would be named twice).
  ImportReadTwice : Unimplemented
  ||| A publication of a derived relation stating a gate (its reader, another installation, holds none of its claims).
  PublicationOfGated : Unimplemented
  ||| A read of an import of a derived relation binding its key (its publisher plans the relation read whole).
  KeyedReadOfDerivedImport : Unimplemented
  ||| A read of an import of a derived relation whose publisher's plan has subplans of its own (their names could be the
  ||| reader's).
  DerivedImportWithSubplans : Unimplemented
  ||| A snapshot's body that inherits a gate from a derived relation it reads (a snapshot runs ungated: it states no gates yet).
  GatedSnapshotBody : Unimplemented
  OwnRowsOutsideRecursion : Unimplemented
  ScalarFunctionAsRows : (function : Name) -> Unimplemented
  DenseSequenceOverDerivedOrImported : Unimplemented
  ||| A hierarchy over a relation other than an insert-only base relation (a mutable, derived or imported one).
  HierarchyOverOtherThanInsertOnly : Unimplemented
  ||| A hierarchy owning its positions (`g.positionWritten`): only one its caller writes.
  HierarchyPositionWritten : Unimplemented
  DenialConstraintDeclared : Unimplemented
  ConstraintOtherThanKeyOrInclusion : Unimplemented
  SetWiseOverlapTerm : Unimplemented
  ||| A predecessor term of a set-wise inclusion one of whose sides is a derived relation (its probes are the sides'
  ||| definitions' deltas, which read no predecessor yet).
  PredecessorOverDerivedSide : Unimplemented
  ||| A set-wise inclusion whose child side holds an accumulator its family's appends move: its rows arrive anew at
  ||| each append, which no arrival probe reads yet.
  AccumulatorOnChildSide : Unimplemented
  SetWiseSelectionReadsNothing : Unimplemented
  PredecessorBesideOverlap : Unimplemented
  TemporalSideWithoutOverlap : Unimplemented
  OverlapBesidePredecessor : Unimplemented
  PredecessorSideWithoutPredecessor : Unimplemented
  KeyOverSelectedRows : Unimplemented
  KeyOverlapBeforeLast : Unimplemented
  KeyOfOverlapAlone : Unimplemented
  KeyOfTwoOverlaps : Unimplemented
  KeyOverPredecessors : Unimplemented
  KeyOverFloat : (attribute : String) -> Unimplemented
  KeyOverUnprecisedNumeric : Unimplemented
  KeyOverIntegralNumeric : Unimplemented
  KeyOverNestedRefinement : Unimplemented
  KeyOverVector : Unimplemented
  KeyOverUnboundedBytea : Unimplemented
  KeyOverSearchDocument : Unimplemented
  KeyOverSet : Unimplemented
  KeyOverUnfixedRange : Unimplemented
  ||| An inferred head attribute over a body other than rules of relation atoms (a recursive rule, values, a nested
  ||| relation, an atom over a parameter, a bound query or a sum's arm): state its type.
  InferredHeadOverBody : Unimplemented
  ||| A type stated as inferred where no head infers it: a derived relation's head attribute alone is.
  InferredTypeOutsideHead : Unimplemented
  ReorderingKeptHandles : (enumeration : QualName) -> Unimplemented
  HandleBeforeKept : (enumeration : QualName) -> Unimplemented
  ChangingOrderedness : (enumeration : QualName) -> Unimplemented
  EnumerationPastCodes : (enumeration : QualName) -> Unimplemented
  ComputedUnprovedPrecondition : (function : String) -> Unimplemented
  ComputedTypeInDerived : (attribute : String) -> Unimplemented
  -- types and their storage
  SumTypedValue : Unimplemented
  Utf8ByteaUnbounded : Unimplemented
  Utf8ByteaBoundOutside : (most : Nat) -> Unimplemented
  NestedRefinement : Unimplemented
  EnumerationTypedValue : Unimplemented
  SetTypedValue : Unimplemented
  ScalarTypeStored : (type : TypeSpelling) -> Unimplemented
  PositionAttributeStored : Unimplemented
  AccumulatedAttributeStored : Unimplemented
  DeclaredFunctionStored : Unimplemented
  ReaderEntryTooWide : (entry : String) -> Unimplemented
  -- programs: their check and typing
  ProjectionNamesTwice : Unimplemented
  HeadingNamesTwice : Unimplemented
  ParametersOfOneName : Unimplemented
  SnapshotBodiesOfOneName : Unimplemented
  ComparisonOfPredicates : Unimplemented
  NestedDisjunctionOfTests : Unimplemented
  ExpressionUnchecked : Unimplemented
  AtomOverOther : Unimplemented
  BindingToPredicate : Unimplemented
  PredicateAsTerm : Unimplemented
  AggregationRead : Unimplemented
  AggregateOfPredicate : Unimplemented
  GuardOnDerived : Unimplemented
  GuardBindingBeyondRowField : Unimplemented
  GuardBeyondSemijoin : Unimplemented
  PutBesideOtherConstraint : Unimplemented
  PutOfFilledAttribute : Unimplemented
  DeleteBeyondKey : Unimplemented
  LoadWrite : Unimplemented
  ||| A load reading beside its relation inputs' rows what its laws do not judge yet.
  LoadRead : LoadReadFault -> Unimplemented
  ||| A change of several branches one of which is no expression's rules or states guards (several branches state their
  ||| conditions as selections).
  ChangeBranches : Unimplemented
  LetRead : Unimplemented
  ||| A let of an update program reading no relation of the catalogue (its own split read would read nothing stored).
  LetReadingNoRelation : Unimplemented
  ||| Lowering an update program's outcome arms (checked and planned; their in-function evaluation lands next).
  WriteOutcome : Unimplemented
  ||| A bound query's relation parameter bound to rows other than a relation parameter's own where no let binds them: at
  ||| a bound query's own atoms, or inside rows a reader binds (a reader's rule let-binds the rows it states, and those
  ||| its bound queries' tests state).
  RowsNotLetBound : Unimplemented
  ||| Rows a reader binds stated by a relation expression other than a union of rules.
  RowsBeyondRules : Unimplemented
  ||| Rows a bound query's rules state reading one of its scalar parameters.
  RowsReadingParameter : Unimplemented
  GateReadingParameter : Unimplemented
  PagedReadBack : Unimplemented
  PagedSnapshotBody : Unimplemented
  ||| A relation parameter no statement of its program reads: an input nothing reads, which no statement would type.
  ParameterUnread : Unimplemented
  ConstantLookupBeyondValueIdentity : Unimplemented
  ComparisonOfTwoTypes : Unimplemented
  EqualityOfType : Unimplemented
  OrderingOfType : Unimplemented
  AttributeOfUnheldAtom : Unimplemented
  ParameterAsTerm : Unimplemented
  ClaimReadByProgram : Unimplemented
  SemijoinValueOutsideHead : Unimplemented
  AntijoinValueOutsideHead : Unimplemented
  TermReadingUnheld : Unimplemented
  NamedQueryAsAtom : (query : Name) -> Unimplemented
  ||| A set-returning builtin's rows (r.rest, r.split, ...) where the rule reading them is not planned yet.
  BuiltinRows : Unimplemented
  ||| A sum arm read as rows (sumArm), checked (its cell a sum declaring the arm, its heading the arm's fields) before its rows are planned.
  SumArmRows : Unimplemented
  ||| An existence test (a semijoin or an antijoin) over a set-returning builtin's rows.
  ExistenceOverBuiltin : Unimplemented
  BindingOfTwoTypes : Unimplemented
  UnionBeyondValueIdentity : Unimplemented
  RulesOfDifferentHeadings : Unimplemented
  -- planning
  PlanUnclosedSelection : Unimplemented
  ||| A join of more than eight relations one of whose fences leaves a relation its own accesses do not reach: it is read
  ||| only by seeks of relations the fence leaves outside it (Plan.Enumerate.buildFence).
  PlanUngroundedFence : Unimplemented
  ||| A nested child whose statement reads its parent rows under a grouping, a union or a fence, which expose no
  ||| parent-row number.
  PlanChildBelowTop : Unimplemented
  ||| A nested child reading a row above its parent (its grandparent's or higher), which its parent rows do not carry.
  PlanChildReadsAncestor : Unimplemented
  PlanPagedRead : Unimplemented
  PlanBidirectionalPage : Unimplemented
  ||| A positioned page over a base relation a write program changes: its rank index's maintenance in the write function is
  ||| not lowered yet (a stored relation's maintenance keeps it, by its row hook), and a rank its writes do not keep would
  ||| place rows wrongly.
  PositionedPageOverWrites : Unimplemented
  PageOfAtMostOneRow : Unimplemented
  PageOrderOfNoColumn : Unimplemented
  PageOrderAcrossRelations : Unimplemented
  PageOrderedByComputed : Unimplemented
  PageOrderOfNonScalar : (kind : NonScalarWire) -> Unimplemented
  PlanFirstWriterWins : Unimplemented
  PlanInsertOtherFill : Unimplemented
  WriteUnplannedGuards : Unimplemented
  WriteBeyondOneRegion : Unimplemented
  PutOfNoValues : Unimplemented
  PlanUpdate : Unimplemented
  PlanDelete : Unimplemented
  PlanGuardedUpdateOrDelete : Unimplemented
  PlanUpdateSettingNothing : Unimplemented
  PlanProbeOverSeveralInserts : Unimplemented
  PlanLockingProbe : Unimplemented
  PlanChildrenProbe : Unimplemented
  GuardOnUnsubmittedKey : Unimplemented
  SplitReadBeyondSemijoin : Unimplemented
  GuardWithoutSourceLock : Unimplemented
  ||| A set-wise check over a derived side whose selection the probe would test on the definition's rows.
  ProbeSelectedDerivedSide : Unimplemented
  ||| A derived relation's arrivals no one match region (under its existence tests) holds: a grouping, an order, a
  ||| lateral join.
  ProbeUnfusedDerivedArrivals : Unimplemented
  ||| A derived parent an arm of whose definition, bound by an arrival, has an order and limit, a recursion, a lateral join
  ||| or an aggregation not over one match region on the path to a paired column.
  ProbeJoinedDerivedParent : Unimplemented
  ||| A derived parent an aggregating arm of whose definition the probe binds by only part of its group key, naming the
  ||| group key columns no pair binds: the probe would read every group of the bound part, not one keyed group.
  ProbeGroupKeyUnbound : (relation : QualName) -> (unbound : NonEmpty AttrName) -> Unimplemented
  ||| A derived parent losing rows otherwise than by an insert into a relation one region tests under an antijoin of an
  ||| arm of its definition (a removal or an update of a relation it reads, a test below an aggregation), or a derived
  ||| child gaining rows otherwise than by an insert (Plan.Catalogue derivedLeavers).
  ProbeDerivedRowsOtherwise : Unimplemented
  ||| A tuple constraint over a derived relation whose rows a write makes arrive otherwise than by an insert into a
  ||| relation its definition reads positively: an update, a deletion under an antijoin, a change below an aggregation.
  ProbeDerivedGainsOtherwise : Unimplemented
  ||| A derived relation's key probed at commit whose arrivals, or an arm of whose definition, no one match region under
  ||| existence tests of one table each holds, or two of whose rows compare by a column of no equality.
  ProbeDerivedKeyArm : Unimplemented
  ||| A stored derived relation whose groups or rows carry a count (GroupCount, Multiplicity): its counted kernel.
  MaintainCountedRelation : Unimplemented
  ||| A checked denial constraint's delta check in a write (the denial lane's).
  MaintainDenialCheck : Unimplemented
  ||| A stored derived relation one of whose arms is no match region under existence tests of one table each.
  MaintainArmShape : Unimplemented
  ||| A change of a relation a stored derived relation reads whose rows do not name each of its key columns: read
  ||| through another derived relation, by a column the definition does not equate to the key, or by a column the
  ||| change itself sets, so the keys whose rows it changes are not its rows' own.
  MaintainKeyUnread : Unimplemented
  SequenceOverDerivedOrImported : Unimplemented
  FoldOverDerivedOrImported : Unimplemented
  ||| A fold's running (before, after) pair on a member its program appends.
  FoldRunningPairAppended : Unimplemented
  ||| A sequence drawing its positions on a member its program appends.
  SequenceDrawingPositions : Unimplemented
  ||| A put into a sequence's members.
  PutIntoSequenceMembers : Unimplemented
  ||| A removal of a sequence's member (its positions would leave a gap).
  RemovingSequenceMember : Unimplemented
  ||| A removal or an update of a member of a family a fold over reads a value of.
  ChangingValuedFoldMember : Unimplemented
  GuardedChangeFromStoredRows : Unimplemented
  OrderKeyPastColumns : Unimplemented
  OrderKeyOverCorrelation : Unimplemented
  OrderKeyNotOutput : Unimplemented
  ExistenceOverSetHead : Unimplemented
  ExistenceOverOtherTerm : Unimplemented
  ExistenceBeyondOneRegion : Unimplemented
  ||| An existence test over an aggregation that binds its group keys by the outer row's columns: a group per outer row,
  ||| which a grouped lateral fence (one keyed group read per outer row) is to read (Logical.KeyedGroups).
  ExistenceOverOuterKeyedGroups : Unimplemented
  LetBindingPlanned : Unimplemented
  LetBindingRows : Unimplemented
  CallRead : (function : String) -> Unimplemented
  OrderBeyondOneRegion : Unimplemented
  NearestFirstOrder : Unimplemented
  NestedUnionPlanned : Unimplemented
  RecursiveRulePlanned : Unimplemented
  DependentJoinPlanned : Unimplemented
  DerivedReadByName : Unimplemented
  GroupingTermBeyondColumn : Unimplemented
  AggregateTermBeyondColumn : Unimplemented
  AggregationOverSplitSemijoin : Unimplemented
  AggregationOverNoRelation : Unimplemented
  UnionOrderKeyPastOutput : Unimplemented
  UnionOrderKeyNotOutput : Unimplemented
  -- lowering
  TypeWireUnlowered : Unimplemented
  LoginPrincipalServesNothing : (login : QualName) -> (principal : QualName) -> Unimplemented
  ClaimOfNonScalarType : (kind : NonScalarWire) -> (claims : String) -> (field : String) -> Unimplemented
  ||| A COPY of a relation input's column whose value is no scalar (a sum, a composite, an array), by its kind and column.
  CopiedNonScalar : (kind : NonScalarWire) -> (column : String) -> Unimplemented
  ||| A COPY of a relation input's column (or sum arm field) whose type has no binary COPY form (inet, cidr, money, or a
  ||| vector inside a sum arm, which has no built-in array element OID), by its type and column path.
  CopiedWithoutBinaryForm : (type : TypeSpelling) -> (column : List Name) -> Unimplemented
  FirstWriterWinsReadBack : Unimplemented
  ||| A read-back column whose SQL type is an array: a write function answers each read-back column as an array of its
  ||| values, and PostgreSQL holds no array of arrays.
  ArrayColumnReadBack : Unimplemented
  WriteOverParameterLimit : Unimplemented
  LoadServedByRoute : Unimplemented
  LoadServedByTool : Unimplemented
  ||| A snapshot served by an HTTP route, an MCP tool or a SQL tool's audit (Check.Access binds none yet).
  SnapshotServedByEndpoint : Unimplemented
  McpDoorTwoPrincipals : Unimplemented
  LoadAuditingSqlTool : Unimplemented
  PageServedByGet : Unimplemented
  WriteServedByGet : Unimplemented
  -- the pipeline and migrations
  LoweringExport : (exported : DeclPath) -> Unimplemented
  ||| A program no schema module exports that the endpoints of login roles of more than one schema module serve: no
  ||| generated module holds it without another importing it from there, an import the schema modules do not have.
  ServedAcrossModules : (program : DeclPath) -> Unimplemented
  MigrationWithoutLoginContract : Unimplemented
  LoginRepeated : (login : String) -> Unimplemented
  ||| A bundle whose installations' next reads do not resolve against their publishers' next publications.
  BundleReadsUnresolved : Unimplemented
  ||| Installations that read each other: no order puts each publisher before its readers.
  InstallationsReadEachOther : Unimplemented
  ||| A login kept bound while its next generation no longer reads all its committed generation reads.
  RetainedLoginReadsLess : Unimplemented
  ApplyingRelationRename : (from : QualName) -> (to : QualName) -> Unimplemented
  ApplyingColumnRename : (relation : QualName) -> (from : String) -> (to : String) -> Unimplemented
  ChangingInstalled : (kind : ObjKind) -> (key : List String) -> Unimplemented
  ReplacingInstalled : (kind : ObjKind) -> (key : List String) -> Unimplemented
  DroppingRetainedDependency : (kind : ObjKind) -> (key : List String) -> (keptKind : ObjKind) -> (kept : List String)
                            -> (holder : DropHolder) -> Unimplemented
  StatementOutsideTransaction : (why : UnsafeStatement) -> Unimplemented
  -- den flows
  DenSeatFieldUnheld : (root : Name) -> (field : Name) -> Unimplemented
  DenRetryOnce : (kind : Name) -> Unimplemented
  DenWaitsOnce : (kind : Name) -> Unimplemented
  DenReadOfNonUnion : (task : Name) -> (query : Name) -> Unimplemented
  ||| A den task's read of an app snapshot binding none of its parameter `param`.
  DenSnapshotParameterUnbound : (task : Name) -> (snapshot : Name) -> (param : Name) -> Unimplemented
  ||| A den task's read of an app snapshot whose body takes or searches a count its parameter `param` holds (a bound term
  ||| of the task's input is no count).
  DenSnapshotCountParam : (task : Name) -> (snapshot : Name) -> (param : Name) -> Unimplemented
  DenSpawnEachOfMissing : (edge : Name) -> (sequence : Name) -> Unimplemented
  DenSpawnByArmUntagged : (edge : Name) -> Unimplemented
  DenSpawnByArmOfOther : (edge : Name) -> (field : Name) -> Unimplemented
  DenGivenTaggedField : (root : Name) -> (field : Name) -> Unimplemented
  DenSequenceBinding : (kind : Name) -> (field : Name) -> Unimplemented
  DenInputTaggedField : (kind : Name) -> (field : Name) -> Unimplemented
  DenCommitLets : (kind : Name) -> (program : Name) -> Unimplemented
  DenCommitConflictTypedFail : (kind : Name) -> (program : Name) -> (arm : Name) -> Unimplemented
  DenCommitParameterOfEnd : (kind : Name) -> (program : Name) -> (parameter : Name) -> Unimplemented
  DenCommitChangeReadsNoParameter : (kind : Name) -> (program : Name) -> (relation : Name) -> (parameter : Name) -> Unimplemented
  DenCommitChangeUnguarded : (kind : Name) -> (program : Name) -> (relation : Name) -> Unimplemented
  DenWriterOutsideLayer : (writer : Name) -> Unimplemented

||| Why a byte bound beside fields (keyTextBytes) sizes no text: the field at `field` (its index among them) has no
||| byte bound or no size an index entry holds; or the fields alone take `bytes` of an entry PostgreSQL limits to
||| `limit`, past the most that leaves a text one byte.
public export
data BesideFault : Type where
  BesideFieldUnsized : (field : Nat) -> BesideFault
  BesideNoRoom : (bytes : Bits32) -> (limit : Bits32) -> BesideFault
  ||| A bytea stating its bound beside fields: keyTextBytes sizes a text; a bytea states its bound in bytes.
  BesideOverBytea : BesideFault

||| Why a query read as an atom of another rule (a bound query) is refused, at that atom's source: it must be a union
||| of rules over what the reader can bind (unfolded into a reader of terms, bound as a set where either aggregates).
||| Why a positioned page (a page addressed by its position, Plan.Catalogue) cannot be read in O(log n + k): a rank
||| index (Sql.Rank) counts one relation's rows in one order within the values its read binds by equality, so a position
||| is found by its counts only where the read is exactly that.
public export
data PositionedFault : Type where
  ||| The read tests its rows by a condition other than its scope's equalities (a pattern, an existence test, an
  ||| inequality): no count holds the rows it keeps, so a position past them is found only by reading them, O(offset).
  PositionedResidual : PositionedFault
  ||| The read joins two relations or more.
  PositionedJoin : PositionedFault
  ||| The read's relation is derived and not stored, so no table holds its rows for a count to rank.
  PositionedOverComputed : PositionedFault
  ||| The read's order is not one direction of columns of its relation (two directions, a computed key).
  PositionedOrderOffRelation : PositionedFault

public export
data BoundQueryFault : Type where
  ||| The bound query is a relation expression other than a union of rules or an order or take of one (a nesting, a
  ||| recursion, a page, a nearest).
  NotRules : BoundQueryFault
  ||| It reads itself, through the queries it binds.
  ReadsItself : BoundQueryFault
  ||| A parameter it declares that the binding leaves unbound.
  LacksParam : (param : Name) -> BoundQueryFault
  ||| A binding of a parameter it does not declare, or of a scalar one as tuples or a relation one as a term.
  StrayParam : (param : Name) -> BoundQueryFault
  ||| A relation parameter bound to rows whose heading is not the heading it declares, exactly.
  RowsOfAnotherHeading : (param : Name) -> BoundQueryFault
  ||| An argument of a scalar parameter of another type than it declares.
  ArgumentOfAnotherType : (param : Name) -> BoundQueryFault
  ||| An argument reading an attribute of the atom it binds (of any atom of the rule, where the query is bound as a set
  ||| before the rule's region), or of the parent of a nested relation.
  ArgumentReadsItsAtom : (param : Name) -> BoundQueryFault

||| What den refuses of a flow, each naming the declaration it is about. A name that resolved to nothing is the
||| author's text, which the message shows escaped.
||| What a task does with a row of a relation its input keys: waits for it, or holds its input included in it.
public export
data KeyedUse = Awaited | FoundedOn

public export
data FlowRefusal : Type where
  BadName : (what : FlowItemKind) -> (name : Name) -> FlowRefusal
  Twice : (what : FlowItemKind) -> (name : Name) -> FlowRefusal
  NoRoot : FlowRefusal
  UnknownKind : (site : FlowSite) -> (kind : Name) -> FlowRefusal
  SpawnsRoot : (site : FlowSite) -> (root : Name) -> FlowRefusal
  StartsItself : (group : Name) -> FlowRefusal
  DeadEdge : (edge : Name) -> FlowRefusal
  EdgeSpawnsOther : (edge : Name) -> (kind : Name) -> FlowRefusal
  Unowned : (kind : Name) -> FlowRefusal
  FinishReadsAlien : (join : Name) -> (kind : Name) -> FlowRefusal
  UnknownUse : (site : FlowSite) -> (use : Name) -> FlowRefusal
  NoSeats : (resource : Name) -> FlowRefusal
  BadWindow : (root : Name) -> (fault : WindowFault) -> FlowRefusal
  BadCron : (root : Name) -> (field : ScheduleField) -> FlowRefusal
  ||| A schedule member that is not letters and digits.
  BadScheduleMember : (root : Name) -> (member : Name) -> FlowRefusal
  ScheduleNotDerived : (root : Name) -> FlowRefusal
  BadDue : (task : Name) -> (fault : DueFault) -> FlowRefusal
  BadProjection : (site : FlowSite) -> (fault : FlowProjectionFault) -> FlowRefusal
  BadArm : (site : FlowSite) -> (fault : ArmFault) -> FlowRefusal
  BadBind : (site : FlowSite) -> (fault : BindFault) -> FlowRefusal
  ||| A row a task awaits or its input is founded on, a key field of it bound by no flat input field. The relation is
  ||| the author's name, which den resolves at lowering, in the flow's layer.
  BadKeyedRow : (task : Name) -> (use : KeyedUse) -> (relation : Name) -> FlowRefusal
  ||| A read binding a relation parameter to the rows of `sequence`, which is no sequence field of the task's input.
  RowsOfNoSequence : (task : Name) -> (read : Name) -> (sequence : Name) -> FlowRefusal
  StemsMeet : (flow : Name) -> (other : Name) -> FlowRefusal
  ||| A root kind this flow declares that `other`, a flow of the same layer, declares too: a principal of the layer naming
  ||| it among its requests could not tell which flow it means.
  RootsMeet : (root : Name) -> (other : Name) -> FlowRefusal
  ||| A commit binding `param` to the database clock where its update program `program` declares no scalar parameter of
  ||| that name.
  ClockOfNoParameter : (kind : Name) -> (program : Name) -> (param : Name) -> FlowRefusal
  ||| A commit mapping the same expected conflict arm `arm` twice.
  CommitConflictTwice : (kind : Name) -> (arm : Name) -> FlowRefusal
  ||| A commit through `program` leaving its expected conflict arm `arm` unmapped.
  CommitConflictMissing : (kind : Name) -> (program : Name) -> (arm : Name) -> FlowRefusal
  ||| A commit through `program` mapping `arm`, which `program` does not declare as an expected conflict.
  CommitConflictUnknown : (kind : Name) -> (program : Name) -> (arm : Name) -> FlowRefusal
  BadPrecondition : (root : Name) -> (fault : PreconditionFault) -> FlowRefusal

||| PostgreSQL 19's system columns: names every table holds, which no attribute of a stored relation may take.
public export
data PgSystemColumn = SysTableoid | SysXmin | SysCmin | SysXmax | SysCmax | SysCtid

||| A PostgreSQL system column's name.
public export
systemColumnName : PgSystemColumn -> String
systemColumnName SysTableoid = "tableoid"
systemColumnName SysXmin = "xmin"
systemColumnName SysCmin = "cmin"
systemColumnName SysXmax = "xmax"
systemColumnName SysCmax = "cmax"
systemColumnName SysCtid = "ctid"

||| Whether a name is a system column's: which one, or none.
public export
data SystemColumnName = IsSystemColumn PgSystemColumn | NoSystemColumn

||| The system column a name spells, if it spells one (PostgreSQL compares a quoted identifier exactly).
public export
systemColumnNamed : String -> SystemColumnName
systemColumnNamed "tableoid" = IsSystemColumn SysTableoid
systemColumnNamed "xmin" = IsSystemColumn SysXmin
systemColumnNamed "cmin" = IsSystemColumn SysCmin
systemColumnNamed "xmax" = IsSystemColumn SysXmax
systemColumnNamed "cmax" = IsSystemColumn SysCmax
systemColumnNamed "ctid" = IsSystemColumn SysCtid
systemColumnNamed _ = NoSystemColumn

||| What a reserved name is reserved for: a PostgreSQL system column.
public export
data Reserved : Type where
  SystemColumn : PgSystemColumn -> Reserved
  ReservedPgSchema : (name : String) -> Reserved

||| A use only a relation the installation holds may be put to, which an imported relation is refused: a write's
||| target, a side of an integrity constraint other than an inclusion of a local relation into it; or the inclusion
||| into it that names other than its key, or whose publisher's relation is no closed base relation (a row it names
||| could leave it).
public export
data ImportUse = WrittenTo | Constrained | ReferencedOffKey | ReferencedOpen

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
  LexicalForm : (target : TypeSpelling) -> PartialPrecondition
  ||| A range's lower endpoint proved below its upper where it stands (rangeOf: a range is never empty).
  LowerBelowUpper : PartialPrecondition

||| A hard limit of PostgreSQL's a lowered statement can pass.
public export
data ResourceKind : Type where
  ||| A statement's parameters (the Bind message's Int16 count).
  StatementParameters : ResourceKind
  ||| A function call's arguments (FUNC_MAX_ARGS).
  FunctionArguments : ResourceKind
  ||| A result row's columns (MaxTupleAttributeNumber).
  ResultColumns : ResourceKind

||| Why a Next relation is not carried yet.
public export
data CrossGap = ClockFilled Name | UnresolvedAccumulation Name

||| What a v1 installation holds that the crossing into Next (Migrate.Crossing) cannot carry as it stands: each arm
||| names what to migrate first, at v1 or in the Next schema. The crossing never drops or rewrites a row instead.
public export
data CrossFault : Type where
  ||| The v1 snapshot states a format no declared source reads (each source is one v1 layout, pinned by its format): the
  ||| refusal stands at the source's `format`.
  CrossSourceUndeclared : CrossFault
  ||| A rename naming a v1 layer the source does not hold, or a Next layer the installation does not hold.
  CrossRenameUnheld : (layer : Name) -> CrossFault
  ||| Two v1 relations that land on one Next relation (after the renames).
  CrossSourceTwice : (relation : QualName) -> CrossFault
  ||| A v1 relation whose stored columns are not exactly the Next relation's attributes: the columns only v1 holds and
  ||| the attributes only Next declares (each as its v1 column).
  CrossColumnsDiffer : (relation : QualName) -> (v1Only : List Name) -> (nextOnly : List Name) -> CrossFault
  ||| An attribute whose v1 column stores another base type than the Next column.
  CrossTypeDiffers : (relation : QualName) -> (attribute : Name) -> (v1 : Name) -> (next : Name) -> CrossFault
  ||| A v1 enumeration handle the Next codebook holds no live code for.
  CrossHandleUnheld : (enumeration : Name) -> (handle : Name) -> CrossFault
  ||| A Next relation the crossing does not fill yet: one whose attribute the database clock fills.
  CrossNotCarried : (relation : QualName) -> (why : CrossGap) -> CrossFault
  ||| A declared replacement naming a login role the installation's contract does not hold.
  CrossLoginUnheld : (login : Name) -> CrossFault
  ||| Both installations would occupy the same physical PostgreSQL schema during an offline copy.
  CrossSchemaOverlap : (schema : Name) -> CrossFault
  ||| A Next base relation with no v1 source and no explicit newly-empty declaration.
  CrossSourceMissing : (relation : QualName) -> CrossFault
  ||| A newly-empty declaration naming no Next base relation, naming one that has a v1 source, or declared twice.
  CrossEmptyUnheld : (relation : Name) -> CrossFault
  ||| A derived-table verification pair naming a v1 table or Next stored derived table not held by the source or snapshot.
  CrossDerivedPairUnheld : (table : Name) -> CrossFault

||| Every refusal of an author's schema description.
||| The half of a read's cardinality the compiler could not prove: at least one rests on a row the call holds
||| (its premise, read by atom 0 at its key) and a chain of inclusions from it to every other atom; at most one
||| on that key fixing every atom.
public export
data CardinalityFault : Type where
  ||| The call states no row it holds: its parameters are the caller's, which prove no row exists.
  NoPremise : CardinalityFault
  ||| Atom 0 of the read is no read of the relation the call holds.
  PremiseNotRead : (relation : QualName) -> CardinalityFault
  ||| The held relation's key is not bound by the read's parameters.
  PremiseKeyUnbound : (relation : QualName) -> CardinalityFault
  ||| The read is no single rule: a union, an antijoin or semijoin, an aggregate, a nested or a recursive read.
  BeyondOneRule : CardinalityFault
  ||| A conjunct beyond equalities of columns and parameters, or a constant: it may filter every row.
  SelectionBeyondEquality : CardinalityFault
  ||| An atom no chain of inclusions from the held row reaches at every column the read binds it by.
  Unreached : (relation : QualName) -> CardinalityFault
  ||| At most one: an atom the held row's key does not fix.
  NotFixed : (relation : QualName) -> CardinalityFault
  ||| The read's equalities contradict each other: it answers no row.
  NoRowEver : CardinalityFault

||| What constraint or derived-relation key check triggered `ConstraintCheckReadsWhole` (`GZ0409`).
public export
data WholeCheckTarget : Type where
  WholeConstraint : QualName -> WholeCheckTarget
  WholeRelationKey : QualName -> WholeCheckTarget

||| Why a write judge's scan of a table could not be delta-pinned (`GZ0409`).
public export
data WholeCheckReason : Type where
  ||| The table is reached by no key or delta-pinned index seek.
  UnpinnedScan : WholeCheckReason
  ||| The table is queried by a trigram `Contains` whose needle is not proven to contain at least 3 consecutive
  ||| ASCII alphanumeric characters (`[0-9A-Za-z]`), so `pg_trgm` may extract zero trigrams and scan the whole GIN index.
  UnprovenTrigramNeedle : WholeCheckReason

export
Eq WholeCheckReason where
  UnpinnedScan == UnpinnedScan = True
  UnpinnedScan == UnprovenTrigramNeedle = False
  UnprovenTrigramNeedle == UnpinnedScan = False
  UnprovenTrigramNeedle == UnprovenTrigramNeedle = True

||| The planned worst-case asymptotic growth class reported in `GZ0311` (`ActionBudgetExceeded`).
public export
data ActualGrowth
  = ActualConst
  | ActualLogSeek
  | ActualOutputSeek
  | ActualFullScan
  | ActualLogLinear
  | ActualSuperLinear

||| Which metric of an action budget (`g.actionBudget`, GZ0311) was exceeded, with its actual value and declared limit.
public export
data BudgetMetric : Type where
  BudgetTrips : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetIndexSeeks : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetHeapFetches : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetGrowth : (actual : ActualGrowth) -> (limit : MaxGrowthDesc) -> BudgetMetric
  BudgetUnboundedPasses : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetMaterializations : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetStatements : (actual : Nat) -> (limit : Nat) -> BudgetMetric
  BudgetWholeRelationLock : BudgetMetric

||| Which statement part of a planned program caused an action budget violation.
public export
data BudgetPart
  = PartReadQuery
  | PartNestedChild
  | PartSnapshotBody
  | PartWriteGuard
  | PartEraseGuard
  | PartSplitRead
  | PartWriteChange
  | PartForeignKeyCheck
  | PartConflictProbe
  | PartCommitProbe
  | PartMaintenance
  | PartReadBack
  | PartOutcomeArm
  | PartAdvisoryLock

||| The offending statement/relation site of an action budget violation (`GZ0311`).
public export
data BudgetSite : Type where
  BudgetAtProgram : (part : BudgetPart) -> BudgetSite
  BudgetAtRelation : (part : BudgetPart) -> (relation : QualName) -> BudgetSite

||| How a program reaches an imported foreign-root relation (`g.noForeignRoot`, GZ1112).
public export
data ForeignRootReach
  = ReachDirect
  | ReachDerived
  | ReachGuard
  | ReachForeignKey
  | ReachLawProbe
  | ReachMaintenance

||| Whether a `g.noForeignRoot` refusal targets one program or a principal (naming the offending served program).
public export
data ForeignRootScope : Type where
  ScopeProgram : (program : DeclPath) -> ForeignRootScope
  ScopePrincipal : (principal : DeclPath) -> (program : DeclPath) -> ForeignRootScope
public export
data RefusalKind : Type where
  -- GZ00xx: the engine's own limits
  ||| A construct this engine does not implement yet, refused at its node: never compiled to an unproved claim.
  NotImplemented : (construct : Unimplemented) -> RefusalKind
  -- GZ01xx: declarations and names
  ||| Nothing given where at least one is needed: an empty name, a key, heading or tool list with no member.
  NothingGiven : (what : EmptySubject) -> RefusalKind
  ||| A literal the schema description cannot hold.
  InvalidLiteral : (what : LiteralSite) -> (fault : LiteralFault) -> RefusalKind
  ||| A name no declaration of the kind declares.
  UnknownDeclaration : (kind : DeclKind) -> (name : String) -> (nearest : Nearest) -> RefusalKind
  ||| A name PostgreSQL cannot hold as an identifier: past NAMEDATALEN - 1 bytes.
  NameTooLong : (name : String) -> RefusalKind
  ||| A partial operation whose precondition nothing in the read proves.
  PartialOperation : (operation : String) -> (precondition : PartialPrecondition) -> RefusalKind
  ||| A name PostgreSQL reserves: a system column's, which no attribute may take. The engine never overwrites or
  ||| renames the author's declaration.
  ReservedName : (reserved : Reserved) -> RefusalKind
  ||| An attribute the relation does not hold.
  UnknownAttribute : (relation : RuleSubject) -> (attribute : String) -> (nearest : Nearest) -> RefusalKind
  ||| A name declared twice in one namespace; the refusal stands at the later declaration, and names the schema
  ||| layer of the first.
  DeclaredTwice : (kind : DeclKind) -> (name : QualName) -> (first : SchemaName) -> RefusalKind
  ||| A second policy of one principal over one relation, or a second scope of one principal over one refinement:
  ||| refused at the later, naming the schema layer of the first principal.
  PolicyTwice : (principal : QualName) -> (cover : PolicyCover) -> (covered : UserName) -> (first : SchemaName) -> RefusalKind
  ||| Two declarations of different kinds in one layer that would print one PostgreSQL type (a relation's row type, a
  ||| refinement's or an enumeration's domain, a sum's type): refused at the later, naming the kind of the first.
  TypeNameShared : (name : QualName) -> (first : DeclKind) -> (second : DeclKind) -> RefusalKind
  ||| A position attribute of a relation with no owner, two owners, or an owner over an attribute not written as a
  ||| position: refused at the attribute's writing (none, two) or at the owner's writing (over another writing).
  PositionOwnership : (relation : QualName) -> (fault : PositionFault) -> RefusalKind
  ||| An accumulated attribute no fold names, or two do: refused at its writing.
  AccumulatorOwnership : (relation : QualName) -> (attribute : Name) -> (fault : AccumulatorFault) -> RefusalKind
  ||| A sequence or fold its family, sides or accumulators do not admit (FamilyRule): refused at its rule.
  FamilyRefused : (constraint : QualName) -> (rule : FamilyRule) -> RefusalKind
  ||| A schema layer extending a layer the description does not hold.
  UnknownBaseLayer : (base : String) -> RefusalKind
  ||| A layer the installation lists that its root does not reach through bases.
  UnreachableLayer : (layer : String) -> RefusalKind
  ||| A declared name outside the one naming rule, refused at its declaration.
  -- GZ11xx: reads across installations
  ||| A read of another installation's relation it does not publish: no installation reads another's private relation.
  PrivateAcrossInstallations : (reader : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  ||| A read of a published relation by a principal it is not published to.
  NotARecipient : (reader : String) -> (principal : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  ||| A read of an attribute the publication does not hold at the domain the reader reads it at.
  PublishedDomainChanged : (reader : String) -> (publisher : String) -> (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| An import pinned to a publication definition its publisher no longer has: the reader's and the publisher's roots,
  ||| the publication, the pin the import states and the definition's digest now, so the message names its own fix (the
  ||| author sets the import's definition to the current digest and runs grizzle generate again; never rebound
  ||| silently). That generate, of the one project holding the publisher and every importer it names, writes the
  ||| publisher's publications/<root>.json once it succeeds.
  PublishedDefinitionChanged : (reader : SchemaName) -> (publisher : SchemaName) -> (publication : QualName)
                            -> (pinned : Digest) -> (current : Digest) -> RefusalKind
  ||| A read binding attributes that are no key of the publication.
  PublishedKeyUnused : (reader : String) -> (publisher : String) -> (relation : QualName) -> RefusalKind
  ||| A publication whose attributes hold no key of its relation: a recipient could not tell its rows apart.
  PublicationHoldsNoKey : (publication : QualName) -> (relation : QualName) -> RefusalKind
  ||| A publication of a relation the installation itself imports: an installation publishes only what it holds, so
  ||| the graph of publications stays acyclic.
  CannotRepublishImport : (publication : QualName) -> (relation : QualName) -> RefusalKind
  ||| A publication to, or an import from, the installation itself.
  CannotImportSelf : (installation : SchemaName) -> RefusalKind
  ||| An imported relation used as only a relation this installation holds may be: its rows are its publisher's, so
  ||| this installation neither writes nor constrains it.
  ImportNotHeld : (relation : QualName) -> (use : ImportUse) -> RefusalKind
  ||| An import from an installation the request does not hold, each installation named by its root layer: a reader
  ||| is checked against its publisher's catalogue, never against one assumed.
  PublisherNotInRequest : (reader : SchemaName) -> (publisher : SchemaName) -> RefusalKind
  ||| A read of a publication its publisher does not publish: an import of one it no longer states, or (at a migration) an
  ||| installed reader generation still reading one the migration withdraws. A publication is withdrawn only after
  ||| every installed reader has stopped reading it, so no reader is left with a read nothing serves.
  ReadOfUnpublished : (reader : SchemaName) -> (publisher : SchemaName) -> (publication : QualName) -> RefusalKind
  ||| A program (or a program served by a principal) under `g.noForeignRoot` reaches an imported relation of another
  ||| installation root, directly or transitively.
  ForeignRootRead : (rule : QualName) -> (scope : ForeignRootScope) -> (imported : QualName)
                 -> (publisher : IdentName) -> (via : ForeignRootReach) -> (chain : List QualName) -> RefusalKind
  ||| A join into an imported relation cannot push its join key into an index scan of its publisher's relation (e.g. a
  ||| `security_barrier` imported view whose seek cannot be isolated into a `LATERAL` fence, or an import joined on
  ||| non-key columns with no declared scan).
  ImportJoinUnindexed : (relation : QualName) -> RefusalKind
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
  ||| An update or delete of an insert-only or derived relation.
  RelationNotMutable : (relation : QualName) -> RefusalKind
  ||| An expression of one type where another is required.
  TypeMismatch : (expected : TypeSpelling) -> (found : TypeSpelling) -> RefusalKind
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
  ||| A statement past one of PostgreSQL's hard limits (its parameters, a function's arguments, a result row's columns):
  ||| `actual` of `kind`, past `limit`, refused at generate rather than at PREPARE (Lower.Program's withinLimits).
  ResourceBound : (kind : ResourceKind) -> (actual : Nat) -> (limit : Nat) -> (0 past : LtNat limit actual) -> RefusalKind
  ||| A login whose declared connections pass the most its role's CONNECTION LIMIT holds (rolconnlimit, an int4).
  ConnectionsPastLimit : (connections : Integer) -> (0 past : (Grizzle.PgAxiom.pgMaxConnLimit < connections) = True) -> RefusalKind
  ||| A `numeric(precision, scale)` PostgreSQL refuses: precision outside 1..1000 or scale outside -1000..1000.
  NumericTypmodOutOfRange : (precision : Integer) -> (scale : Integer) -> RefusalKind
  ||| A `vector(dimensions)` outside 1..16000.
  VectorDimensionsOutOfRange : (dimensions : Integer) -> RefusalKind
  ||| A compute applied to arguments of types no function of its name takes (`fn` and the argument types, in order).
  ComputeAtTypes : (fn : String) -> (args : List TypeSpelling) -> RefusalKind
  ||| A `shard(count, ...)` whose count is not an integer literal (an int4 literal, or an integer written as one).
  ShardCountNotLiteral : RefusalKind
  ||| A `shard(count, ...)` whose count is outside 1..2147483647.
  ShardCountOutOfRange : (count : Integer) -> RefusalKind
  ||| A `shard(count)` with nothing after its count to shard by.
  ShardNothingToShard : RefusalKind
  ||| A watch whose freshness is no positive count of milliseconds.
  WatchFreshnessNotPositive : (watch : QualName) -> RefusalKind
  ||| A computed attribute's expression reading what its own row's stored attributes do not hold.
  ComputedNotRowLocal : (relation : QualName) -> (attribute : String) -> (reads : ForeignRead StoredRowScope) -> RefusalKind
  ||| A position attribute its relation's key or type does not hold (PositionRule).
  PositionRefused : (relation : QualName) -> (attribute : String) -> (rule : PositionRule) -> RefusalKind
  ||| A pattern whose CHECK a write cannot compile within PostgreSQL's limits (Grizzle.Regex.Are's areFit).
  PatternTooCostly : (pattern : String) -> (cost : PatternCost) -> RefusalKind
  ||| A refinement type's predicate reading what its checked value is not: it is the type's domain CHECK, an
  ||| immutable predicate over the value alone.
  RefinementNotValueLocal : (refinement : QualName) -> (reads : ForeignRead ValueScope) -> RefusalKind
  ||| A range over a refinement type whose predicate is no interval of its value: PostgreSQL holds a range by its two
  ||| bounds, so only an interval's members are exactly those between a range's bounds.
  RangeOverNonInterval : (refinement : QualName) -> RefusalKind
  ||| An overlap term over an attribute that is no range: only a range's values overlap.
  OverlapNotRange : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A range over a type PostgreSQL ranges no built-in range type over.
  RangeEndpointUnranged : (endpoint : TypeSpelling) -> RefusalKind
  ||| A caller pattern's type where it would be stored: a relation's attribute, a refinement's base, a range's endpoint
  ||| or a function's. A pattern is a parameter's or a relation parameter's attribute's type alone.
  PatternOutsideParameter : RefusalKind
  ||| A case over a sum type whose arms are not exactly the sum's, each once.
  CaseArmsMismatch : (sum : QualName) -> (fault : CaseArmFault) -> RefusalKind
  ||| A program's `constantAt` or `constantHas` over the relation it names, refused as the fault says.
  ConstantLookup : (relation : QualName) -> (fault : ConstantFault) -> RefusalKind
  ||| A sum's operation (its tag, an arm's attribute, a case analysis) on a term of no sum type.
  NotASum : (found : TypeSpelling) -> RefusalKind
  ||| An arm the sum does not declare, named by a sum's operation.
  ArmNotDeclared : (sum : QualName) -> (arm : String) -> RefusalKind
  ||| A sum declaring one arm tag twice.
  SumArmRepeated : (sum : QualName) -> (arm : Name) -> RefusalKind
  ||| A sum arm with a field named `tag`, the name its value's discriminant holds on the wire.
  SumFieldNamedTag : (sum : QualName) -> (arm : Name) -> RefusalKind
  ||| A sum arm whose tag is no value of the sum's tags enumeration.
  SumArmNotATag : (sum : QualName) -> (tags : QualName) -> (arm : Name) -> RefusalKind
  ||| A value of a sum's tags enumeration no arm of the sum is tagged by.
  SumTagWithoutArm : (sum : QualName) -> (tags : QualName) -> (tag : Name) -> RefusalKind
  ||| A sum one of whose arms holds, through the sums its fields are, a value of the sum itself: no cell is finite.
  SumNestsItself : (sum : QualName) -> (through : List QualName) -> RefusalKind
  ||| A sum arm's check reading what its arm does not hold (another row, a parameter, a claim, a stored relation).
  ArmCheckNotRowLocal : (sum : QualName) -> (arm : Name) -> (reads : ForeignRead RowScope) -> RefusalKind
  -- GZ03xx: keys and indexes
  ||| A key whose widest entry can pass the btree entry limit; the fix is an explicit SHA-256 digest attribute.
  KeyTooWide : (relation : QualName) -> (attribute : String) -> (bytes : Bits32) -> (limit : Bits32) -> (0 past : Lt32 limit bytes) -> RefusalKind
  ||| A text's byte bound beside fields (keyTextBytes) that sizes no text: a field of no byte bound, or fields that
  ||| leave a text no byte of a B-tree entry.
  TextBesideRefused : (fault : BesideFault) -> RefusalKind
  ||| A key over a text of no byte bound; the fix is a byte bound, or an explicit SHA-256 digest attribute.
  UnboundedKeyText : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A key naming an attribute twice.
  KeyRepeatsAttribute : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A derived relation's declared key that its body proves no key of: a key of fewer attributes than its heading holds
  ||| only where the body proves it (a single aggregating rule's group-by columns); `candidates` are the keys it proves,
  ||| its whole heading always among them (a body is a set).
  DerivedKeyNotImplied : (relation : QualName) -> (key : NonEmpty Name) -> (candidates : NonEmpty (NonEmpty Name)) -> RefusalKind
  ||| A tuple constraint over a derived relation whose rows are constants (value tuples, or rules over them only) one of
  ||| which its predicate rejects: no write changes them, so it never holds.
  TupleRefutedByBody : (constraint : QualName) -> (relation : QualName) -> RefusalKind
  ||| More key attributes than an index holds.
  KeyTooManyAttributes : (relation : QualName) -> (count : Bits32) -> (limit : Bits32) -> (0 past : Lt32 limit count) -> RefusalKind
  ||| A read that binds a text of no byte bound by equality, binds no key, and whose relation declares no digest of
  ||| the text to seek by; the fix is a SHA-256 digest field beside it, read by it.
  UndigestedText : (relation : QualName) -> (attribute : String) -> RefusalKind
  ||| A program reading `relation` whole (no column of it bound: neither a key nor an index prefix, so every row is read)
  ||| that its description does not declare among its scans; the fix is to bind a key or an index prefix of it, or to
  ||| declare the scan, which states the read's cost.
  UndeclaredScan : (program : QualName) -> (relation : QualName) -> RefusalKind
  ||| A program that declares a scan of a relation it never reads whole: every read of the relation binds a key or an
  ||| index prefix of it, or the program reads none of it. The declaration states a cost no statement pays, dead
  ||| configuration as a policy no login holds is (DeadPolicy); the fix is to delete it.
  UnusedScan : (program : QualName) -> (relation : QualName) -> RefusalKind
  ||| A program whose planned cost or lock scope exceeds a declared `g.actionBudget` law.
  ActionBudgetExceeded : (rule : QualName) -> (program : DeclPath) -> (metric : BudgetMetric) -> (site : BudgetSite) -> RefusalKind
  ||| A read claiming one row or at least one that the compiler cannot prove so, at the half `fault` names.
  CardinalityUnproved : (read : QualName) -> (cardinality : Cardinality) -> (fault : CardinalityFault) -> RefusalKind
  -- GZ04xx: constraints
  ||| An inclusion dependency whose referenced side no key or unique constraint covers.
  InclusionDependencyUnindexed : (from : QualName) -> (to : QualName) -> RefusalKind
  ||| An inclusion dependency whose two sides' attribute types differ.
  InclusionDependencyTypes : (from : QualName) -> (to : QualName) -> (attribute : String) -> RefusalKind
  ||| An inclusion dependency whose two sides name different numbers of attributes.
  InclusionDependencyArity : (from : Nat) -> (to : Nat) -> RefusalKind
  ||| A constraint whose violation query has no incremental form in the program (a recursion that loses rows).
  ConstraintCheckNotIncremental : (constraint : QualName) -> (program : DeclPath) -> RefusalKind
  ||| A constraint or derived-key check whose check in `program` scans `relation` whole without a key or delta-pinned
  ||| seek (e.g. an ungrouped aggregate, uncorrelated existence test over a constant-filtered table, or unproven trigram needle).
  ConstraintCheckReadsWhole : (target : WholeCheckTarget) -> (program : DeclPath) -> (relation : QualName) -> (reason : WholeCheckReason) -> RefusalKind
  ||| A tuple constraint's predicate reading what its own row does not hold.
  TupleNotRowLocal : (constraint : QualName) -> (reads : ForeignRead RowScope) -> RefusalKind
  ||| A mutable relation's key that does not lead with its lock group's key.
  KeyOutsideLockGroup : (relation : QualName) -> (lockGroup : String) -> RefusalKind
  ||| A mutable relation under a write-once lock group: its rows at a key are its group's founding's alone, never
  ||| changed, so no write of a member updates or deletes.
  MutableUnderWriteOnceGroup : (relation : QualName) -> (lockGroup : QualName) -> RefusalKind
  ||| A schema breaking an erasable lock group's rule.
  ErasureRefused : ErasureFault -> RefusalKind
  -- GZ05xx: queries
  ||| A query read as an atom of another rule, refused at that atom.
  BoundQueryRefused : (query : Name) -> (fault : BoundQueryFault) -> RefusalKind
  ||| A positioned page its read cannot serve in O(log n + k), refused at the page (PositionedFault).
  PositionedUnbounded : (fault : PositionedFault) -> RefusalKind
  -- GZ06xx: writes
  ||| Two members of one write over one relation's key.
  TwoMembersOneKey : (relation : QualName) -> RefusalKind
  ||| An update program's expected conflict (its `expected` entry naming `constraint`) that cannot be answered as its
  ||| arm: see ExpectedFault.
  ExpectedConflictRefused : (constraint : QualName) -> ExpectedFault -> RefusalKind
  ||| A read of `added R` (the tuples a call added to relation `relation`) where no change the read follows inserts into
  ||| R: no statement of the call adds a tuple to R before the read, so the read names no rows.
  AddedNotInserted : (relation : QualName) -> RefusalKind
  ||| An update program's outcome arm (its `outcome` entry named `arm`) that cannot be one of its outcomes: see OutcomeFault.
  OutcomeArmRefused : (arm : IdentName) -> OutcomeFault -> RefusalKind
  ||| A refused or unchanged outcome arm (`arm`) placed after a committed outcome arm (`committed`): every pre-state
  ||| arm must precede every committed arm in the program's outcome list.
  OutcomeArmOrder : (arm : IdentName) -> (committed : IdentName) -> RefusalKind
  ||| A change of several branches two of which (`first`, `second`, by their places) its selections do not prove
  ||| disjoint: some selection of one must be a semijoin and some selection of the other an antijoin of one closed source
  ||| under one binding, so no two branches write one key of `relation` in one call.
  BranchesMayOverlap : (relation : QualName) -> (first : Nat) -> (second : Nat) -> RefusalKind
  ||| A catalogue of writes the engine cannot prove robust against READ COMMITTED.
  NotRobust : (writes : NonEmpty QualName) -> RefusalKind
  -- GZ07xx: access
  ||| A program of a role the access proofs refuse.
  AccessRefused : (role : DeclPath) -> (program : DeclPath) -> (reason : AccessReason) -> RefusalKind
  ||| A policy reading a claim its claims declaration does not hold.
  ClaimNotDeclared : (claims : String) -> (claim : String) -> RefusalKind
  ||| A policy or program reading claims its principal does not hold.
  ClaimsNotHeld : (holder : DeclPath) -> (claims : QualName) -> RefusalKind
  ||| A claims sum whose arms cannot be decoded as declared.
  ClaimArmRefused : (claims : Name) -> (fault : ClaimArmFault) -> RefusalKind
  ||| A claim of some arms only, read other than as one side of an `=` conjunct (directly, or through lowerAscii or
  ||| lowercase): outside its arms it holds no value, so only a conjunct that is false there may read it.
  ArmClaimOutsideConjunct : (claims : Name) -> (claim : Name) -> RefusalKind
  -- GZ08xx: endpoints and flows
  ||| A den flow refused.
  FlowRefused : (flow : Name) -> (refusal : FlowRefusal) -> RefusalKind
  ||| A declaration naming a root kind's request (a principal's `requests` entry, an atom's request source, a change's
  ||| request target) that no flow of its layer declares.
  RequestOfNoRoot : (holder : Name) -> (root : Name) -> RefusalKind
  ||| A declaration naming a root's request sequence of `field`, which is no sequence field of the root's given input.
  RequestSequenceOfNoField : (holder : Name) -> (root : Name) -> (field : Name) -> RefusalKind
  ||| A principal's policy or scope rule over a relation that cannot stand as declared.
  PolicyRefused : (principal : DeclPath) -> (relation : QualName) -> (fault : PolicyFault) -> RefusalKind
  ||| A principal's release of a relation that cannot be granted as declared.
  ReleaseRefused : (principal : DeclPath) -> (relation : QualName) -> (fault : ReleaseFault) -> RefusalKind
  ||| A psql login's principal whose read of a relation is bound to a claim (`attribute = claims.field`). A psql caller's
  ||| claims are unverified (no token), so the surface never takes one as an argument: the entry is not generated.
  PsqlReadClaimBound : (principal : DeclPath) -> (relation : QualName) -> (claims : QualName) -> (field : IdentName) -> RefusalKind
  ||| A route or tool calling a program its endpoint's principal does not name (no read or update entry of it).
  EndpointProgramOutsidePrincipal : (endpoint : DeclPath) -> (principal : DeclPath) -> (program : DeclPath) -> RefusalKind
  ||| An endpoint whose login role does not hold its principal.
  EndpointPrincipalNotInLogin : (endpoint : DeclPath) -> (principal : DeclPath) -> (login : DeclPath) -> RefusalKind
  ||| A route whose path does not bind its program's parameters as its method demands (Desc v7 RouteDesc.path).
  RoutePath : (endpoint : DeclPath) -> (program : DeclPath) -> (fault : PathFault) -> RefusalKind
  ||| An MCP endpoint whose tools or resources do not fit together (a view of no app resource, a confirmation field of
  ||| no input member, a confirmation of a read, two resources of one name, an empty message, a name that is no name).
  McpRefused : (endpoint : DeclPath) -> (fault : McpFault) -> RefusalKind
  ||| An MCP endpoint's SQL tool (Desc v9 SqlToolDesc) that cannot be served as declared.
  SqlToolRefused : (endpoint : DeclPath) -> (tool : Name) -> (fault : SqlToolFault) -> RefusalKind
  -- GZ10xx: migrations
  ||| A relation or attribute the next snapshot loses that no `--drop` names.
  DropNotAuthorized : AnyTarget -> RefusalKind
  ||| A supplied attribute added to an existing table with no `--fill` literal for existing rows.
  FillRequired : MigrationTarget ClassAttribute -> RefusalKind
  ||| A `--drop` the plan never used.
  DropUnused : AnyTarget -> RefusalKind
  ||| A `--fill` the plan never used.
  FillUnused : MigrationTarget ClassAttribute -> RefusalKind
  ||| A `--fill` literal whose scalar kind or bounds do not match the added column's type.
  FillTypeMismatch : MigrationTarget ClassAttribute -> FillExpects -> RefusalKind
  ||| A table undergoing a non-online structural reshape (column type, PK, or generated expression) that no `--reshape` names.
  ReshapeNotAuthorized : MigrationTarget ClassRelation -> RefusalKind
  ||| A `--reshape` the plan never used.
  ReshapeUnused : MigrationTarget ClassRelation -> RefusalKind
  ||| A `--rename` the plan never used.
  RenameUnused : (from : AnyTarget) -> (to : AnyTarget) -> RefusalKind
  ||| A rename between names of different classes (a relation to an attribute, or back).
  RenameAcrossClasses : {c1, c2 : TargetClass} -> (from : MigrationTarget c1) -> (to : MigrationTarget c2)
                     -> (0 differ : Not (c1 = c2)) -> RefusalKind
  ||| A schema module whose declarations two installations of one request export: its generated module is each
  ||| installation's (its codecs hold that installation's codes, its programs that installation's names), so no one
  ||| generated module serves both. `first` is the installation that exports it first in the request's order.
  SchemaModuleShared : (schemaModule : ProjectPath) -> (first : Name) -> (second : Name) -> RefusalKind
  ||| A rename of an attribute to an attribute of another relation.
  RenameAcrossRelations : (from : QualName) -> (fromAttribute : String) -> (to : QualName) -> (toAttribute : String)
                       -> (0 differ : Not (from = to)) -> RefusalKind
  ||| A name given twice among one member's entries.
  AuthorizationNameTwice : (member : AuthMember) -> AuthMemberTarget member -> RefusalKind
  ||| Two entries that cannot both hold.
  AuthorizationConflict : AuthConflict -> RefusalKind
  ||| A rename of a name to itself.
  RenameToItself : AnyTarget -> RefusalKind
  ||| An authorization node of the wrong shape.
  AuthorizationMalformed : AuthMalformed -> RefusalKind
  ||| The installation's committed snapshot does not read as Next's snapshot format at the refusal's node (InSnapshot):
  ||| what was expected there.
  SnapshotUnreadable : (expected : String) -> RefusalKind
  ||| A `--fill` whose value is an object or an array, where a fill is one scalar literal.
  FillNotScalar : MigrationTarget ClassAttribute -> RefusalKind
  ||| An advance whose write functions cannot serve beside the committed generation's (Analysis.Robust.checkAcross
  ||| Conflicts) while the installation declares no retirement: each conflict, and the committed ordinal the fix names.
  RetireUndeclared : (committed : Nat) -> (conflicts : NonEmpty BesideConflict) -> RefusalKind
  ||| A retirePredecessor naming another generation than the committed one.
  RetireStale : (declared : Nat) -> (committed : Nat) -> RefusalKind
  ||| A retirePredecessor the draft has no use for.
  RetireUnused : (declared : Nat) -> (why : RetireNeedless) -> RefusalKind
  ||| A data step naming no write program of this installation that its principal calls (a `--step` whose program is
  ||| a read or a load, another installation's, or not called by that principal).
  StepUnserved : (program : Name) -> (principal : IdentName) -> RefusalKind
  ||| A data step whose arguments are not the program's parameters in number.
  StepArity : (program : Name) -> (expected : Nat) -> (given : Nat) -> RefusalKind
  ||| A data step every argument of which is an empty array: a call of no row, which changes nothing.
  StepEmpty : (program : Name) -> RefusalKind
  ||| A v1 installation the crossing into Next cannot carry as it stands (InSource, or InSnapshot for the Next side).
  CrossRefused : CrossFault -> RefusalKind

||| Where a refusal stands: a node of the schema description (its path under `description`), a value of the
||| request's migration authorization (`--rename`, `--drop`, `--fill`), a node of the committed snapshot, or a
||| declaration of an Idris program.
public export
data RefusalAt : Type where
  ||| A node of the schema description, at its place (Grizzle.Desc.Located): its node and path by construction.
  InPlace : Placed -> RefusalAt
  InDescription : JsonPath -> RefusalAt
  InAuthorization : JsonPath -> RefusalAt
  InSnapshot : JsonPath -> RefusalAt
  ||| A node of a crossing's v1 source (the request's `source`).
  InSource : JsonPath -> RefusalAt
  ||| A declaration of an Idris program, refused while the Idris API builds its description, before any node of
  ||| it has a path.
  InDeclaration : DeclPath -> RefusalAt

||| A refusal: what was refused, and where.
public export
record Refusal where
  constructor MkRefusal
  at : RefusalAt
  kind : RefusalKind

||| A refusal of a node of the description, at its place: the one way a pass refuses what the description states, so
||| its node is one the description holds (census class B23).
export
refusePlaced : At x -> RefusalKind -> Refusal
refusePlaced a k = MkRefusal (InPlace (placed a)) k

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
  TagTypeNameShared : RefusalTag
  TagPositionOwnership : RefusalTag
  TagAccumulatorOwnership : RefusalTag
  TagFamilyRefused : RefusalTag
  TagUnknownDeclaration : RefusalTag
  TagNameTooLong : RefusalTag
  TagPartialOperation : RefusalTag
  TagReservedName : RefusalTag
  TagUnknownBaseLayer : RefusalTag
  TagLayerCycle : RefusalTag
  TagUnreachableLayer : RefusalTag
  TagNotAUserName : RefusalTag
  TagPrivateAcrossInstallations : RefusalTag
  TagNotARecipient : RefusalTag
  TagPublishedDomainChanged : RefusalTag
  TagPublishedDefinitionChanged : RefusalTag
  TagPublishedKeyUnused : RefusalTag
  TagPublicationHoldsNoKey : RefusalTag
  TagCannotRepublishImport : RefusalTag
  TagCannotImportSelf : RefusalTag
  TagImportNotHeld : RefusalTag
  TagPublisherNotInRequest : RefusalTag
  TagReadOfUnpublished : RefusalTag
  TagForeignRootRead : RefusalTag
  TagImportJoinUnindexed : RefusalTag
  TagDerivedNameTooLong : RefusalTag
  TagDuplicateAttribute : RefusalTag
  TagAttributeNotCallerWritten : RefusalTag
  TagRelationNotMutable : RefusalTag
  TagTypeMismatch : RefusalTag
  TagLiteralOutsideRefinement : RefusalTag
  TagLiteralNotNfc : RefusalTag
  TagPatternRefused : RefusalTag
  TagNumericTypmodOutOfRange : RefusalTag
  TagResourceBound : RefusalTag
  TagVectorDimensionsOutOfRange : RefusalTag
  TagComputedNotRowLocal : RefusalTag
  TagComputeAtTypes : RefusalTag
  TagShardCountNotLiteral : RefusalTag
  TagShardCountOutOfRange : RefusalTag
  TagShardNothingToShard : RefusalTag
  TagWatchFreshnessNotPositive : RefusalTag
  TagRefinementNotValueLocal : RefusalTag
  TagRangeOverNonInterval : RefusalTag
  TagOverlapNotRange : RefusalTag
  TagRangeEndpointUnranged : RefusalTag
  TagPatternOutsideParameter : RefusalTag
  TagCaseArmsMismatch : RefusalTag
  TagConstantLookup : RefusalTag
  TagNotASum : RefusalTag
  TagArmNotDeclared : RefusalTag
  TagSumArmRepeated : RefusalTag
  TagSumFieldNamedTag : RefusalTag
  TagSumArmNotATag : RefusalTag
  TagSumTagWithoutArm : RefusalTag
  TagSumNestsItself : RefusalTag
  TagArmCheckNotRowLocal : RefusalTag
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
  TagDerivedKeyNotImplied : RefusalTag
  TagTupleRefutedByBody : RefusalTag
  TagKeyTooManyAttributes : RefusalTag
  TagUndigestedText : RefusalTag
  TagUndeclaredScan : RefusalTag
  TagUnusedScan : RefusalTag
  TagActionBudgetExceeded : RefusalTag
  TagTextBesideRefused : RefusalTag
  TagCardinalityUnproved : RefusalTag
  TagInclusionDependencyUnindexed : RefusalTag
  TagInclusionDependencyTypes : RefusalTag
  TagKeyOutsideLockGroup : RefusalTag
  TagMutableUnderWriteOnceGroup : RefusalTag
  TagErasureRefused : RefusalTag
  TagInclusionDependencyArity : RefusalTag
  TagConstraintCheckNotIncremental : RefusalTag
  TagConstraintCheckReadsWhole : RefusalTag
  TagTupleNotRowLocal : RefusalTag
  TagTwoMembersOneKey : RefusalTag
  TagExpectedConflictRefused : RefusalTag
  TagOutcomeArmRefused : RefusalTag
  TagOutcomeArmOrder : RefusalTag
  TagAddedNotInserted : RefusalTag
  TagBranchesMayOverlap : RefusalTag
  TagNotRobust : RefusalTag
  TagReadOutsideView : RefusalTag
  TagNoReadPolicy : RefusalTag
  TagNoWritePolicy : RefusalTag
  TagImageOutside : RefusalTag
  TagAttributesOutside : RefusalTag
  TagExistenceChannel : RefusalTag
  TagConflictSelectUnsafe : RefusalTag
  TagAppToolWrites : RefusalTag
  TagParameterOfScope : RefusalTag
  TagRosterEscalation : RefusalTag
  TagClaimNotDeclared : RefusalTag
  TagClaimsNotHeld : RefusalTag
  TagEndpointProgramOutsidePrincipal : RefusalTag
  TagEndpointPrincipalNotInLogin : RefusalTag
  TagRoutePath : RefusalTag
  TagMcpRefused : RefusalTag
  TagSqlToolRefused : RefusalTag
  TagFlowRefused : RefusalTag
  TagRequestOfNoRoot : RefusalTag
  TagRequestSequenceOfNoField : RefusalTag
  TagReleaseRefused : RefusalTag
  TagPolicyRefused : RefusalTag
  TagPsqlReadClaimBound : RefusalTag
  TagClaimArmRefused : RefusalTag
  TagArmClaimOutsideConjunct : RefusalTag
  TagBoundQueryRefused : RefusalTag
  TagPositionedUnbounded : RefusalTag
  TagDropNotAuthorized : RefusalTag
  TagFillRequired : RefusalTag
  TagDropUnused : RefusalTag
  TagFillUnused : RefusalTag
  TagFillTypeMismatch : RefusalTag
  TagReshapeNotAuthorized : RefusalTag
  TagReshapeUnused : RefusalTag
  TagRenameUnused : RefusalTag
  TagRenameAcrossClasses : RefusalTag
  TagRenameAcrossRelations : RefusalTag
  TagSchemaModuleShared : RefusalTag
  TagRetireUndeclared : RefusalTag
  TagRetireStale : RefusalTag
  TagRetireUnused : RefusalTag
  TagStepUnserved : RefusalTag
  TagStepArity : RefusalTag
  TagStepEmpty : RefusalTag
  TagFillNotScalar : RefusalTag
  TagAuthorizationNameTwice : RefusalTag
  TagAuthorizationConflict : RefusalTag
  TagRenameToItself : RefusalTag
  TagAuthorizationMalformed : RefusalTag
  TagSnapshotUnreadable : RefusalTag
  TagCrossSourceUndeclared : RefusalTag
  TagCrossRenameUnheld : RefusalTag
  TagCrossSourceTwice : RefusalTag
  TagCrossColumnsDiffer : RefusalTag
  TagCrossTypeDiffers : RefusalTag
  TagCrossHandleUnheld : RefusalTag
  TagCrossNotCarried : RefusalTag
  TagCrossLoginUnheld : RefusalTag
  TagCrossSchemaOverlap : RefusalTag
  TagCrossSourceMissing : RefusalTag
  TagCrossEmptyUnheld : RefusalTag
  TagCrossDerivedPairUnheld : RefusalTag

||| Each tag's code number.
public export
tagCode : RefusalTag -> CodeNumber
tagCode TagNotImplemented = MkBelow32 90 Refl
tagCode TagNothingGiven = MkBelow32 101 Refl
tagCode TagInvalidLiteral = MkBelow32 102 Refl
tagCode TagUnknownAttribute = MkBelow32 103 Refl
tagCode TagDeclaredTwice = MkBelow32 104 Refl
tagCode TagTypeNameShared = MkBelow32 120 Refl
tagCode TagPositionOwnership = MkBelow32 236 Refl
tagCode TagAccumulatorOwnership = MkBelow32 251 Refl
tagCode TagFamilyRefused = MkBelow32 252 Refl
tagCode TagUnknownDeclaration = MkBelow32 105 Refl
tagCode TagNameTooLong = MkBelow32 106 Refl
tagCode TagPartialOperation = MkBelow32 520 Refl
tagCode TagReservedName = MkBelow32 107 Refl
tagCode TagUnknownBaseLayer = MkBelow32 108 Refl
tagCode TagLayerCycle = MkBelow32 109 Refl
tagCode TagUnreachableLayer = MkBelow32 110 Refl
tagCode TagNotAUserName = MkBelow32 111 Refl
tagCode TagPrivateAcrossInstallations = MkBelow32 1101 Refl
tagCode TagNotARecipient = MkBelow32 1102 Refl
tagCode TagPublishedDomainChanged = MkBelow32 1103 Refl
tagCode TagPublishedDefinitionChanged = MkBelow32 1110 Refl
tagCode TagPublishedKeyUnused = MkBelow32 1104 Refl
tagCode TagPublicationHoldsNoKey = MkBelow32 1105 Refl
tagCode TagCannotRepublishImport = MkBelow32 1106 Refl
tagCode TagCannotImportSelf = MkBelow32 1107 Refl
tagCode TagImportNotHeld = MkBelow32 1108 Refl
tagCode TagPublisherNotInRequest = MkBelow32 1109 Refl
tagCode TagReadOfUnpublished = MkBelow32 1111 Refl
tagCode TagForeignRootRead = MkBelow32 1112 Refl
tagCode TagImportJoinUnindexed = MkBelow32 1113 Refl
tagCode TagDerivedNameTooLong = MkBelow32 112 Refl
tagCode TagDuplicateAttribute = MkBelow32 201 Refl
tagCode TagAttributeNotCallerWritten = MkBelow32 202 Refl
tagCode TagRelationNotMutable = MkBelow32 204 Refl
tagCode TagTypeMismatch = MkBelow32 205 Refl
tagCode TagLiteralOutsideRefinement = MkBelow32 206 Refl
tagCode TagLiteralNotNfc = MkBelow32 207 Refl
tagCode TagPatternRefused = MkBelow32 208 Refl
tagCode TagNumericTypmodOutOfRange = MkBelow32 209 Refl
tagCode TagResourceBound = MkBelow32 91 Refl
tagCode TagVectorDimensionsOutOfRange = MkBelow32 210 Refl
tagCode TagComputedNotRowLocal = MkBelow32 211 Refl
tagCode TagComputeAtTypes = MkBelow32 225 Refl
tagCode TagShardCountNotLiteral = MkBelow32 226 Refl
tagCode TagShardCountOutOfRange = MkBelow32 227 Refl
tagCode TagShardNothingToShard = MkBelow32 228 Refl
tagCode TagWatchFreshnessNotPositive = MkBelow32 230 Refl
tagCode TagRefinementNotValueLocal = MkBelow32 212 Refl
tagCode TagRangeOverNonInterval = MkBelow32 231 Refl
tagCode TagOverlapNotRange = MkBelow32 232 Refl
tagCode TagRangeEndpointUnranged = MkBelow32 233 Refl
tagCode TagPatternOutsideParameter = MkBelow32 249 Refl
tagCode TagCaseArmsMismatch = MkBelow32 234 Refl
tagCode TagConstantLookup = MkBelow32 235 Refl
tagCode TagNotASum = MkBelow32 238 Refl
tagCode TagArmNotDeclared = MkBelow32 237 Refl
tagCode TagSumArmRepeated = MkBelow32 239 Refl
tagCode TagSumFieldNamedTag = MkBelow32 240 Refl
tagCode TagSumArmNotATag = MkBelow32 241 Refl
tagCode TagSumTagWithoutArm = MkBelow32 242 Refl
tagCode TagSumNestsItself = MkBelow32 243 Refl
tagCode TagArmCheckNotRowLocal = MkBelow32 244 Refl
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
tagCode TagDerivedKeyNotImplied = MkBelow32 306 Refl
tagCode TagTupleRefutedByBody = MkBelow32 308 Refl
tagCode TagKeyTooManyAttributes = MkBelow32 304 Refl
tagCode TagUndigestedText = MkBelow32 305 Refl
tagCode TagUndeclaredScan = MkBelow32 307 Refl
tagCode TagUnusedScan = MkBelow32 310 Refl
tagCode TagActionBudgetExceeded = MkBelow32 311 Refl
tagCode TagTextBesideRefused = MkBelow32 309 Refl
tagCode TagCardinalityUnproved = MkBelow32 318 Refl
tagCode TagInclusionDependencyUnindexed = MkBelow32 401 Refl
tagCode TagInclusionDependencyTypes = MkBelow32 402 Refl
tagCode TagKeyOutsideLockGroup = MkBelow32 403 Refl
tagCode TagMutableUnderWriteOnceGroup = MkBelow32 405 Refl
tagCode TagErasureRefused = MkBelow32 408 Refl
tagCode TagInclusionDependencyArity = MkBelow32 404 Refl
tagCode TagConstraintCheckNotIncremental = MkBelow32 406 Refl
tagCode TagConstraintCheckReadsWhole = MkBelow32 409 Refl
tagCode TagTupleNotRowLocal = MkBelow32 407 Refl
tagCode TagTwoMembersOneKey = MkBelow32 601 Refl
tagCode TagExpectedConflictRefused = MkBelow32 603 Refl
tagCode TagOutcomeArmRefused = MkBelow32 604 Refl
tagCode TagOutcomeArmOrder = MkBelow32 607 Refl
tagCode TagAddedNotInserted = MkBelow32 605 Refl
tagCode TagBranchesMayOverlap = MkBelow32 606 Refl
tagCode TagNotRobust = MkBelow32 602 Refl
tagCode TagReadOutsideView = MkBelow32 701 Refl
tagCode TagNoReadPolicy = MkBelow32 702 Refl
tagCode TagNoWritePolicy = MkBelow32 703 Refl
tagCode TagImageOutside = MkBelow32 704 Refl
tagCode TagAttributesOutside = MkBelow32 705 Refl
tagCode TagExistenceChannel = MkBelow32 707 Refl
tagCode TagConflictSelectUnsafe = MkBelow32 708 Refl
tagCode TagAppToolWrites = MkBelow32 709 Refl
tagCode TagClaimNotDeclared = MkBelow32 712 Refl
tagCode TagClaimsNotHeld = MkBelow32 713 Refl
tagCode TagEndpointProgramOutsidePrincipal = MkBelow32 802 Refl
tagCode TagEndpointPrincipalNotInLogin = MkBelow32 803 Refl
tagCode TagRoutePath = MkBelow32 804 Refl
tagCode TagMcpRefused = MkBelow32 806 Refl
tagCode TagSqlToolRefused = MkBelow32 805 Refl
tagCode TagFlowRefused = MkBelow32 810 Refl
tagCode TagRequestOfNoRoot = MkBelow32 811 Refl
tagCode TagRequestSequenceOfNoField = MkBelow32 812 Refl
tagCode TagReleaseRefused = MkBelow32 714 Refl
tagCode TagPsqlReadClaimBound = MkBelow32 715 Refl
tagCode TagClaimArmRefused = MkBelow32 716 Refl
tagCode TagArmClaimOutsideConjunct = MkBelow32 717 Refl
tagCode TagPolicyRefused = MkBelow32 718 Refl
tagCode TagParameterOfScope = MkBelow32 719 Refl
tagCode TagRosterEscalation = MkBelow32 720 Refl
tagCode TagBoundQueryRefused = MkBelow32 501 Refl
tagCode TagPositionedUnbounded = MkBelow32 502 Refl
tagCode TagDropNotAuthorized = MkBelow32 1001 Refl
tagCode TagFillRequired = MkBelow32 1002 Refl
tagCode TagDropUnused = MkBelow32 1003 Refl
tagCode TagFillUnused = MkBelow32 1004 Refl
tagCode TagFillTypeMismatch = MkBelow32 1005 Refl
tagCode TagRenameAcrossClasses = MkBelow32 1006 Refl
tagCode TagReshapeNotAuthorized = MkBelow32 1007 Refl
tagCode TagReshapeUnused = MkBelow32 1022 Refl
tagCode TagRenameUnused = MkBelow32 1023 Refl
tagCode TagRenameAcrossRelations = MkBelow32 1014 Refl
tagCode TagSchemaModuleShared = MkBelow32 1015 Refl
tagCode TagRetireUndeclared = MkBelow32 1016 Refl
tagCode TagRetireStale = MkBelow32 1017 Refl
tagCode TagRetireUnused = MkBelow32 1018 Refl
tagCode TagStepUnserved = MkBelow32 1019 Refl
tagCode TagStepArity = MkBelow32 1020 Refl
tagCode TagStepEmpty = MkBelow32 1021 Refl
tagCode TagFillNotScalar = MkBelow32 1008 Refl
tagCode TagAuthorizationNameTwice = MkBelow32 1009 Refl
tagCode TagAuthorizationConflict = MkBelow32 1010 Refl
tagCode TagRenameToItself = MkBelow32 1011 Refl
tagCode TagAuthorizationMalformed = MkBelow32 1012 Refl
tagCode TagSnapshotUnreadable = MkBelow32 1013 Refl
tagCode TagCrossSourceUndeclared = MkBelow32 1201 Refl
tagCode TagCrossRenameUnheld = MkBelow32 1202 Refl
tagCode TagCrossSourceTwice = MkBelow32 1203 Refl
tagCode TagCrossColumnsDiffer = MkBelow32 1204 Refl
tagCode TagCrossTypeDiffers = MkBelow32 1205 Refl
tagCode TagCrossHandleUnheld = MkBelow32 1206 Refl
tagCode TagCrossNotCarried = MkBelow32 1207 Refl
tagCode TagCrossLoginUnheld = MkBelow32 1208 Refl
tagCode TagCrossSchemaOverlap = MkBelow32 1209 Refl
tagCode TagCrossSourceMissing = MkBelow32 1210 Refl
tagCode TagCrossEmptyUnheld = MkBelow32 1211 Refl
tagCode TagCrossDerivedPairUnheld = MkBelow32 1212 Refl

||| What a code number names: the tag owning it, or no tag.
public export
data CodeOwner : Type where
  OwnedBy : RefusalTag -> CodeOwner
  Ownerless : CodeOwner

||| The tag owning a code number: tagCode's left inverse.
public export
codeOwner : Bits32 -> CodeOwner
codeOwner 90 = OwnedBy TagNotImplemented
codeOwner 91 = OwnedBy TagResourceBound
codeOwner 101 = OwnedBy TagNothingGiven
codeOwner 102 = OwnedBy TagInvalidLiteral
codeOwner 103 = OwnedBy TagUnknownAttribute
codeOwner 104 = OwnedBy TagDeclaredTwice
codeOwner 120 = OwnedBy TagTypeNameShared
codeOwner 105 = OwnedBy TagUnknownDeclaration
codeOwner 106 = OwnedBy TagNameTooLong
codeOwner 520 = OwnedBy TagPartialOperation
codeOwner 107 = OwnedBy TagReservedName
codeOwner 108 = OwnedBy TagUnknownBaseLayer
codeOwner 109 = OwnedBy TagLayerCycle
codeOwner 110 = OwnedBy TagUnreachableLayer
codeOwner 111 = OwnedBy TagNotAUserName
codeOwner 1101 = OwnedBy TagPrivateAcrossInstallations
codeOwner 1102 = OwnedBy TagNotARecipient
codeOwner 1103 = OwnedBy TagPublishedDomainChanged
codeOwner 1110 = OwnedBy TagPublishedDefinitionChanged
codeOwner 1104 = OwnedBy TagPublishedKeyUnused
codeOwner 1105 = OwnedBy TagPublicationHoldsNoKey
codeOwner 1106 = OwnedBy TagCannotRepublishImport
codeOwner 1107 = OwnedBy TagCannotImportSelf
codeOwner 1108 = OwnedBy TagImportNotHeld
codeOwner 1109 = OwnedBy TagPublisherNotInRequest
codeOwner 1111 = OwnedBy TagReadOfUnpublished
codeOwner 1112 = OwnedBy TagForeignRootRead
codeOwner 1113 = OwnedBy TagImportJoinUnindexed
codeOwner 112 = OwnedBy TagDerivedNameTooLong
codeOwner 201 = OwnedBy TagDuplicateAttribute
codeOwner 202 = OwnedBy TagAttributeNotCallerWritten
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
codeOwner 230 = OwnedBy TagWatchFreshnessNotPositive
codeOwner 212 = OwnedBy TagRefinementNotValueLocal
codeOwner 231 = OwnedBy TagRangeOverNonInterval
codeOwner 232 = OwnedBy TagOverlapNotRange
codeOwner 233 = OwnedBy TagRangeEndpointUnranged
codeOwner 249 = OwnedBy TagPatternOutsideParameter
codeOwner 234 = OwnedBy TagCaseArmsMismatch
codeOwner 235 = OwnedBy TagConstantLookup
codeOwner 238 = OwnedBy TagNotASum
codeOwner 237 = OwnedBy TagArmNotDeclared
codeOwner 239 = OwnedBy TagSumArmRepeated
codeOwner 240 = OwnedBy TagSumFieldNamedTag
codeOwner 241 = OwnedBy TagSumArmNotATag
codeOwner 242 = OwnedBy TagSumTagWithoutArm
codeOwner 243 = OwnedBy TagSumNestsItself
codeOwner 244 = OwnedBy TagArmCheckNotRowLocal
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
codeOwner 236 = OwnedBy TagPositionOwnership
codeOwner 251 = OwnedBy TagAccumulatorOwnership
codeOwner 252 = OwnedBy TagFamilyRefused
codeOwner 301 = OwnedBy TagKeyTooWide
codeOwner 302 = OwnedBy TagUnboundedKeyText
codeOwner 303 = OwnedBy TagKeyRepeatsAttribute
codeOwner 304 = OwnedBy TagKeyTooManyAttributes
codeOwner 305 = OwnedBy TagUndigestedText
codeOwner 306 = OwnedBy TagDerivedKeyNotImplied
codeOwner 307 = OwnedBy TagUndeclaredScan
codeOwner 308 = OwnedBy TagTupleRefutedByBody
codeOwner 309 = OwnedBy TagTextBesideRefused
codeOwner 310 = OwnedBy TagUnusedScan
codeOwner 311 = OwnedBy TagActionBudgetExceeded
codeOwner 318 = OwnedBy TagCardinalityUnproved
codeOwner 401 = OwnedBy TagInclusionDependencyUnindexed
codeOwner 402 = OwnedBy TagInclusionDependencyTypes
codeOwner 403 = OwnedBy TagKeyOutsideLockGroup
codeOwner 404 = OwnedBy TagInclusionDependencyArity
codeOwner 405 = OwnedBy TagMutableUnderWriteOnceGroup
codeOwner 406 = OwnedBy TagConstraintCheckNotIncremental
codeOwner 407 = OwnedBy TagTupleNotRowLocal
codeOwner 408 = OwnedBy TagErasureRefused
codeOwner 409 = OwnedBy TagConstraintCheckReadsWhole
codeOwner 501 = OwnedBy TagBoundQueryRefused
codeOwner 502 = OwnedBy TagPositionedUnbounded
codeOwner 601 = OwnedBy TagTwoMembersOneKey
codeOwner 602 = OwnedBy TagNotRobust
codeOwner 603 = OwnedBy TagExpectedConflictRefused
codeOwner 604 = OwnedBy TagOutcomeArmRefused
codeOwner 605 = OwnedBy TagAddedNotInserted
codeOwner 606 = OwnedBy TagBranchesMayOverlap
codeOwner 607 = OwnedBy TagOutcomeArmOrder
codeOwner 701 = OwnedBy TagReadOutsideView
codeOwner 702 = OwnedBy TagNoReadPolicy
codeOwner 703 = OwnedBy TagNoWritePolicy
codeOwner 704 = OwnedBy TagImageOutside
codeOwner 705 = OwnedBy TagAttributesOutside
codeOwner 707 = OwnedBy TagExistenceChannel
codeOwner 708 = OwnedBy TagConflictSelectUnsafe
codeOwner 709 = OwnedBy TagAppToolWrites
codeOwner 712 = OwnedBy TagClaimNotDeclared
codeOwner 713 = OwnedBy TagClaimsNotHeld
codeOwner 714 = OwnedBy TagReleaseRefused
codeOwner 715 = OwnedBy TagPsqlReadClaimBound
codeOwner 716 = OwnedBy TagClaimArmRefused
codeOwner 717 = OwnedBy TagArmClaimOutsideConjunct
codeOwner 718 = OwnedBy TagPolicyRefused
codeOwner 719 = OwnedBy TagParameterOfScope
codeOwner 720 = OwnedBy TagRosterEscalation
codeOwner 802 = OwnedBy TagEndpointProgramOutsidePrincipal
codeOwner 803 = OwnedBy TagEndpointPrincipalNotInLogin
codeOwner 804 = OwnedBy TagRoutePath
codeOwner 805 = OwnedBy TagSqlToolRefused
codeOwner 806 = OwnedBy TagMcpRefused
codeOwner 810 = OwnedBy TagFlowRefused
codeOwner 811 = OwnedBy TagRequestOfNoRoot
codeOwner 812 = OwnedBy TagRequestSequenceOfNoField
codeOwner 1001 = OwnedBy TagDropNotAuthorized
codeOwner 1002 = OwnedBy TagFillRequired
codeOwner 1003 = OwnedBy TagDropUnused
codeOwner 1004 = OwnedBy TagFillUnused
codeOwner 1005 = OwnedBy TagFillTypeMismatch
codeOwner 1006 = OwnedBy TagRenameAcrossClasses
codeOwner 1007 = OwnedBy TagReshapeNotAuthorized
codeOwner 1008 = OwnedBy TagFillNotScalar
codeOwner 1009 = OwnedBy TagAuthorizationNameTwice
codeOwner 1010 = OwnedBy TagAuthorizationConflict
codeOwner 1011 = OwnedBy TagRenameToItself
codeOwner 1012 = OwnedBy TagAuthorizationMalformed
codeOwner 1013 = OwnedBy TagSnapshotUnreadable
codeOwner 1014 = OwnedBy TagRenameAcrossRelations
codeOwner 1015 = OwnedBy TagSchemaModuleShared
codeOwner 1016 = OwnedBy TagRetireUndeclared
codeOwner 1017 = OwnedBy TagRetireStale
codeOwner 1018 = OwnedBy TagRetireUnused
codeOwner 1019 = OwnedBy TagStepUnserved
codeOwner 1020 = OwnedBy TagStepArity
codeOwner 1021 = OwnedBy TagStepEmpty
codeOwner 1022 = OwnedBy TagReshapeUnused
codeOwner 1023 = OwnedBy TagRenameUnused
codeOwner 1201 = OwnedBy TagCrossSourceUndeclared
codeOwner 1202 = OwnedBy TagCrossRenameUnheld
codeOwner 1203 = OwnedBy TagCrossSourceTwice
codeOwner 1204 = OwnedBy TagCrossColumnsDiffer
codeOwner 1205 = OwnedBy TagCrossTypeDiffers
codeOwner 1206 = OwnedBy TagCrossHandleUnheld
codeOwner 1207 = OwnedBy TagCrossNotCarried
codeOwner 1208 = OwnedBy TagCrossLoginUnheld
codeOwner 1209 = OwnedBy TagCrossSchemaOverlap
codeOwner 1210 = OwnedBy TagCrossSourceMissing
codeOwner 1211 = OwnedBy TagCrossEmptyUnheld
codeOwner 1212 = OwnedBy TagCrossDerivedPairUnheld
codeOwner _ = Ownerless

||| Every tag's code reads back as that tag, so tagCode is injective: no two tags share a code.
0 codesDistinct : (t : RefusalTag) -> codeOwner (value (tagCode t)) = OwnedBy t
codesDistinct TagNotImplemented = Refl
codesDistinct TagNothingGiven = Refl
codesDistinct TagInvalidLiteral = Refl
codesDistinct TagUnknownAttribute = Refl
codesDistinct TagDeclaredTwice = Refl
codesDistinct TagTypeNameShared = Refl
codesDistinct TagPositionOwnership = Refl
codesDistinct TagAccumulatorOwnership = Refl
codesDistinct TagFamilyRefused = Refl
codesDistinct TagUnknownDeclaration = Refl
codesDistinct TagNameTooLong = Refl
codesDistinct TagPartialOperation = Refl
codesDistinct TagReservedName = Refl
codesDistinct TagUnknownBaseLayer = Refl
codesDistinct TagLayerCycle = Refl
codesDistinct TagUnreachableLayer = Refl
codesDistinct TagNotAUserName = Refl
codesDistinct TagPrivateAcrossInstallations = Refl
codesDistinct TagNotARecipient = Refl
codesDistinct TagPublishedDomainChanged = Refl
codesDistinct TagPublishedDefinitionChanged = Refl
codesDistinct TagPublishedKeyUnused = Refl
codesDistinct TagPublicationHoldsNoKey = Refl
codesDistinct TagCannotRepublishImport = Refl
codesDistinct TagCannotImportSelf = Refl
codesDistinct TagImportNotHeld = Refl
codesDistinct TagPublisherNotInRequest = Refl
codesDistinct TagReadOfUnpublished = Refl
codesDistinct TagForeignRootRead = Refl
codesDistinct TagImportJoinUnindexed = Refl
codesDistinct TagDerivedNameTooLong = Refl
codesDistinct TagDuplicateAttribute = Refl
codesDistinct TagAttributeNotCallerWritten = Refl
codesDistinct TagRelationNotMutable = Refl
codesDistinct TagTypeMismatch = Refl
codesDistinct TagLiteralOutsideRefinement = Refl
codesDistinct TagLiteralNotNfc = Refl
codesDistinct TagPatternRefused = Refl
codesDistinct TagNumericTypmodOutOfRange = Refl
codesDistinct TagResourceBound = Refl
codesDistinct TagVectorDimensionsOutOfRange = Refl
codesDistinct TagComputedNotRowLocal = Refl
codesDistinct TagComputeAtTypes = Refl
codesDistinct TagShardCountNotLiteral = Refl
codesDistinct TagShardCountOutOfRange = Refl
codesDistinct TagShardNothingToShard = Refl
codesDistinct TagWatchFreshnessNotPositive = Refl
codesDistinct TagRefinementNotValueLocal = Refl
codesDistinct TagRangeOverNonInterval = Refl
codesDistinct TagOverlapNotRange = Refl
codesDistinct TagRangeEndpointUnranged = Refl
codesDistinct TagPatternOutsideParameter = Refl
codesDistinct TagCaseArmsMismatch = Refl
codesDistinct TagConstantLookup = Refl
codesDistinct TagNotASum = Refl
codesDistinct TagArmNotDeclared = Refl
codesDistinct TagSumArmRepeated = Refl
codesDistinct TagSumFieldNamedTag = Refl
codesDistinct TagSumArmNotATag = Refl
codesDistinct TagSumTagWithoutArm = Refl
codesDistinct TagSumNestsItself = Refl
codesDistinct TagArmCheckNotRowLocal = Refl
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
codesDistinct TagDerivedKeyNotImplied = Refl
codesDistinct TagTupleRefutedByBody = Refl
codesDistinct TagKeyTooManyAttributes = Refl
codesDistinct TagUndigestedText = Refl
codesDistinct TagUndeclaredScan = Refl
codesDistinct TagUnusedScan = Refl
codesDistinct TagActionBudgetExceeded = Refl
codesDistinct TagTextBesideRefused = Refl
codesDistinct TagCardinalityUnproved = Refl
codesDistinct TagInclusionDependencyUnindexed = Refl
codesDistinct TagInclusionDependencyTypes = Refl
codesDistinct TagKeyOutsideLockGroup = Refl
codesDistinct TagMutableUnderWriteOnceGroup = Refl
codesDistinct TagErasureRefused = Refl
codesDistinct TagInclusionDependencyArity = Refl
codesDistinct TagConstraintCheckNotIncremental = Refl
codesDistinct TagConstraintCheckReadsWhole = Refl
codesDistinct TagTupleNotRowLocal = Refl
codesDistinct TagTwoMembersOneKey = Refl
codesDistinct TagExpectedConflictRefused = Refl
codesDistinct TagOutcomeArmRefused = Refl
codesDistinct TagOutcomeArmOrder = Refl
codesDistinct TagAddedNotInserted = Refl
codesDistinct TagBranchesMayOverlap = Refl
codesDistinct TagNotRobust = Refl
codesDistinct TagReadOutsideView = Refl
codesDistinct TagNoReadPolicy = Refl
codesDistinct TagNoWritePolicy = Refl
codesDistinct TagImageOutside = Refl
codesDistinct TagAttributesOutside = Refl
codesDistinct TagExistenceChannel = Refl
codesDistinct TagConflictSelectUnsafe = Refl
codesDistinct TagAppToolWrites = Refl
codesDistinct TagClaimNotDeclared = Refl
codesDistinct TagClaimsNotHeld = Refl
codesDistinct TagEndpointProgramOutsidePrincipal = Refl
codesDistinct TagEndpointPrincipalNotInLogin = Refl
codesDistinct TagRoutePath = Refl
codesDistinct TagMcpRefused = Refl
codesDistinct TagSqlToolRefused = Refl
codesDistinct TagFlowRefused = Refl
codesDistinct TagRequestOfNoRoot = Refl
codesDistinct TagRequestSequenceOfNoField = Refl
codesDistinct TagReleaseRefused = Refl
codesDistinct TagPsqlReadClaimBound = Refl
codesDistinct TagClaimArmRefused = Refl
codesDistinct TagArmClaimOutsideConjunct = Refl
codesDistinct TagPolicyRefused = Refl
codesDistinct TagParameterOfScope = Refl
codesDistinct TagRosterEscalation = Refl
codesDistinct TagBoundQueryRefused = Refl
codesDistinct TagPositionedUnbounded = Refl
codesDistinct TagDropNotAuthorized = Refl
codesDistinct TagFillRequired = Refl
codesDistinct TagDropUnused = Refl
codesDistinct TagFillUnused = Refl
codesDistinct TagFillTypeMismatch = Refl
codesDistinct TagRenameAcrossClasses = Refl
codesDistinct TagReshapeNotAuthorized = Refl
codesDistinct TagReshapeUnused = Refl
codesDistinct TagRenameUnused = Refl
codesDistinct TagRenameAcrossRelations = Refl
codesDistinct TagSchemaModuleShared = Refl
codesDistinct TagRetireUndeclared = Refl
codesDistinct TagRetireStale = Refl
codesDistinct TagRetireUnused = Refl
codesDistinct TagStepUnserved = Refl
codesDistinct TagStepArity = Refl
codesDistinct TagStepEmpty = Refl
codesDistinct TagFillNotScalar = Refl
codesDistinct TagAuthorizationNameTwice = Refl
codesDistinct TagAuthorizationConflict = Refl
codesDistinct TagRenameToItself = Refl
codesDistinct TagAuthorizationMalformed = Refl
codesDistinct TagSnapshotUnreadable = Refl
codesDistinct TagCrossSourceUndeclared = Refl
codesDistinct TagCrossRenameUnheld = Refl
codesDistinct TagCrossSourceTwice = Refl
codesDistinct TagCrossColumnsDiffer = Refl
codesDistinct TagCrossTypeDiffers = Refl
codesDistinct TagCrossHandleUnheld = Refl
codesDistinct TagCrossNotCarried = Refl
codesDistinct TagCrossLoginUnheld = Refl
codesDistinct TagCrossSchemaOverlap = Refl
codesDistinct TagCrossSourceMissing = Refl
codesDistinct TagCrossEmptyUnheld = Refl
codesDistinct TagCrossDerivedPairUnheld = Refl

||| Whether a code lies outside the command line's band, GZ0900 to GZ0999, which packages/cli alone allocates.
public export
outsideCli : Bits32 -> Bool
outsideCli n = n < 900 || n > 999

||| No refusal of the engine takes a code of the command line's band.
0 outsideCliBand : (t : RefusalTag) -> outsideCli (value (tagCode t)) = True
outsideCliBand TagNotImplemented = Refl
outsideCliBand TagNothingGiven = Refl
outsideCliBand TagInvalidLiteral = Refl
outsideCliBand TagUnknownAttribute = Refl
outsideCliBand TagDeclaredTwice = Refl
outsideCliBand TagTypeNameShared = Refl
outsideCliBand TagPositionOwnership = Refl
outsideCliBand TagAccumulatorOwnership = Refl
outsideCliBand TagFamilyRefused = Refl
outsideCliBand TagUnknownDeclaration = Refl
outsideCliBand TagNameTooLong = Refl
outsideCliBand TagPartialOperation = Refl
outsideCliBand TagReservedName = Refl
outsideCliBand TagUnknownBaseLayer = Refl
outsideCliBand TagLayerCycle = Refl
outsideCliBand TagUnreachableLayer = Refl
outsideCliBand TagNotAUserName = Refl
outsideCliBand TagPrivateAcrossInstallations = Refl
outsideCliBand TagNotARecipient = Refl
outsideCliBand TagPublishedDomainChanged = Refl
outsideCliBand TagPublishedDefinitionChanged = Refl
outsideCliBand TagPublishedKeyUnused = Refl
outsideCliBand TagPublicationHoldsNoKey = Refl
outsideCliBand TagCannotRepublishImport = Refl
outsideCliBand TagCannotImportSelf = Refl
outsideCliBand TagImportNotHeld = Refl
outsideCliBand TagPublisherNotInRequest = Refl
outsideCliBand TagReadOfUnpublished = Refl
outsideCliBand TagForeignRootRead = Refl
outsideCliBand TagImportJoinUnindexed = Refl
outsideCliBand TagDerivedNameTooLong = Refl
outsideCliBand TagDuplicateAttribute = Refl
outsideCliBand TagAttributeNotCallerWritten = Refl
outsideCliBand TagRelationNotMutable = Refl
outsideCliBand TagTypeMismatch = Refl
outsideCliBand TagLiteralOutsideRefinement = Refl
outsideCliBand TagLiteralNotNfc = Refl
outsideCliBand TagPatternRefused = Refl
outsideCliBand TagNumericTypmodOutOfRange = Refl
outsideCliBand TagResourceBound = Refl
outsideCliBand TagVectorDimensionsOutOfRange = Refl
outsideCliBand TagComputedNotRowLocal = Refl
outsideCliBand TagComputeAtTypes = Refl
outsideCliBand TagShardCountNotLiteral = Refl
outsideCliBand TagShardCountOutOfRange = Refl
outsideCliBand TagShardNothingToShard = Refl
outsideCliBand TagWatchFreshnessNotPositive = Refl
outsideCliBand TagRefinementNotValueLocal = Refl
outsideCliBand TagRangeOverNonInterval = Refl
outsideCliBand TagOverlapNotRange = Refl
outsideCliBand TagRangeEndpointUnranged = Refl
outsideCliBand TagPatternOutsideParameter = Refl
outsideCliBand TagCaseArmsMismatch = Refl
outsideCliBand TagConstantLookup = Refl
outsideCliBand TagNotASum = Refl
outsideCliBand TagArmNotDeclared = Refl
outsideCliBand TagSumArmRepeated = Refl
outsideCliBand TagSumFieldNamedTag = Refl
outsideCliBand TagSumArmNotATag = Refl
outsideCliBand TagSumTagWithoutArm = Refl
outsideCliBand TagSumNestsItself = Refl
outsideCliBand TagArmCheckNotRowLocal = Refl
outsideCliBand TagPositionRefused = Refl
outsideCliBand TagPatternTooCostly = Refl
outsideCliBand TagTransactionTimeNotTimestamp = Refl
outsideCliBand TagStampNotMicros = Refl
outsideCliBand TagPredecessorNotNatural = Refl
outsideCliBand TagStampOutsideKey = Refl
outsideCliBand TagStampChildless = Refl
outsideCliBand TagStampUnreached = Refl
outsideCliBand TagStampClockDisagrees = Refl
outsideCliBand TagWatchReadsClock = Refl
outsideCliBand TagWatchCallsFunction = Refl
outsideCliBand TagKeyTooWide = Refl
outsideCliBand TagUnboundedKeyText = Refl
outsideCliBand TagKeyRepeatsAttribute = Refl
outsideCliBand TagDerivedKeyNotImplied = Refl
outsideCliBand TagTupleRefutedByBody = Refl
outsideCliBand TagKeyTooManyAttributes = Refl
outsideCliBand TagUndigestedText = Refl
outsideCliBand TagUndeclaredScan = Refl
outsideCliBand TagUnusedScan = Refl
outsideCliBand TagActionBudgetExceeded = Refl
outsideCliBand TagTextBesideRefused = Refl
outsideCliBand TagCardinalityUnproved = Refl
outsideCliBand TagInclusionDependencyUnindexed = Refl
outsideCliBand TagInclusionDependencyTypes = Refl
outsideCliBand TagKeyOutsideLockGroup = Refl
outsideCliBand TagMutableUnderWriteOnceGroup = Refl
outsideCliBand TagErasureRefused = Refl
outsideCliBand TagInclusionDependencyArity = Refl
outsideCliBand TagConstraintCheckNotIncremental = Refl
outsideCliBand TagConstraintCheckReadsWhole = Refl
outsideCliBand TagTupleNotRowLocal = Refl
outsideCliBand TagTwoMembersOneKey = Refl
outsideCliBand TagExpectedConflictRefused = Refl
outsideCliBand TagOutcomeArmRefused = Refl
outsideCliBand TagOutcomeArmOrder = Refl
outsideCliBand TagAddedNotInserted = Refl
outsideCliBand TagBranchesMayOverlap = Refl
outsideCliBand TagNotRobust = Refl
outsideCliBand TagReadOutsideView = Refl
outsideCliBand TagNoReadPolicy = Refl
outsideCliBand TagNoWritePolicy = Refl
outsideCliBand TagImageOutside = Refl
outsideCliBand TagAttributesOutside = Refl
outsideCliBand TagExistenceChannel = Refl
outsideCliBand TagConflictSelectUnsafe = Refl
outsideCliBand TagAppToolWrites = Refl
outsideCliBand TagClaimNotDeclared = Refl
outsideCliBand TagClaimsNotHeld = Refl
outsideCliBand TagEndpointProgramOutsidePrincipal = Refl
outsideCliBand TagEndpointPrincipalNotInLogin = Refl
outsideCliBand TagRoutePath = Refl
outsideCliBand TagMcpRefused = Refl
outsideCliBand TagSqlToolRefused = Refl
outsideCliBand TagFlowRefused = Refl
outsideCliBand TagRequestOfNoRoot = Refl
outsideCliBand TagRequestSequenceOfNoField = Refl
outsideCliBand TagReleaseRefused = Refl
outsideCliBand TagPsqlReadClaimBound = Refl
outsideCliBand TagClaimArmRefused = Refl
outsideCliBand TagArmClaimOutsideConjunct = Refl
outsideCliBand TagPolicyRefused = Refl
outsideCliBand TagParameterOfScope = Refl
outsideCliBand TagRosterEscalation = Refl
outsideCliBand TagBoundQueryRefused = Refl
outsideCliBand TagPositionedUnbounded = Refl
outsideCliBand TagDropNotAuthorized = Refl
outsideCliBand TagFillRequired = Refl
outsideCliBand TagDropUnused = Refl
outsideCliBand TagFillUnused = Refl
outsideCliBand TagFillTypeMismatch = Refl
outsideCliBand TagRenameAcrossClasses = Refl
outsideCliBand TagReshapeNotAuthorized = Refl
outsideCliBand TagReshapeUnused = Refl
outsideCliBand TagRenameUnused = Refl
outsideCliBand TagRenameAcrossRelations = Refl
outsideCliBand TagSchemaModuleShared = Refl
outsideCliBand TagRetireUndeclared = Refl
outsideCliBand TagRetireStale = Refl
outsideCliBand TagRetireUnused = Refl
outsideCliBand TagStepUnserved = Refl
outsideCliBand TagStepArity = Refl
outsideCliBand TagStepEmpty = Refl
outsideCliBand TagFillNotScalar = Refl
outsideCliBand TagAuthorizationNameTwice = Refl
outsideCliBand TagAuthorizationConflict = Refl
outsideCliBand TagRenameToItself = Refl
outsideCliBand TagAuthorizationMalformed = Refl
outsideCliBand TagSnapshotUnreadable = Refl
outsideCliBand TagCrossSourceUndeclared = Refl
outsideCliBand TagCrossRenameUnheld = Refl
outsideCliBand TagCrossSourceTwice = Refl
outsideCliBand TagCrossColumnsDiffer = Refl
outsideCliBand TagCrossTypeDiffers = Refl
outsideCliBand TagCrossHandleUnheld = Refl
outsideCliBand TagCrossNotCarried = Refl
outsideCliBand TagCrossLoginUnheld = Refl
outsideCliBand TagCrossSchemaOverlap = Refl
outsideCliBand TagCrossSourceMissing = Refl
outsideCliBand TagCrossEmptyUnheld = Refl
outsideCliBand TagCrossDerivedPairUnheld = Refl

||| A refusal kind's tag.
export
refusalTag : RefusalKind -> RefusalTag
refusalTag (NotImplemented _) = TagNotImplemented
refusalTag (NothingGiven _) = TagNothingGiven
refusalTag (InvalidLiteral _ _) = TagInvalidLiteral
refusalTag (UnknownAttribute _ _ _) = TagUnknownAttribute
refusalTag (DeclaredTwice _ _ _) = TagDeclaredTwice
refusalTag (PolicyTwice _ _ _ _) = TagDeclaredTwice
refusalTag (TypeNameShared _ _ _) = TagTypeNameShared
refusalTag (PositionOwnership _ _) = TagPositionOwnership
refusalTag (AccumulatorOwnership _ _ _) = TagAccumulatorOwnership
refusalTag (FamilyRefused _ _) = TagFamilyRefused
refusalTag (UnknownDeclaration _ _ _) = TagUnknownDeclaration
refusalTag (NameTooLong _) = TagNameTooLong
refusalTag (PartialOperation _ _) = TagPartialOperation
refusalTag (ReservedName _) = TagReservedName
refusalTag (UnknownBaseLayer _) = TagUnknownBaseLayer
refusalTag (LayerCycle _) = TagLayerCycle
refusalTag (UnreachableLayer _) = TagUnreachableLayer
refusalTag (NotAUserName _ _) = TagNotAUserName
refusalTag (PrivateAcrossInstallations _ _ _) = TagPrivateAcrossInstallations
refusalTag (NotARecipient _ _ _ _) = TagNotARecipient
refusalTag (PublishedDomainChanged _ _ _ _) = TagPublishedDomainChanged
refusalTag (PublishedDefinitionChanged _ _ _ _ _) = TagPublishedDefinitionChanged
refusalTag (PublishedKeyUnused _ _ _) = TagPublishedKeyUnused
refusalTag (PublicationHoldsNoKey _ _) = TagPublicationHoldsNoKey
refusalTag (CannotRepublishImport _ _) = TagCannotRepublishImport
refusalTag (CannotImportSelf _) = TagCannotImportSelf
refusalTag (ImportNotHeld _ _) = TagImportNotHeld
refusalTag (PublisherNotInRequest _ _) = TagPublisherNotInRequest
refusalTag (ReadOfUnpublished _ _ _) = TagReadOfUnpublished
refusalTag (ForeignRootRead _ _ _ _ _ _) = TagForeignRootRead
refusalTag (ImportJoinUnindexed _) = TagImportJoinUnindexed
refusalTag (DerivedNameTooLong _ _) = TagDerivedNameTooLong
refusalTag (DuplicateAttribute _ _) = TagDuplicateAttribute
refusalTag (AttributeNotCallerWritten _ _) = TagAttributeNotCallerWritten
refusalTag (RelationNotMutable _) = TagRelationNotMutable
refusalTag (TypeMismatch _ _) = TagTypeMismatch
refusalTag (LiteralOutsideRefinement _ _) = TagLiteralOutsideRefinement
refusalTag (LiteralNotNfc _) = TagLiteralNotNfc
refusalTag (PatternRefused _ _) = TagPatternRefused
refusalTag (NumericTypmodOutOfRange _ _) = TagNumericTypmodOutOfRange
refusalTag (ResourceBound _ _ _ _) = TagResourceBound
refusalTag (ConnectionsPastLimit _ _) = TagResourceBound
refusalTag (VectorDimensionsOutOfRange _) = TagVectorDimensionsOutOfRange
refusalTag (ComputedNotRowLocal _ _ _) = TagComputedNotRowLocal
refusalTag (ComputeAtTypes _ _) = TagComputeAtTypes
refusalTag ShardCountNotLiteral = TagShardCountNotLiteral
refusalTag (ShardCountOutOfRange _) = TagShardCountOutOfRange
refusalTag ShardNothingToShard = TagShardNothingToShard
refusalTag (WatchFreshnessNotPositive _) = TagWatchFreshnessNotPositive
refusalTag (PositionRefused _ _ _) = TagPositionRefused
refusalTag (RefinementNotValueLocal _ _) = TagRefinementNotValueLocal
refusalTag (RangeOverNonInterval _) = TagRangeOverNonInterval
refusalTag (OverlapNotRange _ _) = TagOverlapNotRange
refusalTag (RangeEndpointUnranged _) = TagRangeEndpointUnranged
refusalTag PatternOutsideParameter = TagPatternOutsideParameter
refusalTag (CaseArmsMismatch _ _) = TagCaseArmsMismatch
refusalTag (ConstantLookup _ _) = TagConstantLookup
refusalTag (NotASum _) = TagNotASum
refusalTag (ArmNotDeclared _ _) = TagArmNotDeclared
refusalTag (SumArmRepeated _ _) = TagSumArmRepeated
refusalTag (SumFieldNamedTag _ _) = TagSumFieldNamedTag
refusalTag (SumArmNotATag _ _ _) = TagSumArmNotATag
refusalTag (SumTagWithoutArm _ _ _) = TagSumTagWithoutArm
refusalTag (SumNestsItself _ _) = TagSumNestsItself
refusalTag (ArmCheckNotRowLocal _ _ _) = TagArmCheckNotRowLocal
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
refusalTag (DerivedKeyNotImplied _ _ _) = TagDerivedKeyNotImplied
refusalTag (TupleRefutedByBody _ _) = TagTupleRefutedByBody
refusalTag (KeyTooManyAttributes _ _ _ _) = TagKeyTooManyAttributes
refusalTag (UndigestedText _ _) = TagUndigestedText
refusalTag (UndeclaredScan _ _) = TagUndeclaredScan
refusalTag (UnusedScan _ _) = TagUnusedScan
refusalTag (ActionBudgetExceeded _ _ _ _) = TagActionBudgetExceeded
refusalTag (TextBesideRefused _) = TagTextBesideRefused
refusalTag (CardinalityUnproved _ _ _) = TagCardinalityUnproved
refusalTag (InclusionDependencyUnindexed _ _) = TagInclusionDependencyUnindexed
refusalTag (InclusionDependencyTypes _ _ _) = TagInclusionDependencyTypes
refusalTag (KeyOutsideLockGroup _ _) = TagKeyOutsideLockGroup
refusalTag (MutableUnderWriteOnceGroup _ _) = TagMutableUnderWriteOnceGroup
refusalTag (ErasureRefused _) = TagErasureRefused
refusalTag (InclusionDependencyArity _ _) = TagInclusionDependencyArity
refusalTag (ConstraintCheckNotIncremental _ _) = TagConstraintCheckNotIncremental
refusalTag (ConstraintCheckReadsWhole _ _ _ _) = TagConstraintCheckReadsWhole
refusalTag (TupleNotRowLocal _ _) = TagTupleNotRowLocal
refusalTag (TwoMembersOneKey _) = TagTwoMembersOneKey
refusalTag (ExpectedConflictRefused _ _) = TagExpectedConflictRefused
refusalTag (OutcomeArmRefused _ _) = TagOutcomeArmRefused
refusalTag (OutcomeArmOrder _ _) = TagOutcomeArmOrder
refusalTag (AddedNotInserted _) = TagAddedNotInserted
refusalTag (BranchesMayOverlap _ _ _) = TagBranchesMayOverlap
refusalTag (NotRobust _) = TagNotRobust
refusalTag (AccessRefused _ _ (ReadOutsideView _ _ _)) = TagReadOutsideView
refusalTag (AccessRefused _ _ (NoReadPolicy _)) = TagNoReadPolicy
refusalTag (AccessRefused _ _ (NoWritePolicy _ _)) = TagNoWritePolicy
refusalTag (AccessRefused _ _ (ImageOutside _ _ _)) = TagImageOutside
refusalTag (AccessRefused _ _ (AttributesOutside _ _ _)) = TagAttributesOutside
refusalTag (AccessRefused _ _ (ExistenceChannel _ _)) = TagExistenceChannel
refusalTag (AccessRefused _ _ (ConflictSelectUnsafe _ _)) = TagConflictSelectUnsafe
refusalTag (AccessRefused _ _ (AppToolWrites _)) = TagAppToolWrites
refusalTag (AccessRefused _ _ (ParameterOfScope _ _)) = TagParameterOfScope
refusalTag (AccessRefused _ _ (RosterEscalation _ _)) = TagRosterEscalation
refusalTag (ClaimNotDeclared _ _) = TagClaimNotDeclared
refusalTag (ClaimsNotHeld _ _) = TagClaimsNotHeld
refusalTag (EndpointProgramOutsidePrincipal _ _ _) = TagEndpointProgramOutsidePrincipal
refusalTag (EndpointPrincipalNotInLogin _ _ _) = TagEndpointPrincipalNotInLogin
refusalTag (RoutePath _ _ _) = TagRoutePath
refusalTag (McpRefused _ _) = TagMcpRefused
refusalTag (SqlToolRefused _ _ _) = TagSqlToolRefused
refusalTag (FlowRefused _ _) = TagFlowRefused
refusalTag (RequestOfNoRoot _ _) = TagRequestOfNoRoot
refusalTag (RequestSequenceOfNoField _ _ _) = TagRequestSequenceOfNoField
refusalTag (ReleaseRefused _ _ _) = TagReleaseRefused
refusalTag (PsqlReadClaimBound _ _ _ _) = TagPsqlReadClaimBound
refusalTag (ClaimArmRefused _ _) = TagClaimArmRefused
refusalTag (ArmClaimOutsideConjunct _ _) = TagArmClaimOutsideConjunct
refusalTag (PolicyRefused _ _ _) = TagPolicyRefused
refusalTag (BoundQueryRefused _ _) = TagBoundQueryRefused
refusalTag (PositionedUnbounded _) = TagPositionedUnbounded
refusalTag (DropNotAuthorized _) = TagDropNotAuthorized
refusalTag (FillRequired _) = TagFillRequired
refusalTag (DropUnused _) = TagDropUnused
refusalTag (FillUnused _) = TagFillUnused
refusalTag (FillTypeMismatch _ _) = TagFillTypeMismatch
refusalTag (ReshapeNotAuthorized _) = TagReshapeNotAuthorized
refusalTag (ReshapeUnused _) = TagReshapeUnused
refusalTag (RenameUnused _ _) = TagRenameUnused
refusalTag (RenameAcrossClasses _ _ _) = TagRenameAcrossClasses
refusalTag (RenameAcrossRelations _ _ _ _ _) = TagRenameAcrossRelations
refusalTag (SchemaModuleShared _ _ _) = TagSchemaModuleShared
refusalTag (RetireUndeclared _ _) = TagRetireUndeclared
refusalTag (RetireStale _ _) = TagRetireStale
refusalTag (RetireUnused _ _) = TagRetireUnused
refusalTag (StepUnserved _ _) = TagStepUnserved
refusalTag (StepArity _ _ _) = TagStepArity
refusalTag (StepEmpty _) = TagStepEmpty
refusalTag (FillNotScalar _) = TagFillNotScalar
refusalTag (AuthorizationNameTwice _ _) = TagAuthorizationNameTwice
refusalTag (AuthorizationConflict _) = TagAuthorizationConflict
refusalTag (RenameToItself _) = TagRenameToItself
refusalTag (AuthorizationMalformed _) = TagAuthorizationMalformed
refusalTag (SnapshotUnreadable _) = TagSnapshotUnreadable
refusalTag (CrossRefused CrossSourceUndeclared) = TagCrossSourceUndeclared
refusalTag (CrossRefused (CrossRenameUnheld _)) = TagCrossRenameUnheld
refusalTag (CrossRefused (CrossSourceTwice _)) = TagCrossSourceTwice
refusalTag (CrossRefused (CrossColumnsDiffer _ _ _)) = TagCrossColumnsDiffer
refusalTag (CrossRefused (CrossTypeDiffers _ _ _ _)) = TagCrossTypeDiffers
refusalTag (CrossRefused (CrossHandleUnheld _ _)) = TagCrossHandleUnheld
refusalTag (CrossRefused (CrossNotCarried _ _)) = TagCrossNotCarried
refusalTag (CrossRefused (CrossLoginUnheld _)) = TagCrossLoginUnheld
refusalTag (CrossRefused (CrossSchemaOverlap _)) = TagCrossSchemaOverlap
refusalTag (CrossRefused (CrossSourceMissing _)) = TagCrossSourceMissing
refusalTag (CrossRefused (CrossEmptyUnheld _)) = TagCrossEmptyUnheld
refusalTag (CrossRefused (CrossDerivedPairUnheld _)) = TagCrossDerivedPairUnheld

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

||| What a pass over independent subjects decided: the refusals of the subjects it refused (or its internal error),
||| and what the subjects it decided gave, which alone a later pass reads. A subject this pass refused has nothing here,
||| so a later pass cannot read it: its refusal stops its own later passes and no other subject's.
public export
record Sifted a where
  constructor MkSifted
  refusedSoFar : Gathered
  kept : a

||| Every subject decided on its own: each runs (until an internal error, which wins), every refusal is gathered in
||| order, and the results of the subjects it decided are kept, in order.
export
sifted : (a -> Outcome b) -> List a -> Sifted (List b)
sifted f xs = go xs Clear []
  where
    go : List a -> Gathered -> List b -> Sifted (List b)
    go [] g acc = MkSifted g (reverse acc)
    go _ (GatheredIce i) acc = MkSifted (GatheredIce i) (reverse acc)
    go (y :: ys) g acc = case f y of
      Done z => go ys g (z :: acc)
      o => go ys (g <+> gathered o) acc

||| A sifted pass carried on: the later pass runs over what it kept, and every refusal of both is answered, the earlier
||| pass's first; an internal error of either wins.
export
carryOn : Sifted a -> (a -> Outcome b) -> Outcome b
carryOn (MkSifted (GatheredIce i) _) _ = Internal i
carryOn (MkSifted g x) k = let o = k x in closeWith (g <+> gathered o) o

||| A pass over independent subjects whose later pass reads only what this one decided (sifted, then carryOn): a
||| subject this pass refused reaches `k` as nothing at all, so its refusal hides no other subject's.
export
siftAll : (a -> Outcome b) -> List a -> (List b -> Outcome c) -> Outcome c
siftAll f xs k = carryOn (sifted f xs) k

||| One more subject's outcome before a sifted rest: its value kept in front of the rest's when decided, else its
||| refusals gathered before the rest's.
export
siftCons : Outcome b -> Sifted (List b, s) -> Sifted (List b, s)
siftCons (Done x) (MkSifted g (xs, s)) = MkSifted g (x :: xs, s)
siftCons o (MkSifted g v) = MkSifted (gathered o <+> g) v
