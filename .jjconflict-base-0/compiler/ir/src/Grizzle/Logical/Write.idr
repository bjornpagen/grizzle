module Grizzle.Logical.Write

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- The logical IR of an update program (a write, or a load: one lowering). A program is a set of changes the builder
-- puts in strata (statement order), each change a typed operation of one relation fed by one input relation; guards
-- are relations under the input row (non-empty: the row passes); read-backs are nested plans over the state after
-- every change. Every change's input and guards read the state before the call; the strata order only the statements.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Scan
import public Grizzle.Logical.Arm

%default total

-- The logical IR of an update program (a write, or a load: one lowering). A program is its strata in order, each a set
-- of changes the builder puts in statement order, each change a typed operation of one relation fed by one input
-- relation; guards are relations under the input row (non-empty: the row passes); read-backs are nested plans over the
-- state after the last stratum. A stratum's changes' inputs and guards read the state the strata before it left (the
-- state before the call, for the first), never a write of their own stratum.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A predicate over one row of heading `checked`: a relation evaluated under that row (correlation row 0), which holds
||| for the row exactly when it is non-empty. Scalar conditions are its selection; conditions over other relations are
||| its atoms and dependent joins (semijoins, antijoins), and claims are its terms. The one form of a guard, a policy's
||| rows and an access proof's predicate.
public export
record RowPred where
  constructor MkRowPred
  checked : Heading
  predHeading : Heading
  predBody : Rel [] [checked] predHeading

||| Every catalogue relation a row predicate reads.
export
rowPredRelations : RowPred -> List QualName
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A predicate over one row of heading `checked`, its index: a relation evaluated under that row (correlation row 0),
||| which holds for the row exactly when it is non-empty. Scalar conditions are its selection; conditions over other
||| relations are its atoms and dependent joins (semijoins, antijoins), and claims are its terms. The one form of a guard,
||| a policy's rows and an access proof's predicate; a predicate over one heading cannot stand where another's row is
||| checked.
public export
record RowPred (checked : (Heading r)) where
  constructor MkRowPred
  predHeading : (Heading r)
  predBody : Rel {r} [] [checked] predHeading

||| Every catalogue relation a row predicate reads.
export
rowPredRelations : RowPred {r} h -> List QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowPredRelations p = relationsRead (predBody p)

------------------------------------------------------------------------------------------------------------------------
-- Changes
------------------------------------------------------------------------------------------------------------------------

||| What an insert does with a row whose key the relation already holds.
public export
data OnKeyConflict : Type where
  ||| The call is refused (a key violation).
  RefuseConflict : OnKeyConflict
  ||| The stored row stands and is the one read back (a first-writer-wins key).
  FirstWriterWins : OnKeyConflict

||| The four operations. `Put` inserts a row or replaces the stored row of its key.
public export
data ChangeOp : Type where
  InsertOp : OnKeyConflict -> ChangeOp
  PutOp : ChangeOp
  UpdateOp : ChangeOp
  DeleteOp : ChangeOp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| How each attribute of the changed relation is written from the input row (row 0): from a term over it, filled by
||| the database (transaction time, a computed attribute, a position), or kept as stored (an update's unset
||| attributes; a delete keeps every attribute but its key, which locates the row).
public export
data Assignment : List Heading -> List Attribute -> Type where
  AssignNil : Assignment ctx []
  AssignFrom : Expr ctx (attributeTy f) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignFilled : Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignKept : Assignment ctx fs -> Assignment ctx (f :: fs)

||| The attribute names an assignment writes from the input.
export
assignedNames : (fs : List Attribute) -> Assignment ctx fs -> List String
assignedNames [] AssignNil = []
assignedNames (f :: fs) (AssignFrom _ rest) = attributeName f :: assignedNames fs rest
assignedNames (_ :: fs) (AssignFilled rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignKept rest) = assignedNames fs rest

