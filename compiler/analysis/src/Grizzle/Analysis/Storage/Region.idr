||| The derived relations whose maintenance is implemented: one match region over base relations
||| (selection, projection and join), a set whose head keeps, for each atom, every column of one of its keys as that
||| atom's own column. Each output row is then one binding of the atoms, so the relation is stored keyed (each row
||| once, no count) and its delta is the region's telescoping sum with nothing consolidated across bindings. Any other
||| definition is computed on read, with the construct that keeps it out named.
module Grizzle.Analysis.Storage.Region

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Delta.Shape

%default total

------------------------------------------------------------------------------------------------------------------------
-- What is admitted
------------------------------------------------------------------------------------------------------------------------

||| One atom of a region: a base relation, its heading and its keys (positions in the heading).
public export
record RegionAtom where
  constructor MkRegionAtom
  rel : QualName
  heading : Heading
  keys : NonEmpty (NonEmpty Nat)

||| An admitted definition: its atoms in the rule's order (atom i is the region's row `length atoms - 1 - i`), and the
||| region itself, whose selection and head the maintenance statements spell.
public export
record Region (hd : Heading) where
  constructor MkRegion
  {0 out : List Heading}
  atoms : NonEmpty RegionAtom
  rowAtoms : Atoms [] [] out
  selection : List (Expr out TyBool)
  head : Proj out (attributes hd)
  ||| The head positions copying each atom's kept key: a key of the relation the region proves (each output row is one
  ||| binding, and these columns determine the binding), whatever key the relation declares.
  key : NonEmpty Nat

||| What keeps a definition from being admitted.
public export
data Outside : Type where
  ||| Not one match region: an aggregation, an order, a union, a recursion, a binding or a dependent join.
  NotOneRegion : (construct : String) -> Outside
  ||| A bag head (one row per binding, duplicates kept).
  BagHead : Outside
  ||| An atom reading something other than a base relation (a derived relation, a parameter, constants, a call).
  AtomNotBase : (what : String) -> Outside
  ||| A term reading something other than the region's rows (a parameter, a claim, the transaction's time, a declared
  ||| function).
  ReadsBeyondRows : (what : String) -> Outside
  ||| The head keeps no whole key of this atom: two bindings may give one row, which needs a count.
  DropsKeyOf : QualName -> Outside

||| An admitted definition, or why not.
public export
data Admission : Heading -> Type where
  Admitted : Region hd -> Admission hd
  NotAdmitted : Outside -> Admission hd

------------------------------------------------------------------------------------------------------------------------
-- The columns a term reads, and what else it reads
------------------------------------------------------------------------------------------------------------------------

||| A term's reads: the (row, column) pairs it reads, or the first thing it reads besides its rows.
data Reads = RowColumns (List (Nat, Nat)) | Beyond String

both : Reads -> Reads -> Reads
both (RowColumns a) (RowColumns b) = RowColumns (a ++ b)
both (Beyond w) _ = Beyond w
both _ (Beyond w) = Beyond w

mutual
  exprReads : Expr ctx tp -> Reads
  exprReads (ECol row c) = RowColumns [(rowPos row, colPos c)]
  exprReads (EParam n _) = Beyond ("the parameter " ++ n)
  exprReads (EClaim c f _) = Beyond ("the claim " ++ c ++ "." ++ f)
  exprReads (ELit _ _) = RowColumns []
  exprReads ETransactionTime = Beyond "the transaction's time"
  exprReads (EApply f args) = case fnVolatility f of
    Immutable => argsReads args
    -- A stored row would keep the value the writing session's settings gave it.
    Stable => Beyond "a function whose result depends on the session's settings"
  exprReads (ECall fn _ _) = Beyond ("the declared function " ++ fn)
  exprReads (EAnd a as) = both (exprReads a) (listReads as)
  exprReads (EOr a as) = both (exprReads a) (listReads as)
  exprReads (ENot a) = exprReads a
  exprReads (ECond c a b) = both (exprReads c) (both (exprReads a) (exprReads b))
  exprReads (EIn a _ _) = exprReads a
  exprReads (ESumTag _ a) = exprReads a
  exprReads (ESumField a _ _ _) = exprReads a
  exprReads (ESumMake _ _ args) = namedReads args
  exprReads (ECases a arm arms) = both (exprReads a) (both (armReads arm) (armsReads arms))

  argsReads : Args ctx ts -> Reads
  argsReads ArgNil = RowColumns []
  argsReads (ArgCons e rest) = both (exprReads e) (argsReads rest)

  namedReads : NamedArgs ctx -> Reads
  namedReads NamedNil = RowColumns []
  namedReads (NamedCons _ _ e rest) = both (exprReads e) (namedReads rest)

  listReads : List (Expr ctx tp) -> Reads
  listReads [] = RowColumns []
  listReads (e :: es) = both (exprReads e) (listReads es)

  armReads : CaseArm ctx tp -> Reads
  armReads (MkCaseArm _ e) = exprReads e

  armsReads : List (CaseArm ctx tp) -> Reads
  armsReads [] = RowColumns []
  armsReads (a :: as) = both (armReads a) (armsReads as)

