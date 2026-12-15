||| C-DESC's acceptance, on every compile input of the corpus (desc-corpus/,
||| written by the TypeScript writer, packages/schema, from its fixture modules and the wire's example):
|||
||| - Round trip: each text reads, and writes back byte-identical, its digest the TypeScript writer's.
||| - Permutation: the description with every set reversed writes the same text and the same digest.
||| - Sidecars: the digest and the description's text are the same with the spans and the emit map emptied.
||| - Preorder: nodeIndex and nodeIndexes name the nodes the writer's spans name.
||| - Refusals: every non-canonical mutation of a corpus text is refused with its code and the path of its node.
|||
||| Each `<name>.desc` is one compile input's canonical text (kept out of the formatter's reach), `<name>.digest` its
||| description's digest as the TypeScript writer computes it.
|||
||| `idris2 --build grizzle-core-desc-test.ipkg && build/exec/grizzle-core-desc-test desc-corpus [sink.desc]` (the
||| optional second path receives the every-arm input's text, for the TypeScript reader's cross-check).
module DescTest

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.String
import System
import System.File
import System.Directory
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Located
import Grizzle.Encoding.Sha256
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/core/test/src/DescTest.idr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Encoding.Text
import Grizzle.Base.Ascii
import Grizzle.Desc.Wire.Read
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/core/test/src/DescTest.idr
=======
import Grizzle.Desc.Located
import Grizzle.Encoding.Sha256
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Located
import Grizzle.Encoding.Sha256
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Located
import Grizzle.Encoding.Sha256
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| A compile input's text read as the engine reads it: its UTF-8 bytes, through the canonical JSON reader.
decodeText : String -> DescRead
decodeText s = decodeInputBytes (bytesFromUtf8 s)

------------------------------------------------------------------------------------------------------------------------
-- Every set reversed
------------------------------------------------------------------------------------------------------------------------

revNE : Prelude.NonEmpty a -> Prelude.NonEmpty a
revNE = neReverse

mapNE : (a -> b) -> Prelude.NonEmpty a -> Prelude.NonEmpty b
mapNE f (MkNonEmpty x xs) = MkNonEmpty (f x) (map f xs)

