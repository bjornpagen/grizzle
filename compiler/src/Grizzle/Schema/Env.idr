||| The checked schema's second stratum: the roster and every signature the check decides before any body is typed
||| (each declaration's name and where it was written, each enumeration's labels, each refinement's base and equality,
||| each function's and claims declaration's signature, each sum's arms, each relation's heading, stored sub-heading
||| and equality keys). First-order data over the roster's counts: a slot of kind `k` indexes each table of `k`.
|||
||| Built in two steps and no knot. Everything but the relations is the `EnvBase`, decided first; a relation's
||| signature is decided over it, a derived relation's after the relations it reads, so the check holds a `PartialEnv`
||| (each relation `RelKnown` or still `RelPending`) and `seal`s it once every relation is known. A sealed env's base is
||| its partial env's own (`(seal p k).base` is `p.base` by reduction), so every entry typed over the base before the
||| seal is typed over the sealed env too.
|||
||| Imports nothing of Grizzle.Sql.*: the env sits below SQL, and a byte fact that needs a checked pattern (a text's
||| patterns) is the checked schema's (Check.Catalogue), never the env's.
module Grizzle.Schema.Env

import Data.Fin
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.TypeSpelling
import public Grizzle.Roster
import public Grizzle.Schema.Names
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Logical.Claim

%default total


||| One entry per element of a vector of metas, each typed by its own meta (an enumeration's labels by its label count,
||| a sum's arms by its arm count).
public export
data PerVect : {0 a : Type} -> {0 n : Nat} -> (a -> Type) -> Vect n a -> Type where
  PNil : {0 f : a -> Type} -> PerVect f []
  PCons : {0 f : a -> Type} -> {0 x : a} -> {0 m : Nat} -> {0 xs : Vect m a} -> f x -> PerVect f xs -> PerVect f (x :: xs)

||| The entry of an element.
public export
perAt : {0 a : Type} -> {0 f : a -> Type} -> {0 n : Nat} -> {0 xs : Vect n a} -> PerVect f xs -> (i : Fin n) -> f (index i xs)
perAt (PCons y _) FZ = y
perAt (PCons _ ys) (FS i) = perAt ys i

------------------------------------------------------------------------------------------------------------------------
-- Signatures
------------------------------------------------------------------------------------------------------------------------

||| What bounds a column's value in UTF-8 bytes (a text's, or a byte string's): at most n bytes, or no bound.
public export
data ByteBound = NoByteBound | AtMostBytes Nat

||| Whether a type's `=` is value identity (its btree equality keeps every value apart), or not (a float's, whose `=`
||| holds -0 equal to 0).
public export
data EqualityKind = EqualityIsIdentity | EqualityNotIdentity

||| A refinement's signature: its base, whether its `=` is value identity, and its base's byte bound. Its predicate is
||| typed against the env and held by the checked schema.
public export
record RefinementSig (0 r : Roster) where
  constructor MkRefinementSig
  baseTy : ScalarTy r
  equality : EqualityKind
  bytes : ByteBound

||| A declared function's result: a scalar, or rows of a heading.
public export
data FnReturns : (0 r : Roster) -> Type where
  ReturnsScalarTy : ScalarTy r -> FnReturns r
  ReturnsRows : Heading r -> FnReturns r

||| A declared function's signature, as the checker typed it: its arguments in their declared order, and its result.
public export
record FunctionSig (0 r : Roster) where
  constructor MkFunctionSig
  args : List (String, ScalarTy r)
  returns : FnReturns r

||| A claims field as the check decided it: its checked name, its declared type, and the type it compares by (a
||| refinement type's base, any other type itself).
public export
record ClaimFieldEntry (0 r : Roster) where
  constructor MkClaimFieldEntry
  name : IdentName
  type : ScalarTy r
  base : ScalarTy r
  ||| Where it stands among the declaration's arms (every arm's, or some only).
  presence : ClaimPresence

