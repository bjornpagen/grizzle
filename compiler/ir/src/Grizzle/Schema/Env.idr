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
import public Grizzle.Roster
import Grizzle.Name
import Grizzle.Logical.Claim

%default total

------------------------------------------------------------------------------------------------------------------------
-- Per-kind and per-element tables
------------------------------------------------------------------------------------------------------------------------

||| One table per slotted kind, each as long as its kind's count: first-order, read by `kindTable`.
public export
record KindTables (c : Counts) (a : Type) where
  constructor MkKindTables
  layers : Vect c.nLayers a
  refinements : Vect c.nRefinements a
  enumerations : Vect c.nEnumerations a
  sums : Vect c.nSums a
  relations : Vect c.nRelations a
  constraints : Vect c.nConstraints a
  lockGroups : Vect c.nLockGroups a
  functions : Vect c.nFunctions a
  claims : Vect c.nClaims a
  queries : Vect c.nQueries a
  updates : Vect c.nUpdates a
  principals : Vect c.nPrincipals a
  logins : Vect c.nLogins a
  endpoints : Vect c.nEndpoints a
  flows : Vect c.nFlows a
  psqlLogins : Vect c.nPsqlLogins a
  watches : Vect c.nWatches a
  publications : Vect c.nPublications a
  snapshots : Vect c.nSnapshots a

||| A kind's table.
public export
kindTable : KindTables c a -> (k : SlotKind) -> Vect (countOf c k) a
kindTable t KLayer = t.layers
kindTable t KRefinement = t.refinements
kindTable t KEnum = t.enumerations
kindTable t KSum = t.sums
kindTable t KRelation = t.relations
kindTable t KConstraint = t.constraints
kindTable t KLockGroup = t.lockGroups
kindTable t KFunction = t.functions
kindTable t KClaims = t.claims
kindTable t KQuery = t.queries
kindTable t KUpdate = t.updates
kindTable t KPrincipal = t.principals
kindTable t KLogin = t.logins
kindTable t KEndpoint = t.endpoints
kindTable t KFlow = t.flows
kindTable t KPsqlLogin = t.psqlLogins
kindTable t KWatch = t.watches
kindTable t KPublication = t.publications
kindTable t KSnapshot = t.snapshots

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

||| A declaration's identity: its qualified name and where it was written (the print and refusal boundary).
public export
record Named where
  constructor MkNamed
  namedName : QualName
  namedAt : JsonPath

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
record RefinementSig where
  constructor MkRefinementSig
  baseTy : ScalarTy
  equality : EqualityKind
  bytes : ByteBound

||| A declared function's result: a scalar, or rows of a heading.
public export
data FnReturns = ReturnsScalarTy ScalarTy | ReturnsRows Heading

||| A declared function's signature, as the checker typed it: its arguments in their declared order, and its result.
public export
record FunctionSig where
  constructor MkFunctionSig
  args : List (String, ScalarTy)
  returns : FnReturns

||| A claims field as the check decided it: its checked name, its declared type, and the type it compares by (a
||| refinement type's base, any other type itself).
public export
record ClaimFieldEntry where
  constructor MkClaimFieldEntry
  name : UserName
  type : ScalarTy
  base : ScalarTy

||| A claims declaration as the check decided it: its checked name, its fields, each by its checked name with its type,
||| no name twice, in their declared order, and who states them (a token's payload or one of its claims, or the
||| server's attestation).
public export
record ClaimsEntry where
  constructor MkClaimsEntry
  name : UserName
  fields : NonEmpty ClaimFieldEntry
  origin : ClaimOrigin

||| A sum's arm: its tag and its fields, each by name with its type, in their declared order.
public export
record SumArm where
  constructor MkSumArm
  tag : String
  fields : List (String, ScalarTy)

||| A relation's signature: its heading (every attribute it holds), its stored sub-heading (the attributes that are not
||| computed), and its equality keys, each a non-empty list of heading positions, the primary key first.
public export
record RelSig where
  constructor MkRelSig
  heading : Heading
  stored : Heading
  keys : NonEmpty (NonEmpty (Fin (length heading.attributes)))

------------------------------------------------------------------------------------------------------------------------
-- The env
------------------------------------------------------------------------------------------------------------------------

||| Every signature but the relations': decided first (passes 0 and 1a), the base every later entry is typed over.
public export
record EnvBase where
  constructor MkEnvBase
  root : RootName
  roster : Roster
  names : KindTables roster.counts Named
  labels : PerVect (\m => Vect (S m.labelsLess) String) roster.enums
  refinements : Vect roster.counts.nRefinements RefinementSig
  functions : Vect roster.counts.nFunctions FunctionSig
  claims : Vect roster.counts.nClaims ClaimsEntry
  sums : PerVect (\k => Vect (S k) SumArm) roster.sumArmsLess

||| A relation's signature while the env is built: known, or pending (a derived relation whose heading is decided
||| after the relations it reads).
public export
data RelStatus = RelKnown RelSig | RelPending

||| Whether every relation's signature is known.
public export
allKnown : Vect n RelStatus -> Bool
allKnown [] = True
allKnown (RelKnown _ :: rs) = allKnown rs
allKnown (RelPending :: _) = False

||| The env while relations' signatures are decided: its base, and each relation known or pending.
public export
record PartialEnv where
  constructor MkPartialEnv
  base : EnvBase
  relations : Vect base.roster.counts.nRelations RelStatus

||| The checked schema's signatures: its base and every relation's signature.
public export
record SchemaEnv where
  constructor MkSchemaEnv
  base : EnvBase
  relations : Vect base.roster.counts.nRelations RelSig

||| Every relation's signature, once every one is known.
public export
knownSigs : (rs : Vect n RelStatus) -> (0 known : allKnown rs = True) -> Vect n RelSig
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
schemaRoot e = e.base.root

||| A relation's signature.
public export
relSig : (e : SchemaEnv) -> Decl e KRelation -> RelSig
relSig e (MkDecl (MkSlot i)) = index i e.relations

||| A relation's heading: its attributes by name and type, in heading order.
public export
heading : (e : SchemaEnv) -> Decl e KRelation -> Heading
heading e r = (relSig e r).heading

||| A relation's stored sub-heading: the attributes that are not computed.
public export
storedHeading : (e : SchemaEnv) -> Decl e KRelation -> Heading
storedHeading e r = (relSig e r).stored

||| A relation's equality keys as heading positions, the primary key first.
public export
equalityKeys : (e : SchemaEnv) -> (r : Decl e KRelation) -> NonEmpty (NonEmpty (Fin (length (heading e r).attributes)))
equalityKeys e r = (relSig e r).keys

||| A refinement's signature.
export
refinementSig : (e : SchemaEnv) -> Decl e KRefinement -> RefinementSig
refinementSig e (MkDecl (MkSlot i)) = index i e.base.refinements

||| A function's signature.
export
fnSig : (e : SchemaEnv) -> Decl e KFunction -> FunctionSig
fnSig e (MkDecl (MkSlot i)) = index i e.base.functions

||| A claims declaration's signature: its fields and their origin.
export
claimsSig : (e : SchemaEnv) -> Decl e KClaims -> ClaimsEntry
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
sumArms : (e : SchemaEnv) -> Decl e KSum -> NonEmpty (String, List (String, ScalarTy))
sumArms e (MkDecl (MkSlot i)) = case perAt e.base.sums i of
  (a :: as) => neMap (\x => (x.tag, x.fields)) (MkNonEmpty a (toList as))
