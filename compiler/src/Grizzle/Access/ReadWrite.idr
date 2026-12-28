||| A program inside its principal's policies (architecture 2.12), proved as three separate propositions, each indexed
||| by the principal, the program's path and the digest of the IR it was proved over, and constructed here alone:
|||
||| - `ReadsWithin`: what the caller may see. Every term the program evaluates (a read's plan at every depth, a write's
|||   inputs, guards and read-backs) is a function of the principal's Read views (Access.Terms states the theorem).
|||   A write's read-backs are reads over the state after it, and its counts are not returned (CountUnused), so
|||   nothing else of a write is seen.
||| - `ChangesWithin`: what the caller may change. Every change has its operation's grant: an insert's new rows lie in
|||   the Insert view (every binding pinned to its claim by the input or a guard); a keyed change (a put, an update, a
|||   delete) reaches the stored row its key names, so its old image holds the pins of the key's attributes
|||   (Access.Terms.keyPins) and lies in the grant's rows when they hold every binding, and its new image holds the
|||   pins of the attributes it writes. An update's columns lie among the Update grant's; the stored row it reaches is
|||   read whole within the Read grant the same way. A bound attribute the key does not pin leaves the old image
|||   unproved: the change is refused at compile (ImageOutside), never filtered at run time. Non-escalation is proved by
|||   construction and an explicit compile-time check (`noRosterEscalation`): non-roster views read no relation beside
|||   the one they govern, and any principal governed by a `RosterBound` view referencing roster relation `R` is refused
|||   at compile time (`RosterEscalation`, GZ0720) if any write program it serves inserts, puts, updates or deletes `R`
|||   or a member of a sequence or counted family `R` owns (a member's change moves `R`'s accumulators, which a gate
|||   may bind), so no principal's writes can widen any of its own views.
||| - ErrorChannelWithin (Access.ErrorChannel): what a refused write may reveal.
|||
||| A cascading inclusion dependency is refused NotImplemented: a cascade's children are not proved in this cut.
module Grizzle.Access.ReadWrite

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Claim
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
  TouchRead : QualName -> (cols : List AttrName) -> Touch
  ||| An insert of rows of the relation: every attribute of its heading (its statement names the row whole).
  TouchInsert : QualName -> (cols : List AttrName) -> Touch
  TouchUpdate : QualName -> (cols : List AttrName) -> Touch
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

||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is proved in
||| its grant's rows by its key's pins, so no old image needs a filter and no update hands a row out of view).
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

mutual
  ||| Every relation of a nested plan checked with its parent rows' proved claim bindings carried into each child's
  ||| correlation context (`parentClaims :: cenv`).
  nestedReading : Site -> RefinementEq r -> ViewsFor {r} views p -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
               -> NestedPlan {r} renv cenv t -> Outcome Reading
  nestedReading s eq v renv cenv (MkNestedPlan root _ kids) =
    let (rootRead, parentClaims) = termReadingAndClaims s eq (readGrant v) (insertGrant v) renv cenv root in
    mapOutcome (uncurry joinReading)
      (both rootRead (childrenReading s eq v renv (parentClaims :: cenv) kids))

  childrenReading : Site -> RefinementEq r -> ViewsFor {r} views p -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
                 -> Children {r} renv ctx cs -> Outcome Reading
  childrenReading _ _ _ _ _ NoChildren = Done nothingRead
  childrenReading s eq v renv ctx (Child _ _ plan rest) =
    mapOutcome (uncurry joinReading)
      (both (nestedReading s eq v renv ctx plan)
            (childrenReading s eq v renv ctx rest))

||| Proves what a read program's caller sees.
export
readsWithin : (sp : RosterSpell r) -> RefinementEq r -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ eq s v ir =
  mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r))
    (andThen (nestedReading s eq v [] [] (readPlan ir)) (finishReading s))

-- ---------------------------------------------------------------------------------------------------------------
-- Changes

