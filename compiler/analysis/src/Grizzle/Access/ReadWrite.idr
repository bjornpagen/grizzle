||| A program inside its principal's policies (architecture 2.12), proved as three separate propositions, each indexed
||| by the principal, the program's path and the digest of the IR it was proved over, and constructed here alone:
|||
||| - `ReadsWithin`: what the caller may see. Every term the program evaluates (a read's plan at every depth, a write's
|||   inputs, guards and read-backs) is a function of the principal's Read views (Access.Terms states the theorem).
|||   A write's read-backs are reads over the state after it, and its counts are not returned (CountUnused), so
|||   nothing else of a write is seen.
||| - `ChangesWithin`: what the caller may change. Every change has its operation's grant: an insert's new rows lie in
|||   the Insert view (every binding pinned to its claim by the input or a guard), an update's columns among the
|||   Update grant's and both images in an every-row grant, a delete's old rows in an every-row Delete grant. No view
|||   of this cut reads a relation beside the one it governs, so no write can widen any principal's views (no
|||   escalation, by the views' shape, not by a check).
||| - ErrorChannelWithin (Access.ErrorChannel): what a refused write may reveal.
|||
||| An update or a delete under a claim-bound grant, and a cascading inclusion dependency, are refused NotImplemented:
||| their old images' filter is Lower.Write's, which does not exist yet, so this module never claims it.
module Grizzle.Access.ReadWrite

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.SetWise
import Grizzle.Access.Views
import Grizzle.Access.Terms

%default total

||| What a proof touches (the confinement of a program).
public export
data Touch : Type where
  TouchRead : QualName -> (cols : List String) -> Touch
  TouchInsert : QualName -> Touch
  TouchUpdate : QualName -> (cols : List String) -> Touch
  TouchDelete : QualName -> Touch

||| The caller sees only what its Read views determine. Constructed here alone.
export
data ReadsWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkReadsWithin : ReadsWithin vs pr pa d

||| Every change the program makes is within its operation's grant. Constructed here alone.
export
data ChangesWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkChangesWithin : ChangesWithin vs pr pa d

||| What a proved read reports: the claim-bound relations it reads and what it touches.
public export
record ReadReport where
  constructor MkReadReport
  claimBoundReads : List QualName
  readTouches : List Touch

||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is in an
||| every-row grant in this cut, so no old image needs a filter and no update hands a row out of view).
public export
record WritePlan where
  constructor MkWritePlan
  report : ReadReport
  changeTouches : List Touch

public export
data ReadsDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ReadsProved : (0 ok : ReadsWithin vs p pa d) -> ReadReport -> ReadsDecision vs p pa d

public export
data WritesDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  WritesProved : (0 sees : ReadsWithin vs p pa d) -> (0 changes : ChangesWithin vs p pa d) -> WritePlan ->
                 WritesDecision vs p pa d

touchesOf : Reading -> List Touch
touchesOf r = map (\(q, cs) => TouchRead q cs) (mapToList r.readColumns)

reportOf : Reading -> ReadReport
reportOf r = MkReadReport r.claimBound (touchesOf r)

||| Proves what a read program's caller sees.
export
readsWithin : (sp : RosterSpell r) -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s v (programTerms (ReadLogical ir)))

-- ---------------------------------------------------------------------------------------------------------------
-- Changes

||| A relation read in full: an every-row Read grant of every attribute.
readsWhole : Site -> ViewsFor {r} vs p -> QualName -> List String -> Outcome ()
readsWhole s v rel heading = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted cols EveryRow => case missingFrom heading cols of
    [] => Done ()
    (a :: as) => refuse s (ReadOutsideView rel (MissingAttributes (MkNonEmpty a as)) 0)
  ReadGranted _ (ClaimBound _) => notYet s ClaimBoundReadOldImage
  ReadThroughBody cols => case missingFrom heading cols of
    [] => Done ()
    (a :: as) => refuse s (ReadOutsideView rel (MissingAttributes (MkNonEmpty a as)) 0)
  -- a write never reads a released relation: the release is the reader owner's entry alone
  ReadReleased _ => refuse s (NoReadPolicy rel)
  -- a write runs as its writer role, which reads no barrier view: an import is read by programs alone
  ReadThroughImport _ => refuse s (NoReadPolicy rel)

