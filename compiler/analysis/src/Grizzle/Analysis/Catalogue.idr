||| The catalogue: every program of an installation as its statements and accesses, and every constraint as the
||| atoms of its violation query, in the vocabulary the concurrency proof reads.
|||
||| Architecture section 2.14. A program's statements are its accesses in the statement types of Vandevoort,
||| Ketsman, Koch and Neven ("Detecting Robustness against MVRC for Transaction Programs with Predicate Reads",
||| EDBT 2023, Figure 5), each with its attribute sets and the lock groups whose key its parameters bind. The
||| catalogue is closed: nothing else runs against the installation's relations (only grizzle writes).
module Grizzle.Analysis.Catalogue

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json

%default total

-- ===========================================================================================================
-- Attribute sets
-- ===========================================================================================================

||| A set of a relation's attributes, by their ordinals in its heading. Inserts and deletes touch every
||| attribute (`allAttrs`, EDBT 2023: "Attr(o) = Attr(R)" for an insert or a delete).
export
data Attrs : Type where
  AllAttrs : Attrs
  SomeAttrs : (ascending : List Bits32) -> Attrs

insertAsc : Bits32 -> List Bits32 -> List Bits32
insertAsc x [] = [x]
insertAsc x (y :: ys) =
  if x < y then x :: y :: ys
  else if x == y then y :: ys
  else y :: insertAsc x ys

||| The attribute set of these ordinals, held ascending without repeats.
export
attrs : List Bits32 -> Attrs
attrs xs = SomeAttrs (foldr insertAsc [] xs)

export
allAttrs : Attrs
allAttrs = AllAttrs

export
noAttrs : Attrs
noAttrs = SomeAttrs []

export
attrsEmpty : Attrs -> Bool
attrsEmpty AllAttrs = False
attrsEmpty (SomeAttrs []) = True
attrsEmpty (SomeAttrs (_ :: _)) = False

meetAsc : List Bits32 -> List Bits32 -> Bool
meetAsc [] _ = False
meetAsc (_ :: _) [] = False
meetAsc (x :: xs) (y :: ys) =
  if x == y then True
  else if x < y then meetAsc xs (y :: ys)
  else meetAsc (x :: xs) ys

||| Whether two attribute sets share an attribute.
export
attrsMeet : Attrs -> Attrs -> Bool
attrsMeet AllAttrs b = not (attrsEmpty b)
attrsMeet a AllAttrs = not (attrsEmpty a)
attrsMeet (SomeAttrs xs) (SomeAttrs ys) = meetAsc xs ys

export
Eq Attrs where
  AllAttrs == AllAttrs = True
  SomeAttrs xs == SomeAttrs ys = xs == ys
  _ == _ = False

-- ===========================================================================================================
-- Relations, lock groups and their keys
-- ===========================================================================================================

||| A relation of the installation, base or derived, by its schema-qualified name.
public export
record RelRef where
  constructor MkRelRef
  relName : QualName

export
Eq RelRef where
  MkRelRef a == MkRelRef b = a == b

export
Ord RelRef where
  compare (MkRelRef a) (MkRelRef b) = compare a b

||| A constraint of the installation, by the identity the checker gives it.
public export
record ConstraintRef where
  constructor MkConstraintRef
  constraintId : String

export
Eq ConstraintRef where
  MkConstraintRef a == MkConstraintRef b = a == b

export
Ord ConstraintRef where
  compare (MkConstraintRef a) (MkConstraintRef b) = compare a b

||| A lock group taken at a key: a declared one (the rows under one key prefix, taken as one), or a constraint's
||| own key (one lock per key value of a key or an inclusion dependency whose atoms lie in several declared
||| groups: its writers and its probes meet at the value, not at a group).
public export
data GroupId : Type where
  Declared : (group : QualName) -> GroupId
  ConstraintKey : (constraint : ConstraintRef) -> GroupId

groupIdTag : GroupId -> Bits8
groupIdTag (Declared _) = 0
groupIdTag (ConstraintKey _) = 1

export
Eq GroupId where
  Declared a == Declared b = a == b
  ConstraintKey a == ConstraintKey b = a == b
  _ == _ = False

export
Ord GroupId where
  compare (Declared a) (Declared b) = compare a b
  compare (ConstraintKey a) (ConstraintKey b) = compare a b
  compare a b = compare (groupIdTag a) (groupIdTag b)

||| A lock group: one taken at a key, or a whole relation, whose lock has no key. Every access can be serialized
||| by its relation's whole-relation lock; a keyed group serializes only the accesses whose parameters bind its key.
public export
data LockGroupRef : Type where
  KeyedGroup : (group : GroupId) -> LockGroupRef
  WholeRelation : (rel : RelRef) -> LockGroupRef

