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
import Grizzle.Types
import Grizzle.TypeSpelling
import public Grizzle.Roster
import public Grizzle.Schema.Names
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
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
  name : UserName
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
  name : UserName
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
data LayerRoot : {0 n : Nat} -> Vect n Named -> Type where
  MkLayerRoot : {0 n : Nat} -> {0 layers : Vect (S n) Named} -> (root : RootName)
             -> (0 same : root.userNameText = (Data.Vect.last layers).namedName.name) -> LayerRoot layers

export
bindRoot : {0 n : Nat} -> (layers : Vect n Named) -> Lookup (LayerRoot layers)
bindRoot [] = Missing
bindRoot (x :: xs) with (isUserName (Data.Vect.last (x :: xs)).namedName.name) proof valid
  bindRoot (x :: xs) | True = Found (MkLayerRoot (MkUserName _ valid) Refl)
  bindRoot (x :: xs) | False = Missing

export
boundName : LayerRoot layers -> RootName
boundName (MkLayerRoot root _) = root

||| The description value a declaration of each kind is.
public export
DescOf : SlotKind -> Type
DescOf KLayer = SchemaDesc
DescOf KRefinement = RefinementDesc
DescOf KEnum = EnumerationDesc
DescOf KSum = SumTypeDesc
DescOf KRelation = RelationDesc
DescOf KConstraint = ConstraintDesc
DescOf KLockGroup = LockGroupDesc
DescOf KFunction = FnDesc
DescOf KClaims = ClaimsDesc
DescOf KQuery = QueryDesc
DescOf KUpdate = UpdateProgramDesc
DescOf KPrincipal = PrincipalDesc
DescOf KLogin = LoginRoleDesc
DescOf KEndpoint = EndpointDesc
DescOf KFlow = FlowDesc
DescOf KPsqlLogin = PsqlLoginDesc
DescOf KWatch = WatchDesc
DescOf KPublication = PublicationDesc
DescOf KSnapshot = SnapshotDesc

||| A declaration's description value at its place in the description the check walked (Grizzle.Desc.Located), captured
||| once by the check's walk of the layers: a refusal of the declaration stands there, one of a member of it at that
||| member's step from there.
public export
record DeclPlace (k : SlotKind) where
  constructor MkDeclPlace
  desc : DescOf k
  at : At desc

||| Each slotted kind's declarations' places, each table as long as its kind's count.
public export
record KindPlaces (c : Counts) where
  constructor MkKindPlaces
  layers : Vect c.nLayers (DeclPlace KLayer)
  refinements : Vect c.nRefinements (DeclPlace KRefinement)
  enumerations : Vect c.nEnumerations (DeclPlace KEnum)
  sums : Vect c.nSums (DeclPlace KSum)
  relations : Vect c.nRelations (DeclPlace KRelation)
  constraints : Vect c.nConstraints (DeclPlace KConstraint)
  lockGroups : Vect c.nLockGroups (DeclPlace KLockGroup)
  functions : Vect c.nFunctions (DeclPlace KFunction)
  claims : Vect c.nClaims (DeclPlace KClaims)
  queries : Vect c.nQueries (DeclPlace KQuery)
  updates : Vect c.nUpdates (DeclPlace KUpdate)
  principals : Vect c.nPrincipals (DeclPlace KPrincipal)
  logins : Vect c.nLogins (DeclPlace KLogin)
  endpoints : Vect c.nEndpoints (DeclPlace KEndpoint)
  flows : Vect c.nFlows (DeclPlace KFlow)
  psqlLogins : Vect c.nPsqlLogins (DeclPlace KPsqlLogin)
  watches : Vect c.nWatches (DeclPlace KWatch)
  publications : Vect c.nPublications (DeclPlace KPublication)
  snapshots : Vect c.nSnapshots (DeclPlace KSnapshot)

||| A kind's places.
public export
kindPlaces : KindPlaces c -> (k : SlotKind) -> Vect (countOf c k) (DeclPlace k)
kindPlaces t KLayer = t.layers
kindPlaces t KRefinement = t.refinements
kindPlaces t KEnum = t.enumerations
kindPlaces t KSum = t.sums
kindPlaces t KRelation = t.relations
kindPlaces t KConstraint = t.constraints
kindPlaces t KLockGroup = t.lockGroups
kindPlaces t KFunction = t.functions
kindPlaces t KClaims = t.claims
kindPlaces t KQuery = t.queries
kindPlaces t KUpdate = t.updates
kindPlaces t KPrincipal = t.principals
kindPlaces t KLogin = t.logins
kindPlaces t KEndpoint = t.endpoints
kindPlaces t KFlow = t.flows
kindPlaces t KPsqlLogin = t.psqlLogins
kindPlaces t KWatch = t.watches
kindPlaces t KPublication = t.publications
kindPlaces t KSnapshot = t.snapshots

