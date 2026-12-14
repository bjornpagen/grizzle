||| Derived relations (lane N-CONSTR): one keyed by its whole heading is admitted (a set's rows are distinct); one keyed
||| by fewer attributes is refused (no proof over its body yet), as is a body that is not a flat set.
module DerivedRun

import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema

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
baseRel = MkRelation base (DefinitionBase (MkNonEmpty x []) (WriteInsertOnly ClockOwnRows)
            (MkNonEmpty (MkBaseAttribute x boolT WritingCaller) [MkBaseAttribute y boolT WritingCaller]))

heading : NonEmpty AttributeDesc
heading = MkNonEmpty (MkAttribute x boolT) [MkAttribute y boolT]

-- A rule reading `from`'s x and y: View(x, y) :- Base(x, y).
ruleOver : Name -> RuleDesc
ruleOver from = MkRule [MkAtom (SourceRelation from) []]
         []
         (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])

rule : RuleDesc
rule = ruleOver base

derivedNamed : Name -> NonEmpty Name -> RelationExprDesc -> RelationDesc
derivedNamed n key body = MkRelation n (DefinitionDerived (DerivedKeyDeclared key) heading body)

derived : NonEmpty Name -> RelationExprDesc -> RelationDesc
derived = derivedNamed view

describeWith : List RelationDesc -> List ConstraintDesc -> SemanticDesc
describeWith rs cs = MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [] [] (baseRel :: rs) cs [] [] [] [] [] [] [] [] [] [] [] [] []) [])

-- A schema of the base relation and a sum type (no relation reads it).
describeSum : SumTypeDesc -> SemanticDesc
describeSum s = MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [] [s] [baseRel] [] [] [] [] [] [] [] [] [] [] [] [] [] []) [])

-- Shape: Square(side bool) | Dot: a sum of an arm with a field and a fieldless one.
shape : List SumArmDesc -> SumTypeDesc
shape more = MkSumType (MkName "Shape" Refl) (MkNonEmpty (MkSumArm (MkName "square" Refl) [MkAttribute (MkName "side" Refl) boolT] CheckNone)
  (MkSumArm (MkName "dot" Refl) [] CheckNone :: more))

describeAll : List RelationDesc -> SemanticDesc
describeAll rs = describeWith rs []

describe : RelationDesc -> SemanticDesc
describe r = describeAll [r]

-- A description as the check's input, with no spans and no exports.
inputOf : SemanticDesc -> CompileInput
inputOf d = unspanned d (MkEmitMap [])

sumKinds : (0 pg : Pg19Assumed) -> SumTypeDesc -> List RefusalKind
sumKinds pg s = case (checkSchema pg) (inputOf (describeSum s)) of
  Refused qs => map (.kind) (neToList qs)
  _ => []

kinds : (0 pg : Pg19Assumed) -> List RelationDesc -> List RefusalKind
kinds pg rs = case (checkSchema pg) (inputOf $ describeAll rs) of
  Refused qs => map (.kind) (neToList qs)
  _ => []

refusedWith : (0 pg : Pg19Assumed) -> String -> RelationDesc -> Bool
refusedWith pg what r = any (\k => case k of { NotImplemented t => t == what; _ => False }) ((kinds pg) [r])

-- Counts(x, n) :- Base(x, _), n = count: one row per x, so (x) is a key of it.
countName : Name
countName = MkName "n" Refl

counted : NonEmpty Name -> RelationDesc
counted key = MkRelation view (DefinitionDerived (DerivedKeyDeclared key)
  (MkNonEmpty (MkAttribute countName (TypeScalar ScalarInt8)) [MkAttribute x boolT])
  (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation base) []] []
     (MkNonEmpty (MkProjected countName HeadCount) [MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))])) [])))

notImplied : (0 pg : Pg19Assumed) -> RelationDesc -> Bool
notImplied pg r = any (\k => case k of { DerivedKeyNotImplied _ _ _ => True; _ => False }) ((kinds pg) [r])

cycleText : String
cycleText = "a derived relation that reads itself through derived relations (a recursive body reads itself as self)"

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

