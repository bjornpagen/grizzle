||| The catalogue: every program of an installation as its statements and accesses, and every constraint as the
||| atoms of its violation query, in the vocabulary the concurrency proof reads.
|||
||| Architecture section 2.14. A program's statements are its accesses in the statement types of Vandevoort,
||| Ketsman, Koch and Neven ("Detecting Robustness against MVRC for Transaction Programs with Predicate Reads",
||| EDBT 2023, Figure 5), each with its attribute sets and the lock groups whose key its parameters bind. The
||| catalogue is closed: nothing else runs against the installation's relations (only grizzle writes).
module Grizzle.Analysis.Catalogue

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
import Grizzle.Schema.Names
import Grizzle.Json
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Base.Collections
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Decidable.Equality
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Check.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Derived
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.Definitions
import Grizzle.Logical.DerivedCheck
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide

%default total

-- ===========================================================================================================
-- Attribute sets
-- ===========================================================================================================

||| A set of a relation's attributes, by their names: an attribute is the same attribute in every generation of its
||| relation whatever columns are added beside it, so two catalogues (two generations side by side, `checkAcross`)
||| compare attributes by identity, never by a heading ordinal a new column shifts. Inserts and deletes touch every
||| attribute (`allAttrs`, EDBT 2023: "Attr(o) = Attr(R)" for an insert or a delete).
export
data Attrs : Type where
  AllAttrs : Attrs
  SomeAttrs : (ascending : List AttrName) -> Attrs

insertAsc : AttrName -> List AttrName -> List AttrName
insertAsc x [] = [x]
insertAsc x (y :: ys) =
  if x < y then x :: y :: ys
  else if x == y then y :: ys
  else y :: insertAsc x ys

||| The attribute set of these names, held ascending without repeats.
export
attrs : List AttrName -> Attrs
attrs xs = SomeAttrs (foldr insertAsc [] xs)

||| The attributes at these positions of a heading. Every position a catalogue states is one its heading holds; one past
||| it would name no attribute, and the set is then every attribute, so the analyses see more conflicts, never fewer.
export
attrsAt : (Heading r) -> List Nat -> Attrs
attrsAt h ns = named [] ns
  where
    named : List AttrName -> List Nat -> Attrs
    named acc [] = attrs acc
    named acc (n :: rest) = case indexList n h.attributes of
      Found a => named (attributeName a :: acc) rest
      Missing => AllAttrs

||| Every attribute either set holds.
export
attrsUnion : Attrs -> Attrs -> Attrs
attrsUnion AllAttrs _ = AllAttrs
attrsUnion _ AllAttrs = AllAttrs
attrsUnion (SomeAttrs xs) (SomeAttrs ys) = attrs (xs ++ ys)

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

meetAsc : List AttrName -> List AttrName -> Bool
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

||| A constraint of the installation: a base relation's primary key, by its relation, or a declared constraint (a key,
||| an exclusion, an inclusion dependency or a tuple constraint), by its declaration. No other constraint is the
||| catalogue's: a write's guard and a computed attribute's check are its refusals' (Plan.Statement.Violated).
public export
data ConstraintRef : Type where
  PrimaryKeyOf : (relation : QualName) -> ConstraintRef
  ConstraintDecl : (constraint : QualName) -> ConstraintRef

constraintRefTag : ConstraintRef -> Bits8
constraintRefTag (ConstraintDecl _) = 0
constraintRefTag (PrimaryKeyOf _) = 1

export
Eq ConstraintRef where
  PrimaryKeyOf a == PrimaryKeyOf b = a == b
  ConstraintDecl a == ConstraintDecl b = a == b
  _ == _ = False

||| By kind (a declared constraint first), then by name: the order of their identities' texts (`constraintId`), as
||| a name's characters all follow the `.` between its schema and its name.
export
Ord ConstraintRef where
  compare (PrimaryKeyOf a) (PrimaryKeyOf b) = compare a b
  compare (ConstraintDecl a) (ConstraintDecl b) = compare a b
  compare a b = compare (constraintRefTag a) (constraintRefTag b)

||| A constraint's declaration path: a primary key's is its relation's.
export
constraintPath : ConstraintRef -> DeclPath
constraintPath (PrimaryKeyOf q) = MkDeclPath DeclRelation q
constraintPath (ConstraintDecl q) = MkDeclPath DeclConstraint q

||| A constraint's identity text, its kind's word then its qualified name (`key s.r`, `constraint s.c`): the
||| catalogue's wire form of it, and the frame a constraint key's lock tag hashes, so it never changes for a
||| declaration that stays.
export
constraintId : ConstraintRef -> String
constraintId (PrimaryKeyOf q) = "key " ++ q.schema.schemaText ++ "." ++ q.name.userNameText
constraintId (ConstraintDecl q) = "constraint " ++ q.schema.schemaText ++ "." ++ q.name.userNameText

||| How many values a bulk group's grain takes: at most `values` (every grain attribute of a type of finitely many
||| values: an enumeration's labels, a boolean's two), or unbounded, at most one a row.
public export
data GrainDomain : Type where
  FiniteGrain : (values : Nat) -> GrainDomain
  OpenGrain : GrainDomain

export
Eq GrainDomain where
  FiniteGrain a == FiniteGrain b = a == b
  OpenGrain == OpenGrain = True
  _ == _ = False

||| A lock group taken at a key: a declared one (the rows under one key prefix, taken as one), a constraint's own key
||| (one lock per key value of a key or an inclusion dependency whose atoms lie in several declared groups: its
||| writers and its probes meet at the value, not at a group), or a bulk group's grain (one lock per value of the
||| grain's attributes, a projection of the group's key: a batch writer holds it exclusively in place of its rows' keys,
||| a writer of single keys shared beside its key's own). Every row of a grain's instance lies in the instances of the
||| group keys projecting to its value, so a grain's binding is a function of the group's.
public export
data GroupId : Type where
  Declared : (group : QualName) -> GroupId
  ConstraintKey : (constraint : ConstraintRef) -> GroupId
  GrainOf : (group : QualName) -> (domain : GrainDomain) -> GroupId
  ||| A stored derived relation locked by its primary key (one canonical lock per key in LockStatement, replacing
  ||| post-DML maintenanceLock so every advisory lock is taken once before DML in global ascending id order).
  StoredKey : (rel : QualName) -> GroupId
  ||| A cross-group secondary unique index locked per key value in Tier 2 (`(int4, int4)` advisory locks, disjoint
  ||| from Tier 1): two calls inserting/probing disjoint secondary-unique values never serialize against each other.
  UniqueKey : (constraint : ConstraintRef) -> GroupId
  ||| The existing secondary-unique key values of `constraint` held by rows of `rel` inside declared lock group
  ||| `guardGroup` at the bound key, queried AFTER `Exclusive(Declared guardGroup)` is acquired in Tier 1 and locked
  ||| in Tier 2 under the exact same domain tag as `UniqueKey constraint` (eliminating cross-student swap deadlocks
  ||| on `PutOp` / `UpdateOp` / `DeleteOp` without a whole-relation lock).
  UniqueExisting : (constraint : ConstraintRef) -> (rel : QualName) -> (guardGroup : QualName) -> GroupId

groupIdTag : GroupId -> Bits8
groupIdTag (Declared _) = 0
groupIdTag (ConstraintKey _) = 1
groupIdTag (GrainOf _ _) = 2
groupIdTag (StoredKey _) = 3
groupIdTag (UniqueKey _) = 4
groupIdTag (UniqueExisting _ _ _) = 5

export
isUniqueTierGroup : GroupId -> Bool
isUniqueTierGroup (UniqueKey _) = True
isUniqueTierGroup (UniqueExisting _ _ _) = True
isUniqueTierGroup _ = False

export
uniqueKeyConstraint : GroupId -> Lookup ConstraintRef
uniqueKeyConstraint (UniqueKey c) = Found c
uniqueKeyConstraint (UniqueExisting c _ _) = Found c
uniqueKeyConstraint _ = Missing

export
Eq GroupId where
  Declared a == Declared b = a == b
  ConstraintKey a == ConstraintKey b = a == b
  GrainOf a d == GrainOf b e = andB (a == b) (d == e)
  StoredKey a == StoredKey b = a == b
  UniqueKey a == UniqueKey b = a == b
  UniqueExisting c1 r1 g1 == UniqueExisting c2 r2 g2 = andB (c1 == c2) (andB (r1 == r2) (g1 == g2))
  _ == _ = False

export
Ord GroupId where
  compare (Declared a) (Declared b) = compare a b
  compare (ConstraintKey a) (ConstraintKey b) = compare a b
  compare (GrainOf a _) (GrainOf b _) = compare a b
  compare (StoredKey a) (StoredKey b) = compare a b
  compare (UniqueKey a) (UniqueKey b) = compare a b
  compare (UniqueExisting c1 r1 g1) (UniqueExisting c2 r2 g2) =
    thenCompare (compare c1 c2) (thenCompare (compare r1 r2) (compare g1 g2))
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

||| One column of a lock key, typed by its key slot: a parameter, a field of a batch parameter's rows (one key per
||| row), a claim, a constant, or a column a read statement of the function found (the function then takes its locks
||| right after that statement, every statement before being a read that locks nothing). The slot type is the lock
||| group key's at that position; the lowering frames the term's value by it, so a source of another type is refused
||| where it is spelled, never hashed into another lock id.
public export
data KeyTerm : TypeSpelling -> Type where
  KeyParam : (param : String) -> KeyTerm t
  KeyBatchField : (batch : String) -> (field : String) -> KeyTerm t
  ||| A claim, by its member (`<claims>__<field>`, Logical.Claim.claimMember): one key per claim (claimKey).
  KeyClaim : (claim : String) -> KeyTerm t
  ||| A constant of its slot's type: its PostgreSQL input text, free of U+0000 by its type (hashed through the slot
  ||| type's send form, as a run-time value of the slot is, so the constant and the value lock one id).
  KeyConst : (literal : PgText) -> KeyTerm t
  KeyFromRead : (statement : Nat) -> (column : String) -> KeyTerm t
  ||| The current transaction's UTC calendar date (`dateOfEpochDay(cast<int4>(quot(epochMillis(now()), 86400000)))`),
  ||| constant throughout the transaction and known at lock point 0.
  KeyTxUtcDate : KeyTerm t

keyTermTag : KeyTerm t -> Bits8
keyTermTag (KeyParam _) = 0
keyTermTag (KeyBatchField _ _) = 1
keyTermTag (KeyClaim _) = 2
keyTermTag (KeyConst _) = 3
keyTermTag (KeyFromRead _ _) = 4
keyTermTag KeyTxUtcDate = 5

export
Eq (KeyTerm t) where
  KeyParam a == KeyParam b = a == b
  KeyBatchField a f == KeyBatchField b g = andB (a == b) (f == g)
  KeyClaim a == KeyClaim b = a == b
  KeyConst a == KeyConst b = a.raw == b.raw
  KeyFromRead a c == KeyFromRead b d = andB (a == b) (c == d)
  KeyTxUtcDate == KeyTxUtcDate = True
  _ == _ = False

export
Ord (KeyTerm t) where
  compare (KeyParam a) (KeyParam b) = compare a b
  compare (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
  compare (KeyClaim a) (KeyClaim b) = compare a b
  compare (KeyConst a) (KeyConst b) = compare a.raw b.raw
  compare (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
  compare KeyTxUtcDate KeyTxUtcDate = EQ
  compare a b = compare (keyTermTag a) (keyTermTag b)

||| A lock key's terms, one per slot of its type list, in the key's order. Its own cons (`:&`), so a key of the wrong
||| arity, or a term at another slot's type, does not type-check.
public export
data KeyTuple : List TypeSpelling -> Type where
  KNil : KeyTuple []
  (:&) : KeyTerm t -> KeyTuple ts -> KeyTuple (t :: ts)

infixr 5 :&

||| Each term of a key, with its slot type.
export
keyTermsOf : {ts : List TypeSpelling} -> KeyTuple ts -> List (t ** KeyTerm t)
keyTermsOf KNil = []
keyTermsOf {ts = t :: _} (k :& ks) = (t ** k) :: keyTermsOf ks

-- Two terms alike, whatever slot type each stands at (the key's types are compared beside them).
eqTerm : KeyTerm t -> KeyTerm u -> Bool
eqTerm (KeyParam a) (KeyParam b) = a == b
eqTerm (KeyBatchField a f) (KeyBatchField b g) = andB (a == b) (f == g)
eqTerm (KeyClaim a) (KeyClaim b) = a == b
eqTerm (KeyConst a) (KeyConst b) = a.raw == b.raw
eqTerm (KeyFromRead a c) (KeyFromRead b d) = andB (a == b) (c == d)
eqTerm KeyTxUtcDate KeyTxUtcDate = True
eqTerm _ _ = False

compareTerm : KeyTerm t -> KeyTerm u -> Ordering
compareTerm (KeyParam a) (KeyParam b) = compare a b
compareTerm (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
compareTerm (KeyClaim a) (KeyClaim b) = compare a b
compareTerm (KeyConst a) (KeyConst b) = compare a.raw b.raw
compareTerm (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
compareTerm KeyTxUtcDate KeyTxUtcDate = EQ
compareTerm a b = compare (keyTermTag a) (keyTermTag b)

eqTuple : KeyTuple ts -> KeyTuple us -> Bool
eqTuple KNil KNil = True
eqTuple (a :& as) (b :& bs) = eqTerm a b && eqTuple as bs
eqTuple _ _ = False

compareTuple : KeyTuple ts -> KeyTuple us -> Ordering
compareTuple KNil KNil = EQ
compareTuple KNil (_ :& _) = LT
compareTuple (_ :& _) KNil = GT
compareTuple (a :& as) (b :& bs) = case compareTerm a b of { EQ => compareTuple as bs; o => o }

||| A lock key: its slot types (the lock group key's, in order) and a term at each.
public export
record GroupKey where
  constructor MkGroupKey
  keyTys : NonEmpty TypeSpelling
  terms : KeyTuple (neToList keyTys)

export
Eq GroupKey where
  MkGroupKey ts a == MkGroupKey us b = neToList ts == neToList us && eqTuple a b

export
Ord GroupKey where
  compare (MkGroupKey ts a) (MkGroupKey us b) = case compare (map spellingText (neToList ts)) (map spellingText (neToList us)) of
    EQ => compareTuple a b
    o => o

||| The statement a key needs read before its lock can be taken, if any (one past the last such statement).
export
keyNeedsRead : GroupKey -> Nat
keyNeedsRead k = foldl (\acc, (_ ** t) => case t of { KeyFromRead s _ => max acc (S s); _ => acc }) 0 (keyTermsOf k.terms)

||| A keyed lock group whose whole key this access's rows hold at these terms (one per key column, in the group
||| key's order): every row the access touches lies in the group's instance at that key.
public export
record GroupBinding where
  constructor MkGroupBinding
  bindGroup : GroupId
  bindKey : GroupKey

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

||| Which columns an update's new versions change, which fixes PostgreSQL's row lock mode and index-wait scope:
||| `FOR NO KEY UPDATE` (`NonKeyColumns`), `FOR UPDATE` where every touched unique/overlap index includes the
||| relation's declared lock group's lead (`GroupKeyColumns`, serialized by the declared lock group or its grain),
||| `FOR UPDATE` touching only plain-column cross-group secondary unique indexes (`KeyableUniqueColumns refs`,
||| serializable per unique key value in Tier 2 alongside the declared group), or `FOR UPDATE` touching an unkeyable
||| cross-group overlap/sum-field unique index or an ungrouped key (`KeyColumns`, serialized only by `RelationLock`).
public export
data UpdateReach : Type where
  NonKeyColumns : UpdateReach
  GroupKeyColumns : UpdateReach
  KeyableUniqueColumns : (refs : NonEmpty ConstraintRef) -> UpdateReach
  KeyColumns : UpdateReach

||| Which unique indexes an insert enters: the relation's primary key alone (`KeySlotOnly`), secondary
||| unique/partial-unique/exclusion indexes whose equality columns all include the relation's declared lock group's
||| lead (`GroupScopedUnique`), plain-column cross-group secondary unique indexes (`KeyableSecondaryUnique refs`,
||| serializable per unique key value in Tier 2), or an unkeyable cross-group overlap/sum-field secondary unique
||| index (`WithSecondaryUnique`, serialized only by `RelationLock`).
public export
data UniqueSlots : Type where
  KeySlotOnly : UniqueSlots
  GroupScopedUnique : UniqueSlots
  KeyableSecondaryUnique : (refs : NonEmpty ConstraintRef) -> UniqueSlots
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

||| Whether an access inserts rows.
public export
opInserts : AccessOp -> Bool
opInserts (Ins _ _) = True
opInserts (KeySel _) = False
opInserts (PredSel _ _) = False
opInserts (KeyUpd _ _ _ _) = False
opInserts (PredUpd _ _ _ _ _) = False
opInserts (KeyDel _) = False
opInserts (PredDel _ _) = False
opInserts (KeyLock _ _ _) = False
opInserts (PredLock _ _ _) = False

||| Whether an access deletes rows.
public export
opDeletes : AccessOp -> Bool
opDeletes (KeyDel _) = True
opDeletes (PredDel _ _) = True
opDeletes (KeySel _) = False
opDeletes (PredSel _ _) = False
opDeletes (Ins _ _) = False
opDeletes (KeyUpd _ _ _ _) = False
opDeletes (PredUpd _ _ _ _ _) = False
opDeletes (KeyLock _ _ _) = False
opDeletes (PredLock _ _ _) = False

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

||| What a constraint's check may do to a relation: read it (by a key or a predicate), or lock the rows it reads (a
||| locking read). A check never inserts, updates or deletes.
public export
data CheckOp : AccessOp -> Type where
  ReadsByKey : CheckOp (KeySel read)
  ReadsByPredicate : CheckOp (PredSel pred read)
  LocksByKey : CheckOp (KeyLock rows mode read)
  LocksByPredicate : CheckOp (PredLock rows mode pred)

||| Which operations an access of an origin may make: a program's, any; a check's, a read or a locking read alone.
public export
data OriginOp : AccessOrigin -> AccessOp -> Type where
  ProgramOp : OriginOp ProgramAccess op
  CheckReads : CheckOp op -> OriginOp (CheckAccess constraint read) op

||| One access: its relation, what it does there, the lock groups whose key its terms bind, and why it is there, with
||| the erased proof that its operation is one its origin may make (found by the constructor's auto search wherever the
||| operation is written out), so no check's access writes.
public export
record Access where
  constructor MkAccess
  rel : RelRef
  op : AccessOp
  binds : List GroupBinding
  origin : AccessOrigin
  {auto 0 allowed : OriginOp origin op}

||| A check's key read promoted to a locking read in `mode` (the parent probe of a constraint a row lock enforces), its
||| rows taken in `rows`; any other access as it stands.
export
lockingProbe : RowOrder -> LockingRead -> Access -> Access
lockingProbe rows mode (MkAccess r (KeySel a) bs (CheckAccess c role)) = MkAccess r (KeyLock rows mode a) bs (CheckAccess c role)
lockingProbe _ _ a = a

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

||| What a split read's rows feed: one change (its index in Change order), or every statement reading a let (its index
||| among the program's lets, the first first).
public export
data SplitFeeds = FeedsChange Nat | FillsLet Nat

export
Eq SplitFeeds where
  FeedsChange a == FeedsChange b = a == b
  FillsLet a == FillsLet b = a == b
  _ == _ = False

export
Show SplitFeeds where
  show (FeedsChange i) = "change " ++ show i
  show (FillsLet k) = "let " ++ show k

||| A program of the catalogue. A read (a query, a page, a live start) is one statement at one snapshot in a
||| READ ONLY transaction. A write function (a write, or a load's apply function) is its statements in order,
||| each with its own snapshot (READ COMMITTED inside a volatile PL/pgSQL function), the lock statement not among
||| them: the lock plan adds it before the first.
||| A Change's source query run as its own read statement before its stratum's other statements, its rows kept for the
||| Change, or a let's body, its rows kept for every statement reading the let. Split reads are numbered across the
||| function: each stratum's lets', then its changes'; the first stratum's are its first statements, the reads a lock key
||| may draw its values from (`KeyFromRead n` names split read n). It locks nothing by its type.
public export
record SplitRead where
  constructor MkSplitRead
  feeds : SplitFeeds
  splitAccesses : NonEmpty ReadAccess
  ||| Lock-group bindings proved for relations read by this split read (sorted by relation).
  splitBinds : List (RelRef, List GroupBinding)

||| One stratum of a write function as it runs: its split reads, then its changes' statements, so its changes read the
||| state the strata before it left (the first stratum's split reads run before any other statement of the function).
public export
record StratumBody where
  constructor MkStratumBody
  splitReads : List SplitRead
  statements : NonEmpty Statement

public export
data ProgramBody : Type where
  SnapshotRead : (reads : NonEmpty ReadAccess) -> ProgramBody
  ||| A write function: its strata in order, then its closing statements (its read-backs' and its commit-time probes').
  WriteBody : (strata : NonEmpty StratumBody) -> (closing : List Statement) -> ProgramBody

||| A write function's first split reads: its first stratum's, its statements 0 to k - 1, the ones a lock may follow.
public export
leadingSplitReads : NonEmpty StratumBody -> List SplitRead
leadingSplitReads (MkNonEmpty st _) = st.splitReads

public export
record ProgramFacts where
  constructor MkProgramFacts
  path : DeclPath
  body : ProgramBody

||| A program's statements in order; a read's one statement is its reads.
public export
programStatements : ProgramFacts -> NonEmpty Statement
programStatements p = case p.body of
  SnapshotRead rs => MkNonEmpty (readStatement rs) []
  WriteBody (MkNonEmpty st sts) closing =>
    case stratumStatements st of
      MkNonEmpty s ss => MkNonEmpty s (ss ++ concatMap (neToList . stratumStatements) sts ++ closing)
  where
    readStatement : NonEmpty ReadAccess -> Statement
    readStatement (MkNonEmpty r rs) = MkStatement (MkNonEmpty (readAccess r) (map readAccess rs))
    splitStatement : SplitRead -> Statement
    splitStatement sr =
      let MkNonEmpty r rs = sr.splitAccesses
          withBinds : ReadAccess -> Access
          withBinds ra = case lookupAssocBy (==) ra.readRel sr.splitBinds of
            Found bs => { binds := bs } (readAccess ra)
            Missing => readAccess ra
       in MkStatement (MkNonEmpty (withBinds r) (map withBinds rs))
    -- a stratum's split reads, then its own statements
    stratumStatements : StratumBody -> NonEmpty Statement
    stratumStatements b = case map splitStatement b.splitReads of
      [] => b.statements
      (r :: more) => MkNonEmpty r (more ++ neToList b.statements)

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
||| PostgreSQL's own enforcement (a key's unique index, a foreign key it checks unplanned, a CHECK), or a set-wise
||| check statement in every write function whose delta can violate it. A check the implication proof removes is
||| removed per write (`Grizzle.Analysis.Entails`' Untouched), so no class states it for every write.
public export
data ConstraintClass : Type where
  NativeKey : ConstraintClass
  ||| A key whose last term is an overlap, held by its exclusion (WITHOUT OVERLAPS) index.
  NativeExclusion : ConstraintClass
  NativeInclusion : ConstraintClass
  NativeTuple : ConstraintClass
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
-- The catalogue as canonical JSON, written and read back (a recorded generation, Analysis.Robust; the catalogue test)
-- ===========================================================================================================

export
tagged : String -> List (String, Json) -> Json
tagged k ms = JObject (("kind", JString k) :: ms)

export
natJson : Nat -> Json
natJson n = JInt (natToInteger n)

qualJson : QualName -> Json
qualJson q = JObject [("name", JString q.name.userNameText), ("schema", JString q.schema.schemaText)]

pathJson : DeclPath -> Json
pathJson d = JObject [("kind", JInt (cast (declKindIndex d.declKind))), ("name", qualJson d.declName)]

attrsJson : Attrs -> Json
attrsJson AllAttrs = tagged "all" []
attrsJson (SomeAttrs xs) = tagged "some" [("names", JArray (map (JString . attrNameText) xs))]

relJson : RelRef -> Json
relJson r = qualJson r.relName

-- A key term with its slot's type, every term (the type is what its lock id hashes the value by, so a recorded binding
-- reads back at its own types).
termJson : (t : TypeSpelling) -> KeyTerm t -> Json
termJson t term = case term of
  KeyParam p => tagged "param" [("param", JString p), ("type", JString (spellingText t))]
  KeyBatchField b fl => tagged "batchField" [("batch", JString b), ("field", JString fl), ("type", JString (spellingText t))]
  KeyClaim c => tagged "claim" [("claim", JString c), ("type", JString (spellingText t))]
  KeyConst l => tagged "const" [("literal", JString l.raw), ("type", JString (spellingText t))]
  KeyFromRead st c => tagged "read" [("column", JString c), ("statement", natJson st), ("type", JString (spellingText t))]
  KeyTxUtcDate => tagged "txUtcDate" [("type", JString (spellingText t))]

export
keyJson : GroupKey -> Json
keyJson k = JArray (map (\(t ** term) => termJson t term) (keyTermsOf k.terms))

constraintJson : ConstraintRef -> Json
constraintJson c = JString (constraintId c)

export
groupIdJson : GroupId -> Json
groupIdJson (Declared q) = tagged "declared" [("group", qualJson q)]
groupIdJson (ConstraintKey c) = tagged "constraintKey" [("constraint", constraintJson c)]
groupIdJson (GrainOf q d) = tagged "grain" [("domain", domainJson d), ("group", qualJson q)]
  where
    domainJson : GrainDomain -> Json
    domainJson (FiniteGrain n) = tagged "finite" [("values", natJson n)]
    domainJson OpenGrain = tagged "open" []
groupIdJson (StoredKey q) = tagged "storedKey" [("relation", qualJson q)]
groupIdJson (UniqueKey c) = tagged "uniqueKey" [("constraint", constraintJson c)]
groupIdJson (UniqueExisting c r g) = tagged "uniqueExisting" [("constraint", constraintJson c), ("guardGroup", qualJson g), ("relation", qualJson r)]

export
relJsonOf : RelRef -> Json
relJsonOf = relJson

bindingJson : GroupBinding -> Json
bindingJson b = JObject [("group", groupIdJson b.bindGroup), ("key", keyJson b.bindKey)]

rowsJson : RowOrder -> Json
rowsJson OneRow = JString "one"
rowsJson KeyOrder = JString "key"
rowsJson ScanOrder = JString "scan"

reachJson : UpdateReach -> Json
reachJson NonKeyColumns = JString "nonKey"
reachJson GroupKeyColumns = JString "groupKey"
reachJson (KeyableUniqueColumns cs) = tagged "keyableUnique" [("constraints", JArray (map constraintJson (neToList cs)))]
reachJson KeyColumns = JString "key"

lockingJson : LockingRead -> Json
lockingJson ForKeyShare = JString "forKeyShare"
lockingJson ForShare = JString "forShare"

slotsJson : UniqueSlots -> Json
slotsJson KeySlotOnly = JString "key"
slotsJson GroupScopedUnique = JString "groupSecondary"
slotsJson (KeyableSecondaryUnique cs) = tagged "keyableSecondary" [("constraints", JArray (map constraintJson (neToList cs)))]
slotsJson WithSecondaryUnique = JString "secondary"

opJson : AccessOp -> Json
opJson (KeySel r) = tagged "keySel" [("read", attrsJson r)]
opJson (PredSel p r) = tagged "predSel" [("pred", attrsJson p), ("read", attrsJson r)]
opJson (Ins o u) = tagged "ins" [("rows", rowsJson o), ("slots", slotsJson u)]
opJson (KeyUpd o c r w) =
  tagged "keyUpd" [("rows", rowsJson o), ("reach", reachJson c), ("read", attrsJson r), ("write", attrsJson w)]
opJson (PredUpd o c p r w) =
  tagged "predUpd" [ ("rows", rowsJson o), ("reach", reachJson c), ("pred", attrsJson p)
                   , ("read", attrsJson r), ("write", attrsJson w) ]
opJson (KeyDel o) = tagged "keyDel" [("rows", rowsJson o)]
opJson (PredDel o p) = tagged "predDel" [("rows", rowsJson o), ("pred", attrsJson p)]
opJson (KeyLock o m r) = tagged "keyLock" [("rows", rowsJson o), ("mode", lockingJson m), ("read", attrsJson r)]
opJson (PredLock o m p) = tagged "predLock" [("rows", rowsJson o), ("mode", lockingJson m), ("pred", attrsJson p)]

originJson : AccessOrigin -> Json
originJson ProgramAccess = tagged "program" []
originJson (CheckAccess c ParentProbe) = tagged "check" [("constraint", constraintJson c), ("read", JString "parentProbe")]
originJson (CheckAccess c ViolationRead) = tagged "check" [("constraint", constraintJson c), ("read", JString "violation")]

accessJson : Access -> Json
accessJson a = JObject
  [ ("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("origin", originJson a.origin)
  , ("relation", relJson a.rel) ]

readOpJson : ReadOp -> Json
readOpJson (KeyRead r) = tagged "keyRead" [("read", attrsJson r)]
readOpJson (PredRead p r) = tagged "predRead" [("pred", attrsJson p), ("read", attrsJson r)]

readAccessJson : ReadAccess -> Json
readAccessJson r = JObject [("op", readOpJson r.readOp), ("relation", relJson r.readRel)]

splitReadJson : SplitRead -> Json
splitReadJson r = case r.feeds of
  FeedsChange c => JObject [("binds", binds), ("change", natJson c), ("reads", reads)]
  FillsLet l => JObject [("binds", binds), ("let", natJson l), ("reads", reads)]
  where
    reads : Json
    reads = JArray (map readAccessJson (neToList r.splitAccesses))
    bindEntryJson : (RelRef, List GroupBinding) -> Json
    bindEntryJson (rel, bs) = JObject [("binds", JArray (map bindingJson bs)), ("relation", relJson rel)]
    binds : Json
    binds = JArray (map bindEntryJson r.splitBinds)

bodyJson : ProgramBody -> Json
bodyJson (SnapshotRead rs) = tagged "snapshotRead" [("reads", JArray (map readAccessJson (neToList rs)))]
bodyJson (WriteBody strata closing) =
  tagged "write"
    [ ("closing", JArray (map statementJson closing))
    , ("strata", JArray (map (\b => JObject
        [ ("splitReads", JArray (map splitReadJson b.splitReads))
        , ("statements", JArray (map statementJson (neToList b.statements))) ]) (neToList strata))) ]
  where
    statementJson : Statement -> Json
    statementJson s = JArray (map accessJson (neToList s.accesses))

programJson : ProgramFacts -> Json
programJson p = JObject [("body", bodyJson p.body), ("path", pathJson p.path)]

roleJson : AtomRole -> Json
roleJson PositiveAtom = JString "positive"
roleJson (NegativeAtom AtMostOneMatch) = JString "negativeOne"
roleJson (NegativeAtom ManyMatches) = JString "negativeMany"
roleJson AggregateGrows = JString "aggregateGrows"
roleJson AggregateShrinks = JString "aggregateShrinks"
roleJson AggregateEither = JString "aggregateEither"

atomJson : Atom -> Json
atomJson a = JObject [("attrs", attrsJson a.atomAttrs), ("relation", relJson a.atomRel), ("role", roleJson a.role)]

shapeJson : CheckShape -> Json
shapeJson (KeyedInclusion c p) = tagged "keyedInclusion" [("child", natJson c), ("parent", natJson p)]
shapeJson Denial = tagged "denial" []

classJson : ConstraintClass -> Json
classJson NativeKey = tagged "nativeKey" []
classJson NativeExclusion = tagged "nativeExclusion" []
classJson NativeInclusion = tagged "nativeInclusion" []
classJson NativeTuple = tagged "nativeTuple" []
classJson (SetWise as sh) = tagged "setWise" [("atoms", JArray (map atomJson (neToList as))), ("shape", shapeJson sh)]

constraintFactsJson : ConstraintFacts -> Json
constraintFactsJson c = JObject [("class", classJson c.cls), ("constraint", constraintJson c.ref)]

export
readThen : Lookup a -> (a -> Lookup b) -> Lookup b
readThen x f = lookupElim Missing f x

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

readString : Json -> Lookup String
readString (JString t) = Found t
readString _ = Missing

-- An author's name as the catalogue states it (an attribute's).
readUserName : Json -> Lookup IdentName
readUserName (JString s) = case identName s of
  IsIdentName u => Found u
  NotIdentName _ => Missing
readUserName _ = Missing

export
readNat : Json -> Lookup Nat
readNat (JInt i) = if i >= 0 then Found (integerToNat i) else Missing
readNat _ = Missing

export
field : String -> (Json -> Lookup a) -> Json -> Lookup a
field k f (JObject ms) = readThen (member k ms) f
field _ _ _ = Missing

readQual : Json -> Lookup QualName
readQual j = readThen (field "schema" readString j) (\sc =>
  readThen (field "name" readString j) (\n => mapLookup (MkQualName (MkSchemaName sc)) (textUserName n)))

readPath : Json -> Lookup DeclPath
readPath j = readThen (field "kind" readKindIndex j) (\k => mapLookup (MkDeclPath k) (field "name" readQual j))
  where
    readKindIndex : Json -> Lookup DeclKind
    readKindIndex (JInt i) = if andB (i >= 0) (i <= 255) then declKindFromIndex (fromInteger i) else Missing
    readKindIndex _ = Missing

readAttrs : Json -> Lookup Attrs
readAttrs j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup Attrs
    pick (JString "all") = Found AllAttrs
    pick (JString "some") = mapLookup (attrs . map Authored) (field "names" (readEach readUserName) j)
    pick _ = Missing

readRel : Json -> Lookup RelRef
readRel j = mapLookup MkRelRef (readQual j)

-- A qualified name's `s.n` text, split at its one `.` (no name holds one: Grizzle.Name's naming rule).
readQualText : List Char -> Lookup QualName
readQualText cs = case break (== '.') cs of
  (s@(_ :: _), '.' :: n@(_ :: _)) => if elem '.' n then Missing else mapLookup (MkQualName (MkSchemaName (pack s))) (textUserName (pack n))
  _ => Missing

-- A constraint by its identity text (`constraintId`'s).
readConstraintId : List Char -> Lookup ConstraintRef
readConstraintId t = case break (== ' ') t of
  (['k', 'e', 'y'], ' ' :: q) => mapLookup PrimaryKeyOf (readQualText q)
  (['c', 'o', 'n', 's', 't', 'r', 'a', 'i', 'n', 't'], ' ' :: q) => mapLookup ConstraintDecl (readQualText q)
  _ => Missing

-- A text PostgreSQL takes as a value: one free of U+0000.
readPgText : Json -> Lookup PgText
readPgText (JString s) with (hasNul s) proof noNul
  _ | False = Found (MkPgText s noNul)
  _ | True = Missing
readPgText _ = Missing

-- A key term at the slot type it states.
readTerm : Json -> Lookup (t ** KeyTerm t)
readTerm j =
  readThen (field "type" (\x => readThen (readString x) readSpellingText) j) (\t =>
  readThen (readThen (field "kind" Found j) (pick t)) (\k => Found (t ** k)))
  where
    pick : (t : TypeSpelling) -> Json -> Lookup (KeyTerm t)
    pick _ (JString "param") = mapLookup KeyParam (field "param" readString j)
    pick _ (JString "batchField") = readThen (field "batch" readString j) (\b => mapLookup (KeyBatchField b) (field "field" readString j))
    pick _ (JString "claim") = mapLookup KeyClaim (field "claim" readString j)
    pick _ (JString "const") = mapLookup KeyConst (field "literal" readPgText j)
    pick _ (JString "read") = readThen (field "statement" readNat j) (\st => mapLookup (KeyFromRead st) (field "column" readString j))
    pick _ (JString "txUtcDate") = Found KeyTxUtcDate
    pick _ _ = Missing

-- A key, its slot types the terms' own, in order.
export
readKey : Json -> Lookup GroupKey
readKey j = mapLookup keyOf (readNonEmpty readTerm j)
  where
    tupleOf : List (u ** KeyTerm u) -> (ts ** KeyTuple ts)
    tupleOf [] = ([] ** KNil)
    tupleOf ((u ** k) :: rest) = let (us ** tup) = tupleOf rest in (u :: us ** k :& tup)

    keyOf : NonEmpty (t ** KeyTerm t) -> GroupKey
    keyOf (MkNonEmpty (t ** k) rest) = let (ts ** tup) = tupleOf rest in MkGroupKey (MkNonEmpty t ts) (k :& tup)

readConstraint : Json -> Lookup ConstraintRef
readConstraint j = readThen (readString j) (readConstraintId . unpack)

export
readGroupId : Json -> Lookup GroupId
readGroupId j = readThen (field "kind" Found j) pick
  where
    readDomain : Json -> Lookup GrainDomain
    readDomain d = readThen (field "kind" Found d) (\k => case k of
      JString "finite" => mapLookup FiniteGrain (field "values" readNat d)
      JString "open" => Found OpenGrain
      _ => Missing)

    pick : Json -> Lookup GroupId
    pick (JString "declared") = mapLookup Declared (field "group" readQual j)
    pick (JString "constraintKey") = mapLookup ConstraintKey (field "constraint" readConstraint j)
    pick (JString "grain") = readThen (field "group" readQual j) (\q => mapLookup (GrainOf q) (field "domain" readDomain j))
    pick (JString "storedKey") = mapLookup StoredKey (field "relation" readQual j)
    pick (JString "uniqueKey") = mapLookup UniqueKey (field "constraint" readConstraint j)
    pick (JString "uniqueExisting") =
      readThen (field "constraint" readConstraint j) (\c =>
      readThen (field "relation" readQual j) (\r =>
      mapLookup (UniqueExisting c r) (field "guardGroup" readQual j)))
    pick _ = Missing


export
readRelOf : Json -> Lookup RelRef
readRelOf = readRel

readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

readRows : Json -> Lookup RowOrder
readRows (JString "one") = Found OneRow
readRows (JString "key") = Found KeyOrder
readRows (JString "scan") = Found ScanOrder
readRows _ = Missing

readReach : Json -> Lookup UpdateReach
readReach (JString "nonKey") = Found NonKeyColumns
readReach (JString "groupKey") = Found GroupKeyColumns
readReach (JString "key") = Found KeyColumns
readReach (JString "secondaryUnique") = Found KeyColumns
readReach j@(JObject _) = readThen (field "kind" readString j) (\k =>
  if k == "keyableUnique" then mapLookup KeyableUniqueColumns (field "constraints" (readNonEmpty readConstraint) j) else Missing)
readReach _ = Missing

readLocking : Json -> Lookup LockingRead
readLocking (JString "forKeyShare") = Found ForKeyShare
readLocking (JString "forShare") = Found ForShare
readLocking _ = Missing

readSlots : Json -> Lookup UniqueSlots
readSlots (JString "key") = Found KeySlotOnly
readSlots (JString "groupSecondary") = Found GroupScopedUnique
readSlots (JString "secondary") = Found WithSecondaryUnique
readSlots j@(JObject _) = readThen (field "kind" readString j) (\k =>
  if k == "keyableSecondary" then mapLookup KeyableSecondaryUnique (field "constraints" (readNonEmpty readConstraint) j) else Missing)
readSlots _ = Missing

readOp : Json -> Lookup AccessOp
readOp j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup AccessOp
    pick (JString "keySel") = mapLookup KeySel (field "read" readAttrs j)
    pick (JString "predSel") = readThen (field "pred" readAttrs j) (\p => mapLookup (PredSel p) (field "read" readAttrs j))
    pick (JString "ins") = readThen (field "rows" readRows j) (\o => mapLookup (Ins o) (field "slots" readSlots j))
    pick (JString "keyUpd") = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                      readThen (field "read" readAttrs j) (\r => mapLookup (KeyUpd o c r) (field "write" readAttrs j))))
    pick (JString "predUpd") = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                       readThen (field "pred" readAttrs j) (\p => readThen (field "read" readAttrs j) (\r => mapLookup (PredUpd o c p r) (field "write" readAttrs j)))))
    pick (JString "keyDel") = mapLookup KeyDel (field "rows" readRows j)
    pick (JString "predDel") = readThen (field "rows" readRows j) (\o => mapLookup (PredDel o) (field "pred" readAttrs j))
    pick (JString "keyLock") = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (KeyLock o m) (field "read" readAttrs j)))
    pick (JString "predLock") = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (PredLock o m) (field "pred" readAttrs j)))
    pick _ = Missing

