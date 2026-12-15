||| A program inside its principal's policies (architecture 2.12), proved as three separate propositions, each indexed
||| by the principal, the program's path and the digest of the IR it was proved over, and constructed here alone:
|||
||| - `ReadsWithin`: what the caller may see. Every term the program evaluates (a read's plan at every depth, a write's
|||   inputs, guards and read-backs) is a function of the principal's Read views (Access.Terms states the theorem).
|||   A write's read-backs are reads over the state after it, and its counts are not returned (CountUnused), so
|||   nothing else of a write is seen.
||| - `ChangesWithin`: what the caller may change. Every change has its operation's grant: an insert's new rows lie in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
|||   the Insert view (every binding pinned to its claim by the input or a guard), an update's columns among the
|||   Update grant's and both images in an every-row grant, a delete's old rows in an every-row Delete grant. No view
|||   of this cut reads a relation beside the one it governs, so no write can widen any principal's views (no
|||   escalation, by the views' shape, not by a check).
||| - ErrorChannelWithin (Access.ErrorChannel): what a refused write may reveal.
|||
||| An update or a delete under a claim-bound grant, and a cascading inclusion dependency, are refused NotImplemented:
||| their old images' filter is Lower.Write's, which does not exist yet, so this module never claims it.
module Grizzle.Access.ReadWrite

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||   the Insert view (every binding pinned to its claim by the input or a guard); a keyed change (a put, an update, a
|||   delete) reaches the stored row its key names, so its old image holds the pins of the key's attributes
|||   (Access.Terms.keyPins) and lies in the grant's rows when they hold every binding, and its new image holds the
|||   pins of the attributes it writes. An update's columns lie among the Update grant's; the stored row it reaches is
|||   read whole within the Read grant the same way. A bound attribute the key does not pin leaves the old image
|||   unproved: the change is refused at compile (ImageOutside), never filtered at run time. No view of this cut reads
|||   a relation beside the one it governs, so no write can widen any principal's views (no escalation, by the views'
|||   shape, not by a check).
||| - ErrorChannelWithin (Access.ErrorChannel): what a refused write may reveal.
|||
||| A cascading inclusion dependency is refused NotImplemented: a cascade's children are not proved in this cut.
module Grizzle.Access.ReadWrite

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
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
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Build
import Grizzle.Check.Schema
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
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.SetWise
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

||| What a proof touches (the confinement of a program).
public export
data Touch : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  TouchRead : QualName -> (cols : List String) -> Touch
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TouchInsert : QualName -> Touch
=======
  ||| An insert of rows of the relation: every attribute of its heading (its statement names the row whole).
  TouchInsert : QualName -> (cols : List String) -> Touch
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  TouchUpdate : QualName -> (cols : List String) -> Touch
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TouchRead : QualName -> (cols : List AttrName) -> Touch
  ||| An insert of rows of the relation: every attribute of its heading (its statement names the row whole).
  TouchInsert : QualName -> (cols : List AttrName) -> Touch
  TouchUpdate : QualName -> (cols : List AttrName) -> Touch
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TouchDelete : QualName -> Touch

||| The caller sees only what its Read views determine. Constructed here alone.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ReadsWithin : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
=======
data ReadsWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ReadsWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ReadsWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ReadsWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkReadsWithin : ReadsWithin vs pr pa d

||| Every change the program makes is within its operation's grant. Constructed here alone.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ChangesWithin : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
=======
data ChangesWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ChangesWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ChangesWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ChangesWithin : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkChangesWithin : ChangesWithin vs pr pa d

||| What a proved read reports: the claim-bound relations it reads and what it touches.
public export
record ReadReport where
  constructor MkReadReport
  claimBoundReads : List QualName
  readTouches : List Touch

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is in an
||| every-row grant in this cut, so no old image needs a filter and no update hands a row out of view).
=======
||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is proved in
||| its grant's rows by its key's pins, so no old image needs a filter and no update hands a row out of view).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is proved in
||| its grant's rows by its key's pins, so no old image needs a filter and no update hands a row out of view).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is proved in
||| its grant's rows by its key's pins, so no old image needs a filter and no update hands a row out of view).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| What Lower.Write states and the policy review lists, per write: the changes' touches (every old image is proved in
||| its grant's rows by its key's pins, so no old image needs a filter and no update hands a row out of view).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record WritePlan where
  constructor MkWritePlan
  report : ReadReport
  changeTouches : List Touch

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ReadsDecision : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ReadsProved : (0 ok : ReadsWithin vs p pa d) -> ReadReport -> ReadsDecision vs p pa d

