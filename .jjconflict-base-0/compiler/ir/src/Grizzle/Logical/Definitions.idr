||| A set-wise check's derived side read through its definition: the logical IR a derived relation carries
||| (Logical.Build's `Intensional`), never its view.
|||
||| - `readsOf`: which relations a definition reads, and how (positively, under an antijoin's right side, or opaquely,
|||   below an aggregation, an order and limit or a recursion), reading each derived relation it reads through that
|||   relation's own definition. A write changes a side's rows only through these, so the probes a write needs are read
|||   off them (Analysis.Catalogue).
||| - `arrivalsThrough`: the rows a definition gains when rows arrive in a relation it reads positively, one term per
|||   positive occurrence, that occurrence read from the arrivals and every other read from the new state (the delta's
|||   telescoped form: a superset of the rows the write added, each still a row of the definition after it).
||| - `restrictTo`: a definition's rows restricted to those whose given output columns equal a correlation row's,
|||   each equality pushed into the regions that project the column, so every read of the definition is bound by the
|||   correlation row and its relations are sought by their indexes, never scanned.
module Grizzle.Logical.Definitions

import Decidable.Equality
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env

%default total

||| A derived relation's definition as the logical set holds it: its heading and its body.
public export
record DefinitionOf (0 r : Roster) where
  constructor MkDefinitionOf
  defHeading : (Heading r)
  defBody : Rel {r} [] [] defHeading

||| The definitions of a logical set's derived relations, by name.
public export
Definitions : (0 r : Roster) -> Type
Definitions r = TotalMap QualName (DefinitionOf r)

||| Every derived relation's definition of a logical set.
export
definitionsOf : (ls : LogicalSet) -> Definitions (SetRoster ls)
definitionsOf ls = mapFromList (concatMap (\rel => case rel.relDefinition of
    Intensional body => [(relationName rel, MkDefinitionOf (relationHeading rel) body)]
    Extensional _ _ => []) (relationsIR ls))

-- How many definitions a read can pass through: a stratified set reads none of its own through itself, so a read
-- through more definitions than there are is the checker's bug, read opaquely here.
depthOf : Definitions r -> Nat
depthOf d = S (mapSize d)

||| How a definition reads a relation: its rows only ever add rows (positively), only ever remove them (under an
||| antijoin's right side), or either (below an aggregation, an order and limit, a recursion or a let binding).
public export
data ReadHow = ReadsPositively | ReadsNegatively | ReadsOpaquely

export
Eq ReadHow where
  ReadsPositively == ReadsPositively = True
  ReadsNegatively == ReadsNegatively = True
  ReadsOpaquely == ReadsOpaquely = True
  _ == _ = False

||| How a relation is read where the term reading it is read negatively (under an antijoin's right side).
export
negated : ReadHow -> ReadHow
negated ReadsPositively = ReadsNegatively
negated ReadsNegatively = ReadsPositively
negated ReadsOpaquely = ReadsOpaquely

-- How a term reads the let at index `k` of its relation environment: one sign a read, as readsRel signs a relation's
-- (a let bound inside it reads it opaquely, as its own bound is read where its body reads it).
mutual
  letReads : Nat -> ReadHow -> Rel {r} renv c h -> List ReadHow
  letReads k s (Join _ atoms _ _ _ _) = letAtoms k s atoms
  letReads k _ (GroupBy _ input _ _) = letReads k ReadsOpaquely input
  letReads k _ (OrderLimit input _ _) = letReads k ReadsOpaquely input
  letReads k s (FacetUnion a b rest _) = letReads k s a ++ letReads k s b ++ letReadsAll k s rest
  letReads k _ (Fix base arm _) = letReads k ReadsOpaquely base ++ letReads (S k) ReadsOpaquely arm
  letReads k s (Let bound body _) = letReads k ReadsOpaquely bound ++ letReads (S k) s body
  letReads k s (DJoin DAnti left right _ _) = letReads k s left ++ letReads k (negated s) right
  letReads k s (DJoin DSemi left right _ _) = letReads k s left ++ letReads k s right
  letReads k s (DJoin DInner left right _ _) = letReads k s left ++ letReads k s right
  letReads k s (DJoin DMark left right _ _) = letReads k s left ++ letReads k ReadsOpaquely right

  letReadsAll : Nat -> ReadHow -> List (Rel {r} renv c h) -> List ReadHow
  letReadsAll _ _ [] = []
  letReadsAll k s (x :: xs) = letReads k s x ++ letReadsAll k s xs

  letAtoms : Nat -> ReadHow -> Atoms {r} renv c out -> List ReadHow
  letAtoms _ _ AtomsNil = []
  letAtoms k s (AtomsSnoc rest (AtomLet _ (MkLetIx j _))) = (if j == k then [s] else []) ++ letAtoms k s rest
  letAtoms k s (AtomsSnoc rest _) = letAtoms k s rest
  letAtoms k s (AtomsBuiltin rest _ _) = letAtoms k s rest

-- Whether a let's body reads it exactly once, positively: the one shape whose bound's positive reads are the term's, as
-- readsRel signs them (boundHow) and arrivalsThrough carries arrivals through them (replaceRel), so the two never
-- disagree on whether a write makes rows arrive.
boundOnce : List ReadHow -> Bool
boundOnce [ReadsPositively] = True
boundOnce _ = False

-- How a let's bound term is read, where its body reads it `uses` (signed from the body's top) and the let is read `s`:
-- read once, positively, as the let (`boundOnce`: the one read arrivalsThrough carries a bound's arrivals through);
-- every read negative, turned; read twice or more positively, mixed or opaquely, opaquely (rows the body gains from
-- arrivals in the bound pair them with its other reads, which no single arrivals term states). An unread bound reaches
-- no row of the term: read as the let.
boundHow : ReadHow -> List ReadHow -> ReadHow
boundHow s [] = s
boundHow s uses =
  if boundOnce uses then s
  else if all (== ReadsNegatively) uses then negated s
  else ReadsOpaquely

mutual
  readsRel : Nat -> Definitions r -> ReadHow -> Rel {r} renv c h -> List (QualName, ReadHow)
  readsRel f d s (Join _ atoms _ _ _ _) = readsAtoms f d s atoms
  readsRel f d _ (GroupBy _ input _ _) = readsRel f d ReadsOpaquely input
  readsRel f d _ (OrderLimit input _ _) = readsRel f d ReadsOpaquely input
  readsRel f d s (FacetUnion a b rest _) = readsRel f d s a ++ readsRel f d s b ++ readsRels f d s rest
  readsRel f d _ (Fix base arm _) = readsRel f d ReadsOpaquely base ++ readsRel f d ReadsOpaquely arm
  readsRel f d s (Let bound body _) = readsRel f d (boundHow s (letReads 0 ReadsPositively body)) bound ++ readsRel f d s body
  readsRel f d s (DJoin DAnti left right _ _) = readsRel f d s left ++ readsRel f d (negated s) right
  readsRel f d s (DJoin DSemi left right _ _) = readsRel f d s left ++ readsRel f d s right
  readsRel f d s (DJoin DInner left right _ _) = readsRel f d s left ++ readsRel f d s right
  -- a mark reads its right side either way: its rows decide the mark, true or false
  readsRel f d s (DJoin DMark left right _ _) = readsRel f d s left ++ readsRel f d ReadsOpaquely right

  readsRels : Nat -> Definitions r -> ReadHow -> List (Rel {r} renv c h) -> List (QualName, ReadHow)
  readsRels _ _ _ [] = []
  readsRels f d s (r :: rs) = readsRel f d s r ++ readsRels f d s rs

  readsAtoms : Nat -> Definitions r -> ReadHow -> Atoms {r} renv c out -> List (QualName, ReadHow)
  readsAtoms _ _ _ AtomsNil = []
  readsAtoms f d s (AtomsSnoc rest a) = readsAtoms f d s rest ++ readsAtom f d s a
  readsAtoms f d s (AtomsBuiltin rest _ hd) = readsAtoms f d s rest

  readsAtom : Nat -> Definitions r -> ReadHow -> Atom {r} renv c h -> List (QualName, ReadHow)
  readsAtom _ _ s (AtomRel (MkRelRef q _ _ _)) = [(q, s)]
  -- a derived relation Logical.Build built no definition of, or one read through more definitions than there are,
  -- is read opaquely
  readsAtom Z _ _ (AtomDerived (MkDerivedRef q _ _)) = [(q, ReadsOpaquely)]
  readsAtom (S f) d s (AtomDerived (MkDerivedRef q _ _)) = case lookupMap q d of
    Found def => readsRel f d s def.defBody
    Missing => [(q, ReadsOpaquely)]
  readsAtom _ _ _ _ = []

||| The relations a term reads, each with how (a relation read twice is listed twice), through the definition of every
||| derived relation it reads: only relations of the installation's tables are listed.
export
readsOf : Definitions r -> Rel {r} renv c h -> List (QualName, ReadHow)
readsOf d r = readsRel (depthOf d) d ReadsPositively r

||| The relations a side reads, each with how: a derived side's definition's, a table side's itself.
export
sideReadsOf : Definitions r -> QualName -> List (QualName, ReadHow)
sideReadsOf d q = case lookupMap q d of
  Found def => readsOf d def.defBody
  Missing => [(q, ReadsPositively)]

------------------------------------------------------------------------------------------------------------------------
-- Arrivals through a definition
------------------------------------------------------------------------------------------------------------------------

-- A term with its positive reads of `q` counted from `next`: the one numbered `target` read from the let `ix`
-- instead (the term's relation environment holds it), the others kept. The count after the term is returned.
record Replaced {0 r : Roster} (renv : List (Heading r)) (c : List (Heading r)) (h : (Heading r)) where
  constructor MkReplaced
  next : Nat
  term : Rel {r} renv c h

mutual
  replaceRel : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Rel renv c h -> Replaced renv c h
  replaceRel q hq target n ix pos (Join hd atoms sel p sb _) = case replaceAtoms q hq target n ix pos atoms of
    (n', atoms') => MkReplaced n' (mkJoin hd atoms' sel p sb)
  replaceRel q hq target n ix _ (GroupBy hd input g _) =
    let r = replaceRel q hq target n ix False input in MkReplaced r.next (mkGroupBy hd r.term g)
  replaceRel q hq target n ix _ (OrderLimit input spec _) =
    let r = replaceRel q hq target n ix False input in MkReplaced r.next (mkOrderLimit r.term spec)
  replaceRel q hq target n ix pos (FacetUnion a b rest _) =
    let ra = replaceRel q hq target n ix pos a
        rb = replaceRel q hq target ra.next ix pos b
        (n', rest') = replaceRels q hq target rb.next ix pos rest
    in MkReplaced n' (mkFacetUnion ra.term rb.term rest')
  replaceRel q hq target n ix _ (Fix base arm _) =
    let rb = replaceRel q hq target n ix False base
        ra = replaceRel q hq target rb.next (letThin (Drop ThinId) ix) False arm
    in MkReplaced ra.next (mkFix rb.term ra.term)
  replaceRel q hq target n ix pos (Let bound body _) =
    let rb = replaceRel q hq target n ix (pos && boundOnce (letReads 0 ReadsPositively body)) bound
        ry = replaceRel q hq target rb.next (letThin (Drop ThinId) ix) pos body
    in MkReplaced ry.next (mkLet rb.term ry.term)
  replaceRel q hq target n ix pos (DJoin DAnti left right out _) =
    let rl = replaceRel q hq target n ix pos left
        rr = replaceRel q hq target rl.next ix False right
    in MkReplaced rr.next (mkDJoin DAnti rl.term rr.term out)
  replaceRel q hq target n ix pos (DJoin k left right out _) =
    let rl = replaceRel q hq target n ix pos left
        rr = replaceRel q hq target rl.next ix pos right
    in MkReplaced rr.next (mkDJoin k rl.term rr.term out)

  replaceRels : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> List (Rel renv c h)
             -> (Nat, List (Rel renv c h))
  replaceRels _ _ _ n _ _ [] = (n, [])
  replaceRels q hq target n ix pos (r :: rs) =
    let r' = replaceRel q hq target n ix pos r
        (n', rs') = replaceRels q hq target r'.next ix pos rs
    in (n', r'.term :: rs')

  replaceAtoms : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Atoms renv c out
              -> (Nat, Atoms renv c out)
  replaceAtoms _ _ _ n _ _ AtomsNil = (n, AtomsNil)
  replaceAtoms q hq target n ix pos (AtomsSnoc rest a) =
    let (n', rest') = replaceAtoms q hq target n ix pos rest
        (n'', a') = replaceAtom q hq target n' ix pos a
    in (n'', AtomsSnoc rest' a')
  replaceAtoms q hq target n ix pos (AtomsBuiltin rest b hd) =
    let (n', rest') = replaceAtoms q hq target n ix pos rest in (n', AtomsBuiltin rest' b hd)

  replaceAtom : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Atom renv c h -> (Nat, Atom renv c h)
  replaceAtom q hq target n ix True a = case namedRead a of
    Found (r, MkHeadingOf hd) =>
      if r == q
        then (S n, if n == target then (case decEq hq hd of { Yes Refl => AtomLet hq ix; No _ => a }) else a)
        else (n, a)
    Missing => (n, a)
  replaceAtom _ _ _ n _ False a = (n, a)

-- How many positive reads of `q` a term makes directly (not through a definition).
positiveReads : QualName -> (hq : (Heading r)) -> Rel {r} [] [] h -> Nat
positiveReads q hq r = (replaceRel q hq 0 0 (MkLetIx 0 Refl) True (thinLets (Drop ThinId) r)).next

-- 0, 1, .. n - 1.
upTo : Nat -> List Nat
upTo Z = []
upTo (S n) = upTo n ++ [n]

||| The rows a term gains when the rows `arrivals` (of relation `q`, heading `hq`) arrive: one term per positive read of
||| `q`, directly or through a derived relation's definition, that read taken from the arrivals (bound once by a let)
||| and every other read from the new state (a union's, one term per arm reading it: an arm that does not gains no row).
||| Each is closed. Their union holds every row the term gained, and each of their rows is a row of the term after the
||| write.
export
arrivalsThrough : {0 r : Roster} -> {0 h : Heading r} -> Definitions r -> (q : QualName) -> (hq : (Heading r)) -> (arrivals : Rel {r} [] [] hq) -> Rel {r} [] [] h
               -> List (Rel {r} [] [] h)
arrivalsThrough d q hq arrivals t0 = go (depthOf d) q hq arrivals t0
  where
    -- the term with its `i`th positive read of `rel` (heading `hr`) taken from `delta`, a union's arm by arm: an arm
    -- that does not read `delta` gains no row when it arrives, so only the arm that reads it is kept
    plug : (rel : QualName) -> (hr : (Heading r)) -> Rel {r} [] [] hr -> Rel {r} [] [] h' -> Nat -> List (Rel {r} [] [] h')
    plug rel hr delta t i = case (replaceRel rel hr i 0 (MkLetIx 0 Refl) True (thinLets (Drop ThinId) t)).term of
      FacetUnion a b rest _ => concatMap reading (a :: b :: rest)
      body => [mkLet delta body]
      where
        reading : Rel {r} [hr] [] h' -> List (Rel {r} [] [] h')
        reading arm = case dropLet arm of
          Dropped _ => []
          ReadsLet => [mkLet delta arm]

    -- every derived relation a term reads directly, by name, once each
    derivedRead : Rel {r} [] [] h' -> List (QualName, (DefinitionOf r))
    derivedRead t = concatMap (\(n, def) => if positiveReads n def.defHeading t > 0 then [(n, def)] else []) (mapToList d)

    go : Nat -> (q : QualName) -> (hq : (Heading r)) -> Rel {r} [] [] hq -> Rel {r} [] [] h' -> List (Rel {r} [] [] h')
    go f q hq arrivals t =
      concatMap (plug q hq arrivals t) (upTo (positiveReads q hq t))
        ++ (case f of
              Z => []
              S f' => concatMap (\(n, def) =>
                        concatMap (\delta => concatMap (plug n def.defHeading delta t) (upTo (positiveReads n def.defHeading t)))
                                  (go f' q hq arrivals def.defBody))
                        (derivedRead t))

------------------------------------------------------------------------------------------------------------------------
-- A definition bound by a correlation row
------------------------------------------------------------------------------------------------------------------------

-- Each found, or Missing.
allFound : (a -> Lookup b) -> List a -> Lookup (List b)
allFound _ [] = Found []
allFound f (x :: xs) = case (f x, allFound f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

-- An output column of a region read off its projection.
projOf : Proj {r} ctx (attributes hd) -> ColIx hd t -> Expr ctx t
projOf p (MkColIx pos _ prf) = projAt p pos prf

-- A correlation row seen from inside a region: past the region's own atoms.
liftRow : Atoms {r} renv c out -> RowIx c ch -> RowIx out ch
liftRow AtomsNil ri = ri
liftRow (AtomsSnoc rest _) ri = case liftRow rest ri of
  MkRowIx p prf => MkRowIx (S p) prf
liftRow (AtomsBuiltin rest _ hd) r = case liftRow rest r of
  MkRowIx p prf => MkRowIx (S p) prf

-- `out column = correlation column`, over a region's row context, the correlation row `r` of heading `ch`.
equalityAt : (hd : (Heading r)) -> Proj {r} out (attributes hd) -> (ch : (Heading r)) -> RowIx out ch -> (Nat, Nat)
          -> Lookup (Expr out TyBool)
equalityAt hd p ch ri (o, cc) = case (lookupColAt hd o, lookupColAt ch cc) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  (ColFound t oc, ColFound tc ci) => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (projOf p oc), MkAnyExpr tc (ECol ri ci)] of
    Found e => case asTyped TyBool e of
      IsTyped b => Found b
      NotTyped _ => Missing
    Missing => Missing
  _ => Missing

||| A term's rows restricted to those whose output columns equal columns of the correlation row `r` (of heading `ch`):
||| each pair (output column, correlation column) an equality pushed into every region projecting the output column
||| (each arm of a union, the left side of a semijoin or antijoin). A term with another operator on that path (an
||| aggregation, an order and limit, a recursion, a let, a lateral join) has no such form: Missing.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (ColFound t oc, ColFound tc ci) => compareMet CmpEq (MkAnyExpr t (projOf p oc)) (MkAnyExpr tc (ECol ri ci))
  _ => Missing

||| The column of the one relation a region reads that an output column of it projects, where it projects one plainly.
plainColumn : (hd : Heading r) -> Proj {r} (th :: ctx) (attributes hd) -> Nat -> Lookup Nat
plainColumn hd p o = case lookupColAt hd o of
  ColFound _ c => case projOf p c of
    ECol (MkRowIx Z _) (MkColIx pos _ _) => Found pos
    _ => Missing
  ColMissing => Missing

||| A term's rows restricted to those whose output columns equal columns of the correlation row `r` (of heading `ch`):
||| each pair (output column, correlation column) an equality pushed into every region projecting the output column
||| (each arm of a union, the left side of a semijoin or antijoin, the bound of a let its body reads as one region
||| projecting a paired column plainly from the let's row, there at that column; a pair the body projects otherwise, a
||| literal, restricted in the body). A term with another operator on that path (an aggregation, an order and limit, a
||| recursion, any other let, a lateral join) has no such form: Missing.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
restrictTo : (ch : (Heading r)) -> RowIx {r} c ch -> List (Nat, Nat) -> Rel {r} renv c h -> Lookup (Rel renv c h)
restrictTo ch ri pairs (Join hd atoms sel p sb _) =
  mapLookup (\eqs => mkJoin hd atoms (sel ++ eqs) p sb) (allFound (equalityAt hd p ch (liftRow atoms ri)) pairs)
restrictTo ch ri pairs (FacetUnion a b rest _) =
  case (restrictTo ch ri pairs a, restrictTo ch ri pairs b, restrictAll rest) of
    (Found a', Found b', Found rest') => Found (mkFacetUnion a' b' rest')
    _ => Missing
  where
    restrictAll : List (Rel {r} renv c h) -> Lookup (List (Rel renv c h))
    restrictAll [] = Found []
    restrictAll (x :: xs) = case (restrictTo ch ri pairs x, restrictAll xs) of
      (Found x', Found xs') => Found (x' :: xs')
      _ => Missing
restrictTo ch ri pairs (DJoin DSemi left right SemiOut _) = mapLookup (\l => mkDJoin DSemi l right SemiOut) (restrictTo ch ri pairs left)
restrictTo ch ri pairs (DJoin DAnti left right AntiOut _) = mapLookup (\l => mkDJoin DAnti l right AntiOut) (restrictTo ch ri pairs left)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- a let read by one region over it alone (a correlated region's rule, `let cur = (B ▷ T ..) in π (cur)`): each pair
-- whose output column the body projects as a column of the let's row restricted in the bound at that column, so it binds
-- the bound's own seeks; any other pair (a literal the body projects) restricted in the body
restrictTo ch ri pairs (Let bound body@(Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ p _ _) _) =
  let through = filterMapLookup (\(o, c) => mapLookup (\j => (j, c)) (plainColumn hd p o)) pairs
      stay = filter (\(o, _) => not (isFound (plainColumn hd p o))) pairs
  in case (restrictTo ch ri through bound, restrictTo ch ri stay body) of
       (Found b, Found y) => Found (mkLet b y)
       _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
restrictTo _ _ _ _ = Missing

------------------------------------------------------------------------------------------------------------------------
-- Derived reads bound as lets
------------------------------------------------------------------------------------------------------------------------

mutual
  -- A term with every read of derived relation `q` by its name read from the let `ix` instead.
  readFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Rel {r} renv c h -> Rel {r} renv c h
  readFromLet q hq ix (Join hd atoms sel p sb _) = mkJoin hd (atomsFromLet q hq ix atoms) sel p sb
  readFromLet q hq ix (GroupBy hd input g _) = mkGroupBy hd (readFromLet q hq ix input) g
  readFromLet q hq ix (OrderLimit input spec _) = mkOrderLimit (readFromLet q hq ix input) spec
  readFromLet q hq ix (FacetUnion a b rest _) = mkFacetUnion (readFromLet q hq ix a) (readFromLet q hq ix b) (armsFromLet q hq ix rest)
  readFromLet q hq ix (Fix base arm _) = mkFix (readFromLet q hq ix base) (readFromLet q hq (letThin (Drop ThinId) ix) arm)
  readFromLet q hq ix (Let bound body _) = mkLet (readFromLet q hq ix bound) (readFromLet q hq (letThin (Drop ThinId) ix) body)
  readFromLet q hq ix (DJoin k left right out _) = mkDJoin k (readFromLet q hq ix left) (readFromLet q hq ix right) out

  armsFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> List (Rel {r} renv c h) -> List (Rel {r} renv c h)
  armsFromLet _ _ _ [] = []
  armsFromLet q hq ix (a :: as) = readFromLet q hq ix a :: armsFromLet q hq ix as

  atomsFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Atoms {r} renv c out -> Atoms {r} renv c out
  atomsFromLet _ _ _ AtomsNil = AtomsNil
  atomsFromLet q hq ix (AtomsSnoc rest a) = AtomsSnoc (atomsFromLet q hq ix rest) (atomFromLet q hq ix a)
  atomsFromLet q hq ix (AtomsBuiltin rest b hd) = AtomsBuiltin (atomsFromLet q hq ix rest) b hd

  atomFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Atom {r} renv c h -> Atom {r} renv c h
  atomFromLet q hq ix a@(AtomDerived (MkDerivedRef n hd _)) =
    if n == q then (case decEq hq hd of { Yes Refl => AtomLet hq ix; No _ => a }) else a
  atomFromLet _ _ _ a = a

||| A closed term with each derived relation it reads by its name (a test's inner side: Check.Program unfolds a rule's
||| positive read into the rule) bound once by a let of its definition, every such read reading the let: a planner reads
||| a derived relation only through its definition, as a statement of its own. The definitions' own reads by name are
||| bound the same way, round by round to the definitions' depth.
export
bindDerivedReads : Definitions r -> Rel {r} [] [] h -> Rel {r} [] [] h
bindDerivedReads {r} d t0 = rounds (depthOf d) t0
  where
    bindOne : Rel {r} [] [] h' -> (QualName, DefinitionOf r) -> Rel {r} [] [] h'
    bindOne t (q, def) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      if elem q (relationsRead t)
=======
      if elem q (derivedReadsByName t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      if elem q (derivedReadsByName t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      if elem q (derivedReadsByName t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        then mkLet def.defBody (readFromLet q def.defHeading (MkLetIx 0 Refl) (thinLets (Drop ThinId) t))
        else t

    rounds : Nat -> Rel {r} [] [] h' -> Rel {r} [] [] h'
    rounds Z t = t
    rounds (S f) t = rounds f (foldl bindOne t (mapToList d))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The column of the one relation a region reads that an output column of it projects, where it projects one plainly.
plainColumn : (hd : Heading r) -> Proj {r} [th] (attributes hd) -> Nat -> Lookup Nat
plainColumn hd p o = case lookupColAt hd o of
  ColFound _ c => case projOf p c of
    ECol (MkRowIx Z _) (MkColIx pos _ _) => Found pos
    _ => Missing
  ColMissing => Missing

||| Where a definition's arms take some of its output columns from: for a definition whose every arm is one region over
||| one relation (one such region, or a union of them, the parent forms Plan.Catalogue's probes seek arm by arm), each
||| arm's relation with, for each output column asked, in order, the column of that relation the arm projects it from.
||| Missing where an arm reads anything else or projects an asked column from no plain column of its relation, so its
||| rows at the asked values are no rows of its relation at given columns.
export
armColumns : NonEmpty Nat -> Rel {r} [] [] h -> Lookup (List (QualName, NonEmpty Nat))
armColumns outs (Join hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ p _ _) =
  mapLookup (\cs => [(q, cs)]) (neFound (plainColumn hd p) outs)
  where
    neFound : (Nat -> Lookup Nat) -> NonEmpty Nat -> Lookup (NonEmpty Nat)
    neFound f (MkNonEmpty x xs) = case (f x, allFound f xs) of
      (Found y, Found ys) => Found (MkNonEmpty y ys)
      _ => Missing
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The column of the aggregated row a grouping's output column `o` is grouped by, where it is a grouping term that is a
-- plain column of that row; an aggregate, or a term beyond a column, is none.
groupKeyColumn : (fs : List (Attribute r)) -> Grouping {r} (inner :: ctx) fs -> Nat -> Lookup Nat
groupKeyColumn [] GroupNil _ = Missing
groupKeyColumn (_ :: _) (GroupKey (ECol (MkRowIx Z _) (MkColIx c _ _)) _) Z = Found c
groupKeyColumn (_ :: _) (GroupKey _ _) Z = Missing
groupKeyColumn (_ :: _) (GroupAgg _ _ _ _) Z = Missing
groupKeyColumn (_ :: fs) (GroupKey _ rest) (S o) = groupKeyColumn fs rest o
groupKeyColumn (_ :: fs) (GroupAgg _ _ _ rest) (S o) = groupKeyColumn fs rest o

-- The column of an existence test's one relation (row 0 of its region) a conjunct equates to column `j` of the tested
-- row (row 1): `t.c = l.j` either way round.
testedColumn : List (Expr {r} (th :: l :: ctx) TyBool) -> Nat -> Lookup Nat
testedColumn [] _ = Missing
testedColumn (c :: rest) j = case equalityRead c of
    EqualityOf (ECol (MkRowIx a _) (MkColIx ca _ _)) (ECol (MkRowIx b _) (MkColIx cb _ _)) => case (a, b) of
      (Z, S Z) => if cb == j then Found ca else testedColumn rest j
      (S Z, Z) => if ca == j then Found cb else testedColumn rest j
      _ => testedColumn rest j
    _ => testedColumn rest j

-- Each found, or Missing.
neFound : (Nat -> Lookup Nat) -> NonEmpty Nat -> Lookup (NonEmpty Nat)
neFound f (MkNonEmpty x xs) = case (f x, allFound f xs) of
  (Found y, Found ys) => Found (MkNonEmpty y ys)
  _ => Missing

-- A region under one existence test: the region's columns, and the test's one relation at the columns its conjuncts
-- equate to the region's asked ones.
testedColumns : NonEmpty Nat -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> Lookup (List (QualName, NonEmpty Nat))

||| Where a definition's arms take some of its output columns from: each relation an arm reads, with, for each output
||| column asked, in order, the column of that relation the arm holds it at. An arm is one region over one relation (its
||| projection's plain column); a let read by one region over it alone (the bound's, at the let column the region
||| projects); a region under existence tests (the region's, and each test's one relation at the column its conjuncts
||| equate to the tested row's: `Pull ▷ PullTest` keyed where PullTest's conjuncts equate its columns to Pull's); an
||| aggregation over one relation (the group key's column); or a union of such arms. Missing where an arm reads
||| anything else or holds an asked column at no plain column of a relation it reads, so its rows at the asked values
||| are no rows of its relations at given columns.
export
armColumns : NonEmpty Nat -> Rel {r} renv cenv h -> Lookup (List (QualName, NonEmpty Nat))
armColumns outs (Join hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ p _ _) =
  mapLookup (\cs => [(q, cs)]) (neFound (plainColumn hd p) outs)
armColumns outs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx 0 _))) _ p _ _) _) =
  case neFound (plainColumn hd p) outs of
    Found js => armColumns js bound
    Missing => Missing
armColumns outs (DJoin DSemi left right SemiOut _) = testedColumns outs left right
armColumns outs (DJoin DAnti left right AntiOut _) = testedColumns outs left right
armColumns outs (GroupBy hd (Join inner (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ p _ _) g _) =
  case neFound (groupKeyColumn (attributes hd) g) outs of
    Found cs => mapLookup (\qs => [(q, qs)]) (neFound (plainColumn inner p) cs)
    Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
armColumns outs (FacetUnion a b rest _) = case (armColumns outs a, armColumns outs b, allArms rest) of
    (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
    _ => Missing
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    allArms : List (Rel {r} [] [] h) -> Lookup (List (QualName, NonEmpty Nat))
=======
    allArms : List (Rel {r} renv cenv h) -> Lookup (List (QualName, NonEmpty Nat))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    allArms : List (Rel {r} renv cenv h) -> Lookup (List (QualName, NonEmpty Nat))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    allArms : List (Rel {r} renv cenv h) -> Lookup (List (QualName, NonEmpty Nat))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    allArms [] = Found []
    allArms (x :: xs) = case (armColumns outs x, allArms xs) of
      (Found y, Found ys) => Found (y ++ ys)
      _ => Missing
armColumns _ _ = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

testedColumns outs left (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) sel _ _ _) =
  case (armColumns outs left, neFound (testedColumn sel) outs) of
    (Found ls, Found ts) => Found (ls ++ [(q, ts)])
    _ => Missing
testedColumns _ _ _ = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