readOrigin : Json -> Lookup AccessOrigin
readOrigin j = readThen (field "kind" Found j) pick
  where
    role : Json -> Lookup CheckRead
    role (JString "parentProbe") = Found ParentProbe
    role (JString "violation") = Found ViolationRead
    role _ = Missing
    pick : Json -> Lookup AccessOrigin
    pick (JString "program") = Found ProgramAccess
    pick (JString "check") = readThen (field "constraint" readConstraint j) (\c =>
                     mapLookup (CheckAccess c) (field "read" role j))
    pick _ = Missing

-- Whether an operation is one a check may make: a read or a locking read.
checkOpOf : (op : AccessOp) -> Lookup (CheckOp op)
checkOpOf (KeySel _) = Found ReadsByKey
checkOpOf (PredSel _ _) = Found ReadsByPredicate
checkOpOf (KeyLock _ _ _) = Found LocksByKey
checkOpOf (PredLock _ _ _) = Found LocksByPredicate
checkOpOf (Ins _ _) = Missing
checkOpOf (KeyUpd _ _ _ _) = Missing
checkOpOf (PredUpd _ _ _ _ _) = Missing
checkOpOf (KeyDel _) = Missing
checkOpOf (PredDel _ _) = Missing

decodeAccess : Json -> Lookup Access
decodeAccess j =
  readThen (field "relation" readRel j) (\r =>
  readThen (field "op" readOp j) (\o =>
  readThen (field "binds" (readEach readBinding) j) (\bs =>
  readThen (field "origin" readOrigin j) (\origin => case origin of
    ProgramAccess => Found (MkAccess r o bs ProgramAccess)
    CheckAccess c rd => mapLookup (\ok => MkAccess r o bs (CheckAccess c rd) {allowed = CheckReads ok}) (checkOpOf o)))))

readReadOp : Json -> Lookup ReadOp
readReadOp j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ReadOp
    pick (JString "keyRead") = mapLookup KeyRead (field "read" readAttrs j)
    pick (JString "predRead") = readThen (field "pred" readAttrs j) (\p => mapLookup (PredRead p) (field "read" readAttrs j))
    pick _ = Missing

readReadAccess : Json -> Lookup ReadAccess
readReadAccess j = readThen (field "relation" readRel j) (\r => mapLookup (MkReadAccess r) (field "op" readReadOp j))

readBody : Json -> Lookup ProgramBody
readBody j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ProgramBody
    pick (JString "snapshotRead") = mapLookup SnapshotRead (field "reads" (readNonEmpty readReadAccess) j)
    pick (JString "write") =
      readThen (field "strata" (readNonEmpty stratum) j) (\ss => mapLookup (WriteBody ss) (field "closing" (readEach statement) j))
      where
        statement : Json -> Lookup Statement
        statement x = mapLookup MkStatement (readNonEmpty decodeAccess x)
        split : Json -> Lookup SplitRead
        split x =
          readThen feeds (\f =>
          readThen (field "reads" (readNonEmpty readReadAccess) x) (\rs =>
          mapLookup (MkSplitRead f rs) readBindsField))
          where
            feeds : Lookup SplitFeeds
            feeds = case field "change" readNat x of
              Found c => Found (FeedsChange c)
              Missing => mapLookup FillsLet (field "let" readNat x)
            mergeBind : List (RelRef, List GroupBinding) -> (RelRef, List GroupBinding) -> List (RelRef, List GroupBinding)
            mergeBind [] pair = [pair]
            mergeBind ((r', bs') :: rest) (r, bs) =
              if r' == r then (r', bs' ++ bs) :: rest else (r', bs') :: mergeBind rest (r, bs)
            readBindEntry : Json -> Lookup (RelRef, List GroupBinding)
            readBindEntry e =
              readThen (field "relation" readRel e) (\r =>
                case field "binds" (readEach readBinding) e of
                  Found bs => Found (r, bs)
                  Missing => mapLookup (\b => (r, [b])) (field "binding" readBinding e))
            readBindsField : Lookup (List (RelRef, List GroupBinding))
            readBindsField = case x of
              JObject ms => case member "binds" ms of
                Missing => Found []
                Found v => mapLookup (foldl mergeBind []) (readEach readBindEntry v)
              _ => Missing
        stratum : Json -> Lookup StratumBody
        stratum x = readThen (field "splitReads" (readEach split) x) (\rs =>
          mapLookup (MkStratumBody rs) (field "statements" (readNonEmpty statement) x))
    pick _ = Missing

readProgram : Json -> Lookup ProgramFacts
readProgram j = readThen (field "path" readPath j) (\d => mapLookup (MkProgramFacts d) (field "body" readBody j))

readRole : Json -> Lookup AtomRole
readRole (JString "positive") = Found PositiveAtom
readRole (JString "negativeOne") = Found (NegativeAtom AtMostOneMatch)
readRole (JString "negativeMany") = Found (NegativeAtom ManyMatches)
readRole (JString "aggregateGrows") = Found AggregateGrows
readRole (JString "aggregateShrinks") = Found AggregateShrinks
readRole (JString "aggregateEither") = Found AggregateEither
readRole _ = Missing

readAtom : Json -> Lookup Atom
readAtom j = readThen (field "relation" readRel j) (\r =>
  readThen (field "role" readRole j) (\o => mapLookup (MkAtom r o) (field "attrs" readAttrs j)))

readShape : Json -> Lookup CheckShape
readShape j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup CheckShape
    pick (JString "keyedInclusion") = readThen (field "child" readNat j) (\c => mapLookup (KeyedInclusion c) (field "parent" readNat j))
    pick (JString "denial") = Found Denial
    pick _ = Missing

readClass : Json -> Lookup ConstraintClass
readClass j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ConstraintClass
    pick (JString "nativeKey") = Found NativeKey
    pick (JString "nativeExclusion") = Found NativeExclusion
    pick (JString "nativeInclusion") = Found NativeInclusion
    pick (JString "nativeTuple") = Found NativeTuple
    pick (JString "setWise") = readThen (field "atoms" (readNonEmpty readAtom) j) (\as => mapLookup (SetWise as) (field "shape" readShape j))
    pick _ = Missing

readConstraintFacts : Json -> Lookup ConstraintFacts
readConstraintFacts j = readThen (field "constraint" readConstraint j) (\c =>
  mapLookup (MkConstraintFacts c) (field "class" readClass j))

export
catalogueFromJson : Json -> Lookup Catalogue
catalogueFromJson j = readThen (field "programs" (readEach readProgram) j) (\ps =>
  mapLookup (MkCatalogue ps) (field "constraints" (readEach readConstraintFacts) j))

||| The catalogue as canonical JSON.
export
catalogueJson : Catalogue -> Json
catalogueJson c = JObject
  [ ("constraints", JArray (map constraintFactsJson c.constraints)), ("programs", JArray (map programJson c.programs)) ]

||| What an access is for the summary graph and the row order, as one canonical JSON value: its relation, statement type
||| with attribute sets, and bound groups (its origin aside). Accesses of one shape are alike everywhere the
||| analyses look, so they form one class.
export
accessShape : Access -> Json
accessShape a = JObject [("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("relation", relJson a.rel)]

-- ===========================================================================================================
-- The catalogue of a logical set
-- ===========================================================================================================

-- What one atom of a region reads, as the catalogue sees it.
data AtomSource : (0 r : Roster) -> Type where
  ||| A physical table of the catalogue (a base table or a stored derived relation's table), its heading.
  FromRelation : QualName -> (Heading r) -> (AtomSource r)
  ||| A computed (non-stored) derived relation, unfolded through its definition at run time.
  FromDerived : QualName -> (Heading r) -> (AtomSource r)
  ||| A rows parameter of the program, its heading.
  FromRows : (source : RowsSource) -> (Heading r) -> (AtomSource r)
  ||| A let binding or a constant relation: nothing of the catalogue.
  FromNothing : (AtomSource r)
  ||| A declared function: its body's reads are not known here.
  FromCall : (fn : String) -> (AtomSource r)

atomSource : Atom {r} renv cenv h -> (AtomSource r)
atomSource (AtomRel (MkRelRef q hd _ _)) = FromRelation q hd
atomSource (AtomDerived (MkDerivedRef q hd _)) = FromDerived q hd
atomSource (AtomRows p hd) = FromRows p hd
atomSource (AtomLet _ _) = FromNothing
atomSource (AtomValues _ _) = FromNothing
atomSource (AtomCall fn _ _) = FromCall fn

-- A region's atoms by row: row 0 is the last atom.
atomRows : Atoms {r} renv cenv out -> List (AtomSource r)
atomRows AtomsNil = []
atomRows (AtomsSnoc rest a) = atomSource a :: atomRows rest
atomRows (AtomsBuiltin rest _ hd) = FromNothing :: atomRows rest



projCols : Proj {r} ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

-- Every (row, column) of earlier atoms that a set-returning builtin's arguments read (sum-arm matches, text splits,
-- series bounds), shifted into the enclosing region's full atom context.
builtinCols : Builtin {r} ctx f -> List (Nat, Nat)
builtinCols (BRest a b) = exprCols a ++ exprCols b
builtinCols (BSplit a _) = exprCols a
builtinCols (BSplitLast a _) = exprCols a
builtinCols (BTokens a) = exprCols a
builtinCols (BSeries a b) = exprCols a ++ exprCols b
builtinCols (BSumArm _ c _ _ _ _) = exprCols c

atomsCols : Nat -> Atoms {r} renv cenv out -> List (Nat, Nat)
atomsCols _ AtomsNil = []
atomsCols shift (AtomsSnoc rest _) = atomsCols (S shift) rest
atomsCols shift (AtomsBuiltin rest b _) =
  map (\(row, col) => (S shift + row, col)) (builtinCols b) ++ atomsCols (S shift) rest

-- What a program's terms read: each catalogue relation with the heading positions read of it, or the function a term
-- calls (whose body's reads are not known).
data Reads : Type where
  ReadsRelations : TotalMap QualName Attrs -> Reads
  ReadsCall : (fn : String) -> Reads

noReads : Reads
noReads = ReadsRelations emptyMap

joinReads : Reads -> Reads -> Reads
joinReads (ReadsCall f) _ = ReadsCall f
joinReads _ (ReadsCall f) = ReadsCall f
joinReads (ReadsRelations a) (ReadsRelations b) = ReadsRelations (unionMapWith attrsUnion a b)

mutual
  -- A region's atoms, each with the positions its region reads at its row. A computed derived relation (`FromDerived`)
  -- is unfolded through `defs` to the physical base and stored tables it actually reads at run time (with bounded fuel
  -- over stratified definitions; conservatively all attributes on the relation name if absent or fuel is exhausted).
  regionReads : {0 r : Roster} -> Nat -> Definitions r -> Nat -> List (AtomSource r) -> List (Nat, Nat) -> Reads
  regionReads _ _ _ [] _ = noReads
  regionReads fuel defs i (FromRelation q hd :: rest) used =
    joinReads (ReadsRelations (singletonMap q (attrsAt hd (map snd (filter (\(row, _) => row == i) used)))))
              (regionReads fuel defs (S i) rest used)
  regionReads Z defs i (FromDerived q _ :: rest) used =
    joinReads (ReadsRelations (singletonMap q AllAttrs)) (regionReads Z defs (S i) rest used)
  regionReads (S k) defs i (FromDerived q _ :: rest) used =
    let expanded = case lookupMap q defs of
          Found def => relReadsFuel k defs def.defBody
          Missing => ReadsRelations (singletonMap q AllAttrs) in
    joinReads expanded (regionReads (S k) defs (S i) rest used)
  regionReads _ _ _ (FromCall fn :: _) _ = ReadsCall fn
  regionReads fuel defs i (_ :: rest) used = regionReads fuel defs (S i) rest used

  ||| What a term reads of the catalogue: every physical relation occurrence of every region (expanding computed
  ||| derived relations through `defs`), with the positions its region's selection and projection read at it.
  relReadsFuel : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Nat -> Definitions r -> Rel {r} renv cenv h -> Reads
  relReadsFuel fuel defs (Join _ atoms sel proj _ _) =
    regionReads fuel defs Z (atomRows atoms) (atomsCols Z atoms ++ concatMap exprCols sel ++ projCols proj)
  relReadsFuel fuel defs (GroupBy _ input _ _) = relReadsFuel fuel defs input
  relReadsFuel fuel defs (OrderLimit input _ _) = relReadsFuel fuel defs input
  relReadsFuel fuel defs (FacetUnion a b rest _) =
    joinReads (relReadsFuel fuel defs a) (joinReads (relReadsFuel fuel defs b) (armReads fuel defs rest))
  relReadsFuel fuel defs (Fix base arm _) = joinReads (relReadsFuel fuel defs base) (relReadsFuel fuel defs arm)
  relReadsFuel fuel defs (Let bound body _) = joinReads (relReadsFuel fuel defs bound) (relReadsFuel fuel defs body)
  relReadsFuel fuel defs (DJoin _ left right _ _) = joinReads (relReadsFuel fuel defs left) (relReadsFuel fuel defs right)

  armReads : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Nat -> Definitions r -> List (Rel {r} renv cenv h) -> Reads
  armReads _ _ [] = noReads
  armReads fuel defs (a :: as) = joinReads (relReadsFuel fuel defs a) (armReads fuel defs as)

relReads : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Definitions r -> Rel {r} renv cenv h -> Reads
relReads defs x = relReadsFuel (S (mapSize defs)) defs x

||| Every physical relation a term reads with the attributes read of it (expanding computed derived relations through
||| `defs`), or Missing when the term calls an opaque declared function.
export
relReadAttrs : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
            -> Definitions r -> Rel {r} renv cenv h -> Lookup (TotalMap QualName Attrs)
relReadAttrs defs x = case relReads defs x of
  ReadsRelations m => Found m
  ReadsCall _ => Missing

termsReads : {0 r : Roster} -> Definitions r -> List (SomeRel r) -> Reads
termsReads defs = foldl (\acc, (MkSomeRel _ _ _ x) => joinReads acc (relReads defs x)) noReads

-- A program's reads as read accesses (a predicate read of the positions read, by relation), or the refusal of a call.
readAccesses : JsonPath -> Reads -> Outcome (List ReadAccess)
readAccesses _ (ReadsRelations m) =
  Done (map (\(q, a) => MkReadAccess (MkRelRef q) (PredRead a a)) (mapToList m))
readAccesses at (ReadsCall fn) =
  Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented (CallWhereConcurrencyProofReads fn))) [])

-- Constraints ---------------------------------------------------------------------------------------------------

||| A declared constraint's identity in the catalogue (its declaration is a constraint's by its type).
export
declaredRef : (s : CheckedSchema) -> Decl (envOf s) KConstraint -> ConstraintRef
declaredRef s d = ConstraintDecl (declName (envOf s) d)

-- Whether the positions hold some key of the relation.
holdsKey : NonEmpty (NonEmpty Nat) -> List Nat -> Bool
holdsKey keys ps = any (\k => all (\c => elem c ps) (neToList k)) (neToList keys)

-- Whether the positions are exactly the primary key's.
isPrimaryKey : NonEmpty (NonEmpty Nat) -> List Nat -> Bool
isPrimaryKey (MkNonEmpty k _) ps = andB (all (\c => elem c ps) (neToList k)) (all (\c => elem c (neToList k)) ps)

-- The relation a set-wise check's side names.
sideRel : (s : CheckedSchema) -> Decl (envOf s) KRelation -> RelRef
sideRel s r = MkRelRef (declName (envOf s) r)

-- A set-wise check's identity in the catalogue: its constraint's checked path.
setWiseRef : {s : CheckedSchema} -> SetWiseCheck s -> ConstraintRef
setWiseRef k = declaredRef s (checkPath k)

-- A side as the delta calculus reads it: its leaf fixed by the columns its selection reads.
shapeRows : CheckRows s r -> SideSelection
shapeRows rows = case sideReads rows of
  (c :: cs) => SelectedOn (MkNonEmpty c cs)
  [] => Unselected

-- A probed tuple constraint over a derived relation, or its probed key, as the concurrency proof reads it: a denial
-- whose atoms are the relations its definition reads (a key's, twice: two rows agreeing on it) (Logical.Definitions.sideReadsOf), every attribute, each by how the definition reads
-- it: a positive read gains violations from inserts and updates, an antijoin's from deletes and updates (several rows
-- may answer it), one below an aggregation, an order or a recursion either way. A definition reading no relation
-- (a VALUES list) has rows no write changes: no facts.
derivedFacts : ConstraintRef -> List (QualName, ReadHow) -> List ConstraintFacts
derivedFacts ref reads = case map atom reads of
    (a :: as) => [MkConstraintFacts ref (SetWise (MkNonEmpty a as) Denial)]
    [] => []
  where
    atom : (QualName, ReadHow) -> Atom
    atom (q, ReadsPositively) = MkAtom (MkRelRef q) PositiveAtom AllAttrs
    atom (q, ReadsNegatively) = MkAtom (MkRelRef q) (NegativeAtom ManyMatches) AllAttrs
    atom (q, ReadsOpaquely) = MkAtom (MkRelRef q) AggregateEither AllAttrs

-- A set-wise check's constraint facts: the child's paired and selected positions a positive atom, the parent's a
-- negative one that one row answers where its paired positions hold a key; probed by its whole primary key, a keyed
-- inclusion. Every position is the catalogue's (Logical.SetWiseCheck). A check over a derived side is a denial over
-- the relations its sides' definitions read (Logical.Definitions.sideReadsOf), the parent's with their roles turned
-- (a row it loses can break the check), never over the derived relation's own name, which no write touches: a
-- conflict of two writes to those relations is the proof's to see.
setWiseFacts : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> SetWiseCheck s -> List ConstraintFacts
setWiseFacts d k = case checkObligation k of
  ProbeThroughDefinitions =>
    derivedFacts (setWiseRef k) (sideReadsOf d (declName (envOf s) (checkChild k))
                                   ++ map (\(q, how) => (q, negated how)) (sideReadsOf d (declName (envOf s) (checkParent k))))
  _ =>
    let pairs = neToList (pairedPositions k)
        pps = map snd pairs
        pkeys = keyPositions s (checkParent k)
        cread = nub (map fst pairs ++ sideReads (checkChildRows k))
        pread = nub (pps ++ sideReads (checkParentRows k))
        matches = if holdsKey pkeys pps then AtMostOneMatch else ManyMatches
        shape = if holdsKey pkeys pps then KeyedInclusion 0 1 else Denial
    in [MkConstraintFacts (setWiseRef k)
         (SetWise (MkNonEmpty (MkAtom (sideRel s (checkChild k)) PositiveAtom (attrsAt (heading (envOf s) (checkChild k)) cread))
                              [MkAtom (sideRel s (checkParent k)) (NegativeAtom matches) (attrsAt (heading (envOf s) (checkParent k)) pread)]) shape)]

-- Whether a set-wise check is a native inclusion dependency the catalogue enforces at commit.
nativeAtCommit : {s : CheckedSchema} -> SetWiseCheck s -> Bool
nativeAtCommit k = case constraintRole s (checkPath k) of
  InclusionOf _ (NativeInclusion _) => True
  InclusionOf _ (SetWise _) => False
  ImportReferenceOf _ _ _ => False
  PeriodReferenceOf _ _ _ _ => False
  KeyOf _ _ => False
  OverlapKeyOf _ _ => False
  PartialKeyOf _ _ _ => False
  ProbedKeyOf _ _ => False
  TupleOf _ _ => False
  AccumulatedTupleOf _ _ => False
  DenseSequenceOf _ _ => False
  FirstWriterOf _ => False
  ProvedTupleOf _ => False
  ProbedTupleOf _ _ => False
  ProvedDenialOf => False
  DenialOf _ _ _ => False
  SequenceOf _ => True
  FoldOf _ => False
  HierarchyOf _ => False
  ErasableLinkOf _ _ _ => False
  EraseGuardOf _ _ _ _ _ _ => False
  ActionBudgetOf _ _ => False
  NoForeignRootOf _ => False

||| A schema's set-wise checks in the catalogue's order: the native ones checked at commit, then the set-wise ones. Read
||| once per installation: the catalogue and the planner take the same list, so a write's probes are one derivation.
export
orderedChecks : (s : CheckedSchema) -> Outcome (List (SetWiseCheck s))
orderedChecks s = mapOutcome (\ks => filter nativeAtCommit ks ++ filter (not . nativeAtCommit) ks) (setWiseChecks s)

-- A schema's declared constraints in the catalogue's groups, each in declaration order: its keys and exclusions, its
-- native inclusions (one a FOREIGN KEY enforces at each statement as itself, one enforced at commit as its check), and
-- its tuple constraints.
record DeclaredGroups where
  constructor MkDeclaredGroups
  keyed : List ConstraintFacts
  native : List ConstraintFacts
  tuple : List ConstraintFacts

-- Every constraint of the checked catalogue as the concurrency proof reads it: each base relation's primary key, each
-- declared key, each inclusion dependency (native at each statement, else its one checked set-wise check) and each
-- tuple constraint, each read off its checked declaration in one walk of the declarations; a native inclusion enforced
-- at commit is its own check (Logical.SetWiseCheck.atCommitCheck, the check setWiseChecks holds for it).
constraintsOfSchema : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List (DenialIR s) -> List ConstraintFacts
constraintsOfSchema s d checks denials =
  let groups = foldr group (MkDeclaredGroups [] [] []) (declarations (envOf s) KConstraint)
      setWise = concatMap (setWiseFacts d) (filter (not . nativeAtCommit) checks)
      denialFacts = concatMap (\dc => derivedFacts (declaredRef s dc.denialDecl) (readsOf d dc.denialBody)) denials
  in concatMap primary (declarations (envOf s) KRelation) ++ groups.keyed ++ groups.native ++ setWise ++ groups.tuple ++ denialFacts
  where
    -- a base relation holds its key natively; a derived or an imported one is no table of this installation's
    primary : Decl (envOf s) KRelation -> List ConstraintFacts
    primary r = case definition s r of
      BaseInsertOnly _ => [MkConstraintFacts (PrimaryKeyOf (declName (envOf s) r)) NativeKey]
      BaseMutable _ _ => [MkConstraintFacts (PrimaryKeyOf (declName (envOf s) r)) NativeKey]
      DerivedBody dr => case dr.key of
        KeyedByProbe _ => let rs = sideReadsOf d (declName (envOf s) r) in derivedFacts (PrimaryKeyOf (declName (envOf s) r)) (rs ++ rs)
        KeyedByHeading => []
        KeyedByBody _ _ => []
      ImportedFrom _ => []
    group : Decl (envOf s) KConstraint -> DeclaredGroups -> DeclaredGroups
    group k gs = case constraintRole s k of
      KeyOf _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::) } gs
      OverlapKeyOf _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeExclusion ::) } gs
      -- a partial unique index holds it natively, as a UNIQUE does, among the rows its selection holds of
      PartialKeyOf _ _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::) } gs
      -- a key over a derived relation its body does not prove: probed at commit, a denial over what its body reads, as the
      -- relation's own probed key is
      ProbedKeyOf r _ => let rs = sideReadsOf d (declName (envOf s) r) in { keyed $= (derivedFacts (declaredRef s k) (rs ++ rs) ++) } gs
      InclusionOf _ (NativeInclusion i) => case nativeEnforcement i of
        Immediate _ => { native $= (MkConstraintFacts (declaredRef s k) NativeInclusion ::) } gs
        AtCommit => { native $= (setWiseFacts d (atCommitCheck i) ++) } gs
      InclusionOf _ (SetWise _) => gs
      -- held by its foreign key onto the publisher's key, whose rows no program here writes
      ImportReferenceOf _ _ _ => gs
      PeriodReferenceOf _ _ _ _ => gs
      TupleOf _ _ => { tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
      -- a base-table tuple constraint reading an accumulated column is checked at commit on the transaction's own
      -- exclusively row-locked rows of its relation (inserted, updated, or advanced by AppendRun), so it is held by the
      -- row's own lock just like a table CHECK
      AccumulatedTupleOf _ _ => { tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
      DenseSequenceOf _ _ => gs
      FirstWriterOf _ => gs
      ProvedTupleOf _ => gs
      ProbedTupleOf r _ => { tuple $= (derivedFacts (declaredRef s k) (sideReadsOf d (declName (envOf s) r)) ++) } gs
      ProvedDenialOf => gs
      -- denial constraints' facts are built directly from their typed DenialIR bodies (denialFacts)
      DenialOf _ _ _ => gs
      SequenceOf q => case nativeEnforcement q.inclusion of
        Immediate _ => { native $= (MkConstraintFacts (declaredRef s k) NativeInclusion ::) } gs
        AtCommit => { native $= (setWiseFacts d (atCommitCheck q.inclusion) ++) } gs
      FoldOf _ => gs
      -- a hierarchy holds its slots' key natively (a partial unique index) and its row law as a CHECK; its set-wise laws are
      -- its checks'
      HierarchyOf _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::), tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
      ErasableLinkOf _ _ _ => gs
      EraseGuardOf _ _ _ _ _ _ => gs
      ActionBudgetOf _ _ => gs
      NoForeignRootOf _ => gs

-- Writes ----------------------------------------------------------------------------------------------------------

-- What a term is, as a lock key reads it: a parameter, a claim, a column of a row of its context (that row and that
-- column, as the term holds them), a literal constant, the transaction's UTC date, or other.
data TermSource : List (Heading r) -> Type where
  SourceParam : String -> TermSource {r} ctx
  SourceClaim : (ClaimSpec r) -> TermSource {r} ctx
  SourceCol : RowIx {r} ctx h -> ColIx h tp -> TermSource ctx
  SourceConst : PgText -> TermSource {r} ctx
  SourceTxUtcDate : TermSource {r} ctx
  SourceOther : TermSource {r} ctx

||| A claim's lock key term: keyed by its member (`<claims>__<field>`, one per claim), so two claims that share a field
||| name (Org.id, Team.id) are two keys, never one.
export
claimKey : (ClaimSpec r) -> KeyTerm t
claimKey c = KeyClaim (claimMember c)

pgTextOfString : String -> Lookup PgText
pgTextOfString s with (hasNul s) proof noNul
  _ | False = Found (MkPgText s noNul)
  _ | True = Missing

litPgText : Literal -> Lookup PgText
litPgText (LitText s) = pgTextOfString s
litPgText (LitInteger i) = pgTextOfString (show i)
litPgText (LitDecimal s) = pgTextOfString s
litPgText (LitBool True) = pgTextOfString "true"
litPgText (LitBool False) = pgTextOfString "false"
litPgText (LitTyped s) = pgTextOfString s
litPgText (LitSet _ _) = Missing

data ErasedExpr : List (Heading r) -> Type where
  MkErasedExpr : Expr {r} ctx t -> ErasedExpr {r} ctx

argsToList : Args {r} ctx ts -> List (ErasedExpr {r} ctx)
argsToList ArgNil = []
argsToList (ArgCons e rest) = MkErasedExpr e :: argsToList rest

isTxUtcDateExpr : Expr {r} ctx tp -> Bool
isTxUtcDateExpr (EApply (FnTime DateOfEpochDay) args) = case argsToList args of
  [MkErasedExpr arg] => isEpochDay arg
  _ => False
  where
    is86400000 : Expr {r} ctx t -> Bool
    is86400000 (ELit _ (LitInteger 86400000)) = True
    is86400000 _ = False

    isEpochMillisNow : Expr {r} ctx t -> Bool
    isEpochMillisNow (EApply (FnTime (Epoch ResolutionMillis)) a) = case argsToList a of
      [MkErasedExpr ETransactionTime] => True
      _ => False
    isEpochMillisNow _ = False

    isQuotDay : Expr {r} ctx t -> Bool
    isQuotDay (EApply (FnArith Quot _) a) = case argsToList a of
      [MkErasedExpr lhs, MkErasedExpr rhs] => andB (isEpochMillisNow lhs) (is86400000 rhs)
      _ => False
    isQuotDay _ = False

    isEpochDay : Expr {r} ctx t -> Bool
    isEpochDay (EApply (FnCast _ TyInt4) a) = case argsToList a of
      [MkErasedExpr q] => isQuotDay q
      _ => False
    isEpochDay e = isQuotDay e
isTxUtcDateExpr _ = False

sourceOf : Expr {r} ctx tp -> TermSource ctx
sourceOf (EParam p _) = SourceParam p
sourceOf (EClaim c) = SourceClaim c
sourceOf (ECol r c) = SourceCol r c
sourceOf (ELit _ lit) = case litPgText lit of
  Found t => SourceConst t
  Missing => SourceOther
sourceOf e = if isTxUtcDateExpr e then SourceTxUtcDate else SourceOther

-- The attribute at a position its field type is found at.
attributeAt : (fs : List (Attribute r)) -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> (Attribute r)
attributeAt [] _ Refl impossible
attributeAt (f :: _) Z _ = f
attributeAt (_ :: fs) (S n) prf = attributeAt fs n prf

-- The attribute a column of a heading is.
colAttribute : (h : (Heading r)) -> ColIx {r} h tp -> (Attribute r)
colAttribute h (MkColIx pos _ prf) = attributeAt (attributes h) pos prf

-- What a row of a region's context is, the region read with no correlation row (a write's input): one of its atoms,
-- or one of its builtins.
data RowAt : List (Heading r) -> Heading r -> Type where
  RowOfAtom : Atom {r} renv [] h -> RowAt renv h
  RowOfBuiltin : RowAt renv h

atomAtRow : Atoms {r} renv [] out -> RowIx out h -> RowAt renv h
atomAtRow AtomsNil (MkRowIx _ Refl) impossible
atomAtRow (AtomsSnoc _ a) (MkRowIx Z Refl) = RowOfAtom a
atomAtRow (AtomsSnoc rest _) (MkRowIx (S n) prf) = atomAtRow rest (MkRowIx n prf)
atomAtRow (AtomsBuiltin _ _ hd) (MkRowIx Z Refl) = RowOfBuiltin
atomAtRow (AtomsBuiltin rest _ hd) (MkRowIx (S n) prf) = atomAtRow rest (MkRowIx n prf)

