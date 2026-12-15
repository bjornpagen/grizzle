module ConditionalKeysTest

import Grizzle.PgAxiom
import System
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Program
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure

%default total

active, ready : Name
active = MkName "active" Refl
ready = MkName "ready" Refl

-- All conjunctions of two flags, and equally all rows represented by their true flags.
flags : List (List Name)
flags = [a ++ r | a <- [[], [active]], r <- [[], [ready]]]

-- If even one row is outside the selection, two rows with different ids may share this
-- column's value there. Give the other key distinct values so that it cannot rule the pair out.
globallyUnique : List Name -> Bool
globallyUnique terms = all (\row => all (\t => elem t row) terms) flags

description : List Name -> List Name -> SemanticDesc
description left right =
  let layer = MkName "Test" Refl
      rel = MkName "Entry" Refl
      pk = MkName "id" Refl
      code = MkName "code" Refl
      tag = MkName "tag" Refl
      field = \n => MkBaseAttribute n (TypeScalar ScalarBool) WritingCaller
      cols = MkNonEmpty (field pk) (map field [code, tag, active, ready])
      table = MkRelation rel (DefinitionBase (MkNonEmpty pk []) (WriteInsertOnly ClockOwnRows) cols)
      key = \n, c, ts => MkConstraint n Hidden (RuleKey (MkSide rel (MkNonEmpty (TermAttribute c) []) (map ExprField ts)))
      keys = [key (MkName "CodeKey" Refl) code left, key (MkName "TagKey" Refl) tag right] in
  oneLayer (MkSchema layer noNames [] [] [] [table] keys [] [] [] [] [] [] [] [] [] [] [] [] [] [])

-- Ask the closure whether a projection onto this column needs duplicate elimination.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
agrees : (hd : Heading r) -> Facts {r} q at -> IdentName -> Bool -> Bool
=======
agrees : (hd : Heading r) -> Facts {r} q at -> UserName -> Bool -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
agrees : (hd : Heading r) -> Facts {r} q at -> UserName -> Bool -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
agrees hd fs name expected = case lookupColNamed hd (Authored name) of
  ColMissing => False
  ColFound _ col => case viewTermIn fs (ViewSlot 0 (colPos col)) of
    NotInRegion => False
    InRegion t => case uniqueOutput fs [t] of
      IsUnique _ => expected
      NotUnique _ => not expected

holds : (0 pg : Pg19Assumed) -> List Name -> List Name -> Bool
holds pg left right = case mapOutcome fst ((checkSchema pg) (unspanned (description left right) (MkEmitMap []))) of
  -- A key over a selection is declined by the check (no partial unique index enforces one yet), so it is never a
  -- fact of the closure: a description holding one is refused, never admitted with that key unconditional.
  Refused _ => not (null left && null right)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  Done cs => case findFirst (\d => (declName (envOf cs) d).name.userNameText == "Entry") (declarations (envOf cs) KRelation) of
=======
  Done cs => case findFirst (\d => (declName (envOf cs) d).name == "Entry") (declarations (envOf cs) KRelation) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Done cs => case findFirst (\d => (declName (envOf cs) d).name == "Entry") (declarations (envOf cs) KRelation) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found r => case the (hd : Heading (rosterOf (envOf cs)) ** RelRef hd) (_ ** relRef cs r) of
     (hd ** ref) =>
      let atoms = the (Atoms {r = rosterOf (envOf cs)} [] [] [hd]) (AtomsSnoc AtomsNil (AtomRel ref)) in
      case decompose (mkJoin hd atoms [] (identityProj {ctx = []} hd) SetHead) of
        Done (MkRegions [MkRegionEntry _ _ (Consistent fs) _ _]) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          agrees hd fs (identLit (userNameLit "id")) True && agrees hd fs (identLit (userNameLit "code")) (globallyUnique left) && agrees hd fs (identLit (userNameLit "tag")) (globallyUnique right)
=======
          agrees hd fs (userNameLit "id") True && agrees hd fs (userNameLit "code") (globallyUnique left) && agrees hd fs (userNameLit "tag") (globallyUnique right)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          agrees hd fs (userNameLit "id") True && agrees hd fs (userNameLit "code") (globallyUnique left) && agrees hd fs (userNameLit "tag") (globallyUnique right)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        _ => False
    Missing => False
  _ => False

export
checkConditionalKeys : (0 pg : Pg19Assumed) -> IO ()
checkConditionalKeys pg =
  case [(map nameText l, map nameText r) | l <- flags, r <- flags, not ((holds pg) l r)] of
    [] => putStrLn "grizzle-ddl: conditional key facts agree with every flag assignment"
    failures => do
      putStrLn ("FAILED: global uniqueness for key selections " ++ show failures)
      exitFailure
