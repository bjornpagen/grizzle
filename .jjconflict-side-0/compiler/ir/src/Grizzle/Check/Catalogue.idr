||| The one checked catalogue of an installation, minted only by `checkSchema`, with checked slots into it. Every later
||| phase reads a declaration through its slot (Decl s k, Column s r), never the description.
|||
||| Built in two passes and no knot. The header comes first: every declaration's slot (its kind's index in the
||| catalogue), every relation's typed heading, its columns in heading order (each column a slot of its relation's
||| heading, so `columnPos` is the one position space every reader shares). Then each fact is decided once over those
||| slots and stored where it is read: a relation's keys and their enforcing indexes (Keys), its inclusion dependencies
||| with their target and native index, its definition, its lock group's leading key columns. A raw description node is
||| kept only in the Admission token checkSchema hands to the admission stages (Check.Program, Check.Access), which
||| checkInstallation drops before it seals the installation.
module Grizzle.Check.Catalogue

import Data.List
import Data.List.Elem
import Data.Fin
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Regex.Product
import Grizzle.Regex.Are
import Grizzle.Logical.Tuple
import Grizzle.Check.Schema.Verdict
import public Grizzle.Check.Schema.KeySize
import public Grizzle.Check.Schema.Keys
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Temporal
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Schema.Refinement

%default total

--------------------------------------------------------------------------------
-- Small helpers
--------------------------------------------------------------------------------

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

neIndexed : NonEmpty a -> List (Nat, a)
neIndexed xs = indexed (neToList xs)

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

ice : String -> Outcome a
ice m = Internal (MkIce ("Check.Catalogue: " ++ m))

-- Every verdict's refusals, or every result.
traverseV : (a -> Verdict b) -> List a -> Verdict (List b)
traverseV f [] = Accepted []
traverseV f (x :: xs) = case (f x, traverseV f xs) of
  (Accepted y, Accepted ys) => Accepted (y :: ys)
  (Declined r, Accepted _) => Declined r
  (Accepted _, Declined r) => Declined r
  (Declined (MkNonEmpty r rs), Declined (MkNonEmpty q qs)) => Declined (MkNonEmpty r (rs ++ q :: qs))

both : Verdict a -> Verdict b -> Verdict (a, b)
both (Accepted a) (Accepted b) = Accepted (a, b)
both (Declined r) (Accepted _) = Declined r
both (Accepted _) (Declined r) = Declined r
both (Declined (MkNonEmpty r rs)) (Declined (MkNonEmpty q qs)) = Declined (MkNonEmpty r (rs ++ q :: qs))

refusing : List Refusal -> a -> Verdict a
refusing [] x = Accepted x
refusing (r :: rs) _ = Declined (MkNonEmpty r rs)

-- Every outcome done, in order; else the first internal error, else every refusal.
outcomes : List (Outcome a) -> Outcome (List a)
outcomes [] = Done []
outcomes (Done x :: rest) = mapOutcome (x ::) (outcomes rest)
outcomes (Internal e :: _) = Internal e
outcomes (Refused r :: rest) = case outcomes rest of
  Done _ => Refused r
  Internal e => Internal e
  Refused q => Refused (r <+> q)

verdictOutcome : Verdict a -> Outcome a
verdictOutcome (Accepted x) = Done x
verdictOutcome (Declined rs) = Refused rs

-- A list as a vector of its own length.
vectOf : (xs : List a) -> Vect (length xs) a
vectOf [] = []
vectOf (x :: xs) = x :: vectOf xs

-- The index of the first element satisfying the predicate, as a slot of the list.
slotWhere : (a -> Bool) -> (xs : List a) -> Lookup (Fin (length xs))
slotWhere _ [] = Missing
slotWhere p (x :: xs) = if p x then Found FZ else mapLookup FS (slotWhere p xs)

-- The element at a slot of a list.
atSlot : (xs : List a) -> Fin (length xs) -> a
atSlot (x :: _) FZ = x
atSlot (_ :: xs) (FS i) = atSlot xs i

-- Every slot of a list, in order.
slotsOf : (xs : List a) -> List (Fin (length xs))
slotsOf [] = []
slotsOf (_ :: xs) = FZ :: map FS (slotsOf xs)

--------------------------------------------------------------------------------
-- The header: declaration slots
--------------------------------------------------------------------------------

||| How many declarations of each kind the catalogue holds (policies have no name and no slot: Check.Access's).
public export
record Counts where
  constructor MkCounts
  nLayers : Nat
  nRefinements : Nat
  nEnumerations : Nat
  nSums : Nat
  nRelations : Nat
  nConstraints : Nat
  nLockGroups : Nat
  nFunctions : Nat
  nClaims : Nat
  nQueries : Nat
  nUpdates : Nat
  nPrincipals : Nat
  nLogins : Nat
  nEndpoints : Nat
  nFlows : Nat

||| The slots of a kind.
public export
countOf : Counts -> DeclKind -> Nat
countOf c DeclSchema = c.nLayers
countOf c DeclRefinement = c.nRefinements
countOf c DeclEnumeration = c.nEnumerations
countOf c DeclSum = c.nSums
countOf c DeclRelation = c.nRelations
countOf c DeclConstraint = c.nConstraints
countOf c DeclLockGroup = c.nLockGroups
countOf c DeclFunction = c.nFunctions
countOf c DeclClaims = c.nClaims
countOf c DeclPolicy = 0
countOf c DeclQuery = c.nQueries
countOf c DeclUpdateProgram = c.nUpdates
countOf c DeclPrincipal = c.nPrincipals
countOf c DeclLoginRole = c.nLogins
countOf c DeclEndpoint = c.nEndpoints
countOf c DeclFlow = c.nFlows

||| A declaration's identity: its qualified name and where it was written.
public export
record Named where
  constructor MkNamed
  namedName : QualName
  namedAt : JsonPath

||| What bounds a column's value in UTF-8 bytes (a text's, or a byte string's): at most n bytes, or no bound.
public export
data ByteBound = NoByteBound | AtMostBytes Nat

||| A text's checked patterns, each parsed, fitted and printed once (Regex.Are's checkPattern), and its byte bound.
public export
record CheckedText where
  constructor MkCheckedText
  patterns : List CheckedPattern
  bytes : ByteBound

--------------------------------------------------------------------------------
-- The header record: every slot's identity, and the refinements a column's type and stamp domain name
--------------------------------------------------------------------------------

||| A refinement type, resolved: its base, whether its `=` is value identity, and its base's own text facts.
public export
record RefinementEntry where
  constructor MkRefinementEntry
  base : ScalarTy
  identity : Bool
  text : Lookup CheckedText

||| The header: the slots of every kind with each declaration's identity, and the refinements, decided first so every
||| later entry is typed over them (no knot).
public export
record Header where
  constructor MkHeader
  counts : Counts
  names : (k : DeclKind) -> Vect (countOf counts k) Named
  refinements : Vect counts.nRefinements RefinementEntry

--------------------------------------------------------------------------------
-- Raw entries over the header's slots (private: the catalogue's accessors wrap them in checked slots)
--------------------------------------------------------------------------------

-- How a column of a relation of arity n gets its value, indexed by the column's type.
data RawRole : Header -> Nat -> ScalarTy -> Type where
  RByCaller : RawRole h n t
  RAtTransactionTime : RawRole h n TyTimestamp
  RStampInt8 : RawRole h n TyInt8
  ||| A stamp over a refinement whose base is int8, the column's type that refinement.
  RStampRefined : (d : Fin h.counts.nRefinements) -> (0 base : (index d h.refinements).base = TyInt8)
               -> RawRole h n (TyRefinement (index d (h.names DeclRefinement)).namedName)

-- One column's facts beyond its heading attribute (its name and type).
record ColEntry (h : Header) (n : Nat) (t : ScalarTy) where
  constructor MkColEntry
  bytes : ByteBound
  text : Lookup CheckedText
  role : RawRole h n t

-- Every column's entry, in heading order, each indexed by its heading attribute's type.
data Cols : Header -> Nat -> List Attribute -> Type where
  ColsNil : Cols h n []
  ColsCons : ColEntry h n (attributeTy a) -> Cols h n as -> Cols h n (a :: as)

colAt : Cols h n as -> (j : Fin (length as)) -> ColEntry h n (attributeTy (atSlot as j))
colAt (ColsCons e _) FZ = e
colAt (ColsCons _ es) (FS j) = colAt es j

-- A relation's arity: its heading's attributes.
Arity : Heading -> Nat
Arity h = length (attributes h)

-- A key of a relation of arity n: its columns (slots) in the key's order and the index that enforces it.
record RawKey (c : Counts) (n : Nat) where
  constructor MkRawKey
  columns : NonEmpty (Fin n)
  enforcer : Enforcer (Fin c.nConstraints)

-- A relation's checked definition, over its arity.
data RawDefinition : Counts -> Nat -> Type where
  RInsertOnly : RawDefinition c n
  ||| Its lock group and the key columns that lead its key (the group's key, in its order).
  RMutable : Fin c.nLockGroups -> NonEmpty (Fin n) -> RawDefinition c n

record RelEntry (hd : Header) where
  constructor MkRelEntry
  heading : Heading
  ||| The columns that are not computed (PostgreSQL computes a generated column from stored columns only, 42P17).
  stored : Heading
  cols : Cols hd (Arity heading) (attributes heading)
  inhabited : NonEmpty (Fin (Arity heading))
  primary : NonEmpty (Fin (Arity heading))
  ||| The declared keys, each with the index that enforces it (Keys.enforcersOf), in declaration order.
  declared : List (Keyed (Fin (Arity heading)) (Fin hd.counts.nConstraints), Enforcer (Fin hd.counts.nConstraints))
  definition : RawDefinition hd.counts (Arity heading)

-- The parent's slots of a pairing, in the pairs' order.
parentOf : (a, b) -> b
parentOf (_, y) = y

parentSlots : NonEmpty (a, b) -> List b
parentSlots ps = neToList (neMap parentOf ps)

-- A relation's declared keys, without their enforcers.
keyeds : (e : RelEntry h) -> List (Keyed (Fin (Arity e.heading)) (Fin h.counts.nConstraints))
keyeds e = map (\(k, _) => k) e.declared

-- Each relation's UNIQUE constraints beside its primary key (Keys.uniquesOf), over its own slots: decided after the
-- relations, from the native references onto each.
data PerRel : (h : Header) -> Vect m (RelEntry h) -> Type where
  PNil : PerRel h []
  PCons : List (UniqueEntry (Fin (Arity e.heading)) (Fin h.counts.nConstraints)) -> PerRel h es -> PerRel h (e :: es)

uniquesAt : PerRel h es -> (i : Fin m) -> List (UniqueEntry (Fin (Arity (index i es).heading)) (Fin h.counts.nConstraints))
uniquesAt (PCons u _) FZ = u
uniquesAt (PCons _ us) (FS i) = uniquesAt us i

-- An admitted inclusion dependency's enforcement over its parent's keys: a native FOREIGN KEY on the index Keys
-- witnesses, or a commit-time probe.
data RawEnforcement : (primary : List c) -> (uniques : List (UniqueEntry c d)) -> (side : List c) -> Type where
  RImmediate : NativeIndex primary uniques side -> RawEnforcement primary uniques side
  RAtCommit : RawEnforcement primary uniques side

-- An inclusion dependency between two relations' slots.
data RawInclusion : (h : Header) -> (rels : Vect h.counts.nRelations (RelEntry h)) -> PerRel h rels -> Type where
  RNative : (child : Fin h.counts.nRelations) -> (parent : Fin h.counts.nRelations)
         -> (pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading)))
         -> TargetKey (neToList (index parent rels).primary) (keyeds (index parent rels)) (parentSlots pairs)
         -> RawEnforcement (neToList (index parent rels).primary) (uniquesAt us parent) (parentSlots pairs)
         -> RawInclusion h rels us
  RSetWise : (child : Fin h.counts.nRelations) -> (parent : Fin h.counts.nRelations)
          -> (pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading)))
          -> RawInclusion h rels us

data RawConstraint : (h : Header) -> (rels : Vect h.counts.nRelations (RelEntry h)) -> PerRel h rels -> Type where
  RKey : (r : Fin h.counts.nRelations) -> (k : Fin (length (index r rels).declared)) -> RawConstraint h rels us
  RInclusion : RawInclusion h rels us -> RawConstraint h rels us

record ConstraintEntry (h : Header) (rels : Vect h.counts.nRelations (RelEntry h)) (us : PerRel h rels) where
  constructor MkConstraintEntry
  role : RawConstraint h rels us
  disclosure : Disclosure

record EnumEntry where
  constructor MkEnumEntry
  labels : NonEmpty String
  order : OrderState

record LockGroupEntry where
  constructor MkLockGroupEntry
  key : NonEmpty (String, ScalarTy)
  firstInsert : FirstInsert
  locking : Locking

-- What a principal reads: a query, or a relation directly.
data RawRead : Counts -> Type where
  RReadsQuery : Fin c.nQueries -> RawRead c
  RReadsRelation : Fin c.nRelations -> RawRead c

record PrincipalEntry (c : Counts) where
  constructor MkPrincipalEntry
  claims : List (Fin c.nClaims)
  reads : List (RawRead c)
  updates : List (Fin c.nUpdates)

-- An export of the emit map: its module and name, and the declaration's slot.
record RawExport (c : Counts) where
  constructor MkRawExport
  modulePath : String
  exportName : String
  kind : DeclKind
  slot : Fin (countOf c kind)

--------------------------------------------------------------------------------
-- The checked schema
--------------------------------------------------------------------------------

