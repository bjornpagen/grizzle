||| Derived relations (lanes N-CONSTR, N-DERIVED): one keyed by its whole heading is admitted (a set's rows are distinct);
||| one keyed by fewer attributes is admitted where its body proves the key (distinct value tuples; arms determining their
||| head from it, disjoint on it), probed at commit over plain rules, and refused otherwise, as is a body that is not a flat
||| set. A tuple constraint over one is
||| admitted, checking nothing, where its body proves it (value tuples, rules over them, attributes the arms pin), refuted
||| where its rows are constants one of which breaks it, and otherwise probed at commit (Logical.DerivedCheck).
module DerivedRun

import Grizzle.UserName.Literal
import Grizzle.Json
import Grizzle.PgAxiom
import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.PgText
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Logical.DerivedCheck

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

public export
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
derivedNamed n key body = MkRelation n (DefinitionDerived (DerivedKeyDeclared key) heading body [])

derived : NonEmpty Name -> RelationExprDesc -> RelationDesc
derived = derivedNamed view

describeWith : List RelationDesc -> List ConstraintDesc -> SemanticDesc
describeWith rs cs = oneLayer (MkSchema layer noNames [] [] [] (baseRel :: rs) cs [] [] [] [] [] [] [] [] [] [] [] [] [] [])

shapeTag : Name
shapeTag = MkName "ShapeTag" Refl

-- A schema of the base relation, a sum type (no relation reads it) and its tags enumeration ShapeTag, its values
-- `tags`.
describeTagged : NonEmpty Name -> SumTypeDesc -> SemanticDesc
describeTagged tags s =
  oneLayer (MkSchema layer noNames [] [MkEnumeration shapeTag (ValuesOrdered (neToList tags))] [s] [baseRel] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

-- A schema of the base relation and a sum type, its tags enumeration's values its arms' tags.
describeSum : SumTypeDesc -> SemanticDesc
describeSum s = describeTagged (MkNonEmpty (neHead s.arms).tag (nubBy (\a, b => a.text == b.text) (filter (\t => t.text /= (neHead s.arms).tag.text) (map (.tag) (neTail s.arms))))) s

-- Shape: Square(side bool) | Dot: a sum of an arm with a field and a fieldless one.
shape : List SumArmDesc -> SumTypeDesc
shape more = MkSumType (MkName "Shape" Refl) shapeTag (MkNonEmpty (MkSumArm (MkName "square" Refl) [MkAttribute (MkName "side" Refl) boolT] CheckNone)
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

refusedWith : (0 pg : Pg19Assumed) -> (Unimplemented -> Bool) -> RelationDesc -> Bool
refusedWith pg what r = any (\k => case k of { NotImplemented t => what t; _ => False }) ((kinds pg) [r])

-- Counts(x, n) :- Base(x, _), n = count: one row per x, so (x) is a key of it.
countName : Name
countName = MkName "n" Refl

counted : NonEmpty Name -> RelationDesc
counted key = MkRelation view (DefinitionDerived (DerivedKeyDeclared key)
  (MkNonEmpty (MkAttribute countName (TypeScalar ScalarNatural)) [MkAttribute x boolT])
  (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation base) []] []
     (MkNonEmpty (MkProjected countName HeadCountNatural) [MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))])) [])) [])

countedLegacy : NonEmpty Name -> RelationDesc
countedLegacy key = MkRelation view (DefinitionDerived (DerivedKeyDeclared key)
  (MkNonEmpty (MkAttribute countName (TypeScalar ScalarInt8)) [MkAttribute x boolT])
  (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation base) []] []
     (MkNonEmpty (MkProjected countName HeadCount) [MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))])) [])) [])

isNotImplied : RefusalKind -> Bool
isNotImplied (DerivedKeyNotImplied _ _ _) = True
isNotImplied _ = False

notImplied : (0 pg : Pg19Assumed) -> RelationDesc -> Bool
notImplied pg r = any isNotImplied ((kinds pg) [r])