||| A claims declaration as the check decided it: its checked name, its fields, each by its checked name with its type,
||| no name twice, in their declared order, and who states them (a token's payload or one of its claims, or the
||| server's attestation).
public export
record ClaimsEntry (0 r : Roster) where
  constructor MkClaimsEntry
  name : IdentName
  fields : NonEmpty (ClaimFieldEntry r)
  ||| A product, or its arms in decode order.
  arms : ClaimsArms
  origin : ClaimOrigin

||| A sum's arm: its tag and its fields, each by name with its type, in their declared order.
public export
record SumArm (0 r : Roster) where
  constructor MkSumArm
  tag : String
  fields : List (String, ScalarTy r)

||| A relation's signature: its heading (every attribute it holds), its stored sub-heading (the attributes that are not
||| computed), and its equality keys, each a non-empty list of heading positions, the primary key first.
public export
record RelSig (0 r : Roster) where
  constructor MkRelSig
  heading : Heading r
  stored : Heading r
  keys : NonEmpty (NonEmpty (Fin (length heading.attributes)))

------------------------------------------------------------------------------------------------------------------------
-- The env
------------------------------------------------------------------------------------------------------------------------

||| The last layer names the installation. Keep its checked spelling so each use takes constant time.
export
data LayerRoot : {0 n : Nat} -> Vect n (Named KLayer) -> Type where
  MkLayerRoot : {0 n : Nat} -> {0 layers : Vect (S n) (Named KLayer)} -> (root : RootName)
             -> (0 same : root.identNameText = (Data.Vect.last layers).namedName.name.userNameText) -> LayerRoot layers

export
bindRoot : {0 n : Nat} -> (layers : Vect n (Named KLayer)) -> Lookup (LayerRoot layers)
bindRoot [] = Missing
bindRoot (x :: xs) = Found (MkLayerRoot (namedIdent Refl (Data.Vect.last (x :: xs))) Refl)

export
boundName : LayerRoot layers -> RootName
boundName (MkLayerRoot root _) = root

||| Every slot of each kind, precomputed once per `EnvBase` so `declarations` avoids rebuilding `allFinsLinear` per call.
export
record KindSlotLists (0 r : Roster) where
  constructor MkKindSlotLists
  slotLayers : List (Slot r KLayer)
  slotRefinements : List (Slot r KRefinement)
  slotEnumerations : List (Slot r KEnum)
  slotSums : List (Slot r KSum)
  slotRelations : List (Slot r KRelation)
  slotConstraints : List (Slot r KConstraint)
  slotLockGroups : List (Slot r KLockGroup)
  slotFunctions : List (Slot r KFunction)
  slotClaims : List (Slot r KClaims)
  slotQueries : List (Slot r KQuery)
  slotUpdates : List (Slot r KUpdate)
  slotPrincipals : List (Slot r KPrincipal)
  slotLogins : List (Slot r KLogin)
  slotEndpoints : List (Slot r KEndpoint)
  slotFlows : List (Slot r KFlow)
  slotPsqlLogins : List (Slot r KPsqlLogin)
  slotWatches : List (Slot r KWatch)
  slotPublications : List (Slot r KPublication)
  slotSnapshots : List (Slot r KSnapshot)

kindSlotListsOf : (r : Roster) -> KindSlotLists r
kindSlotListsOf r =
  MkKindSlotLists (toList (slotsOfKind r KLayer)) (toList (slotsOfKind r KRefinement)) (toList (slotsOfKind r KEnum))
    (toList (slotsOfKind r KSum)) (toList (slotsOfKind r KRelation)) (toList (slotsOfKind r KConstraint))
    (toList (slotsOfKind r KLockGroup)) (toList (slotsOfKind r KFunction)) (toList (slotsOfKind r KClaims))
    (toList (slotsOfKind r KQuery)) (toList (slotsOfKind r KUpdate)) (toList (slotsOfKind r KPrincipal))
    (toList (slotsOfKind r KLogin)) (toList (slotsOfKind r KEndpoint)) (toList (slotsOfKind r KFlow))
    (toList (slotsOfKind r KPsqlLogin)) (toList (slotsOfKind r KWatch)) (toList (slotsOfKind r KPublication))
    (toList (slotsOfKind r KSnapshot))