||| The checked schema: one catalogue of every declaration over its slots. Its constructor is private; only
||| checkSchema mints one.
export
record CheckedSchema where
  constructor MkCheckedSchema
  root : RootName
  header : Header
  relations : Vect header.counts.nRelations (RelEntry header)
  uniques : PerRel header relations
  constraints : Vect header.counts.nConstraints (ConstraintEntry header relations uniques)
  enumerations : Vect header.counts.nEnumerations EnumEntry
  sums : Vect header.counts.nSums (NonEmpty (String, List (String, ScalarTy)))
  lockGroups : Vect header.counts.nLockGroups LockGroupEntry
  claims : Vect header.counts.nClaims (NonEmpty (String, ScalarTy))
  principals : Vect header.counts.nPrincipals (PrincipalEntry header.counts)
  logins : Vect header.counts.nLogins (NonEmpty (Fin header.counts.nPrincipals))
  exported : List (RawExport header.counts)
  byName : TotalMap (DeclKind, String) Nat

||| A declaration of the catalogue, of a kind: its slot, proof the name is declared.
export
data Decl : (s : CheckedSchema) -> DeclKind -> Type where
  MkDecl : (s : CheckedSchema) -> (k : DeclKind) -> Fin (countOf s.header.counts k) -> Decl s k

declSlot : Decl s k -> Fin (countOf s.header.counts k)
declSlot (MkDecl _ _ i) = i

-- Another declaration of the same catalogue, by its kind's slot.
sibling : Decl s k -> (k' : DeclKind) -> Fin (countOf s.header.counts k') -> Decl s k'
sibling (MkDecl s _ _) k' i = MkDecl s k' i

||| One declaration of a kind is another exactly where they are one slot.
export
decEqDecl : (a, b : Decl s k) -> Dec (a = b)
decEqDecl (MkDecl s k i) (MkDecl s k j) = case decEq i j of
  Yes Refl => Yes Refl
  No no => No (\Refl => no Refl)

export
DecEq (Decl s k) where
  decEq = decEqDecl

named : Decl s k -> Named
named (MkDecl s k i) = index i (s.header.names k)

export
declName : Decl s k -> QualName
declName d = (named d).namedName

export
declAt : Decl s k -> JsonPath
declAt d = (named d).namedAt

||| The declaration's path (its kind and qualified name).
export
declPath : {k : DeclKind} -> Decl s k -> DeclPath
declPath {k} d = MkDeclPath k (declName d)

||| The installation's root, read once.
export
schemaRoot : CheckedSchema -> RootName
schemaRoot s = s.root

||| The inventory: a declaration by kind and name (names are unique in their namespace).
export
lookupDecl : (s : CheckedSchema) -> (k : DeclKind) -> String -> Lookup (Decl s k)
lookupDecl s k n = case lookupMap (k, n) s.byName of
  Found i => mapLookup (MkDecl s k) (natToFinLookup i (countOf s.header.counts k))
  Missing => Missing
  where
    natToFinLookup : Nat -> (m : Nat) -> Lookup (Fin m)
    natToFinLookup i m = case natToFin i m of
      Just f => Found f
      Nothing => Missing