rType : TypeDesc -> TypeDesc
rType (TypeText ps b) = TypeText (reverse ps) b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
rType (TypePattern fs) = TypePattern (reverse fs)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
rType (TypePattern fs) = TypePattern (reverse fs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
rType (TypePattern fs) = TypePattern (reverse fs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
rType (TypePattern fs) = TypePattern (reverse fs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rType (TypeRange e) = TypeRange (rType e)
rType (TypeEnum n (SubsetSome vs)) = TypeEnum n (SubsetSome (revNE vs))
rType t = t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A claims shape with each arm's attribute set reversed (the arms a sequence, kept).
rShape : ClaimsShapeDesc -> ClaimsShapeDesc
rShape ClaimsProduct = ClaimsProduct
rShape (ClaimsSum xs) = ClaimsSum (mapNE (\a => MkClaimArm a.name (revNE a.attributes)) xs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rAttr : AttributeDesc -> AttributeDesc
rAttr a = MkAttribute a.name (rType a.type)

rValue : ValueDesc -> ValueDesc
rValue (ValueTyped t x) = ValueTyped (rType t) x
rValue v = v

mutual
  rExpr : ExprDesc -> ExprDesc
  rExpr (ExprLiteral v) = ExprLiteral (rValue v)
  rExpr (ExprCompute f as) = ExprCompute f (rExprs as)
  rExpr (ExprCompare o l r) = ExprCompare o (rExpr l) (rExpr r)
  rExpr (ExprAnd (MkNonEmpty a as)) = ExprAnd (revNE (MkNonEmpty (rExpr a) (rExprs as)))
  rExpr (ExprOr (MkNonEmpty a as)) = ExprOr (revNE (MkNonEmpty (rExpr a) (rExprs as)))
  rExpr (ExprNot a) = ExprNot (rExpr a)
  rExpr (ExprCond p t f) = ExprCond (rExpr p) (rExpr t) (rExpr f)
  rExpr (ExprBetween a l h) = ExprBetween (rExpr a) (rExpr l) (rExpr h)
  rExpr (ExprIn a vs) = ExprIn (rExpr a) (revNE (mapNE rValue vs))
  rExpr (ExprCast t a) = ExprCast (rType t) (rExpr a)
  rExpr (ExprSemijoin s bs) = ExprSemijoin (rSource s) (reverse (rBindings bs))
  rExpr (ExprAntijoin s bs) = ExprAntijoin (rSource s) (reverse (rBindings bs))
  rExpr (ExprCall f as) = ExprCall f (reverse (rArgs as))
  rExpr (ExprConstantAt r a (MkNonEmpty k ks)) = ExprConstantAt r a (MkNonEmpty (rExpr k) (rExprs ks))
  rExpr (ExprConstantHas r (MkNonEmpty k ks)) = ExprConstantHas r (MkNonEmpty (rExpr k) (rExprs ks))
  rExpr (ExprSumTag a) = ExprSumTag (rExpr a)
  rExpr (ExprSumAttribute a t n) = ExprSumAttribute (rExpr a) t n
  rExpr (ExprSumMake s t as) = ExprSumMake s t (reverse (rArgs as))
  rExpr (ExprCases s (MkNonEmpty a as)) = ExprCases (rExpr s) (revNE (MkNonEmpty (rArm a) (rArms as)))
  rExpr e = e

  rExprs : List ExprDesc -> List ExprDesc
  rExprs [] = []
  rExprs (e :: es) = rExpr e :: rExprs es

  rBindings : List BindingDesc -> List BindingDesc
  rBindings [] = []
  rBindings (MkBinding a v :: bs) = MkBinding a (rExpr v) :: rBindings bs

  rArgs : List ArgumentDesc -> List ArgumentDesc
  rArgs [] = []
  rArgs (MkArgument n v :: as) = MkArgument n (rExpr v) :: rArgs as

  rArm : CaseArmDesc -> CaseArmDesc
  rArm (MkCaseArm t v) = MkCaseArm t (rExpr v)

  rArms : List CaseArmDesc -> List CaseArmDesc
  rArms [] = []
  rArms (a :: as) = rArm a :: rArms as

  rSource : SourceDesc -> SourceDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  rSource (SourceQuery n bs) = SourceQuery n (reverse (rArgs bs))
=======
  rSource (SourceQuery n bs rs) = SourceQuery n (reverse (rArgs bs)) (reverse rs)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  rSource (SourceQuery n bs rs) = SourceQuery n (reverse (rArgs bs)) (reverse rs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  rSource (SourceQuery n bs rs) = SourceQuery n (reverse (rArgs bs)) (reverse rs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  rSource (SourceQuery n bs rs) = SourceQuery n (reverse (rArgs bs)) (reverse rs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  rSource (SourceCall f as) = SourceCall f (reverse (rArgs as))
  rSource s = s

rCheck : CheckDesc -> CheckDesc
rCheck (CheckPredicate p) = CheckPredicate (rExpr p)
rCheck c = c

rRule : RuleDesc -> RuleDesc
rRule r =
  MkRule (map (\a => MkAtom (rSource a.source) (reverse (rBindings a.bindings))) r.atoms)
         (reverse (rExprs r.selection))
         (revNE (mapNE (\p => MkProjected p.name (rHead p.head)) r.projection))
  where
    rHead : HeadDesc -> HeadDesc
    rHead (HeadTerm v) = HeadTerm (rExpr v)
    rHead (HeadAggregate f a) = HeadAggregate f (rExpr a)
    rHead h = h

rRel : RelationExprDesc -> RelationExprDesc
rRel (RelRules rs) = RelRules (revNE (mapNE rRule rs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rRel (RelValues h ts) = RelValues (revNE (mapNE rAttr h)) (reverse (map (\t => reverse (map rValue t)) ts))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rRel (RelValues h ok ts) = let h' = revNE (mapNE rAttr h) in case relValues h' (reverse (rows h' ts)) of
    IsValues r => r
    -- a heading given in reverse is sorted back by relValues: a refusal leaves the tuples out, so the texts differ
    ValuesNameTwice _ => RelValues h ok []
  where
    rows : (h' : Prelude.NonEmpty AttributeDesc) -> List (Vect n ValueDesc) -> List (Vect (neLength h') ValueDesc)
    rows _ [] = []
    rows h' (t :: rest) = case exactVect (neLength h') (reverse (map rValue (vectList t))) of
      Found v => v :: rows h' rest
      Missing => rows h' rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rRel (RelRecursive h b i) = RelRecursive (revNE (mapNE rAttr h)) (revNE (mapNE rRule b)) (revNE (mapNE rRule i))
rRel (RelNest i n c ch) = RelNest (rRel i) n c (rRel ch)
rRel (RelOrder i by) = RelOrder (rRel i) by
rRel (RelTake i c) = RelTake (rRel i) c
rRel (RelNearest i by c) = RelNearest (rRel i) by c
rRel (RelPage i by f) = RelPage (rRel i) by f

rParam : ParamDesc -> ParamDesc
rParam p = MkParam p.name (pt p.type)
  where
    pt : ParamTypeDesc -> ParamTypeDesc
    pt (ParamScalar t) = ParamScalar (rType t)
    pt (ParamRelation h) = ParamRelation (revNE (mapNE rAttr h))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    pt ParamPattern = ParamPattern
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

rSide : SideDesc -> SideDesc
rSide s = MkSide s.relation s.terms (reverse (rExprs s.whereConjuncts))

rConstraint : ConstraintDesc -> ConstraintDesc
rConstraint c = MkConstraint c.name c.disclosure (rule c.rule)
  where
    rule : ConstraintRuleDesc -> ConstraintRuleDesc
    rule (RuleKey s) = RuleKey (rSide s)
    rule (RuleInclusion f t) = RuleInclusion (rSide f) (rSide t)
    rule (RuleTuple r p) = RuleTuple r (rExpr p)
    rule (RuleDenial v) = RuleDenial (rRel v)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    rule (RuleSequence m s) = RuleSequence (rSide m) s
    rule (RuleHierarchy m s r) = RuleHierarchy (rSide m) s r
    rule r = r

rRelation : RelationDesc -> RelationDesc
rRelation r = MkRelation r.name r.key (def r.definition)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    rule (RuleSequence m s w) = RuleSequence (rSide m) s w
    rule (RuleHierarchy m s r w) = RuleHierarchy (rSide m) s r w
    rule (RuleFold f m s e) = RuleFold f m (rSide s) (rSide e)
    rule (RuleCounted m s) = RuleCounted (rSide m) s
    rule r = r

rRelation : RelationDesc -> RelationDesc
rRelation r = MkRelation r.name (def r.definition)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    writing : WritingDesc -> WritingDesc
    writing (WritingComputed e) = WritingComputed (rExpr e)
    writing w = w
    def : DefinitionDesc -> DefinitionDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    def (DefinitionBase m as) = DefinitionBase m (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived h b) = DefinitionDerived (revNE (mapNE rAttr h)) (rRel b)
=======
    def (DefinitionBase k m as) = DefinitionBase k m (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived k h b g) = DefinitionDerived k (revNE (mapNE rAttr h)) (rRel b) (reverse g)
    def (DefinitionImported k s h) = DefinitionImported k s (revNE (mapNE rAttr h))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    def (DefinitionBase k m as) = DefinitionBase k m (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived k h b g) = DefinitionDerived k (revNE (mapNE rAttr h)) (rRel b) (reverse g)
    def (DefinitionImported k s h) = DefinitionImported k s (revNE (mapNE rAttr h))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    def (DefinitionBase k m as) = DefinitionBase k m (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived k h b g) = DefinitionDerived k (revNE (mapNE rAttr h)) (rRel b) (reverse g)
    def (DefinitionImported k s h) = DefinitionImported k s (revNE (mapNE rAttr h))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    def (DefinitionBase k m as) = DefinitionBase k m (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived k h b g) = DefinitionDerived k (revNE (mapNE rAttr h)) (rRel b) (reverse g)
    def (DefinitionImported k s h) = DefinitionImported k s (revNE (mapNE rAttr h))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

rTuples : PolicyTuplesDesc -> PolicyTuplesDesc
rTuples (PolicyWhere p) = PolicyWhere (rExpr p)
rTuples t = t

rPolicy : PolicyDesc -> PolicyDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rPolicy p = MkPolicy p.principal p.relation (rule p.rule)
  where
    rule : PolicyRuleDesc -> PolicyRuleDesc
    rule (RuleRead as u) = RuleRead (revNE as) (rTuples u)
    rule (RuleInsert c) = RuleInsert (rTuples c)
    rule (RuleUpdate as u c) = RuleUpdate (revNE as) (rTuples u) (rTuples c)
    rule (RuleDelete u) = RuleDelete (rTuples u)

rUpdate : UpdateProgramDesc -> UpdateProgramDesc
rUpdate u =
  MkUpdateProgram u.name u.mode (reverse (map rParam u.params)) (revNE (mapNE change u.changes))
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rPolicy p = MkPolicy p.principal p.relation (rTuples p.rows)

rUpdate : UpdateProgramDesc -> UpdateProgramDesc
rUpdate u =
  MkUpdateProgram u.name u.mode (reverse (map rParam u.params)) (mapNE stratum u.strata)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected) (reverse u.gates) (reverse u.scans)
                  (map (\a => MkOutcomeArm a.arm (rRel a.body)) u.outcome)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected) (reverse u.gates)
                  (map (\a => MkOutcomeArm a.arm (rRel a.body)) u.outcome)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected) (reverse u.gates)
                  (map (\a => MkOutcomeArm a.arm (rRel a.body)) u.outcome)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected) (reverse u.gates)
                  (map (\a => MkOutcomeArm a.arm (rRel a.body)) u.outcome)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    tuples : TuplesDesc -> TuplesDesc
    tuples (TuplesExpr b) = TuplesExpr (rRel b)
    tuples t = t
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    change : ChangeDesc -> ChangeDesc
    change c = MkChange c.op c.relation (tuples c.tuples) (reverse (rExprs c.guards))

rEndpoint : EndpointDesc -> EndpointDesc
rEndpoint (EndpointMcp n t l p d a ts rs) = EndpointMcp n t l p d a (revNE ts) (reverse (map res rs))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    branch : BranchDesc -> BranchDesc
    branch b = MkBranchDesc (tuples b.tuples) (reverse (rExprs b.guards))
    change : ChangeDesc -> ChangeDesc
    change c = MkChange c.op c.target (revNE (mapNE branch c.branches))
    stratum : StratumDesc -> StratumDesc
    stratum s = MkStratumDesc (map (\l => MkLetDesc l.name (rRel l.body)) s.lets) (revNE (mapNE change s.changes))

rEndpoint : EndpointDesc -> EndpointDesc
rEndpoint (EndpointMcp n t d a ts qs rs) = EndpointMcp n t d a (revNE ts) (reverse qs) (reverse (map res rs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    res : McpResourceDesc -> McpResourceDesc
    res (ResourceApp n' h c b) = ResourceApp n' h (MkCsp (reverse c.connect) (reverse c.resource) (reverse c.frame) (reverse c.baseUri)) b
    res r = r
rEndpoint (EndpointHttp n l p rs) = EndpointHttp n l p (revNE rs)

rPayload : PayloadDesc -> PayloadDesc
rPayload p = MkPayload (reverse (map attr p.attributes))
  where
    attr : PayloadAttributeDesc -> PayloadAttributeDesc
    attr (PayloadSequence n (ElementTuple as)) = PayloadSequence n (ElementTuple (revNE as))
    attr (PayloadTagged n as) = PayloadTagged n (mapNE (\t => MkTaggedArm t.tag (reverse t.attributes)) as)
    attr a = a

rFinish : FinishDesc -> FinishDesc
rFinish f = MkFinish (reverse f.reads) (rPayload f.output) (err f.error) f.uses f.retry f.waits f.commit
  where
    err : ErrorPayloadDesc -> ErrorPayloadDesc
    err (ErrorPayload p) = ErrorPayload (rPayload p)
    err e = e

mutual
  rSpawn : SpawnDesc -> SpawnDesc
  rSpawn (SpawnOne t i) = SpawnOne t (reverse (rArgs i))
  rSpawn (SpawnEach o s t i) = SpawnEach o s t (reverse (rArgs i))
  rSpawn (SpawnByArm a (MkNonEmpty x xs)) = SpawnByArm a (revNE (MkNonEmpty (rArmSpawns x) (rArmSpawnsList xs)))

  rSpawns : List SpawnDesc -> List SpawnDesc
  rSpawns [] = []
  rSpawns (s :: ss) = rSpawn s :: rSpawns ss

  rArmSpawns : ArmSpawnsDesc -> ArmSpawnsDesc
  rArmSpawns (MkArmSpawns t ss) = MkArmSpawns t (rSpawns ss)

  rArmSpawnsList : List ArmSpawnsDesc -> List ArmSpawnsDesc
  rArmSpawnsList [] = []
  rArmSpawnsList (a :: as) = rArmSpawns a :: rArmSpawnsList as

rFlow : FlowDesc -> FlowDesc
rFlow f =
  MkFlow f.name f.writer (reverse (map task f.tasks)) (reverse (map grp f.groups)) (reverse (map root f.roots))
         (reverse (map (\e => MkEdge e.name e.from e.to (rSpawns e.spawns)) f.edges)) (reverse f.resources)
         (reverse f.pauseHandles)
  where
    task : TaskDesc -> TaskDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse t.reads) (reverse t.awaits) t.uses
=======
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse (map (\r => { rows $= reverse } r) t.reads))
                    (reverse t.awaits) (reverse t.founded) t.uses
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse (map (\r => { rows $= reverse } r) t.reads))
                    (reverse t.awaits) (reverse t.founded) t.uses
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse (map (\r => { rows $= reverse } r) t.reads))
                    (reverse t.awaits) (reverse t.founded) t.uses
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse (map (\r => { rows $= reverse } r) t.reads))
                    (reverse t.awaits) (reverse t.founded) t.uses
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    t.retry t.waits t.due t.commit
    grp : TaskGroupDesc -> TaskGroupDesc
    grp g = MkTaskGroup g.name (rPayload g.input) (rSpawns g.start) (rFinish g.finish)
    root : RootDesc -> RootDesc
    root r = MkRoot r.name r.trigger r.source (rPayload r.input) (rSpawns r.start) (rFinish r.finish) r.exclusive
                    r.window r.precondition

rSchema : SchemaDesc -> SchemaDesc
rSchema s =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkSchema s.name (reverse s.bases)
    (reverse (map (\r => MkRefinement r.name (rType r.base) (rCheck r.check)) s.refinements))
    (reverse (map enum s.enumerations))
    (reverse (map (\x => MkSumType x.name (mapNE (\a => MkSumArm a.tag (reverse (map rAttr a.attributes)) (rCheck a.check)) x.arms)) s.sums))
    (reverse (map rRelation s.relations)) (reverse (map rConstraint s.constraints)) (reverse s.lockGroups)
    (reverse s.functions) (reverse (map (\c => MkClaims c.name (revNE (mapNE rAttr c.attributes)) c.source) s.claims))
    (reverse (map rPolicy s.policies))
    (reverse (map (\q => MkQuery q.name q.cardinality (reverse (map rParam q.params)) (rRel q.body)) s.queries))
    (reverse (map rUpdate s.updatePrograms))
    (reverse (map (\p => MkPrincipal p.name (reverse p.claims) (reverse p.reads) (reverse p.updates) (reverse p.releases) (reverse p.hiddenReads)) s.principals))
    (reverse (map (\l => MkLoginRole l.name (revNE l.principals) l.connections l.slaMillis) s.loginRoles))
    (reverse (map rEndpoint s.endpoints)) (reverse (map rFlow s.flows))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkSchema s.name (nameSet (reverse s.bases.names))
    (reverse (map (\r => MkRefinement r.name (rType r.base) (rCheck r.check)) s.refinements))
    (reverse (map enum s.enumerations))
    (reverse (map (\x => MkSumType x.name x.tags (revNE (mapNE (\a => MkSumArm a.tag (reverse (map rAttr a.attributes)) (rCheck a.check)) x.arms))) s.sums))
    (reverse (map rRelation s.relations)) (reverse (map rConstraint s.constraints)) (reverse s.lockGroups)
    (reverse s.functions) (reverse (map (\c => MkClaims c.name (revNE (mapNE rAttr c.attributes)) (rShape c.shape) c.source) s.claims))
    (reverse (map rPolicy s.policies))
    (reverse (map (\q => MkQuery q.name q.cardinality (reverse (map rParam q.params)) (rRel q.body) (reverse q.gates) (reverse q.scans) q.premise) s.queries))
    (reverse (map (\q => MkSnapshot q.name (reverse (map rParam q.params)) (revNE (mapNE (\b => MkSnapshotBody b.name b.cardinality (rRel b.body) (reverse b.scans)) q.bodies))) s.snapshots))
    (reverse (map rUpdate s.updatePrograms))
    (reverse (map (\p => MkPrincipal p.name (reverse p.claims) (reverse p.reads) (reverse p.updates) (reverse p.releases) (reverse p.hiddenReads) (reverse p.requests) (reverse p.scopes) (reverse p.opens)) s.principals))
    (reverse (map (\l => MkLoginRole l.name (revNE l.principals) l.connections l.slaMillis) s.loginRoles))
    (reverse (map (\l => MkPsqlLogin l.name (revNE l.principals) l.connections) s.psqlLogins))
    (reverse (map (\p => MkPublication p.name p.relation (revNE p.attributes) (revNE p.recipients)) s.publications))
    (reverse (map rEndpoint s.endpoints)) (reverse (map rFlow s.flows)) (reverse s.watches)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    enum : EnumerationDesc -> EnumerationDesc
    enum e = case e.values of
      ValuesUnordered vs => MkEnumeration e.name (ValuesUnordered (revNE vs))
      v => e

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The compile input with every set reversed (and `schemas`, whose order the writer computes).
permuted : CompileInput -> CompileInput
permuted i =
  MkCompileInput (MkSemanticDesc i.description.root (revNE (mapNE rSchema i.description.schemas)))
                 (MkSpanTable (reverse i.spans.files) (map flipFile i.spans.spans)) (MkEmitMap (reverse i.emit.exports))
  where
    ||| A span's file index into the reversed files.
    flipFile : NodeSpan -> NodeSpan
    flipFile n = MkNodeSpan n.node (minus (minus (length i.spans.files) 1) n.file) n.line n.column n.lineFromOne n.columnFromOne
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The compile input with every set of the description and the emit map reversed, its layers given in reverse to
||| stackLayers (which stacks them in their one order). The span table, in its one order already, is carried to the
||| description stacked again (spansWithin: written alike, so every node it names is there).
permuted : CompileInput -> Lookup CompileInput
permuted i = case stackLayers (revNE (mapNE rSchema (layerList i.description))) of
  Right d => case spansWithin i.spans of
    Found t => Found (MkCompileInput d t (MkEmitMap (reverse i.emit.exports)))
    Missing => Missing
  Left _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The checks
------------------------------------------------------------------------------------------------------------------------

||| Where two texts first differ, for a failure's message.
firstDiff : String -> String -> String
firstDiff a b = go 0 (unpack a) (unpack b)
  where
    go : Nat -> List Char -> List Char -> String
    go i (x :: xs) (y :: ys) = if x == y then go (S i) xs ys else " (at " ++ show i ++ ": " ++ pack (take 120 (x :: xs)) ++ " | " ++ pack (take 120 (y :: ys)) ++ ")"
    go i _ _ = " (one ends at " ++ show i ++ ")"

record Tally where
  constructor MkTally
  passed : Nat
  failed : List String

check : String -> Bool -> Tally -> Tally
check what True t = { passed $= S } t
check what False t = { failed $= (what ::) } t

||| The first occurrence of `old` in `s` replaced by `new`.
replaceFirst : String -> String -> String -> String
replaceFirst old new s = go [] (unpack s)
  where
    o : List Char
    o = unpack old
    go : List Char -> List Char -> String
    go before [] = s
    go before rest@(c :: cs) =
      if isPrefixOf o rest then pack (reverse before) ++ new ++ pack (drop (length o) rest) else go (c :: before) cs

refusedWith : ReadCode -> DescRead -> Bool
refusedWith NonCanonical (NotDecoded u) = case u.code of NonCanonical => True; _ => False
refusedWith UnknownFormat (NotDecoded u) = case u.code of UnknownFormat => True; _ => False
refusedWith _ (Decoded _) = False

refusedAt : JsonPath -> DescRead -> Bool
refusedAt p (NotDecoded u) = u.path == p
refusedAt _ (Decoded _) = False

describe : DescRead -> String
describe (Decoded _) = "decoded"
describe (NotDecoded u) = "refused at " ++ show (length u.path) ++ " segments: " ++ u.message

||| A set's first two elements swapped: the input's emit map out of order.
swapExports : Json -> Json
swapExports (JObject ms) = JObject (map go ms)
  where
    swap : Json -> Json
    swap (JObject es) = JObject (map (\(k, v) => if k == "exports" then (k, sw v) else (k, v)) es)
      where
        sw : Json -> Json
        sw (JArray (a :: b :: rest)) = JArray (b :: a :: rest)
        sw (JArray (a :: rest)) = JArray (a :: a :: rest)
        sw j = j
    swap j = j
    go : (String, Json) -> (String, Json)
    go (k, v) = if k == "emit" then (k, swap v) else (k, v)
swapExports j = j

roundTrip : String -> String -> String -> Tally -> Tally
roundTrip file text digest t =
  case decodeText text of
    NotDecoded u => check (file ++ ": reads (" ++ u.message ++ ")") False t
    Decoded i =>
      let t1 = check (file ++ ": writes back byte-identical") (encodeInput i == text) t
          t2 = check (file ++ ": its digest is the TypeScript writer's") (descDigestHex i.description == digest) t1
          p = permuted i
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          t3 = check (file ++ ": every set reversed writes the same text" ++ firstDiff (encodeInput p) text) (encodeInput p == text) t2
          t4 = check (file ++ ": every set reversed has the same digest")
                     (descDigestHex p.description == descDigestHex i.description) t3
          bare = MkCompileInput i.description (MkSpanTable [] []) (MkEmitMap [])
          t5 = check (file ++ ": the sidecars are never hashed")
                     (andB (descDigestHex bare.description == descDigestHex i.description)
                           (encodeDesc bare.description == encodeDesc i.description)) t4
          spanned = map (\s => s.node) i.spans.spans
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          t3 = check (file ++ ": every set reversed writes the same text" ++ lookupElim "" (\q => firstDiff (encodeInput q) text) p)
                     (lookupElim False (\q => encodeInput q == text) p) t2
          t4 = check (file ++ ": every set reversed has the same digest")
                     (lookupElim False (\q => descDigestHex q.description == descDigestHex i.description) p) t3
          bare = unspanned i.description (MkEmitMap [])
          t5 = check (file ++ ": the sidecars are never hashed")
                     (andB (descDigestHex bare.description == descDigestHex i.description)
                           (encodeDesc bare.description == encodeDesc i.description)) t4
          spanned = map (\s => s.node.value) i.spans.spans
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          t6 = check (file ++ ": every span names a node nodeIndex reaches") (all (< objectCount (encodeDescJson i.description)) spanned) t5
      in t6

refusals : String -> String -> Tally -> Tally
refusals file text t =
  let c = \what, code, mutated, tl =>
            -- a mutation with nothing to change in the input (no span, no export) is not applicable to it
            if mutated == text then tl
            else check (file ++ ": " ++ what ++ " is refused " ++ describe (decodeText mutated)) (refusedWith code (decodeText mutated)) tl
      t1 = c "whitespace" NonCanonical (replaceFirst "{" "{ " text) t
      t2 = c "another version" UnknownFormat (replaceFirst "\"version\":3" "\"version\":2" text) t1
      t3 = c "another format" UnknownFormat (replaceFirst "\"format\":\"grizzle.desc\"" "\"format\":\"grizzle.dess\"" text) t2
      t4 = c "an unknown kind" NonCanonical (replaceFirst "\"kind\":\"caller\"" "\"kind\":\"callers\"" text) t3
      t5 = c "an extra member" NonCanonical (replaceFirst "{\"description\":" "{\"a\":true,\"description\":" text) t4
      t6 = c "an empty NonEmpty array" NonCanonical (replaceFirst "\"key\":[\"" "\"key\":[],\"x\":[\"" text) t5
      t7 = c "a fraction" NonCanonical (replaceFirst "\"line\":" "\"line\":1.5,\"l\":" text) t6
      t8 = c "a span past the last node" NonCanonical (replaceFirst "\"node\":" "\"node\":9999999" text) t7
      t9 = c "a decomposed (non-NFC) string" NonCanonical (replaceFirst "\"name\":\"" "\"name\":\"e\x0301" text) t8
      t10 = c "a missing member" NonCanonical (replaceFirst "\"root\":" "\"rout\":" text) t9
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      swapped = case readCanonical (bytesFromUtf8 text) of
        Canonical j => printJson (swapExports j)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        NotCanonical _ => text
      d = decodeText swapped
      t11 = if swapped == text then t10 else check (file ++ ": a set out of order or holding a duplicate is refused at its first element " ++ describe d)
                  (andB (refusedWith NonCanonical d) (refusedAt [AtKey "emit", AtKey "exports", AtIndex 0] d)) t10
  in t11

=======
        NotCanonical _ _ => text
      d = decodeText swapped
      t11 = if swapped == text then t10 else check (file ++ ": a set out of order or holding a duplicate is refused at its first element not after the one before it " ++ describe d)
                  (andB (refusedWith NonCanonical d) (refusedAt [AtKey "emit", AtKey "exports", AtIndex 1] d)) t10
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- an update program states no scan: a write never reads a relation whole (a `scans` member, where a query's and a
      -- snapshot body's stand, is a member it does not have)
      t10b = c "a scans member on an update program" NonCanonical (replaceFirst "\"strata\":" "\"scans\":[],\"strata\":" text) t10
      swapped = case readCanonical (bytesFromUtf8 text) of
        Canonical j => printJson (swapExports j)
        NotCanonical _ _ => text
      d = decodeText swapped
      t11 = if swapped == text then t10b else check (file ++ ": a set out of order or holding a duplicate is refused at its first element not after the one before it " ++ describe d)
                  (andB (refusedWith NonCanonical d) (refusedAt [AtKey "emit", AtKey "exports", AtIndex 1] d)) t10b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  in t11


-- Only objects take a number. Across nested arrays a scalar still belongs to the nearest enclosing object.
sourceLocations : Tally -> Tally
sourceLocations t = case readCanonical (bytesFromUtf8 "{\"a\":[{},[{\"b\":[]},false]],\"c\":{\"d\":[[7],{\"e\":0}]},\"f\":{}}") of
  NotCanonical _ _ => check "the source fixture is canonical" False t
  Canonical src =>
    let a = [AtKey "a"]
        b = a ++ [AtIndex 1, AtIndex 0, AtKey "b"]
        d = [AtKey "c", AtKey "d"]
        e = d ++ [AtIndex 1, AtKey "e"]
        paths = [[AtKey "f"], b, [], a, d ++ [AtIndex 0, AtIndex 0], e, a ++ [AtIndex 1, AtIndex 1], b]
        bad = [[AtIndex 0], [AtKey "absent"], a ++ [AtKey "b"], a ++ [AtIndex 2],
               b ++ [AtIndex 0], e ++ [AtKey "child"], [AtKey "f", AtKey "x"]]
        roots = check "a scalar root has no enclosing object" (sourceNodes (JInt 7) [[]] == [Missing]) t
        arrays = check "only the object in a root array owns a node"
                       (sourceNodes (JArray [JInt 5, JObject []]) [[], [AtIndex 0], [AtIndex 1]] ==
                        [Missing, Missing, Found 0]) roots
        t1 = check "no path requests" (sourceNodes src [] == []) arrays
        t2 = check "objects, arrays and scalars in request order, including repeated paths"
                   (sourceNodes src paths == map Found [5,2,0,0,3,4,0,2]) t1
    in check "a missing path has no node and does not shift other answers"
             (sourceNodes src (e :: bad ++ [d]) == Found 4 :: map (const Missing) bad ++ [Found 3]) t2

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The wire's example names nodes 1, 2 and 7 by their spans.
preorder : String -> Tally -> Tally
preorder text t = case decodeText text of
  NotDecoded _ => check "doc example: reads" False t
  Decoded i =>
    let d = i.description
        layer = [AtKey "schemas", AtIndex 0]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        paths = [[], layer, layer ++ [AtKey "refinements", AtIndex 0], layer ++ [AtKey "relations", AtIndex 0], [AtKey "nope"]]
    in check "doc example: nodeIndexes name the writer's spanned nodes"
             (nodeIndexes d paths == [Found 0, Found 1, Found 2, Found 7, Missing])
             (check "doc example: nodeIndex agrees" (nodeIndex d (layer ++ [AtKey "relations", AtIndex 0]) == Found 7) t)

------------------------------------------------------------------------------------------------------------------------
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        paths = [[], layer, layer ++ [AtKey "refinements", AtIndex 0], layer ++ [AtKey "relations", AtIndex 0],
                 [AtKey "nope"], [AtKey "schemas"], layer ++ [AtKey "name"]]
    in check "doc example: nodeIndexes name the writer's spanned nodes"
             (nodeIndexes d paths == [Found 0, Found 1, Found 2, Found 7, Missing, Missing, Missing])
             (check "doc example: nodeIndex agrees" (nodeIndex d (layer ++ [AtKey "relations", AtIndex 0]) == Found 7) t)

------------------------------------------------------------------------------------------------------------------------
-- Places: every step stands at the node the writer's numbering gives its path (census class B23)
------------------------------------------------------------------------------------------------------------------------

mutual
  -- The places of an expression and of every term, value and name inside it.
  exprPlaced : (e : ExprDesc) -> At e -> List Placed
  exprPlaced (ExprAttribute n m) a = [placed a, placed (attributeAtom a), placed (attributeAttribute a)]
  exprPlaced (ExprClaim c n) a = [placed a, placed (claimClaims a), placed (claimAttribute a)]
  exprPlaced (ExprField n) a = [placed a, placed (fieldAttribute a)]
  exprPlaced (ExprLiteral v) a = [placed a, placed (literalValue a)]
  exprPlaced (ExprCompute fn as) a = placed a :: placed (computeFn a) :: exprsPlaced as (places (computeArgs a))
  exprPlaced (ExprCompare op l r) a =
    placed a :: placed (compareOp a) :: exprPlaced l (compareLeft a) ++ exprPlaced r (compareRight a)
  exprPlaced (ExprAnd as) a = placed a :: exprs1Placed as (places1 (andArgs a))
  exprPlaced (ExprOr as) a = placed a :: exprs1Placed as (places1 (orArgs a))
  exprPlaced (ExprNot x) a = placed a :: exprPlaced x (notArg a)
  exprPlaced (ExprCond p t f) a =
    placed a :: exprPlaced p (condPred a) ++ exprPlaced t (condWhenTrue a) ++ exprPlaced f (condWhenFalse a)
  exprPlaced (ExprBetween x lo hi) a =
    placed a :: exprPlaced x (betweenArg a) ++ exprPlaced lo (betweenLow a) ++ exprPlaced hi (betweenHigh a)
  exprPlaced (ExprIn x vs) a = placed a :: exprPlaced x (inArg a) ++ map (\(_ ** v) => placed v) (neToList (withPlaces1 vs (places1 (inValues a))))
  exprPlaced (ExprCast t x) a = placed a :: placed (castTo a) :: exprPlaced x (castArg a)
  exprPlaced (ExprSemijoin s bs) a = placed a :: placed (semijoinSource a) :: bindingsPlaced bs (places (semijoinBindings a))
  exprPlaced (ExprAntijoin s bs) a = placed a :: placed (antijoinSource a) :: bindingsPlaced bs (places (antijoinBindings a))
  exprPlaced (ExprCall f as) a = placed a :: placed (callFunction a) :: argsPlaced as (places (callArgs a))
  exprPlaced (ExprConstantAt r n k) a = placed a :: placed (constantAtRelation a) :: exprs1Placed k (places1 (constantAtKey a))
  exprPlaced (ExprConstantHas r k) a = placed a :: exprs1Placed k (places1 (constantHasKey a))
  exprPlaced (ExprSumTag x) a = placed a :: exprPlaced x (sumTagArg a)
  exprPlaced (ExprSumAttribute x t n) a = placed a :: placed (sumAttributeTag a) :: exprPlaced x (sumAttributeArg a)
  exprPlaced (ExprSumMake s t as) a = placed a :: placed (sumMakeSum a) :: argsPlaced as (places (sumMakeAttributes a))
  exprPlaced (ExprCases s arms) a = placed a :: exprPlaced s (casesSubject a) ++ armsPlaced arms (places1 (casesArms a))
  exprPlaced _ a = [placed a]

  exprsPlaced : (xs : List ExprDesc) -> Places xs -> List Placed
  exprsPlaced [] PNil = []
  exprsPlaced (x :: xs) (PCons a rest) = exprPlaced x a ++ exprsPlaced xs rest

  exprs1Placed : (xs : NonEmpty ExprDesc) -> Places1 xs -> List Placed
  exprs1Placed (MkNonEmpty x xs) (PFirst a rest) = exprPlaced x a ++ exprsPlaced xs rest

  argsPlaced : (xs : List ArgumentDesc) -> Places xs -> List Placed
  argsPlaced [] PNil = []
  argsPlaced (MkArgument n v :: xs) (PCons a rest) =
    placed a :: placed (argumentName a) :: exprPlaced v (argumentValue a) ++ argsPlaced xs rest

  bindingsPlaced : (xs : List BindingDesc) -> Places xs -> List Placed
  bindingsPlaced [] PNil = []
  bindingsPlaced (MkBinding n v :: xs) (PCons a rest) =
    placed a :: placed (bindingAttribute a) :: exprPlaced v (bindingValue a) ++ bindingsPlaced xs rest

  armsPlaced : (xs : NonEmpty CaseArmDesc) -> Places1 xs -> List Placed
  armsPlaced (MkNonEmpty (MkCaseArm t v) xs) (PFirst a rest) =
    placed a :: placed (caseArmTag a) :: exprPlaced v (caseArmValue a) ++ armsRest xs rest

  armsRest : (xs : List CaseArmDesc) -> Places xs -> List Placed
  armsRest [] PNil = []
  armsRest (MkCaseArm t v :: xs) (PCons a rest) = placed a :: exprPlaced v (caseArmValue a) ++ armsRest xs rest

-- A side's places: its relation, its terms' and its `where` conjuncts'.
sidePlaced : (s : SideDesc) -> At s -> List Placed
sidePlaced s a = placed a :: placed (sideRelation a) :: map (\(_ ** t) => placed t) (neToList (withPlaces1 _ (places1 (sideTerms a))))
  ++ exprsPlaced s.whereConjuncts (places (sideWhere a))

-- A constraint rule's places: a tuple constraint's predicate walked whole, a key's or an inclusion's sides.
rulePlaced : (r : ConstraintRuleDesc) -> At r -> List Placed
rulePlaced (RuleTuple rel p) a = placed a :: placed (ruleTupleRelation a) :: exprPlaced p (ruleTuplePredicate a)
rulePlaced (RuleKey s) a = placed a :: sidePlaced s (ruleKeySide a)
rulePlaced (RuleInclusion f t) a = placed a :: sidePlaced f (ruleInclusionFrom a) ++ sidePlaced t (ruleInclusionTo a)
rulePlaced _ a = [placed a]

-- Every declaration of every layer, and inside every constraint its rule, at its place.
descPlaced : (d : SemanticDesc) -> List Placed
descPlaced d = concatMap layer (neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt d)))))
  where
    every : Encoded a => {xs : List a} -> At xs -> List Placed
    every a = map (\(_ ** x) => placed x) (withPlaces xs (places a))
    layer : (s : SchemaDesc ** At s) -> List Placed
    layer (s ** a) =
      placed a :: placed (schemaNameAt a)
        :: every (schemaRefinements a) ++ every (schemaEnumerations a) ++ every (schemaSums a) ++ every (schemaRelations a)
        ++ every (schemaLockGroups a) ++ every (schemaFunctions a) ++ every (schemaClaims a) ++ every (schemaPolicies a)
        ++ every (schemaQueries a) ++ every (schemaSnapshots a) ++ every (schemaUpdatePrograms a) ++ every (schemaPrincipals a)
        ++ every (schemaLoginRoles a) ++ every (schemaPsqlLogins a) ++ every (schemaPublications a)
        ++ every (schemaEndpoints a) ++ every (schemaFlows a) ++ every (schemaWatches a)
        ++ concatMap (\(c ** ca) => placed ca :: rulePlaced c.rule (constraintRuleAt ca))
                     (withPlaces s.constraints (places (schemaConstraints a)))

