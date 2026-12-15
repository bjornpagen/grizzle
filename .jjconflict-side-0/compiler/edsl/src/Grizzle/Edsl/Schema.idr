<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's schema layer: the layer token, refinement, enumerated and sum types, base relations with their keys
||| and lock groups, claims declarations, and the semijoins every program context shares. Every declaration carries its
||| description (`Grizzle.Desc.Ast`), built in `Outcome` and refused at the declaration, so an Idris schema and its
||| TypeScript counterpart describe one installation with one text.
|||
||| A relation's heading is a named `public export` constant the author writes once (`ItemH : Heading`), the one source
||| of its name, layer and attributes' names, types and modes; the relation's attribute specs are indexed by that
||| heading's attribute list, so a spec can only refine the type and serve the mode the heading states.
module Grizzle.Edsl.Schema

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Regex.Ir
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's layers and their members (the TypeScript API's schema.ts): named types (refinement, enumerated and
||| sum types, placed by reach), base, constant and derived relations with their keys, lock groups, functions and
||| claims, and the layers that list them (`schema`, `layer`). Every declaration carries its description
||| (`Grizzle.Desc.Ast`), built in `Outcome` and refused at the declaration, so an Idris schema and its TypeScript
||| counterpart describe one installation with one text.
|||
||| A relation's heading is a named `public export` constant (`ItemH : RelHeading`) whose qualified name is the layer that
||| lists it and the relation's name: the layer's list takes only its own relations, so a relation listed by another
||| layer does not type-check. A member other than a relation (a constraint, lock group, function, claims record) is
||| indexed by the layer listing it, which its signature states.
module Grizzle.Edsl.Schema

import Data.List.Elem
import Data.Vect
import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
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
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
%default total

||| A schema layer's token: every declaration of the layer is made through it and carries the layer as an index, so a
||| relation of one layer cannot be passed where another's is expected.
public export
record Layer (0 sn : SchemaName) where
  constructor MkLayer
  layerName : String
  bases : List String

||| `layer "Qti" []`: a root layer; `layer "Web" ["Qti"]` extends `Qti`.
public export
layer : (s : String) -> List String -> Layer (MkSchemaName s)
layer s bs = MkLayer s bs

declAt : DeclKind -> SchemaName -> String -> DeclPath
declAt k sn s = MkDeclPath k (MkQualName sn s)

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement, enumerated and sum types

||| A refinement type `{ x : base | check }` of a layer.
public export
record Refinement (0 sn : SchemaName) (0 q : QualName) where
  constructor MkRefinementDecl
  refinementDesc : Outcome RefinementDesc

typeBound : DeclPath -> MaxBytes -> Outcome ByteBoundDesc
typeBound _ NoMaxBytes = Done BytesUnbounded
typeBound at (AtMostBytes n) = mapOutcome BytesAtMost (safeOf at "text's byte bound" (natToInteger n))

||| A refinement type of text by its patterns and byte bound (`Edsl.Regex`), declared on its layer.
export
textRefinement : (r : RegexRefinement) -> Layer (schema (name r)) -> Refinement (schema (name r)) (name r)
textRefinement r _ =
  let at = MkDeclPath DeclRefinement (name r) in
  MkRefinementDecl
    (lift2 (\n, b => MkRefinement n (TypeText (patternDescs (neToList (patterns r))) b) CheckNone)
      (nameOf at "a refinement type" (name (name r)))
      (typeBound at (bytes r)))

||| A refinement type's check over the checked value (of its base type `b`), or none.
public export
data CheckOf : (0 b : ScalarTy) -> Type where
  NoCheck : CheckOf b
  Checked : Expr (InValue b) TyBool -> CheckOf b

checkOfDesc : CheckOf b -> Outcome CheckDesc
checkOfDesc NoCheck = Done CheckNone
checkOfDesc (Checked e) = mapOutcome CheckPredicate (exprDesc e)

||| `refinement Qti "Score" FInt4 (Checked (between checked (lit (int4Value 0)) (lit (int4Value 100))))`.
export
refinement :
  {sn : SchemaName} -> Layer sn -> (s : String) -> FieldType b -> CheckOf b -> Refinement sn (MkQualName sn s)
refinement _ s t c =
  let at = declAt DeclRefinement sn s in
  MkRefinementDecl
    (lift3 MkRefinement (nameOf at "a refinement type" s) (typeDesc at t) (checkOfDesc c))

||| The attribute type of a refinement type.
export
refinementType : {q : QualName} -> Refinement sn q -> FieldType (TyRefinement q)
refinementType _ = FRefinement q

