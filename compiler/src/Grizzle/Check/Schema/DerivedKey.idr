||| Why a derived relation's declared key holds: the proof over its body, or none. Owner N-DERIVED.
|||
||| A derived relation's declared key becomes a functional dependency of every read over it, so it must hold of every
||| state the body can compute. This module decides it from the body and the keys of the relations the body reads, and
||| answers the proof it found; a key no proof gives is refused by its caller (DerivedKeyNotImplied).
|||
||| - A body of value tuples: the key holds where no two tuples agree on it and differ elsewhere, decided on the
|||   literals themselves (`TuplesDistinct`). A literal whose spelling is not its value's one spelling (a decimal, a
|||   typed literal) decides nothing, so a key over one is proved only where the tuples differ elsewhere on the key.
||| - A union of rules (`ArmsDetermine`): every arm determines its whole head from the key, and every two arms are
|||   disjoint on it.
|||   - An arm determines a head from the key by the functional dependencies its body proves: the key's own heads;
|||     every attribute an atom binds to a literal, or the selection equates with one; the equalities its bindings and
|||     selection state between atoms' attributes; and each key of an atom's relation (its declared key, a derived
|||     source's admitted key, and every key constraint, a key over selected rows where the atom pins the attributes its
|||     selection reads to literals it picks), which determines the whole atom. A literal head is determined; a computed
|||     head is determined where every attribute it reads is (it reads no relation, parameter, claim or clock). An arm
|||     that aggregates groups its rows by its term heads, so its aggregates are determined where its term heads are.
|||   - Two arms are disjoint on the key where a key head is a distinct literal in each (`ByLiteral`); where one arm's
|||     antijoin excludes every row of an atom of the other that agrees with it on the key (`ByAntijoin`: each binding
|||     either a key head the two arms read the same attribute of the relation for, or a literal the other arm pins that
|||     attribute to); or where both arms read one keyed relation, that relation's key lies within the key's heads read
|||     the same way in both, and the two atoms pin one attribute to distinct literals, so no row of it is read by both
|||     (`BySharedKey`).
||| - A least fixpoint: only its whole heading, decided by its caller.
|||
||| Everything here is sound and incomplete: an equality, key or exclusion it does not see is no proof, and the key is
||| refused. Arms are compared pairwise and each closure is a fixpoint over the arm's equalities and atoms, polynomial
||| in the body's size, decided once at check time.
module Grizzle.Check.Schema.DerivedKey

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Desc.Ast
import public Grizzle.Check.Schema.ValueRows

%default total

------------------------------------------------------------------------------------------------------------------------
-- Sources and their keys
------------------------------------------------------------------------------------------------------------------------

||| A subject constrained by a partial key's selection: an attribute of the relation, or the tag of a sum-typed
||| attribute.
public export
data KeySubject = AttrSubj Name | SumTagSubj Name

export
Eq KeySubject where
  AttrSubj a == AttrSubj b = a == b
  SumTagSubj a == SumTagSubj b = a == b
  _ == _ = False

||| A key of a relation a body reads: its attributes, over the rows its domain picks: every row (no domain), or only
||| those whose named subjects each hold one of the listed literals (a key over selected rows).
public export
record SourceKey where
  constructor MkSourceKey
  attributes : NonEmpty Name
  domain : List (KeySubject, NonEmpty ValueDesc)

||| The keys of the relation a body names, by its name: none for a name no single relation holds.
public export
SourceKeys : Type
SourceKeys = Name -> List SourceKey

------------------------------------------------------------------------------------------------------------------------
-- Literals
------------------------------------------------------------------------------------------------------------------------

||| Whether two literals hold one value, decided on their spellings: a text, an integer (one spelling, isIntegerText)
||| and a boolean decide; any other pair decides nothing.
public export
data LiteralsAre = SameValue | DistinctValues | Undecided

