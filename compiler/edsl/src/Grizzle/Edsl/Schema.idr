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
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr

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
  (q : QualName) -> {as : List Attribute} -> Outcome (WriteModeDesc, LockGroupRefDesc) -> AttrSpecs h as ->
  (0 same : headingAttributes h = as) -> ColSet h names -> Outcome RelationDesc
baseRelation q wm (Spec sp rest) _ key {as = a :: _} =
  let at = MkDeclPath DeclRelation q in
  lift3 (\n, (w, g), bs => MkRelation n (colSetNames key) (DefinitionBase w g bs))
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
    (baseRelation q (Done (WriteInsertOnly, LockedWhole)) specs Refl key)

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
    (baseRelation q (mapOutcome (\n => (WriteMutable, LockedBy n)) (groupName g)) specs Refl key)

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