-- admitted, its key probed at commit (Logical.DerivedCheck)
probedKey : (0 pg : Pg19Assumed) -> List RelationDesc -> Bool
probedKey pg rs = case (checkSchema pg) (inputOf $ describeAll rs) of
  Done (s ** _) => length (derivedKeyChecks s) == 1
  _ => False

cycle : RefusalKind -> Bool
cycle (NotImplemented DerivedReadsItself) = True
cycle _ = False

shapedBody : Unimplemented -> Bool
shapedBody DerivedOverShapedBody = True
shapedBody _ = False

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
  d2 <- check "a derived relation keyed by fewer than all its attributes, which its body proves no key, is probed at commit"
          (probedKey pg [derived (MkNonEmpty y []) (RelRules (MkNonEmpty rule []))])
  k1 <- check "a derived relation keyed by its source's key, which determines the rest, is admitted"
          (isNil ((kinds pg) [derived (MkNonEmpty x []) (RelRules (MkNonEmpty rule []))]))
  k2 <- check "value tuples distinct on their key are admitted keyed by it"
          (isNil ((kinds pg) [valuesKeyed [[ValueBoolean True, ValueBoolean True], [ValueBoolean False, ValueBoolean True]]]))
  k3 <- check "value tuples agreeing on their key and differing elsewhere are refused"
          ((notImplied pg) (valuesKeyed [[ValueBoolean True, ValueBoolean True], [ValueBoolean True, ValueBoolean False]]))
  k4 <- check "two arms keyed by their source's key, a key head a distinct literal in each, are admitted"
          (isNil ((kinds pg) [tagged (MkNonEmpty x [z]) (armOf base [] [] (ValueBoolean True)) (armOf base [] [] (ValueBoolean False))]))
  k5 <- check "two arms over one key with no exclusion between them are probed at commit"
          (probedKey pg [otherBase, tagged (MkNonEmpty x []) (armOf base [] [] (ValueBoolean True)) (armOf other [] [] (ValueBoolean False))])
  k6 <- check "an arm excluding the other's rows by an antijoin on its relation by the key is disjoint from it"
          (isNil ((kinds pg) [otherBase, tagged (MkNonEmpty x [])
             (armOf base [] [ExprAntijoin (SourceRelation other) [MkBinding x (ExprAttribute (safeNat 0) x)]] (ValueBoolean True))
             (armOf other [] [] (ValueBoolean False))]))
  k7 <- check "two arms reading one keyed relation by its key, pinned to distinct literals, are disjoint"
          (isNil ((kinds pg) [tagged (MkNonEmpty x [])
             (armOf base [MkBinding y (ExprLiteral (ValueBoolean True))] [] (ValueBoolean True))
             (armOf base [MkBinding y (ExprLiteral (ValueBoolean False))] [] (ValueBoolean False))]))
  k8 <- check "control: the same two arms unpinned are probed at commit"
          (probedKey pg [tagged (MkNonEmpty x [])
             (armOf base [] [] (ValueBoolean True)) (armOf base [] [] (ValueBoolean False))])
  g1 <- check "a counting rule keyed by its group-by columns is admitted (natural count)"
          (case (checkSchema pg) (inputOf $ describe (counted (MkNonEmpty x []))) of
             Done _ => True
             _ => False)
  g1b <- check "a legacy int8 counting rule keyed by its group-by columns is admitted"
          (case (checkSchema pg) (inputOf $ describe (countedLegacy (MkNonEmpty x []))) of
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
  s4 <- check "a sum arm tagged by no value of its tags enumeration is refused, naming the arm"
          (case (checkSchema pg) (inputOf (describeTagged (MkNonEmpty (MkName "square" Refl) [MkName "dot" Refl]) (shape [MkSumArm (MkName "ring" Refl) [] CheckNone]))) of
             Refused qs => any (\q => case q.kind of { SumArmNotATag _ _ a => a.text == "ring"; _ => False }) (neToList qs)
             _ => False)
  s5 <- check "a value of the tags enumeration no arm is tagged by is refused, naming the value"
          (case (checkSchema pg) (inputOf (describeTagged (MkNonEmpty (MkName "square" Refl) [MkName "dot" Refl, MkName "ring" Refl]) (shape []))) of
             Refused qs => any (\q => case q.kind of { SumTagWithoutArm _ _ v => v.text == "ring"; _ => False }) (neToList qs)
             _ => False)
  d3 <- check "a derived relation over an ordered and taken body is admitted, keyed by its heading"
          (isNil ((kinds pg) [derived (MkNonEmpty x [y])
             (RelTake (RelOrder (RelRules (MkNonEmpty rule [])) (MkNonEmpty (MkOrdering x Descending) [])) (CountLiteral (MkSafeInt 1 Refl)))]))
  d4 <- check "a key naming an attribute the heading lacks is refused as unknown, never as narrower"
          (case (kinds pg) [derived (MkNonEmpty x [z]) (RelRules (MkNonEmpty rule []))] of
             [UnknownAttribute (OfDecl _) "z" _] => True
             _ => False)
  d5 <- check "a key naming an attribute twice is refused as repeated"
          (any (\k => case k of { KeyRepeatsAttribute _ "x" => True; _ => False })
             ((kinds pg) [derived (MkNonEmpty x [y, x]) (RelRules (MkNonEmpty rule []))]))
  d6 <- check "two derived relations reading each other are both refused as a cycle"
          (length (filter cycle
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
                                                         (RelRules (MkNonEmpty rule [])) [])])) == 1)
  d13 <- check "a tuple constraint over a derived relation its body does not prove is probed at commit, never a table CHECK"
          (case (checkSchema pg) (inputOf $ describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "ViewCheck" Refl) Hidden (RuleTuple view (ExprField x))]) of
             Done (s ** _) => length (derivedTupleChecks s) == 1
             _ => False)
  d14 <- check "control: the same tuple constraint over the base relation is admitted"
          (case (checkSchema pg) (inputOf $ describeWith [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))]
                               [MkConstraint (MkName "BaseCheck" Refl) Hidden (RuleTuple base (ExprField x))]) of
             Done _ => True
             _ => False)
  t1 <- check "a tuple constraint over value tuples each holding it is admitted, and checks nothing"
          (proved pg [valuesKeyed [[ValueBoolean True, ValueBoolean True], [ValueBoolean False, ValueBoolean True]]] (yIs True))
  t2 <- check "a tuple constraint over value tuples one of which breaks it is refuted (no write changes them)"
          (refusedTuple pg [valuesKeyed [[ValueBoolean True, ValueBoolean True], [ValueBoolean False, ValueBoolean False]]] (yIs True))
  t3 <- check "a tuple constraint every arm pins its attribute for is admitted, and checks nothing"
          (proved pg [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty (pinnedY True) [pinnedY True]))] (yIs True))
  t4 <- check "control: an arm pinning it otherwise over a base relation is probed at commit"
          (probed pg [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty (pinnedY True) [pinnedY False]))] (yIs True))
  t5 <- check "a tuple constraint over a rule reading value tuples is decided over the rows it derives"
          (proved pg [valuesNamed other [[ValueBoolean True, ValueBoolean True], [ValueBoolean False, ValueBoolean True]],
                     derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) []))] (yIs True))
  t6 <- check "control: the same rule over value tuples one breaking it is refuted"
          (refusedTuple pg [valuesNamed other [[ValueBoolean True, ValueBoolean False]],
                         derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty (ruleOver other) []))] (yIs True))
  t7 <- check "a tuple constraint whose `or` holds a refused term is refused at a node of the description, never at a path naming none (B23)"
          (let d = describeWith [] [MkConstraint (MkName "BaseOr" Refl) Hidden
                     (RuleTuple base (ExprOr (MkNonEmpty (ExprCompare CompareEq (ExprField x) (ExprLiteral (ValueText (pgText "timeback")))) [yIs True])))] in
           case (checkSchema pg) (inputOf d) of
             Refused rs => all (\q => case q.at of
                                       InDescription p => case nodeIndex d p of { Found _ => True; Missing => False }
                                       _ => False) (neToList rs)
             _ => False)
  dk1 <- check "a key declared over a derived relation its body does not prove is a law probed at commit, never refused"
          (declaredKeyProbes pg [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))] (MkNonEmpty y []) == Found 1)
  dk2 <- check "a key declared over a derived relation holding its own key is proved, probing nothing"
          (declaredKeyProbes pg [derived (MkNonEmpty x []) (RelRules (MkNonEmpty rule []))] (MkNonEmpty x [y]) == Found 0)
  dk3 <- check "a key declared over a derived relation its rules prove (its source's key) is proved, probing nothing"
          (declaredKeyProbes pg [derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty rule []))] (MkNonEmpty x []) == Found 0)
  dk4 <- check "two arms over one key with no exclusion between them, a key declared over them, are probed at commit"
          (declaredKeyProbes pg [otherBase, tagged (MkNonEmpty x [y, z]) (armOf base [] [] (ValueBoolean True)) (armOf other [] [] (ValueBoolean False))]
             (MkNonEmpty x []) == Found 1)
  dk5 <- check "a key declared over constant rows agreeing on it is refused, naming the keys the body proves"
          (case (checkSchema pg) (inputOf $ describeWith [valuesNamed other [[ValueBoolean True, ValueBoolean True], [ValueBoolean False, ValueBoolean True]]]
                                   [MkConstraint (MkName "OtherKey" Refl) Hidden (RuleKey (MkSide other (MkNonEmpty (TermAttribute y) []) []))]) of
             Refused qs => any (\q => isNotImplied q.kind) (neToList qs)
             _ => False)
  dk6 <- check "a key declared over a rule under an antijoin its body does not prove is probed at commit"
          (declaredKeyProbes pg [otherBase, derived (MkNonEmpty x [y]) (RelRules (MkNonEmpty (antiOver other) []))] (MkNonEmpty y []) == Found 1)
  inf1 <- check "an inclusion from a derived relation's inferred refinement attribute (cast) onto a matching refinement target is admitted (BLK-14)"
          (case (checkSchema pg) (inputOf $ inferredSchema [stageKeyRef] [rawIntRel, targetStageRel, derivedStageRel] [inclDerived derivedStageName targetStageName (MkNonEmpty stageAttr [])]) of
             Done _ => True
             _ => False)
  inf2 <- check "control: an inclusion from an inferred refinement attribute onto a distinct checked refinement is still refused GZ0402"
          (refusedTypes pg (inferredSchema [stageKeyRef, otherKeyRef] [rawIntRel, targetOtherRel, derivedStageRel] [inclDerived derivedStageName targetOtherName (MkNonEmpty stageAttr [])]))
  inf3 <- check "a derived-over-derived inferred refinement chain satisfies both inclusion and declared-key checks"
          (case (checkSchema pg) (inputOf $ inferredSchema [stageKeyRef] [rawIntRel, targetStageRel, derivedStageRel, derivedStage2Rel]
                   [ inclDerived derivedStage2Name targetStageName (MkNonEmpty stageAttr [])
                   , MkConstraint (MkName "DerivedStage2Key" Refl) Hidden (RuleKey (MkSide derivedStage2Name (MkNonEmpty (TermAttribute stageAttr) []) [])) ]) of
             Done _ => True
             _ => False)
  inf4 <- check "control: an inferred unbounded text expression into a byte-bounded text target is still refused GZ0402"
          (refusedTypes pg (inferredSchema [] [rawTextRel, boundedTargetRel, derivedLowerRel] [inclDerived derivedLowerName boundedTargetName (MkNonEmpty labelAttr [])]))
  inf5 <- check "an inclusion from derived inferred cast and conditional refinement attributes (SittingLimit shape) is admitted"
          (case (checkSchema pg) (inputOf $ inferredSchema [stageKeyRef, microsRef] [rawLimitRel, targetLimitRel, derivedLimitRel]
                   [inclDerived derivedLimitName targetLimitName (MkNonEmpty stageAttr [microsAttr])]) of
             Done _ => True
             _ => False)
  ru1 <- check "a long-named selected inclusion (WHERE clause) emits no ReferencedUnique and is admitted without GZ0112"
          (case (checkSchema pg) (inputOf $ inferredSchema [] [longParentRel, longChildRel]
                   [MkConstraint longInclName Hidden (RuleInclusion
                      (MkSide longChildName (MkNonEmpty (TermAttribute x) [TermAttribute y]) [ExprCompare CompareEq (ExprField y) (ExprLiteral (ValueBoolean True))])
                      (MkSide longParentName (MkNonEmpty (TermAttribute x) [TermAttribute y]) []))]) of
             Done _ => True
             _ => False)
  ru2 <- check "a long-named inclusion onto a derived relation emits no ReferencedUnique and is admitted without GZ0112"
          (case (checkSchema pg) (inputOf $ inferredSchema [] [longParentRel, longChildRel, longDerivedTarget]
                   [MkConstraint longInclName Hidden (RuleInclusion
                      (MkSide longChildName (MkNonEmpty (TermAttribute x) [TermAttribute y]) [])
                      (MkSide longDerivedName (MkNonEmpty (TermAttribute x) [TermAttribute y]) []))]) of
             Done _ => True
             _ => False)
  ru3 <- check "a long-named native inclusion minting an actual ReferencedUnique past 63 bytes is refused GZ0112"
          (case (checkSchema pg) (inputOf $ inferredSchema [] [longParentRel, longChildRel]
                   [MkConstraint longInclName Hidden (RuleInclusion
                      (MkSide longChildName (MkNonEmpty (TermAttribute x) [TermAttribute y]) [])
                      (MkSide longParentName (MkNonEmpty (TermAttribute x) [TermAttribute y]) []))]) of
             Refused qs => any (\q => case q.kind of { DerivedNameTooLong _ _ => True; _ => False }) (neToList qs)
             _ => False)
  pure (all id (the (List Bool) [d1, d2, k1, k2, k3, k4, k5, k6, k7, k8, g1, g1b, g2, s1, s2, s3, s4, s5, d3, d4, d5, d6, d7, d8, d9, d10, d11, d12, d13, d14, t1, t2, t3, t4, t5, t6, t7, dk1, dk2, dk3, dk4, dk5, dk6, inf1, inf2, inf3, inf4, inf5, ru1, ru2, ru3]))
  where
    longParentName, longChildName, longDerivedName, longInclName : Name
    longParentName = MkName "LongTargetParentTableName" Refl
    longChildName = MkName "LongChildTableName" Refl
    longDerivedName = MkName "LongDerivedTargetViewName" Refl
    longInclName = MkName "LongInclusionConstraintNameExceedingSixtyThree" Refl

    longParentRel, longChildRel, longDerivedTarget : RelationDesc
    longParentRel = MkRelation longParentName (DefinitionBase (MkNonEmpty x []) (WriteInsertOnly ClockOwnRows)
                      (MkNonEmpty (MkBaseAttribute x boolT WritingCaller) [MkBaseAttribute y boolT WritingCaller]))
    longChildRel = MkRelation longChildName (DefinitionBase (MkNonEmpty x []) (WriteInsertOnly ClockOwnRows)
                     (MkNonEmpty (MkBaseAttribute x boolT WritingCaller) [MkBaseAttribute y boolT WritingCaller]))
    longDerivedTarget = MkRelation longDerivedName (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty x [y]))
                          heading (RelRules (MkNonEmpty (ruleOver longParentName) [])) [])
    stageKeyName, otherKeyName, microsName, rawIntName, targetStageName, targetOtherName, derivedStageName, derivedStage2Name : Name
    stageKeyName = MkName "StageKey" Refl
    otherKeyName = MkName "OtherKey" Refl
    microsName = MkName "Micros" Refl
    rawIntName = MkName "RawInt" Refl
    targetStageName = MkName "TargetStage" Refl
    targetOtherName = MkName "TargetOther" Refl
    derivedStageName = MkName "DerivedStage" Refl
    derivedStage2Name = MkName "DerivedStage2" Refl

    rawTextName, boundedTargetName, derivedLowerName, rawLimitName, targetLimitName, derivedLimitName : Name
    rawTextName = MkName "RawText" Refl
    boundedTargetName = MkName "BoundedTarget" Refl
    derivedLowerName = MkName "DerivedLower" Refl
    rawLimitName = MkName "RawLimit" Refl
    targetLimitName = MkName "TargetLimit" Refl
    derivedLimitName = MkName "DerivedLimit" Refl

    nAttr, stageAttr, labelAttr, microsAttr, flagAttr, altAttr : Name
    nAttr = MkName "n" Refl
    stageAttr = MkName "stage" Refl
    labelAttr = MkName "label" Refl
    microsAttr = MkName "micros" Refl
    flagAttr = MkName "flag" Refl
    altAttr = MkName "alt" Refl

    int8T, stageKeyT, otherKeyT, microsT, unboundedTextT, boundedTextT : TypeDesc
    int8T = TypeScalar ScalarInt8
    stageKeyT = TypeRefinement stageKeyName
    otherKeyT = TypeRefinement otherKeyName
    microsT = TypeRefinement microsName
    unboundedTextT = TypeText [] BytesUnbounded
    boundedTextT = TypeText [] (BytesAtMost (MkSafeInt 32 Refl))

    nonNegCheck : CheckDesc
    nonNegCheck = case checkBool (isIntegerText "0") of
      IsTrue p => CheckPredicate (ExprCompare CompareGe ExprValue (ExprLiteral (ValueInteger (MkIntegerText "0" p))))
      IsFalse _ => CheckNone

    stageKeyRef, otherKeyRef, microsRef : RefinementDesc
    stageKeyRef = MkRefinement stageKeyName int8T nonNegCheck
    otherKeyRef = MkRefinement otherKeyName int8T nonNegCheck
    microsRef = MkRefinement microsName int8T nonNegCheck

    rawIntRel, targetStageRel, targetOtherRel, derivedStageRel, derivedStage2Rel : RelationDesc
    rawIntRel = MkRelation rawIntName (DefinitionBase (MkNonEmpty nAttr []) (WriteInsertOnly ClockOwnRows)
                  (MkNonEmpty (MkBaseAttribute nAttr int8T WritingCaller) []))
    targetStageRel = MkRelation targetStageName (DefinitionBase (MkNonEmpty stageAttr []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute stageAttr stageKeyT WritingCaller) []))
    targetOtherRel = MkRelation targetOtherName (DefinitionBase (MkNonEmpty stageAttr []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute stageAttr otherKeyT WritingCaller) []))
    derivedStageRel = MkRelation derivedStageName (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty stageAttr []))
                        (MkNonEmpty (MkAttribute stageAttr TypeInferred) [])
                        (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation rawIntName) []] []
                          (MkNonEmpty (MkProjected stageAttr (HeadTerm (ExprCast stageKeyT (ExprAttribute (safeNat 0) nAttr)))) [])) [])) [])
    derivedStage2Rel = MkRelation derivedStage2Name (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty stageAttr []))
                         (MkNonEmpty (MkAttribute stageAttr TypeInferred) [])
                         (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation derivedStageName) []] []
                           (MkNonEmpty (MkProjected stageAttr (HeadTerm (ExprAttribute (safeNat 0) stageAttr))) [])) [])) [])

    rawTextRel, boundedTargetRel, derivedLowerRel : RelationDesc
    rawTextRel = MkRelation rawTextName (DefinitionBase (MkNonEmpty nAttr []) (WriteInsertOnly ClockOwnRows)
                   (MkNonEmpty (MkBaseAttribute nAttr int8T WritingCaller) [MkBaseAttribute labelAttr unboundedTextT WritingCaller]))
    boundedTargetRel = MkRelation boundedTargetName (DefinitionBase (MkNonEmpty labelAttr []) (WriteInsertOnly ClockOwnRows)
                         (MkNonEmpty (MkBaseAttribute labelAttr boundedTextT WritingCaller) []))
    derivedLowerRel = MkRelation derivedLowerName (DefinitionDerived DerivedKeyInferred
                        (MkNonEmpty (MkAttribute labelAttr TypeInferred) [])
                        (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation rawTextName) []] []
                          (MkNonEmpty (MkProjected labelAttr (HeadTerm (ExprCompute FnLower [ExprAttribute (safeNat 0) labelAttr]))) [])) [])) [])

    rawLimitRel, targetLimitRel, derivedLimitRel : RelationDesc
    rawLimitRel = MkRelation rawLimitName (DefinitionBase (MkNonEmpty nAttr []) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute nAttr int8T WritingCaller)
                      [ MkBaseAttribute flagAttr boolT WritingCaller
                      , MkBaseAttribute microsAttr int8T WritingCaller
                      , MkBaseAttribute altAttr int8T WritingCaller ]))
    targetLimitRel = MkRelation targetLimitName (DefinitionBase (MkNonEmpty stageAttr [microsAttr]) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute stageAttr stageKeyT WritingCaller)
                         [MkBaseAttribute microsAttr microsT WritingCaller]))
    derivedLimitRel = MkRelation derivedLimitName (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty stageAttr [microsAttr]))
                        (MkNonEmpty (MkAttribute stageAttr TypeInferred) [MkAttribute microsAttr TypeInferred])
                        (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelation rawLimitName) []] []
                          (MkNonEmpty (MkProjected stageAttr (HeadTerm (ExprCast stageKeyT (ExprAttribute (safeNat 0) nAttr))))
                            [MkProjected microsAttr (HeadTerm (ExprCond (ExprAttribute (safeNat 0) flagAttr)
                              (ExprCast microsT (ExprAttribute (safeNat 0) microsAttr))
                              (ExprCast microsT (ExprAttribute (safeNat 0) altAttr))))])) [])) [])

    inferredSchema : List RefinementDesc -> List RelationDesc -> List ConstraintDesc -> SemanticDesc
    inferredSchema rfs rs cs = oneLayer (MkSchema layer noNames rfs [] [] rs cs [] [] [] [] [] [] [] [] [] [] [] [] [] [])

    inclDerived : Name -> Name -> NonEmpty Name -> ConstraintDesc
    inclDerived f t as = MkConstraint (MkName "DerivedIncl" Refl) Hidden
      (RuleInclusion (MkSide f (neMap TermAttribute as) []) (MkSide t (neMap TermAttribute as) []))

    refusedTypes : (0 pg : Pg19Assumed) -> SemanticDesc -> Bool
    refusedTypes pg d = case (checkSchema pg) (inputOf d) of
      Refused qs => any (\q => case q.kind of { InclusionDependencyTypes _ _ _ => True; _ => False }) (neToList qs)
      _ => False

    cycles : (0 pg : Pg19Assumed) -> List RelationDesc -> Nat
    cycles pg rs = length (filter cycle ((kinds pg) rs))

    -- View(x, y) :- Base(x, y), not from(x, y).
    antiOver : Name -> RuleDesc
    antiOver from = MkRule [MkAtom (SourceRelation base) []]
                      [ExprAntijoin (SourceRelation from) [MkBinding x (ExprAttribute (safeNat 0) x), MkBinding y (ExprAttribute (safeNat 0) y)]]
                      (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])

    selfRule : RuleDesc
    selfRule = MkRule [MkAtom SourceSelf []]
                 []
                 (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])


    -- View(x, y) of value tuples, keyed by x.
    valuesKeyed : List (Vect 2 ValueDesc) -> RelationDesc
    valuesKeyed ts = derived (MkNonEmpty x []) (RelValues heading Refl ts)

    -- A rule reading `from`'s x and y, its atom bound by `bs`, filtered by `sel`, z the literal `tag`.
    armOf : Name -> List BindingDesc -> List ExprDesc -> ValueDesc -> RuleDesc
    armOf from bs sel tag = MkRule [MkAtom (SourceRelation from) bs] sel
      (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x)))
                  [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y)), MkProjected z (HeadTerm (ExprLiteral tag))])

    -- View(x, y, z) :- the two arms, keyed by `key`.
    tagged : NonEmpty Name -> RuleDesc -> RuleDesc -> RelationDesc
    tagged key a b = MkRelation view (DefinitionDerived (DerivedKeyDeclared key)
      (MkNonEmpty (MkAttribute x boolT) [MkAttribute y boolT, MkAttribute z boolT]) (RelRules (MkNonEmpty a [b])) [])

    -- Other, a second base relation keyed by x.
    otherBase : RelationDesc
    otherBase = MkRelation other (DefinitionBase (MkNonEmpty x []) (WriteInsertOnly ClockOwnRows)
                  (MkNonEmpty (MkBaseAttribute x boolT WritingCaller) [MkBaseAttribute y boolT WritingCaller]))

    -- The tuple constraint y = b over View.
    yIs : Bool -> ExprDesc
    yIs b = ExprCompare CompareEq (ExprField y) (ExprLiteral (ValueBoolean b))

    withCheck : List RelationDesc -> ExprDesc -> SemanticDesc
    withCheck rs p = describeWith rs [MkConstraint (MkName "ViewCheck" Refl) Hidden (RuleTuple view p)]

    -- admitted with `n` tuple constraints over derived relations probed at commit
    probing : Nat -> (0 pg : Pg19Assumed) -> List RelationDesc -> ExprDesc -> Bool
    probing n pg rs p = case (checkSchema pg) (inputOf $ withCheck rs p) of
      Done (s ** _) => length (derivedTupleChecks s) == n
      _ => False

    proved : (0 pg : Pg19Assumed) -> List RelationDesc -> ExprDesc -> Bool
    proved = probing 0

    probed : (0 pg : Pg19Assumed) -> List RelationDesc -> ExprDesc -> Bool
    probed = probing 1

    refusedTuple : (0 pg : Pg19Assumed) -> List RelationDesc -> ExprDesc -> Bool
    refusedTuple pg rs p = case (checkSchema pg) (inputOf $ withCheck rs p) of
      Refused qs => any (\q => case q.kind of { TupleRefutedByBody _ _ => True; _ => False }) (neToList qs)
      _ => False

    -- View(x, y) :- Base(x, b), y pinned to the literal b by the atom.
    pinnedY : Bool -> RuleDesc
    pinnedY b = MkRule [MkAtom (SourceRelation base) [MkBinding y (ExprLiteral (ValueBoolean b))]] []
      (MkNonEmpty (MkProjected x (HeadTerm (ExprAttribute (safeNat 0) x))) [MkProjected y (HeadTerm (ExprAttribute (safeNat 0) y))])

    -- admitted with a key declared over View, its attributes `key`: the probes of keys declared over derived relations
    -- (Logical.DerivedCheck's DeclaredKey), or Missing where it is refused
    declaredKeyProbes : (0 pg : Pg19Assumed) -> List RelationDesc -> NonEmpty Name -> Lookup Nat
    declaredKeyProbes pg rs (MkNonEmpty k ks) =
      case (checkSchema pg) (inputOf $ describeWith rs [MkConstraint (MkName "ViewKey" Refl) Hidden (RuleKey (MkSide view (MkNonEmpty (TermAttribute k) (map TermAttribute ks)) []))]) of
        Done (s ** _) => Found (length (filter (\c => case keyCheckKey c of { DeclaredKey _ _ => True; OwnKey => False }) (derivedKeyChecks s)))
        _ => Missing

    -- `n`(x, y) of value tuples keyed by its heading.
    valuesNamed : Name -> List (Vect 2 ValueDesc) -> RelationDesc
    valuesNamed n ts = derivedNamed n (MkNonEmpty x [y]) (RelValues heading Refl ts)
