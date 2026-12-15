||| Constraint sides' selections (lane N-CONSTR): a row-local selection is admitted, so its inclusion dependency goes to
||| SetWise (no native FOREIGN KEY takes a WHERE) and never refuses the selection; a selection reading what is not its
||| row is refused at its conjunct; a key over a selection is admitted (a partial unique index, unique among its rows);
||| a conjunct `a = 'v'` pins a to v, and only it does.
module SideRun

import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Roster
import Data.Vect
import Grizzle.Schema.Names
import Grizzle.Scalar.Send
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Schema.Env
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Schema.Verdict
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Build
import Grizzle.Check.Installation
import Grizzle.Desc.History
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Schema.Env
import Grizzle.Check.Program
import Grizzle.Logical.Arm
import Grizzle.Check.Access
import Grizzle.Schema.Env

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- A test's author's name, written by the test (a text that breaks the naming rule is the test's own bug).
testName : String -> UserName
testName s = case textUserName s of
  Found u => u
  Missing => assert_total (idris_crash ("not an author's name: " ++ s))

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
relation n key x xs = MkRelation n (DefinitionBase (MkNonEmpty key []) (WriteInsertOnly ClockOwnRows) (MkNonEmpty x xs))

-- Parent(key, kind, flag) keyed by key; Typed(key, kind of {a}) keyed by key; Child(key, pid, kind, flag) keyed by key.
relations : List RelationDesc
relations =
  [ relation parent key (field key text) [field kind enumK, field flag boolT]
  , relation typed key (field key text) [field kind enumA]
  , relation child key (field key text) [field pid text, field kind enumK, field flag boolT] ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
eqText : Name -> (v : String) -> {auto 0 ok : hasNul v = False} -> ExprDesc
eqText f v = ExprCompare CompareEq (ExprField f) (ExprLiteral (ValueText (pgText v)))
=======
eqText : Name -> Name -> ExprDesc
eqText f v = ExprCompare CompareEq (ExprField f) (ExprLiteral (ValueText v.text))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
eqText : Name -> Name -> ExprDesc
eqText f v = ExprCompare CompareEq (ExprField f) (ExprLiteral (ValueText v.text))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  oneLayer (MkSchema layer noNames [] [MkEnumeration k (ValuesUnordered (MkNonEmpty a [b]))] [] relations cs
                                    [] [] [] [] [] [] [] [] [] [] [] [] [] [])


-- A description as the check's input, with no spans and no exports.
inputOf : SemanticDesc -> CompileInput
inputOf d = unspanned d (MkEmitMap [])

-- Whether each admitted native inclusion is checked at once (a native FOREIGN KEY on an index) or at commit.
nativeImmediate : (0 pg : Pg19Assumed) -> List ConstraintDesc -> List Bool
nativeImmediate pg cs = case (checkSchema pg) (inputOf (describe cs)) of
  Done (s ** _) => concatMap immediate (allInclusionsOf s)
  _ => []
  where
    immediate : CheckedInclusion s' -> List Bool
    immediate (NativeInclusion i) = [case nativeEnforcement i of { Immediate _ => True; AtCommit => False }]
    immediate (SetWise _) = []

refusals : (0 pg : Pg19Assumed) -> List ConstraintDesc -> List RefusalKind
refusals pg cs = case (checkSchema pg) (inputOf (describe cs)) of
  Refused (MkNonEmpty r rs) => map (.kind) (r :: rs)
  _ => []

notImplemented : RefusalKind -> Bool
notImplemented (NotImplemented _) = True
notImplemented _ = False

notRowLocal : RefusalKind -> Bool
notRowLocal (TupleNotRowLocal _ ReadsParameter) = True
notRowLocal _ = False

childRel : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
childRel = MkQualName (MkSchemaName "T") (userNameLit "Child")
=======
childRel = MkQualName (MkSchemaName "T") "Child"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
childRel = MkQualName (MkSchemaName "T") "Child"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

childDesc : RelationDesc
childDesc = relation child key (field key text) [field pid text, field kind enumK, field flag boolT]

-- Every name a declaration of layer T (these cases name no undeclared one).
inT : DeclKind -> Name -> Lookup QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
inT _ n = Found (MkQualName (MkSchemaName "T") (testName n.text))
=======
inT _ n = Found (MkQualName (MkSchemaName "T") n.text)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inT _ n = Found (MkQualName (MkSchemaName "T") n.text)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A selection of Child, checked directly.
selectionOf : List ExprDesc -> Verdict Selection
selectionOf [] = Declined (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented SetWiseSelectionReadsNothing)) [])
selectionOf (w :: ws) = checkSelection inT childRel childRel childDesc [] (MkNonEmpty w ws)