||| The stored rows a keyed change reaches read in full (the row its key reaches, every attribute): a Read grant whose
||| rows hold them, each binding of a claim-bound grant pinned by `reached` (the pins every reached row holds,
||| Access.Terms.keyPins), so whether a row stands at the key, and what it holds, is a fact of the view.
readsWhole : Site -> ViewsFor {r} vs p -> QualName -> List (Pin r) -> Outcome ()
readsWhole s v rel reached = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted rows => case map rowBindingText (unpinned reached rows) of
    [] => Done ()
    (c :: cs) => refuse s (ReadOutsideView rel (MissingConditions InRead (MkNonEmpty c cs)) 0)
  ReadThroughBody => Done ()
  -- a write never reads a released relation: the release is the reader owner's entry alone
  ReadReleased _ => refuse s (NoReadPolicy rel)
  -- a write runs as its writer role, which reads no barrier view: an import is read by programs alone
  ReadThroughImport => refuse s (NoReadPolicy rel)

||| A relation a write's statements read: one the principal reaches. The write function runs them as the principal's
||| writer role, whose SELECT is exactly the columns its programs read (Ddl.Access, from these touches). The rows are
||| the view's and the key's: Access.ErrorChannel proves a probe's holder rows in view.
readsColumns : Site -> ViewsFor {r} vs p -> QualName -> Outcome ()
readsColumns s v rel = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted _ => Done ()
  ReadThroughBody => Done ()
  -- a write never reads a released relation: the release is the reader owner's entry alone
  ReadReleased _ => refuse s (NoReadPolicy rel)
  -- a write's inclusion into an imported relation is probed in its law judge (InternalsRole) over the consumer
  -- law barrier view; Access.Privileges drops imported relations from writer grants
  ReadThroughImport => Done ()

-- A set-wise check's attribute of relation `q`, which Check.Schema.SetWise holds by its author's text: the attribute it
-- names (admission resolved each against the relation, so a text no author's name spells is an internal error).
authoredOf : QualName -> String -> Outcome AttrName
authoredOf q t = case identName t of
  IsIdentName u => Done (Authored u)
  NotIdentName _ => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclRelation q)))))

-- A parent's columns read by an inclusion probe out of `r`.
parentReadsOf : (cs : CheckedSchema) -> CheckedInclusion cs -> Outcome (QualName, List AttrName)
parentReadsOf cs (NativeInclusion i) =
  Done (declName (envOf cs) (nativeParent i), map (\pr => Authored (columnName cs pr.parentColumn)) (neToList (nativePairs i)))
parentReadsOf _ (SetWise sw) =
  andThen (gatherAll (authoredOf sw.parent . (.parentAttribute)) (neToList sw.columns)) $ \paired =>
  mapOutcome (\sel => (sw.parent, nub (paired ++ sel))) (sideReads sw.parent sw.parentRows)
  where
    sideReads : QualName -> SideFilter -> Outcome (List AttrName)
    sideReads _ EveryRowOf = Done []
    sideReads q (Filtered _ rs) = gatherAll (authoredOf q . fst) (neToList rs)

||| What an insert's statements read beside the rows it writes (Plan.Catalogue): its relation whole (ON CONFLICT on its
||| key, and the replay probe comparing the stored row of a submitted key), and each parent's columns a probe of an
||| inclusion out of it reads (a native foreign key's paired columns; a set-wise check's, with the parent's
||| selection), each a read touch. A set-wise check's probe locks its parent in the law's judge, the internals role's
||| (Lower.Program's maintenanceObjects grants it the row mark's UPDATE), so the writer touches no lock.
insertReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List AttrName -> Outcome (List Touch)
insertReads s cs v r heading =
  andThen (gatherAll (parentReadsOf cs) (inclusionsOut cs r)) $ \parents =>
  let reads = (declName (envOf cs) r, heading) :: parents in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads))
    (allOf (map (\(q, _) => readsColumns s v q) reads))