-- A column of the one row of a one-row context (a change's assignment reads its input row alone).
onlyRowCol : RowIx {r} [h] h' -> ColIx h' tp -> ColIx h tp
onlyRowCol (MkRowIx Z Refl) c = c
onlyRowCol (MkRowIx (S _) Refl) _ impossible

-- How a change's input reads its program's lets for a lock key: each by its split read (their numbers, the latest let
-- first, as the relation environment lists them; the write function's own lock statement reads them), or not at all (a founding's key is read off the call's inputs
-- alone).
data LetRows = LetsAsReads (List Nat) | LetsUnread

-- The lock key term of an input column: what feeds it, where the input states it as a parameter, a claim, a rows
-- parameter's field, or a let's column where the let's rows are a read's (`LetsAsReads ns`: the let at relation position
-- p is split read p of ns). A key read by a split read of the change's own is that read's column.
inputTerm : {0 t : TypeSpelling} -> LetRows -> (input : Rel {r} ls [] h) -> ColIx h tp -> Lookup (KeyTerm t)
inputTerm lets (Join _ atoms _ proj _ _) (MkColIx pos _ prf) = case sourceOf (projAt proj pos prf) of
  SourceParam p => Found (KeyParam p)
  SourceClaim c => Found (claimKey c)
  SourceConst t => Found (KeyConst t)
  SourceTxUtcDate => Found KeyTxUtcDate
  SourceCol r c => case atomAtRow atoms r of
    RowOfAtom (AtomRows (RowsOfParam p) hd) => Found (KeyBatchField p (attrNameText (attributeName (colAttribute hd c))))
    -- a nested read's parent rows feed no write
    RowOfAtom (AtomRows RowsOfParent _) => Missing
    -- the tuples a write added feed no change of its own stratum
    RowOfAtom (AtomRows (RowsAdded _) _) => Missing
    RowOfAtom (AtomRel _) => Missing
    RowOfAtom (AtomDerived _) => Missing
    RowOfAtom (AtomLet hd ix) => case lets of
      LetsAsReads ns => mapLookup (\n => KeyFromRead n (attrNameText (attributeName (colAttribute hd c)))) (indexList (letPos ix) ns)
      LetsUnread => Missing
    RowOfAtom (AtomValues _ _) => Missing
    RowOfAtom (AtomCall _ _ _) => Missing
    RowOfBuiltin => Missing
  SourceOther => Missing
inputTerm _ _ _ = Missing

-- The assignment's term at a target position.
assignedAt : Assignment {r} ctx fs -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> TermSource ctx
assignedAt AssignNil _ Refl impossible
assignedAt (AssignFrom e _) Z _ = sourceOf e
assignedAt (AssignFilled _) Z _ = SourceOther
assignedAt (AssignStamped _ _) Z _ = SourceOther
assignedAt (AssignChecked _ _) Z _ = SourceOther
assignedAt (AssignNow _ _) Z _ = SourceOther
assignedAt (AssignKept _) Z _ = SourceOther
assignedAt (AssignFrom _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignFilled rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignStamped _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignChecked _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignNow _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignKept rest) (S n) prf = assignedAt rest n prf

-- A pin on a column whose value is known before any table read (lock point 0):
-- a scalar parameter, a claim, a literal constant, the transaction's UTC date, or a field of a relation parameter.
data KeyPin : Type where
  PinParam : (param : String) -> (slot : TypeSpelling) -> KeyPin
  PinClaim : (claim : String) -> (slot : TypeSpelling) -> KeyPin
  PinConst : (literal : PgText) -> (slot : TypeSpelling) -> KeyPin
  PinTxUtcDate : (slot : TypeSpelling) -> KeyPin
  PinBatchField : (batch : String) -> (field : String) -> (slot : TypeSpelling) -> KeyPin

pinTag : KeyPin -> Bits8
pinTag (PinParam _ _) = 0
pinTag (PinClaim _ _) = 1
pinTag (PinConst _ _) = 2
pinTag (PinTxUtcDate _) = 3
pinTag (PinBatchField _ _ _) = 4

Eq KeyPin where
  PinParam a ta == PinParam b tb = andB (a == b) (ta == tb)
  PinClaim a ta == PinClaim b tb = andB (a == b) (ta == tb)
  PinConst a ta == PinConst b tb = andB (a.raw == b.raw) (ta == tb)
  PinTxUtcDate ta == PinTxUtcDate tb = ta == tb
  PinBatchField a f ta == PinBatchField b g tb = andB (a == b) (andB (f == g) (ta == tb))
  _ == _ = False

-- Scalar pins (PinParam, PinClaim, PinConst, PinTxUtcDate) sort before PinBatchField so a column equated to both
-- prefers a single fixed lock (NoRows) over per-row batch locks.
Ord KeyPin where
  compare (PinParam a ta) (PinParam b tb) = case compare a b of { EQ => compare (spellingText ta) (spellingText tb); o => o }
  compare (PinClaim a ta) (PinClaim b tb) = case compare a b of { EQ => compare (spellingText ta) (spellingText tb); o => o }
  compare (PinConst a ta) (PinConst b tb) = case compare a.raw b.raw of { EQ => compare (spellingText ta) (spellingText tb); o => o }
  compare (PinTxUtcDate ta) (PinTxUtcDate tb) = compare (spellingText ta) (spellingText tb)
  compare (PinBatchField a f ta) (PinBatchField b g tb) =
    case compare a b of
      EQ => case compare f g of { EQ => compare (spellingText ta) (spellingText tb); o => o }
      o => o
  compare a b = compare (pinTag a) (pinTag b)

pinSpelling : KeyPin -> TypeSpelling
pinSpelling (PinParam _ t) = t
pinSpelling (PinClaim _ t) = t
pinSpelling (PinConst _ t) = t
pinSpelling (PinTxUtcDate t) = t
pinSpelling (PinBatchField _ _ t) = t

keyTermOfPin : {0 t : TypeSpelling} -> KeyPin -> KeyTerm t
keyTermOfPin (PinParam p _) = KeyParam p
keyTermOfPin (PinClaim cl _) = KeyClaim cl
keyTermOfPin (PinConst lit _) = KeyConst lit
keyTermOfPin (PinTxUtcDate _) = KeyTxUtcDate
keyTermOfPin (PinBatchField b f _) = KeyBatchField b f

-- Whether every row-drawn term of a key draws from at most one source (matching Analysis.LockId.keySourceOf),
-- so Lower.Locks never hits KeyFromMixedSources on a multi-column group key.
data PinSource = SrcNone | SrcBatch String | SrcRead Nat | SrcMixed

joinPinSource : PinSource -> PinSource -> PinSource
joinPinSource SrcMixed _ = SrcMixed
joinPinSource _ SrcMixed = SrcMixed
joinPinSource SrcNone s = s
joinPinSource s SrcNone = s
joinPinSource (SrcBatch a) (SrcBatch b) = if a == b then SrcBatch a else SrcMixed
joinPinSource (SrcRead a) (SrcRead b) = if a == b then SrcRead a else SrcMixed
joinPinSource _ _ = SrcMixed

keySingleSource : GroupKey -> Bool
keySingleSource k = case foldl (\acc, (_ ** term) => joinPinSource acc (src term)) SrcNone (keyTermsOf k.terms) of
  SrcMixed => False
  _ => True
  where
    src : KeyTerm t -> PinSource
    src (KeyBatchField b _) = SrcBatch b
    src (KeyFromRead n _) = SrcRead n
    src _ = SrcNone

-- How a change finds the input row a key term reads: by the input itself, or by its split read, carrying the
-- statically pinned output columns of `c.input` (parameters, claims, and batch fields propagated through joins,
-- lets, antijoins, semijoins, and derived relations) so lock keys known at call entry never degrade to `KeyFromRead`.
data InputRows = ByInput LetRows (List (Nat, KeyPin)) | BySplitRead LetRows (List (Nat, KeyPin)) Nat

-- The key term a target column is written from.
keyTermAt : {k : TypeSpelling} -> InputRows -> (c : Write.Change r ls) -> ColIx {r} c.targetHeading tp -> Lookup (KeyTerm k)
keyTermAt rows c (MkColIx pos _ prf) = case assignedAt c.assignment pos prf of
  SourceParam p => Found (KeyParam p)
  SourceClaim cl => Found (claimKey cl)
  SourceConst lit => Found (KeyConst lit)
  SourceTxUtcDate => Found KeyTxUtcDate
  SourceCol r col =>
    let inCol = onlyRowCol r col
        outPins = case rows of
          ByInput _ ps => ps
          BySplitRead _ ps _ => ps
        pinned = case lookupAssoc (colPos inCol) outPins of
          Found pin => if pinSpelling pin == k then Found (keyTermOfPin {t = k} pin) else Missing
          Missing => Missing
     in case pinned of
          Found term => Found term
          Missing => case rows of
            BySplitRead _ _ n => Found (KeyFromRead n (attrNameText (attributeName (colAttribute c.inputHeading inCol))))
            ByInput lets _ => inputTerm lets c.input inCol
  SourceOther => Missing

-- A key as a change writes it: the terms its target's columns at `positions` (in order) are written from, at the
-- slot types `tys`, or Missing where one of them is no parameter, claim or input field. If a composite key mixes a
-- batch-field pin with a split-read column, fall back to the split read alone so every row-drawn term shares one source.
keyAt : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (tys : NonEmpty TypeSpelling)
     -> NonEmpty Nat -> Outcome (Lookup GroupKey)
keyAt s rows c tys positions = andThen (gatherAll leadCol (neToList positions)) (\cols =>
    andThen (mapOutcome (mapLookup (MkGroupKey tys)) (tupleAt rows (neToList tys) cols)) (\res =>
      case res of
        Found key =>
          if keySingleSource key then Done (Found key)
          else case rows of
            BySplitRead lets _ n =>
              andThen (mapOutcome (mapLookup (MkGroupKey tys)) (tupleAt (BySplitRead lets [] n) (neToList tys) cols)) (\res2 =>
                Done (case res2 of { Found k2 => if keySingleSource k2 then Found k2 else Missing; Missing => Missing }))
            _ => Done Missing
        Missing => Done Missing))
  where
    -- a column position of the relation as a column of the change's target, its heading
    leadCol : Nat -> Outcome (tp ** ColIx {r = rosterOf (envOf s)} c.targetHeading tp)
    leadCol pos = case lookupColAt c.targetHeading pos of
      ColFound t i => Done (t ** i)
      ColMissing => Internal (MkIce InAnalysisCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
    -- the key at its slot types, each column of its slot's type (the checker typed them alike), or none where a
    -- column's term is no parameter, claim or input field
    tupleAt : InputRows -> (ks : List TypeSpelling) -> List (tp ** ColIx {r = rosterOf (envOf s)} c.targetHeading tp) -> Outcome (Lookup (KeyTuple ks))
    tupleAt _ [] [] = Done (Found KNil)
    tupleAt rws (k :: ks) ((tp ** i) :: cols) = if spellTy (envOf s) tp == k
      then (case keyTermAt {k} rws c i of
        Found t => mapOutcome (mapLookup (t :&)) (tupleAt rws ks cols)
        Missing => Done Missing)
      else Internal (MkIce InAnalysisCatalogue (Mistyping (TermType k (spellTy (envOf s) tp))))
    tupleAt _ _ _ = Internal (MkIce InAnalysisCatalogue (LengthsDiffer PairArguments (SubjectRelation (relRefName c.target))))

-- A group's key as a change writes it: the terms its relation's lead columns (the group's key, in its order) are
-- written from, at the group key's slot types.
groupKeyOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation)
          -> (g : Decl (envOf s) KLockGroup) -> NonEmpty (Column s r) -> Outcome (Lookup GroupKey)
groupKeyOf s rows c r g lead = keyAt s rows c (neMap (spellTy (envOf s)) (groupKey s g)) (neMap columnPos lead)

||| A set-wise check over a derived parent locked at its paired values (its own key, `ConstraintKey`, one lock per value):
||| the relations its child's rows are written at those values through (`childAt`: the child table at its paired
||| columns, or each table a derived child's arms hold them at, Logical.Definitions armColumns); and each relation the parent's
||| definition reads under an antijoin or below an aggregation, or that is not insert-only (a write of it can remove a
||| parent row), at the columns its arms hold the paired attributes at. An insert-only relation read only positively is
||| no lock's: its rows only arrive, so no probe's find is undone by them. A writer inserting into such a
||| relation binds the check's key at the terms it writes those columns from, and the child's writer binds it, for its
||| probe's reads of them, at the terms it writes its paired columns from, so the two meet at the values both touch and
||| calls at disjoint values take disjoint locks. A relation an arm projects a paired attribute of from no plain column,
||| two arms project from two column lists, or whose columns leave its primary key (an insert's key wait then reaches a
||| row at other values) is bound by no one: its relation's own lock serializes it.
record ParentKeying where
  constructor MkParentKeying
  ref : ConstraintRef
  child : QualName
  parent : QualName
  slots : NonEmpty TypeSpelling
  childAt : List (QualName, NonEmpty Nat)
  readsAt : List (QualName, NonEmpty Nat)

-- Each found, or Missing.
neFound : (a -> Lookup b) -> NonEmpty a -> Lookup (NonEmpty b)
neFound f (MkNonEmpty x xs) = case (f x, go xs) of
    (Found y, Found ys) => Found (MkNonEmpty y ys)
    _ => Missing
  where
    go : List a -> Lookup (List b)
    go [] = Found []
    go (z :: zs) = case (f z, go zs) of
      (Found y, Found ys) => Found (y :: ys)
      _ => Missing

-- Each element's lookup, where every one is found.
foundAll : (a -> Lookup b) -> List a -> Lookup (List b)
foundAll _ [] = Found []
foundAll f (x :: xs) = case (f x, foundAll f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

||| The checks of a schema that lock at their paired values (`ParentKeying`): each set-wise check probed through its
||| parent's definition, its child a table or a derived relation whose arms hold its paired columns at tables (childAt),
||| neither side selected, its sides typing every pair alike (the two writers' key terms frame one value as one lock id),
||| keyed at the pairs every arm of its parent's definition (and of a derived child's) holds at a relation's plain column
||| (Logical.Definitions armColumns: through lets, existence tests and an aggregation's group key), at least one; a
||| check whose arms hold none locks by relation.
parentKeyings : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List ParentKeying
parentKeyings s d = concatMap keying
  where
    slotAt : Decl (envOf s) KRelation -> Nat -> Lookup TypeSpelling
    slotAt r pos = case lookupColAt (heading (envOf s) r) pos of
      ColFound t _ => Found (spellTy (envOf s) t)
      ColMissing => Missing

    withinKey : QualName -> NonEmpty Nat -> Bool
    withinKey q cs = case relationNamed s q of
      Found r => let MkNonEmpty pk _ = keyPositions s r in all (\c => elem c (neToList pk)) (neToList cs)
      Missing => False

    -- a relation the arms read keyed where every arm reading it projects the paired attributes from one column list
    keyedAt : List (QualName, NonEmpty Nat) -> QualName -> List (QualName, NonEmpty Nat)
    keyedAt arms q = case filter (\(x, _) => x == q) arms of
      ((_, cs) :: more) =>
        if andB (all (\(_, ds) => neToList ds == neToList cs) more) (withinKey q cs) then [(q, cs)] else []
      [] => []

    -- whether a write of `q` can remove a parent row: the definition reads it under an antijoin or below an
    -- aggregation (Logical.Definitions.sideReadsOf), or it is no insert-only relation (its deletes and updates take rows
    -- away). A relation read only positively whose rows only arrive gives parent rows that only arrive, so no write of it
    -- undoes a probe's find: it binds no lock (implied constraint, no check emitted).
    canRemove : SetWiseCheck s -> QualName -> Bool
    canRemove k q =
      orB (any (\(x, how) => andB (x == q) (how /= ReadsPositively)) (sideReadsOf d (declName (envOf s) (checkParent k))))
          (case relationNamed s q of
             Found r => case definition s r of
               BaseInsertOnly _ => False
               _ => True
             Missing => True)

    -- the pairs every arm holds at a relation's plain column: the check is keyed at those (a coarser key than all its
    -- pairs, each lock covering every value of the others), so a pair an arm computes (a literal, an aggregate) leaves
    -- the key, never the check unkeyed
    heldPairs : DefinitionOf (rosterOf (envOf s)) -> NonEmpty (Nat, Nat) -> List (Nat, Nat)
    heldPairs def pairs = filter (\(_, pp) => isFound (armColumns (MkNonEmpty pp []) def.defBody)) (neToList pairs)

    -- the relations the child's rows are written at the paired columns through: the child table itself, or each table
    -- a derived child's arms hold every paired column at (keyed as the parent's reads are); none where a derived
    -- child's arms hold them at no table
    childTables : SetWiseCheck s -> Lookup (DefinitionOf (rosterOf (envOf s))) -> NonEmpty (Nat, Nat) -> List (QualName, NonEmpty Nat)
    childTables k Missing pairs = [(declName (envOf s) (checkChild k), neMap fst pairs)]
    childTables _ (Found cdef) pairs = case armColumns (neMap fst pairs) cdef.defBody of
      Found arms => concatMap (keyedAt arms) (nub (map fst arms))
      Missing => []

    keyedOn : SetWiseCheck s -> Lookup (DefinitionOf (rosterOf (envOf s))) -> DefinitionOf (rosterOf (envOf s)) -> NonEmpty (Nat, Nat) -> List ParentKeying
    keyedOn k cdef def pairs =
      case (neFound (slotAt (checkParent k) . snd) pairs, neFound (slotAt (checkChild k) . fst) pairs, armColumns (neMap snd pairs) def.defBody, childTables k cdef pairs) of
        (Found ps, Found cs, Found arms, childAt@(_ :: _)) =>
          if neToList ps == neToList cs
            then [MkParentKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) ps childAt
                                 (concatMap (keyedAt arms) (filter (canRemove k) (nub (map fst arms))))]
            else []
        _ => []

    -- the pairs both sides hold: every arm of the parent's definition at a table's plain column, and a derived child's
    -- every arm at one (a table child holds each at its own column)
    keyed : SetWiseCheck s -> Lookup (DefinitionOf (rosterOf (envOf s))) -> DefinitionOf (rosterOf (envOf s)) -> List ParentKeying
    keyed k cdef def = case filter (childHolds cdef) (heldPairs def (pairedPositions k)) of
      [] => []
      (pr :: prs) => keyedOn k cdef def (MkNonEmpty pr prs)
      where
        childHolds : Lookup (DefinitionOf (rosterOf (envOf s))) -> (Nat, Nat) -> Bool
        childHolds Missing _ = True
        childHolds (Found c) (cp, _) = isFound (armColumns (MkNonEmpty cp []) c.defBody)

    keying : SetWiseCheck s -> List ParentKeying
    keying k = case checkObligation k of
      ProbeThroughDefinitions =>
        case (lookupMap (declName (envOf s) (checkParent k)) d, sideReads (checkChildRows k), sideReads (checkParentRows k)) of
          (Found def, [], []) => keyed k (lookupMap (declName (envOf s) (checkChild k)) d) def
          _ => []
      ProbeArrivals => []
      ProbeBothWays _ => []
      ProbeAdvances => []

-- The check's key bound at a key, where one is found.
keyBinding : ConstraintRef -> Lookup GroupKey -> List GroupBinding
keyBinding ref (Found key) = [MkGroupBinding (ConstraintKey ref) key]
keyBinding _ Missing = []

-- The checks' keys an insert into a relation their parents' definitions read, or their children's rows are written
-- through (childAt), binds, at the terms it writes their columns from (`ParentKeying`): the parent's side meets the
-- arrivals' probe, the child's the leavers' probe, at the values both touch. Any other change binds none (an update or
-- a deletion moves rows between values).
parentBindings : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List ParentKeying -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> Outcome (List GroupBinding)
parentBindings s keyings rows c = case c.op of
  InsertOp _ => mapOutcome concat (gatherAll one [ (k.ref, k.slots, cs) | k <- keyings, (q, cs) <- written k, q == relRefName c.target ])
  PutOp => Done []
  UpdateOp => Done []
  DeleteOp => Done []
  DeleteUnderOp _ => Done []
  where
    one : (ConstraintRef, NonEmpty TypeSpelling, NonEmpty Nat) -> Outcome (List GroupBinding)
    one (ref, tys, cs) = mapOutcome (keyBinding ref) (keyAt s rows c tys cs)
    -- the relations a check is keyed at, each once: its parent's reads, then its child's rows' tables
    written : ParentKeying -> List (QualName, NonEmpty Nat)
    written k = k.readsAt ++ filter (\(x, _) => not (any (\(y, _) => y == x) k.readsAt)) k.childAt

||| Whether a key's terms draw on rows (a batch input's or a split read's): its lock ids are one a row.
export
keyDrawsRows : GroupKey -> Bool
keyDrawsRows k = any (\(_ ** t) => case t of { KeyBatchField _ _ => True; KeyFromRead _ _ => True; _ => False }) (keyTermsOf k.terms)

||| A group key's grain: its terms at the grain's positions, in the grain's order; none where a position is past the
||| key's end (Check.Catalogue's grain is positions of the group's key, which the key's terms follow one for one).
export
grainKey : GroupKey -> NonEmpty Nat -> Lookup GroupKey
grainKey k (MkNonEmpty i is) =
  let terms = keyTermsOf k.terms in
  readThen (termAt terms i) (\(t ** x) =>
    mapLookup (\rest => let (ts ** tup) = tupleOf rest in MkGroupKey (MkNonEmpty t ts) (x :& tup))
      (traverseLookup (termAt terms) is))
  where
    tupleOf : List (u ** KeyTerm u) -> (ts ** KeyTuple ts)
    tupleOf [] = ([] ** KNil)
    tupleOf ((u ** y) :: more) = let (us ** tup) = tupleOf more in (u :: us ** y :& tup)

    termAt : List (u ** KeyTerm u) -> Nat -> Lookup (u ** KeyTerm u)
    termAt [] _ = Missing
    termAt (y :: _) Z = Found y
    termAt (_ :: ys) (S n) = termAt ys n

    traverseLookup : (Nat -> Lookup b) -> List Nat -> Lookup (List b)
    traverseLookup _ [] = Found []
    traverseLookup f (n :: ns) = readThen (f n) (\y => mapLookup (y ::) (traverseLookup f ns))

||| How many values a grain of these attribute types takes: the product of each type's, where every one has finitely
||| many (an enumeration's labels, a boolean's two), else unbounded.
export
grainDomain : (s : CheckedSchema) -> NonEmpty (ScalarTy (rosterOf (envOf s))) -> GrainDomain
grainDomain s tys = foldl times (FiniteGrain 1) (map values (neToList tys))
  where
    values : ScalarTy (rosterOf (envOf s)) -> GrainDomain
    values TyBool = FiniteGrain 2
    values (TyEnum d) = FiniteGrain (length (enumLabels (envOf s) (MkDecl d)))
    values _ = OpenGrain
    times : GrainDomain -> GrainDomain -> GrainDomain
    times (FiniteGrain a) (FiniteGrain b) = FiniteGrain (a * b)
    times _ _ = OpenGrain

-- The declared lock group and lead columns of a base relation: both mutable relations and insert-only relations
-- clocked under a lock group (`g.relationUnder`).
declaredGroupOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Lookup (Decl (envOf s) KLockGroup, NonEmpty (Column s r))
declaredGroupOf s r = case definition s r of
  BaseMutable g lead => Found (g, lead)
  BaseInsertOnly (ClockedUnder g lead) => Found (g, lead)
  BaseInsertOnly ClockedOwn => Missing
  DerivedBody _ => Missing
  ImportedFrom _ => Missing

-- Pure lookup variant of `groupBindingsAt` for read and probe binding extraction.
groupBindingsFor : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> GroupKey -> Lookup (List GroupBinding)
groupBindingsFor s g key = let e = lockGroupEntry s g in case e.locking of
  ByKey => Found [MkGroupBinding (Declared (declName (envOf s) g)) key]
  ByGrain grain => case grainKey key (neMap finToNat grain) of
    Missing => Missing
    Found gkey =>
      let at = MkGroupBinding (GrainOf (declName (envOf s) g) (grainDomain s (neMap (\i => snd (grainAttributeAt e.key i)) grain))) gkey
       in Found (if keyDrawsRows key then [at] else [MkGroupBinding (Declared (declName (envOf s) g)) key, at])

-- A lock group's bindings at a key: a keyed group binds its key; a bulk group binds its grain at the key's grain, and
-- its key beside it only where the key is one a call (its terms no row's): a key a batch's rows draw is never offered,
-- so no plan locks a row.
groupBindingsAt : (s : CheckedSchema) -> QualName -> Decl (envOf s) KLockGroup -> GroupKey -> Outcome (List GroupBinding)
groupBindingsAt s subject g key = case groupBindingsFor s g key of
  Found bs => Done bs
  Missing => Internal (MkIce InAnalysisCatalogue (PastItsEnd MColumn (SubjectRelation subject)))

-- The lock group a change's rows lie in (its relation's checked definition: a mutable relation's group, or an
-- insert-only relation clocked under a group), bound at the terms the key columns leading with the group's key are
-- written from: every row it touches lies in the group's instance at that key. A change no term binds wholly binds
-- nothing.
bindingOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation) -> Outcome (List GroupBinding)
bindingOf s rows c r = case declaredGroupOf s r of
  Found (g, lead) =>
    andThen (groupKeyOf s rows c r g lead) (\k => case k of { Found key => groupBindingsAt s (relRefName c.target) g key; Missing => Done [] })
  Missing => Done []

-- Bind a change's declared lock group via `bindingOf` (covers both `BaseMutable` and `BaseInsertOnly (ClockedUnder ...)`
-- uniformly for pre-state outcome arms and keyed `LoadWrite` concurrency).
changeBindingOf : TotalMap QualName () -> (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows
               -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation) -> Outcome (List GroupBinding)
changeBindingOf _ s rows c r = bindingOf s rows c r

||| A set-wise check whose probes lock its parent's rows (Plan.Catalogue's locking probe: ProbeBothWays, a table parent
||| that may lose rows), every pair read as its value on both sides and typed alike (a side's row-local selection only
||| narrows the rows touched, never widening outside the paired values' lock group): `pairs` holds each pair's child and
||| parent positions. Each of the check's probes binds its relation's declared lock group where the paired columns give
||| its key, so two calls meet at the values both touch: a keyed lock, never the relation's. The check's own key binds
||| nothing: the row lock its probes take holds the law (RowLockEPQ).
record LockedKeying where
  constructor MkLockedKeying
  ref : ConstraintRef
  child : QualName
  parent : QualName
  pairs : NonEmpty (Nat, Nat)
  childCols : List Nat
  parentCols : List Nat

||| The checks of a schema whose probes lock their parent's rows at their paired values (`LockedKeying`).
lockedKeyings : (s : CheckedSchema) -> List (SetWiseCheck s) -> List LockedKeying
lockedKeyings s = concatMap keying
  where
    slotAt : Decl (envOf s) KRelation -> Nat -> Lookup TypeSpelling
    slotAt r pos = case lookupColAt (heading (envOf s) r) pos of
      ColFound t _ => Found (spellTy (envOf s) t)
      ColMissing => Missing

    plainPair : SetWiseCheck s -> ProbePair -> List (Nat, Nat)
    plainPair k (MkProbePair ca AsValue pa AsValue) = case (slotAt (checkParent k) pa, slotAt (checkChild k) ca) of
      (Found pt, Found ct) => if pt == ct then [(ca, pa)] else []
      _ => []
    plainPair _ _ = []

    keyed : SetWiseCheck s -> List LockedKeying
    keyed k = case concatMap (plainPair k) (neToList (probePairs k)) of
      (p0 :: ps) =>
        let allPairs = neToList (pairedPositions k)
            cCols = nub (map fst allPairs ++ sideReads (checkChildRows k))
            pCols = nub (map snd allPairs ++ sideReads (checkParentRows k)) in
        [MkLockedKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) (MkNonEmpty p0 ps) cCols pCols]
      [] => []

    keying : SetWiseCheck s -> List LockedKeying
    keying k = case checkObligation k of
      ProbeBothWays _ => keyed k
      ProbeArrivals => keyed k
      ProbeAdvances => keyed k
      ProbeThroughDefinitions => []

||| The declared lock group a probe's relation `r` lies in at the paired values, read off the change `c` that brings them:
||| `r` a mutable or group-clocked relation whose group's key columns are each paired (`at` maps a position of `r` to the
||| position of `c`'s target the pair lands it on), its key the terms `c` writes those positions from; none otherwise.
pairedGroupOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> (r : Decl (envOf s) KRelation)
             -> (at : Nat -> Lookup Nat) -> Outcome (List GroupBinding)
pairedGroupOf s rows c r at = case declaredGroupOf s r of
  Found (g, lead) => pairFor g lead
  Missing => Done []
  where
    pairFor : Decl (envOf s) KLockGroup -> NonEmpty (Column s r) -> Outcome (List GroupBinding)
    pairFor g lead = case neFound (at . columnPos) lead of
      Found ps => andThen (keyAt s rows c (neMap (spellTy (envOf s)) (groupKey s g)) ps)
                    (\k => case k of { Found key => groupBindingsAt s (relRefName c.target) g key; Missing => Done [] })
      Missing => Done []

||| The write-once lock group a change founds keys of (its relation clocked under a group whose first insert is
||| writeOnce, v1's sealed unit), with its relation's lead columns (the group's key, in the group key's order); no
||| founding for any other relation. The keys founded are the lead values of the rows the change's statement adds
||| (Lower.Founding reads them off its RETURNING capture), never the keys it was sent: a row a conflict skips founds
||| nothing.
public export
data Founds : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  FoundsNone : Founds s r
  FoundsAt : (g : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> Founds s r

export
foundingOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Founds s r
foundingOf s r = case definition s r of
  BaseInsertOnly (ClockedUnder g lead) => case lockGroupFirstInsert s g of
    FirstInsertWriteOnce => FoundsAt g lead
    FirstInsertAny => FoundsNone
  _ => FoundsNone

-- Whether a change's input is one row: a region of no atom (its parameters).
oneRow : Rel {r} renv [] h -> Bool
oneRow (Join _ AtomsNil _ _ _ _) = True
oneRow _ = False

-- The stored non-key positions directly written by a keyed update (AssignFrom and AssignNow alone, excluding computed
-- AssignFilled and unchanged AssignKept columns).
export
updateDirectPositions : Write.Change r ls -> List Nat
updateDirectPositions c = go Z c.assignment
  where
    key : List Nat
    key = let MkNonEmpty pk _ = relRefKeys c.target in neToList pk
    go : Nat -> Assignment {r} ctx fs -> List Nat
    go _ AssignNil = []
    go i (AssignFrom _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignNow _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignFilled rest) = go (S i) rest
    go i (AssignStamped _ rest) = go (S i) rest
    go i (AssignChecked _ rest) = go (S i) rest
    go i (AssignKept rest) = go (S i) rest

-- Every column position of `r` whose value an `UpdateOp` can change: the stored non-key columns it assigns directly,
-- plus any computed column of `r` whose stored inputs intersect those directly assigned columns.
export
effectiveUpdatePositions : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> Write.Change (rosterOf (envOf s)) ls -> List Nat
effectiveUpdatePositions s r c =
  let direct = updateDirectPositions c
      derived = concatMap (\col => case columnRole s col of
                    Computed _ => if any (\p => elem p direct) (colTouchPositions s r col) then [columnPos col] else []
                    _ => []) (neToList (columns s r))
  in nub (direct ++ derived)

-- The set positions of a change (by heading position): its assignment's from-input and filled ones, keys aside.
setPositions : Write.Change r ls -> List Nat
setPositions c = go Z c.assignment
  where
    key : List Nat
    key = let MkNonEmpty pk _ = relRefKeys c.target in neToList pk
    go : Nat -> Assignment {r} ctx fs -> List Nat
    go _ AssignNil = []
    go i (AssignFrom _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignFilled rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignStamped _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignChecked _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignNow _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignKept rest) = go (S i) rest

-- The lead column positions of a relation's declared lock group (mutable or clocked under a group), or empty.
leadPositions : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List Nat
leadPositions s r = case declaredGroupOf s r of
  Found (_, lead) => map columnPos (neToList lead)
  Missing => []

-- Plain column positions of a unique index (excluding sum-arm-only terms).
plainUniqueCols : UniqueIndex s r -> List Nat
plainUniqueCols ix = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms)

-- Whether a unique index is a declared or partial secondary unique index (excluding primary and reference-implied supersets).
isSecondaryUnique : UniqueIndex s r -> Bool
isSecondaryUnique ix = case ix.origin of
  UniquePrimary => False
  UniqueImplied _ => False
  UniqueDeclared _ _ => True
  UniqueSelected _ => True

-- Whether an index's plain equality columns include every lead column of the relation's declared lock group.
coversLead : List Nat -> List Nat -> Bool
coversLead leadPos eqs = andB (not (isNil leadPos)) (all (\p => elem p eqs) leadPos)

-- Plain-column secondary unique index with its constraint ref, column positions, and slot type spellings.
plainUniqueWithRef : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UniqueIndex s r
                  -> Lookup (ConstraintRef, NonEmpty Nat, NonEmpty TypeSpelling)
plainUniqueWithRef s r ix = case ix.origin of
  UniqueDeclared d _ => fromDecl (declaredRef s d)
  UniqueSelected d => fromDecl (declaredRef s d)
  _ => Missing
  where
    slotAt : Column s r -> Lookup TypeSpelling
    slotAt col = case lookupColAt (heading (envOf s) r) (columnPos col) of
      ColFound tp _ => Found (spellTy (envOf s) tp)
      ColMissing => Missing
    fromDecl : ConstraintRef -> Lookup (ConstraintRef, NonEmpty Nat, NonEmpty TypeSpelling)
    fromDecl ref = case allPlainKeyTerms ix.terms of
      Missing => Missing
      Found cols => mapLookup (\tys => (ref, neMap columnPos cols, tys)) (neFound slotAt cols)

-- All plain-column cross-group secondary unique indexes on `r` (whose equality columns do not cover `r`'s declared lock group lead).
crossPlainUniques : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (ConstraintRef, NonEmpty Nat, NonEmpty TypeSpelling)
crossPlainUniques s r =
  let leadPos = leadPositions s r
      secs = filter (\ix => andB (isSecondaryUnique ix) (not (coversLead leadPos (plainUniqueCols ix)))) (uniqueIndexesOf s r)
   in concatMap (\ix => case plainUniqueWithRef s r ix of { Found u => [u]; Missing => [] }) secs

-- Which unique/exclusion index slots an insert enters: PK only (`KeySlotOnly`), secondary/overlap indexes all
-- covering the relation's declared lock group's lead (`GroupScopedUnique`), plain-column cross-group secondary unique
-- indexes (`KeyableSecondaryUnique refs`, serializable per key in Tier 2), or unkeyable cross-group secondary/overlap
-- indexes (`WithSecondaryUnique`, serialized only by `RelationLock`).
uniqueSlotsOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> UniqueSlots
uniqueSlotsOf s r =
  let secs = filter isSecondaryUnique (uniqueIndexesOf s r)
      ovs = overlapKeys s r
      leadPos = leadPositions s r
      crossU = filter (\ix => not (coversLead leadPos (plainUniqueCols ix))) secs
      crossO = filter (\ov => not (coversLead leadPos (map columnPos ov.equal))) ovs
   in if andB (isNil secs) (isNil ovs) then KeySlotOnly
      else if andB (isNil crossU) (isNil crossO) then GroupScopedUnique
      else if isNil crossO then case foundAll (plainUniqueWithRef s r) crossU of
        Found ((ref0, _, _) :: more) => KeyableSecondaryUnique (MkNonEmpty ref0 (map fst more))
        _ => WithSecondaryUnique
      else WithSecondaryUnique

-- The positions of a relation a unique index, exclusion index, or reference reads: every primary/secondary/partial
-- unique index's columns (and partial-index predicate columns, expanded through computed inputs), every overlap key's
-- equality and range columns, and those an inclusion lands on (each native inclusion into it, and each set-wise check
-- whose parent it is).
keyColumns : (s : CheckedSchema) -> List (SetWiseCheck s) -> (r : Decl (envOf s) KRelation) -> List Nat
keyColumns s checks r =
  concatMap (uniqueTouchPositions s r) (uniqueIndexesOf s r)
    ++ concatMap (overlapTouchPositions s r) (overlapKeys s r)
    ++ concatMap native (inclusionsIn s r)
    ++ concatMap probed checks
  where
    native : CheckedInclusion s -> List Nat
    native (NativeInclusion i) = map (\pr => columnPos pr.parentColumn) (neToList (nativePairs i))
    native (SetWise _) = []
    probed : SetWiseCheck s -> List Nat
    probed k = case decEqDecl (checkParent k) r of
      Yes _ => map snd (neToList (pairedPositions k))
      No _ => []

-- The reach of an update writing `set` columns on `r`: `KeyColumns` if it touches a cross-group overlap/sum-field
-- unique index (or an ungrouped key column), `KeyableUniqueColumns refs` if every touched cross-group unique index is
-- a plain-column unique index, `GroupKeyColumns` if it touches only group-scoped unique/overlap indexes or
-- FK-referenced columns on a grouped relation, else `NonKeyColumns`.
updateReachOf : (s : CheckedSchema) -> List (SetWiseCheck s) -> (r : Decl (envOf s) KRelation) -> List Nat -> UpdateReach
updateReachOf s checks r set =
  let leadPos = leadPositions s r
      secs = filter isSecondaryUnique (uniqueIndexesOf s r)
      ovs = overlapKeys s r
      crossU = filter (\ix => not (coversLead leadPos (plainUniqueCols ix))) secs
      crossO = filter (\ov => not (coversLead leadPos (map columnPos ov.equal))) ovs
      touchedCrossU = filter (\ix => any (\p => elem p set) (uniqueTouchPositions s r ix)) crossU
      touchedCrossO = filter (\ov => any (\p => elem p set) (overlapTouchPositions s r ov)) crossO
   in if not (isNil touchedCrossO) then KeyColumns
      else if not (isNil touchedCrossU) then
        case foundAll (plainUniqueWithRef s r) touchedCrossU of
          Found ((ref0, _, _) :: more) => KeyableUniqueColumns (MkNonEmpty ref0 (map fst more))
          _ => KeyColumns
      else if any (\p => elem p (keyColumns s checks r)) set
             then if isNil leadPos then KeyColumns else GroupKeyColumns
             else NonKeyColumns

-- New secondary-unique value bindings for a change writing `r` (`UniqueKey ref` at the written unique columns).
uniqueNewBindings : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows
                 -> Write.Change (rosterOf (envOf s)) ls -> (r : Decl (envOf s) KRelation) -> List Nat
                 -> Outcome (List GroupBinding)
uniqueNewBindings s rows c r touched =
  let candidates = case c.op of
        InsertOp _ => crossPlainUniques s r
        PutOp => crossPlainUniques s r
        UpdateOp =>
          let leadPos = leadPositions s r
              secs = filter (\ix => andB (isSecondaryUnique ix)
                                         (andB (not (coversLead leadPos (plainUniqueCols ix)))
                                               (any (\p => elem p touched) (uniqueTouchPositions s r ix))))
                            (uniqueIndexesOf s r) in
          concatMap (\ix => case plainUniqueWithRef s r ix of { Found u => [u]; Missing => [] }) secs
        DeleteOp => []
        DeleteUnderOp _ => [] in
  mapOutcome concat (gatherAll one candidates)
  where
    one : (ConstraintRef, NonEmpty Nat, NonEmpty TypeSpelling) -> Outcome (List GroupBinding)
    one (ref, cols, tys) = mapOutcome (\k => case k of { Found key => [MkGroupBinding (UniqueKey ref) key]; Missing => [] })
                                      (keyAt s rows c tys cols)

-- Existing secondary-unique value bindings (`UniqueExisting ref rel g`) for every cross-group plain-column secondary
-- unique index of `r`, available whenever `declBs` binds `r`'s declared lock group `Declared g`.
uniqueExistingBindings : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List GroupBinding -> List GroupBinding
uniqueExistingBindings s r declBs =
  let q = declName (envOf s) r
      cands = crossPlainUniques s r in
  concatMap (\b => case b.bindGroup of
    Declared g => map (\(ref, _, _) => MkGroupBinding (UniqueExisting ref q g) b.bindKey) cands
    _ => []) declBs

-- An upsert is an insert and a key update in one statement; a first-writer-wins insert reads the stored row back.
-- Its relation's secondary unique, partial unique, and overlap exclusion keys are indexes an insert also takes a slot in.
targetAccesses : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (SetWiseCheck s) -> (r : Decl (envOf s) KRelation)
              -> List GroupBinding -> List GroupBinding -> List GroupBinding -> Write.Change (rosterOf (envOf s)) ls
              -> NonEmpty Access
targetAccesses s checks r baseBs uNewBs uExistBs c =
  let q = MkRelRef (relRefName c.target)
      rows = if oneRow c.input then OneRow else KeyOrder
      MkNonEmpty pk _ = relRefKeys c.target
      set = case c.op of
        UpdateOp => effectiveUpdatePositions s r c
        _ => setPositions c
      reach = updateReachOf s checks r set
      slots = uniqueSlotsOf s r
      one = \bs, op => MkAccess q op bs ProgramAccess
  in case c.op of
       InsertOp RefuseConflict => MkNonEmpty (one (baseBs ++ uNewBs) (Ins rows slots)) []
       InsertOp FirstWriterWins => MkNonEmpty (one (baseBs ++ uNewBs) (Ins rows slots)) [one baseBs (KeySel allAttrs)]
       PutOp => MkNonEmpty (one (baseBs ++ uNewBs) (Ins rows slots)) [one (baseBs ++ uNewBs ++ uExistBs) (KeyUpd rows reach (attrsAt c.targetHeading (neToList pk)) (attrsAt c.targetHeading set))]
       UpdateOp => MkNonEmpty (one (baseBs ++ uNewBs ++ uExistBs) (KeyUpd rows reach (attrsAt c.targetHeading (neToList pk)) (attrsAt c.targetHeading set))) []
       DeleteOp => MkNonEmpty (one (baseBs ++ uExistBs) (KeyDel rows)) []
       -- every row under the input's lead: a predicate delete over the lead's columns, under the group's lock
       DeleteUnderOp UnderPrimaryLead => MkNonEmpty (one (baseBs ++ uExistBs) (PredDel KeyOrder (attrsAt c.targetHeading (take (length (attributes c.inputHeading)) (neToList pk))))) []
       -- every row matching a declared erasable link's secondary columns: scanned via a non-primary index, so heap row locks arrive in scan order
       DeleteUnderOp (UnderSecondaryCols cols) => MkNonEmpty (one (baseBs ++ uExistBs) (PredDel ScanOrder (attrsAt c.targetHeading (neToList cols)))) []

-- What a change does to its relation, as the delta calculus reads a program's effects.
changeEffects : Write.Change r ls -> List WriteEffect
changeEffects c = case c.op of
  InsertOp _ => [Inserts]
  PutOp => Inserts :: updates
  UpdateOp => updates
  DeleteOp => [Deletes]
  DeleteUnderOp _ => [Deletes]
  where
    updates : List WriteEffect
    updates = case setPositions c of
      (p :: ps) => [Updates (MkNonEmpty p ps)]
      [] => []

||| Every column position of `f.member` whose modification can change the step value or filter membership of fold `f`
||| (expanding computed columns to their stored inputs).
export
foldTouchPositions : (s : CheckedSchema) -> CheckedFold s -> List Nat
foldTouchPositions s f =
  let fltPs : List Nat
      fltPs = case f.filter of
        Nothing => []
        Just flt => tupleCheckDeps s f.member flt
  in nub (stepTouch f.step ++ fltPs)
  where
    stepTouch : {0 m : MonoidDesc} -> FoldStep s f.member m -> List Nat
    stepTouch StepOneEach = []
    stepTouch (StepOf _ v) = colTouchPositions s f.member v
    stepTouch (StepArmField _ v _ _) = colTouchPositions s f.member v

||| For each family member relation, each trigger `(touchCols, owner, ownerCols)` mapping member column positions
||| whose in-place update advances `owner`'s accumulator columns `ownerCols` (each affected accumulator plus any
||| computed column on `owner` reading it): one entry per fold's `foldTouchPositions`, plus one per sequence's group
||| columns (advancing the sequence count and all folds over it).
export
foldTriggersByMember : (s : CheckedSchema) -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
foldTriggersByMember s = foldl addConstraint emptyMap (declarations (envOf s) KConstraint)
  where
    mergeCols : NonEmpty Nat -> NonEmpty Nat -> NonEmpty Nat
    mergeCols (MkNonEmpty h t) more = MkNonEmpty h (nub (t ++ filter (/= h) (neToList more)))

    addTrigger : QualName -> (List Nat, QualName, NonEmpty Nat)
              -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
              -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
    addTrigger mem entry m = insertWithMap (\_, old => entry :: old) mem [entry] m

    addConstraint : TotalMap QualName (List (List Nat, QualName, NonEmpty Nat)) -> Decl (envOf s) KConstraint
                 -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
    addConstraint m k = case constraintRole s k of
      SequenceOf sq =>
        let mem = declName (envOf s) sq.member
            own = declName (envOf s) sq.owner
            gpos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
            allCols = foldl (\acc, f => mergeCols acc (affectedColumnDeps s sq.owner (columnPos f.end)))
                        (affectedColumnDeps s sq.owner (columnPos sq.count)) (foldsOver s sq)
        in addTrigger mem (gpos, own, allCols) m
      FoldOf fl =>
        let touch = foldTouchPositions s fl in
        if isNil touch then m
        else addTrigger (declName (envOf s) fl.member)
               (touch, declName (envOf s) fl.owner, affectedColumnDeps s fl.owner (columnPos fl.end)) m
      _ => m

-- What a write's changes do, by relation: each change's own, and each family owner's accumulators (a sequence's or counted
-- family's count, a fold's end) updated where a change inserts, deletes, or updates fold-read columns of the family's
-- members (Check.Schema.Fold: the programs maintaining members write them).
-- Precomputed per-schema constraint/emptiness indexes shared across all writes in `catalogueOf`, avoiding O(W * C * R)
-- repeated `declarations KConstraint`, `emptyRelations`, and `provedEmpty` scans.
export
record CatSchemaCache (s : CheckedSchema) where
  constructor MkCatSchemaCache
  emptySet : TotalMap QualName ()
  liveChecks : List (SetWiseCheck s)
  liveTuples : List (DerivedTupleCheck s)
  liveAccTuples : List (AccumulatedTupleCheck s)
  liveKeys : List (DerivedKeyCheck s)
  accumulatorsByMember : TotalMap QualName (List (QualName, NonEmpty Nat))
  foldTriggers : TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
  hierarchiesByRel : TotalMap QualName (List (Decl (envOf s) KRelation, Nat))
  defDemands : TotalMap QualName (Lookup (TotalMap QualName ColDemand))
  denialDemands : TotalMap QualName (Lookup (TotalMap QualName ColDemand))

