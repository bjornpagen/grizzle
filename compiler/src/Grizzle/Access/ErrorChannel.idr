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
||| of V_p. A keyed change's stored rows (an update's or a delete's old image, and the children they keep back) are
||| pinned by its key (Access.Terms.keyPins); whether a stored row stands at a submitted key (the missing-row refusal)
||| is read by Access.ReadWrite's readsWhole, proved within the view the same way.
module Grizzle.Access.ErrorChannel

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.SetWise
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
data ErrorChannelWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkErrorChannelWithin : ErrorChannelWithin vs pr pa d

public export
data ChannelDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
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
data Reveal : (cs : CheckedSchema) -> Type where
  ||| Whether rows of `holder` agree with the written row on `cols` (each pinned as `pins` says).
  RowsOf : (holder : QualName) -> (cols : List String) -> (pins : List (Pin (rosterOf (envOf cs)))) -> Reveal cs
  ||| Whether rows of `holder` agree with the erased group key on `cols` in a pre-delete erase guard: runs under
  ||| SECURITY DEFINER before any change with caller-supplied group key parameters (no claim pins or write gates),
  ||| so it is within view only when the principal reads every row of `holder` unconditionally. Carries the authored
  ||| constraint's JSON path (`guardAt`) so any `ExistenceChannel` refusal points at the `g.eraseGuard` declaration
  ||| rather than the synthesized `erase<G>` update program node.
  GuardRows : (holder : QualName) -> (cols : List String) -> (guardAt : JsonPath) -> Reveal cs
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

sameNames : List String -> List String -> Bool
sameNames xs ys = andB (null (missingFrom xs ys)) (null (missingFrom ys xs))

startsWith : List String -> List String -> Bool
startsWith [] _ = True
startsWith (_ :: _) [] = False
startsWith (p :: ps) (x :: xs) = andB (p == x) (startsWith ps xs)

-- One paired column of an inclusion, directed from the written side (`from`) to the opposite side (`to`):
-- `EqualPair` (both sides read `AsValue`) both reveals `to` and carries claim pins from `from` to `to`;
-- `ShiftedPair` (predecessor read on either side) reveals `to` without carrying pins across the shift.
data InclusionPair : Type where
  EqualPair   : (from : String) -> (to : String) -> InclusionPair
  ShiftedPair : (to : String) -> InclusionPair

pairTarget : InclusionPair -> String
pairTarget (EqualPair _ to) = to
pairTarget (ShiftedPair to) = to

||| A parent's (or child's) pins through an inclusion's directed pairs (equal pairs carry pins; shifted pairs do not).
throughPairs : List InclusionPair -> List (Pin r) -> List (Pin r)
throughPairs pairs pins = concatMap one pairs
  where
    one : InclusionPair -> List (Pin r)
    one (EqualPair c p) = case (identName c, identName p) of
      (IsIdentName child, IsIdentName parent) =>
        map (\pn => { pinAttribute := Authored parent } pn) (filter (\pn => isAuthored child pn.pinAttribute) pins)
      _ => []
    one (ShiftedPair _) = []

-- What one relation's constraints are, as this module classifies them: its primary key (at the relation's path), each
-- declared key, each overlap key, each native and set-wise inclusion out of it and into it (directed pairs from the
-- written side to the opposite side), each with its declared disclosure, and its tuple constraints. A primary key
-- declares no disclosure (the description has none for it), so its refusal discloses nothing outside its caller's view.
data SchemaConstraint : Type where
  KeyOf : DeclPath -> Disclosure -> List String -> SchemaConstraint
  InclusionOut : DeclPath -> Disclosure -> QualName -> List InclusionPair -> SchemaConstraint
  InclusionIn : DeclPath -> Disclosure -> QualName -> List InclusionPair -> SchemaConstraint
  TupleOf : DeclPath -> SchemaConstraint