||| Columns of a relation a write's statements read, within the principal's read grant: the write function runs them as
||| the principal's writer role, whose SELECT is exactly that grant (Ddl.Access), so a column outside it is refused here,
||| never granted. The rows are the grant's and the key's: Access.ErrorChannel proves a probe's holder rows in view.
readsColumns : Site -> ViewsFor {r} vs p -> QualName -> List String -> Outcome ()
readsColumns s v rel cols = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted granted _ => case missingFrom cols granted of
    [] => Done ()
    (a :: as) => refuse s (ReadOutsideView rel (MissingAttributes (MkNonEmpty a as)) 0)
  ReadThroughBody granted => case missingFrom cols granted of
    [] => Done ()
    (a :: as) => refuse s (ReadOutsideView rel (MissingAttributes (MkNonEmpty a as)) 0)
  -- a write never reads a released relation: the release is the reader owner's entry alone
  ReadReleased _ => refuse s (NoReadPolicy rel)
  -- a write runs as its writer role, which reads no barrier view: an import is read by programs alone
  ReadThroughImport _ => refuse s (NoReadPolicy rel)

||| What an insert's statements read beside the rows it writes (Plan.Catalogue): its relation whole (ON CONFLICT on its
||| key, and the replay probe comparing the stored row of a submitted key), and each parent's columns a probe of an
||| inclusion out of it reads (a native foreign key's paired columns; a set-wise check's, with the parent's
||| selection), each a read touch.
insertReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List String -> Outcome (List Touch)
insertReads s cs v r heading =
  let reads = (declName (envOf cs) r, heading) :: concatMap parentReads (inclusionsOut cs r) in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads)) (allOf (map (\(q, cols) => readsColumns s v q cols) reads))
  where
    selectionReads : SideFilter -> List String
    selectionReads EveryRowOf = []
    selectionReads (Filtered _ rs) = map fst (neToList rs)
    parentReads : CheckedInclusion cs -> List (QualName, List String)
    parentReads (NativeInclusion i) = [(declName (envOf cs) (nativeParent i), map (\pr => userNameText (columnName cs pr.parentColumn)) (neToList (nativePairs i)))]
    parentReads (SetWise sw) = [(sw.parent, nub (map snd (neToList sw.columns) ++ selectionReads sw.parentRows))]

||| An insert's new rows in the Insert view: every binding pinned to its claim.
insertWithin : Site -> ViewsFor {r} vs p -> QualName -> List (Pin r) -> Outcome ()
insertWithin s v rel pins = case insertGrant v rel of
  NoInsert => refuse s (NoWritePolicy rel WriteInsert)
  InsertGranted EveryRow => Done ()
  InsertGranted (ClaimBound bs) => case filter (not . pinned pins) (neToList bs) of
    [] => Done ()
    (b :: rest) => refuse s (ImageOutside rel InsertedRow (MkNonEmpty (bindingText b) (map bindingText rest)))

||| An update's columns among an every-row Update grant's.
updateWithin : Site -> ViewsFor {r} vs p -> QualName -> List String -> Outcome ()
updateWithin s v rel set = case updateGrant v rel of
  NoUpdate => refuse s (NoWritePolicy rel WriteUpdate)
  UpdateGranted (MkUpdateView cols EveryRow EveryRow) => case missingFrom set cols of
    [] => Done ()
    (a :: as) => refuse s (AttributesOutside rel UpdateAttributes (MkNonEmpty a as))
  UpdateGranted _ => notYet s ClaimBoundOldImage

deleteWithin : Site -> ViewsFor {r} vs p -> QualName -> Outcome ()
deleteWithin s v rel = case deleteGrant v rel of
  NoDelete => refuse s (NoWritePolicy rel WriteDelete)
  DeleteGranted EveryRow => Done ()
  DeleteGranted (ClaimBound _) => notYet s ClaimBoundOldImage

