||| The checked schema's first stratum: how many declarations of each slotted kind it holds, each enumeration's order
||| and label count, each sum's arm count and each refinement's range base. First-order data, no type and no name:
||| the universe every later stratum indexes into. A declaration of kind `k` is a `Slot r k`, a bounded index into
||| `r`'s count of `k`; an enumeration's label and a sum's arm are bounded by their own declaration's meta. Nominal
||| single-field records, unboxed at run time: a slot of one kind is no slot of another.
module Grizzle.Roster

import Data.Fin
import Data.Nat
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types.Base

%default total

------------------------------------------------------------------------------------------------------------------------
-- Slotted kinds
------------------------------------------------------------------------------------------------------------------------

||| The kinds of declaration that hold a slot: every DeclKind but a policy (which has no name and no slot).
public export
data SlotKind = KLayer | KRefinement | KEnum | KSum | KRelation | KConstraint | KLockGroup | KFunction | KClaims
              | KQuery | KUpdate | KPrincipal | KLogin | KEndpoint | KFlow | KPsqlLogin | KWatch | KPublication | KSnapshot

||| Whether PostgreSQL holds a kind's declarations by their names, as identifiers (each within its 63 bytes): a layer
||| (its schema), a refinement and an enumeration (their domains), a sum (its composite type), a relation (its table),
||| a constraint (its UNIQUE or CHECK), a lock group (its founding table), a function (its SQL function), a claims
||| declaration (its accessors and domains), a principal (its read and writer roles), a login and a psql login (their
||| roles) and a publication (its PostgreSQL publication). A query's or an update program's name is no identifier (each
||| is spelled content-addressed), nor is an endpoint's, a flow's, a watch's or a snapshot's (each is named outside
||| PostgreSQL): their names are author's names of no byte bound.
public export
identKind : SlotKind -> Bool
identKind KQuery = False
identKind KUpdate = False
identKind KEndpoint = False
identKind KFlow = False
identKind KWatch = False
identKind KSnapshot = False
identKind KLayer = True
identKind KRefinement = True
identKind KEnum = True
identKind KSum = True
identKind KRelation = True
identKind KConstraint = True
identKind KLockGroup = True
identKind KFunction = True
identKind KClaims = True
identKind KPrincipal = True
identKind KLogin = True
identKind KPsqlLogin = True
identKind KPublication = True

||| A slotted kind's declaration kind.
public export
slotDeclKind : SlotKind -> DeclKind
slotDeclKind KLayer = DeclSchema
slotDeclKind KRefinement = DeclRefinement
slotDeclKind KEnum = DeclEnumeration
slotDeclKind KSum = DeclSum
slotDeclKind KRelation = DeclRelation
slotDeclKind KConstraint = DeclConstraint
slotDeclKind KLockGroup = DeclLockGroup
slotDeclKind KFunction = DeclFunction
slotDeclKind KClaims = DeclClaims
slotDeclKind KQuery = DeclQuery
slotDeclKind KUpdate = DeclUpdateProgram
slotDeclKind KPrincipal = DeclPrincipal
slotDeclKind KLogin = DeclLoginRole
slotDeclKind KEndpoint = DeclEndpoint
slotDeclKind KFlow = DeclFlow
slotDeclKind KPsqlLogin = DeclPsqlLogin
slotDeclKind KWatch = DeclWatch
slotDeclKind KPublication = DeclPublication
slotDeclKind KSnapshot = DeclSnapshot

||| A declaration kind's slotted kind: every kind but a policy has one.
public export
data SlotOf : DeclKind -> Type where
  Slotted : (k : SlotKind) -> SlotOf (slotDeclKind k)
  Unslotted : SlotOf DeclPolicy

||| Every declaration kind's slotted kind, decided by match (no wildcard: a new DeclKind is a compile error here).
public export
slotOf : (k : DeclKind) -> SlotOf k
slotOf DeclSchema = Slotted KLayer
slotOf DeclRefinement = Slotted KRefinement
slotOf DeclEnumeration = Slotted KEnum
slotOf DeclSum = Slotted KSum
slotOf DeclRelation = Slotted KRelation
slotOf DeclConstraint = Slotted KConstraint
slotOf DeclLockGroup = Slotted KLockGroup
slotOf DeclFunction = Slotted KFunction
slotOf DeclClaims = Slotted KClaims
slotOf DeclPolicy = Unslotted
slotOf DeclQuery = Slotted KQuery
slotOf DeclUpdateProgram = Slotted KUpdate
slotOf DeclPrincipal = Slotted KPrincipal
slotOf DeclLoginRole = Slotted KLogin
slotOf DeclEndpoint = Slotted KEndpoint
slotOf DeclFlow = Slotted KFlow
slotOf DeclPsqlLogin = Slotted KPsqlLogin
slotOf DeclWatch = Slotted KWatch
slotOf DeclPublication = Slotted KPublication
slotOf DeclSnapshot = Slotted KSnapshot