export
literalsAre : ValueDesc -> ValueDesc -> LiteralsAre
literalsAre (ValueText a) (ValueText b) = if a == b then SameValue else DistinctValues
literalsAre (ValueTyped (TypeEnum e _) a) (ValueTyped (TypeEnum f _) b) = if e == f then (if a == b then SameValue else DistinctValues) else Undecided
literalsAre (ValueTyped (TypeRefinement r1) a) (ValueTyped (TypeRefinement r2) b) = if r1 == r2 && a == b then SameValue else Undecided
literalsAre (ValueInteger a) (ValueInteger b) = if a.text == b.text then SameValue else DistinctValues
literalsAre (ValueBoolean a) (ValueBoolean b) = if a == b then SameValue else DistinctValues
literalsAre _ _ = Undecided

isSame : LiteralsAre -> Bool
isSame SameValue = True
isSame _ = False

isDistinct : LiteralsAre -> Bool
isDistinct DistinctValues = True
isDistinct _ = False

------------------------------------------------------------------------------------------------------------------------
-- The proof
------------------------------------------------------------------------------------------------------------------------

||| Why two arms (by their places in the union) share no key.
public export
data ArmsDisjoint : Type where
  ||| The key head `head` is a distinct literal in each.
  ByLiteral : (left : Nat) -> (right : Nat) -> (head : Name) -> ArmsDisjoint
  ||| `excluding`'s antijoin on `relation` excludes every row of the other arm's atom over it.
  ByAntijoin : (excluding : Nat) -> (other : Nat) -> (relation : Name) -> ArmsDisjoint
  ||| Both arms read one row of `relation` by a key within the key's heads, pinned to distinct literals.
  BySharedKey : (left : Nat) -> (right : Nat) -> (relation : Name) -> ArmsDisjoint

||| What proves a derived body's key.
public export
data KeyProof : Type where
  ||| A body of value tuples, no two agreeing on the key and differing elsewhere.
  TuplesDistinct : KeyProof
  ||| A union of rules, each arm determining its head from the key, every two arms disjoint on it.
  ArmsDetermine : (disjoint : List ArmsDisjoint) -> KeyProof

------------------------------------------------------------------------------------------------------------------------
-- Value tuples
------------------------------------------------------------------------------------------------------------------------

-- The values of a tuple at the heading's positions named.
valuesAt : List Nat -> List ValueDesc -> List ValueDesc
valuesAt ps t = concatMap (\p => case drop p t of { (v :: _) => [v]; [] => [] }) ps

-- Two tuples either differ on the key (some position distinct) or are one tuple (every position the same value).
tuplesCompatible : List Nat -> List Nat -> List ValueDesc -> List ValueDesc -> Bool
tuplesCompatible key rest a b =
  any isDistinct (zipWith literalsAre (valuesAt key a) (valuesAt key b))
    || all isSame (zipWith literalsAre (valuesAt (key ++ rest) a) (valuesAt (key ++ rest) b))

-- Every pair of tuples compatible.
pairwise : (a -> a -> Bool) -> List a -> Bool
pairwise _ [] = True
pairwise f (x :: xs) = all (f x) xs && pairwise f xs

||| Whether value tuples over `heading` hold `key`.
export
tuplesHoldKey : List Name -> List Name -> List (List ValueDesc) -> Bool
tuplesHoldKey heading key tuples =
  let positions = map fst (filter (\(_, h) => elem h key) (zip [0 .. length heading] heading))
      others = map fst (filter (\(_, h) => not (elem h key)) (zip [0 .. length heading] heading))
  in pairwise (tuplesCompatible positions others) tuples

------------------------------------------------------------------------------------------------------------------------
-- One arm's functional dependencies
------------------------------------------------------------------------------------------------------------------------

||| An attribute of an atom of an arm: the atom's place and the attribute's name.
public export
Var : Type
Var = (Nat, Name)

||| What one arm of a union of rules states, as key inference and the tuple prover read it.
public export
record Arm where
  constructor MkArm
  -- the arm's atoms: each one's relation name (a relation source), else none
  sources : List (Lookup Name)
  -- equalities between attributes of its atoms
  equal : List (Var, Var)
  -- attributes pinned to a literal
  pinned : List (Var, ValueDesc)
  -- subjects constrained to a non-empty set of literals (`IN`, `sumTag = ...`, bare bools)
  inSets : List ((Nat, KeySubject), NonEmpty ValueDesc)
  -- the antijoins of its selection: the relation and the bindings
  antijoins : List (Name, List BindingDesc)
  -- the semijoins of its selection: the relation and the bindings
  semijoins : List (Name, List BindingDesc)
  -- its heads, by name
  heads : List (Name, HeadDesc)

