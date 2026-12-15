||| What a rule's description reads, read off it without rewriting it: which attributes of an atom its terms read (each
||| leaf with its node's path, or without), which of a nested relation's parent, a relation argument's value that reads a
||| relation parameter's or a let's own rows, and the let a stated value is bound by. A bound query's or a derived
||| relation's arms are never rewritten into their reader's description: Check.Program types them at their own nodes and
||| places them into the reader's typed region.
module Grizzle.Check.Reads

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Json
import Grizzle.Types

%default total


||| A relation argument's value that reads a relation parameter's or a let's own rows: one rule of one atom over it,
||| binding nothing, selecting nothing and projecting each attribute it names as itself. The source, and those names.
export
rowsOwn : RelationExprDesc -> Lookup (SourceDesc, List String)
rowsOwn (RelRules (MkNonEmpty (MkRule [MkAtom s []] [] proj) [])) = case (ownSource s, selfProjected (neToList proj)) of
  (True, Found ns) => Found (s, ns)
  _ => Missing
  where
    ownSource : SourceDesc -> Bool
    ownSource (SourceRelationParam _) = True
    ownSource (SourceLet _) = True
    ownSource _ = False
    selfProjected : List ProjectedDesc -> Lookup (List String)
    selfProjected [] = Found []
    selfProjected (MkProjected n (HeadTerm (ExprAttribute i a)) :: rest) =
      if i.value == 0 && a == n then (case selfProjected rest of
                                        Found ns => Found (n.text :: ns)
                                        Missing => Missing)
                                else Missing
    selfProjected _ = Missing
rowsOwn _ = Missing

||| The let a stated value is bound by: named by the value's own text (one let for one value, however often a rule
||| states it).
export
letName : RelationExprDesc -> String
letName v = "rows " ++ printJson (encodeRelation v)

||| The names of the attributes a relation expression's rows hold, as it states them: its first rule's projection, its
||| declared heading, or its input's.
export
valueNames : RelationExprDesc -> NonEmpty Name
valueNames (RelRules (MkNonEmpty r _)) = neMap (\(MkProjected n _) => n) r.projection
valueNames (RelValues h _ _) = neMap (\a => a.name) h
valueNames (RelRecursive h _ _) = neMap (\a => a.name) h
valueNames (RelNest i _ _ _) = valueNames i
valueNames (RelOrder i _) = valueNames i
valueNames (RelTake i _) = valueNames i
valueNames (RelNearest i _ _) = valueNames i
valueNames (RelPage i _ _) = valueNames i