pinned : List ExprDesc -> Lookup String
pinned ws = case selectionOf ws of
  Accepted s => pinnedText s "kind"
  Declined _ => Missing

-- Logical.Typing's row terms (N-COMPUTED's first real executions found every refusal at the term's root): each
-- refusal stands at its own node, an attribute leaf at its `attribute`, a foreign leaf at itself, below the keys its
-- parents give it (`args` and an index, `arg`, `left`/`right`, a conjunct's index).
-- These rows type over built-in scalars alone, under core's roster of no declaration (EmptyRoster), so no slot names a type.

rowQ : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rowQ = MkQualName (MkSchemaName "T") (userNameLit "Row")

rowHeading : Lookup (Heading EmptyRoster)
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
rowHeading = case mkHeading [MkAttribute (Authored (identNameLit "a")) TyInt8, MkAttribute (Authored (identNameLit "b")) TyText] of
=======
rowHeading = case mkHeading [MkAttribute (Authored (identLit (userNameLit "a"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "b"))) TyText] of
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/SideRun.idr
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowQ = MkQualName (MkSchemaName "T") "Row"

rowHeading : Lookup (Heading EmptyRoster)
rowHeading = case mkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyText] of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  HeadingOk h _ => Found h
  _ => Missing

scalarsOnly : TypeResolver EmptyRoster
scalarsOnly = MkTypeResolver scalar (\_ => Missing) (\_ => Missing) (\_ => Undeclared) inT emptySpell noSums
  where
    scalar : TypeDesc -> Outcome (ScalarTy EmptyRoster)
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar (TypeScalar ScalarBool) = Done TyBool
    scalar _ = Internal (MkIce InTestDriver (Missed (LookupKind DeclRefinement)))

rowFaults : TermFaults RowScope
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rowFaults = MkTermFaults (\x => UnknownAttribute (OfDecl rowQ) x NoNearest) (TupleNotRowLocal (MkQualName (MkSchemaName "T") (userNameLit "C")))

computedFaults : TermFaults StoredRowScope
computedFaults = MkTermFaults (\x => UnknownAttribute (OfDecl rowQ) x NoNearest) (ComputedNotRowLocal rowQ "c")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowFaults = MkTermFaults (\x => UnknownAttribute rowQ x NoNearest) (TupleNotRowLocal (MkQualName (MkSchemaName "T") "C"))

computedFaults : TermFaults StoredRowScope
computedFaults = MkTermFaults (\x => UnknownAttribute rowQ x NoNearest) (ComputedNotRowLocal rowQ "c")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

refinementFaults : TermFaults ValueScope
refinementFaults = MkTermFaults (\x => RefinementNotValueLocal rowQ (ReadsRowAttribute x)) (RefinementNotValueLocal rowQ)

root : JsonPath
root = [AtKey "root"]

-- The one refusal of an outcome: where it stands and what it is.
oneRefusal : Outcome x -> Lookup (JsonPath, RefusalKind)
oneRefusal (Refused (MkNonEmpty (MkRefusal (InDescription p) k) [])) = Found (p, k)
oneRefusal _ = Missing

rowTermAt : ExprDesc -> Lookup (JsonPath, RefusalKind)
rowTermAt x = case rowHeading of
  Found h => oneRefusal (typeRowTerm scalarsOnly computedFaults rowQ h TyInt8 root x)
  Missing => Missing

rowTermDone : ExprDesc -> Bool
rowTermDone x = case rowHeading of
  Found h => case typeRowTerm scalarsOnly computedFaults rowQ h TyInt8 root x of
    Done _ => True
    _ => False
  Missing => False

predicateAt : RowPredicateAt -> Lookup (JsonPath, RefusalKind)
predicateAt p = case rowHeading of
  Found h => oneRefusal (typeRowPredicate scalarsOnly rowFaults rowQ h (MkDeclPath DeclConstraint rowQ) p)
  Missing => Missing

isUnknown : String -> Lookup (JsonPath, RefusalKind) -> JsonPath -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
isUnknown n (Found (p, UnknownAttribute (OfDecl _) m _)) q = p == q && m == n
=======
isUnknown n (Found (p, UnknownAttribute _ m _)) q = p == q && m == n
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isUnknown n (Found (p, UnknownAttribute _ m _)) q = p == q && m == n
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isUnknown _ _ _ = False

isForeign : ({0 s : LocalScope} -> ForeignRead s -> Bool) -> Lookup (JsonPath, RefusalKind) -> JsonPath -> Bool
isForeign f (Found (p, TupleNotRowLocal _ why)) q = p == q && f why
isForeign f (Found (p, ComputedNotRowLocal _ _ why)) q = p == q && f why
isForeign f (Found (p, RefinementNotValueLocal _ why)) q = p == q && f why
isForeign _ _ _ = False