||| What an update's statements read beside the rows it writes: its relation whole, and each outgoing inclusion's parent
||| columns whose child side (paired columns or child selection) intersects the columns the update sets (`set`), matching
||| the commit-time arrivals probes Plan.Catalogue emits for UpdateOp.
updateReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List AttrName -> List AttrName -> Outcome (List Touch)
updateReads s cs v r heading set =
  andThen (gatherAll (parentReadsOf cs) (filter (touches set) (inclusionsOut cs r))) $ \parents =>
  let reads = (declName (envOf cs) r, heading) :: parents in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads))
    (allOf (map (\(q, _) => readsColumns s v q) reads))
  where
    touchesName : List AttrName -> IdentNameCheck -> Bool
    touchesName cols (IsIdentName nm) = any (isAuthored nm) cols
    touchesName _ (NotIdentName _) = False
    touchesFilter : List AttrName -> SideFilter -> Bool
    touchesFilter _ EveryRowOf = False
    touchesFilter cols (Filtered _ rs) = any (\(nm, _) => touchesName cols (identName nm)) (neToList rs)
    touches : List AttrName -> CheckedInclusion cs -> Bool
    touches cols (NativeInclusion i) =
      any (\pr => elem (Authored (columnName cs pr.childColumn)) cols) (neToList (nativePairs i))
    touches cols (SetWise sw) =
      any (\pr => touchesName cols (identName pr.childAttribute)) (neToList sw.columns)
        || touchesFilter cols sw.childRows

||| What a delete's commit-time probes read and lock beside its own relation, for each set-wise check into it whose probes
||| lock it (Plan.Catalogue's leavers' probe): the child's paired and key columns, its rows at the values the delete
||| removes; the child a relation the principal reads. The parent rows the probe locks it locks in the law's judge,
||| never as the writer.
leaverTouches : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> Outcome (List Touch)
leaverTouches s cs v r = mapOutcome concat (gatherAll one (inclusionsIn cs r))
  where
    one : CheckedInclusion cs -> Outcome (List Touch)
    one (NativeInclusion _) = Done []
    one (SetWise sw) = case sw.probes of
      ProbeBothWays _ _ _ => case relationNamed cs sw.child of
        Found c =>
          let keyCols = map (\col => Authored (columnName cs col)) (neToList (primaryKey cs c)) in
          andThen (gatherAll (authoredOf sw.child . (.childAttribute)) (neToList sw.columns)) $ \paired =>
          mapOutcome (const [TouchRead sw.child (nub (paired ++ keyCols))]) (readsColumns s v sw.child)
        Missing => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupDecl (MkDeclPath DeclRelation sw.child))))
      _ => Done []

||| A row image in a view's rows: every binding held by the pins every row of the image holds, else refused as outside
||| the view, naming each binding the image does not state.
imageWithin : Site -> QualName -> WriteImage -> List (Pin r) -> ViewRows r -> Outcome ()
imageWithin s rel image pins rows = case unpinned pins rows of
  [] => Done ()
  (b :: rest) => refuse s (ImageOutside rel image (MkNonEmpty (rowBindingText b) (map rowBindingText rest)))

||| An insert's new rows in the Insert view: every binding pinned to its claim.
insertWithin : Site -> ViewsFor {r} vs p -> QualName -> List (Pin r) -> Outcome ()
insertWithin s v rel pins = case insertGrant v rel of
  NoInsert => refuse s (NoWritePolicy rel WriteInsert)
  InsertGranted rows => imageWithin s rel InsertedRow pins rows