||| One change: an operation on one relation, its input relation (each row one operation), the guards every input
||| row must pass (else the call is refused), and the assignment of the relation's attributes from the input row.
public export
record Change where
  constructor MkChange
  op : ChangeOp
  targetHeading : Heading
  target : RelRef targetHeading
  inputHeading : Heading
  input : Rel [] [] inputHeading
  guards : List RowPred
  assignment : Assignment [inputHeading] (attributes targetHeading)

||| Changes in statement order: each stratum's changes touch distinct relations and may run in any order among
||| themselves; a stratum runs after every stratum before it (parents inserted before the rows that include them,
||| children deleted before their parents), the order Logical.Build computes from the inclusion dependencies.
public export
record Stratum where
  constructor MkStratum
  firstChange : Change
  laterChanges : List Change

export
stratumChanges : Stratum -> List Change
stratumChanges (MkStratum c cs) = c :: cs

||| A read-back: a named nested result over the state after every change.
public export
record ReadBack where
  constructor MkReadBack
  readName : String
  readTy : OutTy
  readPlan : NestedPlan [] [] readTy
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A delete of every row whose key leads with the input row (its attributes a proper lead of the key): every row
  ||| under one key of a lock group, as an erasable group's erase program deletes its members.
  DeleteUnderOp : ChangeOp

||| A stamp's clock, by name: a lock group's (every stamped column of its relations), or an own stamp's child (its
||| relation and column).
public export
data ClockName : Type where
  GroupClockName : (group : QualName) -> ClockName
  ChildClockName : (relation : QualName) -> (clock : String) -> ClockName

||| A clock as the installation names its head table and stamp function: a lock group's by its layer and name, an own
||| stamp's by its relation's layer and name and its column. Every name here is an author's the catalogue admitted.
export
clockKeyOf : ClockName -> Lookup ClockKey
clockKeyOf (GroupClockName g) = case (userName (schemaText g.schema), userName g.name) of
  (IsUserName l, IsUserName n) => Found (GroupClockKey l n)
  _ => Missing
clockKeyOf (ChildClockName r c) = case (userName (schemaText r.schema), userName r.name, userName c) of
  (IsUserName l, IsUserName n, IsUserName cn) => Found (ColumnClockKey l n cn)
  _ => Missing

||| Where a stamp takes its value (Check.Schema.Stamp.stampFillOf): its clock's one head, at the value the row's `key`
||| columns hold (the clock key, in its order). One call takes one stamp per clock and key, greatest(the database clock
||| in microseconds, head + 1), and every statement of the call that stamps there reuses it.
public export
record StampFill where
  constructor MkStampFill
  clock : ClockName
  key : NonEmpty String

||| How each attribute of the changed relation is written from the input row (row 0): from a term over it, filled by
||| the database (transaction time, a computed attribute, a position), a computed attribute the database fills whose
||| value the input also gives (the write checks the given value equal to the computed one and stores the computed
||| one, never the given), or kept as stored (an update's unset attributes; a delete keeps every attribute but its key,
||| which locates the row).
public export
data Assignment : List (Heading r) -> List (Attribute r) -> Type where
  AssignNil : Assignment {r} ctx []
  AssignFrom : Expr {r} ctx (attributeTy f) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignFilled : Assignment {r} ctx fs -> Assignment ctx (f :: fs)
  ||| A stamp the database fills from its clock's head, its typed source carried intact (its StampFill), so planning and migration read where the value comes from, never a generic fill.
  AssignStamped : StampFill -> Assignment {r} ctx fs -> Assignment ctx (f :: fs)
  AssignChecked : Expr {r} ctx (attributeTy f) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  ||| The writing transaction's time, a stored column the database fills (never the caller): its type is a timestamp.
  AssignNow : (0 isTime : attributeTy f = TyTimestamp) -> Assignment {r} ctx fs -> Assignment ctx (f :: fs)
  AssignKept : Assignment {r} ctx fs -> Assignment ctx (f :: fs)

||| The attribute names an assignment writes from the input.
export
assignedNames : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List AttrName
assignedNames [] AssignNil = []
assignedNames (f :: fs) (AssignFrom _ rest) = attributeName f :: assignedNames fs rest
assignedNames (_ :: fs) (AssignFilled rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignStamped _ rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignChecked _ rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignNow _ rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignKept rest) = assignedNames fs rest