||| An enumerated type: ordered (its values' comparison order is their order here) or unordered (a set).
public export
record Enumeration (0 sn : SchemaName) (0 q : QualName) (0 st : OrderState) where
  constructor MkEnumerationDecl
  enumerationDesc : Outcome EnumerationDesc

valuesOf : OrderState -> NonEmpty Name -> EnumValuesDesc
valuesOf Ordered = ValuesOrdered
valuesOf Unordered = ValuesUnordered

||| `enumeration Qti "Grade" Ordered (MkNonEmpty "low" ["high"])`.
export
enumeration :
  {sn : SchemaName} -> Layer sn -> (s : String) -> (st : OrderState) -> NonEmpty String ->
  Enumeration sn (MkQualName sn s) st
enumeration _ s st vs =
  let at = declAt DeclEnumeration sn s in
  MkEnumerationDecl
    (lift2 MkEnumeration (nameOf at "an enumerated type" s)
      (mapOutcome (valuesOf st) (gatherNE (nameOf at "an enumerated type's value") vs)))

||| One value of an enumerated type (every value).
export
enumType : {q : QualName} -> {st : OrderState} -> Enumeration sn q st -> FieldType (TyEnum q st)
enumType _ = FEnum q st EveryValue

||| A set of an enumerated type's values.
export
setType : {q : QualName} -> Enumeration sn q st -> FieldType (TySet q)
setType _ = FSet q

||| One arm of a sum type: its tag and its attributes (a set).
public export
record SumArm where
  constructor MkSumArmDecl
  tag : String
  armAttributes : List (String, AnyType)

||| A sum type of a layer: its arms in the order of their tags.
public export
record SumType (0 sn : SchemaName) (0 q : QualName) where
  constructor MkSumTypeDecl
  sumTypeDesc : Outcome SumTypeDesc

armAttribute : DeclPath -> (String, AnyType) -> Outcome AttributeDesc
armAttribute at (n, MkAnyType ft) = attributeDesc at n ft

armDesc : DeclPath -> SumArm -> Outcome SumArmDesc
armDesc at a =
  lift2 (\t, as => MkSumArm t as CheckNone)
    (nameOf at "a sum type's tag" (tag a)) (gatherAll (armAttribute at) (armAttributes a))

||| `sumType Qti "Outcome" (MkNonEmpty (MkSumArmDecl "graded" [("score", MkAnyType FInt4)]) [...])`.
export
sumType : {sn : SchemaName} -> Layer sn -> (s : String) -> NonEmpty SumArm -> SumType sn (MkQualName sn s)
sumType _ s arms =
  let at = declAt DeclSum sn s in
  MkSumTypeDecl (lift2 MkSumType (nameOf at "a sum type" s) (gatherNE (armDesc at) arms))

export
sumTypeOf : {q : QualName} -> SumType sn q -> FieldType (TySum q)
sumTypeOf _ = FSum q

-- ---------------------------------------------------------------------------------------------------------------
-- Base relations

||| How the database writes an attribute of type `t` of heading `h`: given by the caller, the transaction-time
||| timestamp, computed from the tuple, or a position; each arm fixes the type it serves.
public export
data AttrSpec : (0 h : Heading) -> Attribute -> Type where
  ||| Given by the caller.
  Given : FieldType t -> AttrSpec h (MkAttribute nm t)
  ||| The transaction-time timestamp: the commit time of the update program that writes the tuple.
  TransactionTime : AttrSpec h (MkAttribute nm TyTimestamp)
  ||| Computed from the tuple's own attributes.
  ComputedAs : FieldType t -> Expr (InTuple h) t -> AttrSpec h (MkAttribute nm t)
  ||| A position: one past its group's greatest, stamped by the insert that adds the tuple.
  PositionUnordered : AttrSpec h (MkAttribute nm TyNatural)
  ||| A position ordered by an attribute.
  PositionBy : ColToken h by ty -> AttrSpec h (MkAttribute nm TyNatural)

||| The specs of a heading's attributes, one per attribute, in the heading's order.
public export
data AttrSpecs : (0 h : Heading) -> List Attribute -> Type where
  NoMore : AttrSpecs h []
  Spec : AttrSpec h a -> AttrSpecs h as -> AttrSpecs h (a :: as)

export infixr 5 &:

||| `Given idType &: Given (textBytes 200) &: NoMore`.
public export
(&:) : AttrSpec h a -> AttrSpecs h as -> AttrSpecs h (a :: as)
(&:) = Spec

writingDesc : AttrSpec h a -> Outcome WritingDesc
writingDesc (Given _) = Done WritingCaller
writingDesc TransactionTime = Done WritingTransactionTime
writingDesc (ComputedAs _ e) = mapOutcome WritingComputed (exprDesc e)
writingDesc PositionUnordered = Done (WritingPosition PositionUnordered)
writingDesc (PositionBy tok) = Done (WritingPosition (PositionBy (tokenName tok)))

specType : DeclPath -> AttrSpec h a -> Outcome TypeDesc
specType at (Given ft) = typeDesc at ft
specType _ TransactionTime = Done (TypeScalar ScalarTimestamp)
specType at (ComputedAs ft _) = typeDesc at ft
specType _ PositionUnordered = Done (TypeScalar ScalarNatural)
specType _ (PositionBy _) = Done (TypeScalar ScalarNatural)

baseAttribute : DeclPath -> (a : Attribute) -> AttrSpec h a -> Outcome BaseAttributeDesc
baseAttribute at a sp = lift3 MkBaseAttribute (nameOf at "an attribute" (attributeName a)) (specType at sp) (writingDesc sp)

baseAttributes : DeclPath -> {as : List Attribute} -> AttrSpecs h as -> Outcome (List BaseAttributeDesc)
baseAttributes _ NoMore = Done []
baseAttributes at {as = a :: _} (Spec sp rest) = lift2 (::) (baseAttribute at a sp) (baseAttributes at rest)

||| A relation of layer `sn`, write mode `m`, use of itself `u` and heading `h`: its description. A base relation is
||| `InsertOnly` or `Mutable` (and `NoSelf`); a derived relation (`Edsl.Query.derived`) is `Derived`.
public export
record Relation (0 sn : SchemaName) (0 m : WriteMode) (0 u : SelfUse) (0 h : Heading) where
  constructor MkRelationDecl
  relationName : Outcome Name
  relationDesc : Outcome RelationDesc

-- A base relation's description over heading `h`, whose attributes are `as`. The key's first token proves the heading
-- non-empty.
baseRelation :
  (q : QualName) -> {as : List Attribute} -> Outcome WriteModeDesc -> AttrSpecs h as ->
  (0 same : headingAttributes h = as) -> ColSet h names -> Outcome RelationDesc
baseRelation q wm (Spec sp rest) _ key {as = a :: _} =
  let at = MkDeclPath DeclRelation q in
  lift3 (\n, w, bs => MkRelation n (colSetNames key) (DefinitionBase w bs))
    (nameOf at "a relation" (name q)) wm
    (lift2 MkNonEmpty (baseAttribute at a sp) (baseAttributes at rest))
baseRelation _ _ NoMore same (MkColSet (LastCol (MkColToken _ _ at)) _) = void (emptyHasNone same at)
baseRelation _ _ NoMore same (MkColSet (MoreCols (MkColToken _ _ at) _) _) = void (emptyHasNone same at)

||| `relation ItemH Qti (Given idType &: Given (textBytes 200) &: NoMore) (cols ItemH "id" [])`: an insert-only base
||| relation of heading `ItemH`, which names it, puts it in its layer and lays it out, with its attributes' specs and
||| its key.
export
relation :
  (h : Heading) -> Layer (schema (headingRelation h)) ->
  AttrSpecs h (headingAttributes h) -> ColSet h names -> Relation (schema (headingRelation h)) InsertOnly NoSelf h
relation h _ specs key =
  let q = headingRelation h in
  MkRelationDecl (nameOf (MkDeclPath DeclRelation q) "a relation" (name q))
    (baseRelation q (Done WriteInsertOnly) specs Refl key)

||| A lock group: the attributes every member relation's key leads with, how its first insert behaves and how it locks.
public export
record LockGroup (0 sn : SchemaName) where
  constructor MkLockGroupDecl
  groupName : Outcome Name
  lockGroupDesc : Outcome LockGroupDesc

||| `lockGroup Qti "Org" OrgKeyH (orgIdType &&: NoTypes) FirstInsertAny LockingKeyed`: its key as a heading's typed
||| attributes, in order.
export
lockGroup :
  {sn : SchemaName} -> Layer sn -> String -> (keyH : Heading) -> TypeSpecs (headingAttributes keyH) ->
  FirstInsert -> Locking -> LockGroup sn
lockGroup _ s _ key fi lk =
  let at = declAt DeclLockGroup sn s
      n = nameOf at "a lock group" s in
  MkLockGroupDecl n (lift2 (\nm, k => MkLockGroup nm k fi lk) n (nonEmptyAttributes at "the key of a lock group" key))

||| A mutable base relation: updatable within its lock group (of any layer its own reaches), whose key attributes its
||| key leads with (the engine checks the prefix and the reach).
export
mutable :
  (h : Heading) -> Layer (schema (headingRelation h)) -> LockGroup gs ->
  AttrSpecs h (headingAttributes h) -> ColSet h names -> Relation (schema (headingRelation h)) Mutable NoSelf h
mutable h _ g specs key =
  let q = headingRelation h in
  MkRelationDecl (nameOf (MkDeclPath DeclRelation q) "a relation" (name q))
    (baseRelation q (mapOutcome WriteMutable (groupName g)) specs Refl key)

-- ---------------------------------------------------------------------------------------------------------------
-- Claims, and the semijoins every program context shares

||| A claims record of layer `sn` and heading `ch`: the attributes a principal's verified token (or the server's
||| attestation) gives. Declared by `Edsl.Access.claims`.
public export
record Claims (0 sn : SchemaName) (0 ch : Heading) where
  constructor MkClaimsDecl
  claimsName : Outcome Name
  claimsDesc : Outcome ClaimsDesc