export
catSchemaCacheWithDefs : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (DenialIR s) -> List (SetWiseCheck s) -> CatSchemaCache s
catSchemaCacheWithDefs s defs denials checks =
  let empties = foldl (\m, q => insertMap q () m) emptyMap (emptyRelations s)
      mayHold = \r : Decl (envOf s) KRelation => not (memberMap (declName (envOf s) r) empties)
      hiers = foldl addHierarchy emptyMap (declarations (envOf s) KConstraint)
      dDems = foldl (\m, (q, def) => insertMap q (transitiveTableDemands defs allSetDemand def.defBody) m) emptyMap (mapToList defs)
      denDems = foldl (\m, dc => insertMap (declName (envOf s) dc.denialDecl) (transitiveTableDemands defs allSetDemand dc.denialBody) m) emptyMap denials
   in MkCatSchemaCache empties
        (filter (\k => mayHold (checkChild k)) checks)
        (filter (\c => mayHold (tupleCheckRelation c)) (derivedTupleChecks s))
        (filter (\c => mayHold (accTupleRelation c)) (accumulatedTupleChecks s))
        (filter (\c => mayHold (keyCheckRelation c)) (derivedKeyChecks s))
        (advancedOwnerColumns s)
        (foldTriggersByMember s)
        (mapValues reverse hiers)
        dDems
        denDems
  where
    addHierarchy : TotalMap QualName (List (Decl (envOf s) KRelation, Nat))
                -> Decl (envOf s) KConstraint
                -> TotalMap QualName (List (Decl (envOf s) KRelation, Nat))
    addHierarchy hm k = case constraintRole s k of
      HierarchyOf q =>
        let mem = declName (envOf s) q.relation
            hEntry = (q.relation, columnPos q.count)
         in insertWithMap (\_, old => hEntry :: old) mem [hEntry] hm
      _ => hm

export
catSchemaCacheOf : (s : CheckedSchema) -> List (SetWiseCheck s) -> CatSchemaCache s
catSchemaCacheOf s checks = catSchemaCacheWithDefs s emptyMap [] checks

-- Exact effects of a change on its target relation: for UpdateOp, only directly updated non-key columns plus
-- computed columns reading them (excluding untouched computed and database-filled/accumulated columns).
changeEffectsFor : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> Write.Change (rosterOf (envOf s)) ls -> List WriteEffect
changeEffectsFor s c = case c.op of
  UpdateOp => case relationNamed s (relRefName c.target) of
    Found r => case effectiveUpdatePositions s r c of
      (p :: ps) => [Updates (MkNonEmpty p ps)]
      [] => []
    Missing => changeEffects c
  _ => changeEffects c

splitEffectsWith : (s : CheckedSchema)
                -> TotalMap QualName (List (QualName, NonEmpty Nat))
                -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
                -> {0 ls : List (Heading (rosterOf (envOf s)))}
                -> List (Write.Change (rosterOf (envOf s)) ls) -> (Effects, TotalMap QualName (List (NonEmpty Nat)))
splitEffectsWith s accMap trigMap changes =
  let direct = MkEffects (foldl (\m, c => insertWithMap (++) (relRefName c.target) (changeEffectsFor s c) m) emptyMap changes)
      advs = foldl addAdv emptyMap changes
  in (direct, advs)
  where
    addAdv : TotalMap QualName (List (NonEmpty Nat)) -> Write.Change (rosterOf (envOf s)) ls -> TotalMap QualName (List (NonEmpty Nat))
    addAdv m c = case c.op of
      UpdateOp =>
        let setCols = updateDirectPositions c in
        foldl (\m', (touch, o, ps) =>
          if any (\p => elem p setCols) touch then insertWithMap (++) o [ps] m' else m')
          m (lookupOr [] (lookupMap (relRefName c.target) trigMap))
      _ =>
        foldl (\m', (o, ps) => insertWithMap (++) o [ps] m')
          m (lookupOr [] (lookupMap (relRefName c.target) accMap))

combineEffects : Effects -> TotalMap QualName (List (NonEmpty Nat)) -> Effects
combineEffects direct advs =
  MkEffects (foldl (\m, (o, pss) => insertWithMap (++) o (map Updates pss) m) direct.byRelation (mapToList advs))

effectsOfWith : (s : CheckedSchema)
             -> TotalMap QualName (List (QualName, NonEmpty Nat))
             -> TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
             -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (Write.Change (rosterOf (envOf s)) ls) -> Effects
effectsOfWith s accMap trigMap changes = let (direct, advs) = splitEffectsWith s accMap trigMap changes in combineEffects direct advs

effectsOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (Write.Change (rosterOf (envOf s)) ls) -> Effects
effectsOf s changes =
  let cache = catSchemaCacheOf s [] in
  effectsOfWith s cache.accumulatorsByMember cache.foldTriggers changes

||| What a write's changes do, by relation, over a cache built once for the schema: what a pass outside the catalogue
||| reads a program's moves off (Den.Wakes: the flows a committed write can make work for).
export
changesEffects : {s : CheckedSchema} -> CatSchemaCache s -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (Write.Change (rosterOf (envOf s)) ls) -> Effects
changesEffects cache changes = effectsOfWith s cache.accumulatorsByMember cache.foldTriggers changes

||| How a set-wise check's probes read the parent: a plain read (its rows never leave), or a locking read in a mode.
public export
data ParentRead = PlainRead | LockingProbe LockingRead

parentReadOf : Obligation -> ParentRead
parentReadOf ProbeArrivals = PlainRead
parentReadOf (ProbeBothWays KeyShareLock) = LockingProbe ForKeyShare
parentReadOf (ProbeBothWays ShareLock) = LockingProbe ForShare
-- the arrivals' probe locks the parent rows it rests on FOR SHARE (Plan.Catalogue's locking probe), which blocks the
-- update of every append advancing their accumulator
parentReadOf ProbeAdvances = LockingProbe ForShare
parentReadOf ProbeThroughDefinitions = PlainRead

-- How the leavers' probe reads the parent: as the arrivals' do, but where the leaving is an append advancing the
-- parent's accumulator, whose own owner lock (Plan.Catalogue's planAppend, a keyed update) already holds the row.
leaverRead : Obligation -> ParentRead
leaverRead ProbeAdvances = PlainRead
leaverRead o = parentReadOf o

-- A probe of the parent at its paired positions, read as `how` states, its selection stated: by any full unconditional
-- key of the parent (primary or declared alternate unique key), one row; else a predicate.
parentProbe : {s : CheckedSchema} -> ParentRead -> SetWiseCheck s -> Access
parentProbe how k =
  let ps = map snd (neToList (pairedPositions k))
      a = attrsAt (heading (envOf s) (checkParent k)) (ps ++ sideReads (checkParentRows k))
      keyed = holdsKey (keyPositions s (checkParent k)) ps
  in case (how, keyed) of
       (PlainRead, True) => probe (KeySel a)
       (PlainRead, False) => probe (PredSel a a)
       (LockingProbe m, True) => probe (KeyLock KeyOrder m a)
       (LockingProbe m, False) => probe (PredLock KeyOrder m a)
  where
    probe : (op : AccessOp) -> {auto 0 reads : CheckOp op} -> Access
    probe op = MkAccess (sideRel s (checkParent k)) op [] (CheckAccess (setWiseRef k) ParentProbe) {allowed = CheckReads reads}

||| How a write makes a derived relation gain rows that a probe of a tuple constraint over it, or of its key, reads: rows
||| arrive by an insert into a relation its definition reads positively, probed through the definition (`RowsArrive`);
||| or it gains rows otherwise (`RowsGainedOtherwise`), by an update, a deletion under an antijoin or a change below an
||| aggregation.
public export
data DerivedGain = RowsArrive | RowsGainedOtherwise

||| The constraint a derived relation's probed key is: its own key, by the relation; a declared key, by its declaration.
export
keyCheckRef : {s : CheckedSchema} -> DerivedKeyCheck s -> ConstraintRef
keyCheckRef c = case keyCheckKey c of
  OwnKey => PrimaryKeyOf (declName (envOf s) (keyCheckRelation c))
  DeclaredKey k _ => declaredRef s k

||| One commit-time probe a write runs: a set-wise check and the probe its violation delta needs, or a probed tuple
||| constraint over a derived relation or a derived relation's probed key, the probe its gained rows need and the
||| relations its definition reads (at least one: a write gains rows of a relation only through one). A set-wise check
||| over a derived parent whose rows leave only by the write's inserts into relations the parent's definition reads
||| under an antijoin (`inserted`, those leaversNone does not prove remove none) probes the children of those leavers
||| (`DerivedLeavers`); a derived side changed otherwise asks `SeekChildrenOfLeavers`.
public export
data CommitProbe : CheckedSchema -> Type where
  MkCommitProbe : SetWiseCheck s -> SetWiseProbe -> CommitProbe s
  DerivedLeavers : SetWiseCheck s -> (inserted : NonEmpty QualName) -> CommitProbe s
  DerivedTupleProbe : DerivedTupleCheck s -> DerivedGain -> (reads : NonEmpty QualName) -> CommitProbe s
  DenialProbe : DenialIR s -> DerivedGain -> (reads : NonEmpty QualName) -> CommitProbe s
  AccumulatedTupleProbe : AccumulatedTupleCheck s -> CommitProbe s
  DerivedKeyProbe : DerivedKeyCheck s -> DerivedGain -> (reads : NonEmpty QualName) -> CommitProbe s

-- What a write does to a relation, as a set-wise check over a derived side reads it.
effectsAt : Effects -> QualName -> List WriteEffect
effectsAt effects q = case lookupMap q effects.byRelation of
  Found es => es
  Missing => []

inserts : List WriteEffect -> Bool
inserts = any (\e => case e of { Inserts => True; _ => False })

removes : List WriteEffect -> Bool
removes = any (\e => case e of { Inserts => False; _ => True })

||| A relation a write founds the keys of: each row its change inserts lies at a key of a write-once group (its relation
||| clocked under the group, `lead` its columns holding the group's key, in the group key's order) that the call founds
||| (Lower.Founding: a key another transaction founded refuses the call, and a call is its transaction).
public export
record Founded (s : CheckedSchema) where
  constructor MkFounded
  relation : QualName
  group : Decl (envOf s) KLockGroup
  lead : NonEmpty Nat

||| The relations a per-call write founds the keys of: each it inserts into whose rows lie in a write-once group.
export
foundedBy : (s : CheckedSchema) -> WriteIR (rosterOf (envOf s)) -> List (Founded s)
foundedBy s w = concatMap one (writeChanges w)
  where
    one : Write.Change (rosterOf (envOf s)) w.letEnv -> List (Founded s)
    one c = case (c.op, relationNamed s (relRefName c.target)) of
      (InsertOp _, Found r) => case definition s r of
        BaseInsertOnly (ClockedUnder g lead) => case lockGroupFirstInsert s g of
          FirstInsertWriteOnce => [MkFounded (relRefName c.target) g (neMap columnPos lead)]
          FirstInsertAny => []
        _ => []
      _ => []