||| Every signature but the relations': decided first (passes 0 and 1a), the base every later entry is typed over.
public export
record EnvBase where
  constructor MkEnvBase
  roster : Roster
  names : KindTables roster.counts Named
  top : LayerRoot names.layers
  ||| Each declaration's description value at its place, captured once by the check's walk of the layers.
  places : KindPlaces roster.counts
  labels : PerVect (\m => Vect (S m.labelsLess) String) roster.enums
  refinements : Vect roster.counts.nRefinements (RefinementSig roster)
  functions : Vect roster.counts.nFunctions (FunctionSig roster)
  claims : Vect roster.counts.nClaims (ClaimsEntry roster)
  sums : PerVect (\k => Vect (S k) (SumArm roster)) roster.sumArmsLess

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

||| Every relation's signature, once every one is known.
public export
knownSigs : (rs : Vect n (RelStatus r)) -> (0 known : allKnown rs = True) -> Vect n (RelSig r)
knownSigs [] _ = []
knownSigs (RelKnown s :: rs) k = s :: knownSigs rs k
knownSigs (RelPending :: _) Refl impossible

||| The env, once every relation's signature is known: its base is the partial env's own.
public export
seal : (p : PartialEnv) -> (0 known : allKnown p.relations = True) -> SchemaEnv
seal p k = MkSchemaEnv p.base (knownSigs p.relations k)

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
declarations e k = toList (map MkDecl (slotsOfKind (rosterOf e) k))

||| A declaration's identity: its qualified name and where it was written.
public export
named : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> Named
named e (MkDecl (MkSlot i)) = index i (kindTable e.base.names k)

||| A declaration's qualified name: the print and refusal boundary only.
public export
declName : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> QualName
declName e d = (named e d).namedName

||| Where a declaration stands in the description the check walked: its description value at its place.
export
declPlace : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> DeclPlace k
declPlace e (MkDecl (MkSlot i)) = index i (kindPlaces e.base.places k)

||| Where a declaration was written, as a path: for the packages that still refuse at paths (plan, analysis, ddl,
||| lower, compile) until they carry places.
export
declAt : (e : SchemaEnv) -> {k : SlotKind} -> Decl e k -> JsonPath
declAt e d = placedPath (placed (declPlace e d).at)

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
relSig e (MkDecl (MkSlot i)) = index i e.relations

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
refinementSig e (MkDecl (MkSlot i)) = index i e.base.refinements

||| A function's signature.
export
fnSig : (e : SchemaEnv) -> Decl e KFunction -> FunctionSig (rosterOf e)
fnSig e (MkDecl (MkSlot i)) = index i e.base.functions

||| A claims declaration's signature: its fields and their origin.
export
claimsSig : (e : SchemaEnv) -> Decl e KClaims -> ClaimsEntry (rosterOf e)
claimsSig e (MkDecl (MkSlot i)) = index i e.base.claims

||| An enumeration's order.
export
enumOrder : (e : SchemaEnv) -> Decl e KEnum -> OrderState
enumOrder e d = enumOrderOf (rosterOf e) d.declSlot

||| An enumeration's labels, in their declared order.
export
enumLabels : (e : SchemaEnv) -> Decl e KEnum -> NonEmpty String
enumLabels e (MkDecl (MkSlot i)) = case perAt e.base.labels i of
  (l :: ls) => MkNonEmpty l (toList ls)

||| A sum's arms in their declared order, each its tag and its fields' scalar types.
export
sumArms : (e : SchemaEnv) -> Decl e KSum -> NonEmpty (String, List (String, ScalarTy (rosterOf e)))
sumArms e (MkDecl (MkSlot i)) = case perAt e.base.sums i of
  (a :: as) => neMap (\x => (x.tag, x.fields)) (MkNonEmpty a (toList as))

||| The env's roster with every declaration's name.
public export
rosterNames : SchemaEnv -> RosterNames
rosterNames e = MkRosterNames e.base.roster e.base.names

||| A type's spelling at the print and refusal boundary.
public export
spellTy : (e : SchemaEnv) -> ScalarTy (rosterOf e) -> TypeSpelling
spellTy e = spellIn (spellerOf (rosterNames e))
