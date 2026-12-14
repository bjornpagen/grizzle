module Grizzle.Logical.Write

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- The logical IR of an update program (a write, or a load: one lowering). A program is a set of changes the builder
-- puts in strata (statement order), each change a typed operation of one relation fed by one input relation; guards
-- are relations under the input row (non-empty: the row passes); read-backs are nested plans over the state after
-- every change. Every change's input and guards read the state before the call; the strata order only the statements.

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

||| A predicate over one row of heading `checked`, its index: a relation evaluated under that row (correlation row 0),
||| which holds for the row exactly when it is non-empty. Scalar conditions are its selection; conditions over other
||| relations are its atoms and dependent joins (semijoins, antijoins), and claims are its terms. The one form of a guard,
||| a policy's rows and an access proof's predicate; a predicate over one heading cannot stand where another's row is
||| checked.
public export
record RowPred (checked : Heading) where
  constructor MkRowPred
  predHeading : Heading
  predBody : Rel [] [checked] predHeading

||| Every catalogue relation a row predicate reads.
export
rowPredRelations : RowPred h -> List QualName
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
data Assignment : List Heading -> List Attribute -> Type where
  AssignNil : Assignment ctx []
  AssignFrom : Expr ctx (attributeTy f) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignFilled : Assignment ctx fs -> Assignment ctx (f :: fs)
  ||| A stamp the database fills from its clock's head, its typed source carried intact (its StampFill), so planning and migration read where the value comes from, never a generic fill.
  AssignStamped : StampFill -> Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignChecked : Expr ctx (attributeTy f) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  ||| The writing transaction's time, a stored column the database fills (never the caller): its type is a timestamp.
  AssignNow : (0 isTime : attributeTy f = TyTimestamp) -> Assignment ctx fs -> Assignment ctx (f :: fs)
  AssignKept : Assignment ctx fs -> Assignment ctx (f :: fs)

||| The attribute names an assignment writes from the input.
export
assignedNames : (fs : List Attribute) -> Assignment ctx fs -> List AttrName
assignedNames [] AssignNil = []
assignedNames (f :: fs) (AssignFrom _ rest) = attributeName f :: assignedNames fs rest
assignedNames (_ :: fs) (AssignFilled rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignStamped _ rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignChecked _ rest) = assignedNames fs rest
assignedNames (_ :: fs) (AssignNow _ rest) = assignedNames fs rest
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
  guards : List (RowPred inputHeading)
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
  readName : UserName
  readTy : OutTy
  readPlan : NestedPlan [] [] readTy

||| Whether the program is one call of a write function, or COPY into its rows parameters' tables then one call.
public export
data ProgramMode : Type where
  CallMode : ProgramMode
  LoadMode : ProgramMode

||| A scalar parameter, or a rows parameter (a load's COPY target).
public export
data ParamSpec : Type where
  ScalarParam : (name : String) -> ScalarTy -> ParamSpec
  RowsParam : (name : String) -> Heading -> ParamSpec

||| An update program's logical IR.
public export
record WriteIR where
  constructor MkWriteIR
  path : DeclPath
  ||| The program's node in the description it was built from (refusals of later passes point there).
  at : JsonPath
  mode : ProgramMode
  params : List ParamSpec
  strata : List Stratum
  readBacks : List ReadBack
  ||| Its gates: predicates over the caller's claims and literals, read before any statement (a row, a column or a
  ||| relation is no term of the empty context they are typed in, so a gate cannot read one). A call failing any is
  ||| refused NotPermitted before its lock is taken.
  gates : List (Expr [] TyBool)

export
writeChanges : WriteIR -> List Change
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
  InsertOrSelectSite : QualName -> (conflictKey : List AttrName) -> WriteSite
  PutSite : QualName -> (conflictKey : List AttrName) -> (setCols : List AttrName) -> WriteSite
  UpdateSite : QualName -> (setCols : List AttrName) -> CountUse -> WriteSite
  DeleteSite : QualName -> CountUse -> WriteSite

-- The primary key's attribute names, in the key's order (one pass over the heading, then the key's positions).
keyNames : (h : Heading) -> RelRef h -> List AttrName
keyNames h ref = case relRefKeys ref of
  MkNonEmpty pk _ => namesAt (neToList pk)
  where
    byPos : TotalMap Nat AttrName
    byPos = mapFromList (zip [0 .. length (attributes h)] (map attributeName (attributes h)))
    namesAt : List Nat -> List AttrName
    namesAt [] = []
    namesAt (p :: ps) = case lookupMap p byPos of
      Found n => n :: namesAt ps
      Missing => namesAt ps

-- The attributes a change writes: every non-key attribute it does not keep (from the input, or filled by the
-- database), in one pass over the heading with the key's positions as a set.
setNames : (fs : List Attribute) -> Assignment ctx fs -> List Nat -> List AttrName
setNames fs asg key = go Z fs asg
  where
    keySet : TotalMap Nat ()
    keySet = mapFromList (map (\k => (k, ())) key)
    go : Nat -> (gs : List Attribute) -> Assignment ctx gs -> List AttrName
    go _ [] AssignNil = []
    go i (f :: gs) (AssignFrom _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignFilled rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignStamped _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignChecked _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignNow _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (_ :: gs) (AssignKept rest) = go (S i) gs rest

primaryPositions : RelRef h -> List Nat
primaryPositions ref = case relRefKeys ref of
  MkNonEmpty pk _ => neToList pk

||| The site of one change. A program states no count it returns (Desc has none), so every count is unused.
export
siteOf : Change -> WriteSite
siteOf (MkChange op th tref _ _ _ asg) = case op of
  InsertOp RefuseConflict => InsertSite (relRefName tref)
  InsertOp FirstWriterWins => InsertOrSelectSite (relRefName tref) (keyNames th tref)
  PutOp => PutSite (relRefName tref) (keyNames th tref) (setNames (attributes th) asg (primaryPositions tref))
  UpdateOp => UpdateSite (relRefName tref) (setNames (attributes th) asg (primaryPositions tref)) CountUnused
  DeleteOp => DeleteSite (relRefName tref) CountUnused
  DeleteUnderOp => DeleteSite (relRefName tref) CountUnused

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
           :: map (\g => MkSomeRel [] [inputHeading c] (predHeading g) (predBody g)) (guards c)