claimLeaf : Claims sn ch -> ColToken ch n ty -> Expr ctx ty
claimLeaf c tok = MkExpr (mapOutcome (\cn => ExprClaim cn (tokenName tok)) (claimsName c))

||| An attribute of the caller's claims, in a query's rule.
export
ruleClaim : Claims sn ch -> ColToken ch n ty -> Expr (InRule p) ty
ruleClaim = claimLeaf

||| An attribute of the caller's claims, in a change's guard.
export
guardClaim : Claims sn ch -> ColToken ch n ty -> Expr (InGuard h p) ty
guardClaim = claimLeaf

||| An attribute of the caller's claims, in a policy.
export
policyClaim : Claims sn ch -> ColToken ch n ty -> Expr (InPolicy h) ty
policyClaim = claimLeaf

||| An attribute of a relation equated to a term: one binding of a semijoin, an antijoin or an atom.
public export
data Binding : (0 ctx : Ctx) -> (0 h : Heading) -> Type where
  MkBindingOf : ColToken h n ty -> Expr ctx ty -> Binding ctx h

export infix 6 .==

||| `tok .== e`: the attribute equals the term.
export
(.==) : ColToken h n ty -> Expr ctx ty -> Binding ctx h
(.==) = MkBindingOf

bindingDesc : Binding ctx h -> Outcome BindingDesc
bindingDesc (MkBindingOf tok e) = mapOutcome (MkBinding (tokenName tok)) (exprDesc e)

export
bindingDescs : List (Binding ctx h) -> Outcome (List BindingDesc)
bindingDescs = gatherAll bindingDesc

||| Whether some tuple of the relation meets the bindings (a semijoin).
export
semijoin : Relation sn wm su h -> List (Binding ctx h) -> Expr ctx TyBool
semijoin r bs = MkExpr (lift2 (\n, b => ExprSemijoin (SourceRelation n) b) (relationName r) (bindingDescs bs))

||| Whether no tuple of the relation meets the bindings (an antijoin, stratified negation).
export
antijoin : Relation sn wm su h -> List (Binding ctx h) -> Expr ctx TyBool
antijoin r bs = MkExpr (lift2 (\n, b => ExprAntijoin (SourceRelation n) b) (relationName r) (bindingDescs bs))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Declarations as a description holds them

||| A declaration's description node (a named type's is a `TypeNode`).
public export
data DeclNode : Type where
  NodeRelation : RelationDesc -> DeclNode
  NodeConstraint : ConstraintDesc -> DeclNode
  NodeLockGroup : LockGroupDesc -> DeclNode
  NodeFunction : FnDesc -> DeclNode
  NodeClaims : ClaimsDesc -> DeclNode
  NodeQuery : QueryDesc -> DeclNode
  NodeUpdateProgram : UpdateProgramDesc -> DeclNode
  NodePrincipal : PrincipalDesc -> DeclNode
  NodePolicy : PolicyDesc -> DeclNode
  NodeLoginRole : LoginRoleDesc -> DeclNode
  NodePsqlLogin : PsqlLoginDesc -> DeclNode
  NodeWatch : WatchDesc -> DeclNode
  NodeEndpoint : EndpointDesc -> DeclNode

||| A declaration: where it is refused (its kind and qualified name), its description, and what it uses (the named
||| types it reaches, the relations it names).
public export
record Declared where
  constructor MkDecl
  declAt : DeclPath
  declNode : Outcome DeclNode
  declUses : Uses