||| A relation's constraints: its primary key (at the relation's path), then every declared constraint whose role
||| touches it, each classified by an exhaustive case over ConstraintRole, so a role the catalogue gains is a compile
||| error here, never a constraint whose violation goes unclassified.
relationConstraints : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List SchemaConstraint
relationConstraints cs r =
  KeyOf (declPath (envOf cs) r) Hidden (map (identNameText . columnName cs) (neToList (primaryKey cs r)))
    :: concatMap ofRole (declarations (envOf cs) KConstraint)
  where
    outPairs : (i : ResolvedInclusion cs) -> List InclusionPair
    outPairs i = map (\pr => EqualPair (identNameText (columnName cs pr.childColumn)) (identNameText (columnName cs pr.parentColumn))) (neToList (nativePairs i))
    inPairs : (i : ResolvedInclusion cs) -> List InclusionPair
    inPairs i = map (\pr => EqualPair (identNameText (columnName cs pr.parentColumn)) (identNameText (columnName cs pr.childColumn))) (neToList (nativePairs i))
    swOut : PairedAttributes -> InclusionPair
    swOut pr = case (pr.childRead, pr.parentRead) of
      (AsValue, AsValue) => EqualPair pr.childAttribute pr.parentAttribute
      _ => ShiftedPair pr.parentAttribute
    swIn : PairedAttributes -> InclusionPair
    swIn pr = case (pr.childRead, pr.parentRead) of
      (AsValue, AsValue) => EqualPair pr.parentAttribute pr.childAttribute
      _ => ShiftedPair pr.childAttribute
    mine : Decl (envOf cs) KRelation -> Bool
    mine r' = r == r'
    relName : QualName
    relName = declName (envOf cs) r
    path : Decl (envOf cs) KConstraint -> DeclPath
    path = declPath (envOf cs)
    ofRole : Decl (envOf cs) KConstraint -> List SchemaConstraint
    ofRole d = case constraintRole cs d of
      KeyOf r' k => if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (identNameText . columnName cs) (neToList (keyColumns k)))] else []
      OverlapKeyOf r' k =>
        -- an overlap key (23P01) reveals the rows agreeing on its equality columns and its range, as a key its columns;
        -- no ON CONFLICT names it (it determines no row), so no conflict key ever absorbs it
        if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (identNameText . columnName cs) (k.equal) ++ [identNameText (columnName cs k.period)])] else []
      PartialKeyOf r' terms _ =>
        -- a key over selected rows (23505 under its partial unique index's name) reveals the selected rows agreeing on its
        -- terms; no ON CONFLICT names it (its index holds only the selected rows), so no conflict key absorbs it
        if mine r' then [KeyOf (path d) (constraintDisclosure cs d) (map (identNameText . columnName cs . keyTermCol) (neToList terms))] else []
      -- a self-referencing inclusion is both out of and into its relation
      InclusionOf _ (NativeInclusion i) =>
        (if mine (nativeChild i) then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeParent i)) (outPairs i)] else [])
        ++ (if mine (nativeParent i) then [InclusionIn (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeChild i)) (inPairs i)] else [])
      -- a set-wise inclusion's commit-time probe raises 23514 on missing parent / remaining children, revealing the
      -- paired rows of the opposite side just as a native foreign key does; claim pins carry only across equal reads
      InclusionOf _ (SetWise sw) =>
        let cols = neToList sw.columns in
        (if relName == sw.child then [InclusionOut (path d) (constraintDisclosure cs d) sw.parent (map swOut cols)] else [])
        ++ (if relName == sw.parent then [InclusionIn (path d) (constraintDisclosure cs d) sw.child (map swIn cols)] else [])
      -- Coverage reveals the other range, but it cannot propagate a pin through range equality.
      PeriodReferenceOf c p ps span =>
        let outgoing = map (\pr => EqualPair (identNameText (columnName cs pr.childColumn)) (identNameText (columnName cs pr.parentColumn))) (neToList ps)
            incoming = map (\pr => EqualPair (identNameText (columnName cs pr.parentColumn)) (identNameText (columnName cs pr.childColumn))) (neToList ps) in
        (if mine c then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) p)
                          (outgoing ++ [ShiftedPair (identNameText (columnName cs span.parentColumn))])] else [])
        ++ (if mine p then [InclusionIn (path d) (constraintDisclosure cs d) (declName (envOf cs) c)
                          (incoming ++ [ShiftedPair (identNameText (columnName cs span.childColumn))])] else [])
      -- an inclusion into an import's key: its foreign key onto the publisher's key, violated as 23503 by a child row
      -- naming no published row (the import is never written here, so never the parent side of a change)
      ImportReferenceOf c p ps =>
        if mine c then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) p)
                          (map (\pr => EqualPair (identNameText (columnName cs pr.childColumn)) (identNameText (columnName cs pr.parentColumn))) (neToList ps))]
        else []
      TupleOf r' _ => if mine r' then [TupleOf (path d)] else []
      -- a base-table tuple constraint over an accumulated column probed at commit: its violation is the probe's own refusal
      AccumulatedTupleOf _ _ => []
      -- a dense sequence owning a position is held by the stamp and the primary key: no write violates it
      DenseSequenceOf _ _ => []
      -- a tuple constraint over a derived relation its body proves: no write violates it
      FirstWriterOf _ => []
      ProvedTupleOf _ => []
      -- a tuple constraint over a derived relation probed at commit: its violation is the probe's own refusal
      ProbedTupleOf _ _ => []
      -- a denial constraint probed at commit: its violation is the probe's own refusal
      ProvedDenialOf => []
      DenialOf _ _ _ => []
      -- a key over a derived relation probed at commit: its violation is the probe's own refusal
      ProbedKeyOf _ _ => []
      -- a sequence's member group onto its owner's key is a native inclusion, violated as its foreign key; its slots are
      -- written by the program appending a member, which no caller states
      SequenceOf q => let i = q.inclusion in
        (if mine (nativeChild i) then [InclusionOut (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeParent i)) (outPairs i)] else [])
        ++ (if mine (nativeParent i) then [InclusionIn (path d) (constraintDisclosure cs d) (declName (envOf cs) (nativeChild i)) (inPairs i)] else [])
      -- a fold's accumulators are written by the program appending its members: no write violates it
      FoldOf _ => []
      -- a hierarchy: its slots' key over its members a partial unique index (23505), revealing the members agreeing on the
      -- slot as a key over selected rows does; its row law a CHECK (23514) of the row itself; its set-wise laws are its
      -- probes' own refusals
      HierarchyOf q => if mine q.relation
        then [KeyOf (path d) (constraintDisclosure cs d) (map (identNameText . columnName cs) (neToList q.slots)), TupleOf (path d)]
        else []
      ErasableLinkOf _ _ _ => []
      EraseGuardOf _ _ _ _ _ _ => []
      ActionBudgetOf _ _ => []
      NoForeignRootOf _ => []

