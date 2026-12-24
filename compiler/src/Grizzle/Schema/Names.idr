||| The names of a checked schema's declarations over its roster, and the spelling of its types at the print and
||| refusal boundary: the one place a slot becomes a name. Below the env (Schema.Env re-exports it) and below every
||| module that prints a type (Scalar.Registry's keys and volatilities), so a spelling needs only the roster and its names.
module Grizzle.Schema.Names

import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling

%default total

------------------------------------------------------------------------------------------------------------------------

||| One table per slotted kind, each as long as its kind's count: first-order, read by `kindTable`.
public export
record KindTables (c : Counts) (a : SlotKind -> Type) where
  constructor MkKindTables
  layers : Vect c.nLayers (a KLayer)
  refinements : Vect c.nRefinements (a KRefinement)
  enumerations : Vect c.nEnumerations (a KEnum)
  sums : Vect c.nSums (a KSum)
  relations : Vect c.nRelations (a KRelation)
  constraints : Vect c.nConstraints (a KConstraint)
  lockGroups : Vect c.nLockGroups (a KLockGroup)
  functions : Vect c.nFunctions (a KFunction)
  claims : Vect c.nClaims (a KClaims)
  queries : Vect c.nQueries (a KQuery)
  updates : Vect c.nUpdates (a KUpdate)
  principals : Vect c.nPrincipals (a KPrincipal)
  logins : Vect c.nLogins (a KLogin)
  endpoints : Vect c.nEndpoints (a KEndpoint)
  flows : Vect c.nFlows (a KFlow)
  psqlLogins : Vect c.nPsqlLogins (a KPsqlLogin)
  watches : Vect c.nWatches (a KWatch)
  publications : Vect c.nPublications (a KPublication)
  snapshots : Vect c.nSnapshots (a KSnapshot)

||| A kind's table.
public export
kindTable : KindTables c a -> (k : SlotKind) -> Vect (countOf c k) (a k)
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



||| One O(log n) balanced lookup table per slotted kind, holding the exact elements of `t`.
public export
record FastKindTables {0 c : Counts} {0 a : SlotKind -> Type} (0 t : KindTables c a) where
  constructor MkFastKindTables
  fastLayers : FastTable t.layers
  fastRefinements : FastTable t.refinements
  fastEnumerations : FastTable t.enumerations
  fastSums : FastTable t.sums
  fastRelations : FastTable t.relations
  fastConstraints : FastTable t.constraints
  fastLockGroups : FastTable t.lockGroups
  fastFunctions : FastTable t.functions
  fastClaims : FastTable t.claims
  fastQueries : FastTable t.queries
  fastUpdates : FastTable t.updates
  fastPrincipals : FastTable t.principals
  fastLogins : FastTable t.logins
  fastEndpoints : FastTable t.endpoints
  fastFlows : FastTable t.flows
  fastPsqlLogins : FastTable t.psqlLogins
  fastWatches : FastTable t.watches
  fastPublications : FastTable t.publications
  fastSnapshots : FastTable t.snapshots

||| Build O(log n) lookup tables for every kind once.
export
fastKindTables : {0 c : Counts} -> {0 a : SlotKind -> Type} -> (t : KindTables c a) -> FastKindTables t
fastKindTables t =
  MkFastKindTables (fastTable t.layers) (fastTable t.refinements) (fastTable t.enumerations) (fastTable t.sums)
    (fastTable t.relations) (fastTable t.constraints) (fastTable t.lockGroups) (fastTable t.functions)
    (fastTable t.claims) (fastTable t.queries) (fastTable t.updates) (fastTable t.principals)
    (fastTable t.logins) (fastTable t.endpoints) (fastTable t.flows) (fastTable t.psqlLogins)
    (fastTable t.watches) (fastTable t.publications) (fastTable t.snapshots)

||| A kind's O(log n) lookup table.
export
fastKindTable : {0 c : Counts} -> {0 a : SlotKind -> Type} -> {0 t : KindTables c a} -> FastKindTables t -> (k : SlotKind) -> FastTable (kindTable t k)
fastKindTable f KLayer = f.fastLayers
fastKindTable f KRefinement = f.fastRefinements
fastKindTable f KEnum = f.fastEnumerations
fastKindTable f KSum = f.fastSums
fastKindTable f KRelation = f.fastRelations
fastKindTable f KConstraint = f.fastConstraints
fastKindTable f KLockGroup = f.fastLockGroups
fastKindTable f KFunction = f.fastFunctions
fastKindTable f KClaims = f.fastClaims
fastKindTable f KQuery = f.fastQueries
fastKindTable f KUpdate = f.fastUpdates
fastKindTable f KPrincipal = f.fastPrincipals
fastKindTable f KLogin = f.fastLogins
fastKindTable f KEndpoint = f.fastEndpoints
fastKindTable f KFlow = f.fastFlows
fastKindTable f KPsqlLogin = f.fastPsqlLogins
fastKindTable f KWatch = f.fastWatches
fastKindTable f KPublication = f.fastPublications
fastKindTable f KSnapshot = f.fastSnapshots

||| What a declaration name carries beside the name, by whether its kind is an identifier kind (identKind): the proof
||| that the name is within PostgreSQL's 63 bytes, or nothing.
public export
BoundIf : Bool -> UserName -> Type
BoundIf True u = fits u = True
BoundIf False _ = ()

||| A declaration's identity: its qualified name and where it was written (the print and refusal boundary), and, of a
||| kind PostgreSQL holds by its names (identKind), the proof that its name is an identifier (within 63 bytes).
public export
record Named (k : SlotKind) where
  constructor MkNamed
  namedName : QualName
  namedAt : JsonPath
  0 namedBound : BoundIf (identKind k) namedName.name

||| An identifier kind's declaration name, as the identifier PostgreSQL holds.
public export
namedIdent : {k : SlotKind} -> (0 held : identKind k = True) -> Named k -> IdentName
namedIdent held n = MkIdentName n.namedName.name (boundOf held n.namedBound)
  where
    0 boundOf : {k : SlotKind} -> identKind k = True -> BoundIf (identKind k) u -> fits u = True
    boundOf h b = replace {p = \t => BoundIf t u} h b


||| A declaration's identity admitted from its author's name: of an identifier kind, where it is an identifier, or none.
export
admitNamed : (k : SlotKind) -> SchemaName -> JsonPath -> UserName -> Lookup (Named k)
admitNamed k l p t = go (identKind k) Refl
  where
    go : (b : Bool) -> identKind k = b -> Lookup (Named k)
    go True h = case userIdent t of
      IsIdentName i =>
        Found (MkNamed (MkQualName l i.identUser) p (replace {p = \x => BoundIf x i.identUser} (sym h) i.fitsBytes))
      NotIdentName _ => Missing
    go False h = Found (MkNamed (MkQualName l t) p (replace {p = \x => BoundIf x t} (sym h) ()))

||| A roster with every declaration's name: what spelling a type reads.
public export
record RosterNames where
  constructor MkRosterNames
  roster : Roster
  names : KindTables roster.counts Named
  fastNames : FastKindTables names
  fastEnums : FastTable roster.enums
  fastRefOrder : FastTable roster.refinementOrder

||| Build a `RosterNames` with precomputed O(log n) lookup tables.
public export
rosterNamesOf : (ro : Roster) -> (names : KindTables ro.counts Named) -> RosterNames
rosterNamesOf ro names = MkRosterNames ro names (fastKindTables names) (fastTable ro.enums) (fastTable ro.refinementOrder)

||| What spelling and ordering a type of a roster reads: each slot's qualified name, each enumeration's order and each
||| refinement's order (the roster's), the roster erased. Built once from the roster and its names (spellerOf), carried by every printer.
public export
record RosterSpell (0 r : Roster) where
  constructor MkRosterSpell
  slotName : {k : SlotKind} -> Slot r k -> QualName
  enumOrder : Slot r KEnum -> OrderState
  refinementOrder : Slot r KRefinement -> OrderState