||| A declaration's path: its kind and its qualified name, the layer listing it and its name (both its type's index).
public export
pathOf : DeclKind -> QualName -> DeclPath
pathOf = MkDeclPath

-- ---------------------------------------------------------------------------------------------------------------
-- Named types

||| `refinement "UserId" (Str.matching (regex "^user_[0-9A-Za-z]{1,32}$"))`: a type of its base's values, named.
public export
refinement : {q : QualName} -> FieldType b -> Refinement q b
refinement base =
  let at = pathOf DeclRefinement q
      s = name q in
  MkRefinementDecl base
    (MkTypeDecl q DeclRefinement
      (lift2 (\n, t => NodeRefinement (MkRefinement n t CheckNone)) (nameOf at BearsRefinementType s) (typeDesc at base))
      (typeDecls base))

||| A refinement whose values also meet `check`, a predicate over the value (`checked`).
public export
checkedRefinement :
  {q : QualName} -> FieldType b -> Expr (InValue b) EBool -> Refinement q b
checkedRefinement base check =
  let at = pathOf DeclRefinement q
      s = name q in
  MkRefinementDecl base
    (MkTypeDecl q DeclRefinement
      (lift3 (\n, t, c => NodeRefinement (MkRefinement n t (CheckPredicate c)))
        (nameOf at BearsRefinementType s) (typeDesc at base) (exprDesc at check))
      (typeDecls base ++ usedTypes (uses (built check))))

||| The attribute type of a refinement type.
public export
refined : Refinement q b -> FieldType (ERefinement q)
refined r = FRefinement r

enumerationOf :
  {q : QualName} -> (st : OrderState) -> (vs : List String) -> Enumeration q st vs
enumerationOf st vs =
  let at = pathOf DeclEnumeration q
      s = name q
      values = case vs of
                 [] => refuseAt at (NothingGiven (EnumeratedValues q))
                 (v :: rest) => gatherNE (nameOf at BearsEnumeratedValue) (MkNonEmpty v rest)
      ordered = \ns => case st of
                         Ordered => ValuesOrdered ns
                         Unordered => ValuesUnordered ns in
  MkEnumerationDecl
    (MkTypeDecl q DeclEnumeration
      (lift3 (\n, ns, _ => NodeEnumeration (MkEnumeration n (ordered ns)))
        (nameOf at BearsEnumeratedType s) values (distinctAttributes at vs))
      [])

||| An enumerated type whose values are ordered as listed (`g.enumeration`).
public export
enumeration : {q : QualName} -> (vs : List String) -> Enumeration q Ordered vs
enumeration vs = enumerationOf Ordered vs

||| An enumerated type whose values have no order (`g.unorderedEnumeration`).
public export
unorderedEnumeration :
  {q : QualName} -> (vs : List String) -> Enumeration q Unordered vs
unorderedEnumeration vs = enumerationOf Unordered vs

||| One value of an enumerated type, as an attribute's type (`Kind.one`).
public export
one : Enumeration q st vs -> FieldType (EEnum q st)
one e = FEnum e EveryValue

||| A set of its values, as an attribute's type (`Kind.set`).
public export
set : Enumeration q st vs -> FieldType (ESet q)
set e = FSet e

||| `value Kind "element"`: a value of the enumerated type, one of its values by proof (`Kind.value.element`).
export
value : Enumeration q st vs -> (v : String) -> {auto 0 _ : Elem v vs} -> Literal (EEnum q st)
value e v = typed (FEnum e EveryValue) v

||| One arm of a sum type: its tag and its attributes (a set, possibly none).
public export
data SumArm : Type where
  MkSumArmOf : (tag : String) -> List (String, AnyType) -> SumArm

armTypes : SumArm -> List TypeDecl
armTypes (MkSumArmOf _ as) = concatMap (\(_, MkAnyType t) => typeDecls t) as

armDesc : DeclPath -> SumArm -> Outcome SumArmDesc
armDesc at (MkSumArmOf tag as) =
  lift3 (\t, ads, _ => MkSumArm t ads CheckNone)
    (nameOf at BearsSumTag tag)
    (gatherAll (\(n, MkAnyType ft) => attributeDesc at n ft) as)
    (distinctAttributes at (map fst as))

||| `sum "Outcome" OutcomeTag [MkSumArmOf "graded" [("score", MkAnyType int4)], ...]`: one of its arms, each tagged by a
||| value of its tags enumeration (`g.sum`).
public export
sum : {q : QualName} -> {tq : QualName} -> Enumeration tq st vs -> List SumArm -> SumType q
sum tags arms =
  let at = pathOf DeclSum q
      s = name q
      built = case arms of
                [] => refuseAt at (NothingGiven (SumArms q))
                (a :: rest) => gatherNE (armDesc at) (MkNonEmpty a rest) in
  MkSumTypeDecl
    (MkTypeDecl q DeclSum
      (lift3 (\(n, t), as, _ => NodeSum (MkSumType n t as)) (lift2 (\n, t => (n, t)) (nameOf at BearsSumType s) (nameOf at BearsEnumeratedType (name tq))) built
        (distinctAttributes at (map (\(MkSumArmOf t _) => t) arms)))
      (enumerationDecl tags :: concatMap armTypes arms))

||| The attribute type of a sum type.
public export
sumOf : SumType q -> FieldType (ESum q)
sumOf s = FSum s

-- ---------------------------------------------------------------------------------------------------------------
-- How a base attribute is written

||| How the database writes an attribute of type `t` of heading `h`: given by the caller (a field type), the
||| transaction-time timestamp, computed from the tuple, or a position.
public export
data AttrSpec : (0 h : RelHeading) -> (0 t : Ty) -> Type where
  Given : FieldType t -> AttrSpec h t
  ||| The transaction-time timestamp: the commit time of the update program that writes the tuple.
  TransactionTime : AttrSpec h ETimestamp
  ||| Computed from the tuple's own attributes (`field r "a"`).
  Computed : FieldType t -> (Row (InTuple h) h -> Expr (InTuple h) t) -> AttrSpec h t
  ||| A position: one past its group's greatest, stamped by the insert that adds the tuple; the dense sequence, sequence
  ||| or hierarchy written `PositionWritten order` owns it and states its order.
  Positioned : AttrSpec h ENatural