letsClaims : RefinementEq r -> (QualName -> InsertGrant r) -> Lets r ls -> List (List (Nat, Bound r))
letsClaims _ _ NoLets = []
letsClaims eq ins (LetThen rest _ _ _ body) =
  let prev = letsClaims eq ins rest in
  inputClaimsWith eq ins prev [] body :: prev

||| The constraints one change can violate. Every change but a delete counts as touching every constraint of its
||| relation: a change may recompute filled or computed attributes beside the ones it assigns. The changed relation is
||| found once, by the change's target (relationNamed, the boundary until the IR carries its Decl); one the catalogue
||| lacks is an internal error, never a relation with no constraint to violate.
itemsOf : (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))}
       -> (QualName -> InsertGrant (rosterOf (envOf cs))) -> List (List (Nat, Bound (rosterOf (envOf cs))))
       -> Change (rosterOf (envOf cs)) ls -> Outcome (List (Item cs))
itemsOf cs ins letClaims c = case relationNamed cs rel of
  Missing => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  Found r =>
    let mine = relationConstraints cs r in
    Done (conflictKeyItems mine ++ concatMap (one r) mine)
  where
    eq : RefinementEq (rosterOf (envOf cs))
    eq = refinementEqOf (rosterOf (envOf cs))
    rel : QualName
    rel = relRefName (target c)
    site : WriteSite
    site = siteOf c
    -- A written row (an insert's, a put's, an update's new image) is pinned by its input, lets, proved `RowsAdded`
    -- inserts and guards; the stored rows a keyed change reaches (an update's or a delete's old image) by its key
    -- (Access.Terms.keyPinsWith).
    pins : List (Pin (rosterOf (envOf cs)))
    pins = case site of
      DeleteSite _ _ => keyPinsWith eq ins letClaims c
      _ => newRowPinsWith eq ins letClaims c
    reached : List (Pin (rosterOf (envOf cs)))
    reached = keyPinsWith eq ins letClaims c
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
      _ => item k d (RowsOf parent (map pairTarget pairs) (throughPairs pairs pins))
    -- A delete keeps back children; an update of a parent may too: the children of the stored row it reaches, whose
    -- pins carry through the pairs (parent, child) here.
    one _ (InclusionIn k d child pairs) = case site of
      InsertSite _ => []
      InsertOrSelectSite _ _ => []
      _ => item k d (RowsOf child (map pairTarget pairs) (throughPairs pairs reached))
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
      _ => []

-- ---------------------------------------------------------------------------------------------------------------
-- Classification

||| Roster gates enforced by the changed relation's own policy before any index or FK probe executes.
changeGates : ViewsFor {r} vs p -> QualName -> List (RosterGate r)
changeGates v changed = case insertGrant v changed of
  InsertGranted rows => rosterGates rows
  NoInsert => []

||| Whether every roster gate `needed` by `holder` is already enforced on the changed relation (`held`).
gatesCovered : List (RosterGate r) -> List (RosterGate r) -> Bool
gatesCovered held needed = all (\g => any (sameRosterGate g) held) needed

||| Whether the rows of `holder` agreeing on `cols`, pinned by `pins`, lie in the view (and, for a returned row,
||| whether all of `whole` does), given the changed relation whose own policy checks run first.
inView : ViewsFor {r} vs p -> QualName -> QualName -> (cols : List String) -> List (Pin r) -> Bool
inView v changed holder cols pins = case readGrant v holder of
  NoRead => False
  ReadGranted EveryRow => True
  ReadThroughBody => True
  -- a write's holder is never a released relation (a derived relation holds no row a write touches)
  ReadReleased _ => False
  ReadThroughImport => True
  ReadGranted rows =>
    gatesCovered (changeGates v changed) (rosterGates rows)
      && all (\b => andB (elem (attrNameText (rowBindingAttr b)) cols) (pinnedRow pins b)) (viewBindings rows)

classify : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> (it : Item cs) -> Outcome (ChannelEntry p)
classify s cs v it = case it.reveal of
  OwnRowOnly => within
  ConflictKeyUnknown => Internal (MkIce InAccessErrorChannel (Missed (LookupMember MKey (SubjectRelation it.relation))))
  RowsOf holder cols pins => if inView v it.relation holder cols pins then within else disclosed s holder
  GuardRows holder _ guardAt =>
    let allVisible = case readGrant v holder of
          ReadGranted EveryRow => True
          ReadThroughBody => True
          ReadThroughImport => True
          _ => False in
    if allVisible then within else disclosed ({ siteAt := guardAt } s) holder
  GroupRows holder group pins => if inView v it.relation holder group pins then within else refuse s (ExistenceChannel it.constraint holder)
  SelectedRow holder key pins => case leading holder of
    Found lead =>
      let q = declName (envOf cs) holder in
      if not (startsWith (map (identNameText . columnName cs) (neToList lead)) key) then refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
      else if andB (inView v it.relation q key pins) (inView v it.relation q (map (identNameText . columnName cs) (neToList (writtenColumns cs holder))) pins)
        then within
        else refuse s (ConflictSelectUnsafe it.constraint SelectDisclosed)
    _ => refuse s (ConflictSelectUnsafe it.constraint SelectOutsideLockGroup)
  where
    -- An insert-only claim must hold the same keyed clock as a mutable row. Both
    -- paths require a visible conflicting tuple and the group key as key prefix.
    leading : (r : Decl (envOf cs) KRelation) -> Lookup (NonEmpty (Column cs r))
    leading r = case definition cs r of
      BaseMutable _ lead => Found lead
      BaseInsertOnly (ClockedUnder _ lead) => Found lead
      _ => Missing

    revealed : Revealed
    revealed = case it.reveal of
      RowsOf holder cols _ => RowsAgreeing holder cols
      GuardRows holder cols _ => RowsAgreeing holder cols
      GroupRows holder group _ => RowsAgreeing holder group
      SelectedRow holder key _ => ReturnedRow (declName (envOf cs) holder) key
      _ => OwnRow
    within : Outcome (ChannelEntry p)
    within = Done (MkChannelEntry it.constraint revealed (WithinView MkViolWithinView))
    disclosed : Site -> QualName -> Outcome (ChannelEntry p)
    disclosed atSite holder = case it.disclosure of
      Disclosed => Done (MkChannelEntry it.constraint revealed (Disclosed MkDeclaredChannel))
      Hidden => refuse atSite (ExistenceChannel it.constraint holder)

||| Error-channel items for a write's pre-delete erase guards: each guard probes its blocker relation under
||| SECURITY DEFINER before any DELETE, revealing whether matching blocker rows exist unless the eraser can read every
||| row of the blocker unconditionally or the guard declares `disclosed`.
eraseGuardItems : (cs : CheckedSchema) -> List (EraseGuard (rosterOf (envOf cs))) -> Outcome (List (Item cs))
eraseGuardItems cs = gatherAll one
  where
    attrAt : Nat -> List (Attribute r) -> Lookup String
    attrAt _ [] = Missing
    attrAt Z (a :: _) = Found (attrNameText a.attributeName)
    attrAt (S k) (_ :: rest) = attrAt k rest

    one : EraseGuard (rosterOf (envOf cs)) -> Outcome (Item cs)
    one eg = case (constraintNamed cs eg.constraint, relationNamed cs eg.blocker) of
      (Found d, Found r) =>
        let as = attributes (heading (envOf cs) r)
            cols = concatMap (\pos => case attrAt pos as of { Found n => [n]; Missing => [] }) (neToList eg.blockerCols) in
        Done (MkItem (declPath (envOf cs) d) (constraintDisclosure cs d) eg.blocker (GuardRows eg.blocker cols (declAt (envOf cs) d)))
      (Missing, _) => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclConstraint eg.constraint))))
      (_, Missing) => Internal (MkIce InAccessErrorChannel (Missed (LookupDecl (MkDeclPath DeclRelation eg.blocker))))

||| Proves a write's error channel over the constraints its changes and pre-delete erase guards can violate, every refusal gathered.
export
errorChannelWithin : Site -> (cs : CheckedSchema) -> {0 views : PolicyViews (rosterOf (envOf cs))} -> ViewsFor views principal -> (ir : WriteIR (rosterOf (envOf cs))) ->
                     Outcome (ChannelDecision views principal (programPath (WriteLogical ir)) (programDigest (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
errorChannelWithin s cs v ir =
  let eq = refinementEqOf (rosterOf (envOf cs))
      ins = insertGrant v
      letClaims = letsClaims eq ins ir.lets in
  mapOutcome (ChannelsProved MkErrorChannelWithin)
    (andThen (both (mapOutcome concat (gatherAll (itemsOf cs ins letClaims) (writeChanges ir))) (eraseGuardItems cs ir.eraseGuards))
             (\(cs', gs) => gatherAll (classify s cs v) (cs' ++ gs)))