public export
data WritesDecision : (0 views : PolicyViews) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data ReadsDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ReadsProved : (0 ok : ReadsWithin vs p pa d) -> ReadReport -> ReadsDecision vs p pa d

public export
data WritesDecision : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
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
  WritesProved : (0 sees : ReadsWithin vs p pa d) -> (0 changes : ChangesWithin vs p pa d) -> WritePlan ->
                 WritesDecision vs p pa d

touchesOf : Reading -> List Touch
touchesOf r = map (\(q, cs) => TouchRead q cs) (mapToList r.readColumns)

reportOf : Reading -> ReadReport
reportOf r = MkReadReport r.claimBound (touchesOf r)

||| Proves what a read program's caller sees.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readsWithin : Site -> ViewsFor views principal -> (ir : ReadIR) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest (ReadLogical ir)))
readsWithin s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s v (programTerms (ReadLogical ir)))
=======
readsWithin : (sp : RosterSpell r) -> RefinementEq r -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ eq s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s eq v (programTerms (ReadLogical ir)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readsWithin : (sp : RosterSpell r) -> RefinementEq r -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ eq s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s eq v (programTerms (ReadLogical ir)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readsWithin : (sp : RosterSpell r) -> RefinementEq r -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ eq s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s eq v (programTerms (ReadLogical ir)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readsWithin : (sp : RosterSpell r) -> RefinementEq r -> Site -> ViewsFor {r} views principal -> (ir : ReadIR r) ->
              Outcome (ReadsDecision views principal (programPath (ReadLogical ir)) (programDigest sp (ReadLogical ir)))
readsWithin _ eq s v ir = mapOutcome (\r => ReadsProved MkReadsWithin (reportOf r)) (readingOf s eq v (programTerms (ReadLogical ir)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Changes

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A relation read in full: an every-row Read grant of every attribute.
readsWhole : Site -> ViewsFor vs p -> QualName -> List String -> Outcome ()
readsWhole s v rel heading = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted cols EveryRow => case missingFrom heading cols of
    [] => Done ()
    (a :: as) => refuse s (ReadOutsideView rel (MissingAttributes (MkNonEmpty a as)) 0)
  ReadGranted _ (ClaimBound _) => notYet s claimBoundOldImage
  where
    claimBoundOldImage : String
    claimBoundOldImage = "an update, put or delete of a relation read under a claim-bound policy (its old image's filter is Lower.Write's, not yet built)"

oldImageRefused : String
oldImageRefused = "an update, put or delete under a claim-bound policy (its old image's filter is Lower.Write's, not yet built)"

||| An insert's new rows in the Insert view: every binding pinned to its claim.
insertWithin : Site -> ViewsFor vs p -> QualName -> List Pin -> Outcome ()
insertWithin s v rel pins = case insertGrant v rel of
  NoInsert => refuse s (NoWritePolicy rel WriteInsert)
  InsertGranted EveryRow => Done ()
  InsertGranted (ClaimBound bs) => case filter (not . pinned pins) (neToList bs) of
    [] => Done ()
    (b :: rest) => refuse s (ImageOutside rel InsertedRow (MkNonEmpty (bindingText b) (map bindingText rest)))

||| An update's columns among an every-row Update grant's.
updateWithin : Site -> ViewsFor vs p -> QualName -> List String -> Outcome ()
updateWithin s v rel set = case updateGrant v rel of
  NoUpdate => refuse s (NoWritePolicy rel WriteUpdate)
  UpdateGranted (MkUpdateView cols EveryRow EveryRow) => case missingFrom set cols of
    [] => Done ()
    (a :: as) => refuse s (AttributesOutside rel UpdateAttributes (MkNonEmpty a as))
  UpdateGranted _ => notYet s oldImageRefused

deleteWithin : Site -> ViewsFor vs p -> QualName -> Outcome ()
deleteWithin s v rel = case deleteGrant v rel of
  NoDelete => refuse s (NoWritePolicy rel WriteDelete)
  DeleteGranted EveryRow => Done ()
  DeleteGranted (ClaimBound _) => notYet s oldImageRefused

||| A change of a relation some inclusion dependency cascades from (a delete, or an update of the referenced
||| attributes): refused (Check.Schema states none today; a cascade's children are not proved in this cut). Every
||| relation has at least its own key, so a relation with no constraint is the pipeline's bug.
noCascade : Site -> CheckedSchema -> QualName -> Outcome ()
noCascade s cs rel = case relationConstraints cs rel of
  [] => Internal (MkIce "a changed relation has no constraint, not even its key")
  cs' => allOf (map one cs')
  where
    one : SchemaConstraint -> Outcome ()
    one (InclusionIn _ _ _ CascadeChildren) = notYet s "a change under a cascading inclusion dependency"
    one _ = Done ()

||| An assignment's terms read only the input row; a call among them is refused (its reads are unknown).
assignmentCalls : Site -> Assignment ctx fs -> Outcome ()
assignmentCalls _ AssignNil = Done ()
assignmentCalls s (AssignFrom e rest) = case effectsOf e of
  CallsFunction => notYet s callRefused
  _ => assignmentCalls s rest
assignmentCalls s (AssignFilled rest) = assignmentCalls s rest
assignmentCalls s (AssignKept rest) = assignmentCalls s rest

||| One change against its operation's grant, with its touches.
changeWithin : Site -> CheckedSchema -> ViewsFor vs p -> Change -> Outcome (List Touch)
changeWithin s cs v c =
  mapOutcome fst (both (bySite (siteOf c)) (allOf [assignmentCalls s (assignment c), noCascade s cs rel]))
  where
    heading : List String
    heading = map attributeName (attributes (targetHeading c))
    rel : QualName
    rel = relRefName (target c)
    bySite : WriteSite -> Outcome (List Touch)
    bySite (InsertSite _) = mapOutcome (const [TouchInsert rel]) (insertWithin s v rel (newRowPins c))
    -- DO SELECT returns the stored row: Access.ErrorChannel decides that every attribute of it is in view.
    bySite (InsertOrSelectSite _ _) = mapOutcome (const [TouchInsert rel, TouchRead rel heading]) (insertWithin s v rel (newRowPins c))
    bySite (PutSite _ _ set) = mapOutcome (const [TouchInsert rel, TouchUpdate rel set])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel set, readsWhole s v rel heading])
    bySite (UpdateSite _ set _) = mapOutcome (const [TouchUpdate rel set]) (allOf [updateWithin s v rel set, readsWhole s v rel heading])
    bySite (DeleteSite _ _) = mapOutcome (const [TouchDelete rel]) (allOf [deleteWithin s v rel, readsWhole s v rel heading])

||| Proves what a write's caller sees and what it changes, every refusal gathered.
export
writesWithin : Site -> CheckedSchema -> ViewsFor views principal -> (ir : WriteIR) ->
               Outcome (WritesDecision views principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir)))
writesWithin s cs v ir =
  mapOutcome (\(r, ts) => WritesProved MkReadsWithin MkChangesWithin (MkWritePlan (reportOf r) (concat ts)))
    (both (readingOf s v (programTerms (WriteLogical ir))) (gatherAll (changeWithin s cs v) (writeChanges ir)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The stored rows a keyed change reaches read in full (the row its key reaches, every attribute): a Read grant whose
||| rows hold them, each binding of a claim-bound grant pinned by `reached` (the pins every reached row holds,
||| Access.Terms.keyPins), so whether a row stands at the key, and what it holds, is a fact of the view.
readsWhole : Site -> ViewsFor {r} vs p -> QualName -> List (Pin r) -> Outcome ()
readsWhole s v rel reached = case readGrant v rel of
  NoRead => refuse s (NoReadPolicy rel)
  ReadGranted rows => case map bindingText (unpinned reached rows) of
    [] => Done ()
    (c :: cs) => refuse s (ReadOutsideView rel (MissingConditions (MkNonEmpty c cs)) 0)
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
  -- a write runs as its writer role, which reads no barrier view: an import is read by programs alone
  ReadThroughImport => refuse s (NoReadPolicy rel)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A set-wise check's attribute of relation `q`, which Check.Schema.SetWise holds by its author's text: the attribute it
-- names (admission resolved each against the relation, so a text no author's name spells is an internal error).
authoredOf : QualName -> String -> Outcome AttrName
authoredOf q t = case userName t of
  IsUserName u => Done (Authored u)
  NotUserName _ _ => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclRelation q)))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
||| The touch a set-wise check's locking probe makes of its parent (Plan.Catalogue's locking probe, where the parent may
||| lose rows or an append moves its paired accumulator): PostgreSQL locks a row FOR KEY SHARE or FOR SHARE only for a
||| role holding UPDATE on a column of its table, under the table's UPDATE policy's USING (the view's rows, which the
||| probe's reads already hold), so the writer role takes UPDATE on the parent's paired columns. A check whose parent
||| only gains rows, or is derived, locks nothing.
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
lockTouches : CheckedInclusion cs -> List Touch
lockTouches (NativeInclusion _) = []
lockTouches (SetWise sw) = case sw.probes of
  ProbeBothWays _ _ _ => [TouchUpdate sw.parent (nub (map (.parentAttribute) (neToList sw.columns)))]
  ProbeAdvances _ _ => [TouchUpdate sw.parent (nub (map (.parentAttribute) (neToList sw.columns)))]
  ProbeArrivals _ => []
  ProbeDefinitions => []
=======
lockTouches : CheckedInclusion cs -> Outcome (List Touch)
lockTouches (NativeInclusion _) = Done []
lockTouches (SetWise sw) = case sw.probes of
  ProbeBothWays _ _ _ => locked
  ProbeAdvances _ _ => locked
  ProbeArrivals _ => Done []
  ProbeDefinitions => Done []
  where
    locked : Outcome (List Touch)
    locked = mapOutcome (\cs => [TouchUpdate sw.parent (nub cs)]) (gatherAll (authoredOf sw.parent . (.parentAttribute)) (neToList sw.columns))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

||| What an insert's statements read beside the rows it writes (Plan.Catalogue): its relation whole (ON CONFLICT on its
||| key, and the replay probe comparing the stored row of a submitted key), and each parent's columns a probe of an
||| inclusion out of it reads (a native foreign key's paired columns; a set-wise check's, with the parent's
||| selection), each a read touch; and each parent a set-wise check's probe locks (lockTouches).
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
insertReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List String -> Outcome (List Touch)
insertReads s cs v r heading =
  let reads = (declName (envOf cs) r, heading) :: concatMap parentReads (inclusionsOut cs r) in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads ++ concatMap lockTouches (inclusionsOut cs r)))
    (allOf (map (\(q, _) => readsColumns s v q) reads))
  where
    selectionReads : SideFilter -> List String
    selectionReads EveryRowOf = []
    selectionReads (Filtered _ rs) = map fst (neToList rs)
    parentReads : CheckedInclusion cs -> List (QualName, List String)
    parentReads (NativeInclusion i) = [(declName (envOf cs) (nativeParent i), map (\pr => userNameText (columnName cs pr.parentColumn)) (neToList (nativePairs i)))]
    parentReads (SetWise sw) = [(sw.parent, nub (map (.parentAttribute) (neToList sw.columns) ++ selectionReads sw.parentRows))]