namespace AttrSpecs
  ||| The specs of a heading's attributes, one per attribute, in the heading's order: `[userId, Str.bytes 200]`.
  public export
  data AttrSpecs : (0 h : RelHeading) -> List Attr -> Type where
    Nil : AttrSpecs h []
    SpecCons : AttrSpec h t -> AttrSpecs h as -> AttrSpecs h (MkAttr nm t :: as)

  ||| One attribute given by the caller, of a field type, before the rest.
  public export
  (::) : FieldType t -> AttrSpecs h as -> AttrSpecs h (MkAttr nm t :: as)
  x :: rest = SpecCons (Given x) rest

namespace WrittenSpecs
  ||| One attribute the database writes (`TransactionTime`, `Computed`, a position), before the rest.
  public export
  (::) : AttrSpec h t -> AttrSpecs h as -> AttrSpecs h (MkAttr nm t :: as)
  (::) = SpecCons

specType : AttrSpec h t -> FieldType t
specType (Given ft) = ft
specType TransactionTime = FTimestamp
specType (Computed ft _) = ft
specType Positioned = FNatural

writingDesc : DeclPath -> AttrSpec h t -> Outcome WritingDesc
writingDesc _ (Given _) = Done WritingCaller
writingDesc _ TransactionTime = Done WritingTransactionTime
writingDesc at (Computed _ e) = mapOutcome WritingComputed (exprDesc at (e TupleRow))
writingDesc _ Positioned = Done WritingPosition

specTypes : AttrSpec h t -> List TypeDecl
specTypes (Computed ft e) = typeDecls ft ++ usedTypes (uses (built (e TupleRow)))
specTypes s = typeDecls (specType s)

anyTypeDesc : DeclPath -> AnyType -> Outcome TypeDesc
anyTypeDesc at (MkAnyType ft) = typeDesc at ft

-- ---------------------------------------------------------------------------------------------------------------
-- Relations

typedOfAttrs : AttrSpecs h as -> TypeSpecs as
typedOfAttrs [] = []
typedOfAttrs (SpecCons s rest) = specType s :: typedOfAttrs rest

||| A relation of write mode `m` and heading `h` (its layer `h`'s): its attributes' types, and its declaration.
public export
record Relation (0 m : WriteMode) (0 h : RelHeading) where
  constructor MkRelationDecl
  relationTyped : Outcome (TypeSpecs (headingAttributes h))
  ||| A base relation's attributes as the description states them, with how each is written (none for a derived
  ||| relation): a change's relation parameter takes those its caller writes, or its key's.
  relationBase : List (Outcome BaseAttributeDesc)
  relationKey : List Name
  relationDecl : Declared

||| The relation's qualified name.
export
relationQual : Relation m h -> QualName
relationQual r = declName (declAt (relationDecl r))

||| The relation's name, as the description names it.
export
relationName : Relation m h -> Outcome Name
relationName r = nameOf (declAt (relationDecl r)) BearsRelation (name (relationQual r))

||| A key's columns: at least one, distinct.
public export
KeyOf : RelHeading -> List String -> Type
KeyOf h names = Row (InTuple h) h -> Cols h names

||| The relation's path.
public export
relationPath : RelHeading -> DeclPath
relationPath h = MkDeclPath DeclRelation (headingRelation h)

baseAttributes : DeclPath -> {as : List Attr} -> AttrSpecs h as -> List (Outcome BaseAttributeDesc)
baseAttributes _ [] = []
baseAttributes at {as = MkAttr nm _ :: _} (SpecCons s rest) =
  lift3 MkBaseAttribute (nameOf at BearsAttribute nm) (typeDesc at (specType s)) (writingDesc at s)
    :: baseAttributes at rest

attrSpecsTypes : AttrSpecs h as -> List TypeDecl
attrSpecsTypes [] = []
attrSpecsTypes (SpecCons s rest) = specTypes s ++ attrSpecsTypes rest

-- A base relation's attributes, at least one.
attributesNE : DeclPath -> List (Outcome a) -> Outcome (NonEmpty a)
attributesNE at [] = refuseAt at (NothingGiven RelationAttributes)
attributesNE _ (x :: xs) = gatherNE id (MkNonEmpty x xs)

baseRelation :
  (h : RelHeading) -> Outcome WriteModeDesc -> AttrSpecs h (headingAttributes h) -> KeyOf h (k :: ks) ->
  List TypeDecl -> Relation m h
baseRelation h wm specs key extra =
  let at = relationPath h
      q = headingRelation h in
  MkRelationDecl (Done (typedOfAttrs specs)) (baseAttributes at specs) (colsNames (key TupleRow))
    (MkDecl at
      (lift3 (\n, w, as => NodeRelation (MkRelation n (DefinitionBase (colsNamesNE (key TupleRow)) w as)))
        (nameOf at BearsRelation (name q)) wm
        (attributesNE at (baseAttributes at specs)))
      (typesUsed (attrSpecsTypes specs ++ extra)))

||| The write modes a change, a first-writer-wins key or a dense sequence takes: a base relation's.
public export
data Written : WriteMode -> Type where
  WrittenInsertOnly : Written InsertOnly
  WrittenMutable : Written Mutable

||| A lock group: the attributes every member relation's key leads with, how its first insert behaves and how it locks.
public export
record LockGroup (0 q : QualName) where
  constructor MkLockGroupDecl
  groupName : Outcome Name
  lockGroupDecl : Declared

||| `relation ItemH [itemId, Str.bytes 200, userId] (\r => [col r "id"])`: insert-only, on its own clock (`g.relation`).
public export
relation :
  (h : RelHeading) -> AttrSpecs h (headingAttributes h) -> KeyOf h (k :: ks) -> {auto 0 _ : Distinct (k :: ks)} ->
  Relation InsertOnly h
