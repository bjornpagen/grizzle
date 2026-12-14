||| Derived relations (lane N-CONSTR): one keyed by its whole heading is admitted (a set's rows are distinct); one keyed
||| by fewer attributes is refused (no proof over its body yet), as is a body that is not a flat set.
module DerivedRun

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.Verdict

%default total

layer, base, view, other, third, x, y, z : Name
layer = MkName "T" Refl
base = MkName "Base" Refl
view = MkName "View" Refl
x = MkName "x" Refl
y = MkName "y" Refl
z = MkName "z" Refl
other = MkName "Other" Refl
third = MkName "Third" Refl

boolT : TypeDesc
boolT = TypeScalar ScalarBool

baseRel : RelationDesc
baseRel = MkRelation base (MkNonEmpty x []) (DefinitionBase WriteInsertOnly
            (MkNonEmpty (MkBaseAttribute x boolT WritingCaller) [MkBaseAttribute y boolT WritingCaller]))

heading : NonEmpty AttributeDesc
heading = MkNonEmpty (MkAttribute x boolT) [MkAttribute y boolT]

-- A rule reading `from`'s x and y: View(x, y) :- Base(x, y).
ruleOver : Name -> RuleDesc
ruleOver from = MkRule [MkAtom (SourceRelation from) []]
         []
         (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute 0 x))) [MkProjected y (HeadTerm (ExprAttribute 0 y))])

rule : RuleDesc
rule = ruleOver base

derivedNamed : Name -> NonEmpty Name -> RelationExprDesc -> RelationDesc
derivedNamed n key body = MkRelation n key (DefinitionDerived heading body)

derived : NonEmpty Name -> RelationExprDesc -> RelationDesc
derived = derivedNamed view

describeWith : List RelationDesc -> List ConstraintDesc -> SemanticDesc
describeWith rs cs = MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [] [] (baseRel :: rs) cs [] [] [] [] [] [] [] [] [] []) [])

describeAll : List RelationDesc -> SemanticDesc
describeAll rs = describeWith rs []

describe : RelationDesc -> SemanticDesc
describe r = describeAll [r]

kinds : List RelationDesc -> List RefusalKind
kinds rs = case checkSchema (describeAll rs) of
  Refused qs => map (.kind) (neToList qs)
  _ => []

refusedWith : String -> RelationDesc -> Bool
refusedWith what r = any (\k => case k of { NotImplemented t => t == what; _ => False }) (kinds [r])

viewQ : QualName
viewQ = MkQualName (MkSchemaName "T") "View"

cycleText : String
cycleText = "a derived relation that reads itself through derived relations (a recursive body reads itself as self)"

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