------------------------------------------------------------------------------------------------------------------------
-- Counts and the roster
------------------------------------------------------------------------------------------------------------------------

||| How many declarations of each slotted kind the schema holds.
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
  nPsqlLogins : Nat
  nWatches : Nat
  nPublications : Nat
  nSnapshots : Nat

||| The slots of a kind.
public export
countOf : Counts -> SlotKind -> Nat
countOf c KLayer = c.nLayers
countOf c KRefinement = c.nRefinements
countOf c KEnum = c.nEnumerations
countOf c KSum = c.nSums
countOf c KRelation = c.nRelations
countOf c KConstraint = c.nConstraints
countOf c KLockGroup = c.nLockGroups
countOf c KFunction = c.nFunctions
countOf c KClaims = c.nClaims
countOf c KQuery = c.nQueries
countOf c KUpdate = c.nUpdates
countOf c KPrincipal = c.nPrincipals
countOf c KLogin = c.nLogins
countOf c KEndpoint = c.nEndpoints
countOf c KFlow = c.nFlows
countOf c KPsqlLogin = c.nPsqlLogins
countOf c KWatch = c.nWatches
countOf c KPublication = c.nPublications
countOf c KSnapshot = c.nSnapshots

||| Whether a refinement ranges natively: over a base PostgreSQL ranges (its range's SQL type), or not at all.
public export
data RefinementRange = RangesOver RangeBase | NotRangeable

||| An enumeration's order and its label count (none for an uninhabited type).
public export
record EnumMeta where
  constructor MkEnumMeta
  order : OrderState
  labelCount : Nat

||| The roster: the counts, each enumeration's meta, each sum's arm count less one (a sum holds at least one arm) and
||| each refinement's range.
public export
record Roster where
  constructor MkRoster
  counts : Counts
  enums : Vect counts.nEnumerations EnumMeta
  sumArmsLess : Vect counts.nSums Nat
  refinementRange : Vect counts.nRefinements RefinementRange
  ||| Whether each refinement's `=` is leakproof: PostgreSQL compares a refinement by its base type's operator, so it is
  ||| its base's, decided once where the roster is built from the refinement's base.
  refinementEqLeakproof : Vect counts.nRefinements Bool
  ||| Whether each refinement is ordered: PostgreSQL orders a refinement by its base type's btree operator class, so it is
  ||| ordered exactly when its base is (Scalar.Registry.isOrderedTy), decided once where the roster is built from its base.
  refinementOrder : Vect counts.nRefinements OrderState

||| The roster of no declaration: what a term over built-in types alone is typed by, where no schema stands (a test's
||| hand-built terms).
public export
EmptyRoster : Roster
EmptyRoster = MkRoster (MkCounts 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [] [] [] [] []


------------------------------------------------------------------------------------------------------------------------
-- Nominal indices
------------------------------------------------------------------------------------------------------------------------

||| A declaration of kind `k`: a bounded index into the roster's count of `k`.
public export
record Slot (0 r : Roster) (0 k : SlotKind) where
  constructor MkSlot
  slotIx : Fin (countOf r.counts k)

||| A label of enumeration `d`: bounded by `d`'s own label count.
public export
record Label (0 r : Roster) (0 d : Slot r KEnum) where
  constructor MkLabel
  labelIx : Fin (index d.slotIx r.enums).labelCount

||| An arm of sum `d`: bounded by `d`'s own arm count.
public export
record Arm (0 r : Roster) (0 d : Slot r KSum) where
  constructor MkArm
  armIx : Fin (S (index d.slotIx r.sumArmsLess))

||| An enumeration's order, the roster's one copy of it.
public export
enumOrderOf : (r : Roster) -> Slot r KEnum -> OrderState
enumOrderOf r d = (index d.slotIx r.enums).order

||| An enumeration's label count, the roster's one copy of it.
public export
enumLabelCount : (r : Roster) -> Slot r KEnum -> Nat
enumLabelCount r d = (index d.slotIx r.enums).labelCount

||| Every bounded index `0 .. n-1` in ascending order, in O(n) time (no quadratic `map FS` per element).
public export
allFinsLinear : (n : Nat) -> Vect n (Fin n)
allFinsLinear n = go 0 n (plusZeroLeftNeutral n)
  where
    go : (i : Nat) -> (rem : Nat) -> (0 eq : i + rem = n) -> Vect rem (Fin n)
    go _ Z _ = []
    go i (S m) eq =
      let 0 lt : LT i n
          lt = rewrite sym eq in rewrite sym (plusSuccRightSucc i m) in lteAddRight (S i) {m}
          0 eq' : S i + m = n
          eq' = rewrite plusSuccRightSucc i m in eq in
      natToFinLT i {prf = lt} :: go (S i) m eq'

||| Every slot of a kind, in declaration order.
public export
slotsOfKind : (r : Roster) -> (k : SlotKind) -> Vect (countOf r.counts k) (Slot r k)
slotsOfKind r k = map MkSlot (allFinsLinear (countOf r.counts k))

0 natSuccInj : S a = S b -> a = b
natSuccInj Refl = Refl

0 finNatInj : (a, b : Fin n) -> finToNat a = finToNat b -> a = b
finNatInj FZ FZ _ = Refl
finNatInj FZ (FS _) Refl impossible
finNatInj (FS _) FZ Refl impossible
finNatInj (FS x) (FS y) p = cong FS (finNatInj x y (natSuccInj p))

||| O(1) decidable equality on Fin: compares the runtime integers with `equalNat` (which Idris 2 compiles to `=`)
||| and reconstructs the erased equality proof at quantity 0 without walking the Peano spine.
export
decEqFin : (a, b : Fin n) -> Dec (a = b)
decEqFin a b = case checkBool (equalNat (finToNat a) (finToNat b)) of
  IsTrue p => Yes (resurrect (finNatInj a b (equalNatSound (finToNat a) (finToNat b) p)))
  IsFalse p => No (\Refl => absurd (resurrect (trans (sym (equalNatRefl (finToNat a))) p)))

export
DecEq (Slot r k) where
  decEq (MkSlot a) (MkSlot b) = case decEqFin a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)

export
Eq (Slot r k) where
  a == b = a.slotIx == b.slotIx

export
Ord (Slot r k) where
  compare a b = compare (finToNat a.slotIx) (finToNat b.slotIx)

||| A refinement's order, the roster's one copy of it.
public export
refinementOrderOf : (r : Roster) -> Slot r KRefinement -> OrderState
refinementOrderOf r d = index d.slotIx r.refinementOrder

||| A refinement's range, the roster's one copy of it.
public export
refinementRangeOf : (r : Roster) -> Slot r KRefinement -> RefinementRange
refinementRangeOf r d = index d.slotIx r.refinementRange

export
DecEq RefinementRange where
  decEq (RangesOver a) (RangesOver b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decEq NotRangeable NotRangeable = Yes Refl
  decEq (RangesOver _) NotRangeable = No (\Refl impossible)
  decEq NotRangeable (RangesOver _) = No (\Refl impossible)

||| A slot's code: its index, under its kind's tag (a code leaf; the kind is the type's, never the code's).
public export
slotCode : Slot r k -> Code
slotCode d = CNode (finToNat d.slotIx) []

-- A number as an index below a bound, where it is below it.
public export
finFrom : Nat -> (n : Nat) -> Lookup (Fin n)
finFrom Z (S _) = Found FZ
finFrom (S k) (S n) = underFound FS (finFrom k n)
finFrom _ Z = Missing

-- An index's number is that index below its bound.
0 finFromFin : (i : Fin n) -> finFrom (finToNat i) n = Found i
finFromFin FZ = Refl
finFromFin (FS i) = rewrite finFromFin i in Refl

||| A slot from its code, bounded by the roster's count of its kind (a proof-side decoder: it reads the roster).
public export
0 slotOfCode : (r : Roster) -> (k : SlotKind) -> Code -> Lookup (Slot r k)
slotOfCode r k (CNode n []) = underFound MkSlot (finFrom n (countOf r.counts k))
slotOfCode _ _ _ = Missing

||| A slot's code decodes to the slot.
export
0 slotCodeLeftInverse : (r : Roster) -> (k : SlotKind) -> (d : Slot r k) -> slotOfCode r k (slotCode d) = Found d
slotCodeLeftInverse r k (MkSlot i) = rewrite finFromFin i in Refl

||| The empty roster holds no slot of any kind.
export
noSlot : (k : SlotKind) -> Slot EmptyRoster k -> Void
noSlot KLayer (MkSlot i) = absurd i
noSlot KRefinement (MkSlot i) = absurd i
noSlot KEnum (MkSlot i) = absurd i
noSlot KSum (MkSlot i) = absurd i
noSlot KRelation (MkSlot i) = absurd i
noSlot KConstraint (MkSlot i) = absurd i
noSlot KLockGroup (MkSlot i) = absurd i
noSlot KFunction (MkSlot i) = absurd i
noSlot KClaims (MkSlot i) = absurd i
noSlot KQuery (MkSlot i) = absurd i
noSlot KUpdate (MkSlot i) = absurd i
noSlot KPrincipal (MkSlot i) = absurd i
noSlot KLogin (MkSlot i) = absurd i
noSlot KEndpoint (MkSlot i) = absurd i
noSlot KFlow (MkSlot i) = absurd i
noSlot KPsqlLogin (MkSlot i) = absurd i
noSlot KWatch (MkSlot i) = absurd i
noSlot KPublication (MkSlot i) = absurd i
noSlot KSnapshot (MkSlot i) = absurd i

------------------------------------------------------------------------------------------------------------------------
-- Static balanced O(log n) lookup tables over Vect
------------------------------------------------------------------------------------------------------------------------

||| Split a bounded index into `ls ++ rs` at `ln` when `finToNat i < ln`.
export
0 finSplitL : {0 ln, rn : Nat} -> (i : Fin (ln + rn)) -> ((finToNat i < ln) = True)
           -> (il : Fin ln ** (finToNat il = finToNat i, {0 a : Type} -> (ls : Vect ln a) -> (rs : Vect rn a) -> index i (ls ++ rs) = index il ls))
finSplitL {ln = Z} FZ Refl impossible
finSplitL {ln = Z} (FS _) Refl impossible
finSplitL {ln = S _} FZ _ = (FZ ** (Refl, \(_ :: _), _ => Refl))
finSplitL {ln = S _} (FS j) p =
  let (il ** (eq, idx)) = finSplitL j p in
  (FS il ** (cong S eq, \(_ :: ls), rs => idx ls rs))

||| Split a bounded index into `ls ++ rs` at `ln` when `not (finToNat i < ln)`.
export
0 finSplitR : {0 ln, rn : Nat} -> (i : Fin (ln + rn)) -> ((finToNat i < ln) = False)
           -> (ir : Fin rn ** (finToNat ir = minus (finToNat i) ln, {0 a : Type} -> (ls : Vect ln a) -> (rs : Vect rn a) -> index i (ls ++ rs) = index ir rs))
finSplitR {ln = Z} i _ = (i ** (sym (minusZeroRight (finToNat i)), \[], _ => Refl))
finSplitR {ln = S _} FZ Refl impossible
finSplitR {ln = S _} (FS j) p =
  let (ir ** (eq, idx)) = finSplitR j p in
  (ir ** (eq, \(_ :: ls), rs => idx ls rs))

||| A static balanced binary tree holding the exact elements of `xs`, indexed by `0 .. n-1`.
||| Lookup (`ftAt`) runs in O(log n) unboxed integer comparisons with zero heap allocation,
||| and `ftAtIsIndex` proves at quantity 0 that it returns `Data.Vect.index i xs`.
export
data FastTable : {0 a : Type} -> {0 n : Nat} -> (0 xs : Vect n a) -> Type where
  FTEmpty : FastTable []
  FT1     : (x0 : a) -> FastTable [x0]
  FT2     : (x0, x1 : a) -> FastTable [x0, x1]
  FT3     : (x0, x1, x2 : a) -> FastTable [x0, x1, x2]
  FT4     : (x0, x1, x2, x3 : a) -> FastTable [x0, x1, x2, x3]
  FTNode  : {0 ln, rn : Nat} -> {0 ls : Vect ln a} -> {0 rs : Vect rn a}
         -> (leftLen : Nat) -> (0 _ : leftLen = ln)
         -> FastTable ls -> FastTable rs
         -> FastTable (ls ++ rs)

data VectSplit : {0 a : Type} -> {0 n : Nat} -> Vect n a -> Type where
  MkVectSplit : {0 ln, rn : Nat} -> (k : Nat) -> (0 _ : k = ln) -> (ls : Vect ln a) -> (rs : Vect rn a) -> VectSplit (ls ++ rs)

splitVectAt : (k : Nat) -> (xs : Vect n a) -> VectSplit xs
splitVectAt Z xs = MkVectSplit Z Refl [] xs
splitVectAt (S _) [] = MkVectSplit Z Refl [] []
splitVectAt (S k) (x :: xs) = case splitVectAt k xs of
  MkVectSplit m Refl ls rs => MkVectSplit (S m) Refl (x :: ls) rs

linearFast : (xs : Vect n a) -> FastTable xs
linearFast [] = FTEmpty
linearFast [x0] = FT1 x0
linearFast [x0, x1] = FT2 x0 x1
linearFast [x0, x1, x2] = FT3 x0 x1 x2
linearFast [x0, x1, x2, x3] = FT4 x0 x1 x2 x3
linearFast (x0 :: x1 :: x2 :: x3 :: rest) = FTNode 4 Refl (FT4 x0 x1 x2 x3) (linearFast rest)

buildFast : (fuel : Nat) -> (len : Nat) -> (xs : Vect n a) -> FastTable xs
buildFast _ _ [] = FTEmpty
buildFast _ _ [x0] = FT1 x0
buildFast _ _ [x0, x1] = FT2 x0 x1
buildFast _ _ [x0, x1, x2] = FT3 x0 x1 x2
buildFast _ _ [x0, x1, x2, x3] = FT4 x0 x1 x2 x3
buildFast Z _ xs = linearFast xs
buildFast (S f) len xs =
  let half = integerToNat (div (natToInteger len) 2) in
  case splitVectAt half xs of
    MkVectSplit m Refl ls rs => FTNode m Refl (buildFast f m ls) (buildFast f (minus len m) rs)

||| Build a balanced O(log n) lookup table over `xs` once.
export
fastTable : {0 n : Nat} -> (xs : Vect n a) -> FastTable xs
fastTable xs = buildFast 32 (vectLen xs) xs
  where
    vectLen : {0 m : Nat} -> Vect m a -> Nat
    vectLen [] = 0
    vectLen (_ :: ys) = S (vectLen ys)

mutual
  ftAtGo : {0 a : Type} -> {0 n : Nat} -> {0 xs : Vect n a}
        -> FastTable xs -> (k : Nat) -> (0 i : Fin n) -> (0 _ : k = finToNat i)
        -> a
  ftAtGo FTEmpty _ FZ _ impossible
  ftAtGo FTEmpty _ (FS _) _ impossible
  ftAtGo (FT1 x0) _ _ _ = x0
  ftAtGo (FT2 x0 _) Z _ _ = x0
  ftAtGo (FT2 _ x1) (S _) _ _ = x1
  ftAtGo (FT3 x0 _ _) Z _ _ = x0
  ftAtGo (FT3 _ x1 _) (S Z) _ _ = x1
  ftAtGo (FT3 _ _ x2) (S (S _)) _ _ = x2
  ftAtGo (FT4 x0 _ _ _) Z _ _ = x0
  ftAtGo (FT4 _ x1 _ _) (S Z) _ _ = x1
  ftAtGo (FT4 _ _ x2 _) (S (S Z)) _ _ = x2
  ftAtGo (FT4 _ _ _ x3) (S (S (S _))) _ _ = x3
  ftAtGo (FTNode leftLen Refl l r) k i keq = ftAtBranch leftLen Refl l r k i keq (checkBool (k < leftLen))

  ftAtBranch : {0 a : Type} -> {0 ln, rn : Nat} -> {0 ls : Vect ln a} -> {0 rs : Vect rn a}
            -> (leftLen : Nat) -> (0 _ : leftLen = ln)
            -> FastTable ls -> FastTable rs
            -> (k : Nat) -> (0 i : Fin (ln + rn)) -> (0 _ : k = finToNat i)
            -> BoolCheck (k < leftLen) -> a
  ftAtBranch leftLen Refl l _ k i keq (IsTrue lt) =
    ftAtGo l k (fst (finSplitL i (replace {p = \x => (x < leftLen) = True} keq lt)))
               (trans keq (sym (fst (snd (finSplitL i (replace {p = \x => (x < leftLen) = True} keq lt))))))
  ftAtBranch leftLen Refl _ r k i keq (IsFalse ge) =
    ftAtGo r (minus k leftLen) (fst (finSplitR i (replace {p = \x => (x < leftLen) = False} keq ge)))
               (trans (cong (\x => minus x leftLen) keq) (sym (fst (snd (finSplitR i (replace {p = \x => (x < leftLen) = False} keq ge))))))

||| O(log n) lookup into a `FastTable`, returning the exact element at `i`.
export
ftAt : {0 a : Type} -> {0 n : Nat} -> {0 xs : Vect n a} -> FastTable xs -> Fin n -> a
ftAt t i = ftAtGo t (finToNat i) i Refl

mutual
  0 ftAtGoIsIndex : {0 a : Type} -> {0 n : Nat} -> {0 xs : Vect n a}
                 -> (t : FastTable xs) -> (k : Nat) -> (i : Fin n) -> (keq : k = finToNat i)
                 -> ftAtGo t k i keq = index i xs
  ftAtGoIsIndex FTEmpty _ FZ _ impossible
  ftAtGoIsIndex FTEmpty _ (FS _) _ impossible
  ftAtGoIsIndex (FT1 x0) _ FZ Refl = Refl
  ftAtGoIsIndex (FT1 _) _ (FS j) _ = absurd j
  ftAtGoIsIndex (FT2 x0 _) _ FZ Refl = Refl
  ftAtGoIsIndex (FT2 _ x1) _ (FS FZ) Refl = Refl
  ftAtGoIsIndex (FT2 _ _) _ (FS (FS j)) _ = absurd j
  ftAtGoIsIndex (FT3 x0 _ _) _ FZ Refl = Refl
  ftAtGoIsIndex (FT3 _ x1 _) _ (FS FZ) Refl = Refl
  ftAtGoIsIndex (FT3 _ _ x2) _ (FS (FS FZ)) Refl = Refl
  ftAtGoIsIndex (FT3 _ _ _) _ (FS (FS (FS j))) _ = absurd j
  ftAtGoIsIndex (FT4 x0 _ _ _) _ FZ Refl = Refl
  ftAtGoIsIndex (FT4 _ x1 _ _) _ (FS FZ) Refl = Refl
  ftAtGoIsIndex (FT4 _ _ x2 _) _ (FS (FS FZ)) Refl = Refl
  ftAtGoIsIndex (FT4 _ _ _ x3) _ (FS (FS (FS FZ))) Refl = Refl
  ftAtGoIsIndex (FT4 _ _ _ _) _ (FS (FS (FS (FS j)))) _ = absurd j
  ftAtGoIsIndex (FTNode leftLen Refl l r) k i keq =
    ftAtBranchIsIndex leftLen Refl l r k i keq (checkBool (k < leftLen))

  0 ftAtBranchIsIndex : {0 a : Type} -> {0 ln, rn : Nat} -> {0 ls : Vect ln a} -> {0 rs : Vect rn a}
                     -> (leftLen : Nat) -> (0 eq : leftLen = ln)
                     -> (l : FastTable ls) -> (r : FastTable rs)
                     -> (k : Nat) -> (i : Fin (ln + rn)) -> (keq : k = finToNat i)
                     -> (bc : BoolCheck (k < leftLen))
                     -> ftAtBranch leftLen eq l r k i keq bc = index i (ls ++ rs)
  ftAtBranchIsIndex leftLen Refl l _ k i keq (IsTrue lt) =
    trans (ftAtGoIsIndex l k (fst (finSplitL i (replace {p = \x => (x < leftLen) = True} keq lt)))
                             (trans keq (sym (fst (snd (finSplitL i (replace {p = \x => (x < leftLen) = True} keq lt)))))))
          (sym (snd (snd (finSplitL i (replace {p = \x => (x < leftLen) = True} keq lt))) ls rs))
  ftAtBranchIsIndex leftLen Refl _ r k i keq (IsFalse ge) =
    trans (ftAtGoIsIndex r (minus k leftLen) (fst (finSplitR i (replace {p = \x => (x < leftLen) = False} keq ge)))
                             (trans (cong (\x => minus x leftLen) keq) (sym (fst (snd (finSplitR i (replace {p = \x => (x < leftLen) = False} keq ge)))))))
          (sym (snd (snd (finSplitR i (replace {p = \x => (x < leftLen) = False} keq ge))) ls rs))

||| Erased proof that `ftAt t i` equals `Data.Vect.index i xs`.
export
0 ftAtIsIndex : {0 a : Type} -> {0 n : Nat} -> {0 xs : Vect n a}
             -> (t : FastTable xs) -> (i : Fin n) -> ftAt t i = index i xs
ftAtIsIndex t i = ftAtGoIsIndex t (finToNat i) i Refl
