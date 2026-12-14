||| Constraint sides' selections (lane N-CONSTR): a row-local selection is admitted, so its inclusion dependency goes to
||| SetWise (no native FOREIGN KEY takes a WHERE) and never refuses the selection; a selection reading what is not its
||| row is refused at its conjunct; a key over a selection is refused (no key fact states its condition); a conjunct
||| `a = 'v'` pins a to v, and only it does.
module SideRun

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Verdict
import Grizzle.Logical.Build

%default total

layer, k, a, b, parent, typed, child, key, pid, kind, flag : Name
layer = MkName "T" Refl
k = MkName "K" Refl
a = MkName "a" Refl
b = MkName "b" Refl
parent = MkName "Parent" Refl
typed = MkName "Typed" Refl
child = MkName "Child" Refl
key = MkName "key" Refl
pid = MkName "pid" Refl
kind = MkName "kind" Refl
flag = MkName "flag" Refl

enumK : TypeDesc
enumK = TypeEnum k SubsetEvery

enumA : TypeDesc
enumA = TypeEnum k (SubsetSome (MkNonEmpty a []))

text : TypeDesc
text = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

boolT : TypeDesc
boolT = TypeScalar ScalarBool

field : Name -> TypeDesc -> BaseAttributeDesc
field n t = MkBaseAttribute n t WritingCaller

relation : Name -> Name -> BaseAttributeDesc -> List BaseAttributeDesc -> RelationDesc
relation n key x xs = MkRelation n (MkNonEmpty key []) (DefinitionBase WriteInsertOnly (MkNonEmpty x xs))

-- Parent(key, kind, flag) keyed by key; Typed(key, kind of {a}) keyed by key; Child(key, pid, kind, flag) keyed by key.
relations : List RelationDesc
relations =
  [ relation parent key (field key text) [field kind enumK, field flag boolT]
  , relation typed key (field key text) [field kind enumA]
  , relation child key (field key text) [field pid text, field kind enumK, field flag boolT] ]

eqText : Name -> Name -> ExprDesc
eqText f v = ExprCompare CompareEq (ExprField f) (ExprLiteral (ValueText v.text))

isTrue : Name -> ExprDesc
isTrue f = ExprCompare CompareEq (ExprField f) (ExprLiteral (ValueBoolean True))

side : Name -> List Name -> List ExprDesc -> SideDesc
side r (t :: ts) w = MkSide r (MkNonEmpty (TermAttribute t) (map TermAttribute ts)) w
side r [] w = MkSide r (MkNonEmpty (TermAttribute key) []) w

inclusion : Name -> SideDesc -> SideDesc -> ConstraintDesc
inclusion n f t = MkConstraint n Hidden (RuleInclusion f t)

keyOver : SideDesc -> ConstraintDesc
keyOver s = MkConstraint (MkName "FlaggedKey" Refl) Hidden (RuleKey s)

describe : List ConstraintDesc -> SemanticDesc
describe cs =
  MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [MkEnumeration k (ValuesUnordered (MkNonEmpty a [b]))] [] relations cs
                                    [] [] [] [] [] [] [] [] [] []) [])

admitted : List ConstraintDesc -> List ResolvedInclusion
admitted cs = case checkSchema (describe cs) of
  Done c => resolvedInclusions c
  _ => []

refusals : List ConstraintDesc -> List RefusalKind
refusals cs = case checkSchema (describe cs) of
  Refused (MkNonEmpty r rs) => map (.kind) (r :: rs)
  _ => []

selectionText : String
selectionText = "a constraint side's selection"

setWiseText : String
setWiseText = "an inclusion dependency over a mutable or derived relation (a set-wise check)"

notImplemented : String -> RefusalKind -> Bool
notImplemented s (NotImplemented t) = s == t
notImplemented _ _ = False

notRowLocal : RefusalKind -> Bool
notRowLocal (TupleNotRowLocal _ ReadsParameter) = True
notRowLocal _ = False

childRel : QualName
childRel = MkQualName (MkSchemaName "T") "Child"

childDesc : RelationDesc
childDesc = relation child key (field key text) [field pid text, field kind enumK, field flag boolT]

