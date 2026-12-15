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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| of V_p. An update's or delete's rows are pinned to nothing, so they need an every-row grant.
=======
||| of V_p. A keyed change's stored rows (an update's or a delete's old image, and the children they keep back) are
||| pinned by its key (Access.Terms.keyPins); whether a stored row stands at a submitted key (the missing-row refusal)
||| is read by Access.ReadWrite's readsWhole, proved within the view the same way.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| of V_p. A keyed change's stored rows (an update's or a delete's old image, and the children they keep back) are
||| pinned by its key (Access.Terms.keyPins); whether a stored row stands at a submitted key (the missing-row refusal)
||| is read by Access.ReadWrite's readsWhole, proved within the view the same way.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| of V_p. A keyed change's stored rows (an update's or a delete's old image, and the children they keep back) are
||| pinned by its key (Access.Terms.keyPins); whether a stored row stands at a submitted key (the missing-row refusal)
||| is read by Access.ReadWrite's readsWhole, proved within the view the same way.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| of V_p. A keyed change's stored rows (an update's or a delete's old image, and the children they keep back) are
||| pinned by its key (Access.Terms.keyPins); whether a stored row stands at a submitted key (the missing-row refusal)
||| is read by Access.ReadWrite's readsWhole, proved within the view the same way.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module Grizzle.Access.ErrorChannel

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Logical.Tuple
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ErrorChannelWithin : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkErrorChannelWithin : ErrorChannelWithin vs pr pa d

public export
data ChannelDecision : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data ErrorChannelWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkErrorChannelWithin : ErrorChannelWithin vs pr pa d

public export
data ChannelDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  relation : QualName
  reveal : Reveal
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Reveal : (cs : CheckedSchema) -> Type where
  ||| Whether rows of `holder` agree with the written row on `cols` (each pinned as `pins` says).
  RowsOf : (holder : QualName) -> (cols : List String) -> (pins : List (Pin (rosterOf (envOf cs)))) -> Reveal cs
  ||| The conflicting row itself, returned by ON CONFLICT DO SELECT, of the changed relation.
  SelectedRow : (holder : Decl (envOf cs) KRelation) -> (key : List String) -> (pins : List (Pin (rosterOf (envOf cs)))) -> Reveal cs
  ||| The rows of a dense sequence's group: the position the database fills counts them, so the written row itself
  ||| (read back, or returned) reveals how many there are, refused or not: never `Disclosed`.
  GroupRows : (holder : QualName) -> (group : List String) -> (pins : List (Pin (rosterOf (envOf cs)))) -> Reveal cs
  ||| Nothing beyond the written row (a tuple constraint).
  OwnRowOnly : Reveal cs
  ||| An ON CONFLICT DO SELECT whose key no key of its relation states: an ICE.
  ConflictKeyUnknown : Reveal cs

record Item (cs : CheckedSchema) where
  constructor MkItem
  constraint : DeclPath
  ||| Whether its declaration lets its refusal disclose rows outside its caller's view, read off the declaration itself.
  disclosure : Disclosure
  relation : QualName
  reveal : Reveal cs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

sameNames : List String -> List String -> Bool
sameNames xs ys = andB (null (missingFrom xs ys)) (null (missingFrom ys xs))

startsWith : List String -> List String -> Bool
startsWith [] _ = True
startsWith (_ :: _) [] = False
startsWith (p :: ps) (x :: xs) = andB (p == x) (startsWith ps xs)

||| A parent's pins through an inclusion's (child, parent) pairs.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
throughPairs : List (String, String) -> List Pin -> List Pin
throughPairs pairs pins = concatMap (\(c, p) => map (\pn => { pinAttribute := p } pn) (filter (\pn => pn.pinAttribute == c) pins)) pairs

