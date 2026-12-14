||| The error channel of a write (architecture 2.12): what a refused (or DO SELECT) write may reveal. A write failing on
||| a constraint whose violation its views do not decide (a key conflict with a row the writer cannot read, a parent
||| it cannot see missing, children it cannot see remaining, a dense sequence counting rows it cannot see) reveals a
||| hidden row's existence. Each constraint the write can violate is `WithinView` (every row its violation is about
||| lies in the writer's Read view, pinned there by the written row's claims) or `Disclosed` (the schema declares the
||| violation disclosed); otherwise the write does not compile (`ExistenceChannel`). ON CONFLICT DO SELECT returns the
||| existing row, so its key is never `Disclosed`, every attribute of the row must be in view, and the key leads with
||| its relation's lock group key. Timing channels are not covered.
|||
||| The decision, per item: the violation is about the rows of `holder` agreeing with the written row on columns K
||| (the key, the referenced columns, the dense sequence's group). Those rows lie in the view when the Read grant
||| covers K and, for a claim-bound grant, every binding's attribute is in K and pinned by the written row to the
||| same claim (Access.Terms.newRowPins): then every such row satisfies the binding, so whether one exists is a fact
||| of V_p. An update's or delete's rows are pinned to nothing, so they need an every-row grant.
module Grizzle.Access.ErrorChannel

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Logical.Tuple
import Grizzle.Access.Views
import Grizzle.Access.Terms

%default total

||| The rows a constraint's violation reveals are within the principal's Read view. Constructed here alone.
export
data ViolWithinView : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  MkViolWithinView : ViolWithinView pr c

||| The schema declares the constraint's violation disclosed. Constructed here alone.
export
data DeclaredChannel : (constraint : DeclPath) -> Type where
  MkDeclaredChannel : DeclaredChannel constraint

public export
data ConstraintChannel : (principal : DeclPath) -> (constraint : DeclPath) -> Type where
  WithinView : (0 ok : ViolWithinView p c) -> ConstraintChannel p c
  Disclosed : (0 ok : DeclaredChannel c) -> ConstraintChannel p c

||| A channel's kind as plain data, for the policy review report.
public export
data ChannelKind = KindWithinView | KindDisclosed

export
channelKind : ConstraintChannel p c -> ChannelKind
channelKind (WithinView _) = KindWithinView
channelKind (Disclosed _) = KindDisclosed

||| What a violation is proved to reveal: whether rows of `holder` agree with the written row on `cols`. The refusal's
||| violating-rows read (Lower.Write) reads exactly this, projected to `cols`, and nothing more.
public export
data Revealed : Type where
  RowsAgreeing : (holder : QualName) -> (cols : List String) -> Revealed
  ||| The returned row of ON CONFLICT DO SELECT, every attribute in view.
  ReturnedRow : (holder : QualName) -> (key : List String) -> Revealed
  ||| Nothing beyond the written row.
  OwnRow : Revealed

||| One proved channel: built only by `errorChannelWithin`, read through its accessors.
export
record ChannelEntry (principal : DeclPath) where
  constructor MkChannelEntry
  constraint : DeclPath
  revealed : Revealed
  channel : ConstraintChannel principal constraint

||| Every constraint a write can violate stays within its principal's views. Lower.Write takes it, and with it the
||| obligation the proof rests on: guards and policy checks run before any probe, deferred constraints are flushed
||| inside the function, and an error envelope carries the constraint and the submitted key only.
export
data ErrorChannelWithin : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkErrorChannelWithin : ErrorChannelWithin vs pr pa d

public export
data ChannelDecision : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ChannelsProved : (0 ok : ErrorChannelWithin vs p pa d) -> List (ChannelEntry p) -> ChannelDecision vs p pa d

export
entryConstraint : ChannelEntry p -> DeclPath
entryConstraint = constraint

export
entryRevealed : ChannelEntry p -> Revealed
entryRevealed = revealed

export
entryKind : ChannelEntry p -> ChannelKind
entryKind e = channelKind e.channel

-- ---------------------------------------------------------------------------------------------------------------
-- Items

||| What a violation reveals, and where those rows are.
data Reveal : Type where
  ||| Whether rows of `holder` agree with the written row on `cols` (each pinned as `pins` says).
  RowsOf : (holder : QualName) -> (cols : List String) -> (pins : List Pin) -> Reveal
  ||| The conflicting row itself, returned by ON CONFLICT DO SELECT.
  SelectedRow : (holder : QualName) -> (key : List String) -> (pins : List Pin) -> Reveal
  ||| The rows of a dense sequence's group: the position the database fills counts them, so the written row itself
  ||| (read back, or returned) reveals how many there are, refused or not: never `Disclosed`.
  GroupRows : (holder : QualName) -> (group : List String) -> (pins : List Pin) -> Reveal
  ||| Nothing beyond the written row (a tuple constraint).
  OwnRowOnly : Reveal
  ||| An ON CONFLICT DO SELECT whose key no key of its relation states: an ICE.
  ConflictKeyUnknown : Reveal

record Item where
  constructor MkItem
  constraint : DeclPath
  ||| Whether its declaration lets its refusal disclose rows outside its caller's view, read off the declaration itself.
  disclosure : Disclosure
  relation : QualName
  reveal : Reveal

sameNames : List String -> List String -> Bool
sameNames xs ys = andB (null (missingFrom xs ys)) (null (missingFrom ys xs))

startsWith : List String -> List String -> Bool
startsWith [] _ = True
startsWith (_ :: _) [] = False
startsWith (p :: ps) (x :: xs) = andB (p == x) (startsWith ps xs)

||| A parent's pins through an inclusion's (child, parent) pairs.
throughPairs : List (String, String) -> List Pin -> List Pin
throughPairs pairs pins = concatMap (\(c, p) => map (\pn => { pinAttribute := p } pn) (filter (\pn => pn.pinAttribute == c) pins)) pairs

-- What one relation's constraints are, as this module classifies them: its primary key (at the relation's path), each
-- declared key, each overlap key, each native inclusion out of it and into it (column names in pair order; into it,
-- (parent, child)), each with its declared disclosure, and its tuple constraints. A primary key declares no disclosure
-- (the description has none for it), so its refusal discloses nothing outside its caller's view.
data SchemaConstraint : Type where
  KeyOf : DeclPath -> Disclosure -> List String -> SchemaConstraint
  InclusionOut : DeclPath -> Disclosure -> QualName -> List (String, String) -> SchemaConstraint
  InclusionIn : DeclPath -> Disclosure -> QualName -> List (String, String) -> SchemaConstraint
  TupleOf : DeclPath -> SchemaConstraint