=======
insertReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List AttrName -> Outcome (List Touch)
insertReads s cs v r heading =
  andThen (gatherAll parentReads (inclusionsOut cs r)) $ \parents =>
  andThen (gatherAll lockTouches (inclusionsOut cs r)) $ \locks =>
  let reads = (declName (envOf cs) r, heading) :: parents in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads ++ concat locks))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What an insert's statements read beside the rows it writes (Plan.Catalogue): its relation whole (ON CONFLICT on its
||| key, and the replay probe comparing the stored row of a submitted key), and each parent's columns a probe of an
||| inclusion out of it reads (a native foreign key's paired columns; a set-wise check's, with the parent's
||| selection), each a read touch. A set-wise check's probe locks its parent in the law's judge, the internals role's
||| (Lower.Program's maintenanceObjects grants it the row mark's UPDATE), so the writer touches no lock.
insertReads : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> List AttrName -> Outcome (List Touch)
insertReads s cs v r heading =
  andThen (gatherAll parentReads (inclusionsOut cs r)) $ \parents =>
  let reads = (declName (envOf cs) r, heading) :: parents in
  mapOutcome (const (map (\(q, cols) => TouchRead q cols) reads))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (allOf (map (\(q, _) => readsColumns s v q) reads))
  where
    sideReads : QualName -> SideFilter -> Outcome (List AttrName)
    sideReads _ EveryRowOf = Done []
    sideReads q (Filtered _ rs) = gatherAll (authoredOf q . fst) (neToList rs)
    parentReads : CheckedInclusion cs -> Outcome (QualName, List AttrName)
    parentReads (NativeInclusion i) = Done (declName (envOf cs) (nativeParent i), map (\pr => Authored (columnName cs pr.parentColumn)) (neToList (nativePairs i)))
    parentReads (SetWise sw) =
      andThen (gatherAll (authoredOf sw.parent . (.parentAttribute)) (neToList sw.columns)) $ \paired =>
      mapOutcome (\sel => (sw.parent, nub (paired ++ sel))) (sideReads sw.parent sw.parentRows)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