projReads : Proj ctx fs -> Reads
projReads ProjNil = RowColumns []
projReads (ProjCons e rest) = both (exprReads e) (projReads rest)

||| The head's columns copied straight from a row: (row, column) for each output column that is one, by position.
directColumns : Nat -> Proj ctx fs -> List (Nat, (Nat, Nat))
directColumns _ ProjNil = []
directColumns i (ProjCons (ECol row c) rest) = (i, (rowPos row, colPos c)) :: directColumns (S i) rest
directColumns i (ProjCons _ rest) = directColumns (S i) rest

------------------------------------------------------------------------------------------------------------------------
-- Admission
------------------------------------------------------------------------------------------------------------------------

atomOf : List QualName -> Atom [] [] h -> Either Outside RegionAtom
atomOf base (AtomRel (MkRelRef rel hd keys)) =
  if elem rel base then Right (MkRegionAtom rel hd keys)
  else Left (AtomNotBase ("the derived relation " ++ rel.name))
atomOf _ (AtomLet _ _) = Left (AtomNotBase "a bound relation")
atomOf _ (AtomRows p _) = Left (AtomNotBase ("the rows parameter " ++ p))
atomOf _ (AtomValues _ _) = Left (AtomNotBase "constant rows")
atomOf _ (AtomCall fn _ _) = Left (AtomNotBase ("the declared function " ++ fn))

||| The atoms in the rule's order (`Atoms` holds the last atom outermost).
atomsOf : List QualName -> Atoms [] [] out -> Either Outside (List RegionAtom)
atomsOf _ AtomsNil = Right []
atomsOf base (AtomsSnoc rest a) = do
  earlier <- atomsOf base rest
  this <- atomOf base a
  Right (earlier ++ [this])

||| Whether the head copies every column of some key of the atom at `row` straight from that row.

||| Each atom's row: atom i of n is row n - 1 - i.
rowOfAtom : Nat -> Nat -> Nat
rowOfAtom n i = minus (minus n 1) i

||| The head positions copying the first key of the atom at `row` the head keeps whole.
keptKeyOf : List (Nat, (Nat, Nat)) -> Nat -> RegionAtom -> Lookup (NonEmpty Nat)
keptKeyOf direct row a = firstKept (neToList a.keys)
  where
    positionOf : Nat -> Lookup Nat
    positionOf c = mapLookup fst (findFirst (\d => snd d == (row, c)) direct)

    positions : List Nat -> Lookup (List Nat)
    positions [] = Found []
    positions (c :: cs) = case (positionOf c, positions cs) of
      (Found p, Found ps) => Found (p :: ps)
      _ => Missing

    firstKept : List (NonEmpty Nat) -> Lookup (NonEmpty Nat)
    firstKept [] = Missing
    firstKept (MkNonEmpty c cs :: ks) = case positions (c :: cs) of
      Found (p :: ps) => Found (MkNonEmpty p ps)
      _ => firstKept ks

||| Each atom's kept key, in the head's positions, or the first atom whose key the head drops.
keptKeys : List (Nat, (Nat, Nat)) -> Nat -> Nat -> List RegionAtom -> Either QualName (List Nat)
keptKeys _ _ _ [] = Right []
keptKeys direct n i (a :: as) = case keptKeyOf direct (rowOfAtom n i) a of
  Found k => map (neToList k ++) (keptKeys direct n (S i) as)
  Missing => Left a.rel