||| The empty roster's speller: it names no slot, since it has none.
export
emptySpell : RosterSpell EmptyRoster
emptySpell = MkRosterSpell (\d => absurd (noSlot _ d)) (\d => absurd (noSlot KEnum d)) (\d => absurd (noSlot KRefinement d))

||| A roster's speller.
public export
spellerOf : (n : RosterNames) -> RosterSpell n.roster
spellerOf n = MkRosterSpell name (\d => (ftAt n.fastEnums d.slotIx).order) (\d => ftAt n.fastRefOrder d.slotIx)
  where
    name : {k : SlotKind} -> Slot n.roster k -> QualName
    name d = (ftAt (fastKindTable n.fastNames k) d.slotIx).namedName

||| A range's spelling: a built-in base, or a refinement by its declaration's name.
public export
spellRange : RosterSpell r -> RangeTy r -> RangeSpelling
spellRange _ (RangeBuiltin b) = RangeSpellBuiltin b
spellRange n (RangeRefined d b _) = RangeSpellRefined (n.slotName d) b

||| A type's spelling at the print and refusal boundary: every built-in type, and a user type by its declaration's
||| qualified name (an enumeration with its roster order).
public export
spellIn : RosterSpell r -> ScalarTy r -> TypeSpelling
spellIn _ TyBool = SpellBool
spellIn _ TyInt2 = SpellInt2
spellIn _ TyInt4 = SpellInt4
spellIn _ TyInt8 = SpellInt8
spellIn _ TyNatural = SpellNatural
spellIn _ TyFloat4 = SpellFloat4
spellIn _ TyFloat8 = SpellFloat8
spellIn _ TyMoney = SpellMoney
spellIn _ TyDate = SpellDate
spellIn _ TyTimestamp = SpellTimestamp
spellIn _ TyUuid = SpellUuid
spellIn _ TyBytea = SpellBytea
spellIn _ TySha256 = SpellSha256
spellIn _ TyInet = SpellInet
spellIn _ TyCidr = SpellCidr
spellIn _ (TyNumeric p) = SpellNumeric p
spellIn _ TyText = SpellText
spellIn n (TyRange o) = SpellRange (spellRange n o)
spellIn _ (TyVector d ok) = SpellVector d ok
spellIn _ (TySearch c) = SpellSearch c
spellIn _ (TyPattern m) = SpellPattern m
spellIn n (TyRefinement d) = SpellRefinement (n.slotName d)
spellIn n (TySum d) = SpellSum (n.slotName d)
spellIn n (TyEnum d) = SpellEnum (n.slotName d) (n.enumOrder d)
spellIn n (TySet d) = SpellSet (n.slotName d)