-- An atom of a region as a key-freshness proof reads it, by its row (row 0 the region's last atom): a table, a derived
-- relation, a let reference, or another source.
data RowAtom = RowTable QualName | RowDerived QualName | RowLet Nat | RowOther

rowAtoms : Atoms {r} renv c out -> List RowAtom
rowAtoms AtomsNil = []
rowAtoms (AtomsSnoc rest a) = kind a :: rowAtoms rest
  where
    kind : Atom {r} renv c h -> RowAtom
    kind (AtomRel (MkRelRef q _ _ _)) = RowTable q
    kind (AtomDerived (MkDerivedRef q _ _)) = RowDerived q
    kind (AtomLet _ ix) = RowLet (letPos ix)
    kind _ = RowOther
rowAtoms (AtomsBuiltin rest _ _) = RowOther :: rowAtoms rest

-- A column of a row of a region's context, read plainly: (row, column).
colRef : Expr {r} ctx t -> Lookup (Nat, Nat)
colRef (ECol (MkRowIx ri _) (MkColIx pos _ _)) = Found (ri, pos)
colRef _ = Missing

-- Every plain column-to-column equality `(row1, col1) = (row2, col2)` in a selection.
selectionEqs : List (Expr {r} ctx TyBool) -> List ((Nat, Nat), (Nat, Nat))
selectionEqs = concatMap one
  where
    one : Expr {r} ctx TyBool -> List ((Nat, Nat), (Nat, Nat))
    one e = case equalityRead e of
      EqualityOf a b => case (colRef a, colRef b) of
        (Found x, Found y) => [(x, y)]
        _ => []
      NotAnEquality => []

-- All `(row, col)` cells transitively equated with `start` by `eqs` (`start` included).
colClass : List ((Nat, Nat), (Nat, Nat)) -> (Nat, Nat) -> List (Nat, Nat)
colClass eqs start = go (S (length eqs)) [start]
  where
    step : List (Nat, Nat) -> List (Nat, Nat)
    step cls = nub (cls ++ concatMap (\(a, b) => if elem a cls then [b] else if elem b cls then [a] else []) eqs)
    go : Nat -> List (Nat, Nat) -> List (Nat, Nat)
    go Z cls = cls
    go (S f) cls = let next = step cls in if length next == length cls then cls else go f next

-- A column of row `j` transitively equated with column `p` of row `i` in `sel`.
equated : List (Expr {r} ctx TyBool) -> (i : Nat) -> (j : Nat) -> (p : Nat) -> Lookup Nat
equated sel i j p = firstFound (\rc => if fst rc == j then Found (snd rc) else Missing) (colClass (selectionEqs sel) (i, p))

-- The lead of a member of a lock group `g` (a base relation clocked under `g`), in `g`'s key order.
groupLeadOf : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> Decl (envOf s) KRelation -> Lookup (List Nat)
groupLeadOf s g p = case definition s p of
  BaseInsertOnly (ClockedUnder g' lead) =>
    if declName (envOf s) g' == declName (envOf s) g then Found (map columnPos (neToList lead)) else Missing
  _ => Missing

-- The lead of a member of a founded relation's group (a relation clocked under it), in the group key's order.
memberLead : (s : CheckedSchema) -> Founded s -> Decl (envOf s) KRelation -> Lookup (List Nat)
memberLead s f = groupLeadOf s f.group

-- Each of `cs` paired, in order, with the lead position beside it.
lands : List (Nat, Nat) -> NonEmpty Nat -> List Nat -> Bool
lands pairs cs leadF = andB (length leadF == length (neToList cs)) (all (\pr => elem pr pairs) (zip (neToList cs) leadF))

-- Filter-map a Lookup function over a list.
keepFound : (a -> Lookup b) -> List a -> List b
keepFound _ [] = []
keepFound f (x :: xs) = case f x of
  Found y => y :: keepFound f xs
  Missing => keepFound f xs

-- The column of a projection's `p`th term, where that term reads a column plainly: (row, column).
projCol : Proj {r} ctx fs -> Nat -> Lookup (Nat, Nat)
projCol ProjNil _ = Missing
projCol (ProjCons e _) Z = colRef e
projCol (ProjCons _ rest) (S k) = projCol rest k

-- Number of projected columns.
projLen : Proj {r} ctx fs -> Nat
projLen ProjNil = Z
projLen (ProjCons _ rest) = S (projLen rest)

-- Output positions `(outPos, inCol)` for each plain `GroupKey (ECol 0 inCol)` in a Grouping.
groupKeyPairs : Nat -> Grouping {r} ctx fs -> List (Nat, Nat)
groupKeyPairs _ GroupNil = []
groupKeyPairs o (GroupKey e rest) =
  (case colRef e of { Found (Z, c) => [(o, c)]; _ => [] }) ++ groupKeyPairs (S o) rest
groupKeyPairs o (GroupAgg _ _ _ rest) = groupKeyPairs (S o) rest

-- Pull a parent's column tuple `pCols` back through `(childPos, parentPos)` inclusion pairs onto the child's columns.
pullBackCols : List (Nat, Nat) -> List Nat -> Lookup (List Nat)
pullBackCols pairs = foundAll (\p => mapLookup fst (findFirst (\(_, p') => p' == p) pairs))

-- All output column tuples of `proj` carrying row `i`'s columns `cols` (plainly or via transitive equality `eqs`).
-- A binding heading under a DJoin can project equated columns from several atoms (e.g. TestSession.package and
-- TestPart.package), so returning every matching tuple ensures correlation checks match whichever copy `right` reads.
projAllColsOf : List ((Nat, Nat), (Nat, Nat)) -> Proj {r} ctx fs -> Nat -> List Nat -> List (List Nat)
projAllColsOf _ _ _ [] = []
projAllColsOf eqs p i cols =
  let width = projLen p
      positions = take width [0 .. width]
      hits : Nat -> List Nat
      hits c = filter (\h => case projCol p h of
                        Found rc => elem rc (colClass eqs (i, c))
                        Missing => False) positions
      cart : List (List Nat) -> List (List Nat)
      cart [] = [[]]
      cart (hs :: rest) = concatMap (\h => map (h ::) (cart rest)) hs
   in cart (map hits cols)

-- Structural equality on TermImpact so fixpoint iteration detects convergence.
-- `outEqs` holds pairs `(h1, h2)` of output column positions guaranteed equal on every row of the term (e.g., when a
-- binding heading under DJoin projects `package` from two equated atoms), so testing `r[lCols] ∉ K_new` in DJoin
-- propagates emptiness to every output copy equated with `lCols`.
record TermImpact where
  constructor MkTermImpact
  unchanged : Bool
  localizedAt : List (List Nat)
  emptyOnFresh : List (List Nat)
  outEqs : List (Nat, Nat)

Eq TermImpact where
  MkTermImpact u1 l1 e1 q1 == MkTermImpact u2 l2 e2 q2 =
    andB (u1 == u2) (andB (l1 == l2) (andB (e1 == e2) (q1 == q2)))

opaqueImpact : TermImpact
opaqueImpact = MkTermImpact False [] [] []

-- All output column tuples equivalent to `cols` under output column equalities `outEqs`.
equivTuples : List (Nat, Nat) -> List Nat -> List (List Nat)
equivTuples _ [] = []
equivTuples outEqs cols =
  let pairEqs : List ((Nat, Nat), (Nat, Nat))
      pairEqs = map (\(a, b) => ((Z, a), (Z, b))) outEqs
      alts : Nat -> List Nat
      alts c = map snd (colClass pairEqs (Z, c))
      cart : List (List Nat) -> List (List Nat)
      cart [] = [[]]
      cart (hs :: rest) = concatMap (\h => map (h ::) (cart rest)) hs
   in nub (cart (map alts cols))

-- Pairs `(h1, h2)` (h1 < h2) of output columns of `proj` whose projected cells lie in the same `colClass eqs`.
projOutEqs : List ((Nat, Nat), (Nat, Nat)) -> Proj {r} ctx fs -> List (Nat, Nat)
projOutEqs eqs p =
  let width = projLen p
      pos = take width [0 .. width]
      cells = keepFound (\h => mapLookup (\rc => (h, rc)) (projCol p h)) pos
   in concatMap (\(h1, rc1) =>
        let cls = colClass eqs rc1 in
        concatMap (\(h2, rc2) => if andB (h1 < h2) (elem rc2 cls) then [(h1, h2)] else []) cells) cells

-- Whether every (c_i, c_j) pair of two equal-length column lists is equated by `eqs` between row `i` and row `j`.
colsEquated : List ((Nat, Nat), (Nat, Nat)) -> Nat -> List Nat -> Nat -> List Nat -> Bool
colsEquated eqs i cis j cjs =
  andB (length cis == length cjs) (all (\(ci, cj) => elem (j, cj) (colClass eqs (i, ci))) (zip cis cjs))

findOr : Ord k => v -> k -> TotalMap k v -> v
findOr def k m = case lookupMap k m of
  Found v => v
  Missing => def

-- Single-pass term pre-call emptiness using memoized `empMap : TotalMap QualName (List (List Nat))`.
-- Structurally total on `Rel` (zero cross-definition recursion!).
mutual
  termHeldEmptyStep : TotalMap QualName (List (List Nat)) -> List (List (List Nat))
                   -> Rel {r} renv c h -> List (List Nat)
  termHeldEmptyStep empMap letHeld (Join _ atoms sel proj _ _) =
    let eqs = selectionEqs sel
        rows = rowAtoms atoms
        fromAtom : (Nat, RowAtom) -> List (List Nat)
        fromAtom (i, RowTable l) = concatMap (projAllColsOf eqs proj i) (findOr [] l empMap)
        fromAtom (i, RowDerived x) = concatMap (projAllColsOf eqs proj i) (findOr [] x empMap)
        fromAtom (i, RowLet ix) = case indexList ix letHeld of
          Found css => concatMap (projAllColsOf eqs proj i) css
          Missing => []
        fromAtom (_, RowOther) = []
     in nub (concatMap fromAtom (zip [0 .. length rows] rows))
  termHeldEmptyStep empMap letHeld (FacetUnion a b rest _) =
    let ea = termHeldEmptyStep empMap letHeld a
        eb = termHeldEmptyStep empMap letHeld b
        er = termHeldEmptyArmsStep empMap letHeld rest
     in filter (\cs => andB (elem cs eb) (all (elem cs) er)) ea
  termHeldEmptyStep empMap letHeld (DJoin DSemi left _ SemiOut _) =
    termHeldEmptyStep empMap letHeld left
  termHeldEmptyStep empMap letHeld (DJoin DAnti left _ AntiOut _) =
    termHeldEmptyStep empMap letHeld left
  termHeldEmptyStep empMap letHeld (Let bound body _) =
    let eb = termHeldEmptyStep empMap letHeld bound in
    termHeldEmptyStep empMap (eb :: letHeld) body
  termHeldEmptyStep empMap letHeld (GroupBy _ input grp _) =
    let ein = termHeldEmptyStep empMap letHeld input
        gMap = groupKeyPairs 0 grp
     in keepFound (foundAll (\c => mapLookup fst (findFirst (\(_, ic) => ic == c) gMap))) ein
  termHeldEmptyStep empMap letHeld (OrderLimit input _ _) =
    termHeldEmptyStep empMap letHeld input
  termHeldEmptyStep _ _ _ = []

  termHeldEmptyArmsStep : TotalMap QualName (List (List Nat)) -> List (List (List Nat))
                       -> List (Rel {r} renv c h) -> List (List (List Nat))
  termHeldEmptyArmsStep _ _ [] = []
  termHeldEmptyArmsStep empMap letHeld (a :: as) =
    termHeldEmptyStep empMap letHeld a :: termHeldEmptyArmsStep empMap letHeld as

-- Bottom-up fixpoint pre-call emptiness map for write-once lock group `g`: maps every relation (base or derived)
-- to all column tuples `cs` (in `g`'s key order) at which that relation provably held ZERO rows at any fresh key of `g`
-- before the call. Converges in O(depth) rounds (~5 rounds) with zero exponential re-traversal or cycle loops.
computeHeldEmptyMap : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Decl (envOf s) KLockGroup
                   -> TotalMap QualName (List (List Nat))
computeHeldEmptyMap s d checks g =
  let rels = declarations (envOf s) KRelation
      defs = mapToList d
      -- Seed: base members clocked under g
      seed : TotalMap QualName (List (List Nat))
      seed = foldl (\m, r => case groupLeadOf s g r of
                               Found lead => insertMap (declName (envOf s) r) [lead] m
                               Missing => m) emptyMap rels
      -- One fixpoint step over all relations and derived definitions; returns (changed, updatedMap)
      stepRel : (Bool, TotalMap QualName (List (List Nat))) -> Decl (envOf s) KRelation -> (Bool, TotalMap QualName (List (List Nat)))
      stepRel (chg, m) lr =
        let q = declName (envOf s) lr
            cur = findOr [] q m
            viaNative = concatMap (\inc => case inc of
                          NativeInclusion i =>
                            let pairs = map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs i))
                                pEmps = findOr [] (declName (envOf s) (nativeParent i)) m
                             in keepFound (pullBackCols pairs) pEmps
                          SetWise _ => []) (inclusionsOut s lr)
            viaSetWise = concatMap (\chk =>
                           if andB (declName (envOf s) (checkChild chk) == q) (isNil (sideReads (checkChildRows chk)))
                             then let pairs = neToList (pairedPositions chk)
                                      pEmps = findOr [] (declName (envOf s) (checkParent chk)) m
                                   in keepFound (pullBackCols pairs) pEmps
                             else []) checks
            extra = case definition s lr of
                      BaseInsertOnly _ => viaNative ++ viaSetWise
                      BaseMutable _ _ => viaNative ++ viaSetWise
                      DerivedBody _ => viaSetWise
                      ImportedFrom _ => []
            next = nub (cur ++ extra)
         in if length next == length cur then (chg, m) else (True, insertMap q next m)
      stepDef : (Bool, TotalMap QualName (List (List Nat))) -> (QualName, DefinitionOf (rosterOf (envOf s))) -> (Bool, TotalMap QualName (List (List Nat)))
      stepDef (chg, m) (q, def) =
        let cur = findOr [] q m
            extra = termHeldEmptyStep m [] def.defBody
            next = nub (cur ++ extra)
         in if length next == length cur then (chg, m) else (True, insertMap q next m)
      go : Nat -> TotalMap QualName (List (List Nat)) -> TotalMap QualName (List (List Nat))
      go Z m = m
      go (S k) m =
        let (chg1, m1) = foldl stepRel (False, m) rels
            (chg2, m2) = foldl stepDef (chg1, m1) defs
         in if chg2 then go k m2 else m2
   in go (S (declarationCount (envOf s) KRelation + mapSize d)) seed

||| Whether relation `l` (base or derived) held no row at a key of `f`'s group the call founds, at its columns `cs`
||| (in the group key's order), before the call: transitively following clocked group members, native inclusions,
||| unselected set-wise checks, and derived definitions.
heldEmpty : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Founded s -> QualName -> NonEmpty Nat -> Bool
heldEmpty s d checks f l cs =
  elem (neToList cs) (findOr [] l (computeHeldEmptyMap s d checks f.group))

-- ===========================================================================================================
-- Fresh-key invariance (memoized bottom-up fixpoint over write-once lock group `g`)
-- ===========================================================================================================

-- Single-pass inductive impact of any IR term with respect to write-once group `g` under the ENTIRE write's `effects`,
-- looking up referenced derived relations in `impMap` and pre-call emptiness in `empMap` (zero cross-definition recursion!).
mutual
  termImpactStep : (s : CheckedSchema) -> {0 renv, c : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                -> Definitions (rosterOf (envOf s)) -> Effects -> Decl (envOf s) KLockGroup
                -> TotalMap QualName (List (List Nat)) -> TotalMap QualName TermImpact
                -> List TermImpact -> List TermImpact -> Rel {r = rosterOf (envOf s)} renv c h -> TermImpact
  termImpactStep s d effects g empMap impMap letEnv corrEnv (Join _ atoms sel proj _ _) =
    let eqs = selectionEqs sel
        rAtoms = rowAtoms atoms
        n = length rAtoms
        atomImps = atomImpactsStep s d effects g empMap impMap letEnv atoms
        preAtomEmps : Nat -> List (List Nat)
        preAtomEmps i = case indexList i rAtoms of
          Found (RowTable q) => findOr [] q empMap
          Found (RowDerived q) => findOr [] q empMap
          _ => []
        corrRows = zip (map (n +) [0 .. length corrEnv]) corrEnv
        indexedAtoms = zip [0 .. n] atomImps
        -- Fixpoint within this Join: whenever an atom is proved stable (every surviving row is pre-call, e.g.,
        -- TestMember stable at [package]), its pre-call emptiness (e.g., [itemPackage] via TestMember ⊆ Document)
        -- becomes available to cancel other atoms equated to it (e.g., cross-package ItemTrait / RecordedApplication).
        -- Also incorporate output column equalities of every atom (e.g. a Let-bound DJoin carrying equated copies).
        atomOutEqs : List ((Nat, Nat), (Nat, Nat))
        atomOutEqs = concatMap (\(i, impI) => map (\(c1, c2) => ((i, c1), (i, c2))) impI.outEqs) indexedAtoms
                     ++ concatMap (\(j, impJ) => map (\(c1, c2) => ((j, c1), (j, c2))) impJ.outEqs) corrRows
        allEqs = eqs ++ atomOutEqs
        effRows : List Bool -> List (Nat, List (List Nat))
        effRows stables =
          zipWith (\(i, impI), st => (i, if st then nub (impI.emptyOnFresh ++ preAtomEmps i) else impI.emptyOnFresh)) indexedAtoms stables
            ++ map (\(j, impJ) => (j, impJ.emptyOnFresh)) corrRows
        stepStables : List Bool -> List Bool
        stepStables stables =
          let er = effRows stables
              rowEmpty : Nat -> List Nat -> Bool
              rowEmpty i lc = any (\(j, ecs) => any (colsEquated allEqs i lc j) ecs) er
           in zipWith (\(i, impI), st => orB st (orB impI.unchanged (any (rowEmpty i) impI.localizedAt))) indexedAtoms stables
        closeStables : Nat -> List Bool -> List Bool
        closeStables Z st = st
        closeStables (S fuel) st = let st' = stepStables st in if st' == st then st else closeStables fuel st'
        finalStables = closeStables (S n) (map (.unchanged) atomImps)
        finalEff = effRows finalStables
        joinUnch = all id finalStables
        changedAtoms = concatMap (\((i, impI), st) => if st then [] else [(i, impI)]) (zip indexedAtoms finalStables)
        joinLoc =
          if joinUnch then []
          else case map (\(i, impI) => nub (concatMap (projAllColsOf allEqs proj i) impI.localizedAt)) changedAtoms of
                 [] => []
                 (c0 :: cs) => filter (\lc => all (elem lc) cs) c0
        joinEmp = nub (concatMap (\(j, ecs) => concatMap (projAllColsOf allEqs proj j) ecs) finalEff)
     in MkTermImpact joinUnch joinLoc joinEmp (projOutEqs allEqs proj)
  termImpactStep s d effects g empMap impMap letEnv corrEnv (GroupBy _ input grp _) =
    let inImp = termImpactStep s d effects g empMap impMap letEnv corrEnv input
        gMap = groupKeyPairs 0 grp
        lift : List Nat -> Lookup (List Nat)
        lift = foundAll (\c => mapLookup fst (findFirst (\(_, ic) => ic == c) gMap))
        gOutEqs = concatMap (\(o1, i1) => concatMap (\(o2, i2) =>
                    if andB (o1 < o2) (orB (i1 == i2) (orB (elem (i1, i2) inImp.outEqs) (elem (i2, i1) inImp.outEqs)))
                      then [(o1, o2)] else []) gMap) gMap
     in MkTermImpact inImp.unchanged (nub (keepFound lift inImp.localizedAt)) (nub (keepFound lift inImp.emptyOnFresh)) gOutEqs
  termImpactStep s d effects g empMap impMap letEnv corrEnv (DJoin DSemi left right SemiOut _) =
    let li = termImpactStep s d effects g empMap impMap letEnv corrEnv left
        ri = termImpactStep s d effects g empMap impMap letEnv (li :: corrEnv) right
        unch = andB li.unchanged ri.unchanged
        loc = if unch then []
              else if li.unchanged then []
              else filter (\lCols => (termImpactStep s d effects g empMap impMap letEnv
                                       (MkTermImpact True [] (nub (equivTuples li.outEqs lCols ++ li.emptyOnFresh)) li.outEqs :: corrEnv) right).unchanged)
                          li.localizedAt
     in MkTermImpact unch loc li.emptyOnFresh li.outEqs
  termImpactStep s d effects g empMap impMap letEnv corrEnv (DJoin DAnti left right AntiOut _) =
    let li = termImpactStep s d effects g empMap impMap letEnv corrEnv left
        ri = termImpactStep s d effects g empMap impMap letEnv (li :: corrEnv) right
        unch = andB li.unchanged ri.unchanged
        loc = if unch then []
              else if li.unchanged then []
              else filter (\lCols => (termImpactStep s d effects g empMap impMap letEnv
                                       (MkTermImpact True [] (nub (equivTuples li.outEqs lCols ++ li.emptyOnFresh)) li.outEqs :: corrEnv) right).unchanged)
                          li.localizedAt
     in MkTermImpact unch loc li.emptyOnFresh li.outEqs
  termImpactStep s d effects g empMap impMap letEnv corrEnv (DJoin _ left right _ _) =
    let li = termImpactStep s d effects g empMap impMap letEnv corrEnv left
        ri = termImpactStep s d effects g empMap impMap letEnv (li :: corrEnv) right
     in MkTermImpact (andB li.unchanged ri.unchanged) [] [] []
  termImpactStep s d effects g empMap impMap letEnv corrEnv (FacetUnion a b rest _) =
    let ia = termImpactStep s d effects g empMap impMap letEnv corrEnv a
        ib = termImpactStep s d effects g empMap impMap letEnv corrEnv b
        ir = impactArmsStep s d effects g empMap impMap letEnv corrEnv rest
        allImps = ia :: ib :: ir
        unch = all (.unchanged) allImps
        loc = case filter (not . (.unchanged)) allImps of
                [] => []
                (c0 :: cs) => filter (\lc => all (\ci => elem lc ci.localizedAt) cs) c0.localizedAt
        emp = filter (\ec => andB (elem ec ib.emptyOnFresh) (all (\ii => elem ec ii.emptyOnFresh) ir)) ia.emptyOnFresh
        eqs = filter (\pr => andB (elem pr ib.outEqs) (all (\ii => elem pr ii.outEqs) ir)) ia.outEqs
     in MkTermImpact unch loc emp eqs
  termImpactStep s d effects g empMap impMap letEnv corrEnv (Let bound body _) =
    let bi = termImpactStep s d effects g empMap impMap letEnv corrEnv bound in
    termImpactStep s d effects g empMap impMap (bi :: letEnv) corrEnv body
  termImpactStep s d effects g empMap impMap letEnv corrEnv (OrderLimit input _ _) =
    let inImp = termImpactStep s d effects g empMap impMap letEnv corrEnv input in
    if inImp.unchanged then MkTermImpact True [] inImp.emptyOnFresh inImp.outEqs else opaqueImpact
  termImpactStep _ _ _ _ _ _ _ _ (Fix _ _ _) = opaqueImpact

  impactArmsStep : (s : CheckedSchema) -> {0 renv, c : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                -> Definitions (rosterOf (envOf s)) -> Effects -> Decl (envOf s) KLockGroup
                -> TotalMap QualName (List (List Nat)) -> TotalMap QualName TermImpact
                -> List TermImpact -> List TermImpact -> List (Rel {r = rosterOf (envOf s)} renv c h) -> List TermImpact
  impactArmsStep _ _ _ _ _ _ _ _ [] = []
  impactArmsStep s d effects g empMap impMap letEnv corrEnv (a :: as) =
    termImpactStep s d effects g empMap impMap letEnv corrEnv a :: impactArmsStep s d effects g empMap impMap letEnv corrEnv as

  atomImpactsStep : (s : CheckedSchema) -> {0 renv, c, out : List (Heading (rosterOf (envOf s)))}
                 -> Definitions (rosterOf (envOf s)) -> Effects -> Decl (envOf s) KLockGroup
                 -> TotalMap QualName (List (List Nat)) -> TotalMap QualName TermImpact
                 -> List TermImpact -> Atoms {r = rosterOf (envOf s)} renv c out -> List TermImpact
  atomImpactsStep _ _ _ _ _ _ _ AtomsNil = []
  atomImpactsStep s d effects g empMap impMap letEnv (AtomsSnoc rest a) =
    oneAtom a :: atomImpactsStep s d effects g empMap impMap letEnv rest
    where
      isInsertOnly : List WriteEffect -> Bool
      isInsertOnly [] = False
      isInsertOnly es = all (\e => case e of { Inserts => True; _ => False }) es
      oneAtom : Atom {r = rosterOf (envOf s)} renv c ah -> TermImpact
      oneAtom (AtomRel (MkRelRef q _ _ _)) = case lookupMap q d of
        -- Stored derived relation (including constant VALUES tables like OperatorOperand): read memoized impact.
        Found _ => findOr opaqueImpact q impMap
        Missing =>
          let es = effectsAt effects q in
          if isNil es then MkTermImpact True [] (findOr [] q empMap) []
          else if isInsertOnly es then case relationNamed s q of
            Found lr => case groupLeadOf s g lr of
              Found lead => MkTermImpact False [lead] [] []
              Missing => opaqueImpact
            Missing => opaqueImpact
          else opaqueImpact
      oneAtom (AtomDerived (MkDerivedRef q _ _)) = findOr opaqueImpact q impMap
      oneAtom (AtomLet _ ix) = case indexList (letPos ix) letEnv of
        Found imp => imp
        Missing => opaqueImpact
      oneAtom (AtomValues _ _) = MkTermImpact True [] [] []
      oneAtom (AtomRows _ _) = MkTermImpact True [] [] []
      oneAtom (AtomCall _ _ _) = MkTermImpact True [] [] []
  atomImpactsStep s d effects g empMap impMap letEnv (AtomsBuiltin rest _ _) =
    MkTermImpact True [] [] [] :: atomImpactsStep s d effects g empMap impMap letEnv rest

-- Distinct write-once lock groups founded by a write.
foundedGroups : (s : CheckedSchema) -> List (Founded s) -> List (Decl (envOf s) KLockGroup)
foundedGroups _ [] = []
foundedGroups s (f :: fs) =
  let rest = foundedGroups s fs in
  if any (\g => declName (envOf s) g == declName (envOf s) f.group) rest then rest else f.group :: rest

-- Memoized fresh-key invariance tables computed ONCE per write (per founded write-once lock group `g`).
record GroupInvariance where
  constructor MkGroupInvariance
  groupName : QualName
  empMap : TotalMap QualName (List (List Nat))
  impMap : TotalMap QualName TermImpact

computeGroupInvariance : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> Decl (envOf s) KLockGroup
                      -> GroupInvariance
computeGroupInvariance s d checks effects g =
  let em = computeHeldEmptyMap s d checks g
      defs = mapToList d
      stepDef : (Bool, TotalMap QualName TermImpact) -> (QualName, DefinitionOf (rosterOf (envOf s))) -> (Bool, TotalMap QualName TermImpact)
      stepDef (chg, m) (q, def) =
        let cur = findOr opaqueImpact q m
            next = termImpactStep s d effects g em m [] [] def.defBody
         in if next == cur then (chg, m) else (True, insertMap q next m)
      go : Nat -> TotalMap QualName TermImpact -> TotalMap QualName TermImpact
      go Z m = m
      go (S k) m = let (chg, m') = foldl stepDef (False, m) defs in if chg then go k m' else m'
   in MkGroupInvariance (declName (envOf s) g) em (go (S (length defs)) emptyMap)

computeInvariances : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> List (Founded s)
                  -> List GroupInvariance
computeInvariances s d checks effects founded =
  map (computeGroupInvariance s d checks effects) (foundedGroups s founded)

unchangedIn : List GroupInvariance -> QualName -> Bool
unchangedIn invs q = any (\gi => (findOr opaqueImpact q gi.impMap).unchanged) invs

noLeaversIn : List GroupInvariance -> QualName -> Bool
noLeaversIn invs q =
  any (\gi => let imp = findOr opaqueImpact q gi.impMap
                  preEmp = findOr [] q gi.empMap in
              orB imp.unchanged (any (\lc => elem lc preEmp) imp.localizedAt)) invs

unchangedByWrite : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> List (Founded s)
                -> QualName -> Bool
unchangedByWrite s d checks effects founded = unchangedIn (computeInvariances s d checks effects founded)

||| Whether the rows a write inserts into `t` provably make no row arrive in the derived relation `q` (its definition
||| read through every derived relation it reads): the write founds `t`'s keys (`Founded`), and every positive read of
||| `t` in the definition stands in a region joining a table `l` whose columns the region equates with `t`'s lead,
||| where `l` holds no row at a fresh key: `l` a base relation the write does not change that held none before the call
||| (heldEmpty), so the call adds none. Implied constraint (no check emitted): the probe of those arrivals is not
||| emitted. A read of `t` below an aggregation, an order, a recursion, a let's bound term or an antijoin's right side
||| has no such proof.
arrivalsNoneWith : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> List (Founded s)
                -> List GroupInvariance -> (t : QualName) -> (q : QualName) -> Bool
arrivalsNoneWith s d checks effects founded invs t q =
  orB (unchangedIn invs q) $
    case (findFirst (\f => f.relation == t) founded, lookupMap q d) of
      (Found f, Found def) => emptyRel f (S (mapSize d)) def.defBody
      _ => False
  where
    occurs : Rel {r = rosterOf (envOf s)} renv c h -> Bool
    occurs term = any (\(x, _) => x == t) (readsOf d term)

    -- `l` holds no row at a fresh key of `f`'s group, at its columns `cs`
    freshEmpty : Founded s -> QualName -> NonEmpty Nat -> Bool
    freshEmpty f l cs =
      andB (isNil (effectsAt effects l))
           (any (\gi => andB (gi.groupName == declName (envOf s) f.group) (elem (neToList cs) (findOr [] l gi.empMap))) invs)

    -- row `i` (a read of `t`) is joined to a table holding no row at the fresh key
    partnered : Founded s -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> Bool
    partnered f sel rows i = any partner (zip [0 .. length rows] rows)
      where
        partner : (Nat, RowAtom) -> Bool
        partner (j, RowTable l) = andB (not (j == i)) $ case neFound (equated sel i j) f.lead of
          Found cs => freshEmpty f l cs
          Missing => False
        partner _ = False

    -- each read of `t` in a term proved empty at the fresh key; `fuel` bounds the definitions read through
    mutual
      emptyRel : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Bool
      emptyRel f fuel term@(Join _ atoms sel _ _ _) = orB (not (occurs term)) (rowsEmpty f fuel sel (rowAtoms atoms) 0 (rowAtoms atoms))
      emptyRel f fuel term@(FacetUnion a b rest _) =
        orB (not (occurs term)) (andB (emptyRel f fuel a) (andB (emptyRel f fuel b) (emptyArms f fuel rest)))
      emptyRel f fuel term@(DJoin DSemi left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (emptyRel f fuel right))
      emptyRel f fuel term@(DJoin DInner left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (emptyRel f fuel right))
      emptyRel f fuel term@(DJoin DAnti left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (not (occurs right)))
      emptyRel _ _ term = not (occurs term)

      emptyArms : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> Bool
      emptyArms _ _ [] = True
      emptyArms f fuel (a :: as) = andB (emptyRel f fuel a) (emptyArms f fuel as)

      rowsEmpty : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> List RowAtom -> Bool
      rowsEmpty _ _ _ _ _ [] = True
      rowsEmpty f fuel sel rows i (x :: xs) = andB (row f fuel sel rows i x) (rowsEmpty f fuel sel rows (S i) xs)

      row : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> RowAtom -> Bool
      row f _ sel rows i (RowTable x) = orB (not (x == t)) (partnered f sel rows i)
      row _ Z _ _ _ (RowDerived x) = not (any (\(y, _) => y == t) (sideReadsOf d x))
      row f (S k) _ _ _ (RowDerived x) = orB (not (any (\(y, _) => y == t) (sideReadsOf d x))) $ case lookupMap x d of
        Found def => emptyRel f k def.defBody
        Missing => False
      row _ _ _ _ _ (RowLet _) = True
      row _ _ _ _ _ RowOther = True

export
arrivalsNone : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> List (Founded s)
            -> (t : QualName) -> (q : QualName) -> Bool
arrivalsNone s d checks effects founded =
  arrivalsNoneWith s d checks effects founded (computeInvariances s d checks effects founded)

||| Whether the rows a write inserts into `t` provably remove no row the derived relation `q` held before the call (its
||| definition read through every derived relation it reads), the dual of arrivalsNone: the write founds `t`'s keys
||| (`Founded`), and every negative read of `t` in the definition is the right side of an antijoin that reads `t` only
||| positively and anchored, each read's row carrying `t`'s lead (a read of `t`, or of a derived relation whose every
||| row from `t` carries it at its own columns) at columns the right side equates with the left row's, which the left
||| side projects from a table holding no row at a fresh key before the call (heldEmpty). An added row of `t` lies at a
||| key the call founds, so the left rows it removes lie at that key, where no row, and so no row of `q`, stood before
||| the call: the rows `q` loses are its own call's, whose children are the call's arrivals, probed against `q` at
||| commit. Implied constraint (no check emitted): the leavers' probe is not emitted. A read of `t` below an
||| aggregation, an order, a recursion or a mark, or right of an antijoin unanchored, has no such proof.
leaversNoneWith : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List (Founded s)
               -> List GroupInvariance -> (t : QualName) -> (q : QualName) -> Bool
leaversNoneWith s d checks founded invs t q = case (findFirst (\f => f.relation == t) founded, lookupMap q d) of
    (Found f, Found def) => keeps f (S (mapSize d)) def.defBody
    _ => False
  where
    heldIn : Founded s -> QualName -> NonEmpty Nat -> Bool
    heldIn f l cs = case invs of
      (_ :: _) => any (\gi => andB (gi.groupName == declName (envOf s) f.group) (elem (neToList cs) (findOr [] l gi.empMap))) invs
      [] => heldEmpty s d checks f l cs
    occurs : Rel {r = rosterOf (envOf s)} renv c h -> Bool
    occurs term = any (\(x, _) => x == t) (readsOf d term)

    readsT : QualName -> Bool
    readsT x = any (\(y, _) => y == t) (sideReadsOf d x)

    -- a row of a region reads `t`
    rowReads : RowAtom -> Bool
    rowReads (RowTable x) = x == t
    rowReads (RowDerived x) = readsT x
    rowReads (RowLet _) = False
    rowReads RowOther = False

    -- every read's columns, where all agree; none where none reads or two differ
    agree : List (Lookup (List Nat)) -> Lookup (List Nat)
    agree [] = Missing
    agree (Found x :: rest) = if all (== Found x) rest then Found x else Missing
    agree (Missing :: _) = Missing

    -- the head positions projecting row `i`'s columns `lc`: each a head term reading that column, or one the
    -- selection equates with it
    headAt : List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> Proj {r = rosterOf (envOf s)} ctx fs -> Nat -> List Nat -> Lookup (List Nat)
    headAt sel p i lc = foundAll one lc
      where
        projWidth : Proj {r = rosterOf (envOf s)} ctx gs -> Nat
        projWidth ProjNil = Z
        projWidth (ProjCons _ more) = S (projWidth more)
        hits : Nat -> Nat -> Bool
        hits c h = case projCol p h of
          Found (rj, cj) => orB ((rj, cj) == (i, c)) (equated sel i rj c == Found cj)
          Missing => False
        one : Nat -> Lookup Nat
        one c = findFirst (hits c) (take (projWidth p) [0 .. projWidth p])

    -- the left side's rows held none before the call at its row's columns `ps` (in the group key's order): each
    -- region projects them from one table's columns, or a table's the region equates with those, that held none
    mutual
      leftHeldEmpty : Founded s -> Rel {r = rosterOf (envOf s)} renv c l -> List Nat -> Bool
      leftHeldEmpty f (Join _ atoms sel pb _ _) ps = case foundAll (projCol pb) ps of
          Found ((ri, c0) :: more) =>
            if all (\(rj, _) => rj == ri) more
              then let cs = MkNonEmpty c0 (map snd more) in any (heldAt cs ri) (zip [0 .. length rows] rows)
              else False
          _ => False
        where
          rows : List RowAtom
          rows = rowAtoms atoms
          heldAt : NonEmpty Nat -> Nat -> (Nat, RowAtom) -> Bool
          heldAt cs ri (j, RowTable l) =
            if j == ri then heldIn f l cs
            else case neFound (equated sel ri j) cs of
                   Found cs' => heldIn f l cs'
                   Missing => False
          heldAt _ _ _ = False
      leftHeldEmpty f (FacetUnion a b rest _) ps = andB (leftHeldEmpty f a ps) (andB (leftHeldEmpty f b ps) (leftArms f rest ps))
      leftHeldEmpty f (DJoin DSemi left _ _ _) ps = leftHeldEmpty f left ps
      leftHeldEmpty f (DJoin DAnti left _ _ _) ps = leftHeldEmpty f left ps
      leftHeldEmpty _ _ _ = False

      leftArms : Founded s -> List (Rel {r = rosterOf (envOf s)} renv c l) -> List Nat -> Bool
      leftArms _ [] _ = True
      leftArms f (a :: as) ps = andB (leftHeldEmpty f a ps) (leftArms f as ps)

    mutual
      -- the columns of a derived relation `x` every row of it read from `t` carries `t`'s lead at (in the group key's
      -- order), through its definition; `fuel` bounds the definitions read through
      leadOf : Founded s -> Nat -> QualName -> Lookup (List Nat)
      leadOf _ Z _ = Missing
      leadOf f (S k) x = case lookupMap x d of
        Found def => termLead f k def.defBody
        Missing => Missing

      termLead : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Lookup (List Nat)
      termLead f fuel (Join _ atoms sel p _ _) = agree (rowLeads f fuel sel p 0 (rowAtoms atoms))
      termLead f fuel (FacetUnion a b rest _) = agree (armLead f fuel a ++ armLead f fuel b ++ armLeads f fuel rest)
      termLead _ _ _ = Missing

      -- each reading row's head positions carrying `t`'s lead (row `i` first)
      rowLeads : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> Proj {r = rosterOf (envOf s)} ctx fs -> Nat -> List RowAtom -> List (Lookup (List Nat))
      rowLeads _ _ _ _ _ [] = []
      rowLeads f fuel sel p i (a :: as) =
        let rest = rowLeads f fuel sel p (S i) as in
        if rowReads a
          then (case rowCarries f fuel a of
                  Found lc => headAt sel p i lc
                  Missing => Missing) :: rest
          else rest

      -- each arm reading `t`'s positions
      armLeads : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> List (Lookup (List Nat))
      armLeads _ _ [] = []
      armLeads f fuel (a :: as) = if occurs a then termLead f fuel a :: armLeads f fuel as else armLeads f fuel as

      armLead : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> List (Lookup (List Nat))
      armLead f fuel a = if occurs a then [termLead f fuel a] else []

      -- the columns a row of a region carries `t`'s lead at: `t`'s own lead, or a derived relation's (leadOf)
      rowCarries : Founded s -> Nat -> RowAtom -> Lookup (List Nat)
      rowCarries f _ (RowTable x) = if x == t then Found (neToList f.lead) else Missing
      rowCarries f fuel (RowDerived x) = leadOf f fuel x
      rowCarries _ _ (RowLet _) = Missing
      rowCarries _ _ RowOther = Missing

    -- every read of `t` in an antijoin's right side carries `t`'s lead at columns it equates with the left row's
    -- (the row after the region's atoms), where the left side held none before the call
    mutual
      anchored : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c l -> Rel {r = rosterOf (envOf s)} renv (l :: c) rh -> Bool
      anchored f fuel left (Join _ atoms sel _ _ _) =
        let rows = rowAtoms atoms
            n = length rows in
        all (\(i, a) => case rowCarries f fuel a of
                           Found (lc :: lcs) => case neFound (equated sel i n) (MkNonEmpty lc lcs) of
                             Found ps => leftHeldEmpty f left (neToList ps)
                             Missing => False
                           _ => False)
            (filter (\(_, a) => rowReads a) (zip [0 .. n] rows))
      anchored f fuel left (FacetUnion a b rest _) = andB (anchored f fuel left a) (andB (anchored f fuel left b) (anchoredArms f fuel left rest))
      anchored _ _ _ term = not (occurs term)

      anchoredArms : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c l -> List (Rel {r = rosterOf (envOf s)} renv (l :: c) rh) -> Bool
      anchoredArms _ _ _ [] = True
      anchoredArms f fuel left (a :: as) = andB (anchored f fuel left a) (anchoredArms f fuel left as)

    -- every negative read of `t` in a term is an anchored antijoin's (`anchored`); a positive read loses no row
    mutual
      keeps : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Bool
      keeps f fuel (Join _ atoms _ _ _ _) = keepsRows f fuel (rowAtoms atoms)
      keeps f fuel (FacetUnion a b rest _) = andB (keeps f fuel a) (andB (keeps f fuel b) (keepsArms f fuel rest))
      keeps f fuel (Let bound body _) = andB (keeps f fuel bound) (keeps f fuel body)
      keeps f fuel (DJoin DAnti left right _ _) = andB (keeps f fuel left) (anchored f fuel left right)
      keeps f fuel (DJoin DSemi left right _ _) = andB (keeps f fuel left) (keeps f fuel right)
      keeps f fuel (DJoin DInner left right _ _) = andB (keeps f fuel left) (keeps f fuel right)
      keeps f fuel (DJoin DMark left right _ _) = andB (keeps f fuel left) (not (occurs right))
      keeps _ _ term = not (occurs term)

      keepsArms : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> Bool
      keepsArms _ _ [] = True
      keepsArms f fuel (a :: as) = andB (keeps f fuel a) (keepsArms f fuel as)

      -- a derived relation's rows reading `t` read through its definition
      keepsRows : Founded s -> Nat -> List RowAtom -> Bool
      keepsRows _ _ [] = True
      keepsRows f fuel (RowDerived x :: rest) = andB (keepsDerived f fuel x) (keepsRows f fuel rest)
      keepsRows f fuel (_ :: rest) = keepsRows f fuel rest

      keepsDerived : Founded s -> Nat -> QualName -> Bool
      keepsDerived _ Z x = not (readsT x)
      keepsDerived f (S k) x = orB (not (readsT x)) $ case lookupMap x d of
        Found def => keeps f k def.defBody
        Missing => False

export
leaversNone : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List (Founded s)
           -> (t : QualName) -> (q : QualName) -> Bool
leaversNone s d checks founded = leaversNoneWith s d checks founded []

||| How a write makes a relation (a table, or a derived relation through its definition, Logical.Definitions.sideReadsOf)
||| gain rows: they arrive by an insert into a relation it reads positively (but where `none` proves those inserts make
||| no row arrive, arrivalsNone); it gains them otherwise by an update of one, a deletion under its antijoin, or any
||| change below an aggregation, an order or a recursion.
record Gains where
  constructor MkGains
  arrive : Bool
  otherwise : Bool

-- Keep every Inserts/Deletes effect and only those Updates effects whose modified columns touch a demanded column.
filterEffects : (QualName -> List Nat -> Bool) -> QualName -> List WriteEffect -> List WriteEffect
filterEffects touches t = filter (\e => case e of
  Inserts => True
  Deletes => True
  Updates cs => touches t (neToList cs))

effectsFor : Effects -> TotalMap QualName (List (NonEmpty Nat)) -> (QualName -> List Nat -> Bool) -> QualName -> List WriteEffect
effectsFor direct advs touches t =
  filterEffects touches t (effectsAt direct t)
    ++ concatMap (\cs => if touches t (neToList cs) then [Updates cs] else []) (lookupOr [] (lookupMap t advs))

gainsOfAt : Definitions r -> (QualName -> List WriteEffect) -> (unchanged : QualName -> Bool) -> (none : QualName -> QualName -> Bool) -> QualName -> Gains
gainsOfAt d effAt unchanged none q =
  if unchanged q then MkGains False False
  else
    let reads = sideReadsOf d q in
    MkGains (any (\(t, how) => andB (how == ReadsPositively) (andB (inserts (effAt t)) (not (none t q)))) reads)
            (any (\(t, how) => let es = effAt t in case how of
                    ReadsPositively => any (\e => case e of { Updates _ => True; _ => False }) es
                    ReadsNegatively => removes es
                    ReadsOpaquely => not (isNil es)) reads)

gainsOfWith : Definitions r -> Effects -> (unchanged : QualName -> Bool) -> (none : QualName -> QualName -> Bool) -> QualName -> Gains
gainsOfWith d effects = gainsOfAt d (effectsAt effects)

gainsOf : Definitions r -> Effects -> (none : QualName -> QualName -> Bool) -> QualName -> Gains
gainsOf d effects none = gainsOfWith d effects (\_ => False) none

definedProbesAt : {s : CheckedSchema} -> Definitions (rosterOf (envOf s))
               -> (childEffAt : QualName -> List WriteEffect) -> (parentEffAt : QualName -> List WriteEffect)
               -> (unchanged : QualName -> Bool) -> (parentNoLeavers : QualName -> Bool)
               -> (none : QualName -> QualName -> Bool) -> (kept : QualName -> QualName -> Bool)
               -> SetWiseCheck s -> List (CommitProbe s)
definedProbesAt d childEffAt parentEffAt unchanged parentNoLeavers none kept k =
  let child = declName (envOf s) (checkChild k)
      parent = declName (envOf s) (checkParent k)
      parentReads = sideReadsOf d parent
      gains = gainsOfAt d childEffAt unchanged none child
      parentSafe = parentNoLeavers parent
      losesOtherwise =
        if parentSafe then False
        else any (\(q, how) => let es = parentEffAt q in case how of
                    ReadsPositively => removes es
                    ReadsNegatively => any (\e => case e of { Updates _ => True; _ => False }) es
                    ReadsOpaquely => not (isNil es)) parentReads
      inserted =
        if parentSafe then []
        else nub (map fst (filter (\(q, how) => andB (how == ReadsNegatively) (andB (inserts (parentEffAt q)) (not (kept q parent)))) parentReads))
  in (if gains.arrive then [MkCommitProbe k SeekParentOfArrivals] else [])
       ++ (if orB gains.otherwise losesOtherwise
             then [MkCommitProbe k SeekChildrenOfLeavers]
             else case inserted of
                    [] => []
                    (q :: qs) => [DerivedLeavers k (MkNonEmpty q qs)])

definedProbesWith : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> Effects
                 -> (unchanged : QualName -> Bool) -> (parentNoLeavers : QualName -> Bool)
                 -> (none : QualName -> QualName -> Bool) -> (kept : QualName -> QualName -> Bool)
                 -> SetWiseCheck s -> List (CommitProbe s)
definedProbesWith d effects = definedProbesAt d (effectsAt effects) (effectsAt effects)

export
definedProbes : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> Effects -> (none : QualName -> QualName -> Bool)
             -> (kept : QualName -> QualName -> Bool) -> SetWiseCheck s -> List (CommitProbe s)
definedProbes d effects = definedProbesWith d effects (\_ => False) (\_ => False)

-- Every probe a program's writes need, in statement order: per set-wise check, one per probe its violation delta needs;
-- then per probed tuple constraint over a derived relation and probed derived key, one per way the write makes the
-- relation gain rows. Arrivals the write's founded keys prove empty (arrivalsNone), leavers they prove none of
-- (leaversNone), and derived relations proved unchanged or leaver-free by FreshKeyInvariance are probed by none.
-- Accumulator advances on an owner are retained only for consumers whose transitively read columns intersect the
-- advanced accumulator columns (or any computed column reading them).
probesFor : (s : CheckedSchema) -> CatSchemaCache s -> Definitions (rosterOf (envOf s)) -> Effects -> TotalMap QualName (List (NonEmpty Nat))
         -> List (Founded s) -> List (SetWiseCheck s)
         -> List (DerivedTupleCheck s) -> List (DenialIR s) -> List (AccumulatedTupleCheck s) -> List (DerivedKeyCheck s) -> List (CommitProbe s)
probesFor s cache d direct advs founded checks tuples denials accTuples keys =
  let effects = combineEffects direct advs
      invs = computeInvariances s d checks effects founded in
  concatMap (probesOf effects invs) checks
    ++ concatMap (\c => gained effects invs (tupleCheckRelation c) (DerivedTupleProbe c)) tuples
    ++ concatMap (denialGained invs) denials
    ++ concatMap (accProbe effects) accTuples
    ++ concatMap (\c => gained effects invs (keyCheckRelation c) (DerivedKeyProbe c)) keys
  where
    hasUpdatesOn : List QualName -> Bool
    hasUpdatesOn qs = any (\t =>
      not (isNil (lookupOr [] (lookupMap t advs)))
      || any (\e => case e of { Updates _ => True; _ => False }) (effectsAt direct t)) qs

    cachedDefDem : QualName -> Lookup (TotalMap QualName ColDemand)
    cachedDefDem q = case lookupMap q cache.defDemands of
      Found dem => dem
      Missing => case lookupMap q d of
        Found def => transitiveTableDemands d allSetDemand def.defBody
        Missing => Missing

    cachedDenialDem : DenialIR s -> Lookup (TotalMap QualName ColDemand)
    cachedDenialDem dc = case lookupMap (declName (envOf s) dc.denialDecl) cache.denialDemands of
      Found dem => dem
      Missing => transitiveTableDemands d allSetDemand dc.denialBody

    derivedEffAt : QualName -> QualName -> List WriteEffect
    derivedEffAt q =
      let reads = map fst (sideReadsOf d q) in
      if not (hasUpdatesOn reads) then effectsAt direct
      else effectsFor direct advs (demandsTouchColumns (cachedDefDem q))

    sideEffAt : QualName -> List Nat -> QualName -> List WriteEffect
    sideEffAt q baseCols =
      let reads = map fst (sideReadsOf d q) in
      if not (hasUpdatesOn reads) then effectsAt direct
      else case lookupMap q d of
        Found _ => effectsFor direct advs (demandsTouchColumns (cachedDefDem q))
        Missing =>
          effectsFor direct advs (\o, cols => andB (o == q) (any (\c => elem c baseCols) cols))

    accProbe : Effects -> AccumulatedTupleCheck s -> List (CommitProbe s)
    accProbe effects c =
      let deps = tupleCheckDeps s (accTupleRelation c) (accTupleCheckOf c)
          es = effectsAt effects (declName (envOf s) (accTupleRelation c))
          touched = any (\e => case e of
            Inserts => True
            Updates cols => any (\p => elem p deps) (neToList cols)
            Deletes => False) es
      in if touched then [AccumulatedTupleProbe c] else []
    none : Effects -> List GroupInvariance -> QualName -> QualName -> Bool
    none effects invs t q = arrivalsNoneWith s d checks effects founded invs t q
    denialGained : List GroupInvariance -> DenialIR s -> List (CommitProbe s)
    denialGained _ dc =
      let reads = readsOf d dc.denialBody
          effAt =
            if not (hasUpdatesOn (map fst reads)) then effectsAt direct
            else effectsFor direct advs (demandsTouchColumns (cachedDenialDem dc))
          arrive = any (\(t, how) => andB (how == ReadsPositively) (inserts (effAt t))) reads
          otherwise = any (\(t, how) => let es = effAt t in case how of
            ReadsPositively => any (\e => case e of { Updates _ => True; _ => False }) es
            ReadsNegatively => removes es
            ReadsOpaquely => not (isNil es)) reads
      in case nub (map fst reads) of
           [] => []
           (t :: ts) => map (\p => DenialProbe dc p (MkNonEmpty t ts))
                            ((if arrive then [RowsArrive] else []) ++ (if otherwise then [RowsGainedOtherwise] else []))
    -- one probe per way the write makes the derived relation gain rows, each with the relations its definition reads
    gained : Effects -> List GroupInvariance -> Decl (envOf s) KRelation -> (DerivedGain -> NonEmpty QualName -> CommitProbe s) -> List (CommitProbe s)
    gained effects invs r probe =
      let q = declName (envOf s) r
          gains = gainsOfAt d (derivedEffAt q) (unchangedIn invs) (none effects invs) q
      in case nub (map fst (sideReadsOf d q)) of
           [] => []
           (t :: ts) => map (\p => probe p (MkNonEmpty t ts))
                            ((if gains.arrive then [RowsArrive] else []) ++ (if gains.otherwise then [RowsGainedOtherwise] else []))
    shapeOf : SetWiseCheck s -> OpShape
    shapeOf k = setWiseViolation (declName (envOf s) (checkChild k)) (keyPositions s (checkChild k)) (shapeRows (checkChildRows k))
                                 (declName (envOf s) (checkParent k)) (keyPositions s (checkParent k)) (shapeRows (checkParentRows k))
                                 (pairedPositions k)
    probesOf : Effects -> List GroupInvariance -> SetWiseCheck s -> List (CommitProbe s)
    probesOf effects invs k = case checkObligation k of
      ProbeThroughDefinitions =>
        let pairs = neToList (pairedPositions k)
            childEff = sideEffAt (declName (envOf s) (checkChild k)) (nub (map fst pairs ++ sideReads (checkChildRows k)))
            parentEff = sideEffAt (declName (envOf s) (checkParent k)) (nub (map snd pairs ++ sideReads (checkParentRows k)))
        in definedProbesAt d childEff parentEff (unchangedIn invs) (noLeaversIn invs) (none effects invs) (leaversNoneWith s d checks founded invs) k
      _ => map (MkCommitProbe k) (setWiseProbes effects (shapeOf k))

||| A write's commit-time probes in its catalogue statements' order (catalogueOf's last statements of the write): each
||| of the installation's ordered checks (orderedChecks) its changes can break, with each probe its violation delta
||| needs, but those of arrivals the keys it founds prove empty (`founded`: the per-call write's foundedBy; a load founds
||| no key). The catalogue's probe statements are these, so the planner reads the same probes, never a recount.
||| A relation proved empty (Check.Catalogue's ProvedEmpty) is changed by no write that commits (its every insert is
||| refused by its column's type), so its changes are no effect; and a check whose violation needs a row of it (its
||| child, or the derived relation a probed tuple constraint or key is over) holds by construction and probes nothing.
export
commitProbesWith : {s : CheckedSchema} -> CatSchemaCache s -> Definitions (rosterOf (envOf s)) -> List (DenialIR s) -> (founded : List (Founded s))
                -> WriteIR (rosterOf (envOf s)) -> List (CommitProbe s)
commitProbesWith cache d denials founded w =
  let (direct, advs) = splitEffectsWith s cache.accumulatorsByMember cache.foldTriggers (filter (\c => not (memberMap (relRefName c.target) cache.emptySet)) (writeChanges w)) in
  probesFor s cache d direct advs founded
    cache.liveChecks
    cache.liveTuples
    denials
    cache.liveAccTuples
    cache.liveKeys

export
commitProbesOf : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List (DenialIR s) -> (founded : List (Founded s))
              -> WriteIR (rosterOf (envOf s)) -> List (CommitProbe s)
commitProbesOf d checks denials founded w =
  commitProbesWith (catSchemaCacheOf s checks) d denials founded w

-- ===========================================================================================================
-- Read-query lock-group binding extraction and denial/derived-probe group locality
-- ===========================================================================================================

-- Structural equality on GroupBinding lists for safe intersection across occurrences of a relation.
sameGroupBinding : GroupBinding -> GroupBinding -> Bool
sameGroupBinding a b = andB (a.bindGroup == b.bindGroup) (a.bindKey == b.bindKey)

sameGroupBindings : List GroupBinding -> List GroupBinding -> Bool
sameGroupBindings [] [] = True
sameGroupBindings (a :: as) (b :: bs) = andB (sameGroupBinding a b) (sameGroupBindings as bs)
sameGroupBindings _ _ = False

-- Bindings present in EVERY list of a non-empty list of binding lists (intersection across triggering changes).
commonGroupBindings : List (List GroupBinding) -> List GroupBinding
commonGroupBindings [] = []
commonGroupBindings (bs :: rest) =
  filter (\b => all (\ys => any (sameGroupBinding b) ys) rest) bs

dedupBindingSets : List (List GroupBinding) -> List (List GroupBinding)
dedupBindingSets = go []
  where
    go : List (List GroupBinding) -> List (List GroupBinding) -> List (List GroupBinding)
    go acc [] = reverse acc
    go acc (x :: xs) = if any (sameGroupBindings x) acc then go acc xs else go (x :: acc) xs

groupNameOfDeclaredBind : GroupBinding -> List QualName
groupNameOfDeclaredBind b = case b.bindGroup of
  Declared q => [q]
  GrainOf q _ => [q]
  _ => []

bindsForDeclaredGroup : QualName -> List GroupBinding -> List GroupBinding
bindsForDeclaredGroup gName = filter (\b => case b.bindGroup of
  Declared q => q == gName
  GrainOf q _ => q == gName
  _ => False)

-- Every declared lock group `gName` bound by EVERY triggering list in `bsList` (non-empty), paired with the
-- deduplicated per-triggering binding lists for `gName`. When multiple triggering changes bind distinct keys of the
-- same declared lock group `g` (e.g. distinct batch parameters `active.studentId` and `clocks.studentId`), emitting
-- one access per key set soundly requires the lock plan to lock the union of all triggering keys while failing closed
-- whenever ANY triggering change lacks `g`.
commonGroupKeySets : List (List GroupBinding) -> List (QualName, NonEmpty (List GroupBinding))
commonGroupKeySets [] = []
commonGroupKeySets (b0 :: more) =
  let allTrigs = b0 :: more
      candNames = nub (concatMap groupNameOfDeclaredBind b0) in
  concatMap (\gName =>
    let perTrig = map (bindsForDeclaredGroup gName) allTrigs in
    if all (not . isNil) perTrig
      then case dedupBindingSets perTrig of
             (x :: xs) => [(gName, MkNonEmpty x xs)]
             [] => []
      else []) candNames

-- Extract a direct pin from a scalar expression (parameter, claim, literal constant, or transaction UTC date).
pinOfExpr : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> {0 tp : ScalarTy (rosterOf (envOf s))}
         -> Expr {r = rosterOf (envOf s)} ctx tp -> Lookup KeyPin
pinOfExpr s (EParam p tp) = Found (PinParam p (spellTy (envOf s) tp))
pinOfExpr s (EClaim cl) = Found (PinClaim (claimMember cl) (spellTy (envOf s) (claimType cl)))
pinOfExpr s (ELit tp lit) = mapLookup (\t => PinConst t (spellTy (envOf s) tp)) (litPgText lit)
pinOfExpr s e = if isTxUtcDateExpr e then Found (PinTxUtcDate (spellTy (envOf s) (exprTy e))) else Missing

-- Collect column-to-column equalities and direct column pins from a boolean expression (flattening EAnd).
mutual
  exprEqsAndPins : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))}
                -> Expr {r = rosterOf (envOf s)} ctx TyBool
                -> (List ((Nat, Nat), (Nat, Nat)), List ((Nat, Nat), KeyPin))
  exprEqsAndPins s (EAnd a b cs) =
    let (e1, p1) = exprEqsAndPins s a
        (e2, p2) = exprEqsAndPins s b
        (e3, p3) = exprEqsAndPinsList s cs
     in (e1 ++ e2 ++ e3, p1 ++ p2 ++ p3)
  exprEqsAndPins s e = case equalityRead e of
    EqualityOf l r => case (l, r) of
      (ECol r1 c1, ECol r2 c2) => ([((rowPos r1, colPos c1), (rowPos r2, colPos c2))], [])
      (ECol row col, other) => case pinOfExpr s other of
        Found pin => ([], [((rowPos row, colPos col), pin)])
        Missing => ([], [])
      (other, ECol row col) => case pinOfExpr s other of
        Found pin => ([], [((rowPos row, colPos col), pin)])
        Missing => ([], [])
      _ => ([], [])
    NotAnEquality => ([], [])

  exprEqsAndPinsList : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))}
                    -> List (Expr {r = rosterOf (envOf s)} ctx TyBool)
                    -> (List ((Nat, Nat), (Nat, Nat)), List ((Nat, Nat), KeyPin))
  exprEqsAndPinsList _ [] = ([], [])
  exprEqsAndPinsList s (x :: xs) =
    let (e1, p1) = exprEqsAndPins s x
        (e2, p2) = exprEqsAndPinsList s xs
     in (e1 ++ e2, p1 ++ p2)

-- One atom of a region with the metadata needed for pin extraction and group-locality analysis.
data AtomEntry : (0 r : Roster) -> Type where
  EntryRel : QualName -> Heading r -> AtomEntry r
  EntryDerived : QualName -> Heading r -> AtomEntry r
  EntryBatchRows : String -> Heading r -> AtomEntry r
  EntryLet : Nat -> Heading r -> AtomEntry r
  EntryCall : AtomEntry r
  EntryOther : AtomEntry r

atomEntries : Atoms {r} renv cenv out -> List (AtomEntry r)
atomEntries AtomsNil = []
atomEntries (AtomsSnoc rest a) = entryOf a :: atomEntries rest
  where
    entryOf : Atom {r} renv cenv h -> AtomEntry r
    entryOf (AtomRel (MkRelRef q hd _ _)) = EntryRel q hd
    entryOf (AtomDerived (MkDerivedRef q hd _)) = EntryDerived q hd
    entryOf (AtomRows (RowsOfParam p) hd) = EntryBatchRows p hd
    entryOf (AtomLet hd ix) = EntryLet (letPos ix) hd
    entryOf (AtomCall _ _ _) = EntryCall
    entryOf _ = EntryOther
atomEntries (AtomsBuiltin rest _ _) = EntryOther :: atomEntries rest

-- Resolve the canonical pin for `(row, col)` across its equality class (preferring PinParam/PinClaim over PinBatchField).
resolvePin : List ((Nat, Nat), (Nat, Nat)) -> List ((Nat, Nat), KeyPin) -> (Nat, Nat) -> Lookup KeyPin
resolvePin eqs pins rc =
  let cls = colClass eqs rc
      found = concatMap (\(cell, pin) => if elem cell cls then [pin] else []) pins
   in headLookup (sort found)

-- Build a typed KeyTuple from resolved pins on `row` at positions `ps`, requiring each pin's slot type to match.
tupleFromPins : ((Nat, Nat) -> Lookup KeyPin) -> Nat -> (tys : List TypeSpelling) -> List Nat -> Lookup (KeyTuple tys)
tupleFromPins _ _ [] [] = Found KNil
tupleFromPins res row (k :: ks) (p :: ps) = case res (row, p) of
  Found pin =>
    if pinSpelling pin == k
      then mapLookup (keyTermOfPin {t = k} pin :&) (tupleFromPins res row ks ps)
      else Missing
  Missing => Missing
tupleFromPins _ _ _ _ = Missing

-- Output column pins of a projection over an already-resolved lookup function.
projOutPins : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> {0 fs : List (Attribute (rosterOf (envOf s)))}
           -> ((Nat, Nat) -> Lookup KeyPin) -> Nat -> Proj {r = rosterOf (envOf s)} ctx fs -> List (Nat, KeyPin)
projOutPins _ _ _ ProjNil = []
projOutPins s res h (ProjCons e rest) =
  let here = case pinOfExpr s e of
        Found pin => [(h, pin)]
        Missing => case colRef e of
          Found rc => case res rc of
            Found pin => [(h, pin)]
            Missing => []
          Missing => []
   in here ++ projOutPins s res (S h) rest

-- Output column pins of a projection reading directly from row pin lists (e.g. DJoin InnerOut/MarkOut).
projFromRowPins : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> {0 fs : List (Attribute (rosterOf (envOf s)))}
               -> List (List (Nat, KeyPin)) -> Nat -> Proj {r = rosterOf (envOf s)} ctx fs -> List (Nat, KeyPin)
projFromRowPins s rowPins = projOutPins s (\(ri, ci) => readThen (indexList ri rowPins) (lookupAssoc ci))

-- Grouping output pins: each GroupKey preserving a direct pin or a pinned input column.
groupingOutPins : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> {0 fs : List (Attribute (rosterOf (envOf s)))}
               -> List (Nat, KeyPin) -> Nat -> Grouping {r = rosterOf (envOf s)} ctx fs -> List (Nat, KeyPin)
groupingOutPins _ _ _ GroupNil = []
groupingOutPins s inPins h (GroupKey e rest) =
  let here = case pinOfExpr s e of
        Found pin => [(h, pin)]
        Missing => case colRef e of
          Found (Z, ci) => case lookupAssoc ci inPins of
            Found pin => [(h, pin)]
            Missing => []
          _ => []
   in here ++ groupingOutPins s inPins (S h) rest
groupingOutPins s inPins h (GroupAgg _ _ _ rest) = groupingOutPins s inPins (S h) rest

-- Merge a newly observed occurrence of `q` into the binding map: `q` keeps a binding iff EVERY occurrence of `q`
-- in the statement agrees on the exact same GroupBinding list.
recordRelBind : QualName -> Lookup (List GroupBinding) -> TotalMap QualName (Lookup (List GroupBinding))
             -> TotalMap QualName (Lookup (List GroupBinding))
recordRelBind q b m = case lookupMap q m of
  Missing => insertMap q b m
  Found prev => insertMap q (merge prev b) m
  where
    merge : Lookup (List GroupBinding) -> Lookup (List GroupBinding) -> Lookup (List GroupBinding)
    merge (Found as) (Found bs) = if sameGroupBindings as bs then Found as else Missing
    merge _ _ = Missing

-- Group-locality analysis for denial, derived-relation commit probes, and stored-derived table reads:
-- `locOk = True` means EVERY occurrence of every base relation belonging to lock group `g` (directly or through
-- derived definitions, lets, semijoins, and antijoins) within each branch has its `g`-lead columns transitively
-- equated to the same single `g`-key value, so triggering the probe from changes all bound to `g` at key `k`
-- guarantees every probed `g`-relation is accessed solely at key `k`.
record GroupLocality where
  constructor MkGroupLocality
  locOk : Bool
  locHasGroup : Bool
  locOutLeads : List (List Nat)

badLocality : GroupLocality
badLocality = MkGroupLocality False False []

mutual
  locAtomsMemo : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> Decl (envOf s) KLockGroup
              -> Nat -> List GroupLocality -> Nat -> List (AtomEntry (rosterOf (envOf s)))
              -> TotalMap QualName GroupLocality
              -> (Lookup (List (Nat, List (List Nat))), TotalMap QualName GroupLocality)
  locAtomsMemo _ _ _ _ _ _ [] memo = (Found [], memo)
  locAtomsMemo s defs g fuel letLocs i (EntryRel q _ :: rest) memo =
    case relationNamed s q of
      Missing => locAtomsMemo s defs g fuel letLocs (S i) rest memo
      Found r => case declaredGroupOf s r of
        Found (g', lead) =>
          let (res, memo1) = locAtomsMemo s defs g fuel letLocs (S i) rest memo in
          (readThen res (\more =>
            if declName (envOf s) g' == declName (envOf s) g
              then Found ((i, [map columnPos (neToList lead)]) :: more)
              else Found more), memo1)
        Missing => case definition s r of
          DerivedBody _ => case lookupMap q memo of
            Found sub =>
              if not sub.locOk then (Missing, memo)
              else if andB sub.locHasGroup (isNil sub.locOutLeads) then (Missing, memo)
              else let (res, memo1) = locAtomsMemo s defs g fuel letLocs (S i) rest memo in
                   (readThen res (\more => Found (if sub.locHasGroup then (i, sub.locOutLeads) :: more else more)), memo1)
            Missing => case fuel of
              Z => (Missing, memo)
              S k => case lookupMap q defs of
                Missing => (Missing, memo)
                Found def =>
                  let (sub, memo0) = relLocalizedMemo s defs g k [] [] def.defBody memo
                      memo1 = insertMap q sub memo0 in
                  if not sub.locOk then (Missing, memo1)
                  else if andB sub.locHasGroup (isNil sub.locOutLeads) then (Missing, memo1)
                  else let (res, memo2) = locAtomsMemo s defs g (S k) letLocs (S i) rest memo1 in
                       (readThen res (\more => Found (if sub.locHasGroup then (i, sub.locOutLeads) :: more else more)), memo2)
          _ => locAtomsMemo s defs g fuel letLocs (S i) rest memo
  locAtomsMemo s defs g fuel letLocs i (EntryDerived q _ :: rest) memo =
    case lookupMap q memo of
      Found sub =>
        if not sub.locOk then (Missing, memo)
        else if andB sub.locHasGroup (isNil sub.locOutLeads) then (Missing, memo)
        else let (res, memo1) = locAtomsMemo s defs g fuel letLocs (S i) rest memo in
             (readThen res (\more => Found (if sub.locHasGroup then (i, sub.locOutLeads) :: more else more)), memo1)
      Missing => case fuel of
        Z => (Missing, memo)
        S k => case lookupMap q defs of
          Missing => (Missing, memo)
          Found def =>
            let (sub, memo0) = relLocalizedMemo s defs g k [] [] def.defBody memo
                memo1 = insertMap q sub memo0 in
            if not sub.locOk then (Missing, memo1)
            else if andB sub.locHasGroup (isNil sub.locOutLeads) then (Missing, memo1)
            else let (res, memo2) = locAtomsMemo s defs g (S k) letLocs (S i) rest memo1 in
                 (readThen res (\more => Found (if sub.locHasGroup then (i, sub.locOutLeads) :: more else more)), memo2)
  locAtomsMemo s defs g fuel letLocs i (EntryLet ix _ :: rest) memo =
    case indexList ix letLocs of
      Missing => (Missing, memo)
      Found sub =>
        if not sub.locOk then (Missing, memo)
        else if andB sub.locHasGroup (isNil sub.locOutLeads) then (Missing, memo)
        else let (res, memo1) = locAtomsMemo s defs g fuel letLocs (S i) rest memo in
             (readThen res (\more => Found (if sub.locHasGroup then (i, sub.locOutLeads) :: more else more)), memo1)
  locAtomsMemo _ _ _ _ _ _ (EntryCall :: _) memo = (Missing, memo)
  locAtomsMemo s defs g fuel letLocs i (_ :: rest) memo = locAtomsMemo s defs g fuel letLocs (S i) rest memo

  relLocalizedMemo : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                  -> Definitions (rosterOf (envOf s)) -> Decl (envOf s) KLockGroup
                  -> Nat -> List GroupLocality -> List (List (List Nat))
                  -> Rel {r = rosterOf (envOf s)} renv cenv h -> TotalMap QualName GroupLocality
                  -> (GroupLocality, TotalMap QualName GroupLocality)
  relLocalizedMemo s defs g fuel letLocs corrLocs (Join _ atoms sel proj _ _) memo =
    let eqs = fst (exprEqsAndPinsList s sel)
        entries = atomEntries atoms
        n = length entries
        outerAnchors = concatMap (\(k, lss) => if isNil lss then [] else [(n + k, lss)]) (zip [0 .. length corrLocs] corrLocs)
        (atomsRes, memo1) = locAtomsMemo s defs g fuel letLocs 0 entries memo
     in case atomsRes of
          Missing => (badLocality, memo1)
          Found [] =>
            let outLeads = nub (concatMap (\(oi, lss) => concatMap (projAllColsOf eqs proj oi) lss) outerAnchors)
             in (MkGroupLocality True False outLeads, memo1)
          Found ((i0, lss0) :: more) =>
            let anchorsAll : List Nat -> Bool
                anchorsAll lead0 =
                  andB (all (\(im, lssm) => any (\lm => colsEquated eqs i0 lead0 im lm) lssm) more)
                       (orB (isNil outerAnchors) (any (\(oi, olss) => any (\ol => colsEquated eqs i0 lead0 oi ol) olss) outerAnchors))
             in case findFirst anchorsAll lss0 of
                  Missing => (badLocality, memo1)
                  Found lead0 => (MkGroupLocality True True (nub (projAllColsOf eqs proj i0 lead0)), memo1)
  relLocalizedMemo s defs g fuel letLocs corrLocs (DJoin _ left right out _) memo =
    let (li, memo1) = relLocalizedMemo s defs g fuel letLocs corrLocs left memo in
    if not li.locOk then (badLocality, memo1)
    else let (ri, memo2) = relLocalizedMemo s defs g fuel letLocs (li.locOutLeads :: corrLocs) right memo1 in
         if not ri.locOk then (badLocality, memo2)
         else if andB li.locHasGroup (andB ri.locHasGroup (isNil li.locOutLeads)) then (badLocality, memo2)
         else let outLeads = case out of
                    SemiOut => li.locOutLeads
                    AntiOut => li.locOutLeads
                    InnerOut _ proj =>
                      if li.locHasGroup then nub (concatMap (projAllColsOf [] proj 1) li.locOutLeads)
                      else nub (concatMap (projAllColsOf [] proj 0) ri.locOutLeads)
                    MarkOut _ proj => nub (concatMap (projAllColsOf [] proj 1) li.locOutLeads)
               in (MkGroupLocality True (orB li.locHasGroup ri.locHasGroup) outLeads, memo2)
  relLocalizedMemo s defs g fuel letLocs corrLocs (FacetUnion a b rest _) memo =
    let (ia, memo1) = relLocalizedMemo s defs g fuel letLocs corrLocs a memo
        (ib, memo2) = relLocalizedMemo s defs g fuel letLocs corrLocs b memo1
        (ir, memo3) = locArmsMemo s defs g fuel letLocs corrLocs rest memo2
        allArms = ia :: ib :: ir
     in if not (all (.locOk) allArms) then (badLocality, memo3)
        else let hasG = any (.locHasGroup) allArms
                 outLeads = if all (.locHasGroup) allArms
                              then filter (\lc => andB (elem lc ib.locOutLeads) (all (\x => elem lc x.locOutLeads) ir)) ia.locOutLeads
                              else []
              in (MkGroupLocality True hasG outLeads, memo3)
  relLocalizedMemo s defs g fuel letLocs corrLocs (Let bound body _) memo =
    let (bi, memo1) = relLocalizedMemo s defs g fuel letLocs corrLocs bound memo in
    if not bi.locOk then (badLocality, memo1)
    else relLocalizedMemo s defs g fuel (bi :: letLocs) corrLocs body memo1
  relLocalizedMemo s defs g fuel letLocs corrLocs (GroupBy _ input grp _) memo =
    let (ii, memo1) = relLocalizedMemo s defs g fuel letLocs corrLocs input memo in
    if not ii.locOk then (badLocality, memo1)
    else let gMap = groupKeyPairs 0 grp
             lift : List Nat -> Lookup (List Nat)
             lift = foundAll (\c => mapLookup fst (findFirst (\(_, ic) => ic == c) gMap))
          in (MkGroupLocality True ii.locHasGroup (nub (keepFound lift ii.locOutLeads)), memo1)
  relLocalizedMemo s defs g fuel letLocs corrLocs (OrderLimit input _ _) memo =
    relLocalizedMemo s defs g fuel letLocs corrLocs input memo
  relLocalizedMemo _ _ _ _ _ _ (Fix _ _ _) memo = (badLocality, memo)

  locArmsMemo : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
             -> Definitions (rosterOf (envOf s)) -> Decl (envOf s) KLockGroup
             -> Nat -> List GroupLocality -> List (List (List Nat))
             -> List (Rel {r = rosterOf (envOf s)} renv cenv h) -> TotalMap QualName GroupLocality
             -> (List GroupLocality, TotalMap QualName GroupLocality)
  locArmsMemo _ _ _ _ _ _ [] memo = ([], memo)
  locArmsMemo s defs g fuel letLocs corrLocs (a :: as) memo =
    let (la, memo1) = relLocalizedMemo s defs g fuel letLocs corrLocs a memo
        (las, memo2) = locArmsMemo s defs g fuel letLocs corrLocs as memo1
     in (la :: las, memo2)

relLocalizedFuel : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                -> Definitions (rosterOf (envOf s)) -> Decl (envOf s) KLockGroup
                -> Nat -> List GroupLocality -> List (List (List Nat))
                -> Rel {r = rosterOf (envOf s)} renv cenv h -> GroupLocality
relLocalizedFuel s defs g fuel letLocs corrLocs rel = fst (relLocalizedMemo s defs g fuel letLocs corrLocs rel emptyMap)

-- Precompute lock-group locality for every stored derived relation once per schema, testing only lock groups
-- referenced by each stored derived relation's base reads.
storedLocalitiesOf : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> StoragePlan
                  -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat))
storedLocalitiesOf s defs storage =
  foldl addRel emptyMap (declarations (envOf s) KRelation)
  where
    dedupGroups : List QualName -> List (Decl (envOf s) KLockGroup) -> List (Decl (envOf s) KLockGroup)
    dedupGroups _ [] = []
    dedupGroups seen (g :: gs) =
      let gn = declName (envOf s) g in
      if elem gn seen then dedupGroups seen gs else g :: dedupGroups (gn :: seen) gs

    addRel : TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> Decl (envOf s) KRelation
          -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat))
    addRel m r =
      let q = declName (envOf s) r in
      case (definition s r, isStored storage q, lookupMap q defs) of
        (DerivedBody _, True, Found sdef) =>
          let MkNonEmpty spk _ = keyPositions s r
              spkList = neToList spk
              readRels = map fst (sideReadsOf defs q)
              candGroups = dedupGroups [] (concatMap (\rq => case relationNamed s rq of
                Found rr => case declaredGroupOf s rr of
                  Found (g, _) => [g]
                  Missing => []
                Missing => []) readRels) in
          case firstFound (\g =>
                 let sloc = relLocalizedFuel s defs g (S (mapSize defs)) [] [] sdef.defBody
                     leads = filter (\lc => all (\p => elem p spkList) lc) sloc.locOutLeads in
                 if andB sloc.locOk (andB sloc.locHasGroup (not (isNil leads)))
                   then Found (g, leads)
                   else Missing) candGroups of
            Found entry => insertMap q entry m
            Missing => m
        _ => m

