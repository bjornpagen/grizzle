module Grizzle.Logical.Write

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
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

||| Everything a row predicate reads (its catalogue relations and imports).
export
rowPredRelations : RowPred -> List ReadTarget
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

||| One statement of a write, in statement order: a stratum runs after every stratum before it (parents inserted before
||| the rows that include them, children deleted before their parents), the order Logical.Build computes from the
||| inclusion dependencies.
public export
data Stratum : Type where
  ||| One change, its statement alone.
  Single : Change -> Stratum
  ||| Two or more changes whose relations include one another, directly or through each other (one strongly connected
  ||| component of the inclusions among a program's inserts and puts, or among its deletes: two foreign keys each way,
  ||| or a longer cycle). They are one statement, one data-modifying CTE each, so PostgreSQL's referential checks, which
  ||| run at the statement's end, see every side; as separate statements each would be refused for lacking the other.
  CoWrite : Change -> Change -> List Change -> Stratum

export
stratumChanges : Stratum -> List Change
stratumChanges (Single c) = [c]
stratumChanges (CoWrite c d cs) = c :: d :: cs

||| A read-back: a named nested result over the state after every change.
public export
record ReadBack where
  constructor MkReadBack
  readName : String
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

||| One change as the access and maintenance analyses read it: the relation, its primary key (the attributes an insert
||| conflicts on, and an update, a put or a delete locates its row by), and the attributes it writes. `setCols` is
||| every attribute the change does not keep, except a key attribute taken from the input (which locates the row and is
||| not written): a key attribute the database fills (the transaction's time, a computed attribute, a position) is
||| written, so it is in `setCols` as well as in `key`.
public export
data WriteSite : Type where
  InsertSite : QualName -> (key : NonEmpty String) -> WriteSite
  InsertOrSelectSite : QualName -> (key : NonEmpty String) -> WriteSite
  PutSite : QualName -> (key : NonEmpty String) -> (setCols : List String) -> WriteSite
  UpdateSite : QualName -> (key : NonEmpty String) -> (setCols : List String) -> CountUse -> WriteSite
  DeleteSite : QualName -> (key : NonEmpty String) -> CountUse -> WriteSite

ice : String -> Outcome a
ice m = Internal (MkIce ("Logical.Write: " ++ m))

-- The primary key's attribute names, in the key's order (one pass over the heading, then the key's positions). A
-- position outside the heading is the builder's bug, never a name dropped from the key.
keyNames : (h : Heading) -> RelRef h -> Outcome (NonEmpty String)
keyNames h ref = case relRefKeys ref of
  MkNonEmpty (MkNonEmpty p ps) _ => andThen (nameAt p) (\n => mapOutcome (MkNonEmpty n) (gatherAll nameAt ps))
  where
    byPos : TotalMap Nat String
    byPos = mapFromList (zip [0 .. length (attributes h)] (map attributeName (attributes h)))
    nameAt : Nat -> Outcome String
    nameAt p = case lookupMap p byPos of
      Found n => Done n
      Missing => ice ("a key position " ++ show p ++ " outside the heading of " ++ (relation h).name)

-- The attributes a change writes: every attribute it does not keep, but a primary-key attribute taken from the input
-- (it locates the row), in one pass over the heading with the key's positions as a set.
setNames : (fs : List Attribute) -> Assignment ctx fs -> List Nat -> List String
setNames fs asg key = go Z fs asg
  where
    keySet : TotalMap Nat ()
    keySet = mapFromList (map (\k => (k, ())) key)
    go : Nat -> (gs : List Attribute) -> Assignment ctx gs -> List String
    go _ [] AssignNil = []
    go i (f :: gs) (AssignFrom _ rest) = if memberMap i keySet then go (S i) gs rest else attributeName f :: go (S i) gs rest
    go i (f :: gs) (AssignFilled rest) = attributeName f :: go (S i) gs rest
    go i (_ :: gs) (AssignKept rest) = go (S i) gs rest

primaryPositions : RelRef h -> List Nat
primaryPositions ref = case relRefKeys ref of
  MkNonEmpty pk _ => neToList pk

||| The site of one change. A program states no count it returns (the schema description has none), so every count
||| is unused.
export
siteOf : Change -> Outcome WriteSite
siteOf (MkChange op th tref _ _ _ asg) = mapOutcome site (keyNames th tref)
  where
    set : List String
    set = setNames (attributes th) asg (primaryPositions tref)
    site : NonEmpty String -> WriteSite
    site key = case op of
      InsertOp RefuseConflict => InsertSite (relRefName tref) key
      InsertOp FirstWriterWins => InsertOrSelectSite (relRefName tref) key
      PutOp => PutSite (relRefName tref) key set
      UpdateOp => UpdateSite (relRefName tref) key set CountUnused
      DeleteOp => DeleteSite (relRefName tref) key CountUnused

export
writeSites : WriteIR -> Outcome (List WriteSite)
writeSites w = gatherAll siteOf (writeChanges w)

||| The relations a program reads before its changes: each change's input and guards.
export
writeReads : WriteIR -> List SomeRel
writeReads w = concatMap reads (writeChanges w)
  where
    reads : Change -> List SomeRel
    reads c = MkSomeRel [] [] (inputHeading c) (input c)
           :: map (\g => MkSomeRel [] [checked g] (predHeading g) (predBody g)) (guards c)
