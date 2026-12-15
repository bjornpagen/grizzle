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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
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
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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



<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| What a declaration name carries beside the name, by whether its kind is an identifier kind (identKind): the proof
||| that the name is within PostgreSQL's 63 bytes, or nothing.
public export
BoundIf : Bool -> UserName -> Type
BoundIf True u = isIdentName u.userNameText = True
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
namedIdent held n = MkIdentName n.namedName.name.userNameText (boundOf held n.namedBound)
  where
    0 boundOf : {k : SlotKind} -> identKind k = True -> BoundIf (identKind k) u -> isIdentName u.userNameText = True
    boundOf h b = replace {p = \t => BoundIf t u} h b


||| A declaration's identity admitted from its author's name: of an identifier kind, where it is an identifier, or none.
export
admitNamed : (k : SlotKind) -> SchemaName -> JsonPath -> UserName -> Lookup (Named k)
admitNamed k l p t = go (identKind k) Refl
  where
    go : (b : Bool) -> identKind k = b -> Lookup (Named k)
    go True h = case userIdent t of
      IsIdentName i =>
        Found (MkNamed (MkQualName l (identUser i)) p
                 (replace {p = \x => BoundIf x (identUser i)} (sym h) (identUserBound i)))
      NotIdentName _ => Missing
    go False h = Found (MkNamed (MkQualName l t) p (replace {p = \x => BoundIf x t} (sym h) ()))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A declaration's identity: its qualified name and where it was written (the print and refusal boundary).
public export
record Named where
  constructor MkNamed
  namedName : QualName
  namedAt : JsonPath

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A roster with every declaration's name: what spelling a type reads.
public export
record RosterNames where
  constructor MkRosterNames
  roster : Roster
  names : KindTables roster.counts Named

||| What spelling a type of a roster reads: each slot's qualified name and each enumeration's order (the roster's), the
||| roster erased. Built once from the roster and its names (spellerOf), carried by every printer.
public export
record RosterSpell (0 r : Roster) where
  constructor MkRosterSpell
  slotName : {k : SlotKind} -> Slot r k -> QualName
  enumOrder : Slot r KEnum -> OrderState

||| The empty roster's speller: it names no slot, since it has none.
export
emptySpell : RosterSpell EmptyRoster
emptySpell = MkRosterSpell (\d => absurd (noSlot _ d)) (\d => absurd (noSlot KEnum d))

||| A roster's speller.
public export
spellerOf : (n : RosterNames) -> RosterSpell n.roster
spellerOf n = MkRosterSpell name (enumOrderOf n.roster)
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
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
=======
||| The speller an internal error's payload is spelt by where no env is in scope: a user type by its slot's number (an
||| internal error names the slot it found, never a name it would have to look up).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| The speller an internal error's payload is spelt by where no env is in scope: a user type by its slot's number (an
||| internal error names the slot it found, never a name it would have to look up).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
slotSpeller : RosterSpell r
slotSpeller = MkRosterSpell name (\_ => Unordered)
  where
    name : {k : SlotKind} -> Slot r k -> QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    name d = MkQualName (MkSchemaName (show (finToNat d.slotIx))) (slotKindWord k)
=======
    name d = MkQualName (MkSchemaName "") ("slot " ++ show (finToNat d.slotIx))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    name d = MkQualName (MkSchemaName "") ("slot " ++ show (finToNat d.slotIx))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A type as an internal error spells it (`slotSpeller`).
public export
icedTy : ScalarTy r -> TypeSpelling
icedTy = spellIn slotSpeller
