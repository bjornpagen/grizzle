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
import Grizzle.Logical.Arm
import Grizzle.Emit.Runtime
import Data.Vect

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types

||| `export type ItemId = R.Pattern<"^i_[0-9a-z]{1,32}$">`, or its base type with no pattern. A pattern refines a
||| text only (the domain CHECK's `~`); a pattern over another base is the caller's ICE.
refinementAlias : (DomainRef, Wire) -> Outcome TsDecl
refinementAlias (d, base) = case (pattern d, textBase base) of
  (Pattern src, True)  => Done (DTypeAlias (tsIdent d.decl.name) (TRun TyPattern [TLitString src]))
  (Pattern _,   False) => Internal (MkIce InEmitDts (Mistyping (PatternNotText WholeInstallation)))
  (NoPattern,   _)     => Done (DTypeAlias (tsIdent d.decl.name) (wireType base))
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

programInterfaces : (ProgramSpec ev) -> List TsDecl
programInterfaces p =
  [ namedRecord (inputTypeName p) (fieldTypes (inputFields (input p)))
  , rowDecl (shape p) ]
  where
    -- A read's children are fields of its row (a Many child an array of its rows, a One child its row); a snapshot's
    -- row is its bodies' results, each delivered as its read's.
    rowFields : CaseSpec ev k -> List TsField
    rowFields (ReadCase _ _ kids) = fieldTypes (output p) ++ childFieldTypes kids
    rowFields (SnapshotCase bs) = map (\b => MkTsField b.bodyKey (deliveredType b.cardinality b.output b.children)) (forget bs)
    rowFields _ = fieldTypes (output p)
    -- A tagged write's row is the union of its answers, each `{ tag, ...its fields }`: an expected conflict's its key's
    -- fields, an outcome arm's its fields beside the read-backs, `committed` the read-backs alone, so a field is read
    -- only once the tag is narrowed, and no member is maybe.
    variant : UserName -> List (PropKey, Wire) -> List TsField -> TsType
    variant tag fs extra = TRecord (MkTsField "tag" (TLitString (userNameText tag)) :: fieldTypes fs ++ extra)
    outcomeVariants : List TsField -> List OutArmSpec -> List1 TsType
    outcomeVariants backTypes [] = variant committedName [] backTypes ::: []
    outcomeVariants backTypes (a :: rest) = variant a.tag a.output backTypes ::: map (\x => variant x.tag x.output backTypes) rest
    taggedUnion : List ReadBackSpec -> List OutArmSpec -> List OutArmSpec -> TsType
    taggedUnion bs es as =
      let outcomes = outcomeVariants (fieldTypes (map (\b => (b.readKey, Array (Record b.output))) bs)) as in
      TUnion (case es of
        [] => outcomes
        (e :: rest) => variant e.tag e.output [] ::: (map (\x => variant x.tag x.output []) rest ++ forget outcomes))
    rowDecl : CaseSpec ev k -> TsDecl
    rowDecl (WriteCase _ (MkWriteOutSpec bs (TaggedSpec _ es as)) _) = DTypeAlias (rowTypeName p) (taggedUnion bs es as)
    rowDecl c = namedRecord (rowTypeName p) (rowFields c)

claimsInterfaces : LoginSpec -> List TsDecl
claimsInterfaces l = map claimsInterface (mapToList (loginRoles l))
  where
    claimField : (PropKey, Claim) -> TsField
    claimField (m, c) = MkTsField m (wireType (scalarWire (wire c)))
    -- a product's claims one record; a sum's the tagged union of its arms, each `{ tag, ...common, ...its own }`, so a
    -- claim of one arm is read only once the arm is narrowed, and no member is maybe
    claimsInterface : (String, RoleSpec) -> TsDecl
    claimsInterface (name, r) = case claims r of
      ProductRole cs => namedRecord (claimsTypeName l name) (map claimField (mapToList cs))
      SumRole cs as => DTypeAlias (claimsTypeName l name)
        (TUnion (map (\a => TRecord (MkTsField "tag" (TLitString a.armName) :: map claimField (mapToList cs ++ mapToList a.armClaims))) as))

-- ---------------------------------------------------------------------------------------------------------------
-- One module's declarations

||| What one schema module declares, in the order the module prints them: the runtime import, the refinement types
||| ascending by name, then per program its interfaces, then per login its claims interfaces.
export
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