kindSlotList : KindSlotLists r -> (k : SlotKind) -> List (Slot r k)
kindSlotList s KLayer = s.slotLayers
kindSlotList s KRefinement = s.slotRefinements
kindSlotList s KEnum = s.slotEnumerations
kindSlotList s KSum = s.slotSums
kindSlotList s KRelation = s.slotRelations
kindSlotList s KConstraint = s.slotConstraints
kindSlotList s KLockGroup = s.slotLockGroups
kindSlotList s KFunction = s.slotFunctions
kindSlotList s KClaims = s.slotClaims
kindSlotList s KQuery = s.slotQueries
kindSlotList s KUpdate = s.slotUpdates
kindSlotList s KPrincipal = s.slotPrincipals
kindSlotList s KLogin = s.slotLogins
kindSlotList s KEndpoint = s.slotEndpoints
kindSlotList s KFlow = s.slotFlows
kindSlotList s KPsqlLogin = s.slotPsqlLogins
kindSlotList s KWatch = s.slotWatches
kindSlotList s KPublication = s.slotPublications
kindSlotList s KSnapshot = s.slotSnapshots

||| Every signature but the relations': decided first (passes 0 and 1a), the base every later entry is typed over.
public export
record EnvBase where
  constructor MkEnvBase
  roster : Roster
  names : KindTables roster.counts Named
  top : LayerRoot names.layers
  layerPgSchemas : Vect roster.counts.nLayers IdentName
  labels : PerVect (\m => Vect m.labelCount Name) roster.enums
  refinements : Vect roster.counts.nRefinements (RefinementSig roster)
  functions : Vect roster.counts.nFunctions (FunctionSig roster)
  claims : Vect roster.counts.nClaims (ClaimsEntry roster)
  sums : PerVect (\k => Vect (S k) (SumArm roster)) roster.sumArmsLess
  fastNames : FastKindTables names
  fastLayerPgSchemas : FastTable layerPgSchemas
  pgSchemaByLayer : TotalMap SchemaName IdentName
  fastRefinements : FastTable refinements
  fastFunctions : FastTable functions
  fastClaims : FastTable claims
  fastEnums : FastTable roster.enums
  fastRefOrder : FastTable roster.refinementOrder
  slotLists : KindSlotLists roster

pgSchemaMapOf : Vect n (Named KLayer) -> Vect n IdentName -> TotalMap SchemaName IdentName
pgSchemaMapOf [] [] = emptyMap
pgSchemaMapOf (nm :: nms) (pg :: pgs) = insertMap nm.namedName.schema pg (pgSchemaMapOf nms pgs)

||| Construct an `EnvBase` with precomputed O(log n) lookup tables and slot lists.
public export
mkEnvBase : (roster : Roster) -> (names : KindTables roster.counts Named) -> LayerRoot names.layers
         -> (layerPgSchemas : Vect roster.counts.nLayers IdentName)
         -> PerVect (\m => Vect m.labelCount Name) roster.enums
         -> (refinements : Vect roster.counts.nRefinements (RefinementSig roster))
         -> (functions : Vect roster.counts.nFunctions (FunctionSig roster))
         -> (claims : Vect roster.counts.nClaims (ClaimsEntry roster))
         -> PerVect (\k => Vect (S k) (SumArm roster)) roster.sumArmsLess
         -> EnvBase
mkEnvBase ro nms top pgs lbls refs fns clms sms =
  MkEnvBase ro nms top pgs lbls refs fns clms sms
    (fastKindTables nms) (fastTable pgs) (pgSchemaMapOf nms.layers pgs)
    (fastTable refs) (fastTable fns) (fastTable clms)
    (fastTable ro.enums) (fastTable ro.refinementOrder) (kindSlotListsOf ro)