||| Every declaration of a kind, in declaration order.
export
declarations : (s : CheckedSchema) -> (k : DeclKind) -> List (Decl s k)
declarations s k = map (MkDecl s k) (toList (allFins' (countOf s.header.counts k)))
  where
    allFins' : (m : Nat) -> Vect m (Fin m)
    allFins' Z = []
    allFins' (S m) = FZ :: map FS (allFins' m)

||| The checked emit map: each export's module path and name with the declaration it exports.
public export
record CheckedExport (s : CheckedSchema) where
  constructor MkCheckedExport
  modulePath : String
  exportName : String
  decl : (k ** Decl s k)

export
exports : (s : CheckedSchema) -> List (CheckedExport s)
exports s = map (\e => MkCheckedExport e.modulePath e.exportName (e.kind ** MkDecl s e.kind e.slot)) s.exported

--------------------------------------------------------------------------------
-- Relations and columns
--------------------------------------------------------------------------------

relEntry : Decl s DeclRelation -> RelEntry s.header
relEntry (MkDecl s DeclRelation i) = index i s.relations

relUniques : (r : Decl s DeclRelation) -> List (UniqueEntry (Fin (Arity (relEntry r).heading)) (Fin s.header.counts.nConstraints))
relUniques (MkDecl s DeclRelation i) = uniquesAt s.uniques i

||| A relation's heading: its attributes by name and type, in heading order.
export
heading : Decl s DeclRelation -> Heading
heading r = (relEntry r).heading

||| The relation's columns that are not computed, in heading order.
export
storedHeading : (s : CheckedSchema) -> Decl s DeclRelation -> Heading
storedHeading _ r = (relEntry r).stored

||| A column of a relation: a slot of its heading. A column of another relation is another type.
export
data Column : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  MkColumn : (r : Decl s DeclRelation) -> Fin (Arity (relEntry r).heading) -> Column s r

colSlot : Column s r -> Fin (Arity (relEntry r).heading)
colSlot (MkColumn _ j) = j

export
DecEq (Column s r) where
  decEq (MkColumn r i) (MkColumn r j) = case decEq i j of
    Yes Refl => Yes Refl
    No no => No (\Refl => no Refl)

export
Eq (Column s r) where
  a == b = case decEq a b of { Yes _ => True; No _ => False }

attributeAt : Column s r -> Attribute
attributeAt (MkColumn r j) = atSlot (attributes (relEntry r).heading) j

export
columnName : Column s r -> String
columnName c = attributeName (attributeAt c)

export
columnType : Column s r -> ScalarTy
columnType c = attributeTy (attributeAt c)

||| A column's position in its relation's heading: the one position space (Logical's ColIx, every probe and print).
export
columnPos : Column s r -> Nat
columnPos c = finToNat (colSlot c)

entryAt : (c : Column s r) -> ColEntry s.header (Arity (relEntry r).heading) (columnType c)
entryAt (MkColumn r j) = colAt (relEntry r).cols j

export
columnBytes : Column s r -> ByteBound
columnBytes c = (entryAt c).bytes

||| A column's own text facts (its declared text type's patterns and bound); Missing for any other type (a refinement
||| type's text is its refinement's, refinementText).
export
columnText : Column s r -> Lookup CheckedText
columnText c = (entryAt c).text

refinementEntry : Decl s DeclRefinement -> RefinementEntry
refinementEntry (MkDecl s DeclRefinement i) = index i s.header.refinements

export
refinementBaseTy : Decl s DeclRefinement -> ScalarTy
refinementBaseTy r = (refinementEntry r).base

||| The domain a stamp holds, decided from its column's type: microseconds since the Unix epoch on the database's clock,
||| int8, or a refinement whose base is int8 (QTI's `instant`), named by the refinement the proof holds.
public export
data StampDomain : (s : CheckedSchema) -> ScalarTy -> Type where
  MicrosInt8 : StampDomain s TyInt8
  MicrosRefined : (d : Decl s DeclRefinement) -> (0 base : refinementBaseTy d = TyInt8)
               -> StampDomain s (TyRefinement (declName d))

||| How a column gets its value, indexed by the column's type: a transaction time is a timestamp by construction.
public export
data ColumnRole : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> ScalarTy -> Type where
  ByCaller : ColumnRole s r t
  AtTransactionTime : ColumnRole s r TyTimestamp
  ||| A scoped stamp (N-TEMPORAL's Check.Schema.Stamp decides its scope and source): microseconds since the Unix epoch on
  ||| the database's clock, in its domain.
  ScopedStamp : (d : StampDomain s t) -> ColumnRole s r t

roleOf : Decl s DeclRelation -> RawRole s.header n t -> ColumnRole s r t
roleOf _ RByCaller = ByCaller
roleOf _ RAtTransactionTime = AtTransactionTime
roleOf _ RStampInt8 = ScopedStamp MicrosInt8
roleOf (MkDecl s _ _) (RStampRefined d base) = ScopedStamp (MicrosRefined (MkDecl s DeclRefinement d) base)

export
columnRole : (c : Column s r) -> ColumnRole s r (columnType c)
columnRole c@(MkColumn r _) = roleOf r (entryAt c).role

columnsFrom : (r : Decl s DeclRelation) -> NonEmpty (Fin (Arity (relEntry r).heading)) -> NonEmpty (Column s r)
columnsFrom r = neMap (MkColumn r)

||| A relation's columns in heading order.
export
columns : (r : Decl s DeclRelation) -> NonEmpty (Column s r)
columns r = columnsFrom r (relEntry r).inhabited

||| A relation's column by name.
export
column : (r : Decl s DeclRelation) -> String -> Lookup (Column s r)
column r n = mapLookup (MkColumn r) (slotWhere (\a => attributeName a == n) (attributes (relEntry r).heading))

||| A relation's entry by its qualified name.
export
relationEntry : (s : CheckedSchema) -> QualName -> Lookup (Decl s DeclRelation)
relationEntry s q = case lookupDecl s DeclRelation q.name of
  Found r => if declName r == q then Found r else Missing
  Missing => Missing

--------------------------------------------------------------------------------
-- Keys
--------------------------------------------------------------------------------

constraintDecl : (s : CheckedSchema) -> Fin s.header.counts.nConstraints -> Decl s DeclConstraint
constraintDecl s i = MkDecl s DeclConstraint i

enforcerOf : (s : CheckedSchema) -> Enforcer (Fin s.header.counts.nConstraints) -> Enforcer (Decl s DeclConstraint)
enforcerOf _ PrimaryIndex = PrimaryIndex
enforcerOf _ OwnUnique = OwnUnique
enforcerOf _ ImpliedByPrimary = ImpliedByPrimary
enforcerOf s (ImpliedBy d) = ImpliedBy (constraintDecl s d)

||| A key of a relation: its columns in the key's order and the index that enforces it (decided once by Keys).
export
data KeyEntry : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  MkKeyEntry : (r : Decl s DeclRelation) -> RawKey s.header.counts (Arity (relEntry r).heading) -> KeyEntry s r

export
keyColumns : KeyEntry s r -> NonEmpty (Column s r)
keyColumns (MkKeyEntry r k) = columnsFrom r k.columns

export
keyEnforcer : KeyEntry s r -> Enforcer (Decl s DeclConstraint)
keyEnforcer (MkKeyEntry r k) = case k.enforcer of
  PrimaryIndex => PrimaryIndex
  OwnUnique => OwnUnique
  ImpliedByPrimary => ImpliedByPrimary
  ImpliedBy d => ImpliedBy (sibling r DeclConstraint d)

declaredEntry : (r : Decl s DeclRelation) -> (Keyed (Fin (Arity (relEntry r).heading)) (Fin s.header.counts.nConstraints), Enforcer (Fin s.header.counts.nConstraints))
             -> KeyEntry s r
declaredEntry r (k, e) = MkKeyEntry r (MkRawKey k.columns e)

||| A relation's keys, primary first (PrimaryIndex), then its declared keys in declaration order.
export
keys : (r : Decl s DeclRelation) -> NonEmpty (KeyEntry s r)
keys r = MkNonEmpty (MkKeyEntry r (MkRawKey (relEntry r).primary PrimaryIndex)) (map (declaredEntry r) (relEntry r).declared)

||| The relation's primary key columns, in the key's order.
export
primaryKey : (r : Decl s DeclRelation) -> NonEmpty (Column s r)
primaryKey r = columnsFrom r (relEntry r).primary

||| Keys over a selection: empty until a partial unique index enforces one (Keys.declaredKey declines them).
export
conditionalKeys : (r : Decl s DeclRelation) -> List (KeyEntry s r)
conditionalKeys _ = []

--------------------------------------------------------------------------------
-- Definitions and lock groups
--------------------------------------------------------------------------------

||| A relation's checked definition. (A derived relation is refused until N-CONSTR's checked body lands.)
public export
data Definition : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  BaseInsertOnly : Definition s r
  ||| A mutable relation: its lock group, and its key's leading columns, which hold the group's key in its order.
  BaseMutable : (group : Decl s DeclLockGroup) -> (lead : NonEmpty (Column s r)) -> Definition s r

export
definition : (r : Decl s DeclRelation) -> Definition s r
definition r = case (relEntry r).definition of
  RInsertOnly => BaseInsertOnly
  RMutable g lead => BaseMutable (sibling r DeclLockGroup g) (columnsFrom r lead)

||| The lock group a mutable relation's key leads with.
export
lockGroup : (r : Decl s DeclRelation) -> Lookup (Decl s DeclLockGroup)
lockGroup r = case definition r of
  BaseMutable g _ => Found g
  BaseInsertOnly => Missing

lockGroupEntry : Decl s DeclLockGroup -> LockGroupEntry
lockGroupEntry (MkDecl s DeclLockGroup i) = index i s.lockGroups

||| A lock group's key types, in its order.
export
groupKey : Decl s DeclLockGroup -> NonEmpty ScalarTy
groupKey g = neMap (\(_, t) => t) (lockGroupEntry g).key

export
lockGroupFirstInsert : Decl s DeclLockGroup -> FirstInsert
lockGroupFirstInsert g = (lockGroupEntry g).firstInsert

export
lockGroupLocking : Decl s DeclLockGroup -> Locking
lockGroupLocking g = (lockGroupEntry g).locking

||| Whether the relation's key is first-writer-wins. A first-writer-wins key is refused (not decided yet), so no
||| admitted relation holds one.
export
firstWriterWins : Decl s DeclRelation -> Bool
firstWriterWins _ = False

--------------------------------------------------------------------------------
-- Constraints
--------------------------------------------------------------------------------

constraintEntry : Decl s DeclConstraint -> ConstraintEntry s.header s.relations s.uniques
constraintEntry (MkDecl s DeclConstraint i) = index i s.constraints

||| A child column paired with the parent column it lands on.
public export
record ColumnPair (s : CheckedSchema) (child : Decl s DeclRelation) (parent : Decl s DeclRelation) where
  constructor MkColumnPair
  childColumn : Column s child
  parentColumn : Column s parent

||| A native inclusion dependency (two plain sides of insert-only base relations): its declaration, sides and pairs in
||| the constraint's order (repeats kept), its target among the parent's keys and its enforcement, each decided once.
export
record ResolvedInclusion (s : CheckedSchema) where
  constructor MkResolvedInclusion
  path : Decl s DeclConstraint
  child : Decl s DeclRelation
  parent : Decl s DeclRelation
  rawPairs : NonEmpty (Fin (Arity (relEntry child).heading), Fin (Arity (relEntry parent).heading))
  target : TargetKey (neToList (relEntry parent).primary) (keyeds (relEntry parent)) (parentSlots rawPairs)
  enforcement : RawEnforcement (neToList (relEntry parent).primary) (relUniques parent) (parentSlots rawPairs)

||| A set-wise inclusion dependency, at check level its checked parts only (its obligation is N-SETWISE's Containment,
||| decided in buildLogical): its declaration, its two relations and its column pairs.
export
record SetWiseInclusion (s : CheckedSchema) where
  constructor MkSetWiseInclusion
  swPath : Decl s DeclConstraint
  swChild : Decl s DeclRelation
  swParent : Decl s DeclRelation
  swPairs : NonEmpty (Fin (Arity (relEntry swChild).heading), Fin (Arity (relEntry swParent).heading))

||| An inclusion dependency: native or set-wise.
public export
data CheckedInclusion : CheckedSchema -> Type where
  NativeInclusion : ResolvedInclusion s -> CheckedInclusion s
  SetWise : SetWiseInclusion s -> CheckedInclusion s

pairsOf : (c : Decl s DeclRelation) -> (p : Decl s DeclRelation)
       -> NonEmpty (Fin (Arity (relEntry c).heading), Fin (Arity (relEntry p).heading)) -> NonEmpty (ColumnPair s c p)
pairsOf c p = neMap (\(a, b) => MkColumnPair (MkColumn c a) (MkColumn p b))

export
nativePath : ResolvedInclusion s -> Decl s DeclConstraint
nativePath i = i.path

export
nativeChild : ResolvedInclusion s -> Decl s DeclRelation
nativeChild i = i.child

export
nativeParent : ResolvedInclusion s -> Decl s DeclRelation
nativeParent i = i.parent

export
nativePairs : (i : ResolvedInclusion s) -> NonEmpty (ColumnPair s (nativeChild i) (nativeParent i))
nativePairs i = pairsOf i.child i.parent i.rawPairs

||| The index a native reference lands on: the parent's primary key's, or one of its UNIQUEs (Keys.nativeIndexOf,
||| whose evidence the catalogue holds).
public export
data NativeIndexOf : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  OnPrimaryIndex : NativeIndexOf s p
  OnUniqueIndex : UniqueEntry (Column s p) (Decl s DeclConstraint) -> NativeIndexOf s p

||| When an inclusion dependency is enforced: by a native FOREIGN KEY at each statement on its witnessed index, or by
||| a probe at commit (FK option 1).
public export
data Enforcement : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  Immediate : NativeIndexOf s p -> Enforcement s p
  AtCommit : Enforcement s p

uniqueOf : (p : Decl s DeclRelation) -> UniqueEntry (Fin (Arity (relEntry p).heading)) (Fin s.header.counts.nConstraints)
        -> UniqueEntry (Column s p) (Decl s DeclConstraint)
uniqueOf p u = MkUniqueEntry (columnsFrom p u.columns) (neMap source u.sources)
  where
    source : UniqueSource (Fin s.header.counts.nConstraints) -> UniqueSource (Decl s DeclConstraint)
    source (DeclaredUnique d) = DeclaredUnique (sibling p DeclConstraint d)
    source (ReferencedUnique d) = ReferencedUnique (sibling p DeclConstraint d)

||| The UNIQUE constraints the relation's indexes hold beside its primary key, each named by its first source.
export
relationUniques : (r : Decl s DeclRelation) -> List (UniqueEntry (Column s r) (Decl s DeclConstraint))
relationUniques r = map (uniqueOf r) (relUniques r)

||| A native inclusion's enforcement.
export
nativeEnforcement : (i : ResolvedInclusion s) -> Enforcement s (nativeParent i)
nativeEnforcement i = case i.enforcement of
  RAtCommit => AtCommit
  RImmediate (ViaPrimary _) => Immediate OnPrimaryIndex
  RImmediate (ViaUnique u _ _) => Immediate (OnUniqueIndex (uniqueOf i.parent u))

||| What a native inclusion's target is among its parent's keys (Keys.targetKeyOf, decided once at the check).
public export
data TargetView : (s : CheckedSchema) -> Type where
  TargetPrimary : TargetView s
  TargetDeclared : Decl s DeclConstraint -> TargetView s
  TargetHoldsPrimary : TargetView s
  TargetHoldsDeclared : Decl s DeclConstraint -> TargetView s
  TargetNoKey : TargetView s

export
nativeTarget : ResolvedInclusion s -> TargetView s
nativeTarget i = case i.target of
  OntoPrimary _ => TargetPrimary
  OntoDeclared k _ _ => TargetDeclared (sibling i.path DeclConstraint k.decl)
  HoldsPrimary _ => TargetHoldsPrimary
  HoldsDeclared k _ _ => TargetHoldsDeclared (sibling i.path DeclConstraint k.decl)
  NoKey => TargetNoKey

export
setWisePath : SetWiseInclusion s -> Decl s DeclConstraint
setWisePath i = i.swPath

export
setWiseChild : SetWiseInclusion s -> Decl s DeclRelation
setWiseChild i = i.swChild

export
setWiseParent : SetWiseInclusion s -> Decl s DeclRelation
setWiseParent i = i.swParent

export
setWisePairs : (i : SetWiseInclusion s) -> NonEmpty (ColumnPair s (setWiseChild i) (setWiseParent i))
setWisePairs i = pairsOf i.swChild i.swParent i.swPairs

inclusionOf : (s : CheckedSchema) -> Fin s.header.counts.nConstraints -> RawInclusion s.header s.relations s.uniques -> CheckedInclusion s
inclusionOf s k (RNative c p pairs t e) = NativeInclusion (MkResolvedInclusion (MkDecl s DeclConstraint k) (MkDecl s DeclRelation c) (MkDecl s DeclRelation p) pairs t e)
inclusionOf s k (RSetWise c p pairs) = SetWise (MkSetWiseInclusion (MkDecl s DeclConstraint k) (MkDecl s DeclRelation c) (MkDecl s DeclRelation p) pairs)

||| What a constraint is, with the checked value it was minted as.
public export
data ConstraintRole : CheckedSchema -> Type where
  KeyOf : (r : Decl s DeclRelation) -> KeyEntry s r -> ConstraintRole s
  InclusionOf : (child : Decl s DeclRelation) -> CheckedInclusion s -> ConstraintRole s

export
constraintRole : Decl s DeclConstraint -> ConstraintRole s
constraintRole d@(MkDecl s DeclConstraint i) = case (index i s.constraints).role of
  RKey r k => KeyOf (MkDecl s DeclRelation r) (declaredEntry (MkDecl s DeclRelation r) (atSlot (index r s.relations).declared k))
  RInclusion inc@(RNative c _ _ _ _) => InclusionOf (MkDecl s DeclRelation c) (inclusionOf s i inc)
  RInclusion inc@(RSetWise c _ _) => InclusionOf (MkDecl s DeclRelation c) (inclusionOf s i inc)

||| A constraint's disclosure (whether its violation is disclosed to the writer).
export
constraintDisclosure : Decl s DeclConstraint -> Disclosure
constraintDisclosure d = (constraintEntry d).disclosure

-- Every inclusion dependency, with its child's and parent's slots.
allInclusions : (s : CheckedSchema) -> List (Fin s.header.counts.nRelations, Fin s.header.counts.nRelations, CheckedInclusion s)
allInclusions s = concatMap one (toList (zip (allSlots s.header.counts.nConstraints) s.constraints))
  where
    allSlots : (m : Nat) -> Vect m (Fin m)
    allSlots Z = []
    allSlots (S m) = FZ :: map FS (allSlots m)

    one : (Fin s.header.counts.nConstraints, ConstraintEntry s.header s.relations s.uniques)
       -> List (Fin s.header.counts.nRelations, Fin s.header.counts.nRelations, CheckedInclusion s)
    one (k, e) = case e.role of
      RInclusion inc@(RNative c p _ _ _) => [(c, p, inclusionOf s k inc)]
      RInclusion inc@(RSetWise c p _) => [(c, p, inclusionOf s k inc)]
      RKey _ _ => []

||| Inclusion dependencies out of the relation (it is the child), in declaration order.
export
inclusionsOut : Decl s DeclRelation -> List (CheckedInclusion s)
inclusionsOut r@(MkDecl s _ _) = map (\(_, _, i) => i) (filter (\(c, _, _) => c == declSlot r) (allInclusions s))

||| Inclusion dependencies into the relation (it is the parent), in declaration order.
export
inclusionsIn : Decl s DeclRelation -> List (CheckedInclusion s)
inclusionsIn r@(MkDecl s _ _) = map (\(_, _, i) => i) (filter (\(_, p, _) => p == declSlot r) (allInclusions s))

--------------------------------------------------------------------------------
-- Types
--------------------------------------------------------------------------------

||| Whether a refinement's `=` is value identity (its base's; floats are not).
export
refinementIdentity : Decl s DeclRefinement -> Bool
refinementIdentity r = (refinementEntry r).identity

export
refinementText : Decl s DeclRefinement -> Lookup CheckedText
refinementText r = (refinementEntry r).text

enumEntry : Decl s DeclEnumeration -> EnumEntry
enumEntry (MkDecl s DeclEnumeration i) = index i s.enumerations

export
enumOrdered : Decl s DeclEnumeration -> OrderState
enumOrdered e = (enumEntry e).order

export
enumLabels : Decl s DeclEnumeration -> NonEmpty String
enumLabels e = (enumEntry e).labels

export
sumArms : Decl s DeclSum -> NonEmpty (String, List (String, ScalarTy))
sumArms (MkDecl s DeclSum i) = index i s.sums

export
claimFields : Decl s DeclClaims -> NonEmpty (String, ScalarTy)
claimFields (MkDecl s DeclClaims i) = index i s.claims

--------------------------------------------------------------------------------
-- Principals and logins
--------------------------------------------------------------------------------

principalEntry : Decl s DeclPrincipal -> PrincipalEntry s.header.counts
principalEntry (MkDecl s DeclPrincipal i) = index i s.principals

||| What a principal reads: a query, or a relation directly.
public export
data ReadTarget : CheckedSchema -> Type where
  ReadsQuery : Decl s DeclQuery -> ReadTarget s
  ReadsRelation : Decl s DeclRelation -> ReadTarget s

export
principalClaims : Decl s DeclPrincipal -> List (Decl s DeclClaims)
principalClaims p = map (sibling p DeclClaims) (principalEntry p).claims

export
principalReads : Decl s DeclPrincipal -> List (ReadTarget s)
principalReads p = map read (principalEntry p).reads
  where
    read : RawRead s.header.counts -> ReadTarget s
    read (RReadsQuery q) = ReadsQuery (sibling p DeclQuery q)
    read (RReadsRelation r) = ReadsRelation (sibling p DeclRelation r)

export
principalUpdates : Decl s DeclPrincipal -> List (Decl s DeclUpdateProgram)
principalUpdates p = map (sibling p DeclUpdateProgram) (principalEntry p).updates

export
loginPrincipals : Decl s DeclLoginRole -> NonEmpty (Decl s DeclPrincipal)
loginPrincipals (MkDecl s DeclLoginRole i) = neMap (MkDecl s DeclPrincipal) (index i s.logins)

--------------------------------------------------------------------------------
-- The admission token: the raw nodes the later check stages read, once
--------------------------------------------------------------------------------

||| The right to read the description's raw nodes, handed by checkSchema to the admission stages checkInstallation
||| runs (Check.Program, Check.Access); checkInstallation drops it before it seals the installation, so no stage after
||| the sealed installation reaches a node. The nodes live in the token, never in the catalogue.
export
record Admission (s : CheckedSchema) where
  constructor MkAdmission
  queryNodes : Vect s.header.counts.nQueries (JsonPath, QueryDesc)
  updateNodes : Vect s.header.counts.nUpdates (JsonPath, UpdateProgramDesc)
  endpointNodes : Vect s.header.counts.nEndpoints (JsonPath, EndpointDesc)
  functionNodes : Vect s.header.counts.nFunctions (JsonPath, FnDesc)
  policies : List (JsonPath, PolicyDesc)

export
queryNode : Admission s -> Decl s DeclQuery -> (JsonPath, QueryDesc)
queryNode a (MkDecl _ DeclQuery i) = index i a.queryNodes

export
updateNode : Admission s -> Decl s DeclUpdateProgram -> (JsonPath, UpdateProgramDesc)
updateNode a (MkDecl _ DeclUpdateProgram i) = index i a.updateNodes

export
endpointNode : Admission s -> Decl s DeclEndpoint -> (JsonPath, EndpointDesc)
endpointNode a (MkDecl _ DeclEndpoint i) = index i a.endpointNodes

export
functionNode : Admission s -> Decl s DeclFunction -> (JsonPath, FnDesc)
functionNode a (MkDecl _ DeclFunction i) = index i a.functionNodes

export
policyNodes : Admission s -> List (JsonPath, PolicyDesc)
policyNodes a = a.policies

--------------------------------------------------------------------------------
-- The check, pass 1: every declaration's slot
--------------------------------------------------------------------------------

-- The namespace decides uniqueness; the kind and slot distinguish a relation from a query sharing it.
record Declared where
  constructor MkDeclared
  dKind : DeclKind
  dLayer : SchemaName
  dPath : JsonPath
  dSlot : Nat

Declarations : Type
Declarations = TotalMap (Namespace, String) Declared

lookupKind : DeclKind -> String -> Declarations -> Lookup Declared
lookupKind k n ds = case lookupMap (declNamespace k, n) ds of
  Found d => if d.dKind == k then Found d else Missing
  Missing => Missing

-- The index so far, the slots each kind has taken, and the refusals in order (the first declaration is kept, so every
-- later collision cites the same layer).
record Indexing where
  constructor MkIndexing
  declared : Declarations
  taken : TotalMap DeclKind Nat
  refusals : List Refusal

declare : SchemaName -> DeclKind -> Name -> JsonPath -> Indexing -> Indexing
declare sc k n p st =
  let key = (declNamespace k, n.text)
      slot = case lookupMap k st.taken of { Found m => m; Missing => 0 }
      taken' = insertMap k (S slot) st.taken
  in case lookupMap key st.declared of
       Missing => MkIndexing (insertMap key (MkDeclared k sc p slot) st.declared) taken' st.refusals
       Found d => MkIndexing st.declared taken' (refuseAt p (DeclaredTwice k (MkQualName sc n.text) d.dLayer) :: st.refusals)

endpointName : EndpointDesc -> Name
endpointName (EndpointHttp n _ _ _) = n
endpointName (EndpointMcp n _ _ _ _ _ _ _) = n

-- A policy is identified by its principal, relation and rule; it has no name and no slot.
declareLayer : Indexing -> (Nat, SchemaDesc) -> Indexing
declareLayer initial (i, s) =
  let sc = MkSchemaName s.name.text
      here = layerPath i
      members : DeclKind -> String -> List a -> (a -> Name) -> Indexing -> Indexing
      members k field xs getName = go 0 xs
        where
          go : Nat -> List a -> Indexing -> Indexing
          go _ [] state = state
          go j (x :: rest) state = go (S j) rest (declare sc k (getName x) (here ++ [AtKey field, AtIndex j]) state)
  in foldl (\state, add => add state) (declare sc DeclSchema s.name here initial) $ the (List (Indexing -> Indexing))
       [ members DeclRefinement "refinements" s.refinements (.name)
       , members DeclEnumeration "enumerations" s.enumerations (.name)
       , members DeclSum "sums" s.sums (.name)
       , members DeclRelation "relations" s.relations (.name)
       , members DeclConstraint "constraints" s.constraints (.name)
       , members DeclLockGroup "lockGroups" s.lockGroups (.name)
       , members DeclFunction "functions" s.functions (.name)
       , members DeclClaims "claims" s.claims (.name)
       , members DeclQuery "queries" s.queries (.name)
       , members DeclUpdateProgram "updatePrograms" s.updatePrograms (.name)
       , members DeclPrincipal "principals" s.principals (.name)
       , members DeclLoginRole "loginRoles" s.loginRoles (.name)
       , members DeclEndpoint "endpoints" s.endpoints endpointName
       , members DeclFlow "flows" s.flows (.name) ]

-- A kind's declarations across layers, in slot order, each with its layer and path.
record Layered a where
  constructor MkLayered
  lLayer : SchemaName
  lPath : JsonPath
  lDesc : a

layered : String -> (SchemaDesc -> List a) -> List (Nat, SchemaDesc) -> List (Layered a)
layered field f layers =
  concatMap (\(i, s) => map (\(j, x) => MkLayered (MkSchemaName s.name.text) (layerPath i ++ [AtKey field, AtIndex j]) x)
                            (indexed (f s))) layers

--------------------------------------------------------------------------------
-- Names: the one naming rule, and every name derived from a declared one within PostgreSQL's 63 bytes
--------------------------------------------------------------------------------

userNameAt : JsonPath -> String -> List Refusal
userNameAt p n = case userName n of
  IsUserName _ => []
  NotUserName _ (NameTooManyBytes _) => [refuseAt p (NameTooLong n)]
  NotUserName _ f => [refuseAt p (NotAUserName n f)]

asUser : String -> Lookup UserName
asUser n = case userName n of { IsUserName u => Found u; NotUserName _ _ => Missing }

nameRuleAt : JsonPath -> String -> List Refusal
nameRuleAt p n = case nameRule n of
  FollowsNameRule => []
  BreaksNameRule f => [refuseAt p (NotAUserName n f)]

derivedAt : JsonPath -> String -> List Obj -> List Refusal
derivedAt p n = concatMap (\o => let t = identText (spell o) in
                  if utf8Length t > cast pgMaxIdentifierBytes then [refuseAt p (DerivedNameTooLong n t)] else [])

nameRefusals : SemanticDesc -> List (Nat, SchemaDesc) -> List Refusal
nameRefusals d layers =
  let root = asUser d.root.text in
  (case root of
     Found r => derivedAt [AtKey "root"] d.root.text [InternalsSchema r, MaintainerRole r, PolicyReaderRole r, InternalsRole r]
     Missing => [])
  ++ concatMap (\(i, s) => layerNames root i s) layers
  where
    attributeNames : JsonPath -> Lookup UserName -> List (Nat, Name) -> List Refusal
    attributeNames at t as = concatMap (\(j, a) =>
      let p = at ++ [AtIndex j] in
      userNameAt p a.text
      ++ (case (t, asUser a.text) of
            (Found tu, Found au) => derivedAt p a.text [TableConstraint tu (NotNullOf au)]
            _ => [])) as

    layerNames : Lookup UserName -> Nat -> SchemaDesc -> List Refusal
    layerNames root i s =
      let lp = layerPath i
          at : String -> Nat -> JsonPath
          at member j = lp ++ [AtKey member, AtIndex j]
          held : String -> List (Nat, Name) -> List Refusal
          held member xs = concatMap (\(j, n) => userNameAt (at member j) n.text) xs
          spelledByContent : String -> List (Nat, Name) -> List Refusal
          spelledByContent member xs = concatMap (\(j, n) => nameRuleAt (at member j) n.text) xs
      in userNameAt lp s.name.text
         ++ held "refinements" (map (\(j, x) => (j, x.name)) (indexed s.refinements))
         ++ held "enumerations" (map (\(j, x) => (j, x.name)) (indexed s.enumerations))
         ++ held "sums" (map (\(j, x) => (j, x.name)) (indexed s.sums))
         ++ concatMap (\(j, r) =>
              let p = at "relations" j
                  t = asUser r.name.text
              in userNameAt p r.name.text
                 ++ (case t of { Found tu => derivedAt p r.name.text [Derived PrimaryKeyName (OnUser tu [])]; Missing => [] })
                 ++ (case r.definition of
                       DefinitionBase _ attrs =>
                         attributeNames (p ++ [AtKey "definition", AtKey "attributes"]) t (indexed (map (\a => a.name) (neToList attrs)))
                       DefinitionDerived hd _ =>
                         attributeNames (p ++ [AtKey "definition", AtKey "heading"]) t (indexed (map (\a => a.name) (neToList hd)))))
              (indexed s.relations)
         ++ concatMap (\(j, c) =>
              let p = at "constraints" j
                  k = asUser c.name.text
              in userNameAt p c.name.text
                 ++ (case (c.rule, k) of
                       (RuleKey side, Found ku) => case asUser side.relation.text of
                         Found tu => derivedAt p c.name.text [Derived UniqueName (OnUser tu [ku])]
                         Missing => []
                       _ => []))
              (indexed s.constraints)
         ++ concatMap (\(j, g) => userNameAt (at "lockGroups" j) g.name.text
              ++ concatMap (\(k, a) => userNameAt (at "lockGroups" j ++ [AtKey "key", AtIndex k]) a.name.text) (neIndexed g.key))
              (indexed s.lockGroups)
         ++ held "functions" (map (\(j, x) => (j, x.name)) (indexed s.functions))
         ++ concatMap (\(j, c) => userNameAt (at "claims" j) c.name.text
              ++ concatMap (\(k, a) => userNameAt (at "claims" j ++ [AtKey "attributes", AtIndex k]) a.name.text) (neIndexed c.attributes))
              (indexed s.claims)
         ++ concatMap (\(j, x) => let p = at "principals" j in
              userNameAt p x.name.text
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt p x.name.text [ReadRole r u, WriterRole r u]
                    _ => []))
              (indexed s.principals)
         ++ concatMap (\(j, x) => let p = at "loginRoles" j in
              userNameAt p x.name.text
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt p x.name.text [LoginRole r u]
                    _ => []))
              (indexed s.loginRoles)
         ++ spelledByContent "queries" (map (\(j, x) => (j, x.name)) (indexed s.queries))
         ++ spelledByContent "updatePrograms" (map (\(j, x) => (j, x.name)) (indexed s.updatePrograms))