mutual
  ||| What a term's leaves name, by `leaf` given each node's path below `p` (a node's own answer, then its subterms'):
  ||| every node visited once, its path the members this walk steps through (the description's own), so no caller
  ||| composes a term's path by hand.
  export
  leafReadsAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> ExprDesc -> List a
  leafReadsAt f p e = f p e ++ leafChildrenAt f p e

  leafChildrenAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> ExprDesc -> List a
  leafChildrenAt f p (ExprCompute _ args) = leafReadsAllAt f (p ++ [AtKey "args"]) 0 args
  leafChildrenAt f p (ExprCompare _ x y) = leafReadsAt f (p ++ [AtKey "left"]) x ++ leafReadsAt f (p ++ [AtKey "right"]) y
  leafChildrenAt f p (ExprAnd (MkNonEmpty x xs)) = leafReadsAt f (p ++ [AtKey "args", AtIndex 0]) x ++ leafReadsAllAt f (p ++ [AtKey "args"]) 1 xs
  leafChildrenAt f p (ExprOr (MkNonEmpty x xs)) = leafReadsAt f (p ++ [AtKey "args", AtIndex 0]) x ++ leafReadsAllAt f (p ++ [AtKey "args"]) 1 xs
  leafChildrenAt f p (ExprNot x) = leafReadsAt f (p ++ [AtKey "arg"]) x
  leafChildrenAt f p (ExprCond c t u) =
    leafReadsAt f (p ++ [AtKey "pred"]) c ++ leafReadsAt f (p ++ [AtKey "whenTrue"]) t ++ leafReadsAt f (p ++ [AtKey "whenFalse"]) u
  leafChildrenAt f p (ExprBetween x lo hi) =
    leafReadsAt f (p ++ [AtKey "arg"]) x ++ leafReadsAt f (p ++ [AtKey "low"]) lo ++ leafReadsAt f (p ++ [AtKey "high"]) hi
  leafChildrenAt f p (ExprIn x _) = leafReadsAt f (p ++ [AtKey "arg"]) x
  leafChildrenAt f p (ExprCast _ x) = leafReadsAt f (p ++ [AtKey "arg"]) x
  leafChildrenAt f p (ExprSumTag x) = leafReadsAt f (p ++ [AtKey "arg"]) x
  leafChildrenAt f p (ExprSumAttribute x _ _) = leafReadsAt f (p ++ [AtKey "arg"]) x
  leafChildrenAt f p (ExprConstantAt _ _ (MkNonEmpty x xs)) = leafReadsAt f (p ++ [AtKey "key", AtIndex 0]) x ++ leafReadsAllAt f (p ++ [AtKey "key"]) 1 xs
  leafChildrenAt f p (ExprConstantHas _ (MkNonEmpty x xs)) = leafReadsAt f (p ++ [AtKey "key", AtIndex 0]) x ++ leafReadsAllAt f (p ++ [AtKey "key"]) 1 xs
  leafChildrenAt f p (ExprSemijoin s bs) = sourceLeavesAt f (p ++ [AtKey "source"]) s ++ bindingLeavesAt f (p ++ [AtKey "bindings"]) 0 bs
  leafChildrenAt f p (ExprAntijoin s bs) = sourceLeavesAt f (p ++ [AtKey "source"]) s ++ bindingLeavesAt f (p ++ [AtKey "bindings"]) 0 bs
  leafChildrenAt f p (ExprCall _ args) = argumentLeavesAt f (p ++ [AtKey "args"]) 0 args
  leafChildrenAt f p (ExprSumMake _ _ args) = argumentLeavesAt f (p ++ [AtKey "attributes"]) 0 args
  leafChildrenAt f p (ExprCases x (MkNonEmpty (MkCaseArm _ v) as)) =
    leafReadsAt f (p ++ [AtKey "subject"]) x ++ leafReadsAt f (p ++ [AtKey "arms", AtIndex 0, AtKey "value"]) v ++ armLeavesAt f (p ++ [AtKey "arms"]) 1 as
  leafChildrenAt _ _ _ = []

  leafReadsAllAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> Nat -> List ExprDesc -> List a
  leafReadsAllAt _ _ _ [] = []
  leafReadsAllAt f p i (x :: xs) = leafReadsAt f (p ++ [AtIndex i]) x ++ leafReadsAllAt f p (S i) xs

  armLeavesAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> Nat -> List CaseArmDesc -> List a
  armLeavesAt _ _ _ [] = []
  armLeavesAt f p i (MkCaseArm _ v :: rest) = leafReadsAt f (p ++ [AtIndex i, AtKey "value"]) v ++ armLeavesAt f p (S i) rest

  export
  argumentLeavesAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> Nat -> List ArgumentDesc -> List a
  argumentLeavesAt _ _ _ [] = []
  argumentLeavesAt f p i (MkArgument _ v :: rest) = leafReadsAt f (p ++ [AtIndex i, AtKey "value"]) v ++ argumentLeavesAt f p (S i) rest

  bindingLeavesAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> Nat -> List BindingDesc -> List a
  bindingLeavesAt _ _ _ [] = []
  bindingLeavesAt f p i (MkBinding _ v :: rest) = leafReadsAt f (p ++ [AtIndex i, AtKey "value"]) v ++ bindingLeavesAt f p (S i) rest

  export
  sourceLeavesAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> SourceDesc -> List a
  sourceLeavesAt f p (SourceQuery _ bs _) = argumentLeavesAt f (p ++ [AtKey "bind"]) 0 bs
  sourceLeavesAt f p (SourceCall _ args) = argumentLeavesAt f (p ++ [AtKey "args"]) 0 args
  sourceLeavesAt f p (SourceBuiltin b) = builtinLeavesAt f p b
  sourceLeavesAt f p (SourceSumArm c _) = f (p ++ [AtKey "cell"]) c
  sourceLeavesAt _ _ (SourceRequest _) = []
  sourceLeavesAt _ _ (SourceRequestSequence _ _) = []
  sourceLeavesAt _ _ (SourceRelation _) = []
  sourceLeavesAt _ _ (SourceRelationParam _) = []
  sourceLeavesAt _ _ (SourceLet _) = []
  sourceLeavesAt _ _ (SourceAdded _) = []
  sourceLeavesAt _ _ SourceSelf = []

  -- a builtin's members stand on its source's own node (the wire flattens the call into the source's arm)
  builtinLeavesAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> JsonPath -> BuiltinDesc -> List a
  builtinLeavesAt f p (BuiltinRest t x) = leafReadsAt f (p ++ [AtKey "text"]) t ++ leafReadsAt f (p ++ [AtKey "prefix"]) x
  builtinLeavesAt f p (BuiltinSplit t _) = leafReadsAt f (p ++ [AtKey "text"]) t
  builtinLeavesAt f p (BuiltinSplitLast t _) = leafReadsAt f (p ++ [AtKey "text"]) t
  builtinLeavesAt f p (BuiltinTokens t) = leafReadsAt f (p ++ [AtKey "text"]) t
  builtinLeavesAt f p (BuiltinSeries l h) = leafReadsAt f (p ++ [AtKey "low"]) l ++ leafReadsAt f (p ++ [AtKey "high"]) h

||| What a term's leaves name, by `leaf` (a node's own answer, then its subterms'): every node visited once.
export
leafReads : {0 a : Type} -> (ExprDesc -> List a) -> ExprDesc -> List a
leafReads f = leafReadsAt (\_ => f) []

export
argumentLeaves : {0 a : Type} -> (ExprDesc -> List a) -> List ArgumentDesc -> List a
argumentLeaves f = argumentLeavesAt (\_ => f) [] 0

bindingLeaves : {0 a : Type} -> (ExprDesc -> List a) -> List BindingDesc -> List a
bindingLeaves f = bindingLeavesAt (\_ => f) [] 0

sourceLeaves : {0 a : Type} -> (ExprDesc -> List a) -> SourceDesc -> List a
sourceLeaves f = sourceLeavesAt (\_ => f) []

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

||| The attributes a term reads of any atom.
export
anyAtomReads : ExprDesc -> List String
anyAtomReads = leafReads anyAtom
  where
    anyAtom : ExprDesc -> List String
    anyAtom (ExprAttribute _ a) = [a.text]
    anyAtom _ = []