export
derivedChecks : IO Bool
derivedChecks = do
  pg <- assumePg19
  d1 <- check "a derived relation keyed by its whole heading is admitted"
          (case (checkSchema pg) (inputOf $ describe (derived (MkNonEmpty y [x]) (RelRules (MkNonEmpty rule [])))) of
             Done _ => True
             _ => False)
  d2 <- check "a derived relation keyed by fewer than all its attributes, which its body proves no key, is refused naming the keys it proves"
          ((notImplied pg) (derived (MkNonEmpty x []) (RelRules (MkNonEmpty rule []))))
  g1 <- check "a counting rule keyed by its group-by columns is admitted"
          (case (checkSchema pg) (inputOf $ describe (counted (MkNonEmpty x []))) of
             Done _ => True
             _ => False)
  g2 <- check "a counting rule keyed by its count is refused: the count is no key"
          ((notImplied pg) (counted (MkNonEmpty countName [])))
  s1 <- check "a sum type of an arm with a field and a fieldless arm is admitted"
          (case (checkSchema pg) (inputOf (describeSum (shape []))) of
             Done _ => True
             _ => False)
  s2 <- check "a sum declaring an arm twice is refused, naming the arm"
          (any (\k => case k of { SumArmRepeated _ a => a.text == "dot"; _ => False })
             ((sumKinds pg) (shape [MkSumArm (MkName "dot" Refl) [] CheckNone])))
  s3 <- check "a sum arm with a field named tag is refused"
          (any (\k => case k of { SumFieldNamedTag _ a => a.text == "circle"; _ => False })
             ((sumKinds pg) (shape [MkSumArm (MkName "circle" Refl) [MkAttribute (MkName "tag" Refl) boolT] CheckNone])))
  d3 <- check "a derived relation over an ordered body is refused"
          ((refusedWith pg) "a derived relation over a nested, ordered, limited, nearest or paged body"
             (derived (MkNonEmpty x [y]) (RelOrder (RelRules (MkNonEmpty rule [])) (MkNonEmpty (MkOrdering x Ascending) []))))
  d4 <- check "a key naming an attribute the heading lacks is refused as unknown, never as narrower"
          (case (kinds pg) [derived (MkNonEmpty x [z]) (RelRules (MkNonEmpty rule []))] of
             [UnknownAttribute _ "z" _] => True
             _ => False)
  d5 <- check "a key naming an attribute twice is refused as repeated"
          (any (\k => case k of { KeyRepeatsAttribute _ "x" => True; _ => False })
             ((kinds pg) [derived (MkNonEmpty x [y, x]) (RelRules (MkNonEmpty rule []))]))
  d6 <- check "two derived relations reading each other are both refused as a cycle"
          (length (filter (\k => case k of { NotImplemented t => t == cycleText; _ => False })
             ((kinds pg) [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                     derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))])) == 2)
  d7 <- check "a derived relation reading another derived relation is admitted"
          (isNil ((kinds pg) [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                         derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]))
  d8 <- check "a derived relation reading itself is refused as a cycle"
          ((cycles pg) [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 1)
  d9 <- check "a relation reading into a cycle it is not on is not refused: Third -> View <-> Other refuses two"
          ((cycles pg) [derivedNamed third (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) [])),
                   derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) [])),
                   derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 2)
  d10 <- check "a read through an antijoin in a rule's selection closes a cycle"
          ((cycles pg) [derivedNamed view (MkNonEmpty x [y]) (RelRules (MkNonEmpty (antiOver other) [])),
                   derivedNamed other (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver view) []))] == 2)
  d11 <- check "a recursive body reading itself as self is admitted"
          (isNil ((kinds pg) [derivedNamed view (MkNonEmpty x [y])
                           (RelRecursive heading (MkNonEmpty rule []) (MkNonEmpty selfRule []))]))
  d12 <- check "a heading naming an attribute twice is refused once, at the second"
          (length (filter (\k => case k of { DuplicateAttribute _ "x" => True; _ => False })
             ((kinds pg) [MkRelation view (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty x [])) (MkNonEmpty (MkAttribute x boolT) [MkAttribute x boolT])
                                                         (RelRules (MkNonEmpty rule [])))])) == 1)
  d13 <- check "a tuple constraint over a derived relation is refused, never a table CHECK (Build's internal error unreachable)"
          (case (checkSchema pg) (inputOf $ describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "ViewCheck" Refl) Hidden (RuleTuple view (ExprField x))]) of
             Refused rs => any (\q => case q.kind of { NotImplemented t => t == "a tuple constraint over a derived relation"; _ => False }) (neToList rs)
             _ => False)
  d14 <- check "control: the same tuple constraint over the base relation is admitted"
          (case (checkSchema pg) (inputOf $ describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "BaseCheck" Refl) Hidden (RuleTuple base (ExprField x))]) of
             Done _ => True
             _ => False)
  pure (all id [d1, d2, g1, g2, s1, s2, s3, d3, d4, d5, d6, d7, d8, d9, d10, d11, d12, d13, d14])
  where
    cycles : (0 pg : Pg19Assumed) -> List RelationDesc -> Nat
    cycles pg rs = length (filter (\k => case k of { NotImplemented t => t == cycleText; _ => False }) ((kinds pg) rs))

    -- View(x, y) :- Base(x, y), not from(x, y).
    antiOver : Name -> RuleDesc
    antiOver from = MkRule [MkAtom (SourceRelation base) []]
                      [ExprAntijoin (SourceRelation from) [MkBinding x (ExprAttribute (safeNat 0) x), MkBinding y (ExprAttribute (safeNat 0) y)]]
                      (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])

    selfRule : RuleDesc
    selfRule = MkRule [MkAtom SourceSelf []]
                 []
                 (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])