--------------------------------------------------------------------------------
-- Types: references resolved, patterns checked once
--------------------------------------------------------------------------------

-- The declarations a type resolves against.
record TypeScope where
  constructor MkTypeScope
  declared : Declarations
  refinements : List RefinementDesc
  enumerations : List (Layered EnumerationDesc)

refusalsOf : Outcome a -> List Refusal
refusalsOf (Refused (MkNonEmpty r rs)) = r :: rs
refusalsOf _ = []

refuseOutcome : List Refusal -> Outcome a -> Outcome a
refuseOutcome [] o = o
refuseOutcome (r :: rs) o = case o of
  Internal e => Internal e
  Refused q => Refused (MkNonEmpty r rs <+> q)
  Done _ => Refused (MkNonEmpty r rs)

kindTy : ScalarKind -> ScalarTy
kindTy ScalarBool = TyBool
kindTy ScalarInt2 = TyInt2
kindTy ScalarInt4 = TyInt4
kindTy ScalarInt8 = TyInt8
kindTy ScalarNatural = TyNatural
kindTy ScalarFloat4 = TyFloat4
kindTy ScalarFloat8 = TyFloat8
kindTy ScalarMoney = TyMoney
kindTy ScalarDate = TyDate
kindTy ScalarTimestamp = TyTimestamp
kindTy ScalarUuid = TyUuid
kindTy ScalarSha256 = TySha256
kindTy ScalarInet = TyInet
kindTy ScalarCidr = TyCidr

-- A text's or byte string's bound, a refinement type by its base's description.
boundOfDesc : TypeDesc -> ByteBound
boundOfDesc (TypeText _ (BytesAtMost n)) = AtMostBytes (cast n.value)
boundOfDesc (TypeText pats BytesUnbounded) = case patternsBound pats of
  PatternsAtMost m => AtMostBytes m
  _ => NoByteBound
boundOfDesc (TypeBytea (BytesAtMost n) _) = AtMostBytes (cast n.value)
boundOfDesc _ = NoByteBound

-- A text's patterns, each checked once (parsed, fitted to a write's compile limits, printed), refused at its node.
checkedPatterns : JsonPath -> List PatternDesc -> Outcome (List CheckedPattern)
checkedPatterns p pats = outcomes (map one (indexed pats))
  where
    one : (Nat, PatternDesc) -> Outcome CheckedPattern
    one (j, pat) =
      let at = p ++ [AtKey "patterns", AtIndex j] in
      andThen (checkPattern pat) (\v => case v of
        PatternAdmitted c => Done c
        PatternMalformed f => Refused (MkNonEmpty (refuseAt at (PatternRefused pat.source f)) [])
        PatternTooDeep d => Refused (MkNonEmpty (refuseAt at (PatternTooCostly pat.source (PastStackFloor d pgAreMaxDepth.bound))) [])
        PatternTooCostly n => Refused (MkNonEmpty (refuseAt at (PatternTooCostly pat.source (PastCompileBudget n pgAreCompileBudgetNs))) []))

-- A resolved type: its scalar type, its byte bound and its own text facts.
record Typed where
  constructor MkTyped
  ty : ScalarTy
  bytes : ByteBound
  text : Lookup CheckedText

plainTyped : ScalarTy -> Typed
plainTyped t = MkTyped t NoByteBound Missing

-- A declared type by its reference, refused at `p` when no declaration of the kind has the name.
known : TypeScope -> JsonPath -> DeclKind -> Name -> Outcome Declared
known sc p k n = case lookupKind k n.text sc.declared of
  Found d => Done d
  Missing => Refused (MkNonEmpty (refuseAt p (UnknownDeclaration k n.text NoNearest)) [])

typeOf : TypeScope -> JsonPath -> TypeDesc -> Outcome Typed
typeOf _ _ (TypeScalar k) = Done (plainTyped (kindTy k))
typeOf _ _ (TypeNumeric PrecisionAny) = Done (plainTyped (TyNumeric NumericAny))
typeOf _ _ (TypeNumeric PrecisionIntegral) = Done (plainTyped (TyNumeric NumericIntegral))
typeOf _ _ (TypeNumeric (PrecisionFixed pr sc)) =
  Done (plainTyped (TyNumeric (NumericFixed (fromInteger (cast pr.value)) (fromInteger (cast sc.value)))))