lockGroupTag : LockGroupRef -> Bits8
lockGroupTag (KeyedGroup _) = 0
lockGroupTag (WholeRelation _) = 1

export
Eq LockGroupRef where
  KeyedGroup a == KeyedGroup b = a == b
  WholeRelation a == WholeRelation b = a == b
  _ == _ = False

||| Keyed groups first (declared ones, then constraints' keys), then whole relations, each by name: the lock
||| order's group order (`RankTable`).
export
Ord LockGroupRef where
  compare (KeyedGroup a) (KeyedGroup b) = compare a b
  compare (WholeRelation a) (WholeRelation b) = compare a b
  compare a b = compare (lockGroupTag a) (lockGroupTag b)

||| One column of a lock key: a parameter, a field of a batch parameter's rows (one key per row), a claim, a
||| constant, or a column a read statement of the function found (the function then takes its locks right after
||| that statement, every statement before being a read that locks nothing).
public export
data KeyTerm : Type where
  KeyParam : (param : String) -> KeyTerm
  KeyBatchField : (batch : String) -> (field : String) -> KeyTerm
  KeyClaim : (claim : String) -> KeyTerm
  ||| A constant: its key slot's type and its PostgreSQL input text (hashed through the type's send form, as a
  ||| run-time value of the slot is, so the constant and the value lock one id).
  KeyConst : (type : ScalarTy) -> (literal : String) -> KeyTerm
  KeyFromRead : (statement : Nat) -> (column : String) -> KeyTerm

keyTermTag : KeyTerm -> Bits8
keyTermTag (KeyParam _) = 0
keyTermTag (KeyBatchField _ _) = 1
keyTermTag (KeyClaim _) = 2
keyTermTag (KeyConst _ _) = 3
keyTermTag (KeyFromRead _ _) = 4

||| The statement a key needs read before its lock can be taken, if any (one past the last such statement).
export
keyNeedsRead : NonEmpty KeyTerm -> Nat
keyNeedsRead k = foldl (\acc, t => case t of { KeyFromRead s _ => max acc (S s); _ => acc }) 0 (neToList k)

export
Eq KeyTerm where
  KeyParam a == KeyParam b = a == b
  KeyBatchField a f == KeyBatchField b g = andB (a == b) (f == g)
  KeyClaim a == KeyClaim b = a == b
  KeyConst t a == KeyConst u b = andB (t == u) (a == b)
  KeyFromRead a c == KeyFromRead b d = andB (a == b) (c == d)
  _ == _ = False