readsParameter, readsClaim : {0 s : LocalScope} -> ForeignRead s -> Bool
readsParameter ReadsParameter = True
readsParameter _ = False
readsClaim ReadsClaim = True
readsClaim _ = False

callsF : {0 s : LocalScope} -> ForeignRead s -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
callsF (CallsFunction q) = q == MkQualName (MkSchemaName "T") (userNameLit "f")
=======
callsF (CallsFunction (MkQualName (MkSchemaName "T") "f")) = True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
callsF (CallsFunction (MkQualName (MkSchemaName "T") "f")) = True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
callsF _ = False

fa, fzz : ExprDesc
fa = ExprField a
fzz = ExprField (MkName "zz" Refl)

-- A tuple constraint's one predicate, typed at its own node: the shape names where each term stands.
tupleTypedAtItsNode : (h : Heading EmptyRoster) -> Outcome (TupleCheck h)
tupleTypedAtItsNode h = typeRowPredicate scalarsOnly rowFaults rowQ h (MkDeclPath DeclConstraint rowQ) (PredicateNode root fa)

-- bug B23 (control tupleTypedAtItsNode): a tuple constraint's one predicate passed as a one-conjunct list beside a
-- path, so its terms were typed at predicate[0], a path naming no node of the description, and the pipeline answered
-- an internal error for an author's refusal.
failing "Mismatch between: List JsonSegment and RowPredicateAt"
  tupleTypedAsList : (h : Heading EmptyRoster) -> Outcome (TupleCheck h)
  tupleTypedAsList h = typeRowPredicate scalarsOnly rowFaults rowQ h (MkDeclPath DeclConstraint rowQ) root (MkNonEmpty fa [])