||| The constraints one change can violate. Every change but a delete counts as touching every constraint of its
||| relation: a change may recompute filled or computed attributes beside the ones it assigns.
itemsOf : CheckedSchema -> Change -> List Item
itemsOf cs c = conflictKeyItems ++ concatMap one (relationConstraints cs rel)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
throughPairs : List (String, String) -> List (Pin r) -> List (Pin r)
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
||| error here, never a constraint whose violation goes unclassified.
relationConstraints : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List SchemaConstraint
relationConstraints cs r =
  KeyOf (declPath (envOf cs) r) Hidden (map (userNameText . columnName cs) (neToList (primaryKey cs r)))
    :: concatMap ofRole (declarations (envOf cs) KConstraint)
  where
    names : (i : ResolvedInclusion cs) -> List (String, String)
    names i = map (\pr => (userNameText (columnName cs pr.childColumn), userNameText (columnName cs pr.parentColumn))) (neToList (nativePairs i))
    mine : Decl (envOf cs) KRelation -> Bool
    mine r' = r == r'
    path : Decl (envOf cs) KConstraint -> DeclPath
    path = declPath (envOf cs)
    ofRole : Decl (envOf cs) KConstraint -> List SchemaConstraint
    ofRole d = case constraintRole cs d of
      KeyOf r' k => if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (userNameText . columnName cs) (neToList (keyColumns k)))] else []
      OverlapKeyOf r' k =>
        -- an overlap key (23P01) reveals the rows agreeing on its equality columns and its range, as a key its columns;
        -- no ON CONFLICT names it (it determines no row), so no conflict key ever absorbs it
        if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (userNameText . columnName cs) (neToList k.equal) ++ [userNameText (columnName cs k.period)])] else []
      PartialKeyOf r' cols _ =>
        -- a key over selected rows (23505 under its partial unique index's name) reveals the selected rows agreeing on its
        -- columns; no ON CONFLICT names it (its index holds only the selected rows), so no conflict key absorbs it
        if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (userNameText . columnName cs) (neToList cols))] else []
      -- a self-referencing inclusion is both out of and into its relation
      InclusionOf _ (NativeInclusion i) =>
        (if mine (nativeChild i) then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeParent i)) (names i)] else [])
        ++ (if mine (nativeParent i) then [InclusionIn (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeChild i)) (map (\(a, b) => (b, a)) (names i))] else [])
      -- a set-wise inclusion is judged by its commit probe (Plan.Catalogue), its violation the probe's own refusal
      InclusionOf _ (SetWise _) => []
      TupleOf r' _ => if mine r' then [TupleOf (path d)] else []
      -- a dense sequence owning a position is held by the stamp and the primary key: no write violates it
      DenseSequenceOf _ _ => []
      -- a tuple constraint over a derived relation its body proves: no write violates it
      ProvedTupleOf _ => []
      -- a tuple constraint over a derived relation probed at commit: its violation is the probe's own refusal
      ProbedTupleOf _ _ => []
      -- a key over a derived relation probed at commit: its violation is the probe's own refusal
      ProbedKeyOf _ _ => []
      -- a sequence's member group onto its owner's key is a native inclusion, violated as its foreign key; its slots are
      -- written by the program appending a member, which no caller states
      SequenceOf q => let i = q.inclusion in
        (if mine (nativeChild i) then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeParent i)) (names i)] else [])
        ++ (if mine (nativeParent i) then [InclusionIn (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeChild i)) (map (\(a, b) => (b, a)) (names i))] else [])
      -- a fold's accumulators are written by the program appending its members: no write violates it
      FoldOf _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- a hierarchy: its slots' key over its members a partial unique index (23505), revealing the members agreeing on the
      -- slot as a key over selected rows does; its row law a CHECK (23514) of the row itself; its set-wise laws are its
      -- probes' own refusals
      HierarchyOf q => if mine q.relation
        then [KeyOf (path d) (constraintDisclosure cs d) (map (userNameText . columnName cs) (neToList q.slots)), TupleOf (path d)]
        else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The constraints one change can violate. Every change but a delete counts as touching every constraint of its
