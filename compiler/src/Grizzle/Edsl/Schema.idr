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
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr

%language ElabReflection
%hide Language.Reflection.TT.Name
%hide Language.Reflection.TT.UserName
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
      s = (name q).userNameText in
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
      s = (name q).userNameText in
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
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/src/Grizzle/Edsl/Schema.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Edsl/Schema.idr
      s = name q
      values = gatherAll (nameOf at BearsEnumeratedValue) vs
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:compiler/src/Grizzle/Edsl/Schema.idr
=======
=======
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/edsl/src/Grizzle/Edsl/Schema.idr
      s = (name q).userNameText
      values = case vs of
                 [] => refuseAt at (NothingGiven (EnumeratedValues q))
                 (v :: rest) => gatherNE (nameOf at BearsEnumeratedValue) (MkNonEmpty v rest)
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/edsl/src/Grizzle/Edsl/Schema.idr
=======
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/edsl/src/Grizzle/Edsl/Schema.idr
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
      s = (name q).userNameText
      built = case arms of
                [] => refuseAt at (NothingGiven (SumArms q))
                (a :: rest) => gatherNE (armDesc at) (MkNonEmpty a rest) in
  MkSumTypeDecl
    (MkTypeDecl q DeclSum
      (lift3 (\(n, t), as, _ => NodeSum (MkSumType n t as)) (lift2 (\n, t => (n, t)) (nameOf at BearsSumType s) (nameOf at BearsEnumeratedType (name tq).userNameText)) built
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
relationName r = nameOf (declAt (relationDecl r)) BearsRelation (name (relationQual r)).userNameText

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
        (nameOf at BearsRelation (name q).userNameText) wm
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
      n = nameOf at BearsLockGroup (name q).userNameText in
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
        (nameOf at BearsRelation (name (headingRelation h)).userNameText) (valuesOf at types tuples))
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
  (DeclPath -> Outcome FnReturnsDesc) -> List TypeDecl -> Language -> Volatility -> PgText -> Fn q argsH r
fnOf argTypes typedR returns retTypes lang vol body =
  let at = pathOf DeclFunction q
      n = nameOf at BearsFunction (name q).userNameText
      params = attributeDescs at argTypes in
  MkFnDecl n (mapOutcome (map (\(Grizzle.Desc.Ast.MkAttribute pn _) => pn)) params) typedR
    (MkDecl at
      (lift3 (\nm, as, rt => NodeFunction (MkFn nm as rt lang vol body)) n params (returns at))
      (typesUsed (specsTypes argTypes ++ retTypes)))

||| `fn ScoreArgsH [int4] int4 sql immutable "select ..."`: a function returning one value (`g.fn`).
public export
fn :
  {q : QualName} -> (argsH : RelHeading) -> TypeSpecs (headingAttributes argsH) -> FieldType t ->
  Language -> Volatility -> (body : String) -> {auto 0 bodyOk : hasNul body = False} -> Fn q argsH (OneOf t)
fn argsH args ret lang vol body =
  fnOf args (ScalarResult ret) (\at => mapOutcome ReturnsScalar (typeDesc at ret)) (typeDecls ret) lang vol (pgText body)

||| `relationFn TrigramsArgsH [Str.bytes 2000] TrigramH [Str.bytes 12] 1998 sql immutable "..."`: a
||| function returning tuples of `h`, at most `rows` (at least 1) per call (`g.relationFn`).
public export
relationFn :
  {q : QualName} -> (argsH : RelHeading) -> TypeSpecs (headingAttributes argsH) -> (h : RelHeading) ->
  TypeSpecs (headingAttributes h) -> (rows : Nat) -> Language -> Volatility -> (body : String) -> {auto 0 bodyOk : hasNul body = False}
  -> Fn q argsH (TuplesOf h)
relationFn argsH args h ret rows lang vol body =
  fnOf args (TuplesResult ret)
    (\at => lift2 ReturnsRelation (headingDescs at FunctionTuples ret) (positive at))
    (specsTypes ret) lang vol (pgText body)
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
      n = nameOf at BearsClaimsDeclaration s.userNameText in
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
    MkLayerDecl : (sn : SchemaName) -> (named : UserName) -> (bases : List AnyLayer) -> (members : List Declared) -> Layer sn

  ||| A layer of any name: a base.
  public export
  data AnyLayer : Type where
    MkAnyLayer : Layer sn -> AnyLayer

export
layerSchema : Layer sn -> SchemaName
layerSchema (MkLayerDecl sn _ _ _) = sn

||| A layer's name as an author's name (its schema's text, held to the naming rule where the layer is written).
export
layerName : Layer sn -> UserName
layerName (MkLayerDecl _ n _ _) = n

export
layerBases : Layer sn -> List AnyLayer
layerBases (MkLayerDecl _ _ bs _) = bs

export
layerMembers : Layer sn -> List Declared
layerMembers (MkLayerDecl _ _ _ ms) = ms

||| `Qti = schema [Item, Alignment] [alignedItem, Session]` (`g.schema("Qti", ...)`): a root layer, named by its type
||| (`Layer (MkSchemaName "Qti")`), its relations and statements.
public export
schema : {sn : SchemaName} -> {auto 0 named : followsNameRule (nameRule (schemaText sn)) = True} -> Relations sn -> Statements sn -> Layer sn
schema rs ss = MkLayerDecl sn (MkUserName (schemaText sn) named) [] (relationDecls rs ++ statementDecls ss)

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
  {sn : SchemaName} -> {auto 0 named : followsNameRule (nameRule (schemaText sn)) = True} -> (bases : Bases) -> {auto 0 _ : NonEmptyBases bases}
  -> Relations sn -> Statements sn -> Layer sn
layer bs rs ss = MkLayerDecl sn (MkUserName (schemaText sn) named) (basesList bs) (relationDecls rs ++ statementDecls ss)