sourceName : SourceDesc -> Lookup Name
sourceName (SourceRelation n) = Found n
sourceName _ = Missing

-- An atom's binding read as an equality or a pin of the atom's attribute.
bindingFacts : Nat -> BindingDesc -> (List (Var, Var), List (Var, ValueDesc), List ((Nat, KeySubject), NonEmpty ValueDesc))
bindingFacts j (MkBinding a (ExprAttribute i b)) = ([((j, a), (i.value, b))], [], [])
bindingFacts j (MkBinding a (ExprLiteral v)) = ([], [((j, a), v)], [])
bindingFacts _ _ = ([], [], [])

mutual
  -- A selection conjunct read as equalities, pins and literal-set constraints; anything else filters only.
  conjunctFacts : ExprDesc -> (List (Var, Var), List (Var, ValueDesc), List ((Nat, KeySubject), NonEmpty ValueDesc))
  conjunctFacts (ExprCompare CompareEq (ExprAttribute i a) (ExprAttribute j b)) = ([((i.value, a), (j.value, b))], [], [])
  conjunctFacts (ExprCompare CompareEq (ExprAttribute i a) (ExprLiteral v)) = ([], [((i.value, a), v)], [])
  conjunctFacts (ExprCompare CompareEq (ExprLiteral v) (ExprAttribute i a)) = ([], [((i.value, a), v)], [])
  conjunctFacts (ExprCompare CompareEq (ExprSumTag (ExprAttribute i a)) (ExprLiteral v)) = ([], [], [((i.value, SumTagSubj a), MkNonEmpty v [])])
  conjunctFacts (ExprCompare CompareEq (ExprLiteral v) (ExprSumTag (ExprAttribute i a))) = ([], [], [((i.value, SumTagSubj a), MkNonEmpty v [])])
  conjunctFacts (ExprIn (ExprAttribute i a) (MkNonEmpty v [])) = ([], [((i.value, a), v)], [((i.value, AttrSubj a), MkNonEmpty v [])])
  conjunctFacts (ExprIn (ExprAttribute i a) vs) = ([], [], [((i.value, AttrSubj a), vs)])
  conjunctFacts (ExprIn (ExprSumTag (ExprAttribute i a)) vs) = ([], [], [((i.value, SumTagSubj a), vs)])
  conjunctFacts (ExprAttribute i a) = ([], [((i.value, a), ValueBoolean True)], [])
  conjunctFacts (ExprAnd (MkNonEmpty x xs)) =
    let (e, p, ins) = conjunctFacts x
        (es, ps, inss) = conjunctsFacts xs
     in (e ++ es, p ++ ps, ins ++ inss)
  conjunctFacts _ = ([], [], [])

  conjunctsFacts : List ExprDesc -> (List (Var, Var), List (Var, ValueDesc), List ((Nat, KeySubject), NonEmpty ValueDesc))
  conjunctsFacts [] = ([], [], [])
  conjunctsFacts (c :: cs) =
    let (e, p, ins) = conjunctFacts c
        (es, ps, inss) = conjunctsFacts cs
     in (e ++ es, p ++ ps, ins ++ inss)

antijoinOf : ExprDesc -> List (Name, List BindingDesc)
antijoinOf (ExprAntijoin (SourceRelation n) bs) = [(n, bs)]
antijoinOf _ = []

semijoinOf : ExprDesc -> List (Name, List BindingDesc)
semijoinOf (ExprSemijoin (SourceRelation n) bs) = [(n, bs)]
semijoinOf _ = []

export
armOf : RuleDesc -> Arm
armOf r =
  let atoms = zip [0 .. length r.atoms] r.atoms
      fromAtoms = map (\(j, a) => foldl (\(es, ps, ins), b => let (e, p, i) = bindingFacts j b in (es ++ e, ps ++ p, ins ++ i)) ([], [], []) a.bindings) atoms
      fromSel = map conjunctFacts r.selection
      facts = fromAtoms ++ fromSel
  in MkArm (map (\a => sourceName a.source) r.atoms)
           (concatMap (\(e, _, _) => e) facts)
           (concatMap (\(_, p, _) => p) facts)
           (concatMap (\(_, _, ins) => ins) facts)
           (concatMap antijoinOf r.selection)
           (concatMap semijoinOf r.selection)
           (map (\p => (p.name, p.head)) (neToList r.projection))