||| A relation's signature while the env is built: known, or pending (a derived relation whose heading is decided
||| after the relations it reads).
public export
data RelStatus : (0 r : Roster) -> Type where
  RelKnown : RelSig r -> RelStatus r
  RelPending : RelStatus r

||| Whether every relation's signature is known.
public export
allKnown : Vect n (RelStatus r) -> Bool
allKnown [] = True
allKnown (RelKnown _ :: rs) = allKnown rs
allKnown (RelPending :: _) = False

||| The env while relations' signatures are decided: its base, and each relation known or pending.
public export
record PartialEnv where
  constructor MkPartialEnv
  base : EnvBase
  relations : Vect base.roster.counts.nRelations (RelStatus base.roster)

||| The checked schema's signatures: its base and every relation's signature.
public export
record SchemaEnv where
  constructor MkSchemaEnv
  base : EnvBase
  relations : Vect base.roster.counts.nRelations (RelSig base.roster)
  fastRelations : FastTable relations

||| Every relation's signature, once every one is known.
public export
knownSigs : (rs : Vect n (RelStatus r)) -> (0 known : allKnown rs = True) -> Vect n (RelSig r)
knownSigs [] _ = []
knownSigs (RelKnown s :: rs) k = s :: knownSigs rs k
knownSigs (RelPending :: _) Refl impossible

||| The env, once every relation's signature is known: its base is the partial env's own.
public export
seal : (p : PartialEnv) -> (0 known : allKnown p.relations = True) -> SchemaEnv
seal p k = let sigs = knownSigs p.relations k in MkSchemaEnv p.base sigs (fastTable sigs)

||| The env's roster.
public export
rosterOf : SchemaEnv -> Roster
rosterOf e = e.base.roster

------------------------------------------------------------------------------------------------------------------------
-- Declarations: bounded indices into the env
------------------------------------------------------------------------------------------------------------------------

||| A declaration of kind `k` of the env `e`: a slot of `e`'s roster, the env erased. Its kind's tables are indexed by
||| it; a declaration of another env or another kind is another type.
public export
record Decl (0 e : SchemaEnv) (0 k : SlotKind) where
  constructor MkDecl
  declSlot : Slot (rosterOf e) k

export
DecEq (Decl e k) where
  decEq (MkDecl a) (MkDecl b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)

export
Eq (Decl e k) where
  a == b = a.declSlot == b.declSlot

export
Ord (Decl e k) where
  compare a b = compare a.declSlot b.declSlot

||| One declaration of a kind is another exactly where they are one slot.
export
decEqDecl : (a, b : Decl e k) -> Dec (a = b)
decEqDecl = decEq

||| How many declarations of a kind the env holds: its roster's count, O(1), never the length of a list of them.
export
declarationCount : (e : SchemaEnv) -> (k : SlotKind) -> Nat
declarationCount e k = countOf (rosterOf e).counts k

||| Every declaration of a kind, in declaration order.
export
declarations : (e : SchemaEnv) -> (k : SlotKind) -> List (Decl e k)
declarations e k = map MkDecl (kindSlotList e.base.slotLists k)

||| A declaration's identity: its qualified name and where it was written.
public export
named : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> Named k
named e (MkDecl (MkSlot i)) = ftAt (fastKindTable e.base.fastNames k) i

||| A declaration's qualified name: the print and refusal boundary only.
public export
declName : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> QualName
declName e d = (named e d).namedName

||| An identifier kind's declaration name, as the identifier PostgreSQL holds (a query's or an update program's, of no
||| byte bound, is none: `held` does not hold for its kind).
public export
declIdent : (e : SchemaEnv) -> {k : SlotKind} -> {auto 0 held : identKind k = True} -> Decl e k -> IdentName
declIdent e d = namedIdent held (named e d)