-- Declared lock-group binding for base relation or localized stored-derived table `q` at atom row `row`,
-- if all lead columns are pinned from a single source.
bindingForRelAtom : (s : CheckedSchema) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> ((Nat, Nat) -> Lookup KeyPin) -> Nat -> QualName -> Lookup (List GroupBinding)
bindingForRelAtom s storedLocs res row q = case relationNamed s q of
  Missing => Missing
  Found r => case declaredGroupOf s r of
    Found (g, lead) => bindAt g (neToList (neMap columnPos lead))
    Missing => case lookupMap q storedLocs of
      Missing => Missing
      Found (g, leads) => firstFound (bindAt g) leads
  where
    bindAt : Decl (envOf s) KLockGroup -> List Nat -> Lookup (List GroupBinding)
    bindAt g cols =
      let tys = neMap (spellTy (envOf s)) (groupKey s g) in
      case tupleFromPins res row (neToList tys) cols of
        Missing => Missing
        Found tup =>
          let key = MkGroupKey tys tup in
          if keySingleSource key then groupBindingsFor s g key else Missing

-- Intersect pin lists across all occurrences of a Let binding: column `c` is pushed into the Let's bound term
-- only when EVERY occurrence of that Let in the body pins column `c` to the exact same `KeyPin`.
intersectPinLists : List (List (Nat, KeyPin)) -> List (Nat, KeyPin)
intersectPinLists [] = []
intersectPinLists (x :: xs) = filter (\pr => all (elem pr) xs) x

-- Single-pass linear O(|AST|) extraction of pins demanded on EVERY in-scope Let index by `body`:
-- maps each Let index `ix` referenced in `body` to the list of per-occurrence pin lists `(colPos, KeyPin)`.
-- Avoids nested-Let exponential re-traversal by computing all let indices simultaneously in one bottom-up/top-down walk.
mergeDemandMaps : TotalMap Nat (List (List (Nat, KeyPin))) -> TotalMap Nat (List (List (Nat, KeyPin)))
               -> TotalMap Nat (List (List (Nat, KeyPin)))
mergeDemandMaps = unionMapWith (++)

shiftDemandMap : TotalMap Nat (List (List (Nat, KeyPin))) -> TotalMap Nat (List (List (Nat, KeyPin)))
shiftDemandMap m = foldl (\acc, (k, v) => case k of { Z => acc; S k' => insertMap k' v acc }) emptyMap (mapToList m)

mutual
  letDemandsAll : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
               -> List (List (Nat, KeyPin)) -> List (List (Nat, KeyPin)) -> List (Nat, KeyPin)
               -> Rel {r = rosterOf (envOf s)} renv cenv h
               -> (TotalMap Nat (List (List (Nat, KeyPin))), List (Nat, KeyPin))
  letDemandsAll s letPins corrPins pushed (Join _ atoms sel proj _ _) =
    let (eqs, selPins) = exprEqsAndPinsList s sel
        entries = atomEntries atoms
        n = length entries
        batchPins : Nat -> List (AtomEntry (rosterOf (envOf s))) -> List ((Nat, Nat), KeyPin)
        batchPins _ [] = []
        batchPins i (EntryBatchRows b hd :: rest) =
          let attrs = attributes hd
              here = zipWith (\pos, attr => ((i, pos), PinBatchField b (attrNameText attr.attributeName) (spellTy (envOf s) attr.attributeTy)))
                             [0 .. length attrs] attrs
           in here ++ batchPins (S i) rest
        batchPins i (EntryLet ix _ :: rest) =
          let here = case indexList ix letPins of
                Found lps => map (\(c, p) => ((i, c), p)) lps
                Missing => []
           in here ++ batchPins (S i) rest
        batchPins i (_ :: rest) = batchPins (S i) rest
        corrCellPins : List ((Nat, Nat), KeyPin)
        corrCellPins = concatMap (\(k, cps) => map (\(c, p) => ((n + k, c), p)) cps) (zip [0 .. length corrPins] corrPins)
        pushedCellPins : List ((Nat, Nat), KeyPin)
        pushedCellPins = concatMap (\(hPos, p) => case projCol proj hPos of { Found rc => [(rc, p)]; Missing => [] }) pushed
        allPins = selPins ++ batchPins 0 entries ++ corrCellPins ++ pushedCellPins
        res = resolvePin eqs allPins
        occs : Nat -> List (AtomEntry (rosterOf (envOf s))) -> TotalMap Nat (List (List (Nat, KeyPin)))
        occs _ [] = emptyMap
        occs i (EntryLet ix hd :: rest) =
          let width = length (attributes hd)
              here = concatMap (\c => case res (i, c) of { Found p => [(c, p)]; Missing => [] }) (take width [0 .. width])
           in insertWithMap (++) ix [here] (occs (S i) rest)
        occs i (_ :: rest) = occs (S i) rest
        baseOut = projOutPins s res 0 proj
        extraOut = filter (\(hPos, _) => case lookupAssoc hPos baseOut of { Missing => True; Found _ => False }) pushed
     in (occs 0 entries, baseOut ++ extraOut)
  letDemandsAll s letPins corrPins pushed (DJoin _ left right out _) =
    let leftPush = case out of
          SemiOut => pushed
          AntiOut => pushed
          InnerOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (1, c) => [(c, p)]; _ => [] }) pushed
          MarkOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (1, c) => [(c, p)]; _ => [] }) pushed
        rightPush = case out of
          InnerOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (0, c) => [(c, p)]; _ => [] }) pushed
          _ => []
        (lMap, lPins) = letDemandsAll s letPins corrPins leftPush left
        (rMap, rPins) = letDemandsAll s letPins (lPins :: corrPins) rightPush right
        outPins = case out of
          SemiOut => lPins
          AntiOut => lPins
          InnerOut _ proj => projFromRowPins s (rPins :: lPins :: corrPins) 0 proj
          MarkOut _ proj => projFromRowPins s ([] :: lPins :: corrPins) 0 proj
     in (mergeDemandMaps lMap rMap, outPins)
  letDemandsAll s letPins corrPins pushed (FacetUnion a b rest _) =
    let (ma, pa) = letDemandsAll s letPins corrPins pushed a
        (mb, pb) = letDemandsAll s letPins corrPins pushed b
        (mr, prs) = letDemandsAllArms s letPins corrPins pushed rest
        outPins = filter (\pr => andB (elem pr pb) (all (elem pr) prs)) pa
     in (mergeDemandMaps ma (mergeDemandMaps mb mr), outPins)
  letDemandsAll s letPins corrPins pushed (Let b2 body2 _) =
    let (bodyMap, outPins) = letDemandsAll s ([] :: letPins) corrPins pushed body2
        b2Push = intersectPinLists (lookupOr [] (lookupMap Z bodyMap))
        (b2Map, _) = letDemandsAll s letPins corrPins b2Push b2
     in (mergeDemandMaps b2Map (shiftDemandMap bodyMap), outPins)
  letDemandsAll s letPins corrPins pushed (GroupBy _ input grp _) =
    let gMap = groupKeyPairs 0 grp
        inPush = concatMap (\(hPos, p) => case lookupAssoc hPos gMap of { Found ic => [(ic, p)]; Missing => [] }) pushed
        (mIn, inPins) = letDemandsAll s letPins corrPins inPush input
     in (mIn, groupingOutPins s inPins 0 grp)
  letDemandsAll s letPins corrPins pushed (OrderLimit input _ _) =
    letDemandsAll s letPins corrPins pushed input
  letDemandsAll s letPins corrPins _ (Fix base arm _) =
    let (m1, _) = letDemandsAll s letPins corrPins [] base
        (m2, _) = letDemandsAll s ([] :: letPins) corrPins [] arm
     in (mergeDemandMaps m1 (shiftDemandMap m2), [])

  letDemandsAllArms : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                   -> List (List (Nat, KeyPin)) -> List (List (Nat, KeyPin)) -> List (Nat, KeyPin)
                   -> List (Rel {r = rosterOf (envOf s)} renv cenv h)
                   -> (TotalMap Nat (List (List (Nat, KeyPin))), List (List (Nat, KeyPin)))
  letDemandsAllArms _ _ _ _ [] = (emptyMap, [])
  letDemandsAllArms s letPins corrPins pushed (a :: as) =
    let (m1, p1) = letDemandsAll s letPins corrPins pushed a
        (ms, ps) = letDemandsAllArms s letPins corrPins pushed as
     in (mergeDemandMaps m1 ms, p1 :: ps)

-- Walk a `Rel`, extracting (1) for every read base relation, the lock-group bindings agreed upon by every occurrence,
-- and (2) the output column pins propagated to callers (DJoin correlation, Let consumers, change inputs, nested readBacks).
mutual
  walkAtomsFuel : (s : CheckedSchema) -> Definitions (rosterOf (envOf s))
               -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> Nat -> ((Nat, Nat) -> Lookup KeyPin)
               -> Nat -> List (AtomEntry (rosterOf (envOf s))) -> TotalMap QualName (Lookup (List GroupBinding))
               -> TotalMap QualName (Lookup (List GroupBinding))
  walkAtomsFuel _ _ _ _ _ _ [] m = m
  walkAtomsFuel s defs slocs fuel res i (EntryRel q _ :: rest) m =
    walkAtomsFuel s defs slocs fuel res (S i) rest (recordRelBind q (bindingForRelAtom s slocs res i q) m)
  walkAtomsFuel s defs slocs Z res i (EntryDerived q _ :: rest) m =
    walkAtomsFuel s defs slocs Z res (S i) rest (recordRelBind q Missing m)
  walkAtomsFuel s defs slocs (S k) res i (EntryDerived q hd :: rest) m =
    let m' = case lookupMap q defs of
          Missing => recordRelBind q Missing m
          Found def =>
            let width = length (attributes hd)
                pushed = concatMap (\c => case res (i, c) of { Found p => [(c, p)]; Missing => [] }) (take width [0 .. width])
             in fst (walkRelFuel s defs slocs k [] [] pushed m def.defBody)
     in walkAtomsFuel s defs slocs (S k) res (S i) rest m'
  walkAtomsFuel s defs slocs fuel res i (_ :: rest) m = walkAtomsFuel s defs slocs fuel res (S i) rest m

  walkRelFuel : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
             -> Definitions (rosterOf (envOf s)) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> Nat
             -> List (List (Nat, KeyPin)) -> List (List (Nat, KeyPin)) -> List (Nat, KeyPin)
             -> TotalMap QualName (Lookup (List GroupBinding)) -> Rel {r = rosterOf (envOf s)} renv cenv h
             -> (TotalMap QualName (Lookup (List GroupBinding)), List (Nat, KeyPin))
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (Join _ atoms sel proj _ _) =
    let (eqs, selPins) = exprEqsAndPinsList s sel
        entries = atomEntries atoms
        n = length entries
        batchPins : Nat -> List (AtomEntry (rosterOf (envOf s))) -> List ((Nat, Nat), KeyPin)
        batchPins _ [] = []
        batchPins i (EntryBatchRows b hd :: rest) =
          let attrs = attributes hd
              here = zipWith (\pos, attr => ((i, pos), PinBatchField b (attrNameText attr.attributeName) (spellTy (envOf s) attr.attributeTy)))
                             [0 .. length attrs] attrs
           in here ++ batchPins (S i) rest
        batchPins i (EntryLet ix _ :: rest) =
          let here = case indexList ix letPins of
                Found lps => map (\(c, p) => ((i, c), p)) lps
                Missing => []
           in here ++ batchPins (S i) rest
        batchPins i (_ :: rest) = batchPins (S i) rest
        corrCellPins : List ((Nat, Nat), KeyPin)
        corrCellPins = concatMap (\(k, cps) => map (\(c, p) => ((n + k, c), p)) cps) (zip [0 .. length corrPins] corrPins)
        pushedCellPins : List ((Nat, Nat), KeyPin)
        pushedCellPins = concatMap (\(hPos, p) => case projCol proj hPos of { Found rc => [(rc, p)]; Missing => [] }) pushed
        allPins = selPins ++ batchPins 0 entries ++ corrCellPins ++ pushedCellPins
        res = resolvePin eqs allPins
        m' = walkAtomsFuel s defs slocs fuel res 0 entries m
        baseOut = projOutPins s res 0 proj
        extraOut = filter (\(hPos, _) => isMissing (lookupAssoc hPos baseOut)) pushed
     in (m', baseOut ++ extraOut)
    where
      isMissing : Lookup a -> Bool
      isMissing Missing = True
      isMissing (Found _) = False
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (DJoin _ left right out _) =
    let leftPush = case out of
          SemiOut => pushed
          AntiOut => pushed
          InnerOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (1, c) => [(c, p)]; _ => [] }) pushed
          MarkOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (1, c) => [(c, p)]; _ => [] }) pushed
        rightPush = case out of
          InnerOut _ proj => concatMap (\(hPos, p) => case projCol proj hPos of { Found (0, c) => [(c, p)]; _ => [] }) pushed
          _ => []
        (m1, lPins) = walkRelFuel s defs slocs fuel letPins corrPins leftPush m left
        (m2, rPins) = walkRelFuel s defs slocs fuel letPins (lPins :: corrPins) rightPush m1 right
        outPins = case out of
          SemiOut => lPins
          AntiOut => lPins
          InnerOut _ proj => projFromRowPins s (rPins :: lPins :: corrPins) 0 proj
          MarkOut _ proj => projFromRowPins s ([] :: lPins :: corrPins) 0 proj
     in (m2, outPins)
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (FacetUnion a b rest _) =
    let (m1, pa) = walkRelFuel s defs slocs fuel letPins corrPins pushed m a
        (m2, pb) = walkRelFuel s defs slocs fuel letPins corrPins pushed m1 b
        (m3, prs) = walkArmsFuel s defs slocs fuel letPins corrPins pushed m2 rest
        outPins = filter (\pr => andB (elem pr pb) (all (elem pr) prs)) pa
     in (m3, outPins)
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (Let bound body _) =
    let boundPush = intersectPinLists (lookupOr [] (lookupMap Z (fst (letDemandsAll s ([] :: letPins) corrPins pushed body))))
        (m1, bPins) = walkRelFuel s defs slocs fuel letPins corrPins boundPush m bound
     in walkRelFuel s defs slocs fuel (bPins :: letPins) corrPins pushed m1 body
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (GroupBy _ input grp _) =
    let gMap = groupKeyPairs 0 grp
        inPush = concatMap (\(hPos, p) => case lookupAssoc hPos gMap of { Found ic => [(ic, p)]; Missing => [] }) pushed
        (m1, inPins) = walkRelFuel s defs slocs fuel letPins corrPins inPush m input
     in (m1, groupingOutPins s inPins 0 grp)
  walkRelFuel s defs slocs fuel letPins corrPins pushed m (OrderLimit input _ _) =
    walkRelFuel s defs slocs fuel letPins corrPins pushed m input
  walkRelFuel s defs slocs fuel letPins corrPins _ m (Fix base arm _) =
    let (m1, _) = walkRelFuel s defs slocs fuel letPins corrPins [] m base
        (m2, _) = walkRelFuel s defs slocs fuel ([] :: letPins) corrPins [] m1 arm
     in (m2, [])

  walkArmsFuel : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
              -> Definitions (rosterOf (envOf s)) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> Nat
              -> List (List (Nat, KeyPin)) -> List (List (Nat, KeyPin)) -> List (Nat, KeyPin)
              -> TotalMap QualName (Lookup (List GroupBinding)) -> List (Rel {r = rosterOf (envOf s)} renv cenv h)
              -> (TotalMap QualName (Lookup (List GroupBinding)), List (List (Nat, KeyPin)))
  walkArmsFuel _ _ _ _ _ _ _ m [] = (m, [])
  walkArmsFuel s defs slocs fuel letPins corrPins pushed m (a :: as) =
    let (m1, p1) = walkRelFuel s defs slocs fuel letPins corrPins pushed m a
        (m2, ps) = walkArmsFuel s defs slocs fuel letPins corrPins pushed m1 as
     in (m2, p1 :: ps)

