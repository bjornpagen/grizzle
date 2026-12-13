||| The error channel of a write (architecture 2.12). A write failing on a constraint its policy-checked rows do not
||| decide (a key conflict with a row the writer cannot read, a parent it cannot see missing, children it cannot see
||| remaining, a dense sequence counting rows it cannot see) reveals a hidden row's existence. Each constraint the
||| write can violate is `ProvablyNever`, `WithinView` (every row its violation reveals is within the writer's Read
||| view), `Unguessable` (a key over an explicit SHA-256 digest of attributes that put the conflicting row within view)
||| or `Disclosed` (the schema declares the violation disclosed); otherwise the write does not compile
||| (`ExistenceChannel`). ON CONFLICT DO SELECT returns the existing row, so its key is never `Disclosed`, and its key
||| leads with its relation's lock group key. Timing channels are not covered.
|||
||| This first slice decides over unrestricted views (Access.Views): a violation's rows are within view when the
||| relation holding them has a Read policy granting every attribute. It never claims `ProvablyNever` or
||| `Unguessable` (both need Entails and Closure, which the real module uses).
module Grizzle.Access.ErrorChannel

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Access.Views
import Grizzle.Access.ReadWrite

%default total

||| The rows a constraint's violation reveals are within the principal's Read view. Constructed here alone.
export
data ViolWithinView : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  MkViolWithinView : ViolWithinView principal constraint

||| A key over a SHA-256 digest whose equality puts the conflicting row within view. Constructed here alone.
export
data HashedClaimKey : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  MkHashedClaimKey : HashedClaimKey principal constraint

||| The schema declares the constraint's violation disclosed. Constructed here alone.
export
data DeclaredChannel : (constraint : DeclPath) -> Type where
  MkDeclaredChannel : DeclaredChannel constraint

public export
data KeyChannel : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  WithinView : (0 ok : ViolWithinView p c) -> KeyChannel p c
  Unguessable : (0 ok : HashedClaimKey p c) -> KeyChannel p c
  Disclosed : (0 ok : DeclaredChannel c) -> KeyChannel p c

||| Entails proves the write cannot violate the constraint. Constructed here alone; this slice constructs none.
export
data ViolNever : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  MkViolNever : ViolNever principal constraint

public export
data ConstraintChannel : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  ProvablyNever : (0 ok : ViolNever p c) -> ConstraintChannel p c
  Through : KeyChannel p c -> ConstraintChannel p c

||| A channel's kind as plain data, for the policy review report.
public export
data ChannelKind : Type where
  KindNever : ChannelKind
  KindWithinView : ChannelKind
  KindUnguessable : ChannelKind
  KindDisclosed : ChannelKind

export
channelKind : ConstraintChannel p c -> ChannelKind
channelKind (ProvablyNever _) = KindNever
channelKind (Through (WithinView _)) = KindWithinView
channelKind (Through (Unguessable _)) = KindUnguessable
channelKind (Through (Disclosed _)) = KindDisclosed

public export
record ChannelEntry (principal : DeclPath) where
  constructor MkChannelEntry
  constraint : DeclPath
  channel : ConstraintChannel principal constraint

||| Every constraint a write can violate stays within its principal's views. Lower.Write takes it, and with it the
||| obligation the proof rests on: guards and policy checks run before any probe, deferred constraints are flushed
||| inside the function, and an error envelope carries the constraint and the submitted key only.
export
data ErrorChannelWithin : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkErrorChannelWithin : ErrorChannelWithin principal path irDigest

public export
data ChannelDecision : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ChannelsProved : (0 ok : ErrorChannelWithin p path d) -> List (ChannelEntry p) -> ChannelDecision p path d
  ChannelsRefused : AccessReason -> ChannelDecision p path d
  ||| The principal has no views: the pipeline's bug (an ICE).
  ChannelsUnknownPrincipal : ChannelDecision p path d
  ||| An engine's bug found while deciding the channels (an ICE).
  ChannelsInternal : String -> ChannelDecision p path d

-- ---------------------------------------------------------------------------------------------------------------
-- The cone over unrestricted views