||| A slotted kind's word, an author's name: what an internal error's speller names a slot of the kind by.
public export
slotKindWord : SlotKind -> UserName
slotKindWord KLayer = userNameLit "layer"
slotKindWord KRefinement = userNameLit "refinement"
slotKindWord KEnum = userNameLit "enumeration"
slotKindWord KSum = userNameLit "sum"
slotKindWord KRelation = userNameLit "relation"
slotKindWord KConstraint = userNameLit "constraint"
slotKindWord KLockGroup = userNameLit "lockGroup"
slotKindWord KFunction = userNameLit "function"
slotKindWord KClaims = userNameLit "claims"
slotKindWord KQuery = userNameLit "query"
slotKindWord KUpdate = userNameLit "updateProgram"
slotKindWord KPrincipal = userNameLit "principal"
slotKindWord KLogin = userNameLit "login"
slotKindWord KEndpoint = userNameLit "endpoint"
slotKindWord KFlow = userNameLit "flow"
slotKindWord KPsqlLogin = userNameLit "psqlLogin"
slotKindWord KWatch = userNameLit "watch"
slotKindWord KPublication = userNameLit "publication"
slotKindWord KSnapshot = userNameLit "snapshot"

||| The speller an internal error's payload is spelt by where no env is in scope: a user type by its slot, its kind's
||| word qualified by its slot's number (`3.refinement`: an internal error names the slot it found, never a name it would
||| have to look up).
public export
slotSpeller : RosterSpell r
slotSpeller = MkRosterSpell name (\_ => Unordered) (\_ => Unordered)
  where
    name : {k : SlotKind} -> Slot r k -> QualName
    name d = MkQualName (MkSchemaName (show (finToNat d.slotIx))) (slotKindWord k)

||| A type as an internal error spells it (`slotSpeller`).
public export
icedTy : ScalarTy r -> TypeSpelling
icedTy = spellIn slotSpeller