||| A relation's constraints: its primary key (at the relation's path), then every declared constraint whose role
||| touches it, each classified by an exhaustive case over ConstraintRole, so a role the catalogue gains is a compile
||| error here, never a constraint whose violation goes unclassified. A changed relation the catalogue lacks is an
||| internal error, never a relation with no constraint to violate.
relationConstraints : CheckedSchema -> QualName -> Outcome (List SchemaConstraint)
relationConstraints cs q = case lookupDecl cs DeclRelation q.name of
  Missing => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclRelation q))))
  Found r => Done (KeyOf (declPath r) Hidden (map (userNameText . columnName) (neToList (primaryKey r)))
                     :: concatMap (ofRole r) (declarations cs DeclConstraint))
  where
    names : (i : ResolvedInclusion cs) -> List (String, String)
    names i = map (\pr => (userNameText (columnName pr.childColumn), userNameText (columnName pr.parentColumn))) (neToList (nativePairs i))
    mine : Decl cs DeclRelation -> Decl cs DeclRelation -> Bool
    mine r r' = declPath r == declPath r'
    ofRole : Decl cs DeclRelation -> Decl cs DeclConstraint -> List SchemaConstraint
    ofRole r d = case constraintRole d of
      KeyOf r' k => if mine r r' then [KeyOf (declPath d) (constraintDisclosure d) (map (userNameText . columnName) (neToList (keyColumns k)))] else []
      OverlapKeyOf r' k =>
        -- an overlap key (23P01) reveals the rows agreeing on its equality columns and its range, as a key its columns;
        -- no ON CONFLICT names it (it determines no row), so no conflict key ever absorbs it
        if mine r r' then [KeyOf (declPath d) (constraintDisclosure d) (map (userNameText . columnName) (neToList k.equal) ++ [userNameText (columnName k.period)])] else []
      -- a self-referencing inclusion is both out of and into its relation
      InclusionOf _ (NativeInclusion i) =>
        (if mine r (nativeChild i) then [InclusionOut (declPath d) (constraintDisclosure d) (declName (nativeParent i)) (names i)] else [])
        ++ (if mine r (nativeParent i) then [InclusionIn (declPath d) (constraintDisclosure d) (declName (nativeChild i)) (map (\(a, b) => (b, a)) (names i))] else [])
      -- a set-wise inclusion is judged by its commit probe (Plan.Catalogue), its violation the probe's own refusal
      InclusionOf _ (SetWise _) => []
      TupleOf r' _ => if mine r r' then [TupleOf (declPath d)] else []
      -- a dense sequence owning a position is held by the stamp and the primary key: no write violates it
      DenseSequenceOf _ _ => []
      -- a tuple constraint over a derived relation its body proves: no write violates it
      ProvedTupleOf _ => []
      -- a sequence's member group onto its owner's key is a native inclusion, violated as its foreign key; its slots are
      -- written by the program appending a member, which no caller states
      SequenceOf q => let i = q.inclusion in
        (if mine r (nativeChild i) then [InclusionOut (declPath d) (constraintDisclosure d) (declName (nativeParent i)) (names i)] else [])
        ++ (if mine r (nativeParent i) then [InclusionIn (declPath d) (constraintDisclosure d) (declName (nativeChild i)) (map (\(a, b) => (b, a)) (names i))] else [])
      -- a fold's accumulators are written by the program appending its members: no write violates it
      FoldOf _ => []