-- Every place of the description names the node its path names (Encode.nodeIndex): the steps and their numbering
-- are the writer's.
placesAgree : String -> SemanticDesc -> Tally -> Tally
placesAgree file d t =
  let ps = descPlaced d
      wrong = filter (\(p, n) => n /= Found (placedNode p)) (zip ps (sourceNodes (encodeDescJson d) (map placedPath ps)))
  in check (file ++ ": every place stands at its path's node (" ++ show (length wrong) ++ " of " ++ show (length ps) ++ " do not"
                  ++ concatMap (\(p, n) => "; " ++ printJsonPath (placedPath p) ++ " at " ++ show (placedNode p) ++ " not " ++ lookupElim "none" show n) (take 3 wrong) ++ ")")
           (isNil wrong) t

-- An `or` in a tuple constraint's one predicate: its first argument's `right` is a node of the description (B23).
orInTuple : SemanticDesc -> Tally -> Tally
orInTuple d t =
  let tuples = concatMap (\(s ** a) => concatMap tupleOrs (withPlaces s.constraints (places (schemaConstraints a))))
                         (neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt d)))))
  in check "a tuple constraint's or[...] has its arguments' places at nodes"
           (all (\(p, n) => n == Found (placedNode p)) (zip tuples (sourceNodes (encodeDescJson d) (map placedPath tuples)))) t
  where
    tupleRule : (r : ConstraintRuleDesc) -> At r -> List Placed
    tupleRule (RuleTuple rel p) a = exprPlaced p (ruleTuplePredicate a)
    tupleRule _ _ = []
    tupleOrs : (c : ConstraintDesc ** At c) -> List Placed
    tupleOrs (c ** ca) = tupleRule c.rule (constraintRuleAt ca)