relation h specs key = baseRelation h (Done (WriteInsertOnly ClockOwnRows)) specs key []

||| An insert-only relation on its lock group's clock: its key leads with the group's key (`g.relationUnder`).
public export
relationUnder :
  LockGroup gq -> (h : RelHeading) -> AttrSpecs h (headingAttributes h) -> KeyOf h (k :: ks) ->
  {auto 0 _ : Distinct (k :: ks)} -> Relation InsertOnly h
relationUnder g h specs key =
  baseRelation h (mapOutcome (WriteInsertOnly . ClockUnderGroup) (groupName g)) specs key []

||| A relation mutable within its lock group, whose key its key leads with (`g.mutable`).
public export
mutable :
  LockGroup gq -> (h : RelHeading) -> AttrSpecs h (headingAttributes h) -> KeyOf h (k :: ks) ->
  {auto 0 _ : Distinct (k :: ks)} -> Relation Mutable h
mutable g h specs key = baseRelation h (mapOutcome WriteMutable (groupName g)) specs key []

namespace Tuple
  ||| One tuple of a constant relation: a literal per attribute of its heading, in the heading's order.
  public export
  data Tuple : List Attr -> Type where
    Nil : Tuple []
    (::) : Literal t -> Tuple as -> Tuple (MkAttr nm t :: as)

-- A tuple's values in its heading's order (Desc.Encode permutes them with the heading it sorts).
tupleDesc : DeclPath -> Tuple fs -> Outcome (Vect (listLen fs) ValueDesc)
tupleDesc _ [] = Done []
tupleDesc at (v :: rest) = lift2 (::) (literalDesc at v) (tupleDesc at rest)

-- A heading's attributes as the description states them, one per attribute of the list.
specsDescs : DeclPath -> {as : List Attr} -> TypeSpecs as -> Outcome (Vect (listLen as) AttributeDesc)
specsDescs _ [] = Done []
specsDescs at {as = MkAttr nm _ :: _} (t :: rest) = lift2 (::) (attributeDesc at nm t) (specsDescs at rest)

-- A constant relation's heading and its body: each row typed by the heading it is of (one length by construction), the
-- heading put in its one order by relValues, which moves each row's values with it.
valuesOf :
  DeclPath -> {as : List Attr} -> TypeSpecs as -> List (Tuple as) -> Outcome (NonEmpty AttributeDesc, RelationExprDesc)
valuesOf at [] _ = refuseAt at (NothingGiven ConstantHeading)
valuesOf at types@(_ :: _) tuples =
  andThen (lift2 headed (specsDescs at types) (gatherAll (tupleDesc at) tuples)) (\(hd ** rows) => case relValues hd rows of
    IsValues body => Done (hd, body)
    ValuesNameTwice n => refuseAt at (DuplicateAttribute (declName at) n.text))
  where
    headed : Vect (S k) AttributeDesc -> List (Vect (S k) ValueDesc) -> (hd : NonEmpty AttributeDesc ** List (Vect (neLength hd) ValueDesc))
    headed (x :: xs) rows = (MkNonEmpty x (vectList xs) ** map (rewrite vectListLen xs in id) rows)

tupleTypes : Tuple fs -> List TypeDecl
tupleTypes [] = []
tupleTypes (v :: rest) = literalTypes v ++ tupleTypes rest

-- ---------------------------------------------------------------------------------------------------------------
-- Lock groups, functions, claims

||| `lockGroup BuyerKeyH [buyerId] anyFirstInsert keyed RetentionKept` (`g.lockGroup`): its key a heading's typed
||| attributes, in order.
public export
lockGroup : {q : QualName} -> (keyH : RelHeading) -> TypeSpecs (headingAttributes keyH) -> FirstInsert -> Locking -> RetentionDesc -> LockGroup q
lockGroup _ key fi lk rt =
  let at = pathOf DeclLockGroup q
      n = nameOf at BearsLockGroup (name q) in
  MkLockGroupDecl n
    (MkDecl at
      (lift2 (\nm, k => NodeLockGroup (MkLockGroup nm k fi lk rt)) n
        (andThen (attributeDescs at key) (\as => case as of
           [] => refuseAt at (NothingGiven LockGroupKey)
           (a :: rest) => Done (MkNonEmpty a rest))))
      (typesUsed (specsTypes key)))

-- The TypeScript API's option values.

public export
writeOnce : FirstInsert
writeOnce = FirstInsertWriteOnce

public export
anyFirstInsert : FirstInsert
anyFirstInsert = FirstInsertAny

public export
keyed : Locking
keyed = LockingKeyed

||| `g.bulk({ by: [...] })`: its grain, the key attributes a batch writer locks by.
public export
bulk : (by : NonEmpty Name) -> Locking
bulk = LockingBulk

public export
sql : Language
sql = LanguageSql

public export
plpgsql : Language
plpgsql = LanguagePlpgsql

public export
immutable : Volatility
immutable = VolatilityImmutable

public export
stable : Volatility
stable = VolatilityStable

public export
volatile : Volatility
volatile = VolatilityVolatile

public export
hidden : Disclosure
hidden = Hidden

public export
disclosed : Disclosure
disclosed = Disclosed


||| A heading's attributes as the description states them, at least one (`what` names the heading for the refusal).
export
headingDescs : DeclPath -> (what : EmptySubject) -> {as : List Attr} -> TypeSpecs as -> Outcome (NonEmpty AttributeDesc)
headingDescs at what types =
  andThen (attributeDescs at types) (\ds => case ds of
    [] => refuseAt at (NothingGiven what)
    (d :: rest) => Done (MkNonEmpty d rest))

||| `constant FeaturedH [refined StandardId] (\r => [col r "standard"]) [[ofText StandardId "CCSS.MATH.1"]]`: its
||| tuples, ground facts (`g.constant`).
public export
constant :
  (h : RelHeading) -> TypeSpecs (headingAttributes h) -> KeyOf h (k :: ks) -> {auto 0 _ : Distinct (k :: ks)} ->
  List (Tuple (headingAttributes h)) -> Relation Derived h