||| One change: an operation on one relation, its input relation (each row one operation) over the program's lets `ls`
||| (their headings, the latest first: its relation environment), the guards every input row must pass (else the call
||| is refused), and the assignment of the relation's attributes from the input row.
public export
record Change (0 r : Roster) (0 ls : List (Heading r)) where
  constructor MkChange
  op : ChangeOp
  targetHeading : (Heading r)
  target : RelRef {r} targetHeading
  inputHeading : (Heading r)
  input : Rel {r} ls [] inputHeading
  guards : List (RowPred {r} inputHeading)
  assignment : Assignment {r} [inputHeading] (attributes targetHeading)

||| One stratum of an update program: a transition from the state the strata before it left. Its changes touch
||| distinct relations and read that state, never one another's writes; they are in statement order (parents inserted
||| before the rows that include them, children deleted before their parents, Check.Program's orderChanges). A later
||| stratum reads what every earlier one wrote.
public export
record Stratum (0 r : Roster) (0 ls : List (Heading r)) where
  constructor MkStratum
  firstChange : (Change r ls)
  laterChanges : List (Change r ls)

||| A change under more lets (a stratum's change read under the lets of the strata after it, which it never reads).
export
weakenChange : Thin ls ls' -> Change r ls -> Change r ls'
weakenChange t (MkChange op th tref ih input gs asg) = MkChange op th tref ih (thinLets t input) gs asg

export
stratumChanges : (Stratum r ls) -> List (Change r ls)
stratumChanges (MkStratum c cs) = c :: cs

||| A read-back: a named nested result over the state after every change and the program's lets (`ls`, each its value
||| at its stratum's start, which the write function keeps for the read-backs that read it).
public export
record ReadBack (0 r : Roster) (0 ls : List (Heading r)) where
  constructor MkReadBack
  readName : UserName
  readTy : (OutTy r)
  readPlan : NestedPlan {r} ls [] readTy

||| An update program's lets, in order, each a relation over the lets before it, evaluated once at its stratum's start
||| (Lower: one split read filling its columns' locals, which every statement reading it reads): `ls` their headings,
||| the latest first, the relation environment every change of the program is typed in, so a change reads a let only
||| through an `AtomLet` whose erased proof places it there, at its own heading.
public export
data Lets : (0 r : Roster) -> List (Heading r) -> Type where
  NoLets : Lets r []
  ||| The lets before it, then one more: the stratum it is evaluated at the start of, its node in the description, its
  ||| heading and its body over them.
  LetThen : {ls : List (Heading r)} -> Lets r ls -> (stratum : Nat) -> (at : JsonPath) -> (h : Heading r) -> Rel {r} ls [] h -> Lets r (h :: ls)

||| A let's body with the lets before it, whatever their headings.
public export
record SomeLet (0 r : Roster) where
  constructor MkSomeLet
  letStratum : Nat
  letAt : JsonPath
  before : List (Heading r)
  letHeading : Heading r
  letBody : Rel {r} before [] letHeading

||| The lets, the first first (the order they are evaluated in, and their place among a write's split reads).
export
letsInOrder : Lets r ls -> List (SomeLet r)
letsInOrder NoLets = []
letsInOrder (LetThen {ls} rest k at h body) = letsInOrder rest ++ [MkSomeLet k at ls h body]

||| How many lets there are: the length of their environment.
export
letCount : Lets r ls -> Nat
letCount NoLets = 0
letCount (LetThen rest _ _ _ _) = S (letCount rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether the program is one call of a write function, or COPY into its rows parameters' tables then one call.
public export
data ProgramMode : Type where
  CallMode : ProgramMode
  LoadMode : ProgramMode

||| A scalar parameter, or a rows parameter (a load's COPY target).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ParamSpec : Type where
  ScalarParam : (name : String) -> ScalarTy -> ParamSpec
  RowsParam : (name : String) -> Heading -> ParamSpec

||| An update program's logical IR.
public export
record WriteIR where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data ParamSpec : (0 r : Roster) -> Type where
  ScalarParam : (name : String) -> (ScalarTy r) -> (ParamSpec r)
  RowsParam : (name : String) -> (Heading r) -> (ParamSpec r)

||| An aggregation of no grouping term: one row over any input.
public export
data Keyless : Grouping {r} ctx fs -> Type where
  KeylessNil : Keyless GroupNil
  KeylessAgg : Keyless rest -> Keyless (GroupAgg fn e t rest)

||| Proof that a term yields exactly one row in every state: a constant row (a rule of no atom and no condition), an
||| aggregate of no grouping, or either under a let or an order of no limit.
public export
data YieldsOne : Rel {r} renv cenv h -> Type where
  OneConstantRow : YieldsOne (Join hd AtomsNil [] p k m)
  OneUngrouped : (0 _ : Keyless g) -> YieldsOne (GroupBy hd input g m)
  OneUnderLet : (0 _ : YieldsOne body) -> YieldsOne (Let bound body m)
  OneUnderOrder : (0 _ : YieldsOne input) -> YieldsOne (OrderLimit input (ExactOrder o Unlimited) m)

||| Whether a term yields exactly one row in every state.
public export
data OneDecision : Rel {r} renv cenv h -> Type where
  YieldsOneRow : (0 _ : YieldsOne t) -> OneDecision t
  MayYieldNone : OneDecision t

export
keyless : (g : Grouping {r} ctx fs) -> Lookup (Keyless g)
keyless GroupNil = Found KeylessNil
keyless (GroupKey _ _) = Missing
keyless (GroupAgg _ _ _ rest) = mapLookup KeylessAgg (keyless rest)

export
yieldsOne : (t : Rel {r} renv cenv h) -> OneDecision t
yieldsOne (Join _ AtomsNil [] _ _ _) = YieldsOneRow OneConstantRow
yieldsOne (GroupBy _ _ g _) = case keyless g of
  Found k => YieldsOneRow (OneUngrouped k)
  Missing => MayYieldNone
yieldsOne (Let _ body _) = case yieldsOne body of
  YieldsOneRow p => YieldsOneRow (OneUnderLet p)
  MayYieldNone => MayYieldNone
yieldsOne (OrderLimit input (ExactOrder _ Unlimited) _) = case yieldsOne input of
  YieldsOneRow p => YieldsOneRow (OneUnderOrder p)
  MayYieldNone => MayYieldNone
yieldsOne _ = MayYieldNone

||| One arm of an update program's outcome: its name and its body, a flat read of the call's final state of at most one
||| row (Plan.Catalogue proves the bound by keys where it plans the arm).
public export
record OutcomeArm (0 r : Roster) (0 w : Writer) where
  constructor MkOutcomeArm
  arm : ArmTag w
  armHead : Heading r
  armRel : Rel {r} [] [] armHead

||| What an update program answers: its commit and read-backs; or the first of its arms whose body yields a row in the
||| call's final state, the last arm yielding one in every state, so some arm always answers.
public export
data WriteAnswer : (0 r : Roster) -> (0 w : Writer) -> Type where
  AnswersCommit : WriteAnswer r w
  AnswersArms : (arms : List (OutcomeArm r w)) -> (lastArm : OutcomeArm r w) -> (0 oneRow : YieldsOne lastArm.armRel) -> WriteAnswer r w

||| Every arm of an answer, in order (none for a committed one).
export
answerArms : WriteAnswer r w -> List (OutcomeArm r w)
answerArms AnswersCommit = []
answerArms (AnswersArms as l _) = as ++ [l]

||| A conflict an update program answers as one of its outcomes: its arm, the key or inclusion that is met, and the
||| changes (by their place in the program's change order) that can meet it, at least one. Built only by Check.Program,
||| which refuses a constraint named twice, one no change can meet, and an arm answering two constraints one change can
||| meet alike, so an arm always says which constraint was met.
public export
record ExpectedConflict (0 r : Roster) (0 w : Writer) where
  constructor MkExpectedConflict
  arm : ArmTag w
  constraint : Slot r KConstraint
  sites : NonEmpty Nat

||| An update program's logical IR.
public export
record WriteIR (0 r : Roster) where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  constructor MkWriteIR
  path : DeclPath
  ||| The program's node in the description it was built from (refusals of later passes point there).
  at : JsonPath
  mode : ProgramMode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  params : List ParamSpec
  strata : List Stratum
  readBacks : List ReadBack

export
writeChanges : WriteIR -> List Change
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  params : List (ParamSpec r)
  ||| Its lets' headings, the latest first: the relation environment of every change.
  letEnv : List (Heading r)
  lets : Lets r letEnv
  strata : List (Stratum r letEnv)
  readBacks : List (ReadBack r letEnv)
  ||| Its gates: predicates over the caller's claims and literals, read before any statement (a row, a column or a
  ||| relation is no term of the empty context they are typed in, so a gate cannot read one). A call failing any is
  ||| refused NotPermitted before its lock is taken.
  gates : List (Expr {r} [] TyBool)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| The relations the program declares it reads whole (Logical.Scan).
  scans : DeclaredScans
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The conflicts it answers as outcomes, never as refusals (every other conflict it can meet stays a refusal of its
  ||| own, its constraint named): each arm with the key or inclusion it answers and the changes that can meet it.
  ||| Who wrote it: what names its arms.
  writer : Writer
  expected : List (ExpectedConflict r writer)
  ||| What a call answers beside a met expected conflict: its commit and read-backs, or its outcome arms.
  outcome : WriteAnswer r writer

export
writeChanges : (w : WriteIR r) -> List (Change r w.letEnv)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
writeChanges w = concatMap stratumChanges (strata w)

------------------------------------------------------------------------------------------------------------------------
-- Sites: what each change does to its relation
------------------------------------------------------------------------------------------------------------------------

||| Whether a program returns how many rows a change touched.
public export
data CountUse : Type where
  CountReturned : CountUse
  CountUnused : CountUse

||| One change as the access and maintenance analyses read it: the relation, the key it conflicts on, the attributes it
||| sets.
public export
data WriteSite : Type where
  InsertSite : QualName -> WriteSite
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  InsertOrSelectSite : QualName -> (conflictKey : List String) -> WriteSite
  PutSite : QualName -> (conflictKey : List String) -> (setCols : List String) -> WriteSite
  UpdateSite : QualName -> (setCols : List String) -> CountUse -> WriteSite
  DeleteSite : QualName -> CountUse -> WriteSite

-- The primary key's attribute names, in the key's order (one pass over the heading, then the key's positions).
keyNames : (h : Heading) -> RelRef h -> List String
keyNames h ref = case relRefKeys ref of
  MkNonEmpty pk _ => namesAt (neToList pk)
  where
    byPos : TotalMap Nat String
    byPos = mapFromList (zip [0 .. length (attributes h)] (map attributeName (attributes h)))
    namesAt : List Nat -> List String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  InsertOrSelectSite : QualName -> (conflictKey : List AttrName) -> WriteSite
  PutSite : QualName -> (conflictKey : List AttrName) -> (setCols : List AttrName) -> WriteSite
  UpdateSite : QualName -> (setCols : List AttrName) -> CountUse -> WriteSite
  DeleteSite : QualName -> CountUse -> WriteSite

-- The primary key's attribute names, in the key's order (one pass over the heading, then the key's positions).
keyNames : (h : (Heading r)) -> RelRef {r} h -> List AttrName
keyNames h ref = case relRefKeys ref of
  MkNonEmpty pk _ => namesAt (neToList pk)
  where
    byPos : TotalMap Nat AttrName
    byPos = mapFromList (zip [0 .. length (attributes h)] (map attributeName (attributes h)))
    namesAt : List Nat -> List AttrName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    namesAt [] = []
    namesAt (p :: ps) = case lookupMap p byPos of
      Found n => n :: namesAt ps
      Missing => namesAt ps

-- The attributes a change writes: every non-key attribute it does not keep (from the input, or filled by the
-- database), in one pass over the heading with the key's positions as a set.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
setNames : (fs : List Attribute) -> Assignment ctx fs -> List Nat -> List String
=======
setNames : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List Nat -> List AttrName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
setNames : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List Nat -> List AttrName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
setNames : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List Nat -> List AttrName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
setNames : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List Nat -> List AttrName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
setNames fs asg key = go Z fs asg
  where
    keySet : TotalMap Nat ()
    keySet = mapFromList (map (\k => (k, ())) key)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go : Nat -> (gs : List Attribute) -> Assignment ctx gs -> List String
    go _ [] AssignNil = []
    go i (f :: gs) (AssignFrom _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignFilled rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (_ :: gs) (AssignKept rest) = go (S i) gs rest

primaryPositions : RelRef h -> List Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go : Nat -> (gs : List (Attribute r)) -> Assignment {r} ctx gs -> List AttrName
    go _ [] AssignNil = []
    go i (f :: gs) (AssignFrom _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignFilled rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignStamped _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignChecked _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignNow _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (_ :: gs) (AssignKept rest) = go (S i) gs rest

primaryPositions : RelRef {r} h -> List Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
primaryPositions ref = case relRefKeys ref of
  MkNonEmpty pk _ => neToList pk

||| The site of one change. A program states no count it returns (Desc has none), so every count is unused.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
siteOf : Change -> WriteSite
=======
siteOf : (Change r ls) -> WriteSite
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
siteOf : (Change r ls) -> WriteSite
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
siteOf : (Change r ls) -> WriteSite
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
siteOf : (Change r ls) -> WriteSite
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
siteOf (MkChange op th tref _ _ _ asg) = case op of
  InsertOp RefuseConflict => InsertSite (relRefName tref)
  InsertOp FirstWriterWins => InsertOrSelectSite (relRefName tref) (keyNames th tref)
  PutOp => PutSite (relRefName tref) (keyNames th tref) (setNames (attributes th) asg (primaryPositions tref))
  UpdateOp => UpdateSite (relRefName tref) (setNames (attributes th) asg (primaryPositions tref)) CountUnused
  DeleteOp => DeleteSite (relRefName tref) CountUnused
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

export
writeSites : WriteIR -> List WriteSite
writeSites w = map siteOf (writeChanges w)

||| The relations a program reads before its changes: each change's input and guards.
export
writeReads : WriteIR -> List SomeRel
writeReads w = concatMap reads (writeChanges w)
  where
    reads : Change -> List SomeRel
    reads c = MkSomeRel [] [] (inputHeading c) (input c)
           :: map (\g => MkSomeRel [] [checked g] (predHeading g) (predBody g)) (guards c)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DeleteUnderOp => DeleteSite (relRefName tref) CountUnused

export
writeSites : (WriteIR r) -> List WriteSite
writeSites w = map siteOf (writeChanges w)

||| The relations a program reads before its changes: each let's body, then each change's input and guards.
export
writeReads : (WriteIR r) -> List (SomeRel r)
writeReads w = map (\l => MkSomeRel l.before [] l.letHeading l.letBody) (letsInOrder w.lets) ++ concatMap reads (writeChanges w)
  where
    reads : (Change r w.letEnv) -> List (SomeRel r)
    reads c = MkSomeRel w.letEnv [] (inputHeading c) (input c)
           :: map (\g => MkSomeRel [] [inputHeading c] (predHeading g) (predBody g)) (guards c)

||| The relations whose added tuples the program reads (`added R`: in a read-back, or in a later stratum's change's
||| input or guard), each once, in the order of the changes that insert into them: each such change's statement returns
||| its rows into the write function's arrays.
export
writeAdded : (WriteIR r) -> List QualName
writeAdded w =
  let read = concatMap (\b => nestedAdded (readPlan b)) (readBacks w)
             ++ concatMap (\c => relAdded (input c) ++ concatMap (\g => relAdded (predBody g)) (guards c)) (writeChanges w) in
  filter (\q => elem q read) (map (\c => relRefName (target c)) (writeChanges w))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