-- Places over a corpus text.
placesOf : String -> String -> Tally -> Tally
placesOf file text t = case decodeText text of
  Decoded i => orInTuple i.description (placesAgree file i.description t)
  NotDecoded _ => check (file ++ ": reads for its places") False t

------------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
-- Every arm: a compile input holding every constructor of Desc.Ast at least once
------------------------------------------------------------------------------------------------------------------------

||| A bundler's built HTML, as metis's Rolldown writes it: its regular expression classes spell U+F900 (a CJK
||| compatibility ideograph, NFC U+8C48) and the U+2000 quads (NFC U+2002, U+2003), so the document is not NFC.
bundle : String
bundle = "<!doctype html><script>const r = /[" ++ pack [chr 0xF900, '-', chr 0xFAFF, chr 0x2000, chr 0x2001] ++ "]/u</script>"

||| A document of a string's UTF-8 bytes (none where they are not well-formed, which a string's never are).
documentsOf : String -> List Document
documentsOf s = case documentOf (bytesFromUtf8 s) of
  Right d => [d]
  Left _ => []

=======
-- Every arm: a compile input holding every constructor of Desc.Ast at least once
------------------------------------------------------------------------------------------------------------------------

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- Every arm: a compile input holding every constructor of Desc.Ast at least once
------------------------------------------------------------------------------------------------------------------------

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- Every arm: a compile input holding every constructor of Desc.Ast at least once
------------------------------------------------------------------------------------------------------------------------

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