constant h types key tuples =
  let at = relationPath h in
  MkRelationDecl (Done types) [] (colsNames (key TupleRow))
    (MkDecl at
      (lift2 (\n, (hd, body) => NodeRelation (MkRelation n (DefinitionDerived (DerivedKeyDeclared (colsNamesNE (key TupleRow))) hd body [])))
        (nameOf at BearsRelation (name (headingRelation h))) (valuesOf at types tuples))
      (typesUsed (specsTypes types ++ concatMap tupleTypes tuples)))

||| What a function returns, as its type states it: a scalar of one type, or tuples of a heading.
public export
data FnShape = OneOf Ty | TuplesOf RelHeading

||| The field types of what a function returns.
public export
data FnTyped : FnShape -> Type where
  ScalarResult : FieldType t -> FnTyped (OneOf t)
  TuplesResult : TypeSpecs (headingAttributes h) -> FnTyped (TuplesOf h)

||| A function the author writes in SQL or PL/pgSQL, its arguments heading `args`, returning `r` (`g.fn`,
||| `g.relationFn`): a member of layer `sn`.
public export
record Fn (0 q : QualName) (0 args : RelHeading) (0 r : FnShape) where
  constructor MkFnDecl
  fnName : Outcome Name
  ||| Its parameters' names, in its heading's order.
  fnParams : Outcome (List Name)
  fnTyped : FnTyped r
  fnDecl : Declared

fnOf :
  {q : QualName} -> {argsH : RelHeading} -> TypeSpecs (headingAttributes argsH) -> FnTyped r ->
  (DeclPath -> Outcome FnReturnsDesc) -> List TypeDecl -> Language -> Volatility -> String -> Fn q argsH r
fnOf argTypes typedR returns retTypes lang vol body =
  let at = pathOf DeclFunction q
      n = nameOf at BearsFunction (name q)
      params = attributeDescs at argTypes in
  MkFnDecl n (mapOutcome (map (\(Grizzle.Desc.Ast.MkAttribute pn _) => pn)) params) typedR
    (MkDecl at
      (lift3 (\nm, as, rt => NodeFunction (MkFn nm as rt lang vol body)) n params (returns at))
      (typesUsed (specsTypes argTypes ++ retTypes)))

||| `fn ScoreArgsH [int4] int4 sql immutable "select ..."`: a function returning one value (`g.fn`).
public export
fn :
  {q : QualName} -> (argsH : RelHeading) -> TypeSpecs (headingAttributes argsH) -> FieldType t ->
  Language -> Volatility -> (body : String) -> Fn q argsH (OneOf t)
fn argsH args ret lang vol body =
  fnOf args (ScalarResult ret) (\at => mapOutcome ReturnsScalar (typeDesc at ret)) (typeDecls ret) lang vol body

||| `relationFn TrigramsArgsH [Str.bytes 2000] TrigramH [Str.bytes 12] 1998 sql immutable "..."`: a
||| function returning tuples of `h`, at most `rows` (at least 1) per call (`g.relationFn`).
public export
relationFn :
  {q : QualName} -> (argsH : RelHeading) -> TypeSpecs (headingAttributes argsH) -> (h : RelHeading) ->
  TypeSpecs (headingAttributes h) -> (rows : Nat) -> Language -> Volatility -> (body : String) -> Fn q argsH (TuplesOf h)
relationFn argsH args h ret rows lang vol body =
  fnOf args (TuplesResult ret)
    (\at => lift2 ReturnsRelation (headingDescs at FunctionTuples ret) (positive at))
    (specsTypes ret) lang vol body
  where
    positive : DeclPath -> Outcome PositiveInt
    positive at = case mkPositiveInt (natToInteger rows) of
      IsPositiveInt p => Done p
      NotPositiveInt => refuseAt at (InvalidLiteral LiteralRowBound (NotPositive (natToInteger rows)))

namespace Args
  ||| A call's arguments: one term per parameter of the function, in its heading's order (`{ text: p.text }`).
  public export
  data Args : (0 ctx : Ctx) -> List Attr -> Type where
    Nil : Args ctx []
    (::) : Expr ctx t -> Args ctx as -> Args ctx (MkAttr nm t :: as)

export
argsBuilt : Args ctx as -> List Built
argsBuilt [] = []
argsBuilt (e :: rest) = built e :: argsBuilt rest

-- The terms paired with the parameters' names: both follow the function's heading, so their lengths agree.
pairArgs : List Name -> List ExprDesc -> List ArgumentDesc
pairArgs (n :: ns) (v :: vs) = MkArgument n v :: pairArgs ns vs
pairArgs _ _ = []

||| A call's arguments, described at `at` with the rule's sites.
export
argumentDescs : Fn sn ah r -> Args ctx (headingAttributes ah) -> DeclPath -> Sites -> Outcome (List ArgumentDesc)
argumentDescs f as at sites =
  lift2 pairArgs (fnParams f) (gatherAll (\b => build b at sites) (argsBuilt as))

||| A call of a function returning one value (`f.call({...})`), as a term.
export
call : Fn sn ah (OneOf t) -> Args ctx (headingAttributes ah) -> Expr ctx t
call f as =
  let bs = argsBuilt as in
  MkExpr (MkBuilt (\at, sites => lift2 ExprCall (fnName f) (argumentDescs f as at sites))
    (concatMap uses bs) IsTerm)

||| Where a claims record's facts come from: the verified token's payload (`g.fromToken`), one of its claims
||| (`g.fromTokenClaim(name)`), or the server's attestation (`g.attested`).
public export
data ClaimsSource : Type where
  FromToken : ClaimsSource
  FromTokenClaim : String -> ClaimsSource
  Attested : ClaimsSource

public export
fromToken : ClaimsSource
fromToken = FromToken

public export
fromTokenClaim : String -> ClaimsSource
fromTokenClaim = FromTokenClaim

public export
attested : ClaimsSource
attested = Attested