||| What a delete's commit-time probes read and lock beside its own relation, for each set-wise check into it whose probes
||| lock it (Plan.Catalogue's leavers' probe): the child's paired and key columns, its rows at the values the delete
||| removes, and the parent's rows still at them, locked (lockTouches); the child a relation the principal reads.
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a delete's commit-time probes read and lock beside its own relation, for each set-wise check into it whose probes
||| lock it (Plan.Catalogue's leavers' probe): the child's paired and key columns, its rows at the values the delete
||| removes; the child a relation the principal reads. The parent rows the probe locks it locks in the law's judge,
||| never as the writer.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leaverTouches : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> ViewsFor vs p -> Decl (envOf cs) KRelation -> Outcome (List Touch)
leaverTouches s cs v r = mapOutcome concat (gatherAll one (inclusionsIn cs r))
  where
    one : CheckedInclusion cs -> Outcome (List Touch)
    one (NativeInclusion _) = Done []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one i@(SetWise sw) = case sw.probes of
      ProbeBothWays _ _ _ => case relationNamed cs sw.child of
        Found c =>
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          let keyCols = map (\col => userNameText (columnName cs col)) (neToList (primaryKey cs c))
              cols = nub (map (.childAttribute) (neToList sw.columns) ++ keyCols) in
          mapOutcome (const (TouchRead sw.child cols :: lockTouches i)) (readsColumns s v sw.child)