||| A derived relation's definition, admitted or not. `base` names the base relations.
export
admit : List QualName -> Rel [] [] hd -> Admission hd
admit _ (GroupBy _ _ _ _) = NotAdmitted (NotOneRegion "an aggregation")
admit _ (OrderLimit _ _ _ _ _) = NotAdmitted (NotOneRegion "an order and limit")
admit _ (FacetUnion _ _ _ _) = NotAdmitted (NotOneRegion "a union")
admit _ (Fix _ _ _) = NotAdmitted (NotOneRegion "a recursion")
admit _ (Let _ _ _) = NotAdmitted (NotOneRegion "a bound relation")
admit _ (DJoin _ _ _ _ _) = NotAdmitted (NotOneRegion "a dependent join")
admit _ (Join _ _ _ _ BagHead _) = NotAdmitted BagHead
admit base (Join _ rowAtoms sel proj SetHead _) = case atomsOf base rowAtoms of
  Left why => NotAdmitted why
  Right [] => NotAdmitted (AtomNotBase "no relation (constant rows)")
  Right (a :: as) => case both (listReads sel) (projReads proj) of
    Beyond what => NotAdmitted (ReadsBeyondRows what)
    RowColumns _ =>
      let direct = directColumns 0 proj
          n = length (a :: as)
      in case (keptKeyOf direct (rowOfAtom n 0) a, keptKeys direct n 1 as) of
        (Missing, _) => NotAdmitted (DropsKeyOf a.rel)
        (_, Left rel) => NotAdmitted (DropsKeyOf rel)
        (Found k, Right rest) =>
          Admitted (MkRegion (MkNonEmpty a as) rowAtoms sel proj (MkNonEmpty k.neHead (k.neTail ++ rest)))

------------------------------------------------------------------------------------------------------------------------
-- The delta calculus's view
------------------------------------------------------------------------------------------------------------------------

||| Atom i's leaf in the region's shape: node i + 1 (the region is node 0).
export
leafOf : Nat -> NodeId
leafOf i = S i

||| The atom a leaf node reads: node i + 1 is atom i.
export
atomAt : NodeId -> Lookup Nat
atomAt Z = Missing
atomAt (S i) = Found i

||| The columns of atom i the region reads.
readsOf : Nat -> Nat -> List (Nat, Nat) -> List Col
readsOf n i cols = nub (map snd (filter (\c => fst c == rowOfAtom n i) cols))

||| The arguments that are columns of a row, where every argument is one.
argColumns : Args ctx ts -> Lookup (List (Nat, Nat))
argColumns ArgNil = Found []
argColumns (ArgCons (ECol row c) rest) = mapLookup ((rowPos row, colPos c) ::) (argColumns rest)
argColumns (ArgCons _ _) = Missing

||| A column equality between two rows' columns, as a class of the shape.
equalityClass : Nat -> Expr ctx TyBool -> List (List ColRef)
equalityClass n (EApply (FnCompare CmpEq _) args) = case argColumns args of
  Found [(r1, c1), (r2, c2)] => [[MkColRef (leafOf (rowOfAtom n r1)) c1, MkColRef (leafOf (rowOfAtom n r2)) c2]]
  _ => []
equalityClass _ _ = []

||| The region as the delta calculus reads it: a join (node 0) of one leaf per atom, each reading the columns the
||| selection and the head read of it.
export
shapeOf : Region hd -> OpShape
shapeOf (MkRegion as _ sel proj _) =
  let atoms = neToList as
      n = length atoms
      cols = case both (listReads sel) (projReads proj) of
               RowColumns cs => cs
               Beyond _ => []
  in Join 0 (concatMap (equalityClass n) sel)
       (zipWith (\i, a => Leaf (leafOf i) (Table a.rel a.keys) (readsOf n i cols) []) [0 .. minus n 1] atoms)

||| Each output column's source, where the head copies it from an atom.
export
lineageOf : Region hd -> Lineage
lineageOf (MkRegion as _ _ proj _) =
  let n = length (neToList as) in
  map (\d => (fst d, [MkColRef (leafOf (rowOfAtom n (fst (snd d)))) (snd (snd d))])) (directColumns 0 proj)