||| What a violation reveals, and where those rows are.
data Reveal : Type where
  ||| Rows of `holder` (the conflicting row, the missing parent, the remaining children, the group's rows).
  RowsOf : (holder : QualName) -> Reveal
  ||| The conflicting row itself, returned by ON CONFLICT DO SELECT.
  SelectedRow : (holder : QualName) -> (key : List String) -> Reveal
  ||| Nothing beyond the written row (a tuple constraint).
  OwnRowOnly : Reveal
  ||| An ON CONFLICT DO SELECT whose key no key of its relation states: an ICE.
  ConflictKeyUnknown : Reveal

record Item where
  constructor MkItem
  constraint : DeclPath
  relation : QualName
  reveal : Reveal

intersects : List String -> List String -> Bool
intersects [] _ = False
intersects (x :: xs) ys = orB (memberOf x ys) (intersects xs ys)

noNames : List String -> Bool
noNames [] = True
noNames (_ :: _) = False

sameNames : List String -> List String -> Bool
sameNames xs ys = andB (noNames (missingFrom xs ys)) (noNames (missingFrom ys xs))

startsWith : List String -> List String -> Bool
startsWith [] _ = True
startsWith (_ :: _) [] = False
startsWith (p :: ps) (x :: xs) = andB (p == x) (startsWith ps xs)

firsts : List (String, String) -> List String
firsts = map fst

||| The constraints one change can violate, by its operation.
itemsOf : CheckedSchema -> WriteSite -> List Item
itemsOf cs site = conflictKeyItems ++ concatMap one (relationConstraints cs (relationOf site))
  where
    relationOf : WriteSite -> QualName
    relationOf (InsertSite r) = r
    relationOf (InsertOrSelectSite r _) = r
    relationOf (PutSite r _ _) = r
    relationOf (UpdateSite r _ _) = r
    relationOf (DeleteSite r _) = r

    item : DeclPath -> Reveal -> List Item
    item c rv = [MkItem c (relationOf site) rv]

    -- Every change but a delete counts as touching every constraint of its relation: a change may recompute filled
    -- or computed attributes beside the ones it assigns, so no constraint is skipped by the columns it names.
    one : SchemaConstraint -> List Item
    one (KeyOf c cols) = case site of
      DeleteSite _ _ => []
      InsertOrSelectSite r key => if sameNames cols key then item c (SelectedRow r cols) else item c (RowsOf r)
      -- DO UPDATE absorbs a conflict on its own key (the existing row is the changed relation's, read in full).
      PutSite r key _ => if sameNames cols key then [] else item c (RowsOf r)
      _ => item c (RowsOf (relationOf site))
    one (InclusionOut c parent _) = case site of
      DeleteSite _ _ => []
      _ => item c (RowsOf parent)
    -- A delete keeps back (RESTRICT) or removes (CASCADE) children; an update of a parent may change either way.
    one (InclusionIn c child _ _) = case site of
      InsertSite _ => []
      InsertOrSelectSite _ _ => []
      _ => item c (RowsOf child)
    -- A dense sequence's values count its group's rows whatever the change.
    one (DenseSequenceOf c _) = item c (RowsOf (relationOf site))
    one (TupleOf c) = case site of
      DeleteSite _ _ => []
      _ => item c OwnRowOnly

    keyed : List String -> SchemaConstraint -> Bool
    keyed key (KeyOf _ cols) = sameNames cols key
    keyed _ _ = False

    -- ON CONFLICT DO SELECT names a key its relation holds; one it does not is the builder's bug.
    conflictKeyItems : List Item
    conflictKeyItems = case site of
      InsertOrSelectSite r key =>
        if any (keyed key) (relationConstraints cs r) then [] else [MkItem (MkDeclPath DeclRelation r) r ConflictKeyUnknown]
      _ => []

||| Whether a relation's rows are all within the principal's view: a Read policy granting every attribute.
wholeInView : CheckedSchema -> RoleViews -> QualName -> Bool
wholeInView cs rv rel = case (policyOf rv rel).read of
  NoAccess => False
  Granted (MkReadView cols AllRows) => noNames (missingFrom (columnNamesOf cs rel) cols)
  Granted (MkReadView _ (RowsWhere _)) => False

data One : DeclPath -> DeclPath -> Type where
  OneOk : ConstraintChannel p c -> One p c
  OneOut : AccessReason -> One p c
  OneIce : String -> One p c

classify : CheckedSchema -> CheckedPolicies -> (rv : RoleViews) -> (it : Item) -> One rv.role it.constraint
classify cs cp rv it = case it.reveal of
  OwnRowOnly => OneOk (Through (WithinView MkViolWithinView))
  ConflictKeyUnknown => OneIce "an ON CONFLICT DO SELECT names no key of its relation"
  RowsOf holder => if wholeInView cs rv holder then OneOk (Through (WithinView MkViolWithinView)) else disclosed True
  SelectedRow holder key => case lockGroupKeyOf cs holder of
    NoLockGroup => OneOut (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
    InLockGroup g => if not (startsWith g key) then OneOut (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
                     else if wholeInView cs rv holder then OneOk (Through (WithinView MkViolWithinView))
                     else disclosed False
  where
    disclosed : Bool -> One rv.role it.constraint
    disclosed may = case disclosureOf cp it.constraint of
      Disclosed => if may then OneOk (Through (Disclosed MkDeclaredChannel))
                          else OneOut (ConflictSelectUnsafe it.constraint SelectDisclosed)
      Hidden => OneOut (ExistenceChannel it.constraint it.relation)

||| Proves a write's error channel over the constraints its changes can violate, or names the first outside it.
export
errorChannelWithin : CheckedSchema -> CheckedPolicies -> PolicyViews -> (principal : DeclPath) -> (ir : WriteIR) ->
                     ChannelDecision principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir))
errorChannelWithin cs cp views principal ir = case viewsOf views principal of
  Missing => ChannelsUnknownPrincipal
  Found rv => decide rv
  where
    go : (rv : RoleViews) -> List (ChannelEntry principal) -> List Item ->
         ChannelDecision principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir))
    go _ acc [] = ChannelsProved MkErrorChannelWithin (reverse acc)
    go rv acc (it :: its) = case classify cs cp rv it of
      OneOut why => ChannelsRefused why
      OneIce why => ChannelsInternal why
      OneOk ch => go rv (MkChannelEntry it.constraint (rebase ch) :: acc) its
      where
        -- A channel decided against the principal's views is the principal's.
        rebase : ConstraintChannel rv.role it.constraint -> ConstraintChannel principal it.constraint
        rebase (ProvablyNever _) = ProvablyNever MkViolNever
        rebase (Through (WithinView _)) = Through (WithinView MkViolWithinView)
        rebase (Through (Unguessable _)) = Through (Unguessable MkHashedClaimKey)
        rebase (Through (Disclosed ok)) = Through (Disclosed ok)
    decide : RoleViews -> ChannelDecision principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir))
    decide rv = go rv [] (concatMap (itemsOf cs) (writeSites ir))