||| An update (or a put's replacement), its old image (the stored row its key reaches, holding `reached`) and its new
||| image (holding `written`) both in the view's rows. A bound attribute the key does not pin leaves the old image
||| unproved: refused at compile, never filtered at run time.
updateWithin : Site -> ViewsFor {r} vs p -> QualName -> (reached : List (Pin r)) -> (written : List (Pin r)) -> Outcome ()
updateWithin s v rel reached written = case updateGrant v rel of
  NoUpdate => refuse s (NoWritePolicy rel WriteUpdate)
  UpdateGranted rows =>
    allOf [ imageWithin s rel (UpdatedRow OldImage) reached rows
          , imageWithin s rel (UpdatedRow NewImage) written rows ]

||| A delete's old image (the stored rows its key reaches, holding `reached`) in the Delete grant's rows.
deleteWithin : Site -> ViewsFor {r} vs p -> QualName -> (reached : List (Pin r)) -> Outcome ()
deleteWithin s v rel reached = case deleteGrant v rel of
  NoDelete => refuse s (NoWritePolicy rel WriteDelete)
  DeleteGranted rows => imageWithin s rel DeletedRow reached rows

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
assignmentCalls : RefinementEq r -> Site -> Assignment {r} ctx fs -> Outcome ()
assignmentCalls _ _ AssignNil = Done ()
assignmentCalls eq s (AssignFrom e rest) = case effectsOf eq e of
  CallsFunction => notYet s CallWhereAccessProofReads
  MayRaise => assignmentCalls eq s rest
  Pure => assignmentCalls eq s rest
assignmentCalls eq s (AssignFilled rest) = assignmentCalls eq s rest
assignmentCalls eq s (AssignStamped _ rest) = assignmentCalls eq s rest
assignmentCalls eq s (AssignChecked e rest) = case effectsOf eq e of
  CallsFunction => notYet s CallWhereAccessProofReads
  MayRaise => assignmentCalls eq s rest
  Pure => assignmentCalls eq s rest
assignmentCalls eq s (AssignNow _ rest) = assignmentCalls eq s rest
assignmentCalls eq s (AssignKept rest) = assignmentCalls eq s rest

||| An update program's lets checked in order, returning their output column claims (latest first, matching `ls`)
||| beside their combined reading.
letsReading : Site -> RefinementEq r -> ViewsFor {r} views p -> Lets r ls -> (List (List (Nat, Bound r)), Outcome Reading)
letsReading _ _ _ NoLets = ([], Done nothingRead)
letsReading s eq v (LetThen rest _ _ _ body) =
  let (prevClaims, prevRead) = letsReading s eq v rest
      (bodyRead, bodyClaims) = termReadingAndClaims s eq (readGrant v) (insertGrant v) prevClaims [] body in
  (bodyClaims :: prevClaims, mapOutcome (uncurry joinReading) (both prevRead bodyRead))

||| Compile-time non-escalation check: a principal governed by any `RosterBound` view referencing `rel` may not hold any
||| write change (insert, put, update or delete) that writes `rel`: one targeting it, or one targeting a member of a
||| family it owns (`changeWithin` asks this of every relation the change writes).
noRosterEscalation : Site -> ViewsFor {r} vs p -> QualName -> Outcome ()
noRosterEscalation s v rel = case rosterGovernedBy v rel of
  Found governed => refuse s (RosterEscalation rel governed)
  Missing => Done ()

||| Output column claims of an update program's lets (latest first, matching `ls`), so post-Opt checking of read-backs
||| and split-let consumers preserves claim pins carried through `#splitN` rows.
export
letClaimsOf : RefinementEq r -> ViewsFor {r} views p -> Lets r ls -> List (List (Nat, Bound r))
letClaimsOf _ _ NoLets = []
letClaimsOf eq v (LetThen rest _ _ _ body) =
  let prev = letClaimsOf eq v rest in
  inputClaimsWith eq (insertGrant v) prev [] body :: prev

||| One change against its operation's grant, with its touches. Its relation is found once, by the change's target
||| (relationNamed, the boundary until the IR carries its Decl); a changed relation the catalogue lacks is the
||| pipeline's bug.
changeWithin : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> ViewsFor vs p -> List (List (Nat, Bound (rosterOf (envOf cs)))) -> Change (rosterOf (envOf cs)) ls -> Outcome (List Touch)
changeWithin s cs v letClaims c = case relationNamed cs rel of
  Missing => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  Found r => mapOutcome fst (both (bySite r (siteOf c)) (allOf (map (noRosterEscalation s v) (rel :: owners r) ++ [assignmentCalls (refinementEqOf (rosterOf (envOf cs))) s (assignment c), noCascade s cs r])))
  where
    -- the relations a change of `r` writes beside `r`: the owner of each sequence or counted family `r` is a member of,
    -- its count and fold ends advanced by the member's change (Ddl.Access.appendObjects grants the writer exactly
    -- these, by the same `memberSequences`; a hierarchy's owner is `r` itself)
    owners : Decl (envOf cs) KRelation -> List QualName
    owners r = map (\q => declName (envOf cs) q.owner) (memberSequences cs r)
    heading : List AttrName
    heading = map attributeName (attributes (targetHeading c))
    rel : QualName
    rel = relRefName (target c)
    eq : RefinementEq (rosterOf (envOf cs))
    eq = refinementEqOf (rosterOf (envOf cs))
    newPins : List (Pin (rosterOf (envOf cs)))
    newPins = newRowPinsWith eq (insertGrant v) letClaims c
    oldPins : List (Pin (rosterOf (envOf cs)))
    oldPins = keyPinsWith eq (insertGrant v) letClaims c
    bySite : Decl (envOf cs) KRelation -> WriteSite -> Outcome (List Touch)
    bySite r (InsertSite _) = mapOutcome (\(_, reads) => TouchInsert rel heading :: reads)
      (both (insertWithin s v rel newPins) (insertReads s cs v r heading))
    -- DO SELECT returns the stored row: Access.ErrorChannel decides that every attribute of it is in view.
    bySite r (InsertOrSelectSite _ _) = mapOutcome (\(_, reads) => TouchInsert rel heading :: reads)
      (both (insertWithin s v rel newPins) (insertReads s cs v r heading))
    -- a put inserts its new row where its key holds none and replaces the stored row where one does: the new row in the
    -- view, the replacement an update of that row, which is read whole (ON CONFLICT DO UPDATE and its replay), plus
    -- every parent read an insert's inclusion probes make (insertReads); an update and a delete read their relation
    -- whole too (each locates its rows by the key), so each reads every attribute
    bySite r (PutSite _ _ set) = mapOutcome (\(_, reads) => TouchInsert rel heading :: TouchUpdate rel set :: reads)
      (both (allOf [insertWithin s v rel newPins, updateWithin s v rel oldPins newPins, readsWhole s v rel oldPins])
            (insertReads s cs v r heading))
    bySite r (UpdateSite _ set _) = mapOutcome (\(_, reads) => TouchUpdate rel set :: reads)
      (both (allOf [updateWithin s v rel oldPins newPins, readsWhole s v rel oldPins])
            (updateReads s cs v r heading set))
    bySite r (DeleteSite _ _) = mapOutcome (\(_, leavers) => [TouchDelete rel, TouchRead rel heading] ++ leavers)
      (both (allOf [deleteWithin s v rel oldPins, readsWhole s v rel oldPins]) (leaverTouches s cs v r))

||| Proves what a write's caller sees and what it changes, every refusal gathered.
export
writesWithin : Site -> (cs : CheckedSchema) -> {0 views : PolicyViews (rosterOf (envOf cs))} -> ViewsFor views principal -> (ir : WriteIR (rosterOf (envOf cs))) ->
               Outcome (WritesDecision views principal (programPath (WriteLogical ir)) (programDigest (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
writesWithin s cs v ir =
  let eq = refinementEqOf (rosterOf (envOf cs))
      (letClaims, letsRead) = letsReading s eq v ir.lets
      changesRead = mapOutcome joinAll (gatherAll (changeRead eq letClaims) (writeChanges ir))
      backsRead = mapOutcome joinAll (gatherAll (\(MkReadBack _ _ p) => nestedReading s eq v letClaims [] p) (readBacks ir))
      preRead = mapOutcome joinAll (gatherAll (\a => termReadingWith s eq (readGrant v) (insertGrant v) [] [] a.preRel) ir.preState)
      armsRead = mapOutcome joinAll (gatherAll (\a => termReadingWith s eq (readGrant v) (insertGrant v) [] [] a.armRel) (answerArms ir.outcome))
      totalRead = andThen (mapOutcome (\(a, (b, (c, (d, e)))) => joinReading a (joinReading b (joinReading c (joinReading d e))))
                             (both letsRead (both changesRead (both backsRead (both preRead armsRead)))))
                          (finishReading s) in
  mapOutcome (\(r, ts) => WritesProved MkReadsWithin MkChangesWithin (MkWritePlan (reportOf r) (concat ts)))
    (both totalRead (gatherAll (changeWithin s cs v letClaims) (writeChanges ir)))
  where
    changeRead : RefinementEq (rosterOf (envOf cs)) -> List (List (Nat, Bound (rosterOf (envOf cs)))) -> Change (rosterOf (envOf cs)) ir.letEnv -> Outcome Reading
    changeRead eq letClaims c =
      let (inRead, inClaims) = termReadingAndClaims s eq (readGrant v) (insertGrant v) letClaims [] (input c)
          guardsRead = mapOutcome joinAll (gatherAll (\g => termReadingWith s eq (readGrant v) (insertGrant v) [] [inClaims] (predBody g)) (guards c)) in
      mapOutcome (uncurry joinReading) (both inRead guardsRead)