-- A selection of Child, checked directly.
selectionOf : List ExprDesc -> Verdict Selection
selectionOf [] = Declined (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented "no conjunct")) [])
selectionOf (w :: ws) = checkSelection childRel childRel childDesc [] (MkNonEmpty w ws)

pinned : List ExprDesc -> Lookup String
pinned ws = case selectionOf ws of
  Accepted s => pinnedText s "kind"
  Declined _ => Missing

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

export
sideChecks : IO Bool
sideChecks = do
  s1 <- check "an unselected inclusion onto the parent's key is a native key (immediate)"
          (case admitted [inclusion (MkName "Plain" Refl) (side child [pid] []) (side parent [key] [])] of
             [i] => case i.enforcement of { Immediate => True; AtCommit => False }
             _ => False)
  s2 <- check "a child selection is admitted: its inclusion goes to SetWise, never refusing the selection"
          (let ks = refusals [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] in
           any (notImplemented setWiseText) ks && not (any (notImplemented selectionText) ks))
  s3 <- check "a parent selection is admitted: its inclusion goes to SetWise, never refusing the selection"
          (let ks = refusals [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag])] in
           any (notImplemented setWiseText) ks && not (any (notImplemented selectionText) ks))
  s4 <- check "a selection reading a parameter is refused as not row-local"
          (any notRowLocal (refusals [inclusion (MkName "Param" Refl) (side child [pid] [ExprCompare CompareEq (ExprField kind) (ExprParam a)]) (side parent [key] [])]))
  s5 <- check "a selection naming no attribute of its row is refused as unknown"
          (case refusals [inclusion (MkName "Unknown" Refl) (side child [pid] [isTrue (MkName "missing" Refl)]) (side parent [key] [])] of
             [UnknownAttribute _ "missing" _] => True
             _ => False)
  s6 <- check "a key over a selection is refused"
          (not (isNil (refusals [keyOver (side child [pid] [isTrue flag])])))
  s7 <- check "a selection reads its attributes, each once"
          (case selectionOf [eqText kind a, isTrue flag, eqText kind b] of
             Accepted s => selectionReads s == ["kind", "flag"]
             Declined _ => False)
  s8 <- check "kind = 'a' pins kind to a, either way round, by field or row, inside a conjunction"
          (pinned [eqText kind a] == Found "a"
           && pinned [ExprCompare CompareEq (ExprLiteral (ValueText "a")) (ExprRow kind)] == Found "a"
           && pinned [ExprAnd (MkNonEmpty (isTrue flag) [eqText kind a])] == Found "a")
  s9 <- check "negative controls: an ordering, another attribute, a disjunction pin nothing"
          (pinned [ExprCompare CompareGt (ExprField kind) (ExprLiteral (ValueText "a"))] == Missing
           && pinned [isTrue flag] == Missing
           && pinned [ExprOr (MkNonEmpty (eqText kind a) [eqText kind b])] == Missing)
  s10 <- check "a selection reading a claim or the transaction time is refused as not row-local"
          (case (selectionOf [ExprCompare CompareEq (ExprField kind) (ExprClaim a b)],
                 selectionOf [ExprCompare CompareEq (ExprField kind) ExprTransactionTime]) of
             (Declined (MkNonEmpty (MkRefusal _ (TupleNotRowLocal _ ReadsClaim)) []),
              Declined (MkNonEmpty (MkRefusal _ (TupleNotRowLocal _ ReadsTransactionTime)) [])) => True
             _ => False)
  s11 <- check "a selection whose second conjunct reads a parameter is refused at that conjunct alone"
          (case selectionOf [isTrue flag, ExprCompare CompareEq (ExprField kind) (ExprParam a)] of
             Declined (MkNonEmpty (MkRefusal (InDescription (AtIndex 1 :: _)) (TupleNotRowLocal _ ReadsParameter)) []) => True
             _ => False)
  s12 <- check "an admitted inclusion's child waits for its parent in the write order, read off the checked schema"
          (case checkSchema (describe [inclusion (MkName "Plain" Refl) (side child [pid] []) (side parent [key] [])]) of
             Done c => waitsFor (inclusionOrderOf c) == [("Child", "Parent")]
             _ => False)
  s13 <- check "negative control: no inclusion, no order"
          (case checkSchema (describe []) of
             Done c => isNil (waitsFor (inclusionOrderOf c))
             _ => False)
  pure (all id [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13])