export
Ord KeyTerm where
  compare (KeyParam a) (KeyParam b) = compare a b
  compare (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
  compare (KeyClaim a) (KeyClaim b) = compare a b
  compare (KeyConst t a) (KeyConst u b) = case compare (scalarTyKey t) (scalarTyKey u) of { EQ => compare a b; o => o }
  compare (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
  compare a b = compare (keyTermTag a) (keyTermTag b)

||| A keyed lock group whose whole key this access's rows hold at these terms (one per key column, in the group
||| key's order): every row the access touches lies in the group's instance at that key.
public export
record GroupBinding where
  constructor MkGroupBinding
  bindGroup : GroupId
  bindKey : NonEmpty KeyTerm

-- ===========================================================================================================
-- Accesses and statements (EDBT 2023, Figure 5, at grizzle's granularity)
-- ===========================================================================================================

||| The order in which a statement that locks several rows takes their row locks. A set-based statement locks
||| in key order only where its lowering orders it so; a predicate scan locks in scan order.
public export
data RowOrder : Type where
  OneRow : RowOrder
  KeyOrder : RowOrder
  ScanOrder : RowOrder

||| Which columns an update's new versions change, which fixes PostgreSQL's row lock mode: `FOR UPDATE` where a
||| key column (one a unique index or a foreign key reads) changes, `FOR NO KEY UPDATE` otherwise.
public export
data UpdateReach : Type where
  NonKeyColumns : UpdateReach
  KeyColumns : UpdateReach

||| Which unique indexes an insert enters: the relation's key alone (whose key leads with the relation's lock
||| group, so a conflict there is a conflict on a row of the group's instance), or a secondary unique key as well,
||| whose conflicts cross lock groups and whose index order need not be the key's.
public export
data UniqueSlots : Type where
  KeySlotOnly : UniqueSlots
  WithSecondaryUnique : UniqueSlots

||| An explicit locking read's PostgreSQL mode.
public export
data LockingRead : Type where
  ForKeyShare : LockingRead
  ForShare : LockingRead

||| One access of a statement to one relation, in EDBT 2023's statement types. A key-based access (`KeySel`,
||| `KeyUpd`, `KeyDel`, `KeyLock`) reads or writes exactly one existing row by its whole key, the call aborting
||| where the row is missing (EDBT 2023, section 5.4); an access that may find no row is a predicate access with
||| the key's attributes in its predicate set. A batch of keys is a key-based access too (it is the loop of one
||| key-based statement per row, unfolded).
public export
data AccessOp : Type where
  ||| A key lookup reading these attributes.
  KeySel : (read : Attrs) -> AccessOp
  ||| A predicate read: the attributes its predicate reads, and those it reads from the rows it finds.
  PredSel : (pred : Attrs) -> (read : Attrs) -> AccessOp
  ||| An insert: it writes every attribute and waits on a concurrent insert of the same key in any unique index
  ||| it enters. An upsert (`INSERT ... ON CONFLICT DO UPDATE`) is this and a `KeyUpd` in one statement.
  Ins : (rows : RowOrder) -> (slots : UniqueSlots) -> AccessOp
  ||| A key-based update reading and writing these attributes, the row read under its own lock.
  KeyUpd : (rows : RowOrder) -> (reach : UpdateReach) -> (read : Attrs) -> (write : Attrs) -> AccessOp
  ||| A predicate update.
  PredUpd : (rows : RowOrder) -> (reach : UpdateReach) -> (pred : Attrs) -> (read : Attrs) -> (write : Attrs)
         -> AccessOp
  ||| A key-based delete.
  KeyDel : (rows : RowOrder) -> AccessOp
  ||| A predicate delete.
  PredDel : (rows : RowOrder) -> (pred : Attrs) -> AccessOp
  ||| A key-based locking read (`SELECT ... FOR KEY SHARE | FOR SHARE`), read promotion in the sense of
  ||| Vandevoort et al. (PVLDB 2021): it holds its row until commit, so it orders itself against every
  ||| conflicting write as an update of the attributes it reads would.
  KeyLock : (rows : RowOrder) -> (mode : LockingRead) -> (read : Attrs) -> AccessOp
  ||| A predicate locking read: the rows a predicate finds, each locked as it is found (a foreign key's check of
  ||| a referenced row's delete takes `FOR KEY SHARE` on the referencing rows so).
  PredLock : (rows : RowOrder) -> (mode : LockingRead) -> (pred : Attrs) -> AccessOp

||| Whether an access writes or row-locks what it touches.
public export
opWrites : AccessOp -> Bool
opWrites (KeySel _) = False
opWrites (PredSel _ _) = False
opWrites (Ins _ _) = True
opWrites (KeyUpd _ _ _ _) = True
opWrites (PredUpd _ _ _ _ _) = True
opWrites (KeyDel _) = True
opWrites (PredDel _ _) = True
opWrites (KeyLock _ _ _) = True
opWrites (PredLock _ _ _) = True

||| Why an access reads: the program's own work, or a constraint check's read. A check read is either the key
||| probe of an inclusion dependency's referenced side (a `KeySel` of the referenced key's attributes alone: the
||| check fails where the row is missing) or another read of the violation query.
public export
data CheckRead : Type where
  ParentProbe : CheckRead
  ViolationRead : CheckRead

public export
data AccessOrigin : Type where
  ProgramAccess : AccessOrigin
  CheckAccess : (constraint : ConstraintRef) -> (read : CheckRead) -> AccessOrigin

||| One access: its relation, what it does there, the declared lock groups whose key its parameters bind, and
||| why it is there.
public export
record Access where
  constructor MkAccess
  rel : RelRef
  op : AccessOp
  binds : List GroupBinding
  origin : AccessOrigin

||| One SQL statement: every access it makes at its one snapshot (a join reads several relations at once), in
||| the order it takes their row locks (an insert's own row before the foreign-key check its trigger runs).
public export
record Statement where
  constructor MkStatement
  accesses : NonEmpty Access

||| Whether a statement writes or locks rows: then it may wait on a row lock, after which EvalPlanQual re-reads its
||| target rows at the commit it waited for while its other reads keep the statement's snapshot (RB-11-2), so an
||| edge into it and an edge out of it at this statement are ordered (`Grizzle.Analysis.Cycles.siteDanger`).
public export
statementWrites : Statement -> Bool
statementWrites (MkStatement (MkNonEmpty a as)) = any (\x => opWrites x.op) (a :: as)

||| A read's access: a key lookup or a predicate read. A read takes no lock and checks no constraint.
public export
data ReadOp : Type where
  KeyRead : (read : Attrs) -> ReadOp
  PredRead : (pred : Attrs) -> (read : Attrs) -> ReadOp

public export
record ReadAccess where
  constructor MkReadAccess
  readRel : RelRef
  readOp : ReadOp

readAccess : ReadAccess -> Access
readAccess (MkReadAccess r (KeyRead a)) = MkAccess r (KeySel a) [] ProgramAccess
readAccess (MkReadAccess r (PredRead p a)) = MkAccess r (PredSel p a) [] ProgramAccess

||| A program of the catalogue. A read (a query, a page, a live start) is one statement at one snapshot in a
||| READ ONLY transaction. A write function (a write, or a load's apply function) is its statements in order,
||| each with its own snapshot (READ COMMITTED inside a volatile PL/pgSQL function), the lock statement not among
||| them: the lock plan adds it before the first.
||| A Change's source query run as its own read statement before the function's other statements, its rows kept
||| for the Change: the read a lock key may draw its values from (`KeyFromRead n` names split read n). It locks
||| nothing by its type.
public export
record SplitRead where
  constructor MkSplitRead
  change : Nat
  splitAccesses : NonEmpty ReadAccess

public export
data ProgramBody : Type where
  SnapshotRead : (reads : NonEmpty ReadAccess) -> ProgramBody
  ||| A write function: its split reads (statements 0 to k - 1, in Change order), then its other statements.
  WriteBody : (splitReads : List SplitRead) -> (statements : NonEmpty Statement) -> ProgramBody

public export
record ProgramFacts where
  constructor MkProgramFacts
  path : DeclPath
  body : ProgramBody

||| A program's statements in order; a read's one statement is its reads.
public export
programStatements : ProgramFacts -> List Statement
programStatements p = case p.body of
  SnapshotRead (MkNonEmpty r rs) => [MkStatement (MkNonEmpty (readAccess r) (map readAccess rs))]
  WriteBody rs (MkNonEmpty s ss) =>
    map (\r => let MkNonEmpty a as = r.splitAccesses in MkStatement (MkNonEmpty (readAccess a) (map readAccess as))) rs
      ++ (s :: ss)

||| A single-snapshot read-only program: its edges never move backward in commit time (Robust's lemma).
public export
isSnapshotRead : ProgramFacts -> Bool
isSnapshotRead p = case p.body of
  SnapshotRead _ => True
  WriteBody _ _ => False

-- ===========================================================================================================
-- Constraints
-- ===========================================================================================================

||| How many rows of a negative atom can answer one candidate violation: at most one (the antijoin matches the
||| atom's key, as an inclusion dependency's referenced key), or several, when the last of them can be deleted by
||| two transactions each seeing the other's row still there.
public export
data Matches : Type where
  AtMostOneMatch : Matches
  ManyMatches : Matches

||| How one atom of a violation query reacts to writes. A positive atom (a relation the query joins) gains
||| violations from inserts and from updates of its attributes; a negative atom (an antijoin's right side, the
||| referenced side of an inclusion dependency) gains them from deletes and updates. An aggregate compared with a
||| bound gains them when it grows (an upper bound: inserts and updates), shrinks (a lower bound: deletes and
||| updates) or either way; a sum over values of either sign is `AggregateEither`. The atom's attributes are every
||| attribute the query reads of it: join, predicate and aggregated ones.
public export
data AtomRole : Type where
  PositiveAtom : AtomRole
  NegativeAtom : (matches : Matches) -> AtomRole
  AggregateGrows : AtomRole
  AggregateShrinks : AtomRole
  AggregateEither : AtomRole

||| One atom occurrence of a violation query: its relation, role and the attributes the query reads there.
public export
record Atom where
  constructor MkAtom
  atomRel : RelRef
  role : AtomRole
  atomAttrs : Attrs

||| Whether one atom alone can hold a cross term: an aggregate compared with a bound, or a negative atom several
||| rows can answer (two deletes of its last two answers, each seeing the other's row).
export
isAggregate : AtomRole -> Bool
isAggregate PositiveAtom = False
isAggregate (NegativeAtom AtMostOneMatch) = False
isAggregate (NegativeAtom ManyMatches) = True
isAggregate AggregateGrows = True
isAggregate AggregateShrinks = True
isAggregate AggregateEither = True

||| The shape of a checked constraint's violation query, as far as coordination needs it. An inclusion
||| dependency whose referenced side the check probes by its whole key names those two atoms (by position in
||| `atoms`): its probe can hold the referenced row.
public export
data CheckShape : Type where
  KeyedInclusion : (child : Nat) -> (parent : Nat) -> CheckShape
  Denial : CheckShape

||| How a constraint is held, as the checker and the implication proof (`Grizzle.Analysis.Entails`) decided:
||| PostgreSQL's own enforcement (a key's unique index, a foreign key it checks unplanned, a CHECK), implied by the
||| schema (no check is emitted), or a set-wise check statement in every write function whose delta can violate it.
public export
data ConstraintClass : Type where
  NativeKey : ConstraintClass
  NativeInclusion : ConstraintClass
  NativeTuple : ConstraintClass
  Implied : ConstraintClass
  SetWise : (atoms : NonEmpty Atom) -> (shape : CheckShape) -> ConstraintClass

public export
record ConstraintFacts where
  constructor MkConstraintFacts
  ref : ConstraintRef
  cls : ConstraintClass

||| The catalogue: every program of the installation (write and apply functions, reads, pages, live starts) and
||| every constraint. It is closed: nothing else runs against the installation's relations (only grizzle writes).
public export
record Catalogue where
  constructor MkCatalogue
  programs : List ProgramFacts
  constraints : List ConstraintFacts

-- ===========================================================================================================
-- The catalogue in the snapshot (canonical JSON, C-CORE's Json; embedded by Ddl.Snapshot as `catalogue`)
-- ===========================================================================================================

export
tagged : String -> List (String, Json) -> Json
tagged k ms = JObject (("kind", JString k) :: ms)

export
natJson : Nat -> Json
natJson n = JInt (natToInteger n)

||| Read on from what was read; Missing stays Missing.
export
readThen : Lookup a -> (a -> Lookup b) -> Lookup b
readThen x f = lookupElim Missing f x

||| Read a list through a reader of its elements; Missing where any element is unreadable.
export
readEach : (Json -> Lookup a) -> Json -> Lookup (List a)
readEach f (JArray xs) = go xs
  where
    go : List Json -> Lookup (List a)
    go [] = Found []
    go (y :: ys) = readThen (f y) (\v => mapLookup (v ::) (go ys))
readEach _ _ = Missing

readNonEmpty : (Json -> Lookup a) -> Json -> Lookup (NonEmpty a)
readNonEmpty f j = readThen (readEach f j) (\xs => case neFromList xs of { HasElements ne => Found ne; EmptyList => Missing })

export
readString : Json -> Lookup String
readString (JString t) = Found t
readString _ = Missing

export
readNat : Json -> Lookup Nat
readNat (JInt i) = if i >= 0 then Found (integerToNat i) else Missing
readNat _ = Missing

readBits32 : Json -> Lookup Bits32
readBits32 (JInt i) = if andB (i >= 0) (i <= 4294967295) then Found (fromInteger i) else Missing
readBits32 _ = Missing

at : String -> Json -> Lookup Json
at k (JObject ms) = member k ms
at _ _ = Missing

export
kindOf : Json -> Lookup String
kindOf j = readThen (at "kind" j) readString

export
field : String -> (Json -> Lookup a) -> Json -> Lookup a
field k f j = readThen (at k j) f

qualJson : QualName -> Json
qualJson q = JObject [("name", JString q.name), ("schema", JString q.schema.schemaText)]

readQual : Json -> Lookup QualName
readQual j = readThen (field "schema" readString j) (\sc =>
  mapLookup (MkQualName (MkSchemaName sc)) (field "name" readString j))

pathJson : DeclPath -> Json
pathJson d = JObject [("kind", JInt (cast (declKindIndex d.declKind))), ("name", qualJson d.declName)]

readPath : Json -> Lookup DeclPath
readPath j = readThen (field "kind" readKindIndex j) (\k => mapLookup (MkDeclPath k) (field "name" readQual j))
  where
    readKindIndex : Json -> Lookup DeclKind
    readKindIndex (JInt i) = if andB (i >= 0) (i <= 255) then declKindFromIndex (fromInteger i) else Missing
    readKindIndex _ = Missing

attrsJson : Attrs -> Json
attrsJson AllAttrs = tagged "all" []
attrsJson (SomeAttrs xs) = tagged "some" [("ordinals", JArray (map (JInt . cast) xs))]

readAttrs : Json -> Lookup Attrs
readAttrs j = readThen (kindOf j) pick
  where
    pick : String -> Lookup Attrs
    pick "all" = Found AllAttrs
    pick "some" = mapLookup attrs (field "ordinals" (readEach readBits32) j)
    pick _ = Missing

relJson : RelRef -> Json
relJson r = qualJson r.relName

readRel : Json -> Lookup RelRef
readRel j = mapLookup MkRelRef (readQual j)

termJson : KeyTerm -> Json
termJson (KeyParam p) = tagged "param" [("param", JString p)]
termJson (KeyBatchField b f) = tagged "batchField" [("batch", JString b), ("field", JString f)]
termJson (KeyClaim c) = tagged "claim" [("claim", JString c)]
termJson (KeyConst t l) = tagged "const" [("literal", JString l), ("type", JString (scalarTyKey t))]
termJson (KeyFromRead st c) = tagged "read" [("column", JString c), ("statement", natJson st)]

export
readTerm : Json -> Lookup KeyTerm
readTerm j = readThen (kindOf j) pick
  where
    pick : String -> Lookup KeyTerm
    pick "param" = mapLookup KeyParam (field "param" readString j)
    pick "batchField" = readThen (field "batch" readString j) (\b => mapLookup (KeyBatchField b) (field "field" readString j))
    pick "claim" = mapLookup KeyClaim (field "claim" readString j)
    pick "const" = readThen (field "type" (\x => readThen (readString x) scalarTyFromKey) j) (\t =>
                     mapLookup (KeyConst t) (field "literal" readString j))
    pick "read" = readThen (field "statement" readNat j) (\st => mapLookup (KeyFromRead st) (field "column" readString j))
    pick _ = Missing

export
keyJson : NonEmpty KeyTerm -> Json
keyJson k = JArray (map termJson (neToList k))

export
readKey : Json -> Lookup (NonEmpty KeyTerm)
readKey = readNonEmpty readTerm

constraintJson : ConstraintRef -> Json
constraintJson c = JString c.constraintId

export
groupIdJson : GroupId -> Json
groupIdJson (Declared q) = tagged "declared" [("group", qualJson q)]
groupIdJson (ConstraintKey c) = tagged "constraintKey" [("constraint", constraintJson c)]

export
readGroupId : Json -> Lookup GroupId
readGroupId j = readThen (kindOf j) pick
  where
    pick : String -> Lookup GroupId
    pick "declared" = mapLookup Declared (field "group" readQual j)
    pick "constraintKey" = mapLookup (ConstraintKey . MkConstraintRef) (field "constraint" readString j)
    pick _ = Missing

export
relJsonOf : RelRef -> Json
relJsonOf = relJson

export
readRelOf : Json -> Lookup RelRef
readRelOf = readRel

bindingJson : GroupBinding -> Json
bindingJson b = JObject [("group", groupIdJson b.bindGroup), ("key", keyJson b.bindKey)]

readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

rowsWord : RowOrder -> String
rowsWord OneRow = "one"
rowsWord KeyOrder = "key"
rowsWord ScanOrder = "scan"

readRows : Json -> Lookup RowOrder
readRows (JString "one") = Found OneRow
readRows (JString "key") = Found KeyOrder
readRows (JString "scan") = Found ScanOrder
readRows _ = Missing

reachJson : UpdateReach -> Json
reachJson NonKeyColumns = JString "nonKey"
reachJson KeyColumns = JString "key"

readReach : Json -> Lookup UpdateReach
readReach (JString "nonKey") = Found NonKeyColumns
readReach (JString "key") = Found KeyColumns
readReach _ = Missing

lockingJson : LockingRead -> Json
lockingJson ForKeyShare = JString "forKeyShare"
lockingJson ForShare = JString "forShare"

readLocking : Json -> Lookup LockingRead
readLocking (JString "forKeyShare") = Found ForKeyShare
readLocking (JString "forShare") = Found ForShare
readLocking _ = Missing

slotsJson : UniqueSlots -> Json
slotsJson KeySlotOnly = JString "key"
slotsJson WithSecondaryUnique = JString "secondary"

readSlots : Json -> Lookup UniqueSlots
readSlots (JString "key") = Found KeySlotOnly
readSlots (JString "secondary") = Found WithSecondaryUnique
readSlots _ = Missing

opJson : AccessOp -> Json
opJson (KeySel r) = tagged "keySel" [("read", attrsJson r)]
opJson (PredSel p r) = tagged "predSel" [("pred", attrsJson p), ("read", attrsJson r)]
opJson (Ins o u) = tagged "ins" [("rows", JString (rowsWord o)), ("slots", slotsJson u)]
opJson (KeyUpd o c r w) =
  tagged "keyUpd" [("rows", JString (rowsWord o)), ("reach", reachJson c), ("read", attrsJson r), ("write", attrsJson w)]
opJson (PredUpd o c p r w) =
  tagged "predUpd" [ ("rows", JString (rowsWord o)), ("reach", reachJson c), ("pred", attrsJson p)
                   , ("read", attrsJson r), ("write", attrsJson w) ]
opJson (KeyDel o) = tagged "keyDel" [("rows", JString (rowsWord o))]
opJson (PredDel o p) = tagged "predDel" [("rows", JString (rowsWord o)), ("pred", attrsJson p)]
opJson (KeyLock o m r) = tagged "keyLock" [("rows", JString (rowsWord o)), ("mode", lockingJson m), ("read", attrsJson r)]
opJson (PredLock o m p) = tagged "predLock" [("rows", JString (rowsWord o)), ("mode", lockingJson m), ("pred", attrsJson p)]

readOp : Json -> Lookup AccessOp
readOp j = readThen (kindOf j) pick
  where
    a : String -> Lookup Attrs
    a k = field k readAttrs j
    pick : String -> Lookup AccessOp
    pick "keySel" = mapLookup KeySel (a "read")
    pick "predSel" = readThen (a "pred") (\p => mapLookup (PredSel p) (a "read"))
    pick "ins" = readThen (field "rows" readRows j) (\o => mapLookup (Ins o) (field "slots" readSlots j))
    pick "keyUpd" = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                      readThen (a "read") (\r => mapLookup (KeyUpd o c r) (a "write"))))
    pick "predUpd" = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                       readThen (a "pred") (\p => readThen (a "read") (\r => mapLookup (PredUpd o c p r) (a "write")))))
    pick "keyDel" = mapLookup KeyDel (field "rows" readRows j)
    pick "predDel" = readThen (field "rows" readRows j) (\o => mapLookup (PredDel o) (a "pred"))
    pick "keyLock" = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (KeyLock o m) (a "read")))
    pick "predLock" = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (PredLock o m) (a "pred")))
    pick _ = Missing