||| relation: a change may recompute filled or computed attributes beside the ones it assigns. The changed relation is
||| found once, by the change's target (relationNamed, the boundary until the IR carries its Decl); one the catalogue
||| lacks is an internal error, never a relation with no constraint to violate.
itemsOf : (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> Change (rosterOf (envOf cs)) ls -> Outcome (List (Item cs))
itemsOf cs c = case relationNamed cs rel of
  Missing => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  Found r =>
    let mine = relationConstraints cs r in
    Done (conflictKeyItems mine ++ concatMap (one r) mine)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    rel : QualName
    rel = relRefName (target c)
    site : WriteSite
    site = siteOf c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    -- Only a new row is pinned (by its input and guards); an update's or delete's rows are pinned to nothing.
    pins : List Pin
    pins = case site of
      InsertSite _ => newRowPins c
      InsertOrSelectSite _ _ => newRowPins c
      _ => []
    item : DeclPath -> Reveal -> List Item
    item k rv = [MkItem k rel rv]

    one : SchemaConstraint -> List Item
    one (KeyOf k cols) = case site of
      DeleteSite _ _ => []
      InsertOrSelectSite _ key => if sameNames cols key then item k (SelectedRow rel cols pins) else item k (RowsOf rel cols pins)
      -- DO UPDATE absorbs a conflict on its own key (the existing row is the changed relation's, read in full).
      PutSite _ key _ => if sameNames cols key then [] else item k (RowsOf rel cols pins)
      _ => item k (RowsOf rel cols pins)
    one (InclusionOut k parent pairs) = case site of
      DeleteSite _ _ => []
      _ => item k (RowsOf parent (map snd pairs) (throughPairs pairs pins))
    -- A delete keeps back children; an update of a parent may too. pairs are (parent, child) here.
    one (InclusionIn k child pairs _) = case site of
      InsertSite _ => []
      InsertOrSelectSite _ _ => []
      _ => item k (RowsOf child (map snd pairs) [])
    one (DenseSequenceOf k group) = item k (GroupRows rel group pins)
    one (TupleOf k) = case site of
      DeleteSite _ _ => []
      _ => item k OwnRowOnly

    keyed : List String -> SchemaConstraint -> Bool
    keyed key (KeyOf _ cols) = sameNames cols key
    keyed _ _ = False

    -- ON CONFLICT DO SELECT names a key its relation holds; one it does not is the builder's bug.
    conflictKeyItems : List Item
    conflictKeyItems = case site of
      InsertOrSelectSite r key =>
        if any (keyed key) (relationConstraints cs r) then [] else [MkItem (MkDeclPath DeclRelation r) r ConflictKeyUnknown]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- A written row (an insert's, a put's, an update's new image) is pinned by its input and guards; the stored rows a
    -- keyed change reaches (an update's or a delete's old image) by its key (Access.Terms.keyPins).
    pins : List (Pin (rosterOf (envOf cs)))
    pins = case site of
      DeleteSite _ _ => keyPins c
      _ => newRowPins c
    reached : List (Pin (rosterOf (envOf cs)))
    reached = keyPins c
    item : DeclPath -> Disclosure -> Reveal cs -> List (Item cs)
    item k d rv = [MkItem k d rel rv]

    one : Decl (envOf cs) KRelation -> SchemaConstraint -> List (Item cs)
    one r (KeyOf k d cols) = case site of
      DeleteSite _ _ => []
      InsertOrSelectSite _ key0 => let key = map attrNameText key0 in if sameNames cols key then item k d (SelectedRow r cols pins) else item k d (RowsOf rel cols pins)
      -- DO UPDATE absorbs a conflict on its own key (the existing row is the changed relation's, read in full).
      PutSite _ key0 _ => let key = map attrNameText key0 in if sameNames cols key then [] else item k d (RowsOf rel cols pins)
      _ => item k d (RowsOf rel cols pins)
    one _ (InclusionOut k d parent pairs) = case site of
      DeleteSite _ _ => []
      _ => item k d (RowsOf parent (map snd pairs) (throughPairs pairs pins))
    -- A delete keeps back children; an update of a parent may too: the children of the stored row it reaches, whose
    -- pins carry through the pairs (parent, child) here.
    one _ (InclusionIn k d child pairs) = case site of
      InsertSite _ => []
      InsertOrSelectSite _ _ => []
      _ => item k d (RowsOf child (map snd pairs) (throughPairs pairs reached))
    one _ (TupleOf k) = case site of
      DeleteSite _ _ => []
      _ => item k Hidden OwnRowOnly

    keyed : List String -> SchemaConstraint -> Bool
    keyed key (KeyOf _ _ cols) = sameNames cols key
    keyed _ _ = False

    -- ON CONFLICT DO SELECT names a key of the changed relation; one it does not hold is the builder's bug.
    conflictKeyItems : List SchemaConstraint -> List (Item cs)
    conflictKeyItems mine = case site of
      InsertOrSelectSite _ key0 => let key = map attrNameText key0 in
        if any (keyed key) mine then [] else [MkItem (MkDeclPath DeclRelation rel) Hidden rel ConflictKeyUnknown]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => []

-- ---------------------------------------------------------------------------------------------------------------
-- Classification

||| Whether the rows of `holder` agreeing on `cols`, pinned by `pins`, lie in the view (and, for a returned row,
||| whether all of `whole` does).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inView : ViewsFor vs p -> QualName -> (cols : List String) -> List Pin -> Bool
inView v holder cols pins = case readGrant v holder of
  NoRead => False
  ReadGranted vcols EveryRow => null (missingFrom cols vcols)
  ReadGranted vcols (ClaimBound bs) =>
    andB (null (missingFrom cols (vcols ++ map (.attribute) (neToList bs))))
         (all (\b => andB (elem b.attribute cols) (pinned pins b)) (neToList bs))

classify : Site -> CheckedSchema -> CheckedPolicies -> ViewsFor vs p -> (it : Item) -> Outcome (ChannelEntry p)
classify s cs cp v it = case it.reveal of
  OwnRowOnly => within
  ConflictKeyUnknown => Internal (MkIce "an ON CONFLICT DO SELECT names no key of its relation")
  RowsOf holder cols pins => if inView v holder cols pins then within else disclosed holder
  GroupRows holder group pins => if inView v holder group pins then within else refuse s (ExistenceChannel it.constraint holder)
  SelectedRow holder key pins => case lockGroupKeyOf cs holder of
    NoLockGroup => refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
    InLockGroup g => if not (startsWith g key) then refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
                     else if andB (inView v holder key pins) (inView v holder (columnNamesOf cs holder) pins)
                       then within
                       else refuse s (ConflictSelectUnsafe it.constraint SelectDisclosed)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inView : ViewsFor {r} vs p -> QualName -> (cols : List String) -> List (Pin r) -> Bool
inView v holder cols pins = case readGrant v holder of
  NoRead => False
  ReadGranted EveryRow => True
  ReadThroughBody => True
  -- a write's holder is never a released relation (a derived relation holds no row a write touches)
  ReadReleased _ => False
  ReadThroughImport => True
  ReadGranted (ClaimBound bs) => all (\b => andB (elem (attrNameText b.attribute) cols) (pinned pins b)) (neToList bs)

classify : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> (it : Item cs) -> Outcome (ChannelEntry p)
classify s cs v it = case it.reveal of
  OwnRowOnly => within
  ConflictKeyUnknown => Internal (MkIce InAccessErrorChannel (Missed (LookupMember MKey (SubjectRelation it.relation))))
  RowsOf holder cols pins => if inView v holder cols pins then within else disclosed holder
  GroupRows holder group pins => if inView v holder group pins then within else refuse s (ExistenceChannel it.constraint holder)
  SelectedRow holder key pins => case definition cs holder of
    BaseMutable _ lead =>
      let q = declName (envOf cs) holder in
      if not (startsWith (map (userNameText . columnName cs) (neToList lead)) key) then refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
      else if andB (inView v q key pins) (inView v q (map (userNameText . columnName cs) (neToList (writtenColumns cs holder))) pins)
        then within
        else refuse s (ConflictSelectUnsafe it.constraint SelectDisclosed)
    _ => refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    revealed : Revealed
    revealed = case it.reveal of
      RowsOf holder cols _ => RowsAgreeing holder cols
      GroupRows holder group _ => RowsAgreeing holder group
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      SelectedRow holder key _ => ReturnedRow holder key
=======
      SelectedRow holder key _ => ReturnedRow (declName (envOf cs) holder) key
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      SelectedRow holder key _ => ReturnedRow (declName (envOf cs) holder) key
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      SelectedRow holder key _ => ReturnedRow (declName (envOf cs) holder) key
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      SelectedRow holder key _ => ReturnedRow (declName (envOf cs) holder) key
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => OwnRow
    within : Outcome (ChannelEntry p)
    within = Done (MkChannelEntry it.constraint revealed (WithinView MkViolWithinView))
    disclosed : QualName -> Outcome (ChannelEntry p)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    disclosed holder = case disclosureOf cp it.constraint of
=======
    disclosed holder = case it.disclosure of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    disclosed holder = case it.disclosure of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    disclosed holder = case it.disclosure of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    disclosed holder = case it.disclosure of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Disclosed => Done (MkChannelEntry it.constraint revealed (Disclosed MkDeclaredChannel))
      Hidden => refuse s (ExistenceChannel it.constraint holder)

||| Proves a write's error channel over the constraints its changes can violate, every refusal gathered.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
errorChannelWithin : Site -> CheckedSchema -> CheckedPolicies -> ViewsFor views principal -> (ir : WriteIR) ->
                     Outcome (ChannelDecision views principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir)))
errorChannelWithin s cs cp v ir =
  mapOutcome (ChannelsProved MkErrorChannelWithin)
    (gatherAll (classify s cs cp v) (concatMap (itemsOf cs) (writeChanges ir)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
errorChannelWithin : Site -> (cs : CheckedSchema) -> {0 views : PolicyViews (rosterOf (envOf cs))} -> ViewsFor views principal -> (ir : WriteIR (rosterOf (envOf cs))) ->
                     Outcome (ChannelDecision views principal (programPath (WriteLogical ir)) (programDigest (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
errorChannelWithin s cs v ir =
  mapOutcome (ChannelsProved MkErrorChannelWithin)
    (andThen (mapOutcome concat (gatherAll (itemsOf cs) (writeChanges ir))) (gatherAll (classify s cs v)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