typeOf _ p t@(TypeText pats _) =
  mapOutcome (\cs => let b = boundOfDesc t in MkTyped TyText b (Found (MkCheckedText cs b))) (checkedPatterns p pats)
typeOf sc p (TypeRange e) = mapOutcome (\x => plainTyped (TyRange x.ty)) (typeOf sc (p ++ [AtKey "endpoint"]) e)
typeOf _ _ (TypeVector d) = Done (plainTyped (TyVector (fromInteger (cast d.value))))
typeOf _ _ t@(TypeBytea _ _) = Done (MkTyped TyBytea (boundOfDesc t) Missing)
typeOf _ _ (TypeSearch c) = Done (plainTyped (TySearch c))
typeOf sc p (TypeRefinement n) =
  mapOutcome (\d => MkTyped (TyRefinement (MkQualName d.dLayer n.text))
                            (case refinementNamed n.text sc.refinements of { Found r => boundOfDesc r.base; Missing => NoByteBound })
                            Missing)
             (known sc p DeclRefinement n)
typeOf sc p (TypeSum n) =
  refuseOutcome (refusalsOf (known sc p DeclSum n) ++ [refuseAt p (NotImplemented "a sum-typed value")]) (Done (plainTyped TyBool))
typeOf sc p (TypeEnum n _) =
  mapOutcome (\d => plainTyped (TyEnum (MkQualName d.dLayer n.text) (orderOf d))) (known sc p DeclEnumeration n)
  where
    orderOf : Declared -> OrderState
    orderOf d = case indexList d.dSlot sc.enumerations of
      Found e => case e.lDesc.values of { ValuesOrdered _ => Ordered; ValuesUnordered _ => Unordered }
      Missing => Unordered
typeOf sc p (TypeSet n) = mapOutcome (\d => plainTyped (TySet (MkQualName d.dLayer n.text))) (known sc p DeclEnumeration n)

--------------------------------------------------------------------------------
-- Equality as identity, types compared (a refinement type by its base)
--------------------------------------------------------------------------------

-- A scalar whose `=` is value identity: not a float, whose `=` holds -0 equal to 0 and so loses a value grizzle keeps.
scalarIdentity : ScalarKind -> Bool
scalarIdentity ScalarFloat4 = False
scalarIdentity ScalarFloat8 = False
scalarIdentity _ = True

-- Whether a type's `=` is its btree equality and value identity, a refinement type by its base.
baseIdentity : TypeDesc -> Bool
baseIdentity (TypeScalar k) = scalarIdentity k
baseIdentity (TypeNumeric _) = True
baseIdentity (TypeText _ _) = True
baseIdentity (TypeEnum _ _) = True
baseIdentity (TypeRefinement _) = False
baseIdentity (TypeRange _) = False
baseIdentity (TypeVector _) = False
baseIdentity (TypeBytea _ _) = True
baseIdentity (TypeSearch _) = False
baseIdentity (TypeSum _) = False
baseIdentity (TypeSet _) = False

mutual
  typeEq : TypeDesc -> TypeDesc -> Bool
  typeEq (TypeScalar a) (TypeScalar b) = scalarKindText a == scalarKindText b
  typeEq (TypeNumeric PrecisionAny) (TypeNumeric PrecisionAny) = True
  typeEq (TypeNumeric PrecisionIntegral) (TypeNumeric PrecisionIntegral) = True
  typeEq (TypeNumeric (PrecisionFixed p s)) (TypeNumeric (PrecisionFixed q t)) = andB (p == q) (s == t)
  typeEq (TypeText ps a) (TypeText qs b) = andB (patternsEq ps qs) (boundEq a b)
  typeEq (TypeRange a) (TypeRange b) = typeEq a b
  typeEq (TypeVector a) (TypeVector b) = a == b
  typeEq (TypeBytea a ContentOpaque) (TypeBytea b ContentOpaque) = boundEq a b
  typeEq (TypeBytea a ContentUtf8) (TypeBytea b ContentUtf8) = boundEq a b
  typeEq (TypeSearch a) (TypeSearch b) = searchConfigText a == searchConfigText b
  typeEq (TypeRefinement a) (TypeRefinement b) = a == b
  typeEq (TypeSum a) (TypeSum b) = a == b
  typeEq (TypeSet a) (TypeSet b) = a == b
  typeEq (TypeEnum a SubsetEvery) (TypeEnum b SubsetEvery) = a == b
  typeEq (TypeEnum a (SubsetSome xs)) (TypeEnum b (SubsetSome ys)) =
    andB (a == b) (map (.text) (neToList xs) == map (.text) (neToList ys))
  typeEq _ _ = False

  patternsEq : List PatternDesc -> List PatternDesc -> Bool
  patternsEq [] [] = True
  patternsEq (x :: xs) (y :: ys) =
    andB (x.source == y.source) (andB (patternFlagTexts x.flags == patternFlagTexts y.flags) (patternsEq xs ys))
  patternsEq _ _ = False

  boundEq : ByteBoundDesc -> ByteBoundDesc -> Bool
  boundEq BytesUnbounded BytesUnbounded = True
  boundEq (BytesAtMost a) (BytesAtMost b) = a == b
  boundEq _ _ = False

-- A refinement type's base, any other type itself.
unrefined : List RefinementDesc -> TypeDesc -> TypeDesc
unrefined rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => r.base
  Missing => TypeRefinement n
unrefined _ t = t

-- A text's patterns as IR with a superset of its byte bound (n bytes are at most n code points), or Missing when a
-- pattern is refused. No pattern and no bound: the search language of every text, Eps's.
leftLanguage : List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
leftLanguage pats bound = case parsedPatterns pats of
  Missing => Missing
  Found ps =>
    let byteBound = case bound of
          BytesAtMost n => [seqOf [Bol, repeatOf (Chars textUniverse) 0 (UpTo (countOf n.value)), Eol]]
          BytesUnbounded => case patternsBound pats of
            PatternsAtMost m => [seqOf [Bol, repeatOf (Chars textUniverse) 0 (UpTo (countOf (cast m))), Eol]]
            _ => []
    in Found (case ps ++ byteBound of { [] => [Eps]; xs => xs })

-- Whether every value of the first type is a value of the second: equal types; an enumeration's subset inside its
-- superset; a text whose language (its patterns and byte bound) lies inside the other's.
typeWithin : List RefinementDesc -> TypeDesc -> TypeDesc -> Bool
typeWithin rs f t =
  if typeEq f t then True
  else case (unrefined rs f, unrefined rs t) of
    (TypeEnum a sa, TypeEnum b sb) => andB (a.text == b.text) (subsetWithin sa sb)
    (TypeText fps fb, TypeText tps tb) => case leftLanguage fps fb of
      Missing => False
      Found ls => andB (boundWithin fps fb tb) (all (\q => case parseRegex q.flags q.source of
                                                       ParsedRegex r => case intersectionWithin ls r of { Included => True; _ => False }
                                                       RefusedPattern _ => False) tps)
    (f', t') => typeEq f' t'
  where
    subsetWithin : EnumSubsetDesc -> EnumSubsetDesc -> Bool
    subsetWithin _ SubsetEvery = True
    subsetWithin (SubsetSome xs) (SubsetSome ys) = all (\x => elem x.text (map (.text) (neToList ys))) (neToList xs)
    subsetWithin SubsetEvery (SubsetSome _) = False

    boundWithin : List PatternDesc -> ByteBoundDesc -> ByteBoundDesc -> Bool
    boundWithin _ _ BytesUnbounded = True
    boundWithin _ (BytesAtMost n) (BytesAtMost m) = n.value <= m.value
    boundWithin pats BytesUnbounded (BytesAtMost m) = case patternsBound pats of
      PatternsAtMost k => cast k <= m.value
      _ => False

--------------------------------------------------------------------------------
-- The check, pass 2: relations
--------------------------------------------------------------------------------

-- What a relation's check decides beyond its declared keys: its heading over its slots, each column's entry, its
-- primary key and its definition.
record RelDraft (h : Header) where
  constructor MkRelDraft
  heading : Heading
  stored : Heading
  cols : Cols h (Arity heading) (attributes heading)
  inhabited : NonEmpty (Fin (Arity heading))
  primary : NonEmpty (Fin (Arity heading))
  definition : RawDefinition h.counts (Arity heading)

-- What the relation check reads: the header, the type scope and the lock groups.
record Ctx (h : Header) where
  constructor MkCtx
  scope : TypeScope
  lockGroups : List (Layered LockGroupDesc)

attributeRefusals : QualName -> JsonPath -> List BaseAttributeDesc -> List Refusal
attributeRefusals rel p attrs =
  concatMap (\(j, a) => if length (filter (\b => b.name.text == a.name.text) attrs) > 1
               then [refuseAt (p ++ [AtKey "definition", AtKey "attributes", AtIndex j]) (DuplicateAttribute rel a.name.text)]
               else []) (indexed attrs)

lockGroupRefusals : List (Layered LockGroupDesc) -> QualName -> JsonPath -> NonEmpty Name -> Name -> List Refusal
lockGroupRefusals groups rel p key g =
  case findFirst (\l => l.lDesc.name.text == g.text) groups of
    Missing => [refuseAt (p ++ [AtKey "definition", AtKey "writeMode", AtKey "lockGroup"])
                         (UnknownDeclaration DeclLockGroup g.text NoNearest)]
    Found l =>
      let lead = map (.name.text) (neToList l.lDesc.key)
          keyed = map (.text) (neToList key)
      in if isPrefixOf lead keyed then [] else [refuseAt (p ++ [AtKey "key"]) (KeyOutsideLockGroup rel g.text)]

-- A stamp's type: int8, or a refinement whose base is int8.
stampDomainDesc : List RefinementDesc -> TypeDesc -> Bool
stampDomainDesc _ (TypeScalar ScalarInt8) = True
stampDomainDesc rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => case r.base of { TypeScalar ScalarInt8 => True; _ => False }
  Missing => False
stampDomainDesc _ _ = False