si : Integer -> SafeInt
si n = case mkSafeInt n of
  IsSafeInt i => i
  OutOfRange => MkSafeInt 0 Refl

pos : Integer -> PositiveInt
pos n = case mkPositiveInt n of
  IsPositiveInt p => p
  NotPositiveInt => MkPositiveInt 1 Refl

ne : a -> List a -> Prelude.NonEmpty a
ne = MkNonEmpty

||| Literals of the refined texts, each checked (the checks do not reduce at type-checking time): a literal that
||| fails its check is left out, and `sinkLiterals` counts them, so a dropped literal fails the test.
intTexts : List String -> List ValueDesc
intTexts = concatMap (\s => case checkBool (isIntegerText s) of
  IsTrue p => [ValueInteger (MkIntegerText s p)]
  IsFalse _ => [])

decTexts : List String -> List ValueDesc
decTexts = concatMap (\s => case checkBool (isDecimalText s) of
  IsTrue p => [ValueDecimal (MkDecimalText s p)]
  IsFalse _ => [])

paths : List String -> List ProjectPath
paths = concatMap (\s => case checkBool (isProjectPath s) of
  IsTrue p => [MkProjectPath s p]
  IsFalse _ => [])

int : String -> ExprDesc
int s = case intTexts [s] of
  (v :: _) => ExprLiteral v
  [] => ExprValue

attr : String -> TypeDesc -> AttributeDesc
attr n t = MkAttribute (nm n) t

text : TypeDesc
text = TypeText [MkPattern "^a+$" (MkPatternFlags False), MkPattern "b" (MkPatternFlags True)] (BytesAtMost (si 64))

