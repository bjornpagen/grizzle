||| A query read as an atom of another rule (a bound query, `q.bind({ ... })`) unfolded into that rule: conjunctive
||| query composition over the description. The bound query is a union of rules; the reading rule, with the atom over
||| it, becomes one rule per arm, each the reading rule's atoms with the arm's spliced in at that atom's place, the arm's
||| selection beside the reader's, every term reading the bound atom's attribute `a` reading the arm's projected term
||| for `a`, and the arm's parameters read as the reader's arguments, its relation parameters as the reader's.
|||
||| Under set semantics the reader's head is unchanged: π(R ⋈ π(S)) = π(R ⋈ S). A rule that aggregates reads the bag of
||| its bindings, which unfolding would change (S's rows its projection merges count apart), and an arm that aggregates
||| has no atoms to splice: such an atom is never unfolded but bound as a set (`boundArm`, Check.Program's boundSet),
||| its rows each read once.
|||
||| A reader's term reads the arm's attributes only through `attribute` leaves of the bound atom's index, and the arm's
||| atoms land at that index onwards: the one index map and the one term map (`renameExpr`) carry every leaf, so no term
||| reads an index the rule does not hold at its place. An index the description cannot write (past 2^53 - 1, which no
||| rule's atoms reach) is the unfolding's internal error.
module Grizzle.Check.Unfold

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Refusal

%default total

||| How a term of one rule is read in another: its atom leaves, its parameters and its relation parameters.
public export
record Renaming where
  constructor MkRenaming
  atom : Nat -> Name -> Outcome ExprDesc
  param : Name -> Outcome ExprDesc
  rows : Name -> Name

||| The attribute leaf of atom `i`, its index one the description writes.
export
attributeAt : Nat -> Name -> Outcome ExprDesc
attributeAt i a = case mkSafeNat i of
  IsSafeNat k => Done (ExprAttribute k a)
  TooLarge => Internal (MkIce InCheckProgram (Unadmitted (AdmittedRange WholeInstallation)))

lift2 : (a -> b -> c) -> Outcome a -> Outcome b -> Outcome c
lift2 f x y = mapOutcome (\(p, q) => f p q) (both x y)

lift3 : (a -> b -> c -> d) -> Outcome a -> Outcome b -> Outcome c -> Outcome d
lift3 f x y z = mapOutcome (\(p, (q, r)) => f p q r) (both x (both y z))

mutual
  ||| A term read under a renaming: every leaf it names, mapped; every other node, itself.
  export
  renameExpr : Renaming -> ExprDesc -> Outcome ExprDesc
  renameExpr r (ExprAttribute i a) = r.atom i.value a
  renameExpr r (ExprParam n) = r.param n
  renameExpr r (ExprCompute fn args) = mapOutcome (ExprCompute fn) (renameExprs r args)
  renameExpr r (ExprCompare op x y) = lift2 (ExprCompare op) (renameExpr r x) (renameExpr r y)
  renameExpr r (ExprAnd (MkNonEmpty x xs)) = lift2 (\a, as => ExprAnd (MkNonEmpty a as)) (renameExpr r x) (renameExprs r xs)
  renameExpr r (ExprOr (MkNonEmpty x xs)) = lift2 (\a, as => ExprOr (MkNonEmpty a as)) (renameExpr r x) (renameExprs r xs)
  renameExpr r (ExprNot x) = mapOutcome ExprNot (renameExpr r x)
  renameExpr r (ExprCond p t f) = lift3 ExprCond (renameExpr r p) (renameExpr r t) (renameExpr r f)
  renameExpr r (ExprBetween x lo hi) = lift3 ExprBetween (renameExpr r x) (renameExpr r lo) (renameExpr r hi)
  renameExpr r (ExprIn x vs) = mapOutcome (\a => ExprIn a vs) (renameExpr r x)
  renameExpr r (ExprCast t x) = mapOutcome (ExprCast t) (renameExpr r x)
  renameExpr r (ExprSemijoin s bs) = lift2 ExprSemijoin (renameSource r s) (renameBindings r bs)
  renameExpr r (ExprAntijoin s bs) = lift2 ExprAntijoin (renameSource r s) (renameBindings r bs)
  renameExpr r (ExprCall f args) = mapOutcome (ExprCall f) (renameArguments r args)
  renameExpr r (ExprConstantAt rel a (MkNonEmpty k ks)) =
    lift2 (\x, xs => ExprConstantAt rel a (MkNonEmpty x xs)) (renameExpr r k) (renameExprs r ks)
  renameExpr r (ExprConstantHas rel (MkNonEmpty k ks)) =
    lift2 (\x, xs => ExprConstantHas rel (MkNonEmpty x xs)) (renameExpr r k) (renameExprs r ks)
  renameExpr r (ExprSumTag x) = mapOutcome ExprSumTag (renameExpr r x)
  renameExpr r (ExprSumAttribute x t a) = mapOutcome (\y => ExprSumAttribute y t a) (renameExpr r x)
  renameExpr r (ExprSumMake s t args) = mapOutcome (ExprSumMake s t) (renameArguments r args)
  renameExpr r (ExprCases x (MkNonEmpty (MkCaseArm t v) as)) =
    lift3 (\y, w, ws => ExprCases y (MkNonEmpty (MkCaseArm t w) ws)) (renameExpr r x) (renameExpr r v) (renameArms r as)
  -- every other leaf names what neither rule binds (a parent's attribute, a claim, a literal, a row's field, ...)
  renameExpr _ e = Done e

  renameExprs : Renaming -> List ExprDesc -> Outcome (List ExprDesc)
  renameExprs _ [] = Done []
  renameExprs r (x :: xs) = lift2 (::) (renameExpr r x) (renameExprs r xs)

  renameArms : Renaming -> List CaseArmDesc -> Outcome (List CaseArmDesc)
  renameArms _ [] = Done []
  renameArms r (MkCaseArm t v :: rest) = lift2 (\w, ws => MkCaseArm t w :: ws) (renameExpr r v) (renameArms r rest)

  renameArguments : Renaming -> List ArgumentDesc -> Outcome (List ArgumentDesc)
  renameArguments _ [] = Done []
  renameArguments r (MkArgument n v :: rest) = lift2 (\w, ws => MkArgument n w :: ws) (renameExpr r v) (renameArguments r rest)

  export
  renameBindings : Renaming -> List BindingDesc -> Outcome (List BindingDesc)
  renameBindings _ [] = Done []
  renameBindings r (MkBinding a v :: rest) = lift2 (\w, ws => MkBinding a w :: ws) (renameExpr r v) (renameBindings r rest)

  ||| A source read under a renaming: a relation parameter's name mapped, a bound query's arguments and relation
  ||| parameters mapped, a function's arguments mapped.
  export
  renameSource : Renaming -> SourceDesc -> Outcome SourceDesc
  renameSource r (SourceRelationParam n) = Done (SourceRelationParam (r.rows n))
  renameSource r (SourceQuery n bs rs) =
    mapOutcome (\bs' => SourceQuery n bs' (map (\x => MkRowsArgument x.name (r.rows x.param)) rs)) (renameArguments r bs)
  renameSource r (SourceCall f args) = mapOutcome (SourceCall f) (renameArguments r args)
  renameSource r (SourceBuiltin b) = mapOutcome SourceBuiltin (renameBuiltin r b)
  renameSource _ (SourceRelation n) = Done (SourceRelation n)
  renameSource _ (SourceLet n) = Done (SourceLet n)
  renameSource _ (SourceAdded n) = Done (SourceAdded n)
  renameSource _ SourceSelf = Done SourceSelf

  ||| A set-returning builtin read under a renaming: each of its terms renamed.
  renameBuiltin : Renaming -> BuiltinDesc -> Outcome BuiltinDesc
  renameBuiltin r (BuiltinRest t p) = lift2 BuiltinRest (renameExpr r t) (renameExpr r p)
  renameBuiltin r (BuiltinSplit t sep) = mapOutcome (\t' => BuiltinSplit t' sep) (renameExpr r t)
  renameBuiltin r (BuiltinSplitLast t sep) = mapOutcome (\t' => BuiltinSplitLast t' sep) (renameExpr r t)
  renameBuiltin r (BuiltinTokens t) = mapOutcome BuiltinTokens (renameExpr r t)
  renameBuiltin r (BuiltinSeries l h) = lift2 BuiltinSeries (renameExpr r l) (renameExpr r h)

||| An atom read under a renaming.
export
renameAtom : Renaming -> AtomDesc -> Outcome AtomDesc
renameAtom r (MkAtom s bs) = lift2 MkAtom (renameSource r s) (renameBindings r bs)

renameAtoms : Renaming -> List AtomDesc -> Outcome (List AtomDesc)
renameAtoms _ [] = Done []
renameAtoms r (a :: as) = lift2 (::) (renameAtom r a) (renameAtoms r as)

||| A projected attribute read under a renaming.
export
renameProjected : Renaming -> ProjectedDesc -> Outcome ProjectedDesc
renameProjected r (MkProjected n (HeadTerm v)) = mapOutcome (\w => MkProjected n (HeadTerm w)) (renameExpr r v)
renameProjected r (MkProjected n (HeadAggregate f v)) = mapOutcome (\w => MkProjected n (HeadAggregate f w)) (renameExpr r v)
renameProjected _ p@(MkProjected _ HeadCount) = Done p

renameProjection : Renaming -> NonEmpty ProjectedDesc -> Outcome (NonEmpty ProjectedDesc)
renameProjection r (MkNonEmpty p ps) = lift2 MkNonEmpty (renameProjected r p) (go ps)
  where
    go : List ProjectedDesc -> Outcome (List ProjectedDesc)
    go [] = Done []
    go (x :: xs) = lift2 (::) (renameProjected r x) (go xs)

mutual
  ||| What a term's leaves name, by `leaf` (a node's own answer, then its subterms'): every node visited once.
  export
  leafReads : (ExprDesc -> List String) -> ExprDesc -> List String
  leafReads f e = f e ++ leafChildren f e

  leafChildren : (ExprDesc -> List String) -> ExprDesc -> List String
  leafChildren f (ExprCompute _ args) = leafReadsAll f args
  leafChildren f (ExprCompare _ x y) = leafReads f x ++ leafReads f y
  leafChildren f (ExprAnd (MkNonEmpty x xs)) = leafReads f x ++ leafReadsAll f xs
  leafChildren f (ExprOr (MkNonEmpty x xs)) = leafReads f x ++ leafReadsAll f xs
  leafChildren f (ExprNot x) = leafReads f x
  leafChildren f (ExprCond p t u) = leafReads f p ++ leafReads f t ++ leafReads f u
  leafChildren f (ExprBetween x lo hi) = leafReads f x ++ leafReads f lo ++ leafReads f hi
  leafChildren f (ExprIn x _) = leafReads f x
  leafChildren f (ExprCast _ x) = leafReads f x
  leafChildren f (ExprSumTag x) = leafReads f x
  leafChildren f (ExprSumAttribute x _ _) = leafReads f x
  leafChildren f (ExprConstantAt _ _ (MkNonEmpty x xs)) = leafReads f x ++ leafReadsAll f xs
  leafChildren f (ExprConstantHas _ (MkNonEmpty x xs)) = leafReads f x ++ leafReadsAll f xs
  leafChildren f (ExprSemijoin s bs) = sourceLeaves f s ++ bindingLeaves f bs
  leafChildren f (ExprAntijoin s bs) = sourceLeaves f s ++ bindingLeaves f bs
  leafChildren f (ExprCall _ args) = argumentLeaves f args
  leafChildren f (ExprSumMake _ _ args) = argumentLeaves f args
  leafChildren f (ExprCases x (MkNonEmpty (MkCaseArm _ v) as)) = leafReads f x ++ leafReads f v ++ armLeaves f as
  leafChildren _ _ = []

  leafReadsAll : (ExprDesc -> List String) -> List ExprDesc -> List String
  leafReadsAll _ [] = []
  leafReadsAll f (x :: xs) = leafReads f x ++ leafReadsAll f xs

  armLeaves : (ExprDesc -> List String) -> List CaseArmDesc -> List String
  armLeaves _ [] = []
  armLeaves f (MkCaseArm _ v :: rest) = leafReads f v ++ armLeaves f rest

  argumentLeaves : (ExprDesc -> List String) -> List ArgumentDesc -> List String
  argumentLeaves _ [] = []
  argumentLeaves f (MkArgument _ v :: rest) = leafReads f v ++ argumentLeaves f rest

  bindingLeaves : (ExprDesc -> List String) -> List BindingDesc -> List String
  bindingLeaves _ [] = []
  bindingLeaves f (MkBinding _ v :: rest) = leafReads f v ++ bindingLeaves f rest

  sourceLeaves : (ExprDesc -> List String) -> SourceDesc -> List String
  sourceLeaves f (SourceQuery _ bs _) = argumentLeaves f bs
  sourceLeaves f (SourceCall _ args) = argumentLeaves f args
  sourceLeaves f (SourceBuiltin b) = builtinLeaves f b
  sourceLeaves _ (SourceRelation _) = []
  sourceLeaves _ (SourceRelationParam _) = []
  sourceLeaves _ (SourceLet _) = []
  sourceLeaves _ (SourceAdded _) = []
  sourceLeaves _ SourceSelf = []

  builtinLeaves : (ExprDesc -> List String) -> BuiltinDesc -> List String
  builtinLeaves f (BuiltinRest t p) = leafReads f t ++ leafReads f p
  builtinLeaves f (BuiltinSplit t _) = leafReads f t
  builtinLeaves f (BuiltinSplitLast t _) = leafReads f t
  builtinLeaves f (BuiltinTokens t) = leafReads f t
  builtinLeaves f (BuiltinSeries l h) = leafReads f l ++ leafReads f h

||| An atom-`k` attribute leaf's name.
leafOfAtom : Nat -> ExprDesc -> List String
leafOfAtom k (ExprAttribute i a) = if i.value == k then [a.text] else []
leafOfAtom _ _ = []

||| The attributes a term reads of atom `k`.
export
atomReads : Nat -> ExprDesc -> List String
atomReads k = leafReads (leafOfAtom k)

||| The attributes a term reads of a nested relation's parent (its `outer` leaves).
export
outerReads : ExprDesc -> List String
outerReads = leafReads outerLeaf
  where
    outerLeaf : ExprDesc -> List String
    outerLeaf (ExprOuter a) = [a.text]
    outerLeaf _ = []

||| The attributes of atom `k` a rule reads anywhere but in that atom's own bindings' values: its other atoms' bindings
||| and sources, its selection, its projection, and the attributes atom `k`'s bindings name.
export
ruleReadsOfAtom : Nat -> RuleDesc -> List String
ruleReadsOfAtom k (MkRule atoms sel proj) =
  concatMap atomLeaves (zip (indices Z atoms) atoms) ++ concatMap (atomReads k) sel ++ concatMap projReads (neToList proj)
  where
    indices : Nat -> List AtomDesc -> List Nat
    indices _ [] = []
    indices i (_ :: xs) = i :: indices (S i) xs
    atomLeaves : (Nat, AtomDesc) -> List String
    atomLeaves (i, MkAtom s bs) =
      sourceLeaves (leafOfAtom k) s ++ bindingLeaves (leafOfAtom k) bs ++ (if i == k then map (\(MkBinding a _) => a.text) bs else [])
    projReads : ProjectedDesc -> List String
    projReads (MkProjected _ (HeadTerm v)) = atomReads k v
    projReads (MkProjected _ (HeadAggregate _ v)) = atomReads k v
    projReads (MkProjected _ HeadCount) = []

||| A projected attribute's term by its name, in a projection of terms.
export
termOf : List ProjectedDesc -> String -> Lookup ExprDesc
termOf [] _ = Missing
termOf (MkProjected n (HeadTerm v) :: rest) a = if n.text == a then Found v else termOf rest a
termOf (_ :: rest) a = termOf rest a

||| A bound query's arguments, each by its parameter: its scalar arguments (terms of the reader's) and the reader's
||| relation parameters bound to its own.
public export
record Arguments where
  constructor MkArguments
  scalars : List (String, ExprDesc)
  rows : List (String, Name)

||| The arm's terms: its atom `j` at `offset + j`, its parameters the reader's arguments as `reader` reads them, its
||| relation parameters the reader's. The caller has refused a parameter the arguments lack, so none survives.
armRenaming : (offset : Nat) -> Arguments -> (reader : Renaming) -> Renaming
armRenaming offset args reader =
  MkRenaming (\j, a => attributeAt (offset + j) a)
             (\p => case lookupAssoc p.text args.scalars of
                      Found v => renameExpr reader v
                      Missing => Internal (MkIce InCheckProgram (Missed (LookupMember MParameter WholeInstallation))))
             (\p => case lookupAssoc p.text args.rows of
                      Found n => n
                      Missing => p)

||| An attribute of the bound atom its query does not project: refused before the unfolding (UnknownAttribute), so
||| reaching one is the unfolding's internal error.
unprojected : Outcome ExprDesc
unprojected = Internal (MkIce InCheckProgram (Missed (LookupMember MAttribute WholeInstallation)))

outcomeAll : (BindingDesc -> Outcome ExprDesc) -> List BindingDesc -> Outcome (List ExprDesc)
outcomeAll _ [] = Done []
outcomeAll f (x :: xs) = lift2 (::) (f x) (outcomeAll f xs)

||| A reader's rule with its atom `k` (the bound query's, its bindings `bindings`) unfolded through one arm of the bound
||| query (its arguments `args`): the arm's atoms in its place, the arm's selection, then an equality of the arm's
||| projected term to each binding's value, beside the reader's selection. The caller has refused before it a parameter
||| the arguments lack, an argument reading atom `k` or a parent, an attribute of atom `k` the arm does not project and
||| an arm that aggregates; under those, every leaf lands on the term it names (no arm parameter and no atom-`k` leaf
||| survives).
export
unfoldAt : (k : Nat) -> (bindings : List BindingDesc) -> Arguments -> (reader : RuleDesc) -> (arm : RuleDesc)
        -> Outcome RuleDesc
unfoldAt k bindings args (MkRule ratoms rsel rproj) (MkRule aatoms asel aproj) =
  let m = length aatoms
      moved : Nat -> Nat
      moved i = if i < k then i else minus (i + m) 1
      -- the reader's atoms other than `k`, moved past the arm's
      movedR = MkRenaming (\i, a => attributeAt (moved i) a) (\p => Done (ExprParam p)) id
      armR = armRenaming k args movedR
      -- the reader's terms: an attribute of atom `k` the arm's projected term for it, every other atom moved
      readerR = MkRenaming (\i, a => if i == k
                                        then (case termOf (neToList aproj) a.text of
                                                Found v => renameExpr armR v
                                                Missing => unprojected)
                                        else attributeAt (moved i) a)
                           (\p => Done (ExprParam p)) id
      equality = \b => case b of
                         MkBinding a v => lift2 (ExprCompare CompareEq) (readerR.atom k a) (renameExpr readerR v) in
  lift3 (\atoms, sel, proj => MkRule atoms sel proj)
    (lift3 (\b, x, c => b ++ x ++ c) (renameAtoms readerR (take k ratoms)) (renameAtoms armR aatoms)
                                     (renameAtoms readerR (drop (S k) ratoms)))
    (lift3 (\x, y, z => x ++ y ++ z) (renameExprs readerR rsel) (renameExprs armR asel) (outcomeAll equality bindings))
    (renameProjection readerR rproj)

||| One arm of a bound query a semijoin or antijoin of a reader's rule tests, as a rule of its own under the reader's
||| row: its atoms where they stand, its parameters the reader's arguments and its relation parameters the reader's,
||| and an equality of its projected term to each binding's value. A reader's term reads the reader's atom `i` as atom
||| `m + i` (`m` the arm's atom count): past the arm's atoms, the leaf reads the scope beyond (Typing.AttrAt), the
||| reader's binding row. The caller has refused a parameter the arguments lack, a binding naming an attribute the arm
||| does not project and an arm that aggregates.
export
testedArm : (bindings : List BindingDesc) -> Arguments -> (arm : RuleDesc) -> Outcome RuleDesc
testedArm bindings args (MkRule aatoms asel aproj) =
  let m = length aatoms
      outside = MkRenaming (\i, a => attributeAt (m + i) a) (\p => Done (ExprParam p)) id
      armR = armRenaming Z args outside
      projected = \a => case termOf (neToList aproj) a.text of
                          Found v => renameExpr armR v
                          Missing => unprojected
      equality = \b => case b of
                         MkBinding a v => lift2 (ExprCompare CompareEq) (projected a) (renameExpr outside v) in
  lift3 (\atoms, sel, proj => MkRule atoms sel proj)
    (renameAtoms armR aatoms)
    (lift2 (++) (renameExprs armR asel) (outcomeAll equality bindings))
    (renameProjection armR aproj)

||| The attributes a term reads of any atom.
export
anyAtomReads : ExprDesc -> List String
anyAtomReads = leafReads anyAtom
  where
    anyAtom : ExprDesc -> List String
    anyAtom (ExprAttribute _ a) = [a.text]
    anyAtom _ = []

||| One arm of a bound query a rule binds as a set (a rule that aggregates over it, or one over an arm that
||| aggregates), as a rule of the reader's own: its atoms and selection where they stand, its parameters the reader's
||| arguments and its relation parameters the reader's. The caller has refused a parameter the arguments lack and an
||| argument reading any atom of the reader or a parent, so every argument reads the reader's parameters alone.
export
boundArm : Arguments -> (arm : RuleDesc) -> Outcome RuleDesc
boundArm args (MkRule aatoms asel aproj) =
  let armR = armRenaming Z args (MkRenaming attributeAt (\p => Done (ExprParam p)) id) in
  lift3 (\atoms, sel, proj => MkRule atoms sel proj)
    (renameAtoms armR aatoms) (renameExprs armR asel) (renameProjection armR aproj)