claimsSourceDesc : DeclPath -> ClaimsSource -> Outcome ClaimsSourceDesc
claimsSourceDesc _ FromToken = Done (SourceToken AtPayload)
claimsSourceDesc at (FromTokenClaim c) = mapOutcome (SourceToken . AtClaim) (nameOf at BearsTokenClaim c)
claimsSourceDesc _ Attested = Done SourceAttested

||| A claims record of layer `sn` and heading `ch`: the attributes a principal's verified token (or the server's
||| attestation) gives, one tuple.
public export
record Claims (0 sn : SchemaName) (0 ch : RelHeading) where
  constructor MkClaimsDecl
  claimsName : Outcome Name
  claimsDecl : Declared

||| `claims SessionH [refined UserId] fromToken` (`g.claims("Session", { sub: UserId }, g.fromToken)`), its name the
||| heading's.
public export
claims : {sn : SchemaName} -> (ch : RelHeading) -> TypeSpecs (headingAttributes ch) -> ClaimsSource -> Claims sn ch
claims ch types source =
  let s = name (headingRelation ch)
      at = pathOf DeclClaims (MkQualName sn s)
      n = nameOf at BearsClaimsDeclaration s in
  MkClaimsDecl n
    (MkDecl at
      (lift3 (\nm, as, src => NodeClaims (MkClaims nm as ClaimsProduct src)) n (headingDescs at ClaimsAttributes types)
        (claimsSourceDesc at source))
      (typesUsed (specsTypes types)))

||| The contexts a claim stands in: a rule, a change's guard, a policy.
public export
data ReadsClaims : Ctx -> Type where
  ClaimsInRule : {0 sc : Type} -> ReadsClaims (InRule sc ps)
  ClaimsInGuard : ReadsClaims (InGuard h ps)
  ClaimsInPolicy : ReadsClaims (InPolicy h)

export
claimLeaf : Claims sn ch -> Col ch n t -> Expr ctx t
claimLeaf c tok = MkExpr (fixed (mapOutcome (\cn => ExprClaim cn (colName tok)) (claimsName c)) [])

||| `claim Session (\c => col c "sub")`: an attribute of the caller's claims (`Session.claim.sub`), in a rule, a guard
||| or a policy.
export
claim : {auto 0 _ : ReadsClaims ctx} -> Claims sn ch -> (Row (InTuple ch) ch -> Col ch n t) -> Expr ctx t
claim c attr = claimLeaf c (attr TupleRow)

-- ---------------------------------------------------------------------------------------------------------------
-- Layers

||| A member a layer's statements list (a constraint, lock group, function or claims record): its declaration.
public export
interface Statement (0 sn : SchemaName) (0 a : Type) | a where
  statementDecl : a -> Declared

public export
Statement (schema q) (LockGroup q) where
  statementDecl = lockGroupDecl

public export
Statement (schema q) (Fn q ah r)  where
  statementDecl = fnDecl

public export
Statement sn (Claims sn ch) where
  statementDecl = claimsDecl

namespace Relations
  ||| A layer's relations, each of the layer (its heading's qualified name names it): `[Item, Alignment]`.
  public export
  data Relations : (0 sn : SchemaName) -> Type where
    Nil : Relations sn
    (::) : {0 h : RelHeading} -> Relation m h -> Relations (headingLayer h) -> Relations (headingLayer h)

namespace Statements
  ||| A layer's statements, each a member of the layer: `[alignedItem, trigrams, Session]`.
  public export
  data Statements : (0 sn : SchemaName) -> Type where
    Nil : Statements sn
    (::) : Statement sn a => a -> Statements sn -> Statements sn

relationDecls : Relations sn -> List Declared
relationDecls [] = []
relationDecls (r :: rest) = relationDecl r :: relationDecls rest

statementDecls : Statements sn -> List Declared
statementDecls [] = []
statementDecls (s :: rest) = statementDecl s :: statementDecls rest

mutual
  ||| A schema layer: its name, the layers below it, and its members' declarations, which a description places in
  ||| it.
  public export
  data Layer : (0 sn : SchemaName) -> Type where
    MkLayerDecl : (sn : SchemaName) -> (bases : List AnyLayer) -> (members : List Declared) -> Layer sn

  ||| A layer of any name: a base.
  public export
  data AnyLayer : Type where
    MkAnyLayer : Layer sn -> AnyLayer

export
layerSchema : Layer sn -> SchemaName
layerSchema (MkLayerDecl sn _ _) = sn

export
layerBases : Layer sn -> List AnyLayer
layerBases (MkLayerDecl _ bs _) = bs

export
layerMembers : Layer sn -> List Declared
layerMembers (MkLayerDecl _ _ ms) = ms

||| `Qti = schema [Item, Alignment] [alignedItem, Session]` (`g.schema("Qti", ...)`): a root layer, named by its type
||| (`Layer (MkSchemaName "Qti")`), its relations and statements.
public export
schema : {sn : SchemaName} -> Relations sn -> Statements sn -> Layer sn
schema rs ss = MkLayerDecl sn [] (relationDecls rs ++ statementDecls ss)

namespace Bases
  ||| A layer's bases: at least one layer, of any names (`[Content]`).
  public export
  data Bases : Type where
    Nil : Bases
    (::) : Layer sn -> Bases -> Bases

basesList : Bases -> List AnyLayer
basesList [] = []
basesList (l :: rest) = MkAnyLayer l :: basesList rest

||| Bases holding at least one layer.
public export
data NonEmptyBases : Bases -> Type where
  IsNonEmptyBases : NonEmptyBases (l :: more)

||| `Web = layer [Qti] [Session] []` (`g.layer("Web", ...)`): a layer over its bases (at least one), its rules reading its own
||| relations and every base's (`g.layer`).
public export
layer :
  {sn : SchemaName} -> (bases : Bases) -> {auto 0 _ : NonEmptyBases bases} -> Relations sn -> Statements sn -> Layer sn
layer bs rs ss = MkLayerDecl sn (basesList bs) (relationDecls rs ++ statementDecls ss)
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