||| Every type arm, every scalar kind among them.
types : List TypeDesc
types =
  map TypeScalar scalarKinds ++
  [ TypeNumeric PrecisionAny, TypeNumeric PrecisionIntegral, TypeNumeric (PrecisionFixed (si 12) (si (-2))), text, TypeText [] BytesUnbounded
  , TypeRange (TypeScalar ScalarTimestamp), TypeVector (si 3), TypeBytea BytesUnbounded ContentOpaque, TypeBytea (BytesAtMost (si 16)) ContentUtf8, TypeSearch SearchSimple, TypeSearch SearchEnglish
  , TypeRefinement (nm "R"), TypeSum (nm "S"), TypeEnum (nm "E") SubsetEvery, TypeEnum (nm "E") (SubsetSome (ne (nm "b") [nm "a"]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , TypeSet (nm "E") ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , TypeSet (nm "E"), TypePattern [], TypePattern [MatchDotAll], TypePattern [MatchCaseless, MatchDotAll] ]

-- A constant relation's heading is held in its one order by construction: one built out of it is unwritable, and
-- relValues sorts it by its names' keys (each as a JSON string literal, so `a#` stands before `a"`, whose key escapes
-- its quote), refusing a name given twice.
failing "Mismatch between: True and False"
  unordered : RelationExprDesc
  unordered = RelValues (ne (MkAttribute (MkName "b" Refl) text) [MkAttribute (MkName "a" Refl) text]) Refl []

ordered : RelationExprDesc
ordered = RelValues (ne (MkAttribute (MkName "a" Refl) text) [MkAttribute (MkName "b" Refl) text]) Refl []

constants : Tally -> Tally
constants t =
  let twice = check "a constant relation naming an attribute twice is refused"
                (case relValues (ne (attr "a" text) [attr "a" (TypeEnum (nm "E") SubsetEvery)]) [] of
                   ValuesNameTwice _ => True
                   IsValues _ => False) t
   in check "a constant relation's heading is sorted by its names' keys, escaped"
        (case relValues (ne (attr "a\"" text) [attr "a#" text]) [] of
           IsValues (RelValues h _ _) => map (\a => a.name.text) (neToList h) == ["a#", "a\""]
           _ => False) twice
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

heading : Prelude.NonEmpty AttributeDesc
heading = ne (attr "z" text) (zipWith (\i, t => attr ("a" ++ show i) t) [the Nat 0 .. 40] types)

values : List ValueDesc
values =
  [ValueText "t\n\"\x1F\x7F\x2028"] ++ intTexts ["-12", "0"] ++ decTexts ["-0.50"] ++
  [ ValueBoolean True, ValueBoolean False, ValueTyped (TypeScalar ScalarDate) "2026-12-13" ]

lit : ValueDesc -> ExprDesc
lit = ExprLiteral

arg : String -> ExprDesc -> ArgumentDesc
arg n e = MkArgument (nm n) e

||| Every expression arm, every compute function and comparison among them.
exprs : List ExprDesc
exprs =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [ ExprAttribute 1 (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
=======
  [ ExprAttribute (safeNat 1) (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [ ExprAttribute (safeNat 1) (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [ ExprAttribute (safeNat 1) (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [ ExprAttribute (safeNat 1) (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ExprField (nm "f"), ExprRow (nm "r"), ExprInput (nm "i"), ExprOutput (nm "o"), ExprElement
  , ExprElementAttribute (nm "e"), ExprTransactionTime ] ++
  map lit values ++
  map (\f => ExprCompute f [ExprValue, int "2"]) computeFns ++
  map (\o => ExprCompare o ExprValue (ExprField (nm "f"))) compareOps ++
  [ ExprAnd (ne (ExprField (nm "b")) [ExprField (nm "a"), ExprField (nm "a")]), ExprOr (ne ExprValue [ExprTransactionTime])
  , ExprNot ExprValue, ExprCond ExprValue (ExprField (nm "x")) (ExprField (nm "y"))
  , ExprBetween ExprValue (int "1") (int "9")
  , ExprIn ExprValue (ne (ValueBoolean True) [ValueBoolean False]), ExprCast (TypeScalar ScalarInt8) ExprValue
  , ExprSemijoin (SourceRelation (nm "T")) [MkBinding (nm "k") ExprValue, MkBinding (nm "j") (ExprParam (nm "p"))]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf []
=======
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue] [MkRowsArgument (nm "rows") (RelRules (ne (MkRule [MkAtom (SourceRelationParam (nm "given")) []] [] (ne (MkProjected (nm "a") (HeadTerm ExprValue)) [])) []))]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf [], ExprSemijoin (SourceLet (nm "rows__1")) [], ExprSemijoin (SourceAdded (nm "B")) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue] [MkRowsArgument (nm "rows") (RelRules (ne (MkRule [MkAtom (SourceRelationParam (nm "given")) []] [] (ne (MkProjected (nm "a") (HeadTerm ExprValue)) [])) []))]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf [], ExprSemijoin (SourceLet (nm "rows__1")) [], ExprSemijoin (SourceAdded (nm "B")) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue] [MkRowsArgument (nm "rows") (RelRules (ne (MkRule [MkAtom (SourceRelationParam (nm "given")) []] [] (ne (MkProjected (nm "a") (HeadTerm ExprValue)) [])) []))]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf [], ExprSemijoin (SourceLet (nm "rows__1")) [], ExprSemijoin (SourceAdded (nm "B")) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue] [MkRowsArgument (nm "rows") (RelRules (ne (MkRule [MkAtom (SourceRelationParam (nm "given")) []] [] (ne (MkProjected (nm "a") (HeadTerm ExprValue)) [])) []))]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf [], ExprSemijoin (SourceLet (nm "rows__1")) [], ExprSemijoin (SourceAdded (nm "B")) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ExprSemijoin (SourceCall (nm "fn") [arg "b" ExprValue, arg "a" ExprValue]) []
  , ExprCall (nm "fn") [arg "x" ExprValue], ExprConstantAt (nm "K") (nm "v") (ne ExprValue [ExprField (nm "k")])
  , ExprConstantHas (nm "K") (ne ExprValue []), ExprSumTag ExprValue, ExprSumAttribute ExprValue (nm "t") (nm "a")
  , ExprSumMake (nm "S") (nm "t") [arg "b" ExprValue, arg "a" ExprValue]
  , ExprCases ExprValue (ne (MkCaseArm (nm "y") ExprValue) [MkCaseArm (nm "x") ExprValue]) ]

pred : ExprDesc
pred = ExprAnd (ne ExprValue (drop 1 exprs))

||| A tuple of the heading's arity, its values taken from `values` from the k-th on.
row : Nat -> List ValueDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
row k = take (length (neToList heading)) (drop k (concat (replicate 10 values)))

rule : RuleDesc
rule =
  MkRule [MkAtom (SourceRelation (nm "T")) [MkBinding (nm "k") ExprValue], MkAtom SourceSelf []] (drop 3 exprs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
row k = take (length (neToList heading)) (drop k (concat (Data.List.replicate 10 values)))

||| Rows of `heading`, each as long as it.
rowsAt : List Nat -> List (Vect (neLength DescTest.heading) ValueDesc)
rowsAt [] = []
rowsAt (k :: ks) = case exactVect (neLength heading) (row k) of
  Found v => v :: rowsAt ks
  Missing => rowsAt ks


||| A separator of one character, checked as the literals above are; a text that is none (two characters, the empty
||| text) is left out, so `builtinAtoms` holds one atom fewer and the round trip test's count fails.
separatorOf : String -> List Separator
separatorOf s = case checkBool (isSeparator s) of
  IsTrue p => [MkSeparator s p]
  IsFalse _ => []

||| An atom of every set-returning builtin, each reading the first atom's attribute.
builtinAtoms : List AtomDesc
builtinAtoms =
  [ MkAtom (SourceBuiltin (BuiltinRest (ExprAttribute (safeNat 0) (nm "k")) (ExprParam (nm "p")))) []
  , MkAtom (SourceBuiltin (BuiltinTokens (ExprAttribute (safeNat 0) (nm "k")))) [MkBinding (nm "token") ExprValue]
  , MkAtom (SourceBuiltin (BuiltinSeries (int "1") (ExprParam (nm "n")))) [] ] ++
  concatMap (\s => [ MkAtom (SourceBuiltin (BuiltinSplit (ExprAttribute (safeNat 0) (nm "k")) s)) []
                   , MkAtom (SourceBuiltin (BuiltinSplitLast (ExprAttribute (safeNat 0) (nm "k")) s)) [] ])
            (separatorOf "," ++ separatorOf "\x1F600")
rule : RuleDesc
rule =
  MkRule ([MkAtom (SourceRelation (nm "T")) [MkBinding (nm "k") ExprValue], MkAtom SourceSelf [], MkAtom (SourceRequest (nm "R3")) [], MkAtom (SourceRequestSequence (nm "R3") (nm "items")) []] ++ builtinAtoms) (drop 3 exprs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         (ne (MkProjected (nm "c") HeadCount)
             [ MkProjected (nm "t") (HeadTerm ExprValue)
             , MkProjected (nm "s") (HeadAggregate AggregateSum ExprValue), MkProjected (nm "m") (HeadAggregate AggregateMean ExprValue)
             , MkProjected (nm "n") (HeadAggregate AggregateMin ExprValue), MkProjected (nm "x") (HeadAggregate AggregateMax ExprValue) ])

rules : Prelude.NonEmpty RuleDesc
rules = ne rule [MkRule [] [] (ne (MkProjected (nm "c") HeadCount) [])]

by : Prelude.NonEmpty OrderingDesc
by = ne (MkOrdering (nm "b") Descending) [MkOrdering (nm "a") Ascending]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The heading's constant relation, built from the heading out of its one order (`z` first): relValues sorts it and moves
||| each tuple's values with it; a refusal builds another body, so the digests differ.
constant : RelationExprDesc
constant = case relValues heading (rowsAt [0, 1, 3]) of
  IsValues r => r
  ValuesNameTwice _ => RelRules rules

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
body : RelationExprDesc
body =
  RelPage
    (RelNearest
      (RelTake
        (RelOrder
          (RelNest (RelRules rules) (nm "kids") Many
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            (RelNest (RelValues heading [row 0, row 1, row 3]) (nm "one") One
=======
            (RelNest constant (nm "one") One
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
            (RelNest constant (nm "one") One
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            (RelNest constant (nm "one") One
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            (RelNest constant (nm "one") One
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              (RelRecursive heading rules rules)))
          by)
        (CountLiteral (si 10)))
      (nm "v") (CountParam (nm "k")))
    by PageKeyset

bodies : List RelationExprDesc
bodies = [body, RelPage (RelRules rules) by PageBidirectional, RelPage (RelRules rules) by PagePositioned]

side : SideDesc
side = MkSide (nm "T") (ne (TermAttribute (nm "a")) [TermOverlap (nm "during")]) [ExprValue, ExprField (nm "x")]

slots : SlotsDesc
slots = MkSlots (nm "O") (nm "n")

constraints : List ConstraintDesc
constraints =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  zipWith (\i, r => MkConstraint (nm ("c" ++ show i)) (if i == 0 then Disclosed else Hidden) r) [the Nat 0 .. 10]
    [ RuleKey side, RuleInclusion side side, RuleTuple (nm "T") pred, RuleDenial body, RuleFirstWriterWinsKey (nm "T")
    , RuleDenseSequence (nm "T") (nm "n"), RuleSequence side slots, RuleHierarchy side slots (ne (nm "b") [nm "a"]) ]

relations : List RelationDesc
relations =
  [ MkRelation (nm "B") (ne (nm "z") [nm "a"])
      (DefinitionBase (WriteMutable (nm "G"))
        (ne (MkBaseAttribute (nm "a") text WritingCaller)
            [ MkBaseAttribute (nm "b") (TypeScalar ScalarTimestamp) WritingTransactionTime
            , MkBaseAttribute (nm "c") (TypeScalar ScalarInt4) (WritingComputed pred)
            , MkBaseAttribute (nm "d") (TypeScalar ScalarInt4) (WritingPosition PositionUnordered)
            , MkBaseAttribute (nm "e") (TypeScalar ScalarInt4) (WritingPosition (PositionBy (nm "a"))) ]))
  , MkRelation (nm "I") (ne (nm "a") []) (DefinitionBase WriteInsertOnly (ne (MkBaseAttribute (nm "a") text WritingCaller) []))
  , MkRelation (nm "D") (ne (nm "a") []) (DefinitionDerived heading body) ]

params : List ParamDesc
params =
  [ MkParam (nm "p") (ParamScalar text), MkParam (nm "rows") (ParamRelation heading), MkParam (nm "pat") ParamPattern ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  zipWith (\i, r => MkConstraint (nm ("c" ++ show i)) (if i == 0 then Disclosed else Hidden) r) [the Nat 0 .. 14]
    [ RuleKey side, RuleInclusion side side, RuleTuple (nm "T") pred, RuleDenial body, RuleFirstWriterWinsKey (nm "T")
    , RuleDenseSequence (nm "T") (nm "n") SequenceCaller, RuleSequence side slots (SequencePosition PositionUnordered)
    , RuleHierarchy side slots (ne (nm "b") [nm "a"]) (SequencePosition (PositionBy (nm "a")))
    , RuleFold (nm "c6") MonoidCount side side, RuleFold (nm "c6") MonoidSum side side, RuleFold (nm "c6") MonoidMax side side, RuleCounted side slots ]

relations : List RelationDesc
relations =
  [ MkRelation (nm "B")
      (DefinitionBase (ne (nm "z") [nm "a"]) (WriteMutable (nm "G"))
        (ne (MkBaseAttribute (nm "a") text WritingCaller)
            [ MkBaseAttribute (nm "b") (TypeScalar ScalarTimestamp) WritingTransactionTime
            , MkBaseAttribute (nm "c") (TypeScalar ScalarInt4) (WritingComputed pred)
            , MkBaseAttribute (nm "d") (TypeScalar ScalarInt4) WritingPosition
            , MkBaseAttribute (nm "e") (TypeScalar ScalarInt4) WritingPosition
            , MkBaseAttribute (nm "f") (TypeScalar ScalarInt8) WritingStamp
            , MkBaseAttribute (nm "g") (TypeScalar ScalarInt4) (WritingAccumulated (ValueBoolean False)) ]))
  , MkRelation (nm "I") (DefinitionBase (ne (nm "a") []) (WriteInsertOnly (ClockUnderGroup (nm "G"))) (ne (MkBaseAttribute (nm "a") text WritingCaller) []))
  , MkRelation (nm "D") (DefinitionDerived DerivedKeyInferred heading body [])
  , MkRelation (nm "K") (DefinitionDerived (DerivedKeyDeclared (ne (nm "b") [nm "a"])) heading body
      [ExprIn (ExprClaim (nm "C") (nm "a")) (MkNonEmpty (ValueText "x") [ValueText "y"])])
  , MkRelation (nm "X") (DefinitionImported (ne (nm "a") []) (MkImportSource (nm "Qti") (nm "Qti") (nm "items") (PinnedDigest (sha256Utf8 "Qti.items"))) heading) ]

params : List ParamDesc
params =
  [ MkParam (nm "p") (ParamScalar text), MkParam (nm "rows") (ParamRelation heading), MkParam (nm "pat") (ParamScalar (TypePattern [MatchCaseless, MatchDotAll])) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

payload : PayloadDesc
payload =
  MkPayload
    [ PayloadFlat (nm "f") (FlowTypeOf text), PayloadFlat (nm "g") (FlowTypeValues (ne (nm "z") [nm "a"]))
    , PayloadSequence (nm "s") (ElementValue (FlowTypeOf (TypeScalar ScalarInt4)))
    , PayloadSequence (nm "u") (ElementTuple (ne (MkFlowAttribute (nm "y") (FlowTypeOf text)) [MkFlowAttribute (nm "x") (FlowTypeOf text)]))
    , PayloadTagged (nm "t") (ne (MkTaggedArm (nm "ok") [MkFlowAttribute (nm "v") (FlowTypeOf text)]) [MkTaggedArm (nm "err") []]) ]

spawns : List SpawnDesc
spawns =
  [ SpawnOne (nm "T") [arg "b" (ExprInput (nm "x")), arg "a" (ExprOutput (nm "y"))]
  , SpawnEach OfInput (nm "s") (nm "T") [arg "v" ExprElement], SpawnEach OfOutput (nm "u") (nm "T") [arg "v" (ExprElementAttribute (nm "x"))]
  , SpawnByArm (nm "t") (ne (MkArmSpawns (nm "ok") [SpawnOne (nm "T") []]) [MkArmSpawns (nm "err") []]) ]

finish : FinishDesc
finish = MkFinish [nm "T"] payload ErrorNever [nm "r"] AgainOnce AgainUntilSettled CommitNothing

flow : FlowDesc
flow =
  MkFlow (nm "F") (nm "P")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    [ MkTask (nm "T") payload payload (ErrorPayload payload) [MkFlowRead (nm "r") (nm "Q") [arg "x" (ExprInput (nm "x"))]]
             [MkAwait (nm "B") (ne (MkBinding (nm "a") (ExprInput (nm "a"))) [])] [nm "seat", nm "pause"] AgainUntilSettled AgainOnce
             DueSpawned (CommitThrough (nm "U") [MkClockEntry (nm "at") ResolutionMillis, MkClockEntry (nm "bt") ResolutionMicros])
    , MkTask (nm "T2") payload payload ErrorNever [] [] [] AgainOnce AgainOnce (DueAfter (si 5)) CommitNothing
    , MkTask (nm "T3") payload payload ErrorNever [] [] [] AgainOnce AgainOnce (DueAt (nm "f")) CommitNothing ]
    [MkTaskGroup (nm "G") payload spawns finish]
    [ MkRoot (nm "R") (TriggerSchedule (MkCron CronEvery (CronAt (ne (si 3) [si 1])) CronEvery CronEvery CronEvery) (ne (nm "m") []))
             RootGiven payload spawns finish Shared WindowAlways PreconditionNone
    , MkRoot (nm "R2") TriggerOperator (RootDerived (ne (MkFlowAttribute (nm "k") (FlowTypeOf text)) []) (nm "Q")) payload [] finish
             (Exclusive (ExprInput (nm "k")) ContendedSkip) (WindowUtcHours (si 1) (si 5)) (PreconditionIdle (ne (nm "F") []))
    , MkRoot (nm "R3") TriggerApp RootGiven payload [] finish (Exclusive ExprValue ContendedWait) WindowAlways PreconditionNone ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [ MkTask (nm "T") payload payload (ErrorPayload payload) [MkFlowRead (nm "r") (nm "Q") [arg "x" (ExprInput (nm "x"))]
                [MkFlowRows (nm "p") (nm "s") (ne (arg "a" ExprElement) [arg "b" (ExprElementAttribute (nm "y"))]), MkFlowRows (nm "p2") (nm "s") (ne (arg "c" ExprElement) [])]]
             [MkKeyedRow (nm "B") (ne (MkBinding (nm "a") (ExprInput (nm "a"))) [])]
             [MkKeyedRow (nm "C") (ne (MkBinding (nm "a") (ExprInput (nm "a"))) [MkBinding (nm "b") (ExprInput (nm "b"))])] [nm "seat", nm "pause"] AgainUntilSettled AgainOnce
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
             DueSpawned (CommitThrough (nm "U") [MkClockEntry (nm "at") ResolutionMillis, MkClockEntry (nm "bt") ResolutionMicros])
=======
             DueSpawned (CommitThrough (nm "U") [MkClockEntry (nm "at") ResolutionMillis, MkClockEntry (nm "bt") ResolutionMicros]
                [MkConflict (nm "twice") ConflictDone, MkConflict (nm "stale") ConflictFailed])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , MkTask (nm "T2") payload payload ErrorNever [] [] [] [] AgainOnce AgainOnce (DueAfter (si 5)) CommitNothing
    , MkTask (nm "T3") payload payload ErrorNever [] [] [] [] AgainOnce AgainOnce (DueAt (nm "f")) CommitNothing ]
    [MkTaskGroup (nm "G") payload spawns finish]
    [ MkRoot (nm "R") (TriggerSchedule (MkCron CronEvery (CronAt (ne (si 3) [si 1])) CronEvery CronEvery CronEvery) (ne (nm "m") []))
             RootGiven payload spawns finish Shared WindowAlways PreconditionNone
    , MkRoot (nm "R2") TriggerCommanded (RootDerived (ne (MkFlowAttribute (nm "k") (FlowTypeOf text)) []) (nm "Q")) payload [] finish
             (Exclusive (ExprInput (nm "k")) ContendedSkip) (WindowUtcHours (si 1) (si 5)) (PreconditionIdle (ne (nm "F") []))
    , MkRoot (nm "R3") TriggerCommanded RootGiven payload [] finish (Exclusive ExprValue ContendedWait) WindowAlways PreconditionNone ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [MkEdge (nm "e") (nm "T") (nm "G") spawns]
    [MkFlowResource (nm "seat") (si 2)] [nm "pause"]

csp : CspDesc
csp = MkCsp ["https://b", "https://a"] [] ["https://f"] ["https://u"]

schema : String -> List String -> SchemaDesc
schema n bases =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkSchema (nm n) (map nm bases)
    [MkRefinement (nm "R") text (CheckPredicate pred), MkRefinement (nm "R0") text CheckNone]
    [MkEnumeration (nm "E") (ValuesOrdered (ne (nm "b") [nm "a"])), MkEnumeration (nm "E2") (ValuesUnordered (ne (nm "b") [nm "a"]))]
    [MkSumType (nm "S") (ne (MkSumArm (nm "y") [attr "b" text, attr "a" text] (CheckPredicate pred)) [MkSumArm (nm "x") [] CheckNone])]
    relations constraints
    [MkLockGroup (nm "G") heading FirstInsertWriteOnce LockingKeyed, MkLockGroup (nm "G2") heading FirstInsertAny LockingBulk]
    [ MkFn (nm "fn") (neToList heading) (ReturnsScalar text) LanguageSql VolatilityImmutable "select 1"
    , MkFn (nm "fn2") [] (ReturnsRelation heading (pos 7)) LanguagePlpgsql VolatilityStable "begin end"
    , MkFn (nm "fn3") [] (ReturnsScalar text) LanguageSql VolatilityVolatile "select 1" ]
    [ MkClaims (nm "C") heading (SourceToken AtPayload), MkClaims (nm "C2") heading (SourceToken (AtClaim (nm "org")))
    , MkClaims (nm "C3") heading SourceAttested ]
    [ MkPolicy (nm "P") (nm "B") (RuleRead (ne (nm "b") [nm "a"]) PolicyAll)
    , MkPolicy (nm "P") (nm "B") (RuleInsert (PolicyWhere pred))
    , MkPolicy (nm "P") (nm "B") (RuleUpdate (ne (nm "a") []) PolicyAll (PolicyWhere ExprValue))
    , MkPolicy (nm "P") (nm "B") (RuleDelete PolicyAll) ]
    (zipWith (\i, b => MkQuery (nm ("Q" ++ show i)) (if i == 0 then One else Many) params b) [the Nat 0 .. 3] bodies)
    [ MkUpdateProgram (nm "U") ModeCall params
        (ne (MkChange ChangeInsert (nm "B") (TuplesParam (nm "rows")) [ExprRow (nm "a")])
            [ MkChange ChangePut (nm "B") (TuplesExpr body) [], MkChange ChangeUpdate (nm "B") (TuplesParam (nm "rows")) []
            , MkChange ChangeDelete (nm "B") (TuplesParam (nm "rows")) [] ])
        [MkReadBack (nm "back") body] [MkExpected (nm "c1") (nm "taken"), MkExpected (nm "c0") (nm "missing")]
    , MkUpdateProgram (nm "L") ModeLoad [] (ne (MkChange ChangeInsert (nm "I") (TuplesParam (nm "rows")) []) []) [] [] ]
    [ MkPrincipal (nm "P") [nm "C", nm "C0"] [nm "Q0", nm "B"] [nm "U"]
                  [MkRelease (nm "D") ReleaseGuarded, MkRelease (nm "D2") ReleaseInteractive] [nm "I"]
    , MkPrincipal (nm "A") [] [] [] [] [] ]
    [MkLoginRole (nm "web") (ne (nm "P") [nm "A"]) (si 20) (si 5000)]
    [ EndpointMcp (nm "m") "M" (nm "web") (nm "P") "an endpoint" AppsReads
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkSchema (nm n) (nameSet (map nm bases))
    [MkRefinement (nm "R") text (CheckPredicate pred), MkRefinement (nm "R0") text CheckNone]
    [MkEnumeration (nm "E") (ValuesOrdered (ne (nm "b") [nm "a"])), MkEnumeration (nm "E2") (ValuesUnordered (ne (nm "b") [nm "a"]))]
    [MkSumType (nm "S") (nm "E2") (ne (MkSumArm (nm "y") [attr "b" text, attr "a" text] (CheckPredicate pred)) [MkSumArm (nm "x") [] CheckNone])]
    relations constraints
    [MkLockGroup (nm "G") heading FirstInsertWriteOnce LockingKeyed RetentionKept, MkLockGroup (nm "G2") heading FirstInsertAny (LockingBulk (MkNonEmpty (nm "a") [])) RetentionKept]
    [ MkFn (nm "fn") (neToList heading) (ReturnsScalar text) LanguageSql VolatilityImmutable "select 1"
    , MkFn (nm "fn2") [] (ReturnsRelation heading (pos 7)) LanguagePlpgsql VolatilityStable "begin end"
    , MkFn (nm "fn3") [] (ReturnsScalar text) LanguageSql VolatilityVolatile "select 1" ]
    [ MkClaims (nm "C") heading ClaimsProduct (SourceToken AtPayload), MkClaims (nm "C2") heading (ClaimsSum (ne (MkClaimArm (nm "Both") (ne (nm "a") [nm "b"])) [MkClaimArm (nm "A") (ne (nm "a") [])])) (SourceToken (AtClaim (nm "org")))
    , MkClaims (nm "C3") heading ClaimsProduct SourceAttested ]
    [ MkPolicy (nm "P") (nm "B") (PolicyWhere pred)
    , MkPolicy (nm "P") (nm "I") PolicyAll ]
    (zipWith (\i, b => MkQuery (nm ("Q" ++ show i)) (if i == 0 then One else if i == 2 then AtLeastOne else Many) params b (if i == 0 then [ExprCompare CompareEq (ExprClaim (nm "C") (nm "a")) (ExprLiteral (ValueText "x"))] else []) (if i == 1 then [nm "B", nm "A"] else []) (if i == 0 then PremiseHeld (nm "B") else PremiseNone)) [the Nat 0 .. 3] bodies)
    [MkSnapshot (nm "S") params (ne (MkSnapshotBody (nm "y") One body [nm "A", nm "B"]) [MkSnapshotBody (nm "x") Many body []])]
    [ MkUpdateProgram (nm "U") ModeCall params
        (ne (MkStratumDesc [MkLetDesc (nm "rows__1") body, MkLetDesc (nm "rows__2") body]
               (ne (MkChange ChangeInsert (TargetRequest (nm "R3")) (ne (MkBranchDesc (TuplesParam (nm "rows")) [ExprRow (nm "a")])
                                                      [MkBranchDesc (TuplesLet (nm "rows__1")) []]))
                   [ oneBranch ChangePut (nm "B") (TuplesExpr body) [], oneBranch ChangeUpdate (nm "B") (TuplesParam (nm "rows")) []
                   , MkChange ChangeDelete (TargetRequestSequence (nm "R3") (nm "items")) (ne (MkBranchDesc (TuplesParam (nm "rows")) []) []) ]))
            [MkStratumDesc [] (ne (oneBranch ChangeInsert (nm "B") (TuplesLet (nm "rows__2")) []) [])])
        [MkReadBack (nm "back") body] [MkExpected (nm "c1") (nm "taken"), MkExpected (nm "c0") (nm "missing")]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        [ExprCompare CompareEq (ExprClaim (nm "C") (nm "a")) (ExprLiteral (ValueText "x"))] [nm "B"]
=======
        [ExprCompare CompareEq (ExprClaim (nm "C") (nm "a")) (ExprLiteral (ValueText "x"))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        [ExprCompare CompareEq (ExprClaim (nm "C") (nm "a")) (ExprLiteral (ValueText "x"))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        [ExprCompare CompareEq (ExprClaim (nm "C") (nm "a")) (ExprLiteral (ValueText "x"))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        [MkOutcomeArm (nm "bound") body, MkOutcomeArm (nm "unknown") body]
    , oneStratumProgram (nm "L") ModeLoad [] (ne (oneBranch ChangeInsert (nm "I") (TuplesParam (nm "rows")) []) []) [] [] [] ]
    [ MkPrincipal (nm "P") [nm "C", nm "C0"] [nm "Q0", nm "B"] [nm "U"]
                  [MkRelease (nm "D") ReleaseGuarded, MkRelease (nm "D2") ReleaseInteractive] [nm "I"] [nm "R3", nm "R2"]
                  [MkScope (nm "R") (nm "C") (nm "a") ThroughClaim, MkScope (nm "R2") (nm "C") (nm "b") (ThroughMapping (nm "B") (nm "b") (nm "a"))] [nm "L2", nm "L1"]
    , MkPrincipal (nm "A") [] [] [] [] [] [] [] [] ]
    [MkLoginRole (nm "web") (ne (nm "P") [nm "A"]) (pos 20) (pos 5000)]
    [MkPsqlLogin (nm "ops") (ne (nm "P") [nm "A"]) (pos 4), MkPsqlLogin (nm "audit") (ne (nm "A") []) (pos 1)]
    [ MkPublication (nm "pubB") (nm "B") (ne (nm "b") [nm "a"])
        (ne (MkRecipient (nm "Metis") (nm "reader")) [MkRecipient (nm "Analytics") (nm "analyst")]) ]
    [ EndpointMcp (nm "m") "M" "an endpoint" AppsReads
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (ne (MkTool (nm "Q0") "q0" ConfirmNone UiNone)
           [ MkTool (nm "Q1") "q1" ConfirmNone (UiApp (nm "view") VisibleApp), MkTool (nm "Q2") "q2" ConfirmNone (UiViewless VisibleBoth)
           , MkTool (nm "U") "u" (ConfirmElicit "sure?" [ FieldText (nm "why") "Why" "a reason", FieldBoolean (nm "ok") "OK" ""
                                                        , FieldChoice (nm "k") "Kind" "" (ne (MkConfirmOption "b" "B") [MkConfirmOption "a" "A"]) ])
               (UiViewless VisibleModel) ])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        [ResourceText (nm "doc") "hi", ResourceApp (nm "view") "<p>" csp BorderPrefers, ResourceApp (nm "v2") "<p>" csp BorderNone]
    , EndpointMcp (nm "m2") "" (nm "web") (nm "P") "" AppsReadsAndWrites (ne (MkTool (nm "U") "" (ConfirmElicit "" []) UiNone) []) []
    , EndpointHttp (nm "h") (nm "web") (nm "P") (ne (MkRoute MethodPost "/u" (nm "U")) [MkRoute MethodGet "/q" (nm "Q0")]) ]
    [flow]

||| Two layers, the base after its extension in the list (the writer orders them), every arm in each.
sink : CompileInput
sink =
  MkCompileInput (MkSemanticDesc (nm "Top") (ne (schema "Top" ["Base"]) [schema "Base" []]))
    (MkSpanTable (paths ["src/b.ts", "../x/a.ts"]) [MkNodeSpan 0 1 1 1 Refl Refl, MkNodeSpan 3 0 9 2 Refl Refl])
    (MkEmitMap (concatMap exports (paths ["src/a.ts"])))
=======
        [MkSqlTool (nm "audit") (pos 40000) (nm "U"), MkSqlTool (nm "ops") (pos 1) (nm "U")]
        ([ResourceText (nm "doc") "hi"] ++ concatMap (\d => [ResourceApp (nm "view") d csp BorderPrefers, ResourceApp (nm "v2") d csp BorderNone]) (documentsOf bundle))
=======
        [MkSqlTool (nm "audit") (pos 40000) (nm "U"), MkSqlTool (nm "ops") (pos 1) (nm "U")]
        [ResourceText (nm "doc") "hi", ResourceApp (nm "view") "<p>" csp BorderPrefers, ResourceApp (nm "v2") "<p>" csp BorderNone]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        [MkSqlTool (nm "audit") (pos 40000) (nm "U"), MkSqlTool (nm "ops") (pos 1) (nm "U")]
        [ResourceText (nm "doc") "hi", ResourceApp (nm "view") "<p>" csp BorderPrefers, ResourceApp (nm "v2") "<p>" csp BorderNone]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        [MkSqlTool (nm "audit") (pos 40000) (nm "U"), MkSqlTool (nm "ops") (pos 1) (nm "U")]
        [ResourceText (nm "doc") "hi", ResourceApp (nm "view") "<p>" csp BorderPrefers, ResourceApp (nm "v2") "<p>" csp BorderNone]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , EndpointMcp (nm "m2") "" "" AppsReadsAndWrites (ne (MkTool (nm "U") "" (ConfirmElicit "" []) UiNone) []) [] []
    , EndpointHttp (nm "h") (nm "web") (nm "P") (ne (MkRoute MethodPost (ne (PathLiteral (nm "u")) []) (nm "U")) [MkRoute MethodGet (ne (PathLiteral (nm "q")) [PathParam (nm "x")]) (nm "Q0")]) ]
    [flow]
    [MkWatch (nm "w") (nm "Q1") (si 1000), MkWatch (nm "fresh") (nm "Q2") (si 50)]

||| Two layers, the base after its extension in the list (the writer orders them), every arm in each.
||| The sink's spans: two files, in their one order, and two spans, of nodes 0 and 3 (the sink has more).
sinkSpans : (n : Nat) -> SpanTable n
sinkSpans n =
  let files = paths ["../x/a.ts", "src/b.ts"] in
  case (mkNodeSpan {nodes = n} {files = length files} (safeNat 0) (safeNat 0) (pos 1) (pos 1),
        mkNodeSpan {nodes = n} {files = length files} (safeNat 3) (safeNat 1) (pos 9) (pos 2)) of
    (Found a, Found b) => case mkSpanTable files [a, b] of
      IsSpanTable t => t
      _ => noSpans
    _ => noSpans

sink : Lookup CompileInput
sink = case stackLayers (ne (schema "Top" ["Base"]) [schema "Base" []]) of
  Right d => Found (MkCompileInput d (sinkSpans (descNodes d)) (MkEmitMap (concatMap exports (paths ["src/a.ts"]))))
  Left _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    ex : String -> (k : DeclKind) -> (0 _ : isExportKind k = True) -> ProjectPath -> Export
    ex n k p m = MkExport k p (nm n) m (nm ("X" ++ n))
    exports : ProjectPath -> List Export
    exports m =
      [ ex "a" DeclSchema Refl m, ex "b" DeclRefinement Refl m, ex "c" DeclEnumeration Refl m, ex "d" DeclSum Refl m
      , ex "e" DeclRelation Refl m, ex "f" DeclLockGroup Refl m, ex "g" DeclFunction Refl m, ex "h" DeclClaims Refl m
      , ex "i" DeclQuery Refl m, ex "j" DeclUpdateProgram Refl m, ex "k" DeclPrincipal Refl m, ex "l" DeclLoginRole Refl m
      , ex "m" DeclEndpoint Refl m, ex "n" DeclFlow Refl m ]

||| Every arm writes, reads back as itself, writes the same text with every set reversed, and is a text the
||| TypeScript reader reads as itself (main writes the sink's text where its caller asks, for that check).
sinkRoundTrip : Tally -> Tally
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
sinkRoundTrip t =
  let text = encodeInput sink
      t1 = check ("every arm reads back as itself: " ++ describe (decodeText text)) (readsAs text) t
      t2 = check "every arm, every set reversed, writes the same text" (encodeInput (permuted sink) == text) t1
      t3 = check "the sink's checked literals are all in it"
                 (andB (length sink.emit.exports == 14) (andB (length sink.spans.files == 2) (length values == 7))) t2
  in t3
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
sinkRoundTrip t = case sink of
  Missing => check "the sink's layers stack" False t
  Found s =>
    let text = encodeInput s
        t1 = check ("every arm reads back as itself: " ++ describe (decodeText text)) (readsAs text) t
        t2 = check "every arm, every set reversed, writes the same text" (lookupElim False (\p => encodeInput p == text) (permuted s)) t1
        t3 = check "the sink's checked literals are all in it"
                   (andB (length s.emit.exports == 14) (andB (length s.spans.files == 2) (andB (length values == 7) (length builtinAtoms == 7)))) t2
        noPool = replaceFirst "\"connections\":20" "\"connections\":0" text
        noSla = replaceFirst "\"slaMillis\":5000" "\"slaMillis\":-1" text
        wide = replaceFirst "\"connections\":20" "\"connections\":4294967296"
             (replaceFirst "\"slaMillis\":5000" "\"slaMillis\":9007199254740991" text)
        t4 = check "a zero connection pool is refused" (refusedWith NonCanonical (decodeText noPool)) t3
        t5 = check "a negative deadline is refused" (refusedWith NonCanonical (decodeText noSla)) t4
        twoChars = replaceFirst "\"separator\":\",\"" "\"separator\":\",,\"" text
        noChar = replaceFirst "\"separator\":\",\"" "\"separator\":\"\"" text
        t6 = check "a separator of two characters is refused" (twoChars /= text && refusedWith NonCanonical (decodeText twoChars)) t5
        t7 = check "the empty separator is refused" (noChar /= text && refusedWith NonCanonical (decodeText noChar)) t6
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/core/test/src/DescTest.idr
    in check "login settings round-trip above 32 bits" (wide /= text && readsAs wide) t7
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        html = pack (asciiChars (base64 (bytesFromUtf8 bundle)))
        t8 = check "a document that is not NFC is written as its bytes' base64 and reads back byte-identical"
               (andB (length (documentsOf bundle) == 1)
                 (andB (isInfixOf ("\"html\":\"" ++ html ++ "\"") text) (readsAs text))) t7
        unpadded = replaceFirst ("\"html\":\"" ++ html) ("\"html\":\"" ++ html ++ "=") text
        notUtf8 = replaceFirst ("\"html\":\"" ++ html) "\"html\":\"/w==" text
        t9 = check "a document's base64 in another spelling is refused" (unpadded /= text && refusedWith NonCanonical (decodeText unpadded)) t8
        t10 = check "a document that is not UTF-8 is refused" (notUtf8 /= text && refusedWith NonCanonical (decodeText notUtf8)) t9
    in check "login settings round-trip above 32 bits" (wide /= text && readsAs wide) t10
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/core/test/src/DescTest.idr
=======
    in check "login settings round-trip above 32 bits" (wide /= text && readsAs wide) t7
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    in check "login settings round-trip above 32 bits" (wide /= text && readsAs wide) t7
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    in check "login settings round-trip above 32 bits" (wide /= text && readsAs wide) t7
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    readsAs : String -> Bool
    readsAs s = case decodeText s of
      Decoded i => encodeInput i == s
      NotDecoded _ => False

covering
readCorpus : String -> IO (List (String, String, String))
readCorpus dir = do
  Right names <- listDir dir
    | Left e => do putStrLn ("cannot list " ++ dir); exitWith (ExitFailure 2)
  let jsons = sort (filter (isSuffixOf ".desc") names)
  traverse one jsons
  where
    one : String -> IO (String, String, String)
    one n = do
      Right text <- readFile (dir ++ "/" ++ n)
        | Left _ => do putStrLn ("cannot read " ++ n); exitWith (ExitFailure 2)
      digest <- readFile (dir ++ "/" ++ pack (reverse (drop 5 (reverse (unpack n)))) ++ ".digest")
      pure (n, text, either (const "") trim digest)

covering
main : IO ()
main = do
  args <- getArgs
  let dir = case args of
        (_ :: d :: _) => d
        _ => "desc-corpus"
  corpus <- readCorpus dir
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let t0 = MkTally 0 []
      t1 = foldl (\t, (n, text, digest) => refusals n text (roundTrip n text digest t)) t0 corpus
      t2 = sinkRoundTrip (case filter (\(n, _, _) => isPrefixOf "doc-example" n) corpus of
        ((_, text, _) :: _) => preorder text t1
        [] => check "the corpus holds the wire's example" False t1)
  case args of
    (_ :: _ :: out :: _) => ignore (writeFile out (encodeInput sink))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let t0 = constants (sourceLocations (MkTally 0 []))
      t1 = foldl (\t, (n, text, digest) => placesOf n text (refusals n text (roundTrip n text digest t))) t0 corpus
      t1s = case sink of { Found s => placesOf "every arm, read back" (encodeInput s) t1; Missing => check "the sink stacks" False t1 }
      t2 = sinkRoundTrip (case filter (\(n, _, _) => isPrefixOf "doc-example" n) corpus of
        ((_, text, _) :: _) => preorder text t1s
        [] => check "the corpus holds the wire's example" False t1s)
  case args of
    (_ :: _ :: out :: _) => ignore (writeFile out (lookupElim "" encodeInput sink))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => pure ()
  traverse_ (\f => putStrLn ("FAIL " ++ f)) (reverse t2.failed)
  putStrLn (show t2.passed ++ " passed, " ++ show (length t2.failed) ++ " failed, " ++ show (length corpus) ++ " corpus inputs")
  if isNil t2.failed then pure () else exitWith (ExitFailure 1)