||| The constraints one change can violate). Every change but a delete counts as touching every constraint of its
||| relation: a change may recompute filled or computed attributes beside the ones it assigns.
itemsOf : CheckedSchema -> Change -> Outcome (List Item)
itemsOf cs c =
  andThen (relationConstraints cs rel) $ \mine =>
  mapOutcome (\keyItems => keyItems ++ concatMap one mine) conflictKeyItems
  where
    rel : QualName
    rel = relRefName (target c)
    site : WriteSite
    site = siteOf c
    -- Only a new row is pinned (by its input and guards); an update's or delete's rows are pinned to nothing.
    pins : List Pin
    pins = case site of
      InsertSite _ => newRowPins c
      InsertOrSelectSite _ _ => newRowPins c
      _ => []
    item : DeclPath -> Disclosure -> Reveal -> List Item
    item k d rv = [MkItem k d rel rv]

    one : SchemaConstraint -> List Item
    one (KeyOf k d cols) = case site of
      DeleteSite _ _ => []
      InsertOrSelectSite _ key0 => let key = map userNameText key0 in if sameNames cols key then item k d (SelectedRow rel cols pins) else item k d (RowsOf rel cols pins)
      -- DO UPDATE absorbs a conflict on its own key (the existing row is the changed relation's, read in full).
      PutSite _ key0 _ => let key = map userNameText key0 in if sameNames cols key then [] else item k d (RowsOf rel cols pins)
      _ => item k d (RowsOf rel cols pins)
    one (InclusionOut k d parent pairs) = case site of
      DeleteSite _ _ => []
      _ => item k d (RowsOf parent (map snd pairs) (throughPairs pairs pins))
    -- A delete keeps back children; an update of a parent may too. pairs are (parent, child) here.
    one (InclusionIn k d child pairs) = case site of
      InsertSite _ => []
      InsertOrSelectSite _ _ => []
      _ => item k d (RowsOf child (map snd pairs) [])
    one (TupleOf k) = case site of
      DeleteSite _ _ => []
      _ => item k Hidden OwnRowOnly

    keyed : List String -> SchemaConstraint -> Bool
    keyed key (KeyOf _ _ cols) = sameNames cols key
    keyed _ _ = False

    -- ON CONFLICT DO SELECT names a key its relation holds; one it does not is the builder's bug.
    conflictKeyItems : Outcome (List Item)
    conflictKeyItems = case site of
      InsertOrSelectSite r key0 => let key = map userNameText key0 in
        mapOutcome (\theirs => if any (keyed key) theirs then [] else [MkItem (MkDeclPath DeclRelation r) Hidden r ConflictKeyUnknown])
          (relationConstraints cs r)
      _ => Done []

-- ---------------------------------------------------------------------------------------------------------------
-- Classification

||| Whether the rows of `holder` agreeing on `cols`, pinned by `pins`, lie in the view (and, for a returned row,
||| whether all of `whole` does).
inView : ViewsFor vs p -> QualName -> (cols : List String) -> List Pin -> Bool
inView v holder cols pins = case readGrant v holder of
  NoRead => False
  ReadGranted vcols EveryRow => null (missingFrom cols vcols)
  ReadThroughBody vcols => null (missingFrom cols vcols)
  -- a write's holder is never a released relation (a derived relation holds no row a write touches)
  ReadReleased _ => False
  ReadThroughImport vcols => null (missingFrom cols vcols)
  ReadGranted vcols (ClaimBound bs) =>
    andB (null (missingFrom cols (vcols ++ map (userNameText . (.attribute)) (neToList bs))))
         (all (\b => andB (elem (userNameText b.attribute) cols) (pinned pins b)) (neToList bs))

classify : Site -> CheckedSchema -> ViewsFor vs p -> (it : Item) -> Outcome (ChannelEntry p)
classify s cs v it = case it.reveal of
  OwnRowOnly => within
  ConflictKeyUnknown => Internal (MkIce InAccessErrorChannel (Missed (LookupMember MKey (SubjectRelation it.relation))))
  RowsOf holder cols pins => if inView v holder cols pins then within else disclosed holder
  GroupRows holder group pins => if inView v holder group pins then within else refuse s (ExistenceChannel it.constraint holder)
  SelectedRow holder key pins => case lookupDecl cs DeclRelation holder.name of
    Missing => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclRelation holder))))
    Found r => case definition r of
      BaseMutable _ lead =>
        if not (startsWith (map (userNameText . columnName) (neToList lead)) key) then refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
        else if andB (inView v holder key pins) (inView v holder (map (userNameText . columnName) (neToList (writtenColumns r))) pins)
          then within
          else refuse s (ConflictSelectUnsafe it.constraint SelectDisclosed)
      _ => refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
  where
    revealed : Revealed
    revealed = case it.reveal of
      RowsOf holder cols _ => RowsAgreeing holder cols
      GroupRows holder group _ => RowsAgreeing holder group
      SelectedRow holder key _ => ReturnedRow holder key
      _ => OwnRow
    within : Outcome (ChannelEntry p)
    within = Done (MkChannelEntry it.constraint revealed (WithinView MkViolWithinView))
    disclosed : QualName -> Outcome (ChannelEntry p)
    disclosed holder = case it.disclosure of
      Disclosed => Done (MkChannelEntry it.constraint revealed (Disclosed MkDeclaredChannel))
      Hidden => refuse s (ExistenceChannel it.constraint holder)

||| Proves a write's error channel over the constraints its changes can violate, every refusal gathered.
export
errorChannelWithin : Site -> CheckedSchema -> ViewsFor views principal -> (ir : WriteIR) ->
                     Outcome (ChannelDecision views principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir)))
errorChannelWithin s cs v ir =
  mapOutcome (ChannelsProved MkErrorChannelWithin)
    (andThen (mapOutcome concat (gatherAll (itemsOf cs) (writeChanges ir))) (gatherAll (classify s cs v)))