originJson : AccessOrigin -> Json
originJson ProgramAccess = tagged "program" []
originJson (CheckAccess c ParentProbe) = tagged "check" [("constraint", constraintJson c), ("read", JString "parentProbe")]
originJson (CheckAccess c ViolationRead) = tagged "check" [("constraint", constraintJson c), ("read", JString "violation")]

readOrigin : Json -> Lookup AccessOrigin
readOrigin j = readThen (kindOf j) pick
  where
    role : Json -> Lookup CheckRead
    role (JString "parentProbe") = Found ParentProbe
    role (JString "violation") = Found ViolationRead
    role _ = Missing
    pick : String -> Lookup AccessOrigin
    pick "program" = Found ProgramAccess
    pick "check" = readThen (field "constraint" readString j) (\c =>
                     mapLookup (CheckAccess (MkConstraintRef c)) (field "read" role j))
    pick _ = Missing

accessJson : Access -> Json
accessJson a = JObject
  [ ("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("origin", originJson a.origin)
  , ("relation", relJson a.rel) ]

decodeAccess : Json -> Lookup Access
decodeAccess j =
  readThen (field "relation" readRel j) (\r =>
  readThen (field "op" readOp j) (\o =>
  readThen (field "binds" (readEach readBinding) j) (\bs =>
  mapLookup (MkAccess r o bs) (field "origin" readOrigin j))))

readOpJson : ReadOp -> Json
readOpJson (KeyRead r) = tagged "keyRead" [("read", attrsJson r)]
readOpJson (PredRead p r) = tagged "predRead" [("pred", attrsJson p), ("read", attrsJson r)]

readReadOp : Json -> Lookup ReadOp
readReadOp j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ReadOp
    pick "keyRead" = mapLookup KeyRead (field "read" readAttrs j)
    pick "predRead" = readThen (field "pred" readAttrs j) (\p => mapLookup (PredRead p) (field "read" readAttrs j))
    pick _ = Missing

readAccessJson : ReadAccess -> Json
readAccessJson r = JObject [("op", readOpJson r.readOp), ("relation", relJson r.readRel)]

readReadAccess : Json -> Lookup ReadAccess
readReadAccess j = readThen (field "relation" readRel j) (\r => mapLookup (MkReadAccess r) (field "op" readReadOp j))

bodyJson : ProgramBody -> Json
bodyJson (SnapshotRead rs) = tagged "snapshotRead" [("reads", JArray (map readAccessJson (neToList rs)))]
bodyJson (WriteBody rs ss) =
  tagged "write"
    [ ("splitReads", JArray (map (\r => JObject [("change", natJson r.change), ("reads", JArray (map readAccessJson (neToList r.splitAccesses)))]) rs))
    , ("statements", JArray (map (\s => JArray (map accessJson (neToList s.accesses))) (neToList ss))) ]

readBody : Json -> Lookup ProgramBody
readBody j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ProgramBody
    pick "snapshotRead" = mapLookup SnapshotRead (field "reads" (readNonEmpty readReadAccess) j)
    pick "write" =
      readThen (field "splitReads" (readEach split) j) (\rs =>
        mapLookup (WriteBody rs) (field "statements" (readNonEmpty (\x => mapLookup MkStatement (readNonEmpty decodeAccess x))) j))
      where
        split : Json -> Lookup SplitRead
        split x = readThen (field "change" readNat x) (\c => mapLookup (MkSplitRead c) (field "reads" (readNonEmpty readReadAccess) x))
    pick _ = Missing

programJson : ProgramFacts -> Json
programJson p = JObject [("body", bodyJson p.body), ("path", pathJson p.path)]

readProgram : Json -> Lookup ProgramFacts
readProgram j = readThen (field "path" readPath j) (\d => mapLookup (MkProgramFacts d) (field "body" readBody j))

roleJson : AtomRole -> Json
roleJson PositiveAtom = JString "positive"
roleJson (NegativeAtom AtMostOneMatch) = JString "negativeOne"
roleJson (NegativeAtom ManyMatches) = JString "negativeMany"
roleJson AggregateGrows = JString "aggregateGrows"
roleJson AggregateShrinks = JString "aggregateShrinks"
roleJson AggregateEither = JString "aggregateEither"

readRole : Json -> Lookup AtomRole
readRole (JString "positive") = Found PositiveAtom
readRole (JString "negativeOne") = Found (NegativeAtom AtMostOneMatch)
readRole (JString "negativeMany") = Found (NegativeAtom ManyMatches)
readRole (JString "aggregateGrows") = Found AggregateGrows
readRole (JString "aggregateShrinks") = Found AggregateShrinks
readRole (JString "aggregateEither") = Found AggregateEither
readRole _ = Missing

atomJson : Atom -> Json
atomJson a = JObject [("attrs", attrsJson a.atomAttrs), ("relation", relJson a.atomRel), ("role", roleJson a.role)]

readAtom : Json -> Lookup Atom
readAtom j = readThen (field "relation" readRel j) (\r =>
  readThen (field "role" readRole j) (\o => mapLookup (MkAtom r o) (field "attrs" readAttrs j)))

shapeJson : CheckShape -> Json
shapeJson (KeyedInclusion c p) = tagged "keyedInclusion" [("child", natJson c), ("parent", natJson p)]
shapeJson Denial = tagged "denial" []

readShape : Json -> Lookup CheckShape
readShape j = readThen (kindOf j) pick
  where
    pick : String -> Lookup CheckShape
    pick "keyedInclusion" = readThen (field "child" readNat j) (\c => mapLookup (KeyedInclusion c) (field "parent" readNat j))
    pick "denial" = Found Denial
    pick _ = Missing

classJson : ConstraintClass -> Json
classJson NativeKey = tagged "nativeKey" []
classJson NativeInclusion = tagged "nativeInclusion" []
classJson NativeTuple = tagged "nativeTuple" []
classJson Implied = tagged "implied" []
classJson (SetWise as sh) = tagged "setWise" [("atoms", JArray (map atomJson (neToList as))), ("shape", shapeJson sh)]

readClass : Json -> Lookup ConstraintClass
readClass j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ConstraintClass
    pick "nativeKey" = Found NativeKey
    pick "nativeInclusion" = Found NativeInclusion
    pick "nativeTuple" = Found NativeTuple
    pick "implied" = Found Implied
    pick "setWise" = readThen (field "atoms" (readNonEmpty readAtom) j) (\as => mapLookup (SetWise as) (field "shape" readShape j))
    pick _ = Missing

constraintFactsJson : ConstraintFacts -> Json
constraintFactsJson c = JObject [("class", classJson c.cls), ("constraint", constraintJson c.ref)]

readConstraintFacts : Json -> Lookup ConstraintFacts
readConstraintFacts j = readThen (field "constraint" readString j) (\c =>
  mapLookup (MkConstraintFacts (MkConstraintRef c)) (field "class" readClass j))

||| The catalogue as the snapshot holds it.
export
catalogueJson : Catalogue -> Json
catalogueJson c = JObject
  [ ("constraints", JArray (map constraintFactsJson c.constraints)), ("programs", JArray (map programJson c.programs)) ]

||| The catalogue a snapshot holds; Missing where the member is not one this encoder writes.
export
catalogueFromJson : Json -> Lookup Catalogue
catalogueFromJson j = readThen (field "programs" (readEach readProgram) j) (\ps =>
  mapLookup (MkCatalogue ps) (field "constraints" (readEach readConstraintFacts) j))

||| What an access is for the summary graph and the row order, as one canonical text: its relation, statement type
||| with attribute sets, and bound groups (its origin aside). Accesses of one text are alike everywhere the
||| analyses look, so they form one class.
export
accessShape : Access -> String
accessShape a = printJson (JObject [("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("relation", relJson a.rel)])