-- The attributes a computed term reads, where it reads only attributes of the arm's atoms and literals through
-- built-in functions: a function of them.
mutual
  termVars : ExprDesc -> Lookup (List Var)
  termVars (ExprAttribute i a) = Found [(i.value, a)]
  termVars (ExprLiteral _) = Found []
  termVars (ExprCompute _ args) = termsVars args
  termVars (ExprCompare _ l r) = bothVars (termVars l) (termVars r)
  termVars (ExprAnd (MkNonEmpty x xs)) = bothVars (termVars x) (termsVars xs)
  termVars (ExprOr (MkNonEmpty x xs)) = bothVars (termVars x) (termsVars xs)
  termVars (ExprNot x) = termVars x
  termVars (ExprCond x a b) = bothVars (termVars x) (bothVars (termVars a) (termVars b))
  termVars (ExprBetween x lo hi) = bothVars (termVars x) (bothVars (termVars lo) (termVars hi))
  termVars (ExprIn x _) = termVars x
  termVars (ExprCast _ x) = termVars x
  termVars (ExprSumTag x) = termVars x
  termVars (ExprSumAttribute x _ _) = termVars x
  termVars _ = Missing

  termsVars : List ExprDesc -> Lookup (List Var)
  termsVars [] = Found []
  termsVars (x :: xs) = bothVars (termVars x) (termsVars xs)

  bothVars : Lookup (List Var) -> Lookup (List Var) -> Lookup (List Var)
  bothVars (Found a) (Found b) = Found (a ++ b)
  bothVars _ _ = Missing