-- Each attribute's writing refused where its type or construct is not admitted: a transaction time at no timestamp, a
-- stamp outside microseconds, a computed or position attribute (not admitted yet: their typed terms land with the
-- catalogue's payloads).
writingRefusals : List RefinementDesc -> QualName -> JsonPath -> (Nat, BaseAttributeDesc) -> List Refusal
writingRefusals rs rel p (j, a) =
  let at = p ++ [AtKey "definition", AtKey "attributes", AtIndex j] in
  case a.writing of
    WritingCaller => []
    WritingTransactionTime => case a.type of
      TypeScalar ScalarTimestamp => []
      _ => [refuseAt at (TransactionTimeNotTimestamp rel a.name.text)]
    WritingStamp => if stampDomainDesc rs a.type then [] else [refuseAt at (StampNotMicros rel a.name.text)]
    WritingComputed _ => [refuseAt (at ++ [AtKey "writing"]) (NotImplemented "a computed attribute")]
    WritingPosition _ => [refuseAt (at ++ [AtKey "writing"]) (NotImplemented "a position attribute")]

decEqSchema : (a, b : SchemaName) -> Dec (a = b)
decEqSchema (MkSchemaName a) (MkSchemaName b) = case decEq a b of
  Yes Refl => Yes Refl
  No no => No (\Refl => no Refl)

decEqQual : (a, b : QualName) -> Dec (a = b)
decEqQual (MkQualName s a) (MkQualName t b) = case (decEqSchema s t, decEq a b) of
  (Yes Refl, Yes Refl) => Yes Refl
  (No no, _) => No (\Refl => no Refl)
  (_, No no) => No (\Refl => no Refl)

-- Whether a type is int8, with the proof.
isInt8 : (t : ScalarTy) -> Lookup (t = TyInt8)
isInt8 TyInt8 = Found Refl
isInt8 _ = Missing

-- The refinement slot of a qualified name.
refinementSlot : (h : Header) -> (q : QualName) -> Lookup (d : Fin h.counts.nRefinements ** (index d (h.names DeclRefinement)).namedName = q)
refinementSlot h q = go (toList (allSlotsV h.counts.nRefinements))
  where
    allSlotsV : (m : Nat) -> Vect m (Fin m)
    allSlotsV Z = []
    allSlotsV (S m) = FZ :: map FS (allSlotsV m)

    go : List (Fin h.counts.nRefinements) -> Lookup (d : Fin h.counts.nRefinements ** (index d (h.names DeclRefinement)).namedName = q)
    go [] = Missing
    go (d :: ds) = case decEqQual (index d (h.names DeclRefinement)).namedName q of
      Yes prf => Found (d ** prf)
      No _ => go ds

-- A column's role from its writing, at its heading type (the first pass refused every mismatch, so a miss here is the
-- checker's own bug).
roleAt : (h : Header) -> (t : ScalarTy) -> WritingDesc -> Outcome (RawRole h n t)
roleAt _ _ WritingCaller = Done RByCaller
roleAt _ TyTimestamp WritingTransactionTime = Done RAtTransactionTime
roleAt _ _ WritingTransactionTime = ice "a transaction time admitted at a type other than timestamp"
roleAt _ TyInt8 WritingStamp = Done RStampInt8
roleAt h (TyRefinement q) WritingStamp = case refinementSlot h q of
  Found (d ** prf) => case isInt8 (index d h.refinements).base of
    Found base => Done (rewrite sym prf in RStampRefined d base)
    Missing => ice "a stamp admitted over a refinement whose base is not int8"
  Missing => ice "a stamp's refinement has no slot"
roleAt _ _ WritingStamp = ice "a stamp admitted outside microseconds"
roleAt _ _ (WritingComputed _) = ice "a computed attribute admitted before its typed term"
roleAt _ _ (WritingPosition _) = ice "a position attribute admitted before its typed spec"

-- Every element of a list as a column entry list over the heading.
colsOf : (h : Header) -> (n : Nat) -> (as : List Attribute) -> (Attribute -> Outcome (Typed, WritingDesc)) -> Outcome (Cols h n as)
colsOf _ _ [] _ = Done ColsNil
colsOf h n (a :: as) f =
  andThen (f a) (\(ty, w) =>
    andThen (roleAt h (attributeTy a) w) (\role =>
      mapOutcome (ColsCons (MkColEntry ty.bytes ty.text role)) (colsOf h n as f)))

-- A name's slot in a heading.
slotOf : (hd : Heading) -> String -> Outcome (Fin (Arity hd))
slotOf hd n = case slotWhere (\a => attributeName a == n) (attributes hd) of
  Found j => Done j
  Missing => ice ("no attribute " ++ n ++ " in the heading of " ++ hd.relation.name)

slotsOfNames : (hd : Heading) -> NonEmpty String -> Outcome (NonEmpty (Fin (Arity hd)))
slotsOfNames hd (MkNonEmpty x xs) = andThen (slotOf hd x) (\j => mapOutcome (MkNonEmpty j) (outcomes (map (slotOf hd) xs)))

finOf : (m : Nat) -> Nat -> Outcome (Fin m)
finOf m i = case natToFin i m of
  Just f => Done f
  Nothing => ice ("slot " ++ show i ++ " past its kind's " ++ show m)

headingFrom : QualName -> List Attribute -> Outcome Heading
headingFrom q as = case mkHeading q as of
  HeadingOk hd => Done hd
  AttributeTwice n => ice ("attribute " ++ n ++ " twice in " ++ q.name ++ " after the duplicate check")

-- A relation checked: its refusals in order, else its draft.
checkRelation : (h : Header) -> Ctx h -> Layered RelationDesc -> Outcome (RelDraft h)
checkRelation h cx (MkLayered layer p r) =
  let rel = MkQualName layer r.name.text
      rs = cx.scope.refinements in
  case r.definition of
    DefinitionDerived hd body => case checkDerived rel r (p ++ [AtKey "definition"]) hd body of
      Declined e => Refused e
      Accepted _ => ice "a derived relation admitted before its checked body"
    DefinitionBase mode attrs =>
      let as = neToList attrs
          typed = map (\(j, a) => typeOf cx.scope (p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "type"]) a.type) (indexed as)
          key = keyCheck rs rel (p ++ [AtKey "key"])
                  (neMap (\k => (k.text, case findFirst (\a => a.name.text == k.text) as of
                                           Found a => Found a.type
                                           Missing => Missing)) r.key)
          refusals = attributeRefusals rel p as
                     ++ concatMap refusalsOf typed
                     ++ key.refusals
                     ++ concatMap (writingRefusals rs rel p) (indexed as)
                     ++ (case mode of
                           WriteInsertOnly => []
                           WriteMutable g => lockGroupRefusals cx.lockGroups rel p r.key g)
      in case refusals of
           (x :: xs) => Refused (MkNonEmpty x xs)
           [] => andThen (outcomes typed) (\tys =>
             let pairs = zip as tys in
             andThen (headingFrom rel (map (\(a, t) => MkAttribute a.name.text t.ty) pairs)) (\hd =>
             andThen (colsOf h (Arity hd) (attributes hd) (\at => case findFirst (\(a, _) => a.name.text == attributeName at) pairs of
                        Found (a, t) => Done (t, a.writing)
                        Missing => ice ("no attribute " ++ attributeName at ++ " of " ++ rel.name))) (\cols =>
             andThen (case slotsOf (attributes hd) of
                        (x :: xs) => Done (MkNonEmpty x xs)
                        [] => ice ("relation " ++ rel.name ++ " of no attribute")) (\inhabited =>
             andThen (slotsOfNames hd (neMap (.text) r.key)) (\primary =>
             mapOutcome (MkRelDraft hd hd cols inhabited primary) (definitionOf hd primary mode))))))
  where
    definitionOf : (hd : Heading) -> NonEmpty (Fin (Arity hd)) -> WriteModeDesc -> Outcome (RawDefinition h.counts (Arity hd))
    definitionOf _ _ WriteInsertOnly = Done RInsertOnly
    definitionOf hd primary (WriteMutable g) = case lookupKind DeclLockGroup g.text cx.scope.declared of
      Missing => ice ("lock group " ++ g.text ++ " has no slot")
      Found d => case findFirst (\l => l.lDesc.name.text == g.text) cx.lockGroups of
        Missing => ice ("lock group " ++ g.text ++ " undeclared")
        Found l => andThen (finOf h.counts.nLockGroups d.dSlot) (\slot =>
          case take (neLength l.lDesc.key) (neToList primary) of
            (x :: xs) => Done (RMutable slot (MkNonEmpty x xs))
            [] => ice "a lock group of no key")

--------------------------------------------------------------------------------
-- The check, pass 2: constraints, decided on their sides
--------------------------------------------------------------------------------

relationIn : List (Nat, SchemaDesc) -> String -> Lookup (QualName, RelationDesc)
relationIn layers n =
  firstFound (\(_, s) => case findFirst (\r => r.name.text == n) s.relations of
                           Found r => Found (MkQualName (MkSchemaName s.name.text) n, r)
                           Missing => Missing) layers

headingIn : RelationDesc -> List (String, TypeDesc)
headingIn r = case r.definition of
  DefinitionBase _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived hd _ => map (\a => (a.name.text, a.type)) (neToList hd)

attributeTerms : NonEmpty TermDesc -> Lookup (NonEmpty String)
attributeTerms (MkNonEmpty t ts) = case (term t, go ts) of
    (Found a, Found as) => Found (MkNonEmpty a as)
    _ => Missing
  where
    term : TermDesc -> Lookup String
    term (TermAttribute n) = Found n.text
    term (TermOverlap _) = Missing

    go : List TermDesc -> Lookup (List String)
    go [] = Found []
    go (x :: rest) = case (term x, go rest) of { (Found a, Found as) => Found (a :: as); _ => Missing }

data SideCheck : Type where
  SideOk : ResolvedSide -> SideCheck
  SideRefused : List Refusal -> SideCheck

neIndexedNe : NonEmpty a -> NonEmpty (Nat, a)
neIndexedNe (MkNonEmpty x xs) = MkNonEmpty (0, x) (map (\(j, y) => (S j, y)) (indexed xs))

plainColumns : QualName -> RelationDesc -> JsonPath -> NonEmpty String -> Verdict (NonEmpty SideColumn)
plainColumns rel r p as =
  let positions = map (\(j, (n, t)) => (n, (the Bits32 (cast j), t))) (indexed (headingIn r)) in
  allAccepted (neMap (\(j, a) => case lookupAssoc a positions of
                         Found (k, t) => Accepted (MkSideColumn a k t)
                         Missing => declinedAt (p ++ [AtKey "terms", AtIndex j]) (UnknownAttribute rel a NoNearest))
                     (neIndexedNe as))