=======
          let keyCols = map (\col => Authored (columnName cs col)) (neToList (primaryKey cs c)) in
          andThen (gatherAll (authoredOf sw.child . (.childAttribute)) (neToList sw.columns)) $ \paired =>
          andThen (lockTouches i) $ \locks =>
          mapOutcome (const (TouchRead sw.child (nub (paired ++ keyCols)) :: locks)) (readsColumns s v sw.child)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one (SetWise sw) = case sw.probes of
      ProbeBothWays _ _ _ => case relationNamed cs sw.child of
        Found c =>
          let keyCols = map (\col => Authored (columnName cs col)) (neToList (primaryKey cs c)) in
          andThen (gatherAll (authoredOf sw.child . (.childAttribute)) (neToList sw.columns)) $ \paired =>
          mapOutcome (const [TouchRead sw.child (nub (paired ++ keyCols))]) (readsColumns s v sw.child)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Missing => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupDecl (MkDeclPath DeclRelation sw.child))))
      _ => Done []

||| A row image in a view's rows: every binding held by the pins every row of the image holds, else refused as outside
||| the view, naming each binding the image does not state.
imageWithin : Site -> QualName -> WriteImage -> List (Pin r) -> ViewRows r -> Outcome ()
imageWithin s rel image pins rows = case unpinned pins rows of
  [] => Done ()
  (b :: rest) => refuse s (ImageOutside rel image (MkNonEmpty (bindingText b) (map bindingText rest)))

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