typingChecks : List (String, Bool)
typingChecks =
  [ ("a row term over its own row is typed (a + a)", rowTermDone (ExprCompute FnAdd [fa, fa]))
  , ("an attribute the row lacks is refused at that leaf's `attribute` (args[1].attribute), not at the term's root",
      isUnknown "zz" (rowTermAt (ExprCompute FnAdd [fa, fzz])) (root ++ [AtKey "args", AtIndex 1, AtKey "attribute"]))
  , ("a parameter in a row term is refused at its own node (args[1]) as its construct's foreign leaf",
      isForeign readsParameter (rowTermAt (ExprCompute FnAdd [fa, ExprParam b])) (root ++ [AtKey "args", AtIndex 1]))
  , ("a leaf two nodes down stands under both (arg.arg.attribute)",
      isUnknown "zz" (rowTermAt (ExprCast (TypeScalar ScalarInt8) (ExprNot fzz))) (root ++ [AtKey "arg", AtKey "arg", AtKey "attribute"]))
  , ("a rule term on a row is refused even when the row's environment carries atoms (OnRow decides, never atoms)",
      case rowHeading of
        Found h => isForeign (\w => case w of { ReadsRuleTerm => True; _ => False })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                     (oneRefusal (typeTerm ({ atoms := BindingRow 0 [(OfDecl rowQ, h)] [] NoAtoms } (MkTermEnv (OnRow rowQ RowScope rowFaults) scalarsOnly "T" NoAtoms Missing (Found 0) Missing emptyMap emptyMap root []))
=======
                     (oneRefusal (typeTerm ({ atoms := BindingRow 0 [(rowQ, h)] [] NoAtoms } (MkTermEnv (OnRow rowQ RowScope rowFaults) scalarsOnly "T" NoAtoms Missing (Found 0) Missing emptyMap emptyMap root []))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                     (oneRefusal (typeTerm ({ atoms := BindingRow 0 [(rowQ, h)] [] NoAtoms } (MkTermEnv (OnRow rowQ RowScope rowFaults) scalarsOnly "T" NoAtoms Missing (Found 0) Missing emptyMap emptyMap root []))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                   [h] TyInt8 (ExprAttribute (safeNat 0) a)))
                     root
        Missing => False)
  , ("a function call on a row is refused at its node as calling a function",
      isForeign callsF (rowTermAt (ExprCall (MkName "f" Refl) [])) root)
  , ("a row predicate's second conjunct reading a claim is refused at that conjunct's `right`",
      isForeign readsClaim (predicateAt (ConjunctArray root (MkNonEmpty (ExprCompare CompareEq fa fa) [ExprCompare CompareEq fa (ExprClaim a b)])))
        (root ++ [AtIndex 1, AtKey "right"]))
  , ("a tuple constraint's one predicate is typed at its own node: an `or` whose first arg reads a claim is refused at args[0].right, never below an index of the predicate (B23)",
      isForeign readsClaim (predicateAt (PredicateNode root (ExprOr (MkNonEmpty (ExprCompare CompareEq fa (ExprClaim a b)) [ExprCompare CompareLt fa fa]))))
        (root ++ [AtKey "args", AtIndex 0, AtKey "right"]))
  , ("negative control: a row predicate of two row-local conjuncts is admitted",
      case rowHeading of
        Found h => case typeRowPredicate scalarsOnly rowFaults rowQ h (MkDeclPath DeclConstraint rowQ)
                          (ConjunctArray root (MkNonEmpty (ExprCompare CompareEq fa fa) [ExprCompare CompareLt fa fa])) of
          Done _ => True
          _ => False
        Missing => False)
  , ("a refinement's predicate reads its value, and a row attribute there is a foreign leaf reading that attribute, never an internal error",
      (case typeValuePredicate scalarsOnly refinementFaults rowQ TyInt8 root (ExprCompare CompareGt ExprValue ExprValue) of
         Done _ => True
         _ => False)
      && isForeign (\w => case w of { ReadsRowAttribute _ => True; _ => False })
           (oneRefusal (typeValuePredicate scalarsOnly refinementFaults rowQ TyInt8 root (ExprCompare CompareGt ExprValue fa)))
           (root ++ [AtKey "right"])) ]

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

export
sideChecks : IO Bool
sideChecks = do
  pg <- assumePg19
  s1 <- check "an unselected inclusion onto the parent's key is a native key (immediate)"
          ((nativeImmediate pg) [inclusion (MkName "Plain" Refl) (side child [pid] []) (side parent [key] [])] == [True])
  s2 <- check "a child selection is admitted: its inclusion is SetWise's to decide, never refused for its selection"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          (let ks = (refusals pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind "a"]) (side parent [key] [])] in
=======
          (let ks = (refusals pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          (let ks = (refusals pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           not (any notImplemented ks) && not (any notRowLocal ks))
  s3 <- check "a parent selection is admitted: its inclusion is SetWise's to decide, never refused for its selection"
          (let ks = (refusals pg) [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag])] in
           not (any notImplemented ks) && not (any notRowLocal ks))
  s4 <- check "a selection reading a parameter is refused as not row-local"
          (any notRowLocal ((refusals pg) [inclusion (MkName "Param" Refl) (side child [pid] [ExprCompare CompareEq (ExprField kind) (ExprParam a)]) (side parent [key] [])]))
  s5 <- check "a selection naming no attribute of its row is refused as unknown"
          (case (refusals pg) [inclusion (MkName "Unknown" Refl) (side child [pid] [isTrue (MkName "missing" Refl)]) (side parent [key] [])] of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
             [UnknownAttribute (OfDecl _) "missing" _] => True
=======
             [UnknownAttribute _ "missing" _] => True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             [UnknownAttribute _ "missing" _] => True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             _ => False)
  s6 <- check "a key over a selection of a base relation is admitted (a partial unique index); one whose selection reads a parameter is refused as not row-local"
          (isNil ((refusals pg) [keyOver (side child [pid] [isTrue flag])])
           && any notRowLocal ((refusals pg) [keyOver (side child [pid] [ExprCompare CompareEq (ExprField kind) (ExprParam a)])]))
  s7 <- check "a selection reads its attributes, each once"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          (case selectionOf [eqText kind "a", isTrue flag, eqText kind "b"] of
             Accepted s => selectionReads s == ["kind", "flag"]
             Declined _ => False)
  s8 <- check "kind = 'a' pins kind to a, either way round, by field or row, inside a conjunction"
          (pinned [eqText kind "a"] == Found "a"
           && pinned [ExprCompare CompareEq (ExprLiteral (ValueText (pgText "a"))) (ExprRow kind)] == Found "a"
           && pinned [ExprAnd (MkNonEmpty (isTrue flag) [eqText kind "a"])] == Found "a")
  s9 <- check "negative controls: an ordering, another attribute, a disjunction pin nothing"
          (pinned [ExprCompare CompareGt (ExprField kind) (ExprLiteral (ValueText (pgText "a")))] == Missing
           && pinned [isTrue flag] == Missing
           && pinned [ExprOr (MkNonEmpty (eqText kind "a") [eqText kind "b"])] == Missing)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
          (case (checkSchema pg) (inputOf (describe [inclusion (MkName "Plain" Refl) (side child [pid] []) (side parent [key] [])])) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             Done (c ** _) => map (\(a, b) => (a.name, b.name)) (waitsFor (inclusionOrderOf c)) == [("Child", "Parent")]
=======
             Done (c ** _) => waitsFor (inclusionOrderOf c) == [("Child", "Parent")]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             Done (c ** _) => map (\(a, b) => (a.name.userNameText, b.name.userNameText)) (waitsFor (inclusionOrderOf c)) == [("Child", "Parent")]
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/SideRun.idr
=======
             Done (c ** _) => map (\(a, b) => (a.name.userNameText, b.name.userNameText)) (waitsFor (inclusionOrderOf c)) == [("Child", "Parent")]
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/SideRun.idr
=======
             Done (c ** _) => waitsFor (inclusionOrderOf c) == [("Child", "Parent")]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             Done (c ** _) => waitsFor (inclusionOrderOf c) == [("Child", "Parent")]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             _ => False)
  s13 <- check "negative control: no inclusion, no order"
          (case (checkSchema pg) (inputOf (describe [])) of
             Done (c ** _) => isNil (waitsFor (inclusionOrderOf c))
             _ => False)
  s14 <- check "a set-wise inclusion's sides are typed once, by its path: the child's selection, every parent row"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
          (case (logicalOf pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] of
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
          (case (logicalOf pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind "a"]) (side parent [key] [])] of
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/ir/test/src/SideRun.idr
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ChildWhere")) of
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ChildWhere")) SoleLaw of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") (userNameLit "ChildWhere"))) of
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/SideRun.idr
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") (userNameLit "ChildWhere"))) of
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/SideRun.idr
=======
          (case (logicalOf pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] of
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ChildWhere")) SoleLaw of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          (case (logicalOf pg) [inclusion (MkName "ChildWhere" Refl) (side child [pid] [eqText kind a]) (side parent [key] [])] of
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ChildWhere")) SoleLaw of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               Found sides => case (sides.childRows, sides.parentRows) of
                 (SelectedIR _, EveryRowIR) => True
                 _ => False
               Missing => False
             _ => False)
  s15 <- check "negative control: a selection comparing an enumeration with a Boolean is refused at its conjunct, once checked"
          (let cs = [inclusion (MkName "BadWhere" Refl) (side child [pid] [ExprCompare CompareEq (ExprField kind) (ExprLiteral (ValueBoolean True))]) (side parent [key] [])] in
           case ((checkSchema pg) (inputOf (describe cs)), (logicalOf pg) cs) of
             (Done _, Refused (MkNonEmpty q [])) => case q.at of
               InDescription pth => pth == [AtKey "schemas", AtIndex 0, AtKey "constraints", AtIndex 0, AtKey "rule", AtKey "from", AtKey "where", AtIndex 0]
               _ => False
             _ => False)
  s16 <- check "a parent selection of two conjuncts is typed over the parent's heading, its child every row"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
          (case (logicalOf pg) [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag, eqText kind a])] of
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/SideRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
          (case (logicalOf pg) [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag, eqText kind "a"])] of
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/ir/test/src/SideRun.idr
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ParentWhere")) of
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ParentWhere")) SoleLaw of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") (userNameLit "ParentWhere"))) of
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/SideRun.idr
=======
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") (userNameLit "ParentWhere"))) of
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/SideRun.idr
=======
          (case (logicalOf pg) [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag, eqText kind a])] of
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ParentWhere")) SoleLaw of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          (case (logicalOf pg) [inclusion (MkName "ParentWhere" Refl) (side child [pid] []) (side parent [key] [isTrue flag, eqText kind a])] of
             Done ls => case inclusionSides ls (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "T") "ParentWhere")) SoleLaw of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               Found sides => case (sides.childRows, sides.parentRows) of
                 (EveryRowIR, SelectedIR _) => True
                 _ => False
               Missing => False
             _ => False)
  s17 <- check "both sides refused together: each side's typing refusal is kept"
          (let bad = ExprCompare CompareEq (ExprField kind) (ExprLiteral (ValueBoolean True)) in
           case (logicalOf pg) [inclusion (MkName "BothBad" Refl) (side child [pid] [bad]) (side parent [key] [isTrue flag, bad])] of
             Refused rs => length (neToList rs) == 2
             _ => False)
  ty <- traverse (\(what, ok) => check what ok) typingChecks
  pure (all id ([s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, s15, s16, s17] ++ ty))
  where
    logicalOf : (0 pg : Pg19Assumed) -> List ConstraintDesc -> Outcome LogicalSet
    logicalOf pg cs = mapOutcome installationLogical (checkInstallation pg Fresh authorsOnly (inputOf (describe cs)))