-- Walk a NestedPlan (such as a ReadBack), propagating each parent query's output pins to its correlated child plans.
mutual
  nestedPlanBinds : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))}
                 -> Definitions (rosterOf (envOf s)) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> List (List (Nat, KeyPin))
                 -> List (List (Nat, KeyPin)) -> TotalMap QualName (Lookup (List GroupBinding))
                 -> (t : OutTy (rosterOf (envOf s))) -> NestedPlan {r = rosterOf (envOf s)} renv cenv t
                 -> TotalMap QualName (Lookup (List GroupBinding))
  nestedPlanBinds s defs slocs letPins corrPins m (OutNode _ cs) (MkNestedPlan root _ kids) =
    let (m1, rootPins) = walkRelFuel s defs slocs (S (mapSize defs)) letPins corrPins [] m root
     in kidPlanBinds s defs slocs letPins (rootPins :: corrPins) m1 cs kids

  kidPlanBinds : (s : CheckedSchema) -> {0 renv, ctx : List (Heading (rosterOf (envOf s)))}
              -> Definitions (rosterOf (envOf s)) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> List (List (Nat, KeyPin))
              -> List (List (Nat, KeyPin)) -> TotalMap QualName (Lookup (List GroupBinding))
              -> (cs : List (OutChild (rosterOf (envOf s)))) -> Children {r = rosterOf (envOf s)} renv ctx cs
              -> TotalMap QualName (Lookup (List GroupBinding))
  kidPlanBinds _ _ _ _ _ m [] NoChildren = m
  kidPlanBinds s defs slocs letPins corrPins m (MkOutChild _ _ t :: cs) (Child _ _ p ks) =
    let m1 = nestedPlanBinds s defs slocs letPins corrPins m t p
     in kidPlanBinds s defs slocs letPins corrPins m1 cs ks

-- Extract sorted `(RelRef, List GroupBinding)` pairs for relations with non-empty proved bindings (for SplitRead).
bindsListOfMap : TotalMap QualName (Lookup (List GroupBinding)) -> List (RelRef, List GroupBinding)
bindsListOfMap m = concatMap one (mapToList m)
  where
    one : (QualName, Lookup (List GroupBinding)) -> List (RelRef, List GroupBinding)
    one (q, Found bs@(_ :: _)) = [(MkRelRef q, bs)]
    one _ = []

-- Apply proved read-binding map to a ReadAccess.
boundReadAccess : TotalMap QualName (Lookup (List GroupBinding)) -> ReadAccess -> Access
boundReadAccess m ra =
  let a = readAccess ra in
  case lookupMap ra.readRel.relName m of
    Found (Found bs) => { binds := bs } a
    _ => a

-- A probe through derived relations' definitions: one statement reading each relation they read, every attribute (the
-- relations its planned probe seeks, Plan.Catalogue), never a derived relation's own name, which no write touches; each
-- read bound where its probe seeks it at a key (`bound`).
definedStatement : ConstraintRef -> (bound : QualName -> List GroupBinding) -> NonEmpty QualName -> Statement
definedStatement ref bound reads = MkStatement (neMap (\q => MkAccess (MkRelRef q) (PredSel AllAttrs AllAttrs) (bound q) (CheckAccess ref ViolationRead)) reads)

-- Multi-key variant of `definedStatement`: when a localized probe is triggered by multiple distinct keys of the same
-- declared lock group `g` (e.g. distinct batch inputs `active.studentId` and `clocks.studentId`), emits one `PredSel`
-- per distinct key set so the lock plan must hold EVERY triggering key of `g` (union semantics, never dropping any).
definedStatementMulti : ConstraintRef -> (bound : QualName -> List (List GroupBinding)) -> NonEmpty QualName -> Statement
definedStatementMulti ref bound (MkNonEmpty q0 qs) =
  let expand : QualName -> NonEmpty Access
      expand q = case bound q of
        [] => MkNonEmpty (MkAccess (MkRelRef q) (PredSel AllAttrs AllAttrs) [] (CheckAccess ref ViolationRead)) []
        (bs0 :: bss) => MkNonEmpty (MkAccess (MkRelRef q) (PredSel AllAttrs AllAttrs) bs0 (CheckAccess ref ViolationRead))
                                   (map (\bs => MkAccess (MkRelRef q) (PredSel AllAttrs AllAttrs) bs (CheckAccess ref ViolationRead)) bss) in
  case expand q0 of
    MkNonEmpty a0 as0 => MkStatement (MkNonEmpty a0 (as0 ++ concatMap (neToList . expand) qs))

-- Whether a relation's rows only ever arrive (never removed): a BaseInsertOnly table, or a stored derived relation
-- (such as a materialized constant VALUES table like registry_roster.OperatorOperand) whose definition reads only
-- arrivesOnlyRel relations positively.
arrivesOnlyRel : Nat -> (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> QualName -> Bool
arrivesOnlyRel Z _ _ _ = False
arrivesOnlyRel (S fuel) s d q = case relationNamed s q of
  Found r => case definition s r of
    BaseInsertOnly _ => case erasableGroupOf s r of
      Missing => True
      Found _ => False
    -- An imported relation read by a law is proved closed (BaseInsertOnly + non-erasable) by Check.Published.
    ImportedFrom _ => True
    DerivedBody _ => case lookupMap q d of
      Found def => all (\(r', how) => andB (how == ReadsPositively) (arrivesOnlyRel fuel s d r')) (readsOf d def.defBody)
      Missing => False
    _ => False
  Missing => False

-- A side's read a concurrent write can undo a probe's find through: any read but a positive one of a relation whose
-- rows only arrive (implied constraint, no check emitted: it conflicts with no writer).
undoableRead : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> (QualName, ReadHow) -> Bool
undoableRead s d (q, ReadsPositively) = not (arrivesOnlyRel (S (mapSize d)) s d q)
undoableRead _ _ _ = True

-- A derived parent's leavers' children's probe statement: the child's positive reads (a row they gain is a child the
-- leaving values may hold) and the parent's reads a write can undo its find through, each bound where `leaving` keys
-- the check at the values the write's inserts remove (ParentKeying: the parent's key at the leavers' pins, which a
-- child's writer binds at the values it writes its rows at); unbound, a read its relation's own lock serializes.
derivedLeaversStatement : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> (leaving : List GroupBinding) -> SetWiseCheck s -> List Statement
derivedLeaversStatement d leaving k =
  case nub (map fst (filter (\(_, how) => how == ReadsPositively) (sideReadsOf d (declName (envOf s) (checkChild k)))
                       ++ filter (undoableRead s d) (sideReadsOf d (declName (envOf s) (checkParent k))))) of
    (q :: qs) => [definedStatement (setWiseRef k) (\_ => leaving) (MkNonEmpty q qs)]
    [] => []

-- A probe's statement: the parent seek of the arrivals, or the leavers' children read then each one's parent seek; a
-- set-wise check over a derived side, a probed tuple constraint and a probed key read their definitions' relations. A
-- derived side's arrivals probe reads the parent's definition's relations a write can undo its find through (all but
-- those it reads positively and only ever gain rows), sought at the arrivals' values (bound at the check's key where
-- `bound` holds one), and a derived child's other relations; a child table's arrivals are the write's own rows, which
-- it reads no table for. A derived parent's leavers' children's probe is bound at the check's key where `leaving`
-- holds one. A locked check's probes (LockedKeying) bind what `locked` gives them for their kind: its key at the values
-- they touch, and the declared groups those values key.
probeStatement : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> (bound : ConstraintRef -> QualName -> List GroupBinding)
              -> (leaving : ConstraintRef -> List GroupBinding)
              -> (lockedArrive : ConstraintRef -> List GroupBinding)
              -> (lockedLeave : ConstraintRef -> (List GroupBinding, List GroupBinding))
              -> (denialBound : DenialIR s -> DerivedGain -> QualName -> List (List GroupBinding))
              -> (tupleBound : DerivedTupleCheck s -> DerivedGain -> QualName -> List (List GroupBinding))
              -> (accBound : AccumulatedTupleCheck s -> List (List GroupBinding))
              -> (keyBound : DerivedKeyCheck s -> DerivedGain -> QualName -> List (List GroupBinding))
              -> CommitProbe s
              -> List Statement
probeStatement d bound _ lockedArrive lockedLeave _ _ _ _ (MkCommitProbe k p) = case (checkObligation k, p) of
  (ProbeThroughDefinitions, SeekParentOfArrivals) =>
    let child = declName (envOf s) (checkChild k)
        childReads = case lookupMap child d of
          Found _ => sideReadsOf d child
          Missing => []
    in defined (setWiseRef k) (bound (setWiseRef k)) (childReads ++ filter (undoableRead s d) (sideReadsOf d (declName (envOf s) (checkParent k))))
  (ProbeThroughDefinitions, SeekChildrenOfLeavers) => derivedLeaversStatement d [] k
  (_, SeekParentOfArrivals) =>
    [MkStatement (MkNonEmpty (boundBy (lockedArrive (setWiseRef k)) (parentProbe (parentReadOf (checkObligation k)) k)) [])]
  (_, SeekChildrenOfLeavers) =>
    let a = attrsAt (heading (envOf s) (checkChild k)) (map fst (neToList (pairedPositions k)) ++ sideReads (checkChildRows k))
        (parentBinds, childBinds) = lockedLeave (setWiseRef k) in
    [MkStatement (MkNonEmpty (MkAccess (sideRel s (checkChild k)) (PredSel a a) childBinds (CheckAccess (setWiseRef k) ViolationRead))
                             [boundBy parentBinds (parentProbe (leaverRead (checkObligation k)) k)])]
  where
    defined : ConstraintRef -> (QualName -> List GroupBinding) -> List (QualName, ReadHow) -> List Statement
    defined ref b reads = case nub (map fst reads) of
      (q :: qs) => [definedStatement ref b (MkNonEmpty q qs)]
      [] => []
    boundBy : List GroupBinding -> Access -> Access
    boundBy bs a = { binds $= (bs ++) } a
probeStatement d _ leaving _ _ _ _ _ _ (DerivedLeavers k _) = derivedLeaversStatement d (leaving (setWiseRef k)) k
probeStatement _ _ _ _ _ _ tupleBound _ _ (DerivedTupleProbe c gain reads) =
  [definedStatementMulti (ConstraintDecl (declName (envOf s) (tupleCheckPath c))) (tupleBound c gain) reads]
probeStatement _ _ _ _ _ denialBound _ _ _ (DenialProbe dc gain reads) =
  [definedStatementMulti (ConstraintDecl (declName (envOf s) dc.denialDecl)) (denialBound dc gain) reads]
probeStatement _ _ _ _ _ _ _ accBound _ (AccumulatedTupleProbe c) =
  let cols = attrsAt (heading (envOf s) (accTupleRelation c)) (tupleCheckDeps s (accTupleRelation c) (accTupleCheckOf c))
      ref = declaredRef s (accTuplePath c)
      rel = sideRel s (accTupleRelation c) in
  case accBound c of
    [] => [MkStatement (MkNonEmpty (MkAccess rel (KeySel cols) [] (CheckAccess ref ViolationRead)) [])]
    (bs0 :: bss) => [MkStatement (MkNonEmpty (MkAccess rel (KeySel cols) bs0 (CheckAccess ref ViolationRead))
                                             (map (\bs => MkAccess rel (KeySel cols) bs (CheckAccess ref ViolationRead)) bss))]
probeStatement _ _ _ _ _ _ _ _ keyBound (DerivedKeyProbe c gain reads) =
  [definedStatementMulti (keyCheckRef c) (keyBound c gain) reads]

-- The child column position matching parent column position `pPos` in a native inclusion.
nativePairAt : ResolvedInclusion s -> Nat -> Lookup Nat
nativePairAt inc pPos =
  mapLookup (\pr => columnPos pr.childColumn)
    (findFirst (\pr => columnPos pr.parentColumn == pPos) (neToList (nativePairs inc)))

-- A change's native foreign key checks: each inclusion out of its relation onto a key, probed (FOR KEY SHARE, as
-- ri_FastPathCheck locks) where the change writes the paired columns, binding the parent's lock group where paired.
foreignKeyChecks : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (r : Decl (envOf s) KRelation) -> Write.Change (rosterOf (envOf s)) ls -> Outcome (List Access)
foreignKeyChecks s rows r c = mapOutcome concat (gatherAll check (inclusionsOut s r))
  where
    writesPaired : List Nat -> Bool
    writesPaired ps = case c.op of
      InsertOp _ => True
      PutOp => True
      UpdateOp => any (\p => elem p ps) (setPositions c)
      DeleteOp => False
      DeleteUnderOp _ => False
    native : ResolvedInclusion s -> Outcome (List Access)
    native i =
      let cps = map (\pr => columnPos pr.childColumn) (neToList (nativePairs i))
          pps = map (\pr => columnPos pr.parentColumn) (neToList (nativePairs i))
          rowsOrd = if oneRow c.input then OneRow else KeyOrder
      in if writesPaired cps
           then mapOutcome (\bs => [MkAccess (sideRel s (nativeParent i)) (KeyLock rowsOrd ForKeyShare (attrsAt (heading (envOf s) (nativeParent i)) pps)) bs
                                             (CheckAccess (declaredRef s (nativePath i)) ParentProbe)])
                  (pairedGroupOf s rows c (nativeParent i) (nativePairAt i))
           else Done []
    check : CheckedInclusion s -> Outcome (List Access)
    check (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => native i
      AtCommit => Done []
    check (SetWise _) = Done []

-- A write's read-backs as the catalogue sees them: one statement of their reads, or none where they read nothing of the
-- catalogue (a write with no read-back reads none).
data ReadBackFacts : Type where
  ReadBackStatement : Statement -> ReadBackFacts
  ReadsNoCatalogue : ReadBackFacts

-- The write's closing statements in runtime order: its stored derived relation maintenance statements and commit-time
-- probes, then each committed outcome arm's read (where any), then its read-backs' one statement (where they read the
-- catalogue).
closingOf : List Statement -> List Statement -> ReadBackFacts -> List Statement
closingOf before arms ReadsNoCatalogue = before ++ arms
closingOf before arms (ReadBackStatement st) = before ++ arms ++ [st]

-- How a write numbers its split reads: each let's (the first first), and each split change's by its index.
record Numbering where
  constructor MkNumbering
  letNumbers : List Nat
  changeNumbers : List (Nat, Nat)

-- A write function's facts: each stratum in order, its split reads (each of its lets', in order, then each of its changes'
-- whose input or guards read the catalogue, in change order, numbered across the function: a let reading no relation of
-- the catalogue is no read of its own yet), any pre-write LoadLaws unlocked table reads for LoadMode, then per change its
-- family owner append updates, its relation's access and native checks, and any hierarchy growth updates; then its stored
-- derived relation maintenance statements (Analysis.Storage.maintenanceOf), its commit-time probes, and its read-backs.
-- A check locked at its paired values (`ParentKeying`) binds its probe's reads at the terms the write's one insert into
-- its child writes its paired columns from, and an insert into a relation its parent's definition reads at the terms it
-- writes their columns from.
writeFacts : (s : CheckedSchema) -> CatSchemaCache s -> (Definitions (rosterOf (envOf s))) -> TotalMap QualName (Decl (envOf s) KLockGroup, List (List Nat)) -> StoragePlan -> List (SetWiseCheck s) -> List (DenialIR s)
          -> List ParentKeying -> List LockedKeying -> TotalMap QualName () -> (WriteIR (rosterOf (envOf s))) -> Outcome ProgramFacts