||| One change against its operation's grant, with its touches. Its relation is found once, by the change's target
||| (relationNamed, the boundary until the IR carries its Decl); a changed relation the catalogue lacks is the
||| pipeline's bug.
changeWithin : Site -> (cs : CheckedSchema) -> {0 vs : PolicyViews (rosterOf (envOf cs))} -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> ViewsFor vs p -> Change (rosterOf (envOf cs)) ls -> Outcome (List Touch)
changeWithin s cs v c = case relationNamed cs rel of
  Missing => Refusal.Internal (MkIce InAccessReadWrite (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  Found r => mapOutcome fst (both (bySite r (siteOf c)) (allOf [assignmentCalls (refinementEqOf (rosterOf (envOf cs))) s (assignment c), noCascade s cs r]))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    heading : List String
    heading = map (attrNameText . attributeName) (attributes (targetHeading c))
=======
    heading : List AttrName
    heading = map attributeName (attributes (targetHeading c))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    heading : List AttrName
    heading = map attributeName (attributes (targetHeading c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    heading : List AttrName
    heading = map attributeName (attributes (targetHeading c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    rel : QualName
    rel = relRefName (target c)
    bySite : Decl (envOf cs) KRelation -> WriteSite -> Outcome (List Touch)
    bySite r (InsertSite _) = mapOutcome (\(_, reads) => TouchInsert rel heading :: reads)
      (both (insertWithin s v rel (newRowPins c)) (insertReads s cs v r heading))
    -- DO SELECT returns the stored row: Access.ErrorChannel decides that every attribute of it is in view.
    bySite r (InsertOrSelectSite _ _) = mapOutcome (\(_, reads) => TouchInsert rel heading :: reads)
      (both (insertWithin s v rel (newRowPins c)) (insertReads s cs v r heading))
    -- a put inserts its new row where its key holds none and replaces the stored row where one does: the new row in the
    -- view, the replacement an update of that row, which is read whole (ON CONFLICT DO UPDATE and its replay); an update
    -- and a delete read their relation whole too (each locates its rows by the key), so each reads every attribute
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    bySite _ (PutSite _ _ set0) = let set = map attrNameText set0 in mapOutcome (const [TouchInsert rel heading, TouchUpdate rel set, TouchRead rel heading])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel (keyPins c) (newRowPins c), readsWhole s v rel (keyPins c)])
    bySite _ (UpdateSite _ set0 _) = let set = map attrNameText set0 in mapOutcome (const [TouchUpdate rel set, TouchRead rel heading])
=======
    bySite _ (PutSite _ _ set) = mapOutcome (const [TouchInsert rel heading, TouchUpdate rel set, TouchRead rel heading])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel (keyPins c) (newRowPins c), readsWhole s v rel (keyPins c)])
    bySite _ (UpdateSite _ set _) = mapOutcome (const [TouchUpdate rel set, TouchRead rel heading])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    bySite _ (PutSite _ _ set) = mapOutcome (const [TouchInsert rel heading, TouchUpdate rel set, TouchRead rel heading])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel (keyPins c) (newRowPins c), readsWhole s v rel (keyPins c)])
    bySite _ (UpdateSite _ set _) = mapOutcome (const [TouchUpdate rel set, TouchRead rel heading])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    bySite _ (PutSite _ _ set) = mapOutcome (const [TouchInsert rel heading, TouchUpdate rel set, TouchRead rel heading])
      (allOf [insertWithin s v rel (newRowPins c), updateWithin s v rel (keyPins c) (newRowPins c), readsWhole s v rel (keyPins c)])
    bySite _ (UpdateSite _ set _) = mapOutcome (const [TouchUpdate rel set, TouchRead rel heading])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (allOf [updateWithin s v rel (keyPins c) (newRowPins c), readsWhole s v rel (keyPins c)])
    bySite r (DeleteSite _ _) = mapOutcome (\(_, leavers) => [TouchDelete rel, TouchRead rel heading] ++ leavers)
      (both (allOf [deleteWithin s v rel (keyPins c), readsWhole s v rel (keyPins c)]) (leaverTouches s cs v r))

||| Proves what a write's caller sees and what it changes, every refusal gathered.
export
writesWithin : Site -> (cs : CheckedSchema) -> {0 views : PolicyViews (rosterOf (envOf cs))} -> ViewsFor views principal -> (ir : WriteIR (rosterOf (envOf cs))) ->
               Outcome (WritesDecision views principal (programPath (WriteLogical ir)) (programDigest (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
writesWithin s cs v ir =
  mapOutcome (\(r, ts) => WritesProved MkReadsWithin MkChangesWithin (MkWritePlan (reportOf r) (concat ts)))
    (both (readingOf s (refinementEqOf (rosterOf (envOf cs))) v (programTerms (WriteLogical ir))) (gatherAll (changeWithin s cs v) (writeChanges ir)))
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