||| The physical PostgreSQL schema identifier for a layer declaration (its declared `pgSchema` when overridden, else
||| the layer's own identifier).
public export
pgSchemaOf : (e : SchemaEnv) -> Decl e KLayer -> IdentName
pgSchemaOf e (MkDecl (MkSlot i)) = ftAt e.base.fastLayerPgSchemas i

||| The physical PostgreSQL schema identifier for a logical `SchemaName` in `e` (O(log n) lookup, falling back to
||| parsing `sc.schemaText` if absent).
public export
pgSchemaFor : (e : SchemaEnv) -> SchemaName -> Lookup IdentName
pgSchemaFor e sc = case lookupMap sc e.base.pgSchemaByLayer of
  Found u => Found u
  Missing => case identName sc.schemaText of
    IsIdentName u => Found u
    NotIdentName _ => Missing

||| Where a declaration was written.
export
declAt : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> JsonPath
declAt e d = (named e d).namedAt

||| A declaration's path (its kind and qualified name).
export
declPath : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> DeclPath
declPath e d = MkDeclPath (slotDeclKind k) (declName e d)

||| The installation's root.
export
schemaRoot : SchemaEnv -> RootName
schemaRoot e = boundName e.base.top

||| A relation's signature.
public export
relSig : (e : SchemaEnv) -> Decl e KRelation -> RelSig (rosterOf e)
relSig e (MkDecl (MkSlot i)) = ftAt e.fastRelations i

||| A relation's heading: its attributes by name and type, in heading order.
public export
heading : (e : SchemaEnv) -> Decl e KRelation -> Heading (rosterOf e)
heading e r = (relSig e r).heading

||| A relation's stored sub-heading: the attributes that are not computed.
public export
storedHeading : (e : SchemaEnv) -> Decl e KRelation -> Heading (rosterOf e)
storedHeading e r = (relSig e r).stored

||| A relation's equality keys as heading positions, the primary key first.
public export
equalityKeys : (e : SchemaEnv) -> (r : Decl e KRelation) -> NonEmpty (NonEmpty (Fin (length (heading e r).attributes)))
equalityKeys e r = (relSig e r).keys

||| A refinement's signature.
export
refinementSig : (e : SchemaEnv) -> Decl e KRefinement -> RefinementSig (rosterOf e)
refinementSig e (MkDecl (MkSlot i)) = ftAt e.base.fastRefinements i

||| A function's signature.
export
fnSig : (e : SchemaEnv) -> Decl e KFunction -> FunctionSig (rosterOf e)
fnSig e (MkDecl (MkSlot i)) = ftAt e.base.fastFunctions i

||| A claims declaration's signature: its fields and their origin.
export
claimsSig : (e : SchemaEnv) -> Decl e KClaims -> ClaimsEntry (rosterOf e)
claimsSig e (MkDecl (MkSlot i)) = ftAt e.base.fastClaims i

||| An enumeration's order.
export
enumOrder : (e : SchemaEnv) -> Decl e KEnum -> OrderState
enumOrder e d = (ftAt e.base.fastEnums d.declSlot.slotIx).order

||| An enumeration's labels, in their declared order.
export
enumLabels : (e : SchemaEnv) -> Decl e KEnum -> List Name
enumLabels e (MkDecl (MkSlot i)) = toList (perAt e.base.labels i)

||| A sum's arms in their declared order, each its tag and its fields' scalar types.
export
sumArms : (e : SchemaEnv) -> Decl e KSum -> NonEmpty (String, List (String, ScalarTy (rosterOf e)))
sumArms e (MkDecl (MkSlot i)) = case perAt e.base.sums i of
  (a :: as) => neMap (\x => (x.tag, x.fields)) (MkNonEmpty a (toList as))

||| The env's roster with every declaration's name.
public export
rosterNames : SchemaEnv -> RosterNames
rosterNames e = MkRosterNames e.base.roster e.base.names e.base.fastNames e.base.fastEnums e.base.fastRefOrder

||| A type's spelling at the print and refusal boundary.
public export
spellTy : (e : SchemaEnv) -> ScalarTy (rosterOf e) -> TypeSpelling
spellTy e = spellIn (spellerOf (rosterNames e))