-- A side: its relation, then its selection (Side), then its terms (attributes here, overlap terms by Temporal).
sideCheck : List (Nat, SchemaDesc) -> JsonPath -> SideDesc -> SideCheck
sideCheck layers p s = case relationIn layers s.relation.text of
  Missing => SideRefused [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation s.relation.text NoNearest)]
  Found (rel, r) =>
    let rows = case s.whereConjuncts of
                 [] => Accepted AllRows
                 (c :: cs) => case checkSelection rel r (p ++ [AtKey "where"]) (MkNonEmpty c cs) of
                   Accepted sel => Accepted (SelectedRows sel)
                   Declined rs => Declined rs
    in case rows of
         Declined rs => SideRefused (neToList rs)
         Accepted rows' => case attributeTerms s.terms of
           Found as => case plainColumns rel r p as of
             Accepted cols => SideOk (MkResolvedSide rel r cols rows' AttributesOnly)
             Declined rs => SideRefused (neToList rs)
           Missing => case checkTemporalTerms rel r (p ++ [AtKey "terms"]) s.terms of
             Accepted t => SideOk (MkResolvedSide rel r (sideColumns t) rows' (WithOverlap t))
             Declined rs => SideRefused (neToList rs)

sideRefusals : SideCheck -> List Refusal
sideRefusals (SideRefused rs) = rs
sideRefusals _ = []

rowAttribute : QualName -> List String -> JsonPath -> Name -> List Refusal
rowAttribute rel hd p a = if elem a.text hd then [] else [refuseAt (p ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]

sourceName : QualName -> SourceDesc -> String
sourceName _ (SourceRelation n) = n.text
sourceName _ (SourceQuery n _) = n.text
sourceName _ (SourceRelationParam n) = n.text
sourceName rel SourceSelf = rel.name
sourceName _ (SourceCall n _) = n.text

-- A tuple constraint's predicate is a table CHECK: every term it reads is an attribute of its own row, a literal, or a
-- built-in function of those. Each other term is refused at its node, naming what it reads.
mutual
  rowLocalRefusals : (constraint : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
                  -> List Refusal
  rowLocalRefusals c rel hd p (ExprField a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprRow a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprLiteral _) = []
  rowLocalRefusals c rel hd p (ExprParam _) = [refuseAt p (TupleNotRowLocal c ReadsParameter)]
  rowLocalRefusals c rel hd p (ExprClaim _ _) = [refuseAt p (TupleNotRowLocal c ReadsClaim)]
  rowLocalRefusals c rel hd p ExprTransactionTime = [refuseAt p (TupleNotRowLocal c ReadsTransactionTime)]
  rowLocalRefusals c rel hd p (ExprAttribute _ _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p (ExprOuter _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p ExprValue = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprInput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprOutput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p ExprElement = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprElementAttribute _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprCall f _) = [refuseAt p (TupleNotRowLocal c (CallsFunction f.text))]
  rowLocalRefusals c rel hd p (ExprSemijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprAntijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprCompute _ args) = rowLocalList c rel hd (p ++ [AtKey "args"]) 0 args
  rowLocalRefusals c rel hd p (ExprCompare _ l r) =
    rowLocalRefusals c rel hd (p ++ [AtKey "left"]) l ++ rowLocalRefusals c rel hd (p ++ [AtKey "right"]) r
  rowLocalRefusals c rel hd p (ExprAnd (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprOr (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprNot x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCond x a b) =
    rowLocalRefusals c rel hd (p ++ [AtKey "pred"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenTrue"]) a
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenFalse"]) b
  rowLocalRefusals c rel hd p (ExprBetween x lo hi) =
    rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "low"]) lo
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "high"]) hi
  rowLocalRefusals c rel hd p (ExprIn x _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCast _ x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprConstantAt _ _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprConstantHas _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprSumTag x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumAttribute x _ _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumMake _ _ args) = rowLocalArgs c rel hd (p ++ [AtKey "attributes"]) 0 args
  rowLocalRefusals c rel hd p (ExprCases x (MkNonEmpty a as)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "subject"]) x ++ rowLocalArm c rel hd (p ++ [AtKey "arms"]) 0 a
      ++ rowLocalArms c rel hd (p ++ [AtKey "arms"]) 1 as

  rowLocalList : QualName -> QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  rowLocalList _ _ _ _ _ [] = []
  rowLocalList c rel hd p i (x :: xs) = rowLocalRefusals c rel hd (p ++ [AtIndex i]) x ++ rowLocalList c rel hd p (S i) xs

  rowLocalArgs : QualName -> QualName -> List String -> JsonPath -> Nat -> List ArgumentDesc -> List Refusal
  rowLocalArgs _ _ _ _ _ [] = []
  rowLocalArgs c rel hd p i (MkArgument _ v :: xs) =
    rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v ++ rowLocalArgs c rel hd p (S i) xs

  rowLocalArms : QualName -> QualName -> List String -> JsonPath -> Nat -> List CaseArmDesc -> List Refusal
  rowLocalArms _ _ _ _ _ [] = []
  rowLocalArms c rel hd p i (x :: xs) = rowLocalArm c rel hd p i x ++ rowLocalArms c rel hd p (S i) xs

  rowLocalArm : QualName -> QualName -> List String -> JsonPath -> Nat -> CaseArmDesc -> List Refusal
  rowLocalArm c rel hd p i (MkCaseArm _ v) = rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v

insertOnlyBase : RelationDesc -> Bool
insertOnlyBase r = case r.definition of
  DefinitionBase WriteInsertOnly _ => True
  _ => False

zipNe : NonEmpty a -> NonEmpty b -> NonEmpty (a, b)
zipNe (MkNonEmpty a as) (MkNonEmpty b bs) = MkNonEmpty (a, b) (zip as bs)

-- What a constraint's check decided, by name, before the relations' slots exist: a declared key of a relation (its
-- columns in its order), or a native inclusion dependency (its child and parent, its pairs by name, and whether a
-- btree over exactly its target fits). Every other admitted construct is refused until its typed payload lands.
data Decided : Type where
  DKey : (relation : String) -> (columns : NonEmpty String) -> Decided
  DNative : (child : String) -> (parent : String) -> (pairs : NonEmpty (String, String)) -> (fits : Bool) -> Decided

-- A declared key's check: its side, then Keys.
checkKeyConstraint : List (Nat, SchemaDesc) -> List RefinementDesc -> JsonPath -> SideDesc -> Outcome Decided
checkKeyConstraint layers refs p s =
  let rp = p ++ [AtKey "rule"] in
  case sideCheck layers (rp ++ [AtKey "side"]) s of
    SideRefused [] => ice "a side refused with no refusal"
    SideRefused (x :: xs) => Refused (MkNonEmpty x xs)
    SideOk side => case declaredKey refs rp Missing side of
      Accepted cols => Done (DKey side.relation.name (neMap (.attribute) cols))
      Declined rs => Refused rs

-- The admitted declared keys, by relation, as names in each key's order.
keyedOf : List Decided -> String -> List (Keyed String ())
keyedOf ds rel = concatMap (\d => case d of
  DKey r cols => if r == rel then [MkKeyed () cols] else []
  DNative _ _ _ _ => []) ds

-- An inclusion dependency between two plain sides of insert-only base relations: a native FOREIGN KEY when its target
-- holds a key (Keys.targetKeyOf), else checked at commit by probing an index leading with its target attributes; no
-- key and no such index, refused GZ0401.
nativeInclusion : List RefinementDesc -> List Decided -> JsonPath -> ResolvedSide -> ResolvedSide -> Outcome Decided
nativeInclusion refs keyed rp f t =
  let fas = map (.attribute) (neToList f.columns)
      fts = map (.type) (neToList f.columns)
      tts = map (.type) (neToList t.columns)
      fr = f.relation
      tr = t.relation
      fits = probeIndexFits refs tts
  in
  if length fts /= length tts
    then Refused (MkNonEmpty (refuseAt rp (InclusionDependencyArity (length fts) (length tts))) [])
  else case typeRefusals (zip fas (zip fts tts)) ++ unindexed of
    [] => Done (DNative fr.name tr.name (zipNe (neMap (.attribute) f.columns) (neMap (.attribute) t.columns)) fits)
    (x :: xs) => Refused (MkNonEmpty x xs)
  where
    typeRefusals : List (String, (TypeDesc, TypeDesc)) -> List Refusal
    typeRefusals [] = []
    typeRefusals ((fa, (ft, tt)) :: rest) =
      if typeWithin refs ft tt then typeRefusals rest else refuseAt rp (InclusionDependencyTypes f.relation t.relation fa) :: typeRefusals rest

    unindexed : List Refusal
    unindexed = case targetKeyOf (neMap (.text) t.desc.key) (keyedOf keyed t.relation.name) (neMap (.attribute) t.columns) of
      NoKey => if probeIndexFits refs (map (.type) (neToList t.columns)) then []
               else [refuseAt (rp ++ [AtKey "to"]) (InclusionDependencyUnindexed f.relation t.relation)]
      _ => []

-- Every constraint but a declared key, given every admitted declared key.
checkConstraint : List (Nat, SchemaDesc) -> List RefinementDesc -> List Decided -> SchemaName -> JsonPath -> ConstraintDesc
               -> Outcome Decided
checkConstraint layers refs keyed l p k =
  let rp = p ++ [AtKey "rule"]
      refuse : List Refusal -> Outcome Decided
      refuse rs = case rs of { (x :: xs) => Refused (MkNonEmpty x xs); [] => ice "a constraint refused with no refusal" }
  in case k.rule of
    RuleKey s => checkKeyConstraint layers refs p s
    RuleInclusion f t => case (sideCheck layers (rp ++ [AtKey "from"]) f, sideCheck layers (rp ++ [AtKey "to"]) t) of
      (SideOk fs, SideOk ts) =>
        if andB (andB (plainSide fs) (insertOnlyBase fs.desc)) (andB (plainSide ts) (insertOnlyBase ts.desc))
          then nativeInclusion refs keyed rp fs ts
          else refuse [refuseAt rp (NotImplemented "an inclusion dependency over a mutable or derived relation (a set-wise check)")]
      (x, y) => refuse (sideRefusals x ++ sideRefusals y)
    RuleTuple r pr => case relationIn layers r.text of
      Missing => refuse [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionDerived _ _ =>
          case checkDerivedTuple (MkDeclPath DeclConstraint (MkQualName l k.name.text)) rel rd rp (rp ++ [AtKey "relation"]) pr of
            Declined rs => Refused rs
            Accepted _ => ice "a tuple constraint over a derived relation admitted before its typed predicate"
        DefinitionBase _ _ =>
          let c = MkQualName l k.name.text in
          case rowLocalRefusals c rel (map fst (headingIn rd)) (rp ++ [AtKey "predicate"]) pr of
            [] => refuse [refuseAt (rp ++ [AtKey "predicate"]) (NotImplemented "a tuple constraint (its typed predicate lands with the catalogue's payloads)")]
            rs => refuse rs
    RuleDenial _ => refuse [refuseAt rp (NotImplemented "denial constraint")]
    _ => refuse [refuseAt rp (NotImplemented "a constraint other than a key or an inclusion dependency")]

-- Every constraint, in declaration order: its declared keys first decided (Keys), then every other constraint given the
-- admitted ones.
checkConstraints : List (Nat, SchemaDesc) -> List RefinementDesc -> List (Layered ConstraintDesc) -> List (Outcome Decided)
checkConstraints layers refs cs =
  let firstPass = map (\c => case c.lDesc.rule of
                         RuleKey side => Left (checkKeyConstraint layers refs c.lPath side)
                         _ => Right c) cs
      keyed = concatMap (\x => case x of { Left (Done d) => [d]; _ => [] }) firstPass
  in map (\x => case x of
             Left o => o
             Right c => checkConstraint layers refs keyed c.lLayer c.lPath c.lDesc) firstPass

--------------------------------------------------------------------------------
-- Assembly: the header, then the relations over it, then their keys, uniques and inclusions over the relations
--------------------------------------------------------------------------------

vectOfLength : (n : Nat) -> List a -> Outcome (Vect n a)
vectOfLength Z [] = Done []
vectOfLength (S n) (x :: xs) = mapOutcome (x ::) (vectOfLength n xs)
vectOfLength _ _ = ice "a table of another length than its kind's slots"

countsOf : (DeclKind -> List Named) -> Counts
countsOf nm =
  MkCounts (length (nm DeclSchema)) (length (nm DeclRefinement)) (length (nm DeclEnumeration)) (length (nm DeclSum))
           (length (nm DeclRelation)) (length (nm DeclConstraint)) (length (nm DeclLockGroup)) (length (nm DeclFunction))
           (length (nm DeclClaims)) (length (nm DeclQuery)) (length (nm DeclUpdateProgram)) (length (nm DeclPrincipal))
           (length (nm DeclLoginRole)) (length (nm DeclEndpoint)) (length (nm DeclFlow))

namesOf : (nm : DeclKind -> List Named) -> (k : DeclKind) -> Vect (countOf (countsOf nm) k) Named
namesOf nm DeclSchema = vectOf (nm DeclSchema)
namesOf nm DeclRefinement = vectOf (nm DeclRefinement)
namesOf nm DeclEnumeration = vectOf (nm DeclEnumeration)
namesOf nm DeclSum = vectOf (nm DeclSum)
namesOf nm DeclRelation = vectOf (nm DeclRelation)
namesOf nm DeclConstraint = vectOf (nm DeclConstraint)
namesOf nm DeclLockGroup = vectOf (nm DeclLockGroup)
namesOf nm DeclFunction = vectOf (nm DeclFunction)
namesOf nm DeclClaims = vectOf (nm DeclClaims)
namesOf nm DeclPolicy = []
namesOf nm DeclQuery = vectOf (nm DeclQuery)
namesOf nm DeclUpdateProgram = vectOf (nm DeclUpdateProgram)
namesOf nm DeclPrincipal = vectOf (nm DeclPrincipal)
namesOf nm DeclLoginRole = vectOf (nm DeclLoginRole)
namesOf nm DeclEndpoint = vectOf (nm DeclEndpoint)
namesOf nm DeclFlow = vectOf (nm DeclFlow)

-- A native inclusion over the relations' slots.
record NativeAt (h : Header) (rels : Vect h.counts.nRelations (RelEntry h)) where
  constructor MkNativeAt
  constraint : Fin h.counts.nConstraints
  child : Fin h.counts.nRelations
  parent : Fin h.counts.nRelations
  pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading))
  fits : Bool

buildPer : (rels : Vect m (RelEntry h))
        -> ((i : Fin m) -> List (UniqueEntry (Fin (Arity (index i rels).heading)) (Fin h.counts.nConstraints)))
        -> PerRel h rels
buildPer [] _ = PNil
buildPer (e :: es) f = PCons (f FZ) (buildPer es (\i => f (FS i)))

-- The references onto relation i that need a UNIQUE on exactly their target: a native inclusion onto i whose target
-- holds a key and whose btree fits.
referencesOnto : (rels : Vect h.counts.nRelations (RelEntry h)) -> List (NativeAt h rels) -> (i : Fin h.counts.nRelations)
              -> List (Fin h.counts.nConstraints, NonEmpty (Fin (Arity (index i rels).heading)))
referencesOnto rels natives i = concatMap onto natives
  where
    onto : NativeAt h rels -> List (Fin h.counts.nConstraints, NonEmpty (Fin (Arity (index i rels).heading)))
    onto (MkNativeAt k _ p pairs fits) = case decEq p i of
      No _ => []
      Yes prf =>
        let side = replace {p = \x => NonEmpty (Fin (Arity (index x rels).heading))} prf (neMap parentOf pairs) in
        if not fits then [] else case targetKeyOf (index i rels).primary (keyeds (index i rels)) side of
          NoKey => []
          _ => [(k, side)]

-- A native inclusion's raw form: its target among its parent's keys and its enforcing index, each decided once over
-- the relations' slots.
nativeRaw : (rels : Vect h.counts.nRelations (RelEntry h)) -> (us : PerRel h rels) -> NativeAt h rels -> RawInclusion h rels us
nativeRaw rels us n =
  RNative n.child n.parent n.pairs
    (targetKeyOf (index n.parent rels).primary (keyeds (index n.parent rels)) (neMap parentOf n.pairs))
    (case nativeIndexOf (index n.parent rels).primary (uniquesAt us n.parent) (neMap parentOf n.pairs) of
       Found ni => RImmediate ni
       Missing => RAtCommit)

-- What the constraint check decided, with each constraint's slot.
record DecidedAt (h : Header) where
  constructor MkDecidedAt
  slot : Fin h.counts.nConstraints
  decided : Decided
  disclosure : Disclosure

-- A relation's slot by its name.
relationSlot : (h : Header) -> Declarations -> String -> Outcome (Fin h.counts.nRelations)
relationSlot h ds n = case lookupKind DeclRelation n ds of
  Found d => finOf h.counts.nRelations d.dSlot
  Missing => ice ("relation " ++ n ++ " has no slot")

-- A relation's declared keys over its slots, in declaration order, each with its enforcing index.
declaredOf : (h : Header) -> List (DecidedAt h) -> (name : String) -> (d : RelDraft h)
          -> Outcome (List (Keyed (Fin (Arity d.heading)) (Fin h.counts.nConstraints), Enforcer (Fin h.counts.nConstraints)))
declaredOf h decided name d =
  mapOutcome (enforcersOf d.primary)
    (outcomes (concatMap (\x => case x.decided of
       DKey r cols => if r == name then [mapOutcome (\cs => MkKeyed x.slot cs) (slotsOfNames d.heading cols)] else []
       DNative _ _ _ _ => []) decided))

-- The native inclusions over the relations' slots.
nativesOf : (h : Header) -> Declarations -> (rels : Vect h.counts.nRelations (RelEntry h)) -> List (DecidedAt h)
         -> Outcome (List (NativeAt h rels))
nativesOf h ds rels decided = outcomes (concatMap one decided)
  where
    pairsAt : (ci : Fin h.counts.nRelations) -> (pi : Fin h.counts.nRelations) -> NonEmpty (String, String)
           -> Outcome (NonEmpty (Fin (Arity (index ci rels).heading), Fin (Arity (index pi rels).heading)))
    pairsAt ci pi (MkNonEmpty (f0, t0) rest) =
      andThen (slotOf (index ci rels).heading f0) (\a =>
      andThen (slotOf (index pi rels).heading t0) (\b =>
      mapOutcome (MkNonEmpty (a, b))
        (outcomes (map (\(f, t) => andThen (slotOf (index ci rels).heading f) (\fa =>
                           mapOutcome (\tb => (fa, tb)) (slotOf (index pi rels).heading t))) rest))))

    one : DecidedAt h -> List (Outcome (NativeAt h rels))
    one x = case x.decided of
      DKey _ _ => []
      DNative c p pairs fits =>
        [andThen (relationSlot h ds c) (\ci => andThen (relationSlot h ds p) (\pi =>
           mapOutcome (\ps => MkNativeAt x.slot ci pi ps fits) (pairsAt ci pi pairs)))]

-- Each constraint's entry over the relations, its uniques and its own slot.
constraintEntries : (h : Header) -> (rels : Vect h.counts.nRelations (RelEntry h)) -> (us : PerRel h rels)
                 -> Declarations -> List (DecidedAt h) -> List (NativeAt h rels) -> Outcome (List (ConstraintEntry h rels us))
constraintEntries h rels us ds decided natives = outcomes (map one decided)
  where
    one : DecidedAt h -> Outcome (ConstraintEntry h rels us)
    one x = case x.decided of
      DKey r _ => andThen (relationSlot h ds r) (\ri =>
        case slotWhere (\(kd, _) => kd.decl == x.slot) (index ri rels).declared of
          Found ki => Done (MkConstraintEntry (RKey ri ki) x.disclosure)
          Missing => ice ("declared key " ++ r ++ " not among its relation's keys"))
      DNative _ _ _ _ => case findFirst (\n => n.constraint == x.slot) natives of
        Found n => Done (MkConstraintEntry (RInclusion (nativeRaw rels us n)) x.disclosure)
        Missing => ice "a native inclusion without its slots"

--------------------------------------------------------------------------------
-- The other tables
--------------------------------------------------------------------------------

enumEntryOf : EnumerationDesc -> EnumEntry
enumEntryOf e = case e.values of
  ValuesOrdered xs => MkEnumEntry (neMap (.text) xs) Ordered
  ValuesUnordered xs => MkEnumEntry (neMap (.text) xs) Unordered

lockGroupOf : TypeScope -> Layered LockGroupDesc -> Outcome LockGroupEntry
lockGroupOf sc (MkLayered _ p g) =
  mapOutcome (\tys => MkLockGroupEntry tys g.firstInsert g.locking) (typedKey (neIndexedNe g.key))
  where
    typedAt : (Nat, AttributeDesc) -> Outcome (String, ScalarTy)
    typedAt (k, a) = mapOutcome (\t => (a.name.text, t.ty)) (typeOf sc (p ++ [AtKey "key", AtIndex k, AtKey "type"]) a.type)

    typedKey : NonEmpty (Nat, AttributeDesc) -> Outcome (NonEmpty (String, ScalarTy))
    typedKey (MkNonEmpty x rest) = case (typedAt x, outcomes (map typedAt rest)) of
      (Done y, Done ys) => Done (MkNonEmpty y ys)
      (a, b) => refuseOutcome (refusalsOf a ++ refusalsOf b) (ice "a lock group key refused with no refusal")

refinementOf : TypeScope -> Layered RefinementDesc -> Outcome RefinementEntry
refinementOf sc (MkLayered _ p r) =
  mapOutcome (\t => MkRefinementEntry t.ty (baseIdentity r.base) t.text) (typeOf sc (p ++ [AtKey "base"]) r.base)

-- A principal's claims, reads and updates resolved to their slots, each unknown one refused at its node.
principalOf : (c : Counts) -> Declarations -> Layered PrincipalDesc -> Outcome (PrincipalEntry c)
principalOf c ds (MkLayered _ p pr) =
  let claims = map (\(j, n) => case lookupKind DeclClaims n.text ds of
                      Found d => finOf c.nClaims d.dSlot
                      Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "claims", AtIndex j]) (UnknownDeclaration DeclClaims n.text NoNearest)) [])) (indexed pr.claims)
      reads = map (\(j, n) => case lookupKind DeclQuery n.text ds of
                      Found d => mapOutcome RReadsQuery (finOf c.nQueries d.dSlot)
                      Missing => case lookupKind DeclRelation n.text ds of
                        Found d => mapOutcome RReadsRelation (finOf c.nRelations d.dSlot)
                        Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "reads", AtIndex j]) (UnknownDeclaration DeclQuery n.text NoNearest)) [])) (indexed pr.reads)
      updates = map (\(j, n) => case lookupKind DeclUpdateProgram n.text ds of
                      Found d => finOf c.nUpdates d.dSlot
                      Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "updates", AtIndex j]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)) [])) (indexed pr.updates)
  in case (outcomes claims, outcomes reads, outcomes updates) of
       (Done cs, Done rs, Done us) => Done (MkPrincipalEntry cs rs us)
       (a, b, u) => refuseOutcome (refusalsOf a ++ refusalsOf b ++ refusalsOf u) (ice "a principal refused with no refusal")