writeFacts s cache defs storedLocs storage checks denials keyings lockeds preRels w =
  andThen preStateStatement (\preSt =>
  andThen (gatherAll letFill lets) (\fills =>
  andThen (gatherAll changeReads changes) (\readsPer =>
  let (MkNumbering letNums changeNums) = numberSplits 0 0 0 [] [] (strata w) (map (not . null) readsPer)
      rowsOf = \i =>
        let inPins = lookupOr [] (indexList i changeOutPins) in
        case lookupAssoc i changeNums of
          Found n => BySplitRead (LetsAsReads (reverse letNums)) inPins n
          Missing => ByInput (LetsAsReads (reverse letNums)) inPins
      rowsAndChanges = zip (map rowsOf [0 .. length changes]) changes in
  andThen (gatherAll (\(i, c) => changeStatements (rowsOf i) c) (zip [0 .. length changes] changes)) (\stmts =>
  andThen (gatherAll changeEffectsAndBinds rowsAndChanges) (\effBinds =>
  andThen (maintenanceSchedule (concat effBinds)) (\(interMaint, closingMaint) =>
  andThen outcomeArmStatements (\armSts =>
  andThen readBackStatement (\rb =>
  andThen (gatherAll (childKey rowsAndChanges) keyings) (\childKeys =>
  andThen (gatherAll (leaverKey rowsAndChanges) keyings) (\leaverKeys =>
  andThen (gatherAll (probeBinds rowsAndChanges) lockeds) (\lockedBinds =>
  andThen eraseGuardStatements (\guardLeads =>
    let flatEffBinds = concat effBinds
        probes = concatMap (probeStatement defs (readerBinds (concat childKeys)) (leaverBinds (concat leaverKeys))
                              (lockedArriveOf lockedBinds) (lockedLeaveOf lockedBinds)
                              (denialBinds flatEffBinds) (tupleBinds flatEffBinds)
                              (accBinds flatEffBinds) (keyBinds flatEffBinds))
                           (commitProbesWith cache defs denials (foundedBy s w) w)
        splits = zipWith (\(i, rs), bs => (i, rs, bs)) (zip [0 .. length changes] readsPer) changeSplitBinds
        preBodies = map (\st => MkStratumBody [] (MkNonEmpty st [])) preSt in
    andThen (loadLawStatements rowsAndChanges probes) (\rawLoadLeads =>
    let loadLeads = guardLeads ++ rawLoadLeads in
    case preBodies ++ bodiesOf 0 0 fills splits loadLeads interMaint stmts (strata w) of
      (b :: bs) => Done (MkProgramFacts w.path (WriteBody (MkNonEmpty b bs) (closingOf (closingMaint ++ probes) armSts rb)))
      [] => Internal (MkIce InAnalysisCatalogue (WasEmpty (EmptyOf MStatement) (SubjectDecl w.path))))))))))))))))
  where
    changes : List (Write.Change (rosterOf (envOf s)) w.letEnv)
    changes = writeChanges w

    lets : List (Nat, SomeLet (rosterOf (envOf s)))
    lets = let ls = letsInOrder w.lets in zip [0 .. length ls] ls

    -- Walk program lets in declaration order, collecting each let's SplitRead bindings and building `wLetPins`
    -- (newest let at index 0, matching `w.letEnv`) so later lets, change inputs, guards, and read-backs inherit pins.
    walkProgramLets : List (List (Nat, KeyPin)) -> List (Nat, SomeLet (rosterOf (envOf s)))
                   -> (List (List (Nat, KeyPin)), List (Nat, List (RelRef, List GroupBinding)))
    walkProgramLets acc [] = (acc, [])
    walkProgramLets acc ((i, l) :: rest) =
      let (m, outPins) = walkRelFuel s defs storedLocs (S (mapSize defs)) acc [] [] emptyMap l.letBody
          (finalAcc, more) = walkProgramLets (outPins :: acc) rest
       in (finalAcc, (i, bindsListOfMap m) :: more)

    programLetsAnalyzed : (List (List (Nat, KeyPin)), List (Nat, List (RelRef, List GroupBinding)))
    programLetsAnalyzed = walkProgramLets [] lets

    wLetPins : List (List (Nat, KeyPin))
    wLetPins = fst programLetsAnalyzed

    letSplitBinds : List (Nat, List (RelRef, List GroupBinding))
    letSplitBinds = snd programLetsAnalyzed

    changeInputAnalyzed : List (List (RelRef, List GroupBinding), List (Nat, KeyPin))
    changeInputAnalyzed = map analyzeOne changes
      where
        analyzeOne : Write.Change (rosterOf (envOf s)) w.letEnv -> (List (RelRef, List GroupBinding), List (Nat, KeyPin))
        analyzeOne c =
          let (m0, inPins) = walkRelFuel s defs storedLocs (S (mapSize defs)) wLetPins [] [] emptyMap c.input
              m1 = foldl (\m, g => fst (walkRelFuel s defs storedLocs (S (mapSize defs)) [] [inPins] [] m (predBody g))) m0 c.guards
           in (bindsListOfMap m1, inPins)

    changeSplitBinds : List (List (RelRef, List GroupBinding))
    changeSplitBinds = map fst changeInputAnalyzed

    changeOutPins : List (List (Nat, KeyPin))
    changeOutPins = map snd changeInputAnalyzed

    -- Pre-state refused and unchanged outcome arms' reads at position 0 (before any split read, change, or maintenance),
    -- carrying declared lock-group bindings whenever every occurrence of a grouped relation binds the group's key from
    -- call parameters, claims, or batch fields.
    preStateBindings : TotalMap QualName (Lookup (List GroupBinding))
    preStateBindings =
      foldl (\m, a => fst (walkRelFuel s defs storedLocs (S (mapSize defs)) [] [] [] m a.preRel)) emptyMap w.preState

    preStateStatement : Outcome (List Statement)
    preStateStatement = case w.preState of
      [] => Done []
      pre@(_ :: _) =>
        andThen (readAccesses w.at (termsReads defs (map (\a => MkSomeRel [] [] a.preHead a.preRel) pre))) (\rs =>
          Done (case rs of
            [] => []
            (r :: more) => [MkStatement (MkNonEmpty (boundReadAccess preStateBindings r) (map (boundReadAccess preStateBindings) more))]))

    outcomeArmStatements : Outcome (List Statement)
    outcomeArmStatements =
      mapOutcome concat (gatherAll (\a =>
        let armBinds = fst (walkRelFuel s defs storedLocs (S (mapSize defs)) wLetPins [] [] emptyMap a.armRel) in
        andThen (readAccesses w.at (relReads defs a.armRel)) (\rs =>
          Done (case rs of
            [] => []
            (r :: more) => [MkStatement (MkNonEmpty (boundReadAccess armBinds r) (map (boundReadAccess armBinds) more))]))) (answerArms w.outcome))

    -- let i's split read, carrying the lock-group bindings proved for every read relation
    letFill : (Nat, SomeLet (rosterOf (envOf s))) -> Outcome SplitRead
    letFill (i, l) = andThen (readAccesses w.at (termsReads defs [MkSomeRel l.before [] l.letHeading l.letBody])) (\rs => case rs of
      (r :: more) => Done (MkSplitRead (FillsLet i) (MkNonEmpty r more) (lookupOr [] (lookupAssoc i letSplitBinds)))
      [] => Refused (MkNonEmpty (MkRefusal (InDescription l.letAt) (NotImplemented LetReadingNoRelation)) []))

    changeReads : Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome (List ReadAccess)
    changeReads c = readAccesses w.at (termsReads defs (MkSomeRel w.letEnv [] c.inputHeading c.input
                       :: map (\g => MkSomeRel [] [c.inputHeading] (predHeading g) (predBody g)) c.guards))

    movesChange : Write.Change (rosterOf (envOf s)) w.letEnv -> Bool
    movesChange c = case c.op of
      InsertOp _ => True
      PutOp => True
      DeleteOp => True
      DeleteUnderOp _ => True
      UpdateOp => False

    -- Exact effects of a change on its target relation (for UpdateOp, only directly updated non-key columns plus
    -- computed columns reading them, excluding untouched computed columns).
    effectiveChangeEffects : Decl (envOf s) KRelation -> Write.Change (rosterOf (envOf s)) w.letEnv -> List WriteEffect
    effectiveChangeEffects r c = case c.op of
      UpdateOp => case effectiveUpdatePositions s r c of
        (p :: ps) => [Updates (MkNonEmpty p ps)]
        [] => []
      _ => changeEffects c

    -- Each change's direct relation effect + lock-group bindings, plus any sequence/counted/fold owner accumulator
    -- advances paired through `pairedGroupOf`, used to bind localized commit-time probes and stored-table maintenance.
    changeEffectsAndBinds : (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv)
                         -> Outcome (List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding))
    changeEffectsAndBinds (rows, c) =
      let q = relRefName c.target in
      if memberMap q cache.emptySet then Done []
      else case relationNamed s q of
        Missing => Done []
        Found r =>
          andThen (bindingOf s rows c r) (\bs =>
          andThen (case c.op of
                     UpdateOp =>
                       let setCols = updateDirectPositions c in
                       mapOutcome concat $ gatherAll (\sq =>
                         let groupPos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
                             touchedGroup = any (\p => elem p groupPos) setCols
                             folds = foldsOver s sq
                             touchedFolds = filter (\f => any (\p => elem p setCols) (foldTouchPositions s f)) folds in
                         if touchedGroup
                           then let allCols = foldl (\acc, f => mergeNeCols acc (affectedColumnDeps s sq.owner (columnPos f.end)))
                                                (affectedColumnDeps s sq.owner (columnPos sq.count)) folds in
                                mapOutcome (\obs => [(sq.owner, [Updates allCols], obs)])
                                  (pairedGroupOf s rows c sq.owner (nativePairAt sq.inclusion))
                           else case touchedFolds of
                             [] => Done []
                             (tf :: tfs) =>
                               let foldCols = foldl (\acc, f => mergeNeCols acc (affectedColumnDeps s sq.owner (columnPos f.end)))
                                                (affectedColumnDeps s sq.owner (columnPos tf.end)) tfs in
                               mapOutcome (\obs => [(sq.owner, [Updates foldCols], obs)])
                                 (pairedGroupOf s rows c sq.owner (nativePairAt sq.inclusion)))
                         (memberSequences s r)
                     _ => gatherAll (\sq =>
                            let allCols = foldl (\acc, f => mergeNeCols acc (affectedColumnDeps s sq.owner (columnPos f.end)))
                                            (affectedColumnDeps s sq.owner (columnPos sq.count)) (foldsOver s sq) in
                            mapOutcome (\obs => (sq.owner, [Updates allCols], obs))
                              (pairedGroupOf s rows c sq.owner (nativePairAt sq.inclusion)))
                            (memberSequences s r)) (\advBs =>
            Done ((r, effectiveChangeEffects r c, bs) :: advBs)))
      where
        mergeNeCols : NonEmpty Nat -> NonEmpty Nat -> NonEmpty Nat
        mergeNeCols (MkNonEmpty h t) more = MkNonEmpty h (nub (t ++ filter (/= h) (neToList more)))

    lockGroupByName : QualName -> Lookup (Decl (envOf s) KLockGroup)
    lockGroupByName q = findFirst (\grp => declName (envOf s) grp == q) (declarations (envOf s) KLockGroup)

    relLocalizedInGroup : Decl (envOf s) KLockGroup -> QualName -> Bool
    relLocalizedInGroup g q =
      let gName = declName (envOf s) g in
      case relationNamed s q of
        Missing => False
        Found sr => case declaredGroupOf s sr of
          Found (g', _) => declName (envOf s) g' == gName
          Missing => case lookupMap q storedLocs of
            Found (g', _) => declName (envOf s) g' == gName
            Missing => False

    -- Bind a localized commit-time probe (DenialProbe, DerivedTupleProbe, DerivedKeyProbe):
    -- if EVERY write effect triggering `(bodyReads, gain)` binds a common declared lock group `g` (and/or its grain)
    -- — possibly at distinct keys across multiple batch parameters — and `body` satisfies `relLocalizedFuel` for `g`
    -- (and `extraOk` holds, e.g. key covers `g`-lead for DerivedKeyProbe), bind every probed relation belonging to `g`
    -- at every distinct triggering key set (union semantics via one access per key set).
    localizedProbeBinds : {0 h : Heading (rosterOf (envOf s))}
                       -> List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding)
                       -> List (QualName, ReadHow) -> DerivedGain
                       -> Lookup (TotalMap QualName ColDemand)
                       -> Rel {r = rosterOf (envOf s)} [] [] h
                       -> (GroupLocality -> Bool) -> QualName -> List (List GroupBinding)
    localizedProbeBinds effBinds bodyReads gain cachedDem body extraOk =
      let hasUpd = any (\(r, effs, _) =>
            let rq = declName (envOf s) r in
            any (\(t, _) => t == rq) bodyReads && any (\e => case e of { Updates _ => True; _ => False }) effs) effBinds
          touches : QualName -> List Nat -> Bool
          touches = if not hasUpd then \_, _ => True
                    else demandsTouchColumns cachedDem
          triggering = filter (\(r, effs, _) =>
            let rq = declName (envOf s) r
                relEffs = filterEffects touches rq effs in
            any (\(t, how) => andB (t == rq) (triggered gain how relEffs)) bodyReads) effBinds
          approved : Lookup (Decl (envOf s) KLockGroup, NonEmpty (List GroupBinding))
          approved = firstFound (\(gName, bindSets) => case lockGroupByName gName of
            Missing => Missing
            Found g =>
              let loc = relLocalizedFuel s defs g (S (mapSize defs)) [] [] body in
              if andB loc.locOk (extraOk loc) then Found (g, bindSets) else Missing)
            (commonGroupKeySets (map (\(_, _, bs) => bs) triggering))
       in \q => case approved of
            Missing => [[]]
            Found (g, bindSets) => if relLocalizedInGroup g q then neToList bindSets else [[]]
      where
        triggered : DerivedGain -> ReadHow -> List WriteEffect -> Bool
        triggered RowsArrive ReadsPositively effs = inserts effs
        triggered RowsArrive _ _ = False
        triggered RowsGainedOtherwise ReadsPositively effs = any (\e => case e of { Updates _ => True; _ => False }) effs
        triggered RowsGainedOtherwise ReadsNegatively effs = removes effs
        triggered RowsGainedOtherwise ReadsOpaquely effs = not (isNil effs)

    denialBinds : List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding) -> DenialIR s -> DerivedGain -> QualName -> List (List GroupBinding)
    denialBinds effBinds dc gain =
      let dem = case lookupMap (declName (envOf s) dc.denialDecl) cache.denialDemands of
                  Found d0 => d0
                  Missing => transitiveTableDemands defs allSetDemand dc.denialBody in
      localizedProbeBinds effBinds (readsOf defs dc.denialBody) gain dem dc.denialBody (\_ => True)

    tupleBinds : List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding) -> DerivedTupleCheck s -> DerivedGain -> QualName -> List (List GroupBinding)
    tupleBinds effBinds c gain =
      let q = declName (envOf s) (tupleCheckRelation c) in
      case lookupMap q defs of
        Missing => \_ => [[]]
        Found def =>
          let dem = case lookupMap q cache.defDemands of
                      Found d0 => d0
                      Missing => transitiveTableDemands defs allSetDemand def.defBody in
          localizedProbeBinds effBinds (sideReadsOf defs q) gain dem def.defBody (\_ => True)

    accBinds : List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding) -> AccumulatedTupleCheck s -> List (List GroupBinding)
    accBinds effBinds c =
      let q = declName (envOf s) (accTupleRelation c)
          deps = tupleCheckDeps s (accTupleRelation c) (accTupleCheckOf c)
          matching = filter (\(r, effs, _) =>
            andB (declName (envOf s) r == q)
                 (any (\e => case e of
                   Inserts => True
                   Updates cols => any (\p => elem p deps) (neToList cols)
                   Deletes => False) effs)) effBinds
       in case commonGroupKeySets (map (\(_, _, bs) => bs) matching) of
            ((_, bindSets) :: _) => neToList bindSets
            [] => [commonGroupBindings (map (\(_, _, bs) => bs) matching)]

    keyBinds : List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding) -> DerivedKeyCheck s -> DerivedGain -> QualName -> List (List GroupBinding)
    keyBinds effBinds c gain =
      let r = keyCheckRelation c
          q = declName (envOf s) r
          kCols = neToList (keyCheckPositions c)
       in case lookupMap q defs of
            Missing => \_ => [[]]
            Found def =>
              let dem = case lookupMap q cache.defDemands of
                          Found d0 => d0
                          Missing => transitiveTableDemands defs allSetDemand def.defBody in
              localizedProbeBinds effBinds (sideReadsOf defs q) gain dem def.defBody
                           (\loc => any (\lc => all (\p => elem p kCols) lc) loc.locOutLeads)

    -- each change with how its key terms read its input rows: by its split read (numbered across the function from

    numbersFrom : Nat -> Nat -> List Nat
    numbersFrom _ Z = []
    numbersFrom a (S m) = a :: numbersFrom (S a) m

    -- Each let's and each split change's split read's number, across the function: stratum k's lets' first (in order),
    -- then its changes' whose input or guards read the catalogue (`reads`, in change order).
    numberSplits : (k : Nat) -> (i : Nat) -> (n : Nat) -> List Nat -> List (Nat, Nat) -> List (Stratum (rosterOf (envOf s)) w.letEnv)
                -> List Bool -> Numbering
    numberSplits _ _ _ ls cs [] _ = MkNumbering ls cs
    numberSplits k i n ls cs (st :: rest) reads =
      let m = length (filter (\(_, l) => l.letStratum == k) lets)
          here = length (stratumChanges st)
          mine = zip [i .. i + here] (take here reads)
          split = map fst (filter snd mine)
          n' = n + m in
      numberSplits (S k) (i + here) (n' + length split) (ls ++ numbersFrom n m) (cs ++ zip split [n' .. n' + length split])
        rest (drop here reads)

    -- Each stratum's body: its lets' split reads (in order), its changes' split reads (in change order), then (on
    -- stratum 0) any LoadLaws unlocked table reads, then its changes' statements, then any intermediate stored
    -- relation maintenance flushed before the next stratum reads that stored relation.
    bodiesOf : (k : Nat) -> (i : Nat) -> List SplitRead -> List (Nat, List ReadAccess, List (RelRef, List GroupBinding)) -> List Statement -> List (Nat, List Statement) -> List (List Statement)
            -> List (Stratum (rosterOf (envOf s)) w.letEnv) -> List StratumBody
    bodiesOf _ _ _ _ _ _ _ [] = []
    bodiesOf k i fills splits loadLeads interMaint stmts (st :: rest) =
      let here = length (stratumChanges st)
          mine = filter (\f => case f.feeds of { FillsLet j => elem j (map fst (filter (\(_, l) => l.letStratum == k) lets)); FeedsChange _ => False }) fills
          own = concatMap (\(c, rs, bs) => case rs of { [] => []; (r :: more) => [MkSplitRead (FeedsChange c) (MkNonEmpty r more) bs] }) (take here splits)
          lead = if k == 0 then loadLeads else []
          stratumMaint = concatMap snd (filter (\(j, _) => j == k) interMaint) in
      case lead ++ concat (take here stmts) ++ stratumMaint of
        (x :: xs) => MkStratumBody (mine ++ own) (MkNonEmpty x xs) :: bodiesOf (S k) (i + here) fills (drop here splits) [] interMaint (drop here stmts) rest
        [] => bodiesOf (S k) (i + here) fills (drop here splits) [] interMaint (drop here stmts) rest

    -- Pre-delete erase guards run after the write's lock statement (at lock point 0) and before any DELETE. Recording
    -- every table each guard reads (unfolding derived blockers through `defs`) as ProgramAccess PredSel/KeySel exposes
    -- every rw-conflict with concurrent writers to SummaryGraph so the lock plan protects all guard tables before any
    -- guard runs. When a guard directly reads a keyed mutable base relation of the erased group by its leading group
    -- key, it binds that keyed lock group; any other table falls back to a whole-relation lock. neHead is a read
    -- (opWrites = False), so Plan.WriteFacts skips it.
    eraseGuardStatements : Outcome (List Statement)
    eraseGuardStatements = case w.eraseGuards of
      [] => Done []
      egs@(_ :: _) => mapOutcome concat (gatherAll oneGuard egs)
      where
        paramGroupKey : List (Attribute (rosterOf (envOf s))) -> Lookup GroupKey
        paramGroupKey [] = Missing
        paramGroupKey (a :: as) =
          let k0 = spellTy (envOf s) a.attributeTy
              (ks ** kt) = go as in
          Found (MkGroupKey (MkNonEmpty k0 ks) (KeyParam (attrNameText a.attributeName) :& kt))
          where
            go : List (Attribute (rosterOf (envOf s))) -> (ts : List TypeSpelling ** KeyTuple ts)
            go [] = ([] ** KNil)
            go (b :: bs) =
              let (ts ** rest) = go bs in
              (spellTy (envOf s) b.attributeTy :: ts ** KeyParam (attrNameText b.attributeName) :& rest)

        guardBinds : EraseGuard (rosterOf (envOf s)) -> QualName -> List GroupBinding
        guardBinds eg q =
          if q /= eg.blocker then []
          else case relationNamed s q of
            Found r => case declaredGroupOf s r of
              Found (g, lead) =>
                if declName (envOf s) g == eg.group && map columnPos (neToList lead) == neToList eg.blockerCols
                  then case (lockGroupEntry s g).locking of
                    ByKey => case paramGroupKey (attributes eg.head) of
                      Found gk => [MkGroupBinding (Declared eg.group) gk]
                      Missing => []
                    ByGrain _ => []
                  else []
              Missing => []
            Missing => []

        oneGuard : EraseGuard (rosterOf (envOf s)) -> Outcome (List Statement)
        oneGuard eg = mapOutcome (\rs => case map (\ra => let a = readAccess ra in { binds := guardBinds eg a.rel.relName } a) rs of
                                           [] => []
                                           (a :: as) => [MkStatement (MkNonEmpty a as)])
                        (readAccesses w.at (relReads defs eg.violation))

    -- A LoadMode program's apply function judges its staged laws over user tables (target tables for key replay /
    -- secondary unique keys / overlap keys, foreign-key parent tables / sequence owners, and commit-time probe tables)
    -- using plain unlocked SELECTs before calling the per-call write function. Recording them as ProgramAccess PredSel
    -- right after stratum 0's split reads exposes every rw-conflict with concurrent writers to SummaryGraph so
    -- LoadApply's LockStatement protects the judged tables before LoadLaws runs. Each read keeps the group bindings
    -- and exact attribute sets that confine the rows LoadLaws inspects: target PK replay reads AllAttrs strictly inside
    -- the target's declared lock group, while each cross-group secondary unique or overlap index check reads ONLY its
    -- touched index columns plus primary key unbound (`[]`) so concurrent non-key updates in other lock groups never
    -- suffer spurious whole-table conflicts; immediate FKs bind the parent's declared lock group when all lead columns
    -- are paired; commit-time probes carry their computed bindings, filtered to bindings needing no split read
    -- (LoadApply takes locks before any table read). neHead is PredSel (opWrites = False), so Plan.WriteFacts skips it.
    loadLawStatements : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> List Statement -> Outcome (List Statement)
    loadLawStatements cs probes = case w.mode of
      CallMode => Done []
      LoadMode =>
        andThen (gatherAll targetEntries cs) (\targets =>
        andThen (gatherAll fkEntries cs) (\fks =>
          let probeEntries = concatMap (\st => map (\a => let (pA, rA) = probeAttrs a.op in (a.rel.relName, pA, rA, filter noRead a.binds)) (neToList st.accesses)) probes
              allEntries = dedupEntries [] (concat targets ++ concat fks ++ probeEntries) in
          Done (case map (\(q, pA, rA, bs) => MkAccess (MkRelRef q) (PredSel pA rA) bs ProgramAccess) allEntries of
            [] => []
            (a :: as) => [MkStatement (MkNonEmpty a as)])))
      where
        probeAttrs : AccessOp -> (Attrs, Attrs)
        probeAttrs (KeySel ks) = (ks, ks)
        probeAttrs (PredSel p r) = (p, r)
        probeAttrs (KeyLock _ _ ks) = (ks, ks)
        probeAttrs (PredLock _ _ p) = (p, p)
        probeAttrs _ = (AllAttrs, AllAttrs)

        noRead : GroupBinding -> Bool
        noRead b = keyNeedsRead b.bindKey == 0

        sameEntry : (QualName, Attrs, Attrs, List GroupBinding) -> (QualName, Attrs, Attrs, List GroupBinding) -> Bool
        sameEntry (q1, p1, r1, bs1) (q2, p2, r2, bs2) =
          andB (q1 == q2) (andB (p1 == p2) (andB (r1 == r2) (sameGroupBindings bs1 bs2)))

        dedupEntries : List (QualName, Attrs, Attrs, List GroupBinding) -> List (QualName, Attrs, Attrs, List GroupBinding)
                    -> List (QualName, Attrs, Attrs, List GroupBinding)
        dedupEntries acc [] = reverse acc
        dedupEntries acc (e :: es) =
          if any (sameEntry e) acc then dedupEntries acc es else dedupEntries (e :: acc) es

        targetEntries : (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv)
                     -> Outcome (List (QualName, Attrs, Attrs, List GroupBinding))
        targetEntries (rows, c) =
          let q = relRefName c.target in
          case relationNamed s q of
            Missing => Done [(q, AllAttrs, AllAttrs, [])]
            Found r =>
              andThen (bindingOf s rows c r) (\rawBs =>
                let bs = filter noRead rawBs
                    replay = (q, AllAttrs, AllAttrs, bs) in
                if isNil bs then Done [replay]
                else
                  let hd = heading (envOf s) r
                      MkNonEmpty pk _ = relRefKeys c.target
                      pkList = neToList pk
                      leadPos = leadPositions s r
                      crossU = filter (\ix => andB (isSecondaryUnique ix)
                                                (andB (not (coversLead leadPos (plainUniqueCols ix)))
                                                      (not (all (\j => elem j (plainUniqueCols ix)) pkList))))
                                      (uniqueIndexesOf s r)
                      crossO = filter (\k => andB (not (coversLead leadPos (map columnPos k.equal)))
                                                  (not (all (\j => elem j (map columnPos k.equal)) pkList)))
                                      (overlapKeys s r)
                      mkCross : List Nat -> List GroupBinding -> (QualName, Attrs, Attrs, List GroupBinding)
                      mkCross touch ubs = (q, attrsAt hd touch, attrsAt hd (nub (pkList ++ touch)), ubs)
                      oneU : UniqueIndex s r -> Outcome (QualName, Attrs, Attrs, List GroupBinding)
                      oneU ix = case plainUniqueWithRef s r ix of
                        Missing => Done (mkCross (uniqueTouchPositions s r ix) [])
                        Found (ref, cols, tys) =>
                          mapOutcome (\k =>
                            let ubs = case k of
                                        Found key => filter noRead [MkGroupBinding (UniqueKey ref) key]
                                        Missing => [] in
                            mkCross (uniqueTouchPositions s r ix) ubs) (keyAt s rows c tys cols)
                   in mapOutcome (\uEntries => replay :: uEntries ++ map (\k => mkCross (overlapTouchPositions s r k) []) crossO)
                        (gatherAll oneU crossU))

        writesPaired : Write.Change (rosterOf (envOf s)) w.letEnv -> List Nat -> Bool
        writesPaired c ps = case c.op of
          InsertOp _ => True
          PutOp => True
          UpdateOp => any (\p => elem p ps) (setPositions c)
          DeleteOp => False
          DeleteUnderOp _ => False

        fkEntry : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> CheckedInclusion s
               -> Outcome (List (QualName, Attrs, Attrs, List GroupBinding))
        fkEntry rows c (NativeInclusion inc) = case nativeEnforcement inc of
          AtCommit => Done []
          Immediate _ =>
            let pairs = map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs inc))
                cps = map fst pairs in
            if writesPaired c cps
              then let parent = nativeParent inc
                       pCols = attrsAt (heading (envOf s) parent) (map snd pairs)
                       at = \pPos => mapLookup fst (findFirst (\pr => snd pr == pPos) pairs) in
                   mapOutcome (\bs => [(declName (envOf s) parent, pCols, pCols, filter noRead bs)]) (pairedGroupOf s rows c parent at)
              else Done []
        fkEntry _ _ (SetWise _) = Done []

        fkEntries : (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv)
                 -> Outcome (List (QualName, Attrs, Attrs, List GroupBinding))
        fkEntries (rows, c) = case relationNamed s (relRefName c.target) of
          Missing => Done []
          Found r => mapOutcome concat (gatherAll (fkEntry rows c) (inclusionsOut s r))

    positionsOfList : Nat -> List a -> List Nat
    positionsOfList _ [] = []
    positionsOfList n (_ :: xs) = n :: positionsOfList (S n) xs

    snocNe : NonEmpty a -> a -> NonEmpty a
    snocNe (MkNonEmpty x xs) y = MkNonEmpty x (xs ++ [y])

    -- The maintenance statements a write runs for every stored derived relation its changes affect
    -- (Analysis.Storage.maintenanceOf, already dependencies-first including transitive cascades), split between
    -- intermediate stratum boundaries (when a later stratum reads the stored relation) and the closing section
    -- (after the final stratum). Each kernel statement reads the stored relation itself and every physical table
    -- its definition reads (unfolding computed derived relations through `defs`) before deleting, updating or
    -- inserting into the stored table in KeyOrder. Whenever every triggering change (and upstream maintained stored
    -- relation) shares a declared lock group `g` (or its grain) and `def.defBody` satisfies `relLocalizedFuel` for `g`
    -- with `g`'s lead columns inside `rel`'s primary key, the maintainer binds `g` on `rel` and every read source
    -- belonging to `g` (leaving non-`g` sources unbound). Keeping a PredSel read as neHead matches RobustTest.storedJoin
    -- and ensures Plan.WriteFacts skips maintenance statements.
    maintenanceSchedule : List (Decl (envOf s) KRelation, List WriteEffect, List GroupBinding)
                       -> Outcome (List (Nat, List Statement), List Statement)
    maintenanceSchedule flatEffBinds =
      andThen (walkActions emptyMap (maintenanceOf storage w.path)) (\actions =>
        let lastStratum = minus (length w.strata) 1
            readsPerStratum = stratumReads defs w
            byStratum = zip (positionsOfList 0 w.strata) (map stratumChanges w.strata)
            scheduled = scheduleAll lastStratum readsPerStratum byStratum [] actions
            inter = filter (\(k, _) => k < lastStratum) scheduled
            closing = concatMap snd (filter (\(k, _) => k >= lastStratum) scheduled) in
        Done (inter, closing))
      where
        effectTouches : Attrs -> Heading (rosterOf (envOf s)) -> WriteEffect -> Bool
        effectTouches _ _ Inserts = True
        effectTouches _ _ Deletes = True
        effectTouches readAttrs th (Updates cols) = attrsMeet (attrsAt th (neToList cols)) readAttrs

        provedMaintBinds : TotalMap QualName (List (List GroupBinding)) -> TotalMap QualName Attrs -> List Nat
                        -> {0 h : Heading (rosterOf (envOf s))} -> Rel {r = rosterOf (envOf s)} [] [] h
                        -> Lookup (Decl (envOf s) KLockGroup, NonEmpty (List GroupBinding))
        provedMaintBinds prevMaint readMap pkList body =
          let trigDirect = concatMap (\(tr, effs, bs) =>
                case lookupMap (declName (envOf s) tr) readMap of
                  Missing => []
                  Found ra => if any (effectTouches ra (heading (envOf s) tr)) effs then [bs] else []) flatEffBinds
              trigUp = concatMap (\(u, ubsList) => if memberMap u readMap then ubsList else []) (mapToList prevMaint)
              trigFallback = if isNil trigDirect && isNil trigUp
                               then concatMap (\(tr, _, bs) => if memberMap (declName (envOf s) tr) readMap then [bs] else []) flatEffBinds
                               else trigDirect ++ trigUp
           in firstFound (\(gName, bindSets) => case lockGroupByName gName of
                Missing => Missing
                Found g =>
                  let loc = relLocalizedFuel s defs g (S (mapSize defs)) [] [] body in
                  if andB loc.locOk (andB loc.locHasGroup (any (\lc => all (\p => elem p pkList) lc) loc.locOutLeads))
                    then Found (g, bindSets)
                    else Missing) (commonGroupKeySets trigFallback)

        oneAction : TotalMap QualName (List (List GroupBinding)) -> MaintenanceAction
                 -> Outcome (TotalMap QualName (List (List GroupBinding)), List (QualName, List QualName, List Statement))
        oneAction prevMaint (CheckDenial _ _ _ _) = Done (prevMaint, [])
        oneAction prevMaint (Maintain rel _ rep _) =
          case (relationNamed s rel, lookupMap rel defs) of
            (Found r, Found def) =>
              let readsRes = relReads defs def.defBody in
              andThen (readAccesses w.at readsRes) (\srcRs =>
                let hd = heading (envOf s) r
                    MkNonEmpty pk _ = keyPositions s r
                    pkList = neToList pk
                    nonKeyPos = filter (\p => not (elem p pkList)) (positionsOfList 0 (attributes hd))
                    hasNonKey = not (isNil nonKeyPos)
                    pkAttrs = attrsAt hd pkList
                    nonKeyAttrs = attrsAt hd nonKeyPos
                    reach = updateReachOf s checks r nonKeyPos
                    slots = uniqueSlotsOf s r
                    readMap = case readsRes of { ReadsRelations m => m; ReadsCall _ => emptyMap }
                    proved = provedMaintBinds prevMaint readMap pkList def.defBody
                    selfBindSets : NonEmpty (List GroupBinding)
                    selfBindSets = case proved of { Found (_, bs) => bs; Missing => MkNonEmpty [] [] }
                    selfReads : NonEmpty Access
                    selfReads = neMap (\bs => MkAccess (MkRelRef rel) (PredSel AllAttrs AllAttrs) bs ProgramAccess) selfBindSets
                    srcReads : List Access
                    srcReads = concatMap (\ra =>
                      let a = readAccess ra in
                      case proved of
                        Found (g, bs) => if relLocalizedInGroup g ra.readRel.relName
                                           then map (\b => { binds := b } a) (neToList bs)
                                           else [a]
                        Missing => [a]) srcRs
                    reads : NonEmpty Access
                    reads = let MkNonEmpty r0 rs0 = selfReads in MkNonEmpty r0 (rs0 ++ srcReads)
                    writesOf : AccessOp -> List Access
                    writesOf op = map (\bs => MkAccess (MkRelRef rel) op bs ProgramAccess) (neToList selfBindSets)
                    appendAll : NonEmpty Access -> List Access -> NonEmpty Access
                    appendAll (MkNonEmpty a0 as0) more = MkNonEmpty a0 (as0 ++ more)
                    kernelStmt : KernelStatement -> List Statement
                    kernelStmt DeleteRemoved = [MkStatement (appendAll reads (writesOf (KeyDel KeyOrder)))]
                    kernelStmt UpdateChanged =
                      if hasNonKey
                        then [MkStatement (appendAll reads (writesOf (KeyUpd KeyOrder reach pkAttrs nonKeyAttrs)))]
                        else []
                    kernelStmt InsertAdded = [MkStatement (appendAll reads (writesOf (Ins KeyOrder slots)))]
                    kernelStmt AddWeights = [MkStatement (appendAll reads (writesOf (KeyUpd KeyOrder NonKeyColumns pkAttrs AllAttrs)))]
                    kernelStmt DropZeros = [MkStatement (appendAll selfReads (writesOf (KeyDel KeyOrder)))]
                    kernelStmt InsertNew = [MkStatement (appendAll reads (writesOf (Ins KeyOrder slots)))]
                    srcRels = map (\ra => ra.readRel.relName) srcRs in
                Done (insertMap rel (neToList selfBindSets) prevMaint, [(rel, srcRels, concatMap kernelStmt (neToList (kernelOf rep)))]))
            _ => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation rel))))

        walkActions : TotalMap QualName (List (List GroupBinding)) -> List MaintenanceAction
                   -> Outcome (List (List (QualName, List QualName, List Statement)))
        walkActions _ [] = Done []
        walkActions prevMaint (a :: as) =
          andThen (oneAction prevMaint a) (\(nextMaint, here) =>
            mapOutcome (here ::) (walkActions nextMaint as))

        scheduleAll : Nat -> List (List QualName) -> List (Nat, List (Write.Change (rosterOf (envOf s)) w.letEnv))
                   -> List (QualName, Nat) -> List (List (QualName, List QualName, List Statement))
                   -> List (Nat, List Statement)
        scheduleAll _ _ _ _ [] = []
        scheduleAll lastStratum readsPerStratum byStratum flushed (item :: more) =
          let (flushed', here) = foldl step (flushed, []) item in
          here ++ scheduleAll lastStratum readsPerStratum byStratum flushed' more
          where
            step : (List (QualName, Nat), List (Nat, List Statement))
                -> (QualName, List QualName, List Statement)
                -> (List (QualName, Nat), List (Nat, List Statement))
            step (fl, acc) (rel, srcRels, kStmts) =
              let segs = maintenanceSegments readsPerStratum rel byStratum
                  direct = map fst (filter (\(_, cs) => any (\c => elem (relRefName c.target) srcRels) cs) segs)
                  cascaded = map snd (filter (\(u, _) => elem u srcRels) fl)
                  pts0 = sort (nub (direct ++ cascaded))
                  pts = case pts0 of { [] => [lastStratum]; _ => pts0 } in
              (fl ++ map (\k => (rel, k)) pts, acc ++ map (\k => (k, kStmts)) pts)

    childKey : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> ParentKeying -> Outcome (List (ConstraintRef, GroupKey))
    childKey cs k =
      case filter (\(_, c) => andB (elem (relRefName c.target) childReads) (isInsert c.op)) cs of
        [(rows, c)] => case findFirst (\(q, _) => q == relRefName c.target) k.childAt of
          Found (_, cols) => mapOutcome (\found => case found of { Found key => [(k.ref, key)]; Missing => [] })
                               (keyAt s rows c k.slots cols)
          Missing => Done []
        _ => Done []
      where
        isInsert : Write.ChangeOp -> Bool
        isInsert (InsertOp _) = True
        isInsert PutOp = False
        isInsert UpdateOp = False
        isInsert DeleteOp = False
        isInsert (DeleteUnderOp _) = False
        -- the relations the child reads positively: an insert into one makes child rows arrive
        childReads : List QualName
        childReads = map fst (filter (\(_, how) => how == ReadsPositively) (sideReadsOf defs k.child))

    -- the check's key at the values a write's one insert into a relation its parent's definition reads under an antijoin
    -- removes (its leavers' children's probe's), at the columns the parent's arms hold the paired attributes at; none
    -- where the write inserts into several such relations, or into one the check is not keyed at
    leaverKey : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> ParentKeying -> Outcome (List (ConstraintRef, GroupKey))
    leaverKey cs k =
      let negative = map fst (filter (\(_, how) => how /= ReadsPositively) (sideReadsOf defs k.parent)) in
      case filter (\(_, c) => andB (elem (relRefName c.target) negative) (inserts (changeEffects c))) cs of
        [(rows, c)] => case findFirst (\(q, _) => q == relRefName c.target) k.readsAt of
          Found (_, cols) => mapOutcome (\found => case found of { Found key => [(k.ref, key)]; Missing => [] })
                               (keyAt s rows c k.slots cols)
          Missing => Done []
        _ => Done []

    -- a keyed check's probe reads of the relations its parent's definition reads keyed, and of the tables its child's rows
    -- are written through, bound at its child's key
    readerBinds : List (ConstraintRef, GroupKey) -> ConstraintRef -> QualName -> List GroupBinding
    readerBinds found ref q =
      case (lookupAssocBy (==) ref found, findFirst (\k => k.ref == ref) keyings) of
        (Found key, Found k) => if any (\(x, _) => x == q) (k.readsAt ++ k.childAt) then [MkGroupBinding (ConstraintKey ref) key] else []
        _ => []

    -- a derived parent's leavers' children's probe's reads, bound at the check's key at the values the write removes
    leaverBinds : List (ConstraintRef, GroupKey) -> ConstraintRef -> List GroupBinding
    leaverBinds found ref = map (\(_, key) => MkGroupBinding (ConstraintKey ref) key) (filter (\(x, _) => x == ref) found)

    -- a locked check's probes' bindings (LockedKeying), each kind read off the change bringing its values: the arrivals'
    -- off the write's one insert, put, or update into the child (the parent's declared group the paired values key,
    -- where the change supplies them); the leavers' off its one delete or put of the parent (the parent's declared group
    -- at its key, and the child's declared group where its group key is paired with unchanged columns — every paired
    -- column for a delete, and primary key columns alone for a put, which preserves its key and may change non-key
    -- columns). A kind with no such change, or several, binds nothing. No probe binds the check's own key: the row lock
    -- its probe takes holds the law (Confluence's RowLockEPQ), so an advisory lock of it would lock a second time what
    -- the row lock holds.
    probeBinds : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> LockedKeying
              -> Outcome (ConstraintRef, List GroupBinding, (List GroupBinding, List GroupBinding))
    probeBinds cs k = case (relationNamed s k.child, relationNamed s k.parent) of
      (Found child, Found parent) =>
        let arrChanges = filter (\(_, c) => andB (relRefName c.target == k.child) (mayArrive child c)) cs
            lvChanges = filter (\(_, c) => andB (relRefName c.target == k.parent) (mayLeave parent c)) cs in
        andThen (mapOutcome commonGroupBindings
                   (gatherAll (\(rows, c) =>
                     andThen (pairedGroupOf s rows c parent (pairedWith snd fst)) (\gbs =>
                     mapOutcome (gbs ++) (pairedUniqueOf rows c parent (pairedWith snd fst)))) arrChanges)) (\arrive =>
        mapOutcome (\leave => (k.ref, arrive, leave))
          (mapOutcome (\pairs => (commonGroupBindings (map fst pairs), commonGroupBindings (map snd pairs)))
             (gatherAll (\(rows, c) =>
                andThen (bindingOf s rows c parent) (\pg =>
                  mapOutcome (\cg => (pg, cg)) (pairedGroupOf s rows c child (childPairFor c.op parent))))
                lvChanges)))
      _ => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation k.parent))))
      where
        -- the position a pair lands a position of one side on, on the other
        pairedWith : ((Nat, Nat) -> Nat) -> ((Nat, Nat) -> Nat) -> Nat -> Lookup Nat
        pairedWith from to pos = mapLookup to (findFirst (\pr => from pr == pos) (neToList k.pairs))
        -- secondary-unique key bindings on `parent` when every column of a cross-group plain secondary unique is paired
        pairedUniqueOf : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Decl (envOf s) KRelation
                      -> (Nat -> Lookup Nat) -> Outcome (List GroupBinding)
        pairedUniqueOf rows c parent at =
          mapOutcome concat $ gatherAll (\(ref, uCols, uTys) =>
            case neFound at uCols of
              Missing => Done []
              Found cCols => mapOutcome (\mk => case mk of { Found key => [MkGroupBinding (UniqueKey ref) key]; Missing => [] })
                               (keyAt s rows c uTys cCols)) (crossPlainUniques s parent)
        mayArrive : Decl (envOf s) KRelation -> Write.Change (rosterOf (envOf s)) w.letEnv -> Bool
        mayArrive child c = case c.op of
          InsertOp _ => True
          PutOp => True
          UpdateOp => any (\p => elem p k.childCols) (effectiveUpdatePositions s child c)
          _ => False
        mayLeave : Decl (envOf s) KRelation -> Write.Change (rosterOf (envOf s)) w.letEnv -> Bool
        mayLeave parent c = case c.op of
          DeleteOp => True
          DeleteUnderOp _ => True
          PutOp => True
          UpdateOp => any (\p => elem p k.parentCols) (effectiveUpdatePositions s parent c)
          _ => False
        pkPair : Decl (envOf s) KRelation -> Nat -> Lookup Nat
        pkPair parent pos =
          let MkNonEmpty pk _ = keyPositions s parent in
          case pairedWith fst snd pos of
            Found p => if elem p (neToList pk) then Found p else Missing
            Missing => Missing
        childPairFor : Write.ChangeOp -> Decl (envOf s) KRelation -> Nat -> Lookup Nat
        childPairFor PutOp parent pos = pkPair parent pos
        childPairFor UpdateOp parent pos = pkPair parent pos
        childPairFor _ _ pos = pairedWith fst snd pos

    -- the bindings a locked check's arrivals probe takes on the parent
    lockedArriveOf : List (ConstraintRef, List GroupBinding, (List GroupBinding, List GroupBinding)) -> ConstraintRef -> List GroupBinding
    lockedArriveOf found ref = case findFirst (\(r, _, _) => r == ref) found of
      Found (_, arrive, _) => arrive
      Missing => []

    -- the bindings a locked check's leavers probe takes on the parent and on the child
    lockedLeaveOf : List (ConstraintRef, List GroupBinding, (List GroupBinding, List GroupBinding)) -> ConstraintRef -> (List GroupBinding, List GroupBinding)
    lockedLeaveOf found ref = case findFirst (\(r, _, _) => r == ref) found of
      Found (_, _, leave) => leave
      Missing => ([], [])

    -- A family owner's accumulator update statement (each SequenceOf with its folds before the change, HierarchyOf growth
    -- after): KeySel on the owner's primary key as neHead (opWrites = False, so Plan.WriteFacts skips it) beside the
    -- KeyUpd of its accumulator columns, carrying the owner's lock-group bindings so writers on disjoint lock groups
    -- serialize only on their own keys, exposing the owner update to SummaryGraph and RowOrder in runtime lock order.
    ownerUpdateStmt : Decl (envOf s) KRelation -> List Nat -> List GroupBinding -> Statement
    ownerUpdateStmt owner accPos bs =
      let oh = heading (envOf s) owner
          MkNonEmpty opk _ = keyPositions s owner
          pkA = attrsAt oh (neToList opk)
          accA = attrsAt oh accPos
          oq = MkRelRef (declName (envOf s) owner) in
      MkStatement (MkNonEmpty (MkAccess oq (KeySel pkA) bs ProgramAccess)
                              [MkAccess oq (KeyUpd KeyOrder NonKeyColumns pkA accA) bs ProgramAccess])

    appendsBefore : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome (List Statement)
    appendsBefore rows c = case c.op of
      UpdateOp => case relationNamed s (relRefName c.target) of
        Missing => Done []
        Found r =>
          let setCols = updateDirectPositions c in
          mapOutcome concat $ gatherAll (\q =>
            let groupPos = map (columnPos . childColumn) (neToList (nativePairs q.inclusion))
                touchedGroup = any (\p => elem p groupPos) setCols
                folds = foldsOver s q
                touchedFolds = filter (\f => any (\p => elem p setCols) (foldTouchPositions s f)) folds in
            if touchedGroup
              then mapOutcome (\st => [st])
                     (mapOutcome (ownerUpdateStmt q.owner (columnPos q.count :: map (\f => columnPos f.end) folds))
                       (pairedGroupOf s rows c q.owner (nativePairAt q.inclusion)))
              else case touchedFolds of
                [] => Done []
                (_ :: _) =>
                  mapOutcome (\st => [st])
                    (mapOutcome (ownerUpdateStmt q.owner (map (\f => columnPos f.end) touchedFolds))
                      (pairedGroupOf s rows c q.owner (nativePairAt q.inclusion))))
            (memberSequences s r)
      _ => case relationNamed s (relRefName c.target) of
        Missing => Done []
        Found r => gatherAll (\q =>
          mapOutcome (ownerUpdateStmt q.owner (columnPos q.count :: map (\f => columnPos f.end) (foldsOver s q)))
            (pairedGroupOf s rows c q.owner (nativePairAt q.inclusion)))
          (memberSequences s r)

    growsAfter : Write.Change (rosterOf (envOf s)) w.letEnv -> List Statement
    growsAfter c = if not (movesChange c) then [] else
      map (\(rel, pos) => ownerUpdateStmt rel [pos] []) (lookupOr [] (lookupMap (relRefName c.target) cache.hierarchiesByRel))

    -- a change's statement: its relation's access and its native foreign key checks, each read off its relation's
    -- checked declaration (found once by the change's target)
    changeStatement : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome Statement
    changeStatement rows c =
      case relationNamed s (relRefName c.target) of
        Found r =>
          let set = case c.op of { UpdateOp => effectiveUpdatePositions s r c; _ => setPositions c } in
          andThen (changeBindingOf preRels s rows c r) (\bs =>
          andThen (parentBindings s keyings rows c) (\ks =>
          andThen (uniqueNewBindings s rows c r set) (\uNew =>
          let uExist = uniqueExistingBindings s r bs in
          mapOutcome (\fks => let MkNonEmpty a as = targetAccesses s checks r (bs ++ ks) uNew uExist c in
                              MkStatement (MkNonEmpty a (as ++ fks)))
            (foreignKeyChecks s rows r c))))
        Missing => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))

    -- Secondary unique, partial unique, and overlap exclusion probes executed for a change on a mutable/erasable
    -- relation (and for any put or touching keyed update): each probe reads the target relation over the index's
    -- touched columns (binding the declared lock group when the index's plain equality columns cover the lock group's
    -- lead, or `UniqueKey ref` when the index is a plain-column cross-group secondary unique whose key is bound,
    -- otherwise leaving `binds = []` so `Analysis.Robust` takes the whole-relation lock). Keeping these reads in the
    -- catalogue guarantees READ COMMITTED conflict serializability and prevents concurrent updates or deletes from
    -- invalidating conflict attribution between the DML statement and its probe.
    uniqueChecksAfter : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome (List Statement)
    uniqueChecksAfter rows c = case c.op of
      DeleteOp => Done []
      DeleteUnderOp _ => Done []
      _ => case relationNamed s (relRefName c.target) of
        Missing => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
        Found r =>
          let MkNonEmpty pk _ = relRefKeys c.target
              pkList = neToList pk
              hd = heading (envOf s) r
              q = MkRelRef (relRefName c.target)
              leadPos : List Nat
              leadPos = case definition s r of
                BaseMutable _ lead => map columnPos (neToList lead)
                BaseInsertOnly (ClockedUnder _ lead) => map columnPos (neToList lead)
                _ => []
              plainCols : UniqueIndex s r -> List Nat
              plainCols ix = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms)
              probedIx : UniqueIndex s r -> List (ConstraintRef, UniqueIndex s r)
              probedIx ix =
                if all (\j => elem j (plainCols ix)) pkList then []
                else case ix.origin of
                  UniquePrimary => []
                  UniqueImplied _ => []
                  UniqueDeclared d _ => [(declaredRef s d, ix)]
                  UniqueSelected d => [(declaredRef s d, ix)]
              indepOv : OverlapKeyEntry s r -> Bool
              indepOv k = not (all (\j => elem j (map columnPos k.equal)) pkList)
              allU = concatMap probedIx (uniqueIndexesOf s r)
              allO = filter indepOv (overlapKeys s r)
              activeU : List (ConstraintRef, UniqueIndex s r)
              activeU = case c.op of
                UpdateOp =>
                  let sets = updateDirectPositions c in
                  filter (\(_, ix) => any (\p => elem p sets) (uniqueTouchPositions s r ix)) allU
                PutOp => allU
                InsertOp _ => case (definition s r, erasableGroupOf s r) of
                  (BaseInsertOnly _, Missing) => []
                  _ => allU
                _ => []
              activeO : List (OverlapKeyEntry s r)
              activeO = case c.op of
                UpdateOp =>
                  let sets = updateDirectPositions c in
                  filter (\k => any (\p => elem p sets) (overlapTouchPositions s r k)) allO
                PutOp => allO
                InsertOp _ => case (definition s r, erasableGroupOf s r) of
                  (BaseInsertOnly _, Missing) => []
                  _ => allO
                _ => [] in
          if isNil activeU && isNil activeO then Done []
          else andThen (bindingOf s rows c r) (\bs =>
            let mkStmt : ConstraintRef -> List GroupBinding -> List Nat -> Statement
                mkStmt ref stmtBinds touch =
                  let predA = attrsAt hd touch
                      readA = attrsAt hd (nub (pkList ++ touch)) in
                  MkStatement (MkNonEmpty (MkAccess q (PredSel predA readA) stmtBinds (CheckAccess ref ViolationRead)) [])
                oneU : (ConstraintRef, UniqueIndex s r) -> Outcome Statement
                oneU (ref, ix) =
                  let eqs = plainCols ix
                      touch = uniqueTouchPositions s r ix in
                  if not (isNil leadPos) && all (\p => elem p eqs) leadPos
                    then Done (mkStmt ref bs touch)
                    else case plainUniqueWithRef s r ix of
                      Missing => Done (mkStmt ref [] touch)
                      Found (uRef, uCols, uTys) =>
                        mapOutcome (\mk => mkStmt ref (case mk of { Found key => [MkGroupBinding (UniqueKey uRef) key]; Missing => [] }) touch)
                          (keyAt s rows c uTys uCols)
                oneO : OverlapKeyEntry s r -> Statement
                oneO k =
                  let eqs = map columnPos k.equal
                      oBinds = if not (isNil leadPos) && all (\p => elem p eqs) leadPos then bs else [] in
                  mkStmt (declaredRef s k.decl) oBinds (overlapTouchPositions s r k) in
            mapOutcome (\uStmts => uStmts ++ map oneO activeO) (gatherAll oneU activeU))

    changeStatements : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome (List Statement)
    changeStatements rows c =
      andThen (appendsBefore rows c) (\before =>
      andThen (changeStatement rows c) (\own =>
      mapOutcome (\ucs => before ++ [own] ++ ucs ++ growsAfter c) (uniqueChecksAfter rows c)))

    -- the read-backs' one statement: their reads of the catalogue at one snapshot, where they read any, carrying
    -- declared lock-group bindings proved across every read-back root and nested child query
    readBackStatement : Outcome ReadBackFacts
    readBackStatement =
      let backs = concatMap (\(MkReadBack _ t p) => nestedRoots w.letEnv [] t p) (readBacks w)
          rbBinds = foldl (\m, (MkReadBack _ t p) => nestedPlanBinds s defs storedLocs wLetPins [] m t p) emptyMap (readBacks w) in
      andThen (readAccesses w.at (termsReads defs backs)) (\rs =>
        Done (case rs of
          [] => ReadsNoCatalogue
          (r :: more) => ReadBackStatement (MkStatement (MkNonEmpty (boundReadAccess rbBinds r) (map (boundReadAccess rbBinds) more)))))


-- What a program is to the catalogue: a node, its facts; or none, a read that reads nothing of the catalogue.
data ProgramNode : Type where
  ProgramNodeOf : ProgramFacts -> ProgramNode
  ReadsNothing : ProgramNode

nodeFacts : List ProgramNode -> List ProgramFacts
nodeFacts [] = []
nodeFacts (ProgramNodeOf f :: rest) = f :: nodeFacts rest
nodeFacts (ReadsNothing :: rest) = nodeFacts rest

-- A read program's node: its one statement's reads at one snapshot, expanding computed derived relations through `defs`.
readNode : Definitions r -> DeclPath -> JsonPath -> List (SomeRel r) -> Outcome ProgramNode
readNode defs path at terms = mapOutcome (\rs => case rs of
    [] => ReadsNothing
    (r :: more) => ProgramNodeOf (MkProgramFacts path (SnapshotRead (MkNonEmpty r more)))) (readAccesses at (termsReads defs terms))

||| The catalogue of a logical set: every program as its statements and accesses (a read as its one snapshot's reads, a
||| write function as its split reads, one statement per change, its stored derived relation maintenance statements, its
||| commit-time probes and its read-backs), and every constraint of the checked schema. A program that reads nothing of
||| the catalogue is no node of it. Its set-wise checks are the installation's ordered checks (orderedChecks), read once
||| off the checker's admission (Logical.SetWiseCheck); nothing here resolves a side again.
export
catalogueOf : (ls : LogicalSet) -> List (SetWiseCheck (schemaOf ls)) -> Outcome Catalogue
catalogueOf ls checks =
  let defs = definitionsOf ls
      storage = storagePlanOf ls
      storedLocs = storedLocalitiesOf (schemaOf ls) defs storage
      denials = denialsIR ls
      cache = catSchemaCacheWithDefs (schemaOf ls) defs denials checks
      keyings = parentKeyings (schemaOf ls) defs checks
      lockeds = lockedKeyings (schemaOf ls) checks
      preRels : TotalMap QualName ()
      preRels =
        let preTerms = concatMap (\p => case p of { WriteLogical w => map (\a => MkSomeRel [] [] a.preHead a.preRel) w.preState; _ => [] }) (logicalPrograms ls) in
        case termsReads defs preTerms of
          ReadsRelations m => mapValues (const ()) m
          ReadsCall _ => emptyMap
   in mapOutcome (\ps => MkCatalogue (nodeFacts ps) (constraintsOfSchema (schemaOf ls) defs checks denials))
                 (gatherAll (program cache defs storedLocs storage denials keyings lockeds preRels) (logicalPrograms ls))
  where
    program : CatSchemaCache (schemaOf ls) -> Definitions (SetRoster ls) -> TotalMap QualName (Decl (envOf (schemaOf ls)) KLockGroup, List (List Nat)) -> StoragePlan -> List (DenialIR (schemaOf ls))
           -> List ParentKeying -> List LockedKeying -> TotalMap QualName () -> LogicalProgram (SetRoster ls) -> Outcome ProgramNode
    program _ defs _ _ _ _ _ _ p@(ReadLogical _) = readNode defs (programPath p) (programAt p) (programTerms p)
    program cache defs storedLocs storage denials keyings lockeds preRels (WriteLogical w) =
      mapOutcome ProgramNodeOf (writeFacts (schemaOf ls) cache defs storedLocs storage checks denials keyings lockeds preRels w)