export
derivedChecks : IO Bool
derivedChecks = do
  d1 <- check "a derived relation keyed by its whole heading is admitted"
          (case checkSchema (describe (derived (MkNonEmpty y [x]) (RelRules (MkNonEmpty rule [])))) of
             Done _ => True
             _ => False)
  d2 <- check "a derived relation keyed by fewer than all its attributes is refused"
          (refusedWith "a derived relation keyed by fewer than all its attributes" (derived (MkNonEmpty x []) (RelRules (MkNonEmpty rule []))))
  d3 <- check "a derived relation over an ordered body is refused"
          (refusedWith "a derived relation over a nested, ordered, limited, nearest or paged body"
             (derived (MkNonEmpty x [y]) (RelOrder (RelRules (MkNonEmpty rule [])) (MkNonEmpty (MkOrdering x Ascending) []))))
  d4 <- check "a key naming an attribute the heading lacks is refused as unknown, never as narrower"
          (case kinds [derived (MkNonEmpty x [z]) (RelRules (MkNonEmpty rule []))] of
             [UnknownAttribute _ "z" _] => True
             _ => False)
  d5 <- check "a key naming an attribute twice is refused as repeated"
          (any (\k => case k of { KeyRepeatsAttribute _ "x" => True; _ => False })
             (kinds [derived (MkNonEmpty x [y, x]) (RelRules (MkNonEmpty rule []))]))
  d6 <- check "two derived relations reading each other are both refused as a cycle"
          (length (filter (\k => case k of { NotImplemented t => t == cycleText; _ => False })
             (kinds [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                     derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))])) == 2)
  d7 <- check "a derived relation reading another derived relation is admitted"
          (isNil (kinds [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                         derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]))
  d8 <- check "a derived relation reading itself is refused as a cycle"
          (cycles [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 1)
  d9 <- check "a relation reading into a cycle it is not on is not refused: Third -> View <-> Other refuses two"
          (cycles [derivedNamed third (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) [])),
                   derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                   derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 2)
  d10 <- check "a read through an antijoin in a rule's selection closes a cycle"
          (cycles [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (antiOver other) [])),
                   derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 2)
  d11 <- check "a recursive body reading itself as self is admitted"
          (isNil (kinds [derivedNamed view (MkNonEmpty x [y])
                           (RelRecursive heading (MkNonEmpty rule []) (MkNonEmpty selfRule []))]))
  d12 <- check "a heading naming an attribute twice is refused once, at the second"
          (length (filter (\k => case k of { DuplicateAttribute _ "x" => True; _ => False })
             (kinds [MkRelation view (MkNonEmpty x []) (DefinitionDerived (MkNonEmpty (MkAttribute x boolT) [MkAttribute x boolT])
                                                         (RelRules (MkNonEmpty rule [])))])) == 1)
  d13 <- check "a tuple constraint over a derived relation is refused, never a table CHECK (Build's internal error unreachable)"
          (case checkSchema (describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "ViewCheck" Refl) Hidden (RuleTuple view (ExprField x))]) of
             Refused rs => any (\q => case q.kind of { NotImplemented t => t == "a tuple constraint over a derived relation"; _ => False }) (neToList rs)
             _ => False)
  d14 <- check "control: the same tuple constraint over the base relation is admitted"
          (case checkSchema (describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "BaseCheck" Refl) Hidden (RuleTuple base (ExprField x))]) of
             Done _ => True
             _ => False)
  d15 <- check "a key of fewer attributes is accepted as needing a check, at its heading position (y is 1)"
          (case checkDerived viewQ (derived (MkNonEmpty y []) (RelRules (MkNonEmpty rule []))) [] heading (RelRules (MkNonEmpty rule [])) of
             Accepted d => case d.key of { KeyNeedsCheck (MkNonEmpty 1 []) => True; _ => False }
             Declined _ => False)
  d16 <- check "control: the whole heading in another order is keyed by the heading"
          (case checkDerived viewQ (derived (MkNonEmpty y [x]) (RelRules (MkNonEmpty rule []))) [] heading (RelRules (MkNonEmpty rule [])) of
             Accepted d => case d.key of { KeyedByHeading => True; _ => False }
             Declined _ => False)
  d17 <- check "a key's positions follow the key's order in the declared heading: heading z x y, key y z is [2, 0]"
          (case checkDerived viewQ (MkRelation view (MkNonEmpty y [z]) (DefinitionDerived zxy (RelRules (MkNonEmpty rule []))))
                  [] zxy (RelRules (MkNonEmpty rule [])) of
             Accepted d => case d.key of { KeyNeedsCheck (MkNonEmpty 2 [0]) => True; _ => False }
             Declined _ => False)
  d18 <- check "Check.Schema refuses a key needing a check at the relation's key, until SetWise decides it"
          (case checkSchema (describe (derived (MkNonEmpty x []) (RelRules (MkNonEmpty rule [])))) of
             Refused rs => any (\q => case (q.at, q.kind) of
                                  (InDescription pth, NotImplemented t) => t == "a derived relation keyed by fewer than all its attributes"
                                                                           && last' pth == Just (AtKey "key")
                                  _ => False) (neToList rs)
             _ => False)
  pure (all id [d1, d2, d3, d4, d5, d6, d7, d8, d9, d10, d11, d12, d13, d14, d15, d16, d17, d18])
  where
    zxy : NonEmpty AttributeDesc
    zxy = MkNonEmpty (MkAttribute z boolT) [MkAttribute x boolT, MkAttribute y boolT]

    cycles : List RelationDesc -> Nat
    cycles rs = length (filter (\k => case k of { NotImplemented t => t == cycleText; _ => False }) (kinds rs))

    -- View(x, y) :- Base(x, y), not from(x, y).
    antiOver : Name -> RuleDesc
    antiOver from = MkRule [MkAtom (SourceRelation base) []]
                      [ExprAntijoin (SourceRelation from) [MkBinding x (ExprAttribute 0 x), MkBinding y (ExprAttribute 0 y)]]
                      (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute 0 x))) [MkProjected y (HeadTerm (ExprAttribute 0 y))])

    selfRule : RuleDesc
    selfRule = MkRule [MkAtom SourceSelf []]
                 []
                 (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute 0 x))) [MkProjected y (HeadTerm (ExprAttribute 0 y))])