-- Whether an atom constrains subject `s` within the literals `vs`.
pinnedAmong : Arm -> Nat -> KeySubject -> NonEmpty ValueDesc -> Bool
pinnedAmong arm j s vs =
  (case s of
     AttrSubj a => any (\((i, b), v) => i == j && b == a && any (\w => isSame (literalsAre v w)) (neToList vs)) arm.pinned
     SumTagSubj _ => False)
  || any (\((i, s'), ws) => i == j && s' == s && all (\v => any (\w => isSame (literalsAre v w)) (neToList vs)) (neToList ws)) arm.inSets

-- The keys of atom `j` that hold of the rows it reads: every key with no domain, and each key over selected rows
-- whose every selected attribute the atom pins to a literal the key's selection picks.
atomKeys : SourceKeys -> Arm -> Nat -> Lookup Name -> List (NonEmpty Name)
atomKeys _ _ _ Missing = []
atomKeys keys arm j (Found n) =
  map (.attributes) (filter (\k => all (\(a, vs) => pinnedAmong arm j a vs) k.domain) (keys n))

-- The closure: the attributes and the whole atoms the seeds determine, to a fixpoint (each round adds one at least,
-- so the attributes the equalities name and the atoms bound the rounds).
record Determined where
  constructor MkDetermined
  vars : List Var
  atoms : List Nat

isDet : Determined -> Var -> Bool
isDet d v = elem v d.vars || elem (fst v) d.atoms

closure : SourceKeys -> Arm -> List Var -> Determined
closure keys arm seeds = go (S (2 * length arm.equal + length arm.sources)) (MkDetermined (nub (seeds ++ map fst arm.pinned)) [])
  where
    indexedSources : List (Nat, Lookup Name)
    indexedSources = zip [0 .. length arm.sources] arm.sources

    go : Nat -> Determined -> Determined
    go Z d = d
    go (S fuel) d =
      let viaEq = concatMap (\(a, b) => if isDet d a && not (isDet d b) then [b]
                                         else if isDet d b && not (isDet d a) then [a] else []) arm.equal
          viaKey = concatMap (\(j, src) => if elem j d.atoms then []
                                             else if any (\k => all (\a => isDet d (j, a)) (neToList k)) (atomKeys keys arm j src)
                                               then [j] else []) indexedSources
      in case (viaEq, viaKey) of
           ([], []) => d
           _ => go fuel (MkDetermined (nub (d.vars ++ viaEq)) (nub (d.atoms ++ viaKey)))

||| Whether `v` and `w` are one attribute of the arm by its equalities (a reachability over them).
export
sameVar : Arm -> Var -> Var -> Bool
sameVar arm v w = v == w || elem w (reach (S (length arm.equal)) [v] [v])
  where
    reach : Nat -> List Var -> List Var -> List Var
    reach Z seen _ = seen
    reach (S fuel) seen frontier =
      let next = nub (concatMap (\(a, b) => (if elem a frontier && not (elem b seen) then [b] else [])
                                         ++ (if elem b frontier && not (elem a seen) then [a] else [])) arm.equal)
      in case next of
           [] => seen
           _ => reach fuel (seen ++ next) next

-- The attribute a head reads, where it is an attribute.
headVar : HeadDesc -> Lookup Var
headVar (HeadTerm (ExprAttribute i a)) = Found (i.value, a)
headVar _ = Missing

headLiteral : HeadDesc -> Lookup ValueDesc
headLiteral (HeadTerm (ExprLiteral v)) = Found v
headLiteral _ = Missing

isAggregate : HeadDesc -> Bool
isAggregate (HeadTerm _) = False
isAggregate HeadCount = True
isAggregate HeadCountNatural = True
isAggregate (HeadAggregate _ _) = True

-- Whether the arm determines every head from the key's heads.
armDetermines : SourceKeys -> List Name -> Arm -> Bool
armDetermines keys key arm =
  let seeds = concatMap (\(n, h) => if elem n key then (case headVar h of { Found v => [v]; Missing => [] }) else []) arm.heads
      d = closure keys arm seeds
      termDet = \(n, h) => elem n key || (case h of
                  HeadTerm e => (case termVars e of { Found vs => all (isDet d) vs; Missing => False })
                  _ => False)
      terms = filter (not . isAggregate . snd) arm.heads
  in all termDet terms

lookupHead : Name -> Arm -> Lookup HeadDesc
lookupHead n arm = case filter (\(m, _) => m == n) arm.heads of
  ((_, h) :: _) => Found h
  [] => Missing

-- A key head that is a distinct literal in both arms.
byLiteral : List Name -> Arm -> Arm -> Lookup Name
byLiteral key a b = case filter distinct key of
  (k :: _) => Found k
  [] => Missing
  where
    distinct : Name -> Bool
    distinct k = case (lookupHead k a, lookupHead k b) of
      (Found ha, Found hb) => case (headLiteral ha, headLiteral hb) of
        (Found x, Found y) => isDistinct (literalsAre x y)
        _ => False
      _ => False

-- Whether arm `ex`'s antijoin on `rel` with bindings `bs` excludes every row arm `o` reads from its atom `m` over
-- `rel` that agrees with it on the key: each binding is a key head both arms read (ex equal to the binding's value,
-- o through `m`'s bound attribute), or a literal `o` pins `m`'s attribute to.
excludes : List Name -> Arm -> Arm -> List BindingDesc -> Nat -> Bool
excludes key ex o bs m = all covered bs
  where
    covered : BindingDesc -> Bool
    covered (MkBinding s (ExprLiteral v)) = any (\((i, b), w) => i == m && b == s && isSame (literalsAre v w)) o.pinned
    covered (MkBinding s (ExprAttribute i b)) =
      any (\k => case (lookupHead k ex, lookupHead k o) of
                   (Found hx, Found ho) => case (headVar hx, headVar ho) of
                     (Found vx, Found vo) => sameVar ex vx (i.value, b) && sameVar o vo (m, s)
                     _ => False
                   _ => False) key
    covered _ = False

-- Whether arm `ex`'s antijoin on `rel` with bindings `bs` excludes every row witnessing arm `o`'s semijoin on `rel`
-- with bindings `cs` when both arms agree on `key`: every binding of `bs` is implied by some binding of `cs` on the
-- same attribute of `rel` (matching literal, or key-head variables read alike in both arms).
excludesSemijoin : List Name -> Arm -> Arm -> List BindingDesc -> List BindingDesc -> Bool
excludesSemijoin key ex o bs cs = all covered bs
  where
    covered : BindingDesc -> Bool
    covered (MkBinding s (ExprLiteral v)) =
      any (\(MkBinding s' w) => s' == s && case w of
             ExprLiteral u => isSame (literalsAre v u)
             ExprAttribute j b => any (\((i, a), u) => i == j.value && a == b && isSame (literalsAre v u)) o.pinned
             _ => False) cs
    covered (MkBinding s (ExprAttribute i b)) =
      any (\(MkBinding s' w) => s' == s && case w of
             ExprAttribute j c =>
               any (\k => case (lookupHead k ex, lookupHead k o) of
                            (Found hx, Found ho) => case (headVar hx, headVar ho) of
                              (Found vx, Found vo) => sameVar ex vx (i.value, b) && sameVar o vo (j.value, c)
                              _ => False
                            _ => False) key
             _ => False) cs
    covered _ = False

byAntijoin : List Name -> Arm -> Arm -> Lookup Name
byAntijoin key ex o =
  case concatMap (\(rel, bs) =>
         if any (\(m, src) => case src of
                  Found n => n == rel && excludes key ex o bs m
                  Missing => False) (zip [0 .. length o.sources] o.sources)
            || any (\(n, cs) => n == rel && excludesSemijoin key ex o bs cs) o.semijoins
           then [rel] else []) ex.antijoins of
    (rel :: _) => Found rel
    [] => Missing

-- Both arms read one relation by atoms `p` and `q`, a key of it holding of bothVars (within the key's heads, each key
-- attribute read the same way in both), and the two atoms pin one attribute to distinct literals.
bySharedKey : SourceKeys -> List Name -> Arm -> Arm -> Lookup Name
bySharedKey keys key a b =
  case concatMap one (pairsOf (zip [0 .. length a.sources] a.sources) (zip [0 .. length b.sources] b.sources)) of
    (rel :: _) => Found rel
    [] => Missing
  where
    pairsOf : List x -> List y -> List (x, y)
    pairsOf xs ys = concatMap (\x' => map (\y' => (x', y')) ys) xs

    readAlike : Nat -> Nat -> Name -> Bool
    readAlike p q attr = any (\k => case (lookupHead k a, lookupHead k b) of
                                (Found ha, Found hb) => case (headVar ha, headVar hb) of
                                  (Found va, Found vb) => sameVar a va (p, attr) && sameVar b vb (q, attr)
                                  _ => False
                                _ => False) key

    pinnedApart : Nat -> Nat -> Bool
    pinnedApart p q =
      any (\((i, x), v) => i == p
             && any (\((j, y), w) => j == q && x == y && isDistinct (literalsAre v w)) b.pinned) a.pinned
      || any (\((i, sx), vs) => i == p
             && any (\((j, sy), ws) => j == q && sx == sy
               && all (\v => all (\w => isDistinct (literalsAre v w)) (neToList ws)) (neToList vs)) b.inSets) a.inSets

    one : ((Nat, Lookup Name), (Nat, Lookup Name)) -> List Name
    one ((p, Found n), (q, Found m)) =
      if n == m && pinnedApart p q
           && any (\k => elem k (atomKeys keys b q (Found m)) && all (readAlike p q) (neToList k)) (atomKeys keys a p (Found n))
        then [n] else []
    one _ = []

-- Why two arms are disjoint on the key, or Missing.
disjoint : SourceKeys -> List Name -> (Nat, Arm) -> (Nat, Arm) -> Lookup ArmsDisjoint
disjoint keys key (i, a) (j, b) = case byLiteral key a b of
  Found k => Found (ByLiteral i j k)
  Missing => case byAntijoin key a b of
    Found r => Found (ByAntijoin i j r)
    Missing => case byAntijoin key b a of
      Found r => Found (ByAntijoin j i r)
      Missing => case bySharedKey keys key a b of
        Found r => Found (BySharedKey i j r)
        Missing => Missing

||| Whether a union of rules holds `key`: every arm determines its head from it and every two arms are disjoint on it.
export
rulesHoldKey : SourceKeys -> List Name -> NonEmpty RuleDesc -> Lookup KeyProof
rulesHoldKey keys key rules =
  let arms = zip [0 .. length (neToList rules)] (map armOf (neToList rules))
  in if all (\(_, a) => armDetermines keys key a) arms
       then mapLookup ArmsDetermine (everyPair arms)
       else Missing
  where
    everyPair : List (Nat, Arm) -> Lookup (List ArmsDisjoint)
    everyPair [] = Found []
    everyPair (x :: xs) = case (traverseL (disjoint keys key x) xs, everyPair xs) of
      (Found ds, Found rest) => Found (ds ++ rest)
      _ => Missing
      where
        traverseL : (a -> Lookup b) -> List a -> Lookup (List b)
        traverseL _ [] = Found []
        traverseL f (y :: ys) = case (f y, traverseL f ys) of
          (Found b', Found bs) => Found (b' :: bs)
          _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- The keys a schema's relations hold
------------------------------------------------------------------------------------------------------------------------

-- A key constraint's selection as a domain: each conjunct a subject held to a literal, or to one of several.
domainOf : List ExprDesc -> Lookup (List (KeySubject, NonEmpty ValueDesc))
domainOf [] = Found []
domainOf (c :: cs) = case (one c, domainOf cs) of
  (Found d, Found ds) => Found (d :: ds)
  _ => Missing
  where
    one : ExprDesc -> Lookup (KeySubject, NonEmpty ValueDesc)
    one (ExprIn (ExprField a) vs) = Found (AttrSubj a, vs)
    one (ExprCompare CompareEq (ExprField a) (ExprLiteral v)) = Found (AttrSubj a, MkNonEmpty v [])
    one (ExprCompare CompareEq (ExprLiteral v) (ExprField a)) = Found (AttrSubj a, MkNonEmpty v [])
    one (ExprIn (ExprSumTag (ExprField a)) vs) = Found (SumTagSubj a, vs)
    one (ExprCompare CompareEq (ExprSumTag (ExprField a)) (ExprLiteral v)) = Found (SumTagSubj a, MkNonEmpty v [])
    one (ExprCompare CompareEq (ExprLiteral v) (ExprSumTag (ExprField a))) = Found (SumTagSubj a, MkNonEmpty v [])
    one (ExprField a) = Found (AttrSubj a, MkNonEmpty (ValueBoolean True) [])
    one _ = Missing

-- A key constraint's attributes, where each term is a plain attribute.
termsOf : NonEmpty TermDesc -> Lookup (NonEmpty Name)
termsOf (MkNonEmpty t ts) = case (one t, traverse' ts) of
  (Found a, Found as) => Found (MkNonEmpty a as)
  _ => Missing
  where
    one : TermDesc -> Lookup Name
    one (TermAttribute a) = Found a
    one _ = Missing
    traverse' : List TermDesc -> Lookup (List Name)
    traverse' [] = Found []
    traverse' (x :: xs) = case (one x, traverse' xs) of
      (Found a, Found as) => Found (a :: as)
      _ => Missing

-- A key constraint as a key of its side's relation, by the relation's name.
constraintKey : ConstraintDesc -> List (Name, SourceKey)
constraintKey c = case c.rule of
  RuleKey side => case (termsOf side.terms, domainOf side.whereConjuncts) of
    (Found as, Found d) => [(side.relation, MkSourceKey as d)]
    _ => []
  _ => []

||| The keys every relation of a schema holds, by its name: its own key (a base or imported relation's, a derived
||| relation's admitted one) and each key constraint over it. A name two relations hold names no keys: a body reading
||| it is proved nothing by them.
export
sourceKeysOf : List RelationDesc -> List ConstraintDesc -> SourceKeys
sourceKeysOf rels cons =
  let byName = foldl (\m, r => insertWithMap (++) r.name.text [r] m) emptyMap rels
      declared = foldl (\m, (n, k) => insertWithMap (++) n.text [k] m) emptyMap (concatMap constraintKey cons)
  in \n => case lookupMap n.text byName of
       Found [r] => MkSourceKey (definedKey r) [] :: entriesAt n.text declared
       _ => []
