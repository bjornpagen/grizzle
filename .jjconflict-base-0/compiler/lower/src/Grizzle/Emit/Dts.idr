||| The declarations of a generated module (`<m>.schema.g.d.ts`, docs/generated-module.md "The declarations"):
||| named, exact, monomorphic types, every member readonly and present. Per program `<Prog>Input` and `<Prog>Row`
||| interfaces; per login and role a `<Login><Role>Claims` interface; per refinement type its alias, the arkregex
||| type of its pattern (`R.Pattern<"^...$">`, so tsc checks a literal against the pattern and PostgreSQL's domain
||| CHECK checks every value) or, with no pattern, its base type. No generic helper, conditional, mapped or `infer`
||| type is printed: the only computation in a generated module's types is the runtime's `R.Pattern`, once per
||| refinement type.
|||
||| Emit.Js declares the values (each `DConst` carries its type, so `.js` and `.d.ts` print from one list); this
||| module declares the types those values are typed by.
module Grizzle.Emit.Dts

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Runtime
import Data.Vect

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types

||| `export type ItemId = R.Pattern<"^i_[0-9a-z]{1,32}$">`, or its base type with no pattern. A pattern refines a
||| text only (the domain CHECK's `~`); a pattern over another base is the caller's ICE.
refinementAlias : (DomainRef, Wire) -> Outcome TsDecl
refinementAlias (d, base) = case (pattern d, textBase base) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  (Pattern src, True)  => Done (DTypeAlias (tsIdent (name d)) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce ("Emit.Dts: refinement type " ++ name d ++ " has a pattern over a base that is no text"))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent (name d)) (wireType base))
=======
  (Pattern src, True)  => Done (DTypeAlias (tsIdent d.decl.name) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce InEmitDts (Mistyping (PatternNotText WholeInstallation)))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent d.decl.name) (wireType base))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  (Pattern src, True)  => Done (DTypeAlias (tsIdent d.decl.name) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce InEmitDts (Mistyping (PatternNotText WholeInstallation)))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent d.decl.name) (wireType base))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  (Pattern src, True)  => Done (DTypeAlias (tsIdent d.decl.name) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce InEmitDts (Mistyping (PatternNotText WholeInstallation)))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent d.decl.name) (wireType base))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  (Pattern src, True)  => Done (DTypeAlias (tsIdent d.decl.name) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce InEmitDts (Mistyping (PatternNotText WholeInstallation)))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent d.decl.name) (wireType base))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    textBase : Wire -> Bool
    textBase (Text _)     = True
    textBase (Domain _ b) = textBase b
    textBase _            = False

-- ---------------------------------------------------------------------------------------------------------------
-- Program and claims interfaces