loginOf : (c : Counts) -> Declarations -> Layered LoginRoleDesc -> Outcome (NonEmpty (Fin c.nPrincipals))
loginOf c ds (MkLayered _ p l) =
  let ps = map (\(j, n) => case lookupKind DeclPrincipal n.text ds of
                  Found d => finOf c.nPrincipals d.dSlot
                  Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "principals", AtIndex j]) (UnknownDeclaration DeclPrincipal n.text NoNearest)) []))
               (neIndexed l.principals)
  in andThen (outcomes ps) (\xs => case xs of
       (x :: rest) => Done (MkNonEmpty x rest)
       [] => ice "a login of no principal")

exportOf : (c : Counts) -> Declarations -> Export -> Outcome (RawExport c)
exportOf c ds e = case lookupKind e.kind e.name.text ds of
  Found d => mapOutcome (MkRawExport e.modulePath.text e.exportName.text e.kind) (finOf (countOf c e.kind) d.dSlot)
  Missing => Refused (MkNonEmpty (refuseAt [] (UnknownDeclaration e.kind e.name.text NoNearest)) [])

byNameOf : Declarations -> TotalMap (DeclKind, String) Nat
byNameOf ds = mapFromList (map (\((_, n), d) => ((d.dKind, n), d.dSlot)) (mapToList ds))

--------------------------------------------------------------------------------
-- The one mint
--------------------------------------------------------------------------------

namedOf : List (Layered a) -> (a -> Name) -> List Named
namedOf xs nm = map (\x => MkNamed (MkQualName x.lLayer (nm x.lDesc).text) x.lPath) xs

-- The relations as one vector over the header, each with its declared keys.
relationsOf : (h : Header) -> List (DecidedAt h) -> List (String, RelDraft h) -> Outcome (Vect h.counts.nRelations (RelEntry h))
relationsOf h decided drafts =
  andThen (outcomes (map (\(n, d) => mapOutcome (\ks => MkRelEntry d.heading d.stored d.cols d.inhabited d.primary ks d.definition)
                                                 (declaredOf h decided n d)) drafts))
          (vectOfLength h.counts.nRelations)

-- The rest of the catalogue over its relations, once they are built.
assemble : RootName -> (h : Header) -> Declarations -> (rels : Vect h.counts.nRelations (RelEntry h)) -> List (DecidedAt h)
        -> (enums : List EnumEntry) -> (groups : List LockGroupEntry) -> (principals : List (PrincipalEntry h.counts))
        -> (logins : List (NonEmpty (Fin h.counts.nPrincipals))) -> (exported : List (RawExport h.counts))
        -> Outcome CheckedSchema
assemble root h ds rels decided enums groups principals logins exported =
  andThen (nativesOf h ds rels decided) (\natives =>
    withUniques natives (buildPer rels (\i => uniquesOf (index i rels).primary (index i rels).declared (referencesOnto rels natives i))))
  where
    withUniques : List (NativeAt h rels) -> PerRel h rels -> Outcome CheckedSchema
    withUniques natives us =
      andThen (andThen (constraintEntries h rels us ds decided natives) (vectOfLength h.counts.nConstraints)) (\cs =>
      andThen (vectOfLength h.counts.nEnumerations enums) (\es =>
      andThen (vectOfLength h.counts.nSums []) (\ss =>
      andThen (vectOfLength h.counts.nLockGroups groups) (\gs =>
      andThen (vectOfLength h.counts.nClaims []) (\cl =>
      andThen (vectOfLength h.counts.nPrincipals principals) (\ps =>
      andThen (vectOfLength h.counts.nLogins logins) (\ls =>
        Done (MkCheckedSchema root h rels us cs es ss gs cl ps ls exported (byNameOf ds)))))))))

-- The admission token's nodes.
admissionOf : (s : CheckedSchema) -> List (Layered QueryDesc) -> List (Layered UpdateProgramDesc)
           -> List (Layered EndpointDesc) -> List (Layered FnDesc) -> List (JsonPath, PolicyDesc) -> Outcome (Admission s)
admissionOf s qs us es fs pol =
  andThen (vectOfLength s.header.counts.nQueries (map (\x => (x.lPath, x.lDesc)) qs)) (\qv =>
  andThen (vectOfLength s.header.counts.nUpdates (map (\x => (x.lPath, x.lDesc)) us)) (\uv =>
  andThen (vectOfLength s.header.counts.nEndpoints (map (\x => (x.lPath, x.lDesc)) es)) (\ev =>
  mapOutcome (\fv => MkAdmission qv uv ev fv pol) (vectOfLength s.header.counts.nFunctions (map (\x => (x.lPath, x.lDesc)) fs)))))

||| Every refusal of the installation's description, each at its node, or its one checked catalogue with the token the
||| admission stages read the raw program, endpoint and policy nodes through.
export
checkSchema : CompileInput -> Outcome (s : CheckedSchema ** Admission s)
checkSchema input =
  let d = input.description
      layers = neIndexed d.schemas
      idx = foldl declareLayer (MkIndexing emptyMap emptyMap []) layers
      ds = idx.declared
      lLayers = map (\(i, s) => MkLayered (MkSchemaName s.name.text) (layerPath i) s) layers
      lRefs = layered "refinements" (.refinements) layers
      lEnums = layered "enumerations" (.enumerations) layers
      lSums = layered "sums" (.sums) layers
      lRels = layered "relations" (.relations) layers
      lCons = layered "constraints" (.constraints) layers
      lGroups = layered "lockGroups" (.lockGroups) layers
      lFns = layered "functions" (.functions) layers
      lClaims = layered "claims" (.claims) layers
      lQueries = layered "queries" (.queries) layers
      lUpdates = layered "updatePrograms" (.updatePrograms) layers
      lPrincipals = layered "principals" (.principals) layers
      lLogins = layered "loginRoles" (.loginRoles) layers
      lEndpoints = layered "endpoints" (.endpoints) layers
      lFlows = layered "flows" (.flows) layers
      policies = concatMap (\(i, s) => map (\(j, x) => (layerPath i ++ [AtKey "policies", AtIndex j], x)) (indexed s.policies)) layers
      nm : DeclKind -> List Named
      nm = \k => case k of
        DeclSchema => namedOf lLayers (.name)
        DeclRefinement => namedOf lRefs (.name)
        DeclEnumeration => namedOf lEnums (.name)
        DeclSum => namedOf lSums (.name)
        DeclRelation => namedOf lRels (.name)
        DeclConstraint => namedOf lCons (.name)
        DeclLockGroup => namedOf lGroups (.name)
        DeclFunction => namedOf lFns (.name)
        DeclClaims => namedOf lClaims (.name)
        DeclPolicy => []
        DeclQuery => namedOf lQueries (.name)
        DeclUpdateProgram => namedOf lUpdates (.name)
        DeclPrincipal => namedOf lPrincipals (.name)
        DeclLoginRole => namedOf lLogins (.name)
        DeclEndpoint => namedOf lEndpoints endpointName
        DeclFlow => namedOf lFlows (.name)
      counts = countsOf nm
      refs = map (.lDesc) lRefs
      sc = MkTypeScope ds refs lEnums
      refinementEntries = map (refinementOf sc) lRefs
      predicates = map (\r => case r.lDesc.check of
                     CheckNone => Done ()
                     CheckPredicate e => verdictOutcome (mapV (checkRefinementPredicate (MkQualName r.lLayer r.lDesc.name.text) r.lDesc (r.lPath ++ [AtKey "check"]) e))) lRefs
      sums = map (\x => the (Outcome ()) (Refused (MkNonEmpty (refuseAt x.lPath (NotImplemented "a sum type")) []))) lSums
      claims = map (\x => the (Outcome ()) (Refused (MkNonEmpty (refuseAt x.lPath (NotImplemented "a claims declaration")) []))) lClaims
      groups = map (lockGroupOf sc) lGroups
      constraints = checkConstraints layers refs lCons
      rootName = asUser d.root.text
      first = reverse idx.refusals ++ nameRefusals d layers
              ++ (case rootName of { Found _ => []; Missing => userNameAt [AtKey "root"] d.root.text })
  in andThen (andThen (outcomes refinementEntries) (vectOfLength counts.nRefinements)) (\rv =>
     let h = MkHeader counts (namesOf nm) rv
         cx = MkCtx sc lGroups
         principals = map (principalOf h.counts ds) lPrincipals
         logins = map (loginOf h.counts ds) lLogins
         exported = map (exportOf h.counts ds) input.emit.exports
         relations = map (\r => mapOutcome (\dr => (r.lDesc.name.text, dr)) (checkRelation h cx r)) lRels
         refusals = first
                    ++ concatMap refusalsOf relations
                    ++ concatMap refusalsOf predicates
                    ++ concatMap refusalsOf sums
                    ++ concatMap refusalsOf groups
                    ++ concatMap refusalsOf claims
                    ++ concatMap refusalsOf constraints
                    ++ concatMap refusalsOf principals
                    ++ concatMap refusalsOf logins
                    ++ concatMap refusalsOf exported
     in case refusals of
          (x :: xs) => Refused (MkNonEmpty x xs)
          [] => case rootName of
            Missing => ice "a root no name rule refused"
            Found root =>
              andThen (outcomes relations) (\drafts =>
              andThen (outcomes constraints) (\decided =>
              andThen (outcomes (map (\(k, (c, o)) => mapOutcome (\dc => MkDecidedAt k dc c.lDesc.disclosure) o)
                                     (zip (toList (allSlotsOf h.counts.nConstraints)) (zip lCons constraints)))) (\decidedAt =>
              andThen (relationsOf h decidedAt drafts) (\rels =>
              andThen (outcomes groups) (\gs =>
              andThen (outcomes principals) (\ps =>
              andThen (outcomes logins) (\ls =>
              andThen (outcomes exported) (\ex =>
              andThen (assemble root h ds rels decidedAt (map (enumEntryOf . (.lDesc)) lEnums) gs ps ls ex) (\s =>
                mapOutcome (\a => (s ** a)) (admissionOf s lQueries lUpdates lEndpoints lFns policies)))))))))))
  where
    mapV : Verdict a -> Verdict ()
    mapV (Accepted _) = Accepted ()
    mapV (Declined rs) = Declined rs

    allSlotsOf : (m : Nat) -> Vect m (Fin m)
    allSlotsOf Z = []
    allSlotsOf (S m) = FZ :: map FS (allSlotsOf m)