||| A change of a relation some inclusion dependency cascades from (a delete, or an update of the referenced
||| attributes): refused (the check decides RestrictChildren for every inclusion today; a cascade's children are not
||| proved in this cut). The inclusions into the relation are the catalogue's, each with its nativeAction.
noCascade : Site -> (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> Outcome ()
noCascade s cs r = allOf (map one (inclusionsIn cs r))
  where
    one : CheckedInclusion cs -> Outcome ()
    one (NativeInclusion i) = case nativeAction i of
      CascadeChildren => notYet s ChangeUnderCascade
      RestrictChildren => Done ()
    one (SetWise _) = Done ()

||| An assignment's terms read only the input row; a call among them is refused (its reads are unknown). A term that may
||| raise reveals no hidden row here: the input row it reads is itself read-checked by the program's terms.
assignmentCalls : Site -> Assignment {r} ctx fs -> Outcome ()
assignmentCalls _ AssignNil = Done ()
assignmentCalls s (AssignFrom e rest) = case effectsOf e of
  CallsFunction => notYet s CallWhereAccessProofReads
  MayRaise => assignmentCalls s rest
  Pure => assignmentCalls s rest
assignmentCalls s (AssignFilled rest) = assignmentCalls s rest
assignmentCalls s (AssignStamped _ rest) = assignmentCalls s rest
assignmentCalls s (AssignChecked e rest) = case effectsOf e of
  CallsFunction => notYet s CallWhereAccessProofReads
  MayRaise => assignmentCalls s rest
  Pure => assignmentCalls s rest
assignmentCalls s (AssignNow _ rest) = assignmentCalls s rest
assignmentCalls s (AssignKept rest) = assignmentCalls s rest

||| One change against its operation's grant, with its touches. Its relation is found once, by the change's target
||| (relationNamed, the boundary until the IR carries its Decl); a changed relation the catalogue lacks is the
||| pipeline's bug.
changeWithin : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Change (rosterOf (envOf cs)) -> Outcome (List Touch)
changeWithin s cs v c = case relationNamed cs rel of
  Missing => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  Found r => mapOutcome fst (both (bySite r (siteOf c)) (allOf [assignmentCalls s (assignment c), noCascade s cs r]))
  where
    heading : List String
    heading = map (attrNameText . attributeName) (attributes (targetHeading c))
    rel : QualName
    rel = relRefName (target c)
    bySite : Decl (envOf cs) KRelation -> WriteSite -> Outcome (List Touch)
    bySite r (InsertSite _) = mapOutcome (\(_, reads) => TouchInsert rel :: reads)
      (both (insertWithin s v rel (newRowPins c)) (insertReads s cs v r heading))
    -- DO SELECT returns the stored row: Access.ErrorChannel decides that every attribute of it is in view.
    bySite r (InsertOrSelectSite _ _) = mapOutcome (\(_, reads) => TouchInsert rel :: reads)
      (both (insertWithin s v rel (newRowPins c)) (insertReads s cs v r heading))
    bySite _ (PutSite _ _ set0) = let set = map attrNameText set0 in mapOutcome (const [TouchInsert rel, TouchUpdate rel set])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel set, readsWhole s v rel heading])
    bySite _ (UpdateSite _ set0 _) = let set = map attrNameText set0 in mapOutcome (const [TouchUpdate rel set]) (allOf [updateWithin s v rel set, readsWhole s v rel heading])
    bySite _ (DeleteSite _ _) = mapOutcome (const [TouchDelete rel]) (allOf [deleteWithin s v rel, readsWhole s v rel heading])

||| Proves what a write's caller sees and what it changes, every refusal gathered.
export
writesWithin : Site -> (cs : CheckedSchema) -> {0 views : PolicyViews (rosterOf (envOf cs))} -> ViewsFor views principal -> (ir : WriteIR (rosterOf (envOf cs))) ->
               Outcome (WritesDecision views principal (programPath (WriteLogical ir)) (programDigest (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
writesWithin s cs v ir =
  mapOutcome (\(r, ts) => WritesProved MkReadsWithin MkChangesWithin (MkWritePlan (reportOf r) (concat ts)))
    (both (readingOf s v (programTerms (WriteLogical ir))) (gatherAll (changeWithin s cs v) (writeChanges ir)))
