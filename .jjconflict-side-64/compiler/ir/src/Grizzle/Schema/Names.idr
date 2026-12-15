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



||| A declaration's identity: its qualified name and where it was written (the print and refusal boundary).
public export
record Named where
  constructor MkNamed
  namedName : QualName
  namedAt : JsonPath


||| A roster with every declaration's name: what spelling a type reads.
public export
record RosterNames where
  constructor MkRosterNames
  roster : Roster
  names : KindTables roster.counts Named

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
spellerOf n = MkRosterSpell name (enumOrderOf n.roster) (refinementOrderOf n.roster)
  where
    name : {k : SlotKind} -> Slot n.roster k -> QualName
    name d = (index d.slotIx (kindTable n.names k)).namedName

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

||| The speller an internal error's payload is spelt by where no env is in scope: a user type by its slot's number (an
||| internal error names the slot it found, never a name it would have to look up).
public export
slotSpeller : RosterSpell r
slotSpeller = MkRosterSpell name (\_ => Unordered) (\_ => Unordered)
  where
    name : {k : SlotKind} -> Slot r k -> QualName
    name d = MkQualName (MkSchemaName "") ("slot " ++ show (finToNat d.slotIx))

||| A type as an internal error spells it (`slotSpeller`).
public export
icedTy : ScalarTy r -> TypeSpelling
icedTy = spellIn slotSpeller