||| A named record type: an interface, or, with no member, the exact empty record (`Readonly<Record<string, never>>`),
||| since an empty interface is `{}` and admits every value.
namedRecord : TsName -> List TsField -> TsDecl
namedRecord n [] = DTypeAlias n (TRecord [])
namedRecord n fs = DInterface n fs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
programInterfaces : ProgramSpec -> List TsDecl
programInterfaces p =
  [ namedRecord (inputTypeName p) (fieldTypes (input p))
  , namedRecord (rowTypeName p) (fieldTypes (output p)) ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
programInterfaces : (ProgramSpec ev) -> List TsDecl
programInterfaces p =
  [ namedRecord (inputTypeName p) (fieldTypes (inputFields (input p)))
  , namedRecord (rowTypeName p) (rowFields (shape p)) ]
  where
    -- A read's children are fields of its row (a Many child an array of its rows, a One child its row); a snapshot's
    -- row is its bodies' results, each delivered as its read's.
    rowFields : CaseSpec ev k -> List TsField
    rowFields (ReadCase _ _ kids) = fieldTypes (output p) ++ childFieldTypes kids
    rowFields (SnapshotCase bs) = map (\b => MkTsField b.bodyKey (deliveredType b.cardinality b.output b.children)) (forget bs)
    rowFields _ = fieldTypes (output p)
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

claimsInterfaces : LoginSpec -> List TsDecl
claimsInterfaces l = map claimsInterface (mapToList (loginRoles l))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    claimsInterface : (String, RoleSpec) -> TsDecl
    claimsInterface (name, r) =
      namedRecord (claimsTypeName l name)
        (map (\(m, c) => MkTsField m (wireType (scalarWire (wire c)))) (mapToList (claims r)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    claimField : (PropKey, Claim) -> TsField
    claimField (m, c) = MkTsField m (wireType (scalarWire (wire c)))
    -- a product's claims one record; a sum's the tagged union of its arms, each `{ tag, ...common, ...its own }`, so a
    -- claim of one arm is read only once the arm is narrowed, and no member is maybe
    claimsInterface : (String, RoleSpec) -> TsDecl
    claimsInterface (name, r) = case claims r of
      ProductRole cs => namedRecord (claimsTypeName l name) (map claimField (mapToList cs))
      SumRole cs as => DTypeAlias (claimsTypeName l name)
        (TUnion (map (\a => TRecord (MkTsField "tag" (TLitString a.armName) :: map claimField (mapToList cs ++ mapToList a.armClaims))) as))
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

-- ---------------------------------------------------------------------------------------------------------------
-- One module's declarations

||| What one schema module declares, in the order the module prints them: the runtime import, the refinement types
||| ascending by name, then per program its interfaces, then per login its claims interfaces.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
moduleTypes : List ProgramSpec -> List LoginSpec -> Outcome (List TsDecl)
moduleTypes ps ls =
  if any (\p => fieldsShadowTag (input p) || fieldsShadowTag (output p)) ps
    then Internal (MkIce "Emit.Dts: a sum arm has a field named tag, which would overwrite its discriminant")
    else declared
  where
    declared : Outcome (List TsDecl)
    declared = case moduleRefinements ps ls of
      NameShared n => Internal (MkIce ("Emit.Dts: two refinement types named " ++ n ++ " in one generated module"))
      Distinct m =>
        mapOutcome
          (\aliases => DImport Runtime :: aliases
                         ++ concatMap programInterfaces ps ++ concatMap claimsInterfaces ls)
          (gatherAll (refinementAlias . snd) (mapToList m))

||| A schema module's programs and logins, by the module the EmitMap names for each, each list in the order given.
export
byModule : (ProgramSpec -> String) -> (LoginSpec -> String) -> List ProgramSpec -> List LoginSpec
        -> TotalMap String (List ProgramSpec, List LoginSpec)
byModule moduleOfProgram moduleOfLogin ps ls =
  mapValues reversed (foldl addLogin (foldl addProgram emptyMap ps) ls)
  where
    Group : Type
    Group = (List ProgramSpec, List LoginSpec)

    reversed : Group -> Group
    reversed (rps, rls) = (reverse rps, reverse rls)

    -- insertWithMap calls its function with the new value first, then the old; each consing is O(1)
    consProgram : Group -> Group -> Group
    consProgram (nps, _) (ops, ols) = (nps ++ ops, ols)

    consLogin : Group -> Group -> Group
    consLogin (_, nls) (ops, ols) = (ops, nls ++ ols)

    addProgram : TotalMap String Group -> ProgramSpec -> TotalMap String Group
    addProgram m p = insertWithMap consProgram (moduleOfProgram p) ([p], []) m

    addLogin : TotalMap String Group -> LoginSpec -> TotalMap String Group
    addLogin m l = insertWithMap consLogin (moduleOfLogin l) ([], [l]) m

||| Every module's declarations. A module shared by two installations is merged by the pipeline (Emit.Js
||| `mergeDecls`) before printing.
export
emitDts : TotalMap String (List ProgramSpec, List LoginSpec) -> Outcome (TotalMap String (List TsDecl))
emitDts groups =
  mapOutcome mapFromList
    (gatherAll (\(k, (ps, ls)) => mapOutcome (\ds => (k, ds)) (moduleTypes ps ls)) (mapToList groups))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
moduleTypes : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
moduleTypes ps ls =
  if any (\p => fieldsShadowTag (inputFields (input p)) || fieldsShadowTag (output p)) ps
    then Internal (MkIce InEmitDts (TwoWhereOne TwiceTagField WholeInstallation))
    else declared
  where
    declared : Outcome (List TsDecl)
    declared =
      andThen (moduleRefinements ps ls) (\refs =>
        mapOutcome
          (\aliases => DImport Runtime :: aliases ++ concatMap programInterfaces ps ++ concatMap claimsInterfaces ls)
          (gatherAll refinementAlias refs))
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
