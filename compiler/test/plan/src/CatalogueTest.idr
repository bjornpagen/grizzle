||| The catalogue planner over real QTI programs (fixtures/modulePathsOf.desc: TimebackStored's ModulePath and
||| MediaFile with the inclusion between them, the timeback reader's modulePathsOf and the loader's mediaVerdictsWrite as
||| the QTI request states them, and modulesOf, the reader's key set projected to its modules): the description runs
||| through every check (schema, policies, programs, bindings, logical IR, constraints, storage, access proofs), and
||| every read is planned against the installation's one index plan. The checks held: each read is planned once, with
||| its one principal's proof; it seeks ModulePath by its key's index, nested under the parameter's rows; a read whose
||| head drops ModulePath's key removes duplicates in its own SELECT (modulesOf); every statement states its ORDER BY.
|||
||| fixtures/semijoin.desc adds two real timeback readers whose rules carry an existence test over their key set
||| (Logical.Build lowers each to a dependent semijoin over the rule's binding): filterIdentifiersIdentifierAsc P137
||| (EXISTS over the key set) and P136 (EXISTS over the key set's grade clauses). Each is planned as one region: its
||| atoms joined by the planned index nested under the parameter's rows, its test an EXISTS run once (no relation of the
||| region read in it), stated once.
|||
||| fixtures/probe.desc (Shop, its review naming its product by a non-key superset of the product's key) holds the
||| commit-time probe: the inclusion dependency is checked at commit by one statement, the inserted rows no product holds.
|||
||| fixtures/media.desc (the real timeback description cut to the loader's mediaVerdictsWrite and the six relations it
||| writes) holds the generated-attribute insert and the selected sides: MediaAddress's urlDigest, computed as
||| sha256(url), is no column of its INSERT, which orders its batch by that term, and the digest its input gives is
||| checked against it; each of the four set-wise inclusions is probed at commit with the child's selection before the
||| antijoin and the parent's inside it.
|||
||| fixtures/liveowner.desc and fixtures/liveowner-keys.desc (qti-history's filter-drivers `owner=` read, alone and
||| joined to each key's row as it ships) hold a plan contract read off the chosen plan itself (`readPlan`): the owner's
||| keys in identifier order are one prefix seek of an index of the equality columns then identifier, delivering the
||| order, each joined row probed by its key, with no sort above them.
module CatalogueTest

import Grizzle.Roster
import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.List.Elem
import Data.Fin
import Data.String
import System.File
import Grizzle.Logical.Claim
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Analysis.Index
import Grizzle.Plan.Project
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Program
import Grizzle.Logical.Arm
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Access.Endpoint
import Grizzle.Access.Program
import Grizzle.Access.Views
import Grizzle.Access.Privileges
import Grizzle.Access.ErrorChannel
import Grizzle.Opt.Inclusion
import Grizzle.Opt.Passes
import Grizzle.Analysis.Bounds.Term
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Catalogue
import Grizzle.Analysis.Catalogue
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Analysis.Robust
import Grizzle.Plan.Statement
import Grizzle.Plan.Dml
import Grizzle.Plan.Node
import Grizzle.Analysis.Bounds

%default total

-- A fixture file on disk may carry one POSIX trailing newline; the wire decoder rejects trailing bytes.
stripTrailingNewline : String -> String
stripTrailingNewline s =
  if isSuffixOf "\r\n" s then substr 0 (minus (length s) 2) s
  else if isSuffixOf "\n" s then substr 0 (minus (length s) 1) s
  else s

decodeFixture : String -> DescRead
decodeFixture text = decodeInputBytes (bytesFromUtf8 (stripTrailingNewline text))

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

-- A read spelled as a prepared statement: a relation parameter's arrays are its parameters in heading order; no
-- scalar parameter, claim or stamp is read by these programs.
spellingOf : CheckedSchema -> (CatalogRender r) -> Watched -> (Spelling r)
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> (StatementSpelling r) a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "timeback") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
      baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

||| One scan of a read's chosen plan, as the plan states it: the relation it reads (none: a parameter's rows, a fence
||| or a view), its index's columns (heading positions), its seek's shape, how many keys of order it delivers, and the
||| rows one probe of it visits, and whether it is bound by the relations its probe reads (a scan of its relation per
||| row of theirs, never of the relation whole).
record ScanFacts where
  constructor MkScanFacts
  occ : Nat
  relation : String
  indexCols : List Bits32
  shape : Lookup SeekShape
  ordered : Nat
  visits : CardBound
  bound : Bool
  ||| The class of one probe's work (Plan.Node.accessGrowth): a walk of a whole index is a full read.
  growth : Growth

||| One planned problem of a read, as its plan states it: whether a sort runs above its join plan, how many fences it
||| has, its scans in the plan's preorder, and the worst-case rows of its join.
record ProblemFacts where
  constructor MkProblemFacts
  sorted : Bool
  fences : Nat
  scans : List ScanFacts
  rows : CardBound

scansOf : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> List ScanFacts
scansOf rg (Join _ _ _ o i) = scansOf rg o ++ scansOf rg i
scansOf rg (Scan rel k) = scanned (relAt rg rel).source (accessAt (relAt rg rel).accesses k)
  where
    scanned : (source : RelSource {r} fv) -> Access {r} ip n source -> List ScanFacts
    scanned (TableRel o q _) acc = case acc.scan of
      IndexScan ts => [MkScanFacts (cast o.occNumber) q.name.userNameText (map columnAt (neToList ts.index.indexCols)) (Found ts.shape) (length acc.order) acc.visits (not (isNone acc.needs)) (accessGrowth OConst acc)]
      WholeScan _ => [MkScanFacts (cast o.occNumber) q.name.userNameText [] Missing (length acc.order) acc.visits (not (isNone acc.needs)) (accessGrowth OConst acc)]
    scanned _ acc = [MkScanFacts 0 "" [] Missing (length acc.order) acc.visits (not (isNone acc.needs)) (accessGrowth OConst acc)]

allScansOf : PlanEntry {r} ip h -> List ScanFacts
allScansOf e = concatMap (\(_, p) => case p of { ProblemPart pp => scansOf pp.top.region pp.top.plan ++ fenceScans pp.fences; RowPart _ => []; SharedPart _ _ _ => [] }) (entryProblems e)
  where
    fenceScans : Tele (FencePlan {r} ip) k -> List ScanFacts
    fenceScans Lin = []
    fenceScans (rest :< MkFencePlan (MkFence _ _ _ _) (ChosenRegion rp)) = fenceScans rest ++ scansOf rp.region rp.plan
    fenceScans (rest :< MkFencePlan (MkFence _ _ _ _) ChosenStatement) = fenceScans rest

problemFacts : ProblemPlan {r} ip h -> ProblemFacts
problemFacts pp =
  MkProblemFacts (case pp.top.sort of
                    Unsorted _ => False
                    SortTo _ => True)
                 pp.fenceCount (scansOf pp.top.region pp.top.plan) pp.top.rows

planFacts : PlanEntry {r} ip h -> List ProblemFacts
planFacts e = concatMap (\(_, p) => case p of { ProblemPart pp => [problemFacts pp]; RowPart _ => []; SharedPart _ _ _ => [] }) (entryProblems e)

||| One size a fence's work counts in (Plan.Node.Degree), named by what it reads: a scan's relation, its index (the
||| plan's name for it, `whole` for a read of the relation whole) and the index columns its probe binds (its prefix);
||| or a parameter's length, a fence's rows or one run of one.
data SizeFacts = ScanSize String String Nat | OtherSize String

Eq SizeFacts where
  ScanSize a b c == ScanSize d e f = a == d && b == e && c == f
  OtherSize a == OtherSize b = a == b
  _ == _ = False

Show SizeFacts where
  show (ScanSize r i k) = r ++ "." ++ i ++ "/" ++ show k
  show (OtherSize s) = s

||| A tested fence of a read as its own plan states it: its name and its work (Plan.Node.Work), each term a count
||| times its sizes, the rows its scans visit for one row of the outer side.
record FenceFacts where
  constructor MkFenceFacts
  fenceName : String
  work : List (Nat, List SizeFacts)


||| A keyset page's statement after its anchor, as a Read's own statement is held: its SQL, its parameters, its plan
||| and its cursor's columns.
record AfterFacts where
  constructor MkAfterFacts
  afterSql : String
  afterParams : List String
  afterPlan : List ProblemFacts
  cursor : List String

||| A nested read child's statement as a Read's own is held: its name, its SQL, its advice (items and whole), its
||| occurrences, its parameters and its own children.
data ChildFacts = MkChildFacts String String (List String) String (List String) (List String) (List ChildFacts)

childName : ChildFacts -> String
childName (MkChildFacts n _ _ _ _ _ _) = n

childSql : ChildFacts -> String
childSql (MkChildFacts _ s _ _ _ _ _) = s

childItems : ChildFacts -> List String
childItems (MkChildFacts _ _ is _ _ _ _) = is

childAdvice : ChildFacts -> String
childAdvice (MkChildFacts _ _ _ a _ _ _) = a

childOccurrences : ChildFacts -> List String
childOccurrences (MkChildFacts _ _ _ _ os _ _) = os

childParams : ChildFacts -> List String
childParams (MkChildFacts _ _ _ _ _ ps _) = ps

childKids : ChildFacts -> List ChildFacts
childKids (MkChildFacts _ _ _ _ _ _ ks) = ks

record Read where
  constructor MkRead
  name : String
  principals : Nat
  sql : String
  ||| Each advice item as the planner prints it, and the whole advice (for messages).
  items : List String
  advice : String
  ||| The planned facts: each occurrence's owner and probe, and the statement's parameters, as text.
  occurrences : List String
  ||| Each occurrence indexed by its alias number (`g__n`).
  occById : List (Nat, String)
  params : List String
  ||| The chosen plan, problem by problem.
  plan : List ProblemFacts
  ||| Every scan of the chosen plan, region fences included, keyed by its OccId.
  allScans : List ScanFacts
  ||| A keyset page's statement after an anchor, as the first's facts are (none for an unpaged read), and its cursor.
  after : List AfterFacts
  ||| Each child of a nested read, its own statement.
  children : List ChildFacts
  ||| Each region fence of its plan, with its work.
  fences : List FenceFacts

-- A planned index as the checks read it: its relation's name, its columns' positions, whether it is a key's, and its
-- name.
record IndexFacts where
  constructor MkIndexFacts
  rel : String
  cols : List Bits32
  key : Bool
  ||| Whether it stores a column descending (an order mixing directions read as one walk).
  descending : Bool
  ident : QualIdent

-- Each size of a fence region's work by what it reads: relation `p`'s scan by index member `m`, its prefix the index's
-- columns but the `rest` the probe leaves unbound.
sizeOf : List IndexFacts -> {n : Nat} -> JoinRegion {r} ip fv n -> Degree -> SizeFacts
sizeOf names rg (ScanDegree p m _ rest) = case natToFin p n of
  Nothing => OtherSize ("scan " ++ show p)
  Just i => case (relAt rg i).source of
    TableRel _ q _ => case m of
      Z => ScanSize q.name.userNameText "whole" 0
      S k => case filter (\(mem, _) => mem == k) (members (neToList (relAt rg i).accesses)) of
        ((_, cols) :: _) => case filter (\ix => ix.rel == q.name.userNameText && ix.cols == cols) names of
          (ix :: _) => ScanSize q.name.userNameText (identText ix.ident.name) (minus (length cols) rest)
          [] => ScanSize q.name.userNameText ("index " ++ show k) (minus (length cols) rest)
        [] => ScanSize q.name.userNameText ("index " ++ show k) 0
    _ => OtherSize ("scan " ++ show p)
  where
    members : List (Access {r} ip n src) -> List (Nat, List Bits32)
    members [] = []
    members (a :: as) = case a.scan of
      IndexScan ts => (elemToNat ts.member, map columnAt (neToList ts.index.indexCols)) :: members as
      _ => members as
sizeOf _ _ (ArrayLength _) = OtherSize "array"
sizeOf _ _ (FenceRows a b) = OtherSize ("fence rows " ++ show a ++ " " ++ show b)
sizeOf _ _ (FenceRun a b) = OtherSize ("fence run " ++ show a ++ " " ++ show b)

-- Each region-bodied fence of each problem of a read's plan, by its name, with its work.
fenceFacts : List IndexFacts -> PlanEntry {r} ip h -> List FenceFacts
fenceFacts names e = concatMap (\(_, p) => case p of { ProblemPart pp => fencesOf pp.fences; RowPart _ => []; SharedPart _ _ _ => [] }) (entryProblems e)
  where
    fencesOf : Tele (FencePlan {r} ip) k -> List FenceFacts
    fencesOf Lin = []
    fencesOf (rest :< MkFencePlan (MkFence _ nm _ _) (ChosenRegion rp)) =
      fencesOf rest ++ [MkFenceFacts (identText (fenceIdent nm)) (map (\t => (t.count, map (sizeOf names rp.region) t.sizes)) rp.cost.work.terms)]
    fencesOf (rest :< MkFencePlan (MkFence _ _ _ _) ChosenStatement) = fencesOf rest
factsOf : (cs : CheckedSchema) -> List (Index cs, QualIdent) -> List IndexFacts
factsOf cs = map (\(ix, n) => MkIndexFacts (declName (envOf cs) ix.indexRel).name.userNameText (map columnAt (neToList ix.indexCols)) (isKeyIndex ix) (not (isNil (descendingOf ix))) n)

-- An occurrence's facts as text: its owner and its probe (a seek names its index by the plan's name, in its shape).
occurrenceText : List IndexFacts -> (Occurrence {r}) p -> String
occurrenceText names o = owner o.owner ++ " " ++ probe o.probe ++ " at-scan " ++ show (length o.atScan)
  where
    owner : Owner -> String
    owner (OwnRelation q _) = "own " ++ q.name.userNameText
    owner (Imported _ v) = "imported " ++ identText v.name
    owner StatementRows = "rows"
    shape : SeekShape -> String
    shape KeySeek = "key"
    shape PrefixSeek = "prefix"
    shape RangeSeek = "range"
    shape FilteredSeek = "filtered"
    shape IndexWalk = "walk"
    probe : Probe {r} p -> String
    probe (IndexSeek ix _ q sh) = "seek " ++ identText q.name ++ " " ++ shape sh
    probe RowsScan = "scan"
    probe TableScan = "whole"

paramText : (StmtParam r) -> String
paramText (ScalarArg n _) = n
paramText (RowsArg n _) = n
paramText (ColumnOf m a) = (case m of { ReachedKeys => "reached"; WholeGroupRows => "#whole"; RemovedCaptured => "#removed"; AddedCaptured => "#added" }) ++ "." ++ attrNameText a.attributeName
paramText (SplitColumn k a) = show k ++ "." ++ attrNameText a.attributeName
paramText (AddedColumn q a) = "added." ++ q.name.userNameText ++ "." ++ attrNameText a.attributeName
paramText (ParentField a) = "parent." ++ attrNameText a.attributeName
paramText (PageArg PageRows) = "page.rows"
paramText (PageArg (AnchorPart i _)) = "page.anchor." ++ show i
paramText (PageArg PagePosition) = "page.position"

childrenFacts : List IndexFacts -> List (PlannedChild {r} p) -> List ChildFacts
childrenFacts _ [] = []
childrenFacts names (MkPlannedChild n _ _ _ ps printed occs _ _ kids :: more) =
  MkChildFacts n.text (printSelect printed.statement) (map printItem printed.advice.items) (printAdvice printed.advice)
    (map (occurrenceText names) occs) (map paramText ps) (childrenFacts names kids)
  :: childrenFacts names more

readsOf : List IndexFacts -> List (PlannedRead {r} v p) -> List Read
readsOf names = map (\rg => MkRead (case readRef rg of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText) (length (neToList (readProofs rg)))
                            (printSelect (readPrinted rg).statement) (map printItem (readPrinted rg).advice.items) (printAdvice (readPrinted rg).advice)
                            (map (occurrenceText names) (readOccurrences rg))
                            (map (\o => (cast o.occurrence.occNumber, occurrenceText names o)) (readOccurrences rg))
                            (map paramText (readParams rg)) (planFacts (readPlan rg)) (allScansOf (readPlan rg))
                            (case readPage rg of
                               NoPage => []
                               PositionedPage _ _ => []
                               KeysetPage a cursor => [MkAfterFacts (printSelect (afterPrinted a).statement) (map paramText (afterParams a))
                                                         (planFacts (afterPlan a)) (map (\c => attrNameText c.attributeName) (forget cursor))])
                            (childrenFacts names (readChildren rg)) (fenceFacts names (readPlan rg)))

-- The installation's index names, as the plan carries them.
record Planned where
  constructor MkPlannedReads
  reads : List Read
  indexNames : List IndexFacts
  ||| Each planned write, by name, with its statements' text.
  writes : List (String, List String)

-- A statement as text: its part, its SQL; a change's native check count; a probe's violation and its occurrences.
stmtText : {0 ar : Nat} -> List IndexFacts -> PlannedStmt {r} p ar -> String
stmtText _ (GuardBeforeEffects v st) = "guard " ++ identText v.name ++ " " ++ printBody st.sql
stmtText names (ChangeStmt _ access st checks) =
  "change " ++ printBody st.sql ++ conflictText access ++ computedText access
    ++ concatMap (\nc => " fk-probe " ++ printBody nc.probe.probe.sql ++ " fk-occ " ++ show (map (occurrenceText names) nc.probe.probe.occurrences)) checks
    ++ " checks " ++ show (length checks)
  where
    indexProbeText : IndexProbe {r} p ar -> String
    indexProbeText (UniqueNativeProbe np) = " unique-probe " ++ identText np.violation.name ++ " " ++ printBody np.probe.sql
    indexProbeText (ExclusionNativeProbe np) = " exclusion-probe " ++ identText np.violation.name ++ " " ++ printBody np.probe.sql
    conflictText : WriteAccess {r} p ar -> String
    conflictText (InsertRows _ _ FirstWriterWins _ _) = " conflict first-writer-wins"
    conflictText (InsertRows _ _ IdenticalByKey _ _) = " conflict by-key"
    conflictText (InsertRows _ _ (ReplayIdentical np) _ _) = " conflict replay-probe " ++ identText np.violation.name ++ " " ++ printBody np.probe.sql
                                                            ++ " replay-occ " ++ show (map (occurrenceText names) np.probe.occurrences)
    conflictText (InsertRows _ _ (ReplaceByKey _ _ ixs) _ _) = concatMap indexProbeText ixs
    conflictText (UpdateByKey _ _ _ ixs) = concatMap indexProbeText ixs
    conflictText _ = ""
    computedText : WriteAccess {r} p ar -> String
    computedText (InsertRows _ _ _ ccs _) = concatMap (\cc => " computed-check " ++ identText cc.violation.name ++ " " ++ printBody cc.probe.sql) ccs
    computedText _ = ""
stmtText _ (AppendRun _ st) = "append " ++ printBody st.sql ++ " advice " ++ printAdvice st.advice
stmtText _ (AppendCheck _ _ st) = "append check " ++ printBody st.sql
stmtText _ (MaintainCall rel st) = "maintain " ++ rel.name.userNameText ++ " " ++ printBody st.sql
stmtText _ (UniqueCheck _ pr) = "unique check " ++ printBody pr.probe.sql
stmtText _ (ExclusionCheck _ v st) = "exclusion check " ++ identText v.name ++ " " ++ printBody st.sql
-- A commit-time probe as text: its violation, its SQL and its occurrences.
probeText : List IndexFacts -> PlannedProbe {r} p ar -> String
probeText names pr =
  "probe " ++ identText pr.violation.name ++ " " ++ printBody pr.probe.sql ++ " occurrences " ++ show (map (occurrenceText names) pr.probe.occurrences)

-- What a split read feeds: a change by its number, as the checks read it ("split 0 ..."), or a let it fills.
feedsText : SplitFeeds -> String
feedsText (FeedsChange n) = show n
feedsText (FillsLet n) = "let " ++ show n

writesOf : List IndexFacts -> List (PlannedWrite {r} v p c rp) -> List (String, List String)
writesOf names = map (\w => (case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText,
  map (\rg => "split " ++ feedsText rg.feeds ++ " " ++ printBody rg.stmt.sql ++ " advice " ++ printAdvice rg.stmt.advice
               ++ " occurrences " ++ show (map (occurrenceText names) rg.stmt.occurrences)) (writeSplitReads w)
  ++ map (stmtText names) (writeStatements w) ++ map (probeText names) (writeProbes w)
  ++ map (\rb => "readback " ++ printSelect rb.statement) (writeReadBacks w)))

-- Advice items as the planner spells and prints them (Plan.Project.aliasIdent: the Name rule's statement alias), never
-- literals: occurrence n's target, the join order of occurrences 0 then 1, occurrence 1 nested-loop inner, and
-- occurrence 1 scanned by index ix.
target : Bits32 -> AdviceTarget
target n = MkAdviceTarget (aliasIdent (MkOccId n)) Outermost

joinsZeroThenOne : String
joinsZeroThenOne = printItem (JoinOrder (OrderRel (target 0) ::: [OrderRel (target 1)]))

nestedOne : String
nestedOne = printItem (JoinMethodItem NestedLoopPlainTag (InnerRel (target 1)))

scansOne : QualIdent -> String
scansOne ix = printItem (IndexScanItem (target 1) ix)

-- The names of the plan's indexes of relation `rel`: its key's, or planned ones.
indexesOf : List IndexFacts -> String -> (IndexFacts -> Bool) -> List QualIdent
indexesOf names rel which = map (.ident) (filter (\f => f.rel == rel && which f) names)

isKey : IndexFacts -> Bool
isKey f = f.key

-- Commit S post-Opt privilege derivation and Opt.Inclusion admission checks:
-- (1) On `../lower/fixtures/owned-setwise.desc`, pre-Opt `proofPrivileges` omits `LiveOwner.kind` from
--     `owned_reader_app_reader`'s `writerReads`, while post-Opt `cataloguePrivileges` (derived from the post-Opt
--     proved logical IR before Plan/Sql) includes `LiveOwner.kind`.
-- (2) `factsForPrincipals` keeps `LiveOwner ⊆ Entry` for `owned_reader_app_reader` and drops it for an unprivileged
--     principal (`NoRead`).
-- (3) On `fixtures/scoped-mapped.desc`, `admittedByViews` refuses an inclusion whose `parent` is the `ViaMapping`
--     scope mapping relation (`ClerkAccount`) while admitting one whose `parent` is unrelated.
-- (4) On `fixtures/roster-gated-parent.desc` (`EntryOwner(identifier, kind) ⊆ Entry(identifier, kind)`; `member`
--     reads Entry through a roster gate on Member and every EntryOwner; `open` reads every row of both),
--     `factsForPrincipals` drops the inclusion wherever `member` serves, so the semijoin onto the gated parent stays,
--     and keeps it for `open` alone.
covering
postOptPrivilegeChecks : (0 pg : Pg19Assumed) -> IO (List String)
postOptPrivilegeChecks pg = do
  Right ownedText <- readFile "../lower/fixtures/owned-setwise.desc"
    | Left e => pure ["postOptPrivilegeChecks: owned-setwise unreadable: " ++ show e]
  Right mappedText <- readFile "fixtures/scoped-mapped.desc"
    | Left e => pure ["postOptPrivilegeChecks: scoped-mapped unreadable: " ++ show e]
  Right gatedText <- readFile "fixtures/roster-gated-parent.desc"
    | Left e => pure ["postOptPrivilegeChecks: roster-gated-parent unreadable: " ++ show e]
  let ownedErrs : List String
      ownedErrs = case decodeFixture ownedText of
        NotDecoded u => ["postOptPrivilegeChecks: owned-setwise decode: " ++ u.message]
        Decoded i => case checkOwned i.description of
          Done errs => errs
          Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
          Internal ice => ["postOptPrivilegeChecks: owned-setwise ICE: " ++ renderDoc (iceDoc ice)]
      mappedErrs : List String
      mappedErrs = case decodeFixture mappedText of
        NotDecoded u => ["postOptPrivilegeChecks: scoped-mapped decode: " ++ u.message]
        Decoded i => case checkMapped i.description of
          Done errs => errs
          Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
          Internal ice => ["postOptPrivilegeChecks: scoped-mapped ICE: " ++ renderDoc (iceDoc ice)]
      gatedErrs : List String
      gatedErrs = case decodeFixture gatedText of
        NotDecoded u => ["postOptPrivilegeChecks: roster-gated-parent decode: " ++ u.message]
        Decoded i => case checkGated i.description of
          Done errs => errs
          Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
          Internal ice => ["postOptPrivilegeChecks: roster-gated-parent ICE: " ++ renderDoc (iceDoc ice)]
  pure (ownedErrs ++ mappedErrs ++ gatedErrs)
  where
    hasWriterRead : DerivedPrivileges -> DeclPath -> String -> String -> Bool
    hasWriterRead dp p relName colName =
      any (\(q, pv) => q.name.userNameText == relName && any (\a => attrNameText a == colName) pv.writerReads)
          (privilegesOf dp p)

    checkOwned : SemanticDesc -> Outcome (List String)
    checkOwned d =
      andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls in
      andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
      andThen (proveAccess cpl sp ls) $ \proofs =>
      andThen (renderOf (schemaOf ls)) $ \cat =>
      andThen (watchedOf ci cat.catTable) $ \watched =>
      andThen (inclusionFacts ls) $ \incs =>
      andThen (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls)) (noImports (schemaRoot (envOf (schemaOf ls)))) []) $ \(pc ** _) =>
      let views = proofViews proofs
          ps = map fst (principalPolicies views)
          readerP = findFirst (\p => p.declName.name.userNameText == "owned_reader_app_reader") ps
          inst = MkInstallationFacts (catalogueEnv (declaredCallBounds (schemaOf ls)) (map extentOf (relationsIR ls))) incs
          readFacts = atStatement inst ReadCall in
      case (readerP, identName "no_such_principal") of
        (Found p, IsIdentName bogusU) =>
          let preHasKind = hasWriterRead (proofPrivileges proofs) p "LiveOwner" "kind"
              postHasKind = hasWriterRead (cataloguePrivileges pc) p "LiveOwner" "kind"
              keptForReader = not (null (factsForPrincipals views [p] readFacts).inclusions)
              bogusP = MkDeclPath DeclPrincipal (MkQualName p.declName.schema (identUser bogusU))
              droppedForBogus = null (factsForPrincipals views [p, bogusP] readFacts).inclusions in
          Done ((if not preHasKind then [] else ["postOptPrivilegeChecks: pre-Opt proofPrivileges already had LiveOwner.kind"])
             ++ (if postHasKind then [] else ["postOptPrivilegeChecks: post-Opt cataloguePrivileges missing LiveOwner.kind"])
             ++ (if keptForReader then [] else ["postOptPrivilegeChecks: factsForPrincipals dropped admitted LiveOwner <= Entry"])
             ++ (if droppedForBogus then [] else ["postOptPrivilegeChecks: factsForPrincipals kept inclusion for unprivileged principal"]))
        _ => Done ["postOptPrivilegeChecks: owned_reader_app_reader not found in PolicyViews"]

    checkMapped : SemanticDesc -> Outcome (List String)
    checkMapped d =
      andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls in
      andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
      andThen (proveAccess cpl sp ls) $ \proofs =>
      let views = proofViews proofs
          ps = map fst (principalPolicies views)
          graderP = findFirst (\p => p.declName.name.userNameText == "grader") ps
          rels = map relationName (relationsIR ls)
          scoreQ = findFirst (\q => q.name.userNameText == "Grade") rels
          clerkQ = findFirst (\q => q.name.userNameText == "ClerkAccount") rels in
      case (graderP, scoreQ, clerkQ, identName "UnrelatedParent") of
        (Found gp, Found sq, Found cq, IsIdentName otherU) =>
          let dummyHead : Heading (SetRoster ls)
              dummyHead = MkHeading [MkAttribute (Positional 0 0) TyInt8] Refl
              otherQ = MkQualName sq.schema (identUser otherU)
              c0 : ColIx {r = SetRoster ls} dummyHead TyInt8
              c0 = MkColIx 0 TyInt8 Refl
              pair0 : NonEmpty (ColPair {r = SetRoster ls} dummyHead dummyHead)
              pair0 = MkNonEmpty (MkColPair c0 c0) []
              viaMapHolding : Holding (SetRoster ls) ReadCall
              viaMapHolding = MkHolding (MkInclusionFact EachStatement sq dummyHead cq dummyHead pair0) AtEveryStatement
              otherHolding : Holding (SetRoster ls) ReadCall
              otherHolding = MkHolding (MkInclusionFact EachStatement sq dummyHead otherQ dummyHead pair0) AtEveryStatement
              refusesMapping = not (admittedByViews views [gp] viaMapHolding)
              admitsOther = admittedByViews views [gp] otherHolding in
          Done ((if refusesMapping then [] else ["postOptPrivilegeChecks: admittedByViews allowed ViaMapping parent as eliminated parent"])
             ++ (if admitsOther then [] else ["postOptPrivilegeChecks: admittedByViews refused unrelated parent for direct ReadGranted child"]))
        _ => Done ["postOptPrivilegeChecks: scoped-mapped missing grader/Score/ClerkAccount"]

    checkGated : SemanticDesc -> Outcome (List String)
    checkGated d =
      andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls in
      andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
      andThen (proveAccess cpl sp ls) $ \proofs =>
      andThen (inclusionFacts ls) $ \incs =>
      let views = proofViews proofs
          ps = map fst (principalPolicies views)
          gatedP = findFirst (\p => p.declName.name.userNameText == "member") ps
          openP = findFirst (\p => p.declName.name.userNameText == "open") ps
          inst = MkInstallationFacts (catalogueEnv (declaredCallBounds (schemaOf ls)) (map extentOf (relationsIR ls))) incs
          readFacts = atStatement inst ReadCall in
      case (gatedP, openP) of
        (Found gp, Found op) =>
          let keptForOpen = not (null (factsForPrincipals views [op] readFacts).inclusions)
              droppedForGated = null (factsForPrincipals views [gp] readFacts).inclusions
              droppedForBoth = null (factsForPrincipals views [op, gp] readFacts).inclusions in
          Done ((if keptForOpen then [] else ["postOptPrivilegeChecks: factsForPrincipals dropped EntryOwner <= Entry for a principal reading every Entry"])
             ++ (if droppedForGated then [] else ["postOptPrivilegeChecks: factsForPrincipals kept EntryOwner <= Entry for a principal whose read of Entry is roster-gated"])
             ++ (if droppedForBoth then [] else ["postOptPrivilegeChecks: factsForPrincipals kept EntryOwner <= Entry where a roster-gated principal serves beside an ungated one"]))
        _ => Done ["postOptPrivilegeChecks: roster-gated-parent missing member/open"]

-- Every pipeline check in order, the first refusal ending it.
planned : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome Planned
planned pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => MkPlannedReads (readsOf (factsOf (schemaOf ls) (namedIndexes (catalogueIndexNames pc))) (plannedReads pc)) (factsOf (schemaOf ls) (namedIndexes (catalogueIndexNames pc))) (writesOf {c = plannedCatalogueOf pc} (factsOf (schemaOf ls) (namedIndexes (catalogueIndexNames pc))) (plannedWrites pc))) (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls)) (noImports (schemaRoot (envOf (schemaOf ls)))) []))

constraintName : DeclPath -> String
constraintName (MkDeclPath _ q) = q.name.userNameText

-- Each write's proved error channels: the constraint names its refusals may carry, every principal's.
channelsOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List String)
channelsOf pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  mapOutcome (\proofs => concatMap (\w => concatMap (\wp => map (\e => constraintName (entryConstraint e)) (writeChannels wp)) (neToList (provedWriteProofs w))) (provedWrites proofs))
    (proveAccess cpl sp ls)

-- Each endpoint's proved parts: its name, the login and principal of each, and the programs each serves there.
doorsOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List String)
doorsOf pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  mapOutcome (\proofs => map (\pe => constraintName (provedEndpointPath pe) ++ " on " ++ constraintName (provedEndpointLogin pe)
                                      ++ " as " ++ constraintName (provedEndpointPrincipal pe) ++ ": "
                                      ++ joinBy ", " (map (\rg => constraintName rg.path) (provedEndpointPrograms pe)))
                             (provedEndpoints proofs))
    (proveAccess cpl sp ls)

-- Each planned release: its principal, its derived relation, and each relation its statement reads with the columns.
releasesOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List String)
releasesOf pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => map one (plannedDerivedReads pc)) (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls)) (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    one : PlannedDerivedRead {r} ForRelease v p -> String
    one d = let rel = derivedReadReleased d in
      constraintName (releasedPrincipal rel) ++ " releases " ++ (releasedRelation rel).name.userNameText ++ " reading "
        ++ joinBy "; " (map (\(q, as) => q.name.userNameText ++ "(" ++ joinBy ", " (map (attrNameText . attributeName) as) ++ ")") (derivedReadColumns d))

-- The fixture's planned releases are exactly `expected`, in order.
covering
releaseFailures : (0 pg : Pg19Assumed) -> String -> List String -> IO (List String)
releaseFailures pg file expected = do
  Right text <- readFile file
    | Left e => pure [file ++ ": " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ ": not decoded: " ++ u.message]
    Decoded i => case (releasesOf pg) i.description of
      Done rs => if rs == expected then [] else [file ++ ": the releases are " ++ show rs ++ ", expected " ++ show expected]
      Refused (MkNonEmpty r rs) => [file ++ " refused: " ++ show (map (renderDoc . refusalMessage) (r :: rs))]
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- The fixture's endpoint parts are exactly `expected`, in order.
covering
doorFailures : (0 pg : Pg19Assumed) -> String -> List String -> IO (List String)
doorFailures pg file expected = do
  Right text <- readFile file
    | Left e => pure [file ++ ": " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ ": not decoded: " ++ u.message]
    Decoded i => case (doorsOf pg) i.description of
      Done parts => if parts == expected then [] else [file ++ ": the door's parts are " ++ show parts ++ ", expected " ++ show expected]
      Refused (MkNonEmpty rg rs) => [file ++ " refused: " ++ show (map (renderDoc . refusalMessage) (rg :: rs))]
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- The fixture's write channels name every constraint in `expected`.
covering
channelFailures : (0 pg : Pg19Assumed) -> String -> List String -> IO (List String)
channelFailures pg file expected = do
  Right text <- readFile file
    | Left e => pure [file ++ ": " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ ": not decoded: " ++ u.message]
    Decoded i => case (channelsOf pg) i.description of
      Done names => concatMap (\e => if elem e names then [] else [file ++ ": no error channel names " ++ e ++ ": " ++ show names]) expected
      Refused (MkNonEmpty rg rs) => [file ++ " refused: " ++ show (map (renderDoc . refusalMessage) (rg :: rs))]
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- Every check of the semijoin fixture's tested reads.
testedChecks : Planned -> List String
testedChecks (MkPlannedReads rs names _) =
  concatMap one ["timeback_reader_app_reader_filterIdentifiersIdentifierAscP110P128P136",
                 "timeback_reader_app_reader_filterIdentifiersIdentifierAscP110P128P137"]
  where
    occurrences : String -> String -> Nat
    occurrences needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] n = n
        go cs@(_ :: rest) n = if isPrefixOf (unpack needle) cs then go rest (S n) else go rest n

    one : String -> List String
    one name = case filter (\rg => rg.name == name) rs of
      [rg] => (if occurrences "EXISTS (SELECT 1 FROM unnest(" rg.sql == 1 then [] else [name ++ ": its test is not one EXISTS: " ++ rg.sql])
             ++ (if elem nestedOne rg.items && any (\ix => elem (scansOne ix) rg.items) (map (.ident) names) then []
                 else [name ++ ": does not seek its relation under the key set: " ++ rg.advice])
             ++ (if isInfixOf " ORDER BY " rg.sql then [] else [name ++ ": states no ORDER BY"])
             ++ (if rg.principals == 1 then [] else [name ++ ": proofs of " ++ show rg.principals ++ " principals"])
      _ => [name ++ " is not planned once"]

-- ModulePath's key index, as the plan names it, scanned under the key set's rows.
seeksKey : List IndexFacts -> Read -> Bool
seeksKey names rg =
  any (\ix => elem (scansOne ix) rg.items) (indexesOf names "ModulePath" isKey)
  && elem nestedOne rg.items && elem joinsZeroThenOne rg.items

-- The loader's write (mediaVerdictsWrite, its MediaFile and ModulePath changes): planned as one INSERT per change, in
-- strata order (MediaFile, the parent, first), each a batch from its relation parameter's arrays ordered by its key,
-- and ModulePath's native foreign key onto MediaFile stated among its facts.
writeChecks : List (String, List String) -> List String
writeChecks ws = case ws of
  [(name, [mediaFile, modulePath])] =>
    (if name == "timeback_loader_app_loader_mediaVerdictsWrite" then [] else ["the write planned is " ++ name])
    ++ check mediaFile "MediaFile" "0" ++ check modulePath "ModulePath" "1"
  _ => ["the writes planned are " ++ show ws]
  where
    check : String -> String -> String -> List String
    check st rel nChecks =
      (if isPrefixOf "change INSERT INTO " st && isInfixOf (rel ++ "\"") st && isInfixOf " FROM unnest(" st
            && isInfixOf " ORDER BY " st then []
         else [rel ++ ": not a key-ordered INSERT from its parameter's rows: " ++ st])
      ++ (if isSuffixOf (" checks " ++ nChecks) st then [] else [rel ++ ": its native checks are not " ++ nChecks ++ ": " ++ st])
      ++ (if isInfixOf " ON CONFLICT DO NOTHING " st then [] else [rel ++ ": not ON CONFLICT DO NOTHING, every unique index skipped: " ++ st])
      ++ (if nChecks == "0" || isInfixOf " fk-probe SELECT " st && isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM " st then []
          else [rel ++ ": its foreign key has no probe of the submitted keys no parent holds: " ++ st])

checks : Planned -> List String
checks (MkPlannedReads rs names ws) =
  writeChecks ws ++
  (if map (.name) rs == ["timeback_reader_app_reader_modulePathsOf", "timeback_reader_app_reader_modulesOf"] then []
     else ["the reads planned are " ++ show (map (.name) rs)])
  ++ concatMap (\rg => (if rg.principals == 1 then [] else [rg.name ++ ": proofs of " ++ show rg.principals ++ " principals"])
                      ++ (if any (isPrefixOf "rows scan") rg.occurrences
                               && any (\ix => any (\e => isPrefixOf ("own ModulePath seek " ++ identText ix.name ++ " key") e
                                                      || isPrefixOf ("own ModulePath seek " ++ identText ix.name ++ " prefix") e) rg.occurrences)
                                      (indexesOf names "ModulePath" isKey)
                            then [] else [rg.name ++ ": occurrences are not the key set's scan and ModulePath's key seek: " ++ show rg.occurrences])
                      ++ (if rg.params == ["digests"] then [] else [rg.name ++ ": binds " ++ show rg.params])
                      ++ (if seeksKey names rg then [] else [rg.name ++ ": does not seek ModulePath's key: " ++ rg.advice])
                      ++ (if isInfixOf " ORDER BY " rg.sql then [] else [rg.name ++ ": states no ORDER BY: " ++ rg.sql])) rs
  ++ concatMap (\rg => if rg.name == "timeback_reader_app_reader_modulesOf" && not (isPrefixOf "SELECT DISTINCT " rg.sql)
                        then [rg.name ++ ": a head dropping the key keeps duplicates: " ++ rg.sql] else []) rs

-- The residual fixture's checks (N-KEYS): A (id its key, body a text of no byte bound) joined to B on B.aid = A.id under
-- A.body = $p. The text is never a seek column, so it is A's residual whatever A's access: A's occurrence is a filtered
-- seek or its declared sequential scan with a scan predicate, and both legal access paths stand. bodyJoin reads A whole under its residual and probes B by
-- aid; bodyJoinKeyed, B sought by its key, probes A by its key from B. Every expectation is spelled by the planner's
-- own rule (aliasIdent, the plan's index names, printItem), never a literal.
residualChecks : Planned -> List String
residualChecks (MkPlannedReads rs names _) =
  (if map (\rg => rg.name) rs == [keyed, plain] then [] else ["the reads planned are " ++ show (map (\rg => rg.name) rs)])
  ++ concatMap check rs
  where
    plain : String
    plain = "probe_reader_app_reader_bodyJoin"
    keyed : String
    keyed = "probe_reader_app_reader_bodyJoinKeyed"

    scans : Bits32 -> List QualIdent -> List String
    scans n ixs = map (\ix => printItem (IndexScanItem (target n) ix)) ixs

    filteredA : Read -> Bool
    filteredA rg = any (\e => (isPrefixOf "own A seek " e || isPrefixOf "own A whole " e) && not (isSuffixOf " at-scan 0" e)) rg.occurrences

    check : Read -> List String
    check rg =
      (if filteredA rg then [] else [rg.name ++ ": A's residual body = $p is not a predicate at A's scan: " ++ show rg.occurrences])
      ++ (if rg.name == plain
            then (if elem joinsZeroThenOne rg.items && elem nestedOne rg.items
                     && any (\i => elem i rg.items) (scans 1 (indexesOf names "B" (not . isKey)))
                    then [] else [rg.name ++ ": does not walk A and probe B by aid: " ++ rg.advice])
            else (if elem (printItem (JoinOrder (OrderRel (target 1) ::: [OrderRel (target 0)]))) rg.items
                     && elem (printItem (JoinMethodItem NestedLoopPlainTag (InnerRel (target 0)))) rg.items
                     && any (\i => elem i rg.items) (scans 0 (indexesOf names "A" isKey))
                    then [] else [rg.name ++ ": does not probe A by its key from B: " ++ rg.advice]))

-- The nested-query fixture's checks (metis analytics' grade reads, R4-NEST; v1 read class_current, learner_standing
-- and enrollment_end whole). gradeEnrolled matches the named query gradeCourses (SubjectSpelling by subject,
-- CourseSubject by its subject key, CourseGrade by course and label), bound by its own subject and label, on its
-- course, then ClassCurrent on that course, Enrollment on the class and EnrollmentBegin on the enrollment;
-- gradeEnrollments matches gradeEnrolled, then the standings a relation parameter names and LearnerStanding by learner
-- and standing; gradeEnrollmentEnds matches gradeEnrolled, then EnrollmentEnd by the enrollment's key. Each has a
-- counterpart written flat, every atom in one rule (`...Flat`). The bound: one probe of each relation per row reaching
-- it, by the equality that binds its key or an index's prefix, so each read is output-sensitive, O(log n) per row: the
-- grade's courses, one seek of ClassCurrent's course index per course, O(the grade's classes) rows, then keyed probes
-- per class and learner. Each read fails on a relation read other than by a key or prefix seek (a filtered seek, an
-- index walk: every relation here has an equality binding a prefix), on ClassCurrent read by anything but a seek of an
-- index whose first column is course on the inner side of a nested loop, on a class above output-sensitive; and each
-- nested read fails unless it reads every relation exactly as its flat counterpart does. courseEnrollments binds a
-- query to a row of its own rule (den's shape): classEnrollments, the enrollments of a class, read for each current class
-- of a course, its parameter bound to the class's attribute; it reads as courseEnrollmentsFlat does. courseClassesNested
-- (attachments) nests each current class's enrollments (Enrollment by the class, its parent's column) and each
-- enrollment's begin (EnrollmentBegin by its key). The bound: each child one statement over its parent's rows, their
-- unnest(...) WITH ORDINALITY driving a nested loop whose inner side seeks the child's relation by the parent's
-- columns, O(log n) a parent row and output-sensitive, never a scan, its rows led and ordered by the parent-row number.
-- It fails on a child not planned, its relation read other than by a key or prefix seek on a nested loop's inner side,
-- its parameters other than the read's it reads (none here: course is the root's alone, so no child binds it) then the
-- parent columns it reads, or its rows not numbered and ordered by their parent.
nestedChecks : Planned -> List String
nestedChecks (MkPlannedReads rs names _) =
  (if sort (map (\rg => rg.name) rs) == sort (map programNamed (["gradeCourses", "courseClassesNested", "courseEnrollments", "courseEnrollmentsFlat", "labelEnrollments", "labelEnrollmentsFlat"] ++ throughClasses))
     then [] else ["the reads planned are " ++ show (map (\rg => rg.name) rs)])
  ++ concatMap (\rg => soughtAll rg ++ (if elem rg.name (map programNamed courseDriven) then check rg else [])) rs
  ++ concatMap gradeKeyed (filter (\rg => rg.name == programNamed "gradeCourses" || elem rg.name (map programNamed throughClasses)) rs)
  ++ same "gradeEnrollments" "gradeEnrollmentsFlat" ++ same "gradeEnrollmentEnds" "gradeEnrollmentEndsFlat"
  ++ same "courseEnrollments" "courseEnrollmentsFlat" ++ same "labelEnrollments" "labelEnrollmentsFlat"
  ++ attached
  where
    programNamed : String -> String
    programNamed n = "school_reader_app_reader_" ++ n
    -- the reads that reach ClassCurrent through the grade's courses
    throughClasses : List String
    throughClasses = ["gradeEnrollments", "gradeEnrollmentsFlat", "gradeEnrollmentEnds", "gradeEnrollmentEndsFlat"]
    -- of those, the reads whose plans are not apart: gradeEnrollments(Flat) also reach their rows from the standings a
    -- relation parameter names, a plan symmetric to the courses' under worst-case bounds (each fans out, then rejects
    -- by key probes), so which is cheaper is a fact of the data the planner never reads; they are held to the law alone
    -- (soughtAll: no relation read whole, every one by a key or prefix seek; the plan is undominated on the work
    -- frontier by construction, Plan.Node.leastPlan), either keyed order
    courseDriven : List String
    courseDriven = ["gradeEnrollmentEnds", "gradeEnrollmentEndsFlat"]
    -- ClassCurrent's indexes whose first column is course (its heading's second attribute: class, course, school).
    byCourse : List QualIdent
    byCourse = map (.ident) (filter (\f => f.rel == "ClassCurrent" && take 1 f.cols == [1]) names)
    -- An occurrence's class by its probe (Plan.Node.accessGrowth's rank: the relation parameter's rows O(1), a key seek
    -- O(log n), a prefix seek output-sensitive, a filtered seek or a walk a full scan), the read's the greatest.
    rank : String -> Nat
    rank o = if isPrefixOf "rows scan" o then 0 else if isInfixOf " key at-scan" o then 1
             else if isInfixOf " prefix at-scan" o then 2 else 3
    sought : String -> Bool
    sought o = isPrefixOf "rows scan" o || (isInfixOf " seek " o && (isInfixOf " key at-scan" o || isInfixOf " prefix at-scan" o))
    soughtAll : Read -> List String
    soughtAll rg =
      concatMap (\o => if sought o then [] else [rg.name ++ ": a relation read other than by a key or prefix seek: " ++ o]) rg.occurrences
      ++ (if foldl max 0 (map rank rg.occurrences) == 2 then [] else [rg.name ++ ": its class is not output-sensitive: " ++ show rg.occurrences])
    -- whether a nested loop's inner side names an occurrence: its alias stands in the item followed by a space or `)`
    inner : String -> String -> Bool
    inner alias it = isInfixOf (alias ++ " ") it || isInfixOf (alias ++ ")") it
    check : Read -> List String
    check rg =
      (if any (\ix => elem ("own ClassCurrent seek " ++ identText ix.name ++ " prefix at-scan 0") rg.occurrences) byCourse
            then [] else [rg.name ++ ": ClassCurrent is not sought by its course index: " ++ show rg.occurrences])
      ++ (if any (\k => any (\ix => elem (printItem (IndexScanItem (target k) ix)) rg.items) byCourse
                        && any (\it => isPrefixOf "NESTED_LOOP_PLAIN(" it && inner (identText (aliasIdent (MkOccId k))) it) rg.items) [0 .. 8]
            then [] else [rg.name ++ ": ClassCurrent's course seek is not on the inner side of a nested loop: " ++ rg.advice])
    -- CourseGrade sought by an index whose first column is course (its heading's first attribute: course, label), its
    -- course from CourseSubject's row: a seek by label alone reads every course of the grade again for each subject
    -- spelling, |spellings| x N (Plan.Enumerate.innerLead). Held of every grade read.
    gradeKeyed : Read -> List String
    gradeKeyed rg =
      let byGradeCourse = map (.ident) (filter (\f => f.rel == "CourseGrade" && take 1 f.cols == [0]) names) in
      concatMap (\o => if isPrefixOf "own CourseGrade seek " o
                            && not (any (\ix => isPrefixOf ("own CourseGrade seek " ++ identText ix.name ++ " ") o) byGradeCourse)
                         then [rg.name ++ ": CourseGrade is not sought by its course: " ++ show rg.occurrences] else [])
                rg.occurrences
    -- whether the statement's ORDER BY leads with the parent-row number
    ordinalFirst : String -> Bool
    ordinalFirst s = go (unpack s)
      where
        go : List Char -> Bool
        go [] = False
        go cs@(_ :: rest) =
          if isPrefixOf (unpack " ORDER BY ") cs
            then isSuffixOf (unpack (identText nestOrdinal)) (takeWhile (\c => c /= ',' && c /= ' ') (drop 10 cs))
            else go rest
    child : String -> String -> List QualIdent -> List String -> ChildFacts -> List String
    child nm rel ixs ps c =
      (if childName c == nm then [] else [nm ++ ": the child planned is " ++ childName c])
      ++ (if childParams c == ps then [] else [nm ++ ": binds " ++ show (childParams c)])
      ++ (if isInfixOf "WITH ORDINALITY" (childSql c) && ordinalFirst (childSql c) then []
          else [nm ++ ": its rows are not numbered and ordered by their parent row: " ++ childSql c])
      ++ (if any (isPrefixOf "rows scan") (childOccurrences c) then [] else [nm ++ ": its parent rows are not read: " ++ show (childOccurrences c)])
      ++ concatMap (\o => if sought o then [] else [nm ++ ": a relation read other than by a key or prefix seek: " ++ o]) (childOccurrences c)
      ++ (if any (\ix => any (isPrefixOf ("own " ++ rel ++ " seek " ++ identText ix.name ++ " ")) (childOccurrences c)) ixs then []
          else [nm ++ ": " ++ rel ++ " is not sought by its parent's columns: " ++ show (childOccurrences c)])
      ++ (if any (\k => any (\ix => elem (printItem (IndexScanItem (target k) ix)) (childItems c)) ixs
                        && any (\it => isPrefixOf "NESTED_LOOP_PLAIN(" it && inner (identText (aliasIdent (MkOccId k))) it) (childItems c)) [0 .. 4]
            then [] else [nm ++ ": " ++ rel ++ "'s seek is not the inner side of a nested loop: " ++ childAdvice c])
    attached : List String
    attached = case filter (\rg => rg.name == programNamed "courseClassesNested") rs of
      [rg] => case rg.children of
        [e] => child "enrollments" "Enrollment" (indexesOf names "Enrollment" (\f => take 1 f.cols == [0]))
                 ["parent.class"] e
               ++ (case childKids e of
                     [g] => child "begins" "EnrollmentBegin" (indexesOf names "EnrollmentBegin" isKey)
                              ["parent.enrollment", "parent.learner"] g
                     ks => ["courseClassesNested's enrollments have children " ++ show (map childName ks)])
        cs => ["courseClassesNested has children " ++ show (map childName cs)]
      _ => ["courseClassesNested is not planned once"]
    same : String -> String -> List String
    same nested flat = case (filter (\rg => rg.name == programNamed nested) rs, filter (\rg => rg.name == programNamed flat) rs) of
      ([n], [f]) => if sort n.occurrences == sort f.occurrences then []
                    else [nested ++ " reads its relations otherwise than " ++ flat ++ ": " ++ show n.occurrences ++ " against " ++ show f.occurrences]
      _ => [nested ++ " and " ++ flat ++ " are not each planned once"]

-- The range fixture's checks (metis analytics' LearnerStageDay over a school-day span, R4-NEST): stagesInSpan binds
-- subject and grade by equality and ranges schoolDay between two scalar parameters; stagesInSpans ranges it between the
-- columns of each row of a relation parameter of spans. The bound: one index descent per span, its rows the span's
-- alone, O(log n + rows) a span: an index (subject, grade, schoolDay) drafted for the range, each read seeking it as a
-- range seek (the comparison its index condition, no filter), the spans read on the outer side of a nested loop whose
-- inner side is that seek. It fails on no such index, a seek of another shape or index, or the spans not driving.
rangeChecks : Planned -> List String
rangeChecks (MkPlannedReads rs names _) =
  (if sort (map (\rg => rg.name) rs) == sort (map programNamed ["stagesInSpan", "stagesInSpans"]) then []
     else ["the reads planned are " ++ show (map (\rg => rg.name) rs)])
  ++ (if isNil ranged then ["no index of LearnerStageDay ranges schoolDay after subject and grade: " ++ show (map (\f => (f.rel, f.cols)) names)] else [])
  ++ concatMap seeks rs
  ++ (case filter (\rg => rg.name == programNamed "stagesInSpans") rs of
        [rg] => (if any (isPrefixOf "rows scan") rg.occurrences then [] else [rg.name ++ ": its spans are not read: " ++ show rg.occurrences])
                ++ (if any (\k => any (\ix => elem (printItem (IndexScanItem (target k) ix)) rg.items) ranged
                                  && any (\it => isPrefixOf "NESTED_LOOP_PLAIN(" it && inner (identText (aliasIdent (MkOccId k))) it) rg.items) [0, 1]
                      then [] else [rg.name ++ ": the range seek is not the inner side of a nested loop over the spans: " ++ rg.advice])
        _ => ["stagesInSpans is not planned once"])
  where
    programNamed : String -> String
    programNamed n = "school_reader_app_reader_" ++ n
    -- LearnerStageDay's heading: grade 0, learner 1, schoolDay 2, stage 3, subject 4
    ranged : List QualIdent
    ranged = map (.ident) (filter (\f => andB (f.rel == "LearnerStageDay") (elem (take 3 f.cols) (the (List (List Bits32)) [[0, 4, 2], [4, 0, 2]]))) names)
    inner : String -> String -> Bool
    inner alias it = isInfixOf (alias ++ " ") it || isInfixOf (alias ++ ")") it
    seeks : Read -> List String
    seeks rg = case filter (isPrefixOf "own LearnerStageDay ") rg.occurrences of
      [o] => if any (\ix => isPrefixOf ("own LearnerStageDay seek " ++ identText ix.name ++ " range ") o) ranged then []
             else [rg.name ++ ": LearnerStageDay is not one range seek of its ranged index: " ++ o]
      os => [rg.name ++ ": LearnerStageDay is not read once: " ++ show os]

-- The drive-order fixture's checks (metis analytics' levelEndTests, R4-NEST): endTests reads LearnerEndTest at a level
-- (subject and grade, two parameters) and its learner's LearnerStanding by key; endTestSittings joins the LoopSitting
-- its result names by LoopSitting's whole key (learner, result); endTestLevelSittings binds that sitting to the level
-- too. The bound: drive from the level's end tests by an index whose first column the parameters bind, then probe each
-- later relation by its key, O(the level's end tests) rows. A join must never cost an earlier relation its index: each
-- read seeks LearnerEndTest exactly as endTests does, LoopSitting by its key, and no relation is read whole.
driveChecks : Planned -> List String
driveChecks (MkPlannedReads rs names _) =
  (if sort (map (\rg => rg.name) rs) == sort (map programNamed ["endTests", "endTestSittings", "endTestLevelSittings"]) then []
     else ["the reads planned are " ++ show (map (\rg => rg.name) rs)])
  ++ concatMap (\rg => concatMap (\o => if sought o then [] else [rg.name ++ ": a relation read other than by a key or prefix seek: " ++ o])
                                rg.occurrences) rs
  ++ concatMap (\rg => case filter (isPrefixOf "own LearnerEndTest ") rg.occurrences of
                        [o] => if any (\ix => isPrefixOf ("own LearnerEndTest seek " ++ identText ix.name ++ " ") o) byLevel then []
                               else [rg.name ++ ": LearnerEndTest is not sought by the level: " ++ o ++ " " ++ rg.advice]
                        os => [rg.name ++ ": LearnerEndTest is not read once: " ++ show os]) rs
  ++ concatMap (\rg => if rg.name == programNamed "endTests" then [] else
                        case filter (isPrefixOf "own LoopSitting ") rg.occurrences of
                          [o] => if any (\ix => isPrefixOf ("own LoopSitting seek " ++ identText ix.name ++ " ") o) (indexesOf names "LoopSitting" isKey)
                                   then [] else [rg.name ++ ": LoopSitting is not probed by its key: " ++ o ++ " " ++ rg.advice]
                          os => [rg.name ++ ": LoopSitting is not read once: " ++ show os]) rs
  where
    programNamed : String -> String
    programNamed n = "school_reader_app_reader_" ++ n
    sought : String -> Bool
    sought o = isPrefixOf "rows scan" o || (isInfixOf " seek " o && (isInfixOf " key at-scan" o || isInfixOf " prefix at-scan" o))
    -- LearnerEndTest's indexes whose first column is grade or subject (its heading: form, grade, learner, result,
    -- schoolDay, subject, verdict)
    byLevel : List QualIdent
    byLevel = map (.ident) (filter (\f => f.rel == "LearnerEndTest" && any (\c => elem c [1, 5]) (take 1 f.cols)) names)

-- The probe fixture's checks (shop-v3): Review's (sku, productName) is included in Product's (sku, name), a superkey of
-- Product's key, so (Check.Schema.Inclusion, N-KEYS) it is a native foreign key onto a UNIQUE on exactly (sku, name):
-- addReviews inserts its rows with that one native check and runs no commit probe (an inclusion onto a target holding
-- no key is refused, so commit probes run only for set-wise inclusions, whose selected sides wait on typed selections);
-- addProducts inserts the parent with none.
probeChecks : Planned -> List String
probeChecks (MkPlannedReads _ _ ws) = case ws of
  [(products, [p]), (reviews, [ins])] =>
    (if isSuffixOf "addProducts" products && isSuffixOf "addReviews" reviews then [] else ["the writes planned are " ++ show (map fst ws)])
    ++ (if isPrefixOf "change INSERT INTO " p && isSuffixOf " checks 0" p then [] else ["addProducts: " ++ p])
    ++ (if isInfixOf " conflict replay-probe " p && isInfixOf " JOIN \"Shop\".\"Product\" AS g__1 ON g__1.\"sku\" = g__0.\"sku\" AND " p && isInfixOf " <> " p then []
        else ["addProducts: a stored Product differing from a submitted one is not probed: " ++ p])
    ++ (if isPrefixOf "change INSERT INTO " ins && isSuffixOf " checks 1" ins then [] else ["addReviews' insert is not checked natively once: " ++ ins])
    ++ (if isInfixOf " fk-probe SELECT " ins && isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM \"Shop\".\"Product\"" ins then []
        else ["addReviews' foreign key has no probe of the submitted keys no Product holds: " ++ ins])
  _ => ["the writes planned are " ++ show ws]

-- Which side of an inclusion its selection stands on.
data SelectedSide = ChildSide | ParentSide

-- The media fixture's checks: MediaAddress's insert names url and verdict alone, orders its batch by sha256(url) and
-- checks a given urlDigest against it; each set-wise inclusion's probe filters the arrivals by the child's selection
-- (before NOT EXISTS) and the parent by its own (inside it), by constraint.
mediaChecks : Planned -> List String
mediaChecks (MkPlannedReads _ _ ws) = case ws of
  [(name, sts)] =>
    (if isSuffixOf "mediaVerdictsWrite" name then [] else ["the write planned is " ++ name])
    ++ (case filter (isInfixOf "INSERT INTO \"TimebackStored\".\"MediaAddress\"") sts of
          [addr] =>
            (if isInfixOf "(\"url\", \"verdict\") SELECT " addr then [] else ["MediaAddress's insert names a column the database computes: " ++ addr])
            ++ (if isInfixOf "ORDER BY pg_catalog.sha256(" addr then [] else ["MediaAddress's batch is not ordered by its computed key: " ++ addr])
            ++ (if isInfixOf " computed-check urlDigest__derived__check SELECT " addr && isInfixOf "\"urlDigest\" <> pg_catalog.sha256(" addr then []
                else ["MediaAddress's given urlDigest is not checked against sha256(url): " ++ addr])
          _ => ["MediaAddress is not inserted once: " ++ show sts])
    ++ selected sts "_109" ChildSide ++ selected sts "_114" ChildSide ++ selected sts "_113" ParentSide ++ selected sts "_108" ParentSide
  _ => ["the writes planned are " ++ show (map fst ws)]
  where
    -- the probe's text before and after its NOT EXISTS: the child's rows, the parent's
    split : String -> (String, String)
    split st = go [] (unpack st)
      where
        go : List Char -> List Char -> (String, String)
        go acc [] = (pack (reverse acc), "")
        go acc (c :: cs) = if isPrefixOf (unpack "NOT EXISTS") (c :: cs) then (pack (reverse acc), pack (c :: cs)) else go (c :: acc) cs
    selected : List String -> String -> SelectedSide -> List String
    selected sts suffix side = case filter (\st => isPrefixOf "probe " st && isInfixOf (suffix ++ " ") st) sts of
      [st] => let (pre, post) = split st
                  filtered = \t => isInfixOf "\"verdict\" = " t in
              case side of
                ChildSide => if filtered pre && not (filtered post) then [] else ["probe" ++ suffix ++ ": the child's selection is not before its antijoin alone: " ++ st]
                ParentSide => if filtered post && not (filtered pre) then [] else ["probe" ++ suffix ++ ": the parent's selection is not inside its antijoin alone: " ++ st]
      _ => ["no one commit probe of the inclusion" ++ suffix ++ ": " ++ show sts]

-- The planner's lookups over probe.desc's checked schema answer evidence or an internal error, never a default: the
-- foreign keys out of a relation are read off its declaration (no relation the catalogue lacks can be asked), and a
-- parameter a statement does not bind is an ICE (never a name PostgreSQL is left to refuse); a bound one is its $n.
lookupChecks : (0 pg : Pg19Assumed) -> SemanticDesc -> List String
lookupChecks pg d = case (checkSchema pg) (unspanned d (MkEmitMap [])) of
  Done (cs ** _) =>
    let shop = MkSchemaName "Shop" in
    (case relationNamed cs (MkQualName shop (userNameLit "Review")) of
          Found rg => (case nativeFksOf cs rg of
            [_] => []
            _ => ["Review's one native foreign key is not found"])
          Missing => ["probe.desc declares no Review"])
    ++ (case scalarParamAt {r = EmptyRoster} [SplitColumn 0 (MkAttribute (Authored (identLit (userNameLit "sku"))) TyInt4), ScalarArg "n" TyInt4] (ByName "absent") TyInt4 of
          Internal _ => []
          Done e => ["an unbound scalar parameter spells " ++ printExpr e ++ ", not an internal error"]
          Refused _ => ["an unbound scalar parameter is refused, not an internal error"])
    ++ (case scalarParamAt {r = EmptyRoster} [SplitColumn 0 (MkAttribute (Authored (identLit (userNameLit "sku"))) TyInt4), ScalarArg "n" TyInt4] (ByName "n") TyInt4 of
          Done e => if printExpr e == "$2" then [] else ["the scalar parameter n spells " ++ printExpr e ++ ", not $2"]
          _ => ["the bound scalar parameter n is not spelled"])
    ++ (case scalarParamAt {r = EmptyRoster} [ScalarArg "n" TyInt4] (ByName "n") TyText of
          Internal _ => []
          _ => ["a scalar parameter read at another type than its slot's is spelled, not an internal error"])
    ++ (case (relationNamed cs (MkQualName shop (userNameLit "Review")), relationNamed cs (MkQualName shop (userNameLit "Product"))) of
          (Found rg, Found pg) => (case rowsParamAt [ScalarArg "n" TyInt4] (ByName "absent") (heading (envOf cs) rg) of
              Internal _ => []
              Done _ => ["an unbound relation parameter spells an array, not an internal error"]
              Refused _ => ["an unbound relation parameter is refused, not an internal error"])
            ++ (case rowsParamAt [RowsArg "rows" (heading (envOf cs) pg)] (ByName "rows") (heading (envOf cs) rg) of
              Internal _ => []
              _ => ["a relation parameter read at another heading than its own is spelled, not an internal error"])
            -- ROW-ABI: a relation parameter is one array of its heading's row type
            ++ (case rowsParamAt [RowsArg "rows" (heading (envOf cs) rg)] (ByName "rows") (heading (envOf cs) rg) of
              Done (RowArray e) => if printExpr e == "$1" then [] else ["the relation parameter rows spells " ++ printExpr e ++ ", not $1"]
              Done (ColumnArrays _) => ["the relation parameter rows spells one array a field, not one row array"]
              _ => ["the bound relation parameter rows is not spelled"])
            ++ (case rowsParamAt (map ParentField (heading (envOf cs) rg).attributes) ParentKey (heading (envOf cs) rg) of
              Done (ColumnArrays es) => if length (forget es) == length (heading (envOf cs) rg).attributes then [] else ["a child's parent rows spell " ++ show (length (forget es)) ++ " arrays, not one per parent column"]
              Done (RowArray _) => ["a child's parent rows spell one row array, not one array a parent column"]
              _ => ["a child's parent rows are not spelled"])
            ++ (case rowsParamAt [RowsArg "rows" (heading (envOf cs) rg)] ParentKey (heading (envOf cs) rg) of
              Internal _ => []
              _ => ["an author's relation parameter is read as a child's parent rows"])
          _ => ["probe.desc declares no Review or no Product"])
  Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
  Internal ice => ["internal: " ++ renderDoc (iceDoc ice)]

-- The sums fixture's checks (Web, its Item holding a Shape sum, dot or square of a side): addItems writes Item's
-- whole sum cells from its rows parameter, and squareSides reads the items whose shape is a square, by its tag.
sumsChecks : Planned -> List String
sumsChecks (MkPlannedReads rs _ ws) =
  (if any (\rg => rg.name == "squareSides") rs then [] else ["squareSides was not planned"])
  ++ (case lookup "addItems" ws of { Nothing => ["addItems was not planned"]; Just _ => [] })

-- The counted-owner fixture's checks: refresh is planned, two inserts and no UPDATE of any relation; cohortOf reads the
-- aggregating derived relation CourseCohort (Let (GroupBy ..) (its reader)) through the statement fence its body is laid as:
-- the one cohort its key pins grouped inside the fence, its members sought by their key there, the fence read by its columns.
countedOwnerChecks : Planned -> List String
countedOwnerChecks (MkPlannedReads rs _ ws) =
  (case lookup "refresh" ws of
    Nothing => ["refresh was not planned"]
    Just sts => concatMap (\s => if isInfixOf "UPDATE" s then ["refresh updates: " ++ s] else []) sts
      ++ (if length (filter (isInfixOf "INSERT INTO") sts) == 2 then [] else ["refresh plans " ++ show (length sts) ++ " statements: " ++ show sts]))
  ++ (case filter (\rg => rg.name == "cohortOf") rs of
        [rg] => concatMap (\(part, what) => if isInfixOf part rg.sql then [] else ["cohortOf " ++ what ++ ": " ++ rg.sql])
                  [ ("WITH q__1 AS MATERIALIZED (SELECT", "does not lay CourseCohort's body as a statement fence")
                  , ("WHERE g__0.\"cohort\" = $1 AND g__0.\"course\" = $2 GROUP BY g__0.\"cohort\", g__0.\"course\")", "does not group the one keyed cohort inside its fence")
                  , (" FROM q__1 AS g__2 WHERE g__2.\"cohort\" = $1 AND g__2.\"course\" = $2", "does not read the fence by its columns") ]
                ++ (if isInfixOf "INDEX_SCAN(g__0@q__1 \"Analytics\".\"CourseCohortMember__pkey\")" rg.advice then []
                    else ["cohortOf does not seek its members by their key inside the fence: " ++ rg.advice])
        _ => ["cohortOf is not planned once: " ++ show (map (.name) rs)])

-- The owner's keys in identifier order (qti-history's filter-drivers `owner=` read: LiveOwner keyed (identifier, kind),
-- read under equality on kind, owner and ownerDigest, its result ordered by identifier; a column its row's key
-- determines is dropped from the order). fixtures/liveowner.desc reads LiveOwner alone (filterOwnerIdentifierAsc);
-- fixtures/liveowner-keys.desc, the shipped shape, joins each owned key to its OwnedKey row by that row's key
-- (filterOwnerKeysIdentifierAsc), with no other read to share an index with. The bound the representation gives: one
-- btree descent on an index whose prefix is the equality columns then identifier, reading the owner's rows once each,
-- in order, then one key probe per row of each joined relation, and nothing above them. The plan holds it: one
-- problem, no sort, no fence; LiveOwner scanned first (the nested loop keeps its order) by a prefix seek of (kind,
-- owner, ownerDigest, identifier) (heading positions 1, 2, 3, then 0) delivering one key of order; each joined relation
-- after it by a probe of its key (a constant number of rows a probe); and its rows no more than LiveOwner's one seek
-- visits. A plan that walks the key's index (identifier, kind) and filters the owner, seeks (kind, owner, ownerDigest)
-- and sorts, or drives from a joined relation, fails it.
ownerReadChecks : (read : String) -> (joined : List String) -> Planned -> List String
ownerReadChecks read joined (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf read rg.name) rs of
  [rg] =>
    (if isSuffixOf " ORDER BY g__0.\"identifier\"" rg.sql then [] else [rg.name ++ ": does not order by identifier alone: " ++ rg.sql])
    ++ (case rg.plan of
          [p] =>
            (if p.sorted then [rg.name ++ ": sorts its rows above its scans"] else [])
            ++ (if p.fences == 0 then [] else [rg.name ++ ": fences its region"])
            ++ (case p.scans of
                  (s :: ks) =>
                    (if s.relation == "LiveOwner" && s.indexCols == [1, 2, 3, 0] then []
                       else [rg.name ++ ": does not drive from LiveOwner by (kind, owner, ownerDigest, identifier): " ++ s.relation ++ " " ++ show s.indexCols])
                    ++ (case s.shape of
                          Found PrefixSeek => []
                          _ => [rg.name ++ ": LiveOwner's scan is not one prefix seek"])
                    ++ (if s.ordered == 1 then [] else [rg.name ++ ": LiveOwner's scan delivers " ++ show s.ordered ++ " keys of order, not identifier"])
                    ++ (if map (\k => k.relation) ks == joined then [] else [rg.name ++ ": joins " ++ show (map (\k => k.relation) ks) ++ ", not " ++ show joined])
                    ++ concatMap (\k => if isConstantBound k.visits then []
                                         else [rg.name ++ ": " ++ k.relation ++ " is not probed by its key (one row a probe)"]) ks
                    ++ (if compareBound p.rows s.visits == GT then [rg.name ++ ": its rows exceed what LiveOwner's one seek visits"] else [])
                  [] => [rg.name ++ ": scans no relation"])
          ps => [rg.name ++ ": is " ++ show (length ps) ++ " problems, not one"])
  _ => [read ++ " is not planned once: " ++ show (map (.name) rs)]

-- The disjunctions of existence tests (fixtures/or-exists.desc, QTI's owner filter `or(not(hasOwner), ownerMeets)`
-- relationally: Entry, its owner edge EntryOwner keyed by identifier, and Blocked). The bound: each arm one region; each
-- test one keyed probe per outer row, an index descent on the inner relation's key bound by the outer row, never a scan
-- of the inner relation; the union's rows the arms' sum. visibleTo, `or(not(owned), ownedBy(owner))`, is the disjoint
-- arms `Entry ▷ EntryOwner` and `Entry ⋉ EntryOwner(owner)` (the second arm's `⋉ EntryOwner` is implied by its
-- `⋉ EntryOwner(owner)`, its conjuncts among those, and dropped: PostgreSQL would remove it as a self-join, leaving its
-- advice unmatched); flaggedOrUnowned, `or(flagged, not(owned))`,
-- is `σ_flagged Entry` and `σ_¬flagged (Entry ▷ EntryOwner)`; both are UNION ALL (each entry in one arm, its identifier
-- its key). neitherOwnedByNorBlocked, `not(or(ownedBy(owner), blocked))`, is one region, the AND of its two NOT EXISTS.
-- No plan's SQL holds an OR, so no EXISTS stands under one (PostgreSQL would run it per outer row as a SubPlan). A
-- union's advice states its own level: NO_GATHER of unnamed_subquery and of each arm's subquery.
orExistsChecks : Planned -> List String
orExistsChecks (MkPlannedReads rs _ _) =
  one "visibleTo" 2 [["EntryOwner"], ["EntryOwner"]]
  ++ one "flaggedOrUnowned" 2 [[], ["EntryOwner"]]
  ++ one "neitherOwnedByNorBlocked" 1 [["EntryOwner", "Blocked"]]
  ++ one "ownedFlaggedOrBlocked" 3 [["EntryOwner"], ["Blocked"], ["EntryOwner", "Blocked"]]
  ++ one "firstVisible" 2 [["EntryOwner"], ["EntryOwner"]]
  ++ limited "firstVisible"
  where
    sorted : List String -> List String
    sorted = sort

    -- A test's inner scan: a keyed seek bound by the outer row.
    keyedProbe : String -> ScanFacts -> List String
    keyedProbe name s =
      (if s.bound then [] else [name ++ ": scans " ++ s.relation ++ " whole, not under its outer row"])
      ++ (case s.shape of
            Found KeySeek => []
            Found PrefixSeek => []
            _ => [name ++ ": its scan of " ++ s.relation ++ " is no keyed seek"])

    relationOf : ScanFacts -> String
    relationOf s = s.relation

    -- Each problem: the outer Entry, then the inner relations its tests probe, each keyed.
    problem : String -> (ProblemFacts, List String) -> List String
    problem name (p, inner) =
      let innerScans = filter (\s => s.relation /= "Entry") p.scans in
      (if length (filter (\s => s.relation == "Entry") p.scans) == 1 then [] else [name ++ ": does not scan Entry once"])
      ++ (if sorted (map relationOf innerScans) == sorted inner then []
          else [name ++ ": its arm probes " ++ show (map relationOf innerScans) ++ ", not " ++ show inner])
      ++ concatMap (keyedProbe name) innerScans
      ++ (if p.fences == 0 then [] else [name ++ ": fences its region"])

    count : String -> String -> Nat
    count needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] k = k
        go cs@(_ :: rest) k = if isPrefixOf (unpack needle) cs then go rest (S k) else go rest k

    -- a limit over disjoint arms cuts their union once, after its order, each arm first ordered and cut to the limit
    -- (an ordered seek reading at most 3 rows), merged by their order: arms x 3 rows read, never an arm whole
    limited : String -> List String
    limited suffix = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] => (if isSuffixOf " ORDER BY \"identifier\" LIMIT 3::int8" rg.sql then [] else [suffix ++ ": its union is not ordered then cut to 3: " ++ rg.sql])
             -- each arm reads its order off its seek and stops at 3 rows: no sort in any arm, each arm cut to 3
             ++ (if all (\p => not p.sorted) rg.plan then [] else [suffix ++ ": an arm sorts its rows"])
             ++ (if count " LIMIT 3::int8 OFFSET 0) AS q__" rg.sql == length rg.plan then []
                 else [suffix ++ ": its arms are not each cut to 3 in their order: " ++ rg.sql])
      _ => [suffix ++ " is not planned once"]

    one : String -> Nat -> List (List String) -> List String
    one suffix arms inner = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] =>
        (if length rg.plan == arms then [] else [suffix ++ ": is " ++ show (length rg.plan) ++ " problems, not " ++ show arms])
        ++ (if arms == 1 || isInfixOf " UNION ALL " rg.sql then [] else [suffix ++ ": its arms are not one UNION ALL: " ++ rg.sql])
        ++ (if isInfixOf " OR " rg.sql then [suffix ++ ": states an OR: " ++ rg.sql] else [])
        ++ (if length rg.plan == length inner
              then concatMap (problem suffix) (zip (sortBy (\a, b => compare (length a.scans) (length b.scans)) rg.plan) inner)
              else [])
      _ => [suffix ++ " is not planned once: " ++ show (map (.name) rs)]

-- The owner's keys paged by keyset in identifier order (fixtures/liveowner-page.desc: the owner read under `page`,
-- keyset, by identifier). The bound: each page one btree descent on (kind, owner, ownerDigest, identifier), the first
-- from the owner's first key, the next from its anchor, reading at most the page's rows (its size + 1), never OFFSET
-- and never a sort. The plan holds it: each statement one problem, unsorted, one scan of LiveOwner on that index
-- delivering identifier, the first a prefix seek, the next a range seek (the anchor `identifier > $5` an index
-- condition, every row it reads output), each under LIMIT the page's rows ($4); so a statement whose scan filters,
-- sorts or reads another index fails it. fixtures/liveowner-page-desc.desc pages the same read by identifier
-- descending: the same index read backward from the owner's last key, its anchor `identifier < $5`, no sort.
pageChecks : (read : String) -> (order : String) -> (anchor : String) -> Planned -> List String
pageChecks read order anchor (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf read rg.name) rs of
  [rg] =>
    (if rg.params == ["kind", "owner", "ownerDigest", "page.rows"] then [] else [rg.name ++ ": its first page binds " ++ show rg.params])
    ++ (if isSuffixOf (" ORDER BY " ++ order ++ " LIMIT $4") rg.sql then [] else [rg.name ++ ": its first page is not its order under LIMIT $4: " ++ rg.sql])
    ++ scanOnce "first page" PrefixSeek rg.plan
    ++ (case rg.after of
          [a] =>
            (if a.cursor == ["identifier"] then [] else [rg.name ++ ": its cursor is " ++ show a.cursor])
            ++ (if a.afterParams == ["kind", "owner", "ownerDigest", "page.rows", "page.anchor.0"] then [] else [rg.name ++ ": its next page binds " ++ show a.afterParams])
            ++ (if isInfixOf anchor a.afterSql && isSuffixOf (" ORDER BY " ++ order ++ " LIMIT $4") a.afterSql then []
                else [rg.name ++ ": its next page is not past its anchor in its order under LIMIT $4: " ++ a.afterSql])
            ++ scanOnce "next page" RangeSeek a.afterPlan
          _ => [rg.name ++ ": is not a keyset page of one after-anchor statement"])
  _ => [read ++ " is not planned once: " ++ show (map (.name) rs)]
  where
    scanOnce : String -> SeekShape -> List ProblemFacts -> List String
    scanOnce which want [p] =
      (if p.sorted then [which ++ " sorts"] else [])
      ++ (case p.scans of
            [s] => (if s.relation == "LiveOwner" && s.indexCols == [1, 2, 3, 0] && s.ordered == 1 then []
                      else [which ++ " does not read LiveOwner by (kind, owner, ownerDigest, identifier) in order: " ++ show s.indexCols])
                   ++ (if s.shape == Found want then [] else [which ++ " is not one " ++ (case want of { PrefixSeek => "prefix"; _ => "range" }) ++ " seek"])
            _ => [which ++ " scans more than LiveOwner"])
    scanOnce which _ ps = [which ++ " is " ++ show (length ps) ++ " problems"]

-- The owner's keys paged by position in identifier order (fixtures/liveowner-positioned.desc: the owner read under
-- `page`, positioned, by identifier). The bound: a page at any position is its rank index's Select (O(log n) nodes, run
-- once as an InitPlan) and one descent on (kind, owner, ownerDigest, identifier) from the row it finds, reading at most
-- the page's rows (its size + 1), never OFFSET and never a sort. The plan holds it: one statement, one problem,
-- unsorted, one scan of LiveOwner on that index delivering identifier, an anchored seek whose anchor
-- `identifier >= (SELECT … FROM <rank select>(kind, owner, ownerDigest, $4))` is an index condition, under LIMIT the
-- page's rows ($5); its parameters the read's, then the position, then the rows; no statement after an anchor.
positionedChecks : Planned -> List String
positionedChecks (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf "pageOwnerIdentifierAsc" rg.name) rs of
  [rg] =>
    (if rg.params == ["kind", "owner", "ownerDigest", "page.position", "page.rows"] then [] else [rg.name ++ ": binds " ++ show rg.params])
    ++ (if isSuffixOf " ORDER BY g__0.\"identifier\" LIMIT $5" rg.sql then [] else [rg.name ++ ": is not its order under LIMIT $5: " ++ rg.sql])
    ++ (if isInfixOf "g__0.\"identifier\" >= (SELECT l__0.c__0 FROM \"__grizzle__" rg.sql && isInfixOf ".rf__" rg.sql && isInfixOf "($1, $2, $3, $4) AS l__0(c__0))" rg.sql then []
        else [rg.name ++ ": its anchor is not its rank index's Select at $4 of its scope: " ++ rg.sql])
    ++ (if isInfixOf "OFFSET" rg.sql then [rg.name ++ ": states OFFSET: " ++ rg.sql] else [])
    ++ (if isNil rg.after then [] else [rg.name ++ ": plans a statement after an anchor"])
    ++ (case rg.plan of
          [p] =>
            (if p.sorted then [rg.name ++ " sorts"] else [])
            ++ (case p.scans of
                  [s] => (if s.relation == "LiveOwner" && s.indexCols == [1, 2, 3, 0] && s.ordered == 1 then []
                            else [rg.name ++ " does not read LiveOwner by (kind, owner, ownerDigest, identifier) in order: " ++ show s.indexCols])
                         ++ (if s.shape == Found RangeSeek then [] else [rg.name ++ " is not one range seek from its anchor"])
                  _ => [rg.name ++ " scans more than LiveOwner"])
          ps => [rg.name ++ " is " ++ show (length ps) ++ " problems"])
  _ => ["pageOwnerIdentifierAsc is not planned once: " ++ show (map (.name) rs)]

-- The owner's keys paged by position within a range of its order (fixtures/liveowner-positioned-range.desc: the owner
-- read by identifier from `from` on, positioned): a position within the range is the rows below its start (the rank
-- index's Count of identifiers below `from`, O(log n)) plus the page's position, so the page is still one Select and one
-- seek, never OFFSET nor a sort, the range itself an index condition of the same seek.
positionedRangeChecks : Planned -> List String
positionedRangeChecks (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf "pageOwnerIdentifierAsc" rg.name) rs of
  [rg] =>
    (if rg.params == ["from", "kind", "owner", "ownerDigest", "page.position", "page.rows"] then [] else [rg.name ++ ": binds " ++ show rg.params])
    ++ (if isInfixOf "g__0.\"identifier\" >= $1" rg.sql then [] else [rg.name ++ ": its range is not stated: " ++ rg.sql])
    ++ (if isInfixOf "($2, $3, $4, $5 + " rg.sql && isInfixOf "($2, $3, $4, $1))" rg.sql then []
        else [rg.name ++ ": its position is not the Count below its start plus $5: " ++ rg.sql])
    ++ (if isInfixOf "OFFSET" rg.sql then [rg.name ++ ": states OFFSET: " ++ rg.sql] else [])
    ++ (case rg.plan of
          [p] => (if p.sorted then [rg.name ++ " sorts"] else [])
                 ++ (case p.scans of
                       [s] => if s.relation == "LiveOwner" && s.indexCols == [1, 2, 3, 0] then [] else [rg.name ++ " does not read LiveOwner's (kind, owner, ownerDigest, identifier) index"]
                       _ => [rg.name ++ " scans more than LiveOwner"])
          ps => [rg.name ++ " is " ++ show (length ps) ++ " problems"])
  _ => ["pageOwnerIdentifierAsc is not planned once: " ++ show (map (.name) rs)]

-- A result column the head computes (R6's GZ0090: a read projecting a sum's `cases` over Item.shape, or
-- lowerAscii(title)), ordered by the canonical whole-heading order. fixtures/computed-after-key.desc (squareSides:
-- id, then the cases term): the computed column follows Item's key, which determines it, so it breaks no tie and is
-- dropped from the order: ORDER BY id, delivered by Item's key index, no sort. fixtures/computed-first.desc
-- (squareSides as `fold`, lowerAscii(title), then id): the computed column leads, no scan delivers it, so the region
-- sorts its output once, by the output column's label then id. Never a refusal.
computedChecks : (sorts : Bool) -> (order : String) -> Planned -> List String
computedChecks sorts order (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf "squareSides" rg.name) rs of
  [rg] =>
    (if isSuffixOf (" ORDER BY " ++ order) rg.sql then [] else [rg.name ++ ": does not order by " ++ order ++ ": " ++ rg.sql])
    ++ (case rg.plan of
          [p] => if p.sorted == sorts then [] else [rg.name ++ (if sorts then ": does not sort its output" else ": sorts its output")]
          ps => [rg.name ++ ": is " ++ show (length ps) ++ " problems"])
  _ => ["squareSides is not planned once: " ++ show (map (.name) rs)]

-- An order mixing directions (fixtures/liveowner-mixed.desc: the owner's keys by updatedAt descending, then identifier
-- ascending). The bound is still one ordered walk: one descent on (kind, owner, ownerDigest, updatedAt, identifier
-- DESC), read backward from the owner's last key, its rows in the wanted order, no sort. The plan holds it: one
-- problem, unsorted, one scan of LiveOwner on that index delivering both keys of order; ORDER BY updatedAt DESC,
-- identifier. Its name by its columns (LiveOwner__kind__owner__ownerDigest__updatedAt__identifier__0desc__idx) is 69
-- bytes, past NAMEDATALEN, so it is named by its definition (`i__<digest>`), which PostgreSQL keeps whole: the advice
-- names exactly the index the DDL creates.
mixedChecks : Planned -> List String
mixedChecks (MkPlannedReads rs names _) = case filter (\rg => isSuffixOf "recentOwnerKeys" rg.name) rs of
  [rg] =>
    (if isSuffixOf " ORDER BY g__0.\"updatedAt\" DESC, g__0.\"identifier\"" rg.sql then [] else [rg.name ++ ": does not order by updatedAt DESC, identifier: " ++ rg.sql])
    ++ (case filter (\ix => andB (ix.rel == "LiveOwner") ix.descending) names of
          [n] =>
            (if length (identText n.ident.name) <= 63 && isPrefixOf "i__" (identText n.ident.name) then [] else [rg.name ++ ": its index's name " ++ identText n.ident.name ++ " is not a content name within 63 bytes"])
            ++ (if isInfixOf (identText n.ident.name) rg.advice then [] else [rg.name ++ ": does not scan its index storing identifier descending: " ++ rg.advice])
          ixs => [rg.name ++ ": plans " ++ show (length ixs) ++ " indexes storing a column descending, not 1"])
    ++ concatMap (\n => if length (identText n.ident.name) <= 63 then [] else ["an index name past 63 bytes: " ++ identText n.ident.name]) names
    ++ (case rg.plan of
          [p] =>
            (if p.sorted then [rg.name ++ ": sorts its rows"] else [])
            ++ (case p.scans of
                  [s] => (if s.ordered == 2 then [] else [rg.name ++ ": its scan delivers " ++ show s.ordered ++ " keys of order, not 2"])
                         ++ (case s.shape of
                               Found PrefixSeek => []
                               _ => [rg.name ++ ": its scan is not one prefix seek"])
                  ss => [rg.name ++ ": scans " ++ show (length ss) ++ " relations"])
          ps => [rg.name ++ ": is " ++ show (length ps) ++ " problems"])
  _ => ["recentOwnerKeys is not planned once: " ++ show (map (.name) rs)]

-- QTI's ownerMeets under an existence test (fixtures/owner-meets.desc: test/fixtures/bound-query/qti/FilterReads.schema.ts
-- with its antijoin and semijoin readers, ownerUnmet and ownerMet, each over the owned live entries, LiveEntry by hasOwner).
-- ownerMeets' inner side joins two atoms, the clauses parameter and DocumentOwner, and nests `semijoin(clauses, field :=
-- "owner")`, which reads only the parameter's rows. The bound: each live entry one keyed probe of DocumentOwner (its key
-- bound by the entry), then the clauses under it, inside one EXISTS over the two-atom inner side (a semijoin or an
-- antijoin edge whose right side is that join), DocumentOwner first: one probe per entry, not one per entry and clause
-- (PG19, owner-whole over 20,000 entries and two clauses: ownerMet 13,335 index searches against 26,536 clauses first,
-- ownerUnmet 20,000 against 39,801, the same answers); the nested test hoisted out as a constant sublink PostgreSQL runs once (an InitPlan
-- exists_<k> its advice names), never left inside the EXISTS: ownerMet is `c ∧ L ⋉ R`, one region; ownerUnmet is
-- `σ¬c L ∪ σc (L ▷ R)`, two disjoint arms under UNION ALL.
-- liveOwnerMet and liveOwnerUnmet read liveOwnerMeets, whose inner side nests `antijoin(LiveEntry, identifier := d.identifier,
-- hasOwner := false)`, correlated with its DocumentOwner: a nested edge inside the outer one, one region, its NOT EXISTS
-- printed inside the outer EXISTS (PostgreSQL pulls both up, so every item is advised at the statement's level), each
-- live entry one keyed probe of DocumentOwner and under it one keyed probe of LiveEntry.
ownerMeetsChecks : Planned -> List String
ownerMeetsChecks (MkPlannedReads rs _ _) =
  read "ownerMet" False 1 ++ read "ownerUnmet" True 2 ++ nestedRead "liveOwnerMet" False ++ nestedRead "liveOwnerUnmet" True
  where
    count : String -> String -> Nat
    count needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] k = k
        go cs@(_ :: rest) k = if isPrefixOf (unpack needle) cs then go rest (S k) else go rest k

    -- the text after the first `needle`, up to the first `stop` after it
    between : String -> String -> String -> String
    between needle stop hay = pack (upTo (from (unpack hay)))
      where
        from : List Char -> List Char
        from [] = []
        from cs@(_ :: rest) = if isPrefixOf (unpack needle) cs then drop (length needle) cs else from rest
        upTo : List Char -> List Char
        upTo [] = []
        upTo cs@(c :: rest) = if isPrefixOf (unpack stop) cs then [] else c :: upTo rest

    probed : String -> ProblemFacts -> List String
    probed name p = case filter (\s => s.relation == "DocumentOwner") p.scans of
      [s] => (if s.bound then [] else [name ++ ": scans DocumentOwner whole, not under its live entry"])
             ++ (if isConstantBound s.visits then [] else [name ++ ": DocumentOwner is not probed by its key (one row a probe)"])
      ss => [name ++ ": scans DocumentOwner " ++ show (length ss) ++ " times, not once"]

    read : String -> Bool -> Nat -> List String
    read suffix anti arms = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] =>
        let test = (if anti then "NOT EXISTS" else "EXISTS") ++ " (SELECT 1 FROM \"FilterStored\".\"DocumentOwner\" AS "
            inner = between " JOIN unnest($1) AS " ") AND " rg.sql in
        (if length rg.plan == arms then [] else [suffix ++ ": is " ++ show (length rg.plan) ++ " problems, not " ++ show arms])
        ++ (if arms == 1 || isInfixOf " UNION ALL " rg.sql then [] else [suffix ++ ": its arms are not one UNION ALL: " ++ rg.sql])
        ++ (case filter (\p => any (\s => s.relation == "DocumentOwner") p.scans) rg.plan of
              [p] => probed suffix p ++ (if p.fences == 0 then [] else [suffix ++ ": fences its region"])
              ps => [suffix ++ ": " ++ show (length ps) ++ " arms join the inner side, not one"])
        -- one EXISTS over the join of DocumentOwner and the clauses, DocumentOwner first, nothing nested in it
        ++ (if isInfixOf test rg.sql && isInfixOf " JOIN unnest($1) AS " rg.sql then []
            else [suffix ++ ": its inner side is not one " ++ test ++ "... JOIN unnest(clauses): " ++ rg.sql])
        ++ (if isInfixOf "EXISTS" inner then [suffix ++ ": an EXISTS stands inside its inner side: " ++ rg.sql] else [])
        -- the hoisted test: an EXISTS over the clauses alone in each arm, each a sublink its advice names
        ++ (if count "unnest($1)" rg.sql == S arms then [] else [suffix ++ ": does not read the clauses once per arm beside its inner side: " ++ rg.sql])
        ++ (if count "@exists_" rg.advice == arms then [] else [suffix ++ ": its advice does not name each arm's constant sublink: " ++ rg.advice])
        ++ (if anti then [] else if isInfixOf "SEMIJOIN_NON_UNIQUE((" rg.advice then [] else [suffix ++ ": its semijoin over the inner side's join is not advised: " ++ rg.advice])
      _ => [suffix ++ " is not planned once: " ++ show (map (.name) rs)]

    nestedRead : String -> Bool -> List String
    nestedRead suffix anti = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] =>
        let test = (if anti then "NOT EXISTS" else "EXISTS") ++ " (SELECT 1 FROM unnest($1) AS "
            inner = between " JOIN \"FilterStored\".\"DocumentOwner\" AS " " ORDER BY " rg.sql in
        (case rg.plan of
           [p] => probed suffix p
                  ++ (if p.fences == 0 then [] else [suffix ++ ": fences its region"])
                  ++ (case filter (\s => s.relation == "LiveEntry") p.scans of
                        [_, s] => if andB s.bound (isConstantBound s.visits) then [] else [suffix ++ ": its nested test does not probe LiveEntry by its key under DocumentOwner"]
                        ss => [suffix ++ ": scans LiveEntry " ++ show (length ss) ++ " times, not twice"])
           ps => [suffix ++ ": is " ++ show (length ps) ++ " problems, not 1"])
        ++ (if isInfixOf test rg.sql then [] else [suffix ++ ": its inner side is not one " ++ test ++ "...: " ++ rg.sql])
        ++ (if isInfixOf "NOT EXISTS (SELECT 1 FROM \"FilterStored\".\"LiveEntry\" AS " inner then []
            else [suffix ++ ": its nested test is not inside its inner side: " ++ rg.sql])
        ++ (if isInfixOf "@exists_" rg.advice then [suffix ++ ": a sublink stays unpulled: " ++ rg.advice] else [])
      _ => [suffix ++ " is not planned once: " ++ show (map (.name) rs)]

-- QTI's firstVisible arm (fixtures/owned-kind.desc): an owner's first k entries of a kind, read as EntryOwner's rows of
-- (kind, owner) cut to k. EntryOwner carries its entry's kind and references Entry by (identifier, kind) (the inclusion
-- ownedEntryOfItsKind), so each such row is an Entry of that kind. The bound, by construction: one descent on
-- (kind, owner, identifier), at most k rows read, each output (no filter, no join, no sort). Two arms hold it:
-- firstOwnedOfKind reads EntryOwner alone, and firstVisible states the natural read
-- `Entry{kind = $kind} ⋉ EntryOwner{identifier, owner = $owner}`, which the optimizer reads as EntryOwner alone by the
-- inclusion (SemijoinByInclusion). Each plan is one problem, unsorted, one scan of EntryOwner, a prefix seek of
-- (kind, owner, identifier) delivering identifier, under LIMIT 3. A plan that walks Entry by kind and probes the owner
-- (the 100,000-row read) fails it.
ownedKindChecks : String -> Planned -> List String
ownedKindChecks arm (MkPlannedReads rs _ _) = case filter (\r => isSuffixOf ("_" ++ arm) r.name) rs of
  [r] =>
    (if isSuffixOf " ORDER BY g__0.\"identifier\" LIMIT 3::int8" r.sql then [] else [r.name ++ ": is not its order cut to 3: " ++ r.sql])
    ++ (case r.plan of
          [p] =>
            (if p.sorted then [r.name ++ ": sorts its rows"] else [])
            ++ (if p.fences == 0 then [] else [r.name ++ ": fences its region"])
            ++ (case p.scans of
                  [s] =>
                    (if s.relation == "EntryOwner" && s.indexCols == [1, 2, 0] && s.ordered == 1 then []
                       else [r.name ++ ": does not read EntryOwner by (kind, owner, identifier) in order: " ++ s.relation ++ " " ++ show s.indexCols])
                    ++ (case s.shape of
                          Found PrefixSeek => []
                          _ => [r.name ++ ": its scan is not one prefix seek"])
                  ss => [r.name ++ ": scans " ++ show (length ss) ++ " relations, not EntryOwner alone"])
          ps => [r.name ++ ": is " ++ show (length ps) ++ " problems"])
  _ => [arm ++ " is not planned once: " ++ show (map (.name) rs)]

-- The control: firstVisibleFlagged outputs Entry's `flagged`, a column the inclusion does not carry to EntryOwner, so
-- the semijoin cannot read EntryOwner alone and still reads Entry.
flaggedChecks : Planned -> List String
flaggedChecks (MkPlannedReads rs _ _) = case filter (\r => isSuffixOf "_firstVisibleFlagged" r.name) rs of
  [r] => if any (\p => any (\s => s.relation == "Entry") p.scans) r.plan then []
           else [r.name ++ ": reads EntryOwner alone, but outputs Entry's flagged, which the inclusion does not carry"]
  _ => ["firstVisibleFlagged is not planned once: " ++ show (map (.name) rs)]

-- The semijoin arm and the arm over EntryOwner alone are one statement: the optimizer read the semijoin as EntryOwner
-- alone, so nothing of Entry is left in it.
sameStatementChecks : Planned -> List String
sameStatementChecks (MkPlannedReads rs _ _) =
  case (filter (\r => isSuffixOf "_firstVisible" r.name) rs, filter (\r => isSuffixOf "_firstOwnedOfKind" r.name) rs) of
    ([v], [o]) => if v.sql == o.sql then [] else [v.name ++ ": is not " ++ o.name ++ "'s statement: " ++ v.sql]
    _ => ["firstVisible and firstOwnedOfKind are not planned once each"]

-- A test over the derived Reviewer (fixtures/derived-read.desc): planned once, its statement reading Review where the
-- test stands (inside NOT EXISTS for an antijoin), never a Reviewer table.
derivedTestChecks : String -> Bool -> Planned -> List String
derivedTestChecks arm anti (MkPlannedReads rs _ _) = case filter (\r => r.name == arm) rs of
  [r] => (if isInfixOf "\"Shop\".\"Review\" AS " r.sql then [] else [r.name ++ ": does not read Review: " ++ r.sql])
         ++ (if isInfixOf "\"Shop\".\"Reviewer\"" r.sql then [r.name ++ ": reads a Reviewer table: " ++ r.sql] else [])
         ++ (if isInfixOf "NOT EXISTS" r.sql == anti then []
             else [r.name ++ (if anti then ": its antijoin is no NOT EXISTS: " else ": its semijoin is a NOT EXISTS: ") ++ r.sql])
  _ => [arm ++ " is not planned once: " ++ show (map (.name) rs)]

-- The derived-leavers case (lower's derived-leavers.desc, lane R4-LEAVER): Listed = (Doc ▷ Score) ∪ Pin, keyed by
-- (shelf, path), with Claim and the derived Cited (Cite ⋈ Reader ▷ Banned, a rule under its antijoin) held into it.
-- addScores' inserts remove Listed rows under its antijoin, so it probes each check's children of the scored docs: one
-- probe per check, driven from the call's own Score rows (unnest), the child sought at each one by its paired columns'
-- index (Claim__path__shelf__idx, Cite__path__shelf__idx; Cited's Reader and Banned by their keys, the rule pinned in
-- its binding row), and each child tested against both arms of Listed after the write (Pin by its key; Doc by its key,
-- its Score by its key), so a pinned doc's child is no counterexample. Every occurrence is a seek but the call's rows:
-- O(k log n), no relation read whole. addDocs and addPins remove no Listed row (they read it positively) and probe
-- nothing.
derivedLeaversChecks : Planned -> List String
derivedLeaversChecks (MkPlannedReads _ _ ws) =
  probed "Claim_in_Listed" ["\"dl\".\"Claim\"", "Claim__path__shelf__idx"]
    ++ probed "Cited_in_Listed" ["\"dl\".\"Cite\"", "Cite__path__shelf__idx", "Reader__pkey", "seek Banned__pkey"]
    ++ quiet "addDocs" ++ quiet "addPins"
  where
    scores : List String
    scores = case filter (\(w, _) => isSuffixOf "addScores" w) ws of
      [(_, sts)] => filter (isPrefixOf "probe ") sts
      _ => []
    probed : String -> List String -> List String
    probed check words = case filter (isPrefixOf ("probe " ++ check ++ " ")) scores of
      [p] =>
        (if isInfixOf " FROM unnest($1) AS " p then [] else ["addScores' " ++ check ++ " probe is not driven from the call's rows: " ++ p])
        ++ concatMap (\w => if isInfixOf w p then [] else ["addScores' " ++ check ++ " probe does not read " ++ w ++ ": " ++ p]) words
        ++ concatMap (\w => if isInfixOf w p then [] else ["addScores' " ++ check ++ " probe does not test Listed's arm by " ++ w ++ ": " ++ p])
                     ["seek Pin__pkey", "seek Doc__pkey", "seek Score__pkey"]
        ++ (if isInfixOf " whole " p then ["addScores' " ++ check ++ " probe reads a relation whole: " ++ p] else [])
      ps => ["addScores has " ++ show (length ps) ++ " probes of " ++ check ++ ", not one: " ++ show scores ++ " of " ++ show (map fst ws)]
    quiet : String -> List String
    quiet w = case filter (\(n, _) => isSuffixOf w n) ws of
      [(_, sts)] => map (\p => w ++ " probes, though it removes no Listed row: " ++ p) (filter (isPrefixOf "probe ") sts)
      _ => [w ++ " is not planned once: " ++ show (map fst ws)]

-- The derived-write case (lower's derived-write.desc, its golden lower-qti's): update programs testing derived relations by name, each test
-- read through its definition where it stands, keyed by the written row. addFreshReviews antijoins Reviewer (rules over
-- Review); finishGroups antijoins SweepPending, two arms each holding an antijoin of its own (den's sweeps); claimTasks
-- antijoins PausedKind, a list of values (PauseKinds) joined to Paused (Pausing under an antijoin of Resumption, den's
-- pause guard); claimRoots antijoins PausedRoot, Root joined to a list of values (RootTargets) and Paused; claimNone
-- antijoins PausedNone over a list of no values; spendNone antijoins the aggregate Spent by its group keys alone. A list of values is read as its literal rows, never by its name; a one-row list, a write's as a read's (every write term optimized, Plan.Catalogue.WriteTerm), as the literals ConstantRow detaches (claimTasks seeks Pausing at 'sweeps' and compares its row's kind with 'sweep'). The
-- read freeRoots tests PausedRoot under an ordered limit: its one-row values list is detached into literals (Opt's
-- ConstantRow), so Root and Pausing meet by no predicate inside the test and are crossed there. Every statement reads no
-- derived relation's table, lays no statement fence, scans nothing, and seeks each relation it reads by the index named.
||| The occurrences of `pat` in `s`, overlapping ones each counted.
countOf : String -> String -> Nat
countOf pat s = go (unpack s)
  where
    go : List Char -> Nat
    go [] = 0
    go cs@(_ :: rest) = (if isPrefixOf (unpack pat) cs then 1 else 0) + go rest

||| A shared test's CTE as its statement prints it (Plan.Project's sharedCtes).
sharedCte : String
sharedCte = " AS MATERIALIZED (SELECT 1 FROM ("

derivedWriteChecks : Planned -> List String
derivedWriteChecks (MkPlannedReads rs _ ws) =
  concatMap (\(w, ixs) => case filter (\(n, _) => isSuffixOf w n) ws of
                            [(_, sts)] => checks w (concat sts) ixs
                            _ => [w ++ " is not planned once: " ++ show (map fst ws)])
            [ ("addFreshReviews", ["Review__pkey"])
            , ("finishGroups", ["SweepGroup__parent__root__idx", "SweepResult__pkey", "SweepMember__pkey"])
            , ("claimTasks", ["Pausing__pkey", "Resumption__pkey"])
            , ("claimRoots", ["Root__pkey", "Pausing__pkey", "Resumption__pkey"])
            , ("claimNone", [])
            , ("claimLit", ["Pausing__pkey", "Resumption__pkey"])
            , ("claimByRoot", ["Root__pkey", "Pausing__pkey", "Resumption__pkey"])
            , ("spendNone", ["Root__pkey", "AttemptEnd__how__root__task__idx", "Requeue__pkey"]) ]
  -- a test reading no row of its binding over several relations (PausedKind by a literal kind, PausedRoot by the root
  -- parameter): its closed inner side planned as its own statement, a shared test laid once at the statement's top,
  -- `q_k AS MATERIALIZED (SELECT 1 FROM (<its statement> OFFSET 0) AS q_b LIMIT 1)`, tested as an InitPlan
  -- `NOT EXISTS (SELECT 1 FROM q_k)`, its CTE scan NO_GATHER under exists_<n>
  ++ concatMap (\w => case filter (\(n, _) => isSuffixOf w n) ws of
                        [(_, sts)] => let sql = concat sts in
                          (if isInfixOf "NOT EXISTS (SELECT 1 FROM q__" sql && countOf sharedCte sql == 1 then []
                           else [w ++ " does not test its closed side as one shared test: " ++ show sts])
                          ++ (if isInfixOf "@exists_" sql then [] else [w ++ "'s sublink is not advised under its exists_<n>: " ++ show sts])
                        _ => [])
               ["claimLit", "claimByRoot", "spendNone"]
  -- spendNone antijoins the aggregate Spent (a count of AttemptEnd ⋈ Requeue grouped by root and task) by its group
  -- keys alone: a group is there exactly where a row of its body is, so the test reads the body, no aggregate
  ++ (case filter (\(n, _) => isSuffixOf "spendNone" n) ws of
        [(_, sts)] => let sql = concat sts in
          if any (\a => isInfixOf a sql) ["count(", "GROUP BY"] then ["spendNone aggregates to test Spent's groups: " ++ show sts] else []
        _ => [])
  ++ (case filter (\rg => rg.name == "freeRoots") rs of
        [rg] => checks "freeRoots" (rg.sql ++ rg.advice) ["Root__pkey", "Pausing__pkey", "Resumption__pkey"]
                  -- the crossed sides inside its NOT EXISTS: Root sought by the outer row's key, Pausing by the literal
                  -- target its values list held (a bound prefix), Resumption by its key; none walked or read whole
                  ++ (if any (isPrefixOf "own Root seek Root__pkey key ") rg.occurrences then [] else ["freeRoots seeks no Root by its key: " ++ show rg.occurrences])
                  ++ map (\o => "freeRoots reads a crossed side by no bound seek: " ++ o)
                         (filter (\o => (isPrefixOf "own Pausing " o || isPrefixOf "own Resumption " o) && not (seekBound o)) rg.occurrences)
        _ => ["freeRoots is not planned once: " ++ show (map (.name) rs)])
  -- heldRoots: putAdvanced's shape, a disjunction of a predicate and tests over two closed unions (Held, Spoken: a
  -- derived relation of two rules each, by the read's parameter), each union planned once as a statement of its own
  -- (its arms' UNION ALL: an existence test reads the first row any arm holds, no sort or hash over the union), one
  -- shared test laid once at the statement's top however many of the disjunction's arms test it
  -- (Held is tested in two: a copy per arm would be planned twice, its second copy renamed by PostgreSQL and planned
  -- unadvised), each of its three tests an InitPlan over the one CTE, every arm sought by its key
  ++ (case filter (\rg => rg.name == "heldRoots") rs of
        [rg] => checks "heldRoots" (rg.sql ++ rg.advice) ["Root__pkey", "Pausing__pkey", "Resumption__pkey"]
                  ++ (if countOf sharedCte rg.sql == 2 && countOf "EXISTS (SELECT 1 FROM q__" rg.sql == 3 && countOf "\"Shop\".\"Pausing\" AS g__" rg.sql == 2
                         && countOf "\"Shop\".\"Resumption\" AS g__" rg.sql == 2 && not (isInfixOf " UNION SELECT " rg.sql) && countOf "@exists_" rg.advice == 3 then []
                      else ["heldRoots does not test each closed union once, as one shared test: " ++ rg.sql])
                  ++ map (\o => "heldRoots reads by no bound seek: " ++ o) (filter (\o => isPrefixOf "own " o && not (seekBound o)) rg.occurrences)
        _ => ["heldRoots is not planned once: " ++ show (map (.name) rs)])
  -- heldRow: a rule of no relation (the parameter alone) tested by the closed union Held: one row under its shared test,
  -- `SELECT $1 ... WHERE EXISTS (SELECT 1 FROM q_n)` with q_n the one CTE over Held's UNION ALL, its probe the InitPlan
  -- exists_1. A closed side read through a fence had no fence to stand in a row of no relation, so this was refused.
  ++ (case filter (\rg => rg.name == "heldRow") rs of
        [rg] => checks "heldRow" (rg.sql ++ rg.advice) ["Pausing__pkey", "Resumption__pkey"]
                  ++ (if countOf sharedCte rg.sql == 1 && countOf "EXISTS (SELECT 1 FROM q__" rg.sql == 1 && isInfixOf " UNION ALL " rg.sql
                         && not (isInfixOf "\"Shop\".\"Root\"" rg.sql) && countOf "@exists_1)" rg.advice == 1 then []
                      else ["heldRow is not one row under its shared test: " ++ rg.sql ++ " advice " ++ rg.advice])
        _ => ["heldRow is not planned once: " ++ show (map (.name) rs)])
  ++ (case filter (\(n, _) => isSuffixOf "claimTasks" n) ws of
        [(_, sts)] => if isInfixOf "g__1.\"target\" = E'sweeps'::text" (concat sts) && isInfixOf "E'sweep'::text = g__0.\"kind\"" (concat sts)
                           && not (isInfixOf "PauseKinds" (concat sts)) then []
                      else ["claimTasks does not read PauseKinds as its one literal row: " ++ show sts]
        _ => [])
  where
    derivedNames : List String
    derivedNames = ["Reviewer", "SweepPending", "PauseKinds", "Paused", "PausedKind", "RootTargets", "PausedRoot", "NoKinds", "PausedNone", "Spent", "Held", "Spoken"]
    -- an occurrence read by a seek binding its index's key or a prefix of it (a range or a filter beside), never a walk
    -- of the whole index or a scan
    seekBound : String -> Bool
    seekBound o = isInfixOf " seek " o && not (isInfixOf " walk at-scan" o)
    -- each `own` occurrence of a statement read by no bound seek
    unseeked : String -> List String
    unseeked sql = filter (\t => isPrefixOf "own " t && not (seekBound t)) (forget (split (== '"') sql))
    checks : String -> String -> List String -> List String
    checks w sql ixs =
      concatMap (\d => if isInfixOf ("\"Shop\".\"" ++ d ++ "\"") sql then [w ++ " reads a table of derived " ++ d ++ ": " ++ sql] else []) derivedNames
      ++ (if countOf "MATERIALIZED" sql /= countOf sharedCte sql then [w ++ " lays a statement fence: " ++ sql] else [])
      ++ (if isInfixOf "SEQ_SCAN(" sql then [w ++ " scans: " ++ sql] else [])
      ++ (if w /= "freeRoots" && w /= "heldRoots" && not (isNil (unseeked sql)) then [w ++ " reads " ++ show (unseeked sql) ++ " by no seek: " ++ sql] else [])
      ++ concatMap (\ix => if isInfixOf ("\"Shop\".\"" ++ ix ++ "\")") sql then [] else [w ++ " is not advised " ++ ix ++ "'s seek: " ++ sql]) ixs

-- The keyed-groups case (lower's keyed-groups.desc, its golden lower-qti's): spendOver tests the aggregate Spent (a count
-- of AttemptEnd ⋈ Requeue by root and task) by its value through the query overSpent, both group keys bound by its
-- parameters: its one group, Spent's body sought by the parameters through AttemptEnd's (how, root, task) index,
-- aggregated and tested once, no table of Spent read and AttemptEnd never read whole.
keyedGroupChecks : Planned -> List String
keyedGroupChecks (MkPlannedReads _ _ ws) =
  concatMap (\w => case filter (\(n, _) => isSuffixOf w n) ws of
                     [(_, sts)] => let sql = concat sts in
                       (if isInfixOf "count(" sql && isInfixOf "GROUP BY" sql then [] else [w ++ " computes no group of Spent: " ++ sql])
                       ++ (if isInfixOf "\"Shop\".\"Spent\"" sql then [w ++ " reads a table of derived Spent: " ++ sql] else [])
                       ++ (if isInfixOf "\"Shop\".\"AttemptEnd__how__root__task__idx\"" sql then [] else [w ++ " seeks AttemptEnd by no index prefix: " ++ sql])
                       ++ (if isInfixOf "SEQ_SCAN(g" sql && isInfixOf "AttemptEnd\" AS g" sql && not (isInfixOf "\"Shop\".\"AttemptEnd__how__root__task__idx\")" sql)
                             then [w ++ " reads AttemptEnd whole: " ++ sql] else [])
                     _ => [w ++ " is not planned once: " ++ show (map fst ws)])
            ["spendOver"]

-- The read-back of write `w` reads Entry (`reads`) or does not: the semijoin stands where the write's call wrote a
-- relation the inclusion's sides read before it, and is a read of EntryOwner alone where it wrote neither.
readBackChecks : String -> Bool -> Planned -> List String
readBackChecks w reads (MkPlannedReads _ _ ws) = case filter (\(n, _) => isSuffixOf ("_" ++ w) n) ws of
  [(n, sts)] => case filter (isPrefixOf "readback ") sts of
    [st] => if isInfixOf "\"Owned\".\"Entry\" AS " st == reads then []
              else [n ++ (if reads then ": its read-back reads EntryOwner alone, after its call wrote EntryOwner: "
                                   else ": its read-back still reads Entry, though its call wrote neither side: ") ++ st]
    other => [n ++ ": has " ++ show (length other) ++ " read-backs, not 1"]
  _ => [w ++ " is not planned once: " ++ show (map fst ws)]

-- The let-fenced case (lower's let-fenced.desc, its golden lower-qti's): den's sweeps cut to SweepsSpendAttempt's first
-- arm, whose tuples read SweepsSpent, a derived set aggregating SweepsAttemptEnd ⋈ SweepsRequeue, and antijoin
-- SweepsRequeue and SweepsResult by the call's parameters alone: `let s = γ(..) in let b = (Claim ⋈ Task ⋈ s) ▷ Requeue
-- ▷ Result in π(b)`. The set is planned as its own statement where the let stands (a MATERIALIZED CTE the binding region
-- reads), the binding as one region, each antijoin a constant NOT EXISTS probe sought by its key.
letFencedChecks : Planned -> List String
letFencedChecks (MkPlannedReads _ _ ws) = case filter (\(n, _) => isSuffixOf "SweepsSpendAttempt" n) ws of
  [(_, sts)] => case filter (\s => isPrefixOf "split " s && isInfixOf "AS MATERIALIZED" s) sts of
    [s] => concatMap (\(part, what) => if isInfixOf part s then [] else ["SweepsSpendAttempt " ++ what ++ ": " ++ s])
             [ ("WITH q__2 AS MATERIALIZED (SELECT g__0.\"root\" AS \"root\", count(*) AS \"spent\", g__0.\"task\" AS \"task\" FROM \"Jobs\".\"SweepsAttemptEnd\" AS g__0 JOIN \"Jobs\".\"SweepsRequeue\" AS g__1", "does not lay SweepsSpent's group as a statement fence")
             , ("JOIN (\"Jobs\".\"SweepsTask\" AS g__4 JOIN q__2 AS g__5 ON true)", "does not read the fence in its binding region")
             , ("NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM \"Jobs\".\"SweepsRequeue\" AS g__6 WHERE", "does not probe SweepsRequeue as a constant")
             , ("NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM \"Jobs\".\"SweepsResult\" AS g__7 WHERE", "does not probe SweepsResult as a constant")
             , ("INDEX_SCAN(g__0@q__2 \"Jobs\".\"SweepsAttemptEnd__how__root__task__idx\")", "does not seek the group's input by its index")
             , ("INDEX_SCAN(g__4@q__8 \"Jobs\".\"SweepsTask__pkey\")", "does not seek SweepsTask by its key")
             , ("INDEX_SCAN(g__3@q__8 \"Jobs\".\"SweepsClaim__pkey\")", "does not seek SweepsClaim by its key")
             , ("INDEX_ONLY_SCAN(g__6@q__6 \"Jobs\".\"SweepsRequeue__pkey\")", "does not seek its Requeue probe by its key")
             , ("INDEX_ONLY_SCAN(g__7@q__7 \"Jobs\".\"SweepsResult__pkey\")", "does not seek its Result probe by its key") ]
           ++ (if isInfixOf "\"Jobs\".\"SweepsSpent\"" s then ["SweepsSpendAttempt reads derived SweepsSpent's table: " ++ s] else [])
    _ => ["SweepsSpendAttempt lays no one statement fence: " ++ show sts]
  _ => ["SweepsSpendAttempt is not planned once: " ++ show (map fst ws)]

-- The let-tested case (ir's rows/stored-rows-atom.desc, served and its scans declared): taggedItems tests each Tag row
-- against `want`, the rows its reader states for tagged's relation parameter, a let: the let is one statement fence
-- (a MATERIALIZED CTE) and the test reads it whole, an EXISTS over the CTE keyed by its column.
letTestedChecks : Planned -> List String
letTestedChecks (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "taggedItems") rs of
  [rg] => concatMap (\(part, what) => if isInfixOf part rg.sql then [] else ["taggedItems " ++ what ++ ": " ++ rg.sql])
            [ ("WITH q__1 AS MATERIALIZED (SELECT DISTINCT g__0.\"tag\" AS \"tag\" FROM \"Web\".\"Tag\" AS g__0 WHERE g__0.\"tag\" = $1)", "does not lay the stated rows as a statement fence")
            , ("WHERE EXISTS (SELECT 1 FROM q__1 AS g__4 WHERE g__4.\"tag\" = g__3.\"tag\")", "does not test the fence by its column") ]
  _ => ["taggedItems is not planned once: " ++ show (map (.name) rs)]

-- The marks (fixtures/marked.desc, QTI's putAdvanced heads `g.cond(r.semijoin(..), ..)`, here keyed by the outer row:
-- Entry, EntryOwner and Blocked each keyed by identifier). A head stating a test as a value prints it in its select list
-- as `EXISTS (SELECT 1 FROM t AS g_o WHERE .. OFFSET 0)` (fenced, so PostgreSQL plans no hashed alternative), each its
-- own SubPlan exists_k advised INDEX_SCAN under it, numbered in the select list's order; the join problem holds Entry
-- alone and the WHERE no sublink. The bound: one index descent of the inner relation per output row per mark.
markedChecks : Planned -> List String
markedChecks (MkPlannedReads rs _ _) =
  mark "ownedMark" 1 ++ mark "unblockedMark" 1 ++ mark "twoMarks" 3
  ++ closedMark "anyHeld"
  ++ exact "ownedMark" "CASE WHEN EXISTS (SELECT 1 FROM \"Owned\".\"EntryOwner\" AS g__1 WHERE g__1.\"identifier\" = g__0.\"identifier\" OFFSET 0) THEN true ELSE false END AS \"owned\""
  ++ exact "unblockedMark" "CASE WHEN NOT EXISTS (SELECT 1 FROM \"Owned\".\"Blocked\" AS g__1 WHERE g__1.\"identifier\" = g__0.\"identifier\" OFFSET 0) THEN g__0.\"flagged\" ELSE false END AS \"open\""
  where
    count : String -> String -> Nat
    count needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] k = k
        go cs@(_ :: rest) k = if isPrefixOf (unpack needle) cs then go rest (S k) else go rest k

    exact : String -> String -> List String
    exact suffix part = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] => if isInfixOf part rg.sql then [] else [suffix ++ ": does not print its mark as " ++ part ++ ": " ++ rg.sql]
      _ => []

    -- the outermost statement past its FROM Entry: its WHERE (skipping any Entry scans inside leading WITH CTEs)
    whereOf : String -> String
    whereOf s = pack (lastFrom (unpack " FROM \"Owned\".\"Entry\" AS ") (unpack s) [])
      where
        lastFrom : List Char -> List Char -> List Char -> List Char
        lastFrom _ [] acc = acc
        lastFrom n hay@(_ :: cs) acc = lastFrom n cs (if isPrefixOf n hay then hay else acc)

    -- the relations a problem scans
    scanned : ProblemFacts -> List String
    scanned p = map (\s : ScanFacts => s.relation) p.scans

    -- a closed mark (heldOf, a union of two rules of two relations each, tested by parameters alone): its statement's
    -- shared test, `q_f AS MATERIALIZED (SELECT 1 FROM (<the union, UNION ALL> OFFSET 0) AS q_b LIMIT 1)`, read by the
    -- mark `EXISTS (SELECT 1 FROM q_f)`, an InitPlan exists_1 advised NO_GATHER of q_f, its arms' relations advised under
    -- their own plans, Entry alone in the read's own problem
    closedMark : String -> List String
    closedMark suffix = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] =>
        (if isInfixOf "CASE WHEN EXISTS (SELECT 1 FROM q__" rg.sql && countOf sharedCte rg.sql == 1 && isInfixOf " UNION ALL " rg.sql && not (isInfixOf " UNION SELECT " rg.sql) then []
         else [suffix ++ ": does not mark by its union's shared test: " ++ rg.sql])
        ++ (if isInfixOf "EXISTS" (whereOf rg.sql) then [suffix ++ ": tests in its WHERE: " ++ rg.sql] else [])
        ++ (if any (\i => isPrefixOf "NO_GATHER(q__" i && isInfixOf "@exists_1)" i) rg.items then []
            else [suffix ++ ": its shared test is not advised under exists_1: " ++ rg.advice])
        ++ (if any (\i => isPrefixOf "INDEX_SCAN(" i && isInfixOf "@q__" i) rg.items then []
            else [suffix ++ ": its union's relations are not advised: " ++ rg.advice])
      _ => [suffix ++ " is not planned once: " ++ show (map (.name) rs)]

    -- 1 .. n
    marksBelow : Nat -> List Nat
    marksBelow Z = []
    marksBelow (S k) = marksBelow k ++ [S k]

    advised : Read -> Nat -> List String
    advised rg k =
      let sub = "@exists_" ++ show k ++ " " in
      if any (\i => isPrefixOf "INDEX_SCAN(" i && isInfixOf sub i) rg.items then []
      else [rg.name ++ ": exists_" ++ show k ++ " is not advised an index scan: " ++ rg.advice]

    mark : String -> Nat -> List String
    mark suffix n = case filter (\rg => isSuffixOf suffix rg.name) rs of
      [rg] =>
        (if map scanned rg.plan == [["Entry"]] then []
         else [suffix ++ ": its join problem is not Entry alone: " ++ show (map scanned rg.plan)])
        ++ (if count "EXISTS (SELECT 1 FROM " rg.sql == n then [] else [suffix ++ ": does not print " ++ show n ++ " marks: " ++ rg.sql])
        ++ (if count " OFFSET 0)" rg.sql == n then [] else [suffix ++ ": a mark is not fenced: " ++ rg.sql])
        ++ (if isInfixOf "EXISTS" (whereOf rg.sql) then [suffix ++ ": tests in its WHERE: " ++ rg.sql] else [])
        ++ (if isPrefixOf "SELECT DISTINCT" rg.sql then [suffix ++ ": deduplicates rows Entry's key keeps distinct: " ++ rg.sql] else [])
        ++ concatMap (advised rg) (marksBelow n)
      _ => [suffix ++ " is not planned once: " ++ show (map (.name) rs)]

-- An unkeyed projected mark with no other reader of its relation (fixtures/mark-own-index.desc): Mark(k, tag) is read
-- only by projected semijoins and antijoins binding `tag`. Because MarkBySeek carries its TableSeek and
-- Plan.Catalogue.markOccurrence reports it, the index planner's fixed point retains exactly one secondary B-tree index
-- on Mark(tag) (`Mark__tag__idx`) with no duplication across the four queries, and every query probes it via
-- INDEX_SCAN under exists_1.
markOwnIndexChecks : Planned -> List String
markOwnIndexChecks (MkPlannedReads rs ixs _) =
  indexCheck ++ concatMap (readCheck False) ["tagged", "untagged"] ++ concatMap (readCheck True) ["listedByTag", "unmarkedByTag"]
  where
    indexCheck : List String
    indexCheck = case filter (\ix => not ix.key && ix.rel == "Mark") ixs of
      [ix] =>
        (if ix.cols == [1] then [] else ["mark-own-index: Mark secondary index cols are not [1] (tag): " ++ show ix.cols])
        ++ (if identText ix.ident.name == "Mark__tag__idx" then []
            else ["mark-own-index: Mark secondary index name is not Mark__tag__idx: " ++ identText ix.ident.name])
      other => ["mark-own-index: expected exactly 1 secondary index on Mark, got " ++ show (length other)]

    readCheck : Bool -> String -> List String
    readCheck scansItem name = case filter (\rg => rg.name == name) rs of
      [rg] =>
        (if elem "own Mark seek Mark__tag__idx prefix at-scan 0" rg.occurrences then []
         else [name ++ ": missing mark seek occurrence in " ++ show rg.occurrences])
        ++ (if isInfixOf "EXISTS (SELECT 1 FROM \"Marks\".\"Mark\" AS g__1 WHERE g__1.\"tag\" = " rg.sql && isInfixOf " OFFSET 0)" rg.sql then []
            else [name ++ ": missing fenced EXISTS on Mark.tag: " ++ rg.sql])
        ++ (if elem "INDEX_SCAN(g__1@exists_1 \"Marks\".\"Mark__tag__idx\")" rg.items && elem "NO_GATHER(g__1@exists_1)" rg.items then []
            else [name ++ ": missing exists_1 advice on Mark__tag__idx: " ++ rg.advice])
        ++ (if not scansItem && isInfixOf "SEQ_SCAN(" rg.advice then [name ++ ": unexpected SEQ_SCAN: " ++ rg.advice] else [])
      _ => [name ++ " is not planned once: " ++ show (map (.name) rs)]

-- The den-standing case (den's commit-through fixture expanded, its reads alone): den's standing Roots reads are an
-- unlimited result-key order over a union of arms (antijoins and joins over declared whole reads), its Due reads a
-- limited union, its Expired reads one ordered, limited range. Every read plans; an unlimited order sorts the union
-- alone (one ORDER BY, no arm ordered), a limited one orders and limits each arm under the union's own order and limit.
denStandingChecks : Planned -> List String
denStandingChecks (MkPlannedReads rs _ _) =
  (if sort (map (.name) rs) == sort ["SweepsDueScan", "SweepsDueSweepFinish", "SweepsExpiredScan", "SweepsExpiredSweepFinish", "SweepsRootsSweep", "SweepsStandingSweep"]
     then [] else ["den-standing plans " ++ show (map (.name) rs)])
  ++ concatMap check rs
  where
    occurrences : List Char -> List Char -> Nat
    occurrences _ [] = 0
    occurrences n hay@(_ :: rest) = (if isPrefixOf n hay then 1 else 0) + occurrences n rest
    check : Read -> List String
    check rg =
      if isPrefixOf "SweepsRoots" rg.name || isPrefixOf "SweepsStanding" rg.name
        then (if isInfixOf " UNION " rg.sql then [] else [rg.name ++ " is no union: " ++ rg.sql])
             ++ (if isInfixOf "LIMIT" rg.sql then [rg.name ++ ": an unlimited union is limited: " ++ rg.sql] else [])
             ++ (if occurrences (unpack "ORDER BY") (unpack rg.sql) <= 1 then [] else [rg.name ++ ": an arm is ordered: " ++ rg.sql])
        else if isPrefixOf "SweepsDue" rg.name
          then (if isInfixOf "LIMIT $1 OFFSET 0" rg.sql then [] else [rg.name ++ ": its arms are not limited: " ++ rg.sql])
          else (if isSuffixOf "ORDER BY g__0.\"until\" LIMIT $1" rg.sql then [] else [rg.name ++ ": is no ordered, limited range: " ++ rg.sql])

-- The program-union case (N-DERIVED3's prog-union, derived-union's Shop with a read of Named): namesOf's arms read the
-- placed query reviewedNames and the relation Product, each pinned by sku; namedOf reads the derived relation Named,
-- whose rules are the same two arms. Each plans (never "the planner failed a read") as one UNION sorted once by its
-- result key, unlimited, each arm seeking its sku.
programUnionChecks : Planned -> List String
programUnionChecks (MkPlannedReads rs _ _) =
  (if sort (map (.name) rs) == sort ["namedOf", "namesOf", "products", "reviewers", "reviewsOf"]
     then [] else ["program-union plans " ++ show (map (.name) rs)])
  ++ concatMap check (filter (\rg => elem rg.name ["namedOf", "namesOf"]) rs)
  where
    occurrences : List Char -> List Char -> Nat
    occurrences _ [] = 0
    occurrences n hay@(_ :: rest) = (if isPrefixOf n hay then 1 else 0) + occurrences n rest
    check : Read -> List String
    check rg =
      (if isInfixOf " UNION " rg.sql then [] else [rg.name ++ " is no union: " ++ rg.sql])
      ++ (if isInfixOf "LIMIT" rg.sql then [rg.name ++ ": an unlimited union is limited: " ++ rg.sql] else [])
      ++ (if occurrences (unpack "ORDER BY") (unpack rg.sql) == 1 then [] else [rg.name ++ ": not sorted once: " ++ rg.sql])
      ++ (if occurrences (unpack "\"sku\" = $1") (unpack rg.sql) >= 2 then [] else [rg.name ++ ": an arm does not seek its sku: " ++ rg.sql])

-- The pinned self-join (qti-pie LA's bnd2, self-joined-pin.desc): itemAnswer's insert reads the session's
-- LamAccount (its key, clerk, pinned by the claim), stampOne (the same pin joined to the clock) and target (the same pin
-- under an antijoin), every write term optimized as a read's is (Plan.Catalogue.WriteTerm). Each arm of each statement
-- reads LamAccount once: the pins are one row, merged (SelfJoinCollapse), never left for PostgreSQL's self-join
-- elimination to drop an alias the advice names; and no conjunct the merge leaves equates a term with itself.
selfJoinedPinChecks : Planned -> List String
selfJoinedPinChecks (MkPlannedReads _ _ ws) = case lookupAssoc "itemAnswer" ws of
  Found sts => concatMap check sts
  Missing => ["itemAnswer is not planned: " ++ show (map fst ws)]
  where
    occurrences : String -> String -> Nat
    occurrences needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] n = n
        go cs@(_ :: rest) n = if isPrefixOf (unpack needle) cs then go rest (S n) else go rest n
    selfEquated : List String -> Bool
    selfEquated (a :: t@(e :: b :: _)) = (e == "=" && a == b) || selfEquated t
    selfEquated _ = False
    check : String -> List String
    check st =
      (if all (\arm => occurrences "\"lam_access\".\"LamAccount\" AS" arm <= 1) (forget (split (== '|') (replaceUnion st))) then []
         else ["an arm reads LamAccount twice: " ++ st])
      ++ (if selfEquated (words st) then ["a conjunct equates a term with itself: " ++ st] else [])
      where
        -- each arm of a union on its own, at a separator no statement spells
        replaceUnion : String -> String
        replaceUnion s = pack (go (unpack s))
          where
            go : List Char -> List Char
            go [] = []
            go (' ' :: 'U' :: 'N' :: 'I' :: 'O' :: 'N' :: ' ' :: rest) = '|' :: go rest
            go (c :: rest) = c :: go rest

-- The self-joined test (ir's rows/self-joined-test.desc, served and its scans declared; QTI's filterFacet matchAll):
-- taggedItems tests each Item against `tagged`, a query whose where itself tests Tag against `want`, the rows its reader
-- states over `mine` joined with itself, a let. The inner tested query is a nested test, its let read as the let's
-- statement fence: one EXISTS of Tag, sought by its key's index under each Item (never a whole read), the fence's test
-- nested inside it, keyed by the fence's column; no relation is read by a scan beyond the outer's declared walk of
-- Item's key.
selfJoinedChecks : Planned -> List String
selfJoinedChecks (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "taggedItems") rs of
  [rg] => concatMap (\(part, what) => if isInfixOf part rg.sql then [] else ["taggedItems " ++ what ++ ": " ++ rg.sql])
            [ ("WITH q__1 AS MATERIALIZED (SELECT g__0.\"tag\" AS \"tag\" FROM unnest($1) AS g__0(\"tag\")", "does not lay the stated rows as a statement fence")
            , ("FROM \"Web\".\"Item\" AS g__2 WHERE EXISTS (SELECT 1 FROM \"Web\".\"Tag\" AS g__3 WHERE EXISTS (SELECT 1 FROM q__1 AS g__4 WHERE g__4.\"tag\" = g__3.\"tag\") AND g__3.\"item\" = g__2.\"id\")", "does not nest the fence's test inside Tag's") ]
          ++ concatMap (\it => if elem it rg.items then [] else ["taggedItems: its advice lacks " ++ it ++ ": " ++ rg.advice])
               [ "INDEX_SCAN(g__2 \"Web\".\"Item__pkey\")", "INDEX_ONLY_SCAN(g__3 \"Web\".\"Tag__pkey\")", "SEMIJOIN_NON_UNIQUE((g__3 g__4))" ]
          ++ concatMap (\p => concatMap scanned p.scans) rg.plan
  _ => ["taggedItems is not planned once: " ++ show (map (.name) rs)]
  where
    scanned : ScanFacts -> List String
    scanned s = case (s.relation, s.shape) of
      ("", _) => []
      (rel, Missing) => ["taggedItems reads " ++ rel ++ " by a whole scan"]
      ("Tag", Found PrefixSeek) => if s.bound then [] else ["taggedItems: its Tag seek is bound by no Item row"]
      ("Tag", _) => ["taggedItems: Tag is not one prefix seek of its key under each Item"]
      _ => []

-- The nested-antijoin case (qti-pie's Checks, its reader pullRefusedCounts alone, imported from its description): each
-- done pull's tests counted by check where the test's run did not pass, `Ran ▷ passedRuns`, passedRuns itself
-- `Ran ▷ Refusal`. The aggregation's input is that bare antijoin chain, no reader over it, so it is the tested binding
-- read by the identity reader (planChain), the one path a chain bound by a let takes. passedRuns' Ran is correlated with
-- the run's own Ran row on Ran's whole key and nothing else, so it is that row (Opt OwnRowTest): Ran ▷ (Ran ▷ Refusal)
-- is Ran ⋉ Refusal, one EXISTS over Refusal under each run, no second Ran. The bound: under each run, one prefix seek
-- of Refusal's key. The read walks PullDone, its declared scan, the smallest whole read the inclusions allow (PullDone ⊆
-- Pull on PullDone's key, Analysis.Index wholeReads): the output is every done pull, so Pull is a key probe, never a
-- walk over pulls not done. Left-deep: Pull by its key, PullTest sought by (store, source) under each, never inside a
-- composite PostgreSQL would read unparameterized (Plan.Node paramsReachable).
nestedAntiChecks : Planned -> List String
nestedAntiChecks (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "pullRefusedCounts") rs of
  [rg] => (if isInfixOf "WHERE EXISTS (SELECT 1 FROM \"Checks\".\"Refusal\" AS g__4 WHERE g__4.\"check\" = g__3.\"check\" AND g__4.\"digest\" = g__2.\"digest\")" rg.sql
             then [] else ["pullRefusedCounts does not test Refusal at the run's own row: " ++ rg.sql])
          ++ (if occurrences "\"Checks\".\"Ran\" AS" rg.sql == 1 then [] else ["pullRefusedCounts reads Ran twice: " ++ rg.sql])
          ++ (if isInfixOf " GROUP BY " rg.sql then [] else ["pullRefusedCounts does not group: " ++ rg.sql])
          ++ concatMap (\it => if elem it rg.items then [] else ["pullRefusedCounts: its advice lacks " ++ it ++ ": " ++ rg.advice])
               [ "JOIN_ORDER(g__1@q__5 g__0@q__5 g__2@q__5 g__3@q__5 g__4@q__5)"
               , "INDEX_SCAN(g__2@q__5 \"Checks\".\"PullTest__pkey\")", "INDEX_ONLY_SCAN(g__3@q__5 \"Checks\".\"Ran__pkey\")"
               , "INDEX_ONLY_SCAN(g__4@q__5 \"Checks\".\"Refusal__pkey\")", "SEMIJOIN_NON_UNIQUE(g__4@q__5)"
               , "INDEX_SCAN(g__0@q__5 \"Checks\".\"Pull__pkey\")" ]
          ++ concatMap (\p => concatMap scanned p.scans) rg.plan
  _ => ["pullRefusedCounts is not planned once: " ++ show (map (.name) rs)]
  where
    occurrences : String -> String -> Nat
    occurrences needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] n = n
        go cs@(_ :: rest) n = if isPrefixOf (unpack needle) cs then go rest (S n) else go rest n

    scanned : ScanFacts -> List String
    scanned s = case (s.relation, s.shape == Missing, s.bound) of
      ("", _, _) => []
      ("PullDone", _, _) => []
      (rel, True, _) => ["pullRefusedCounts reads " ++ rel ++ " by a whole scan"]
      (rel, False, False) => ["pullRefusedCounts seeks " ++ rel ++ " bound by no row"]
      _ => []

-- qti-pie's Checks reads of each store's current tests (its reader currentPassCounts and currentRefusedCounts, imported
-- from its description): sixteen relations past joinProblemCap, so antijoin inner sides are fenced until the region fits
-- and no further (PullTest and Ran stay in the one pass under the grouping, its one CTE). A test's whole inner
-- side is a tested fence, `NOT EXISTS (SELECT 1 FROM LATERAL (... OFFSET 0) AS q__k)`, its correlation inside it:
-- PostgreSQL runs it as the SubPlan exists_<n> per row, every relation in it keyed (advised under q__k), and
-- joins nothing for it (no JOIN_ORDER or join method names q__k; its NO_GATHER is under exists_<n>, numbered in the
-- order the WHERE prints the tests). PullTest is walked as declared, every other relation read by a key or index seek;
-- the base relation Refusal (currentPassCounts) and the bound query passedRuns (currentRefusedCounts) take one path.
-- Inside the tested fences (currentPassCounts' q__15, currentRefusedCounts' q__16 and q__18) and the keyed side of
-- currentPassCounts' walk (q__18 beside g__0) every relation is reached by a seek binding every column of an index that
-- holds a key of its relation, so each returns at most one row per outer row, and the order among such probes is a tie
-- of the work (Plan.Node.leastPlan): held by that law (`keyedAt`), never by one join order, the counts and then the
-- plans' printed order breaking the tie deterministically; the outer order starts with the walk of g__0.
currentCountsChecks : Planned -> List String
currentCountsChecks (MkPlannedReads rs names ws) =
  one "currentPassCounts" ["q__15", "q__16"]
      [ "SEQ_SCAN(g__0@q__17)"
      , "INDEX_ONLY_SCAN(g__1@q__17 \"checks_core\".\"Ran__pkey\")", "INDEX_ONLY_SCAN(g__14@q__17 \"checks_core\".\"Refusal__pkey\")"
      , "INDEX_SCAN(g__11@q__17 \"checks_core\".\"Pull__kind__store__source__idx\")"
      , "JOIN_ORDER(g__6@q__16 (g__7@q__16 g__8@q__16) (g__9@q__16 g__10@q__16))"
      , "NO_GATHER(q__15@exists_1)", "NO_GATHER(q__16@exists_2)" ]
  ++ keyedAt "currentPassCounts" "q__17" ["q__15", "q__17"] ["g__5@q__15", "g__2@q__15", "g__3@q__15"]
  ++ oneFanOut "currentPassCounts" ["q__15"]
  ++ one "currentRefusedCounts" ["q__16", "q__17", "q__18"]
      [ "JOIN_ORDER(g__0@q__19 g__1@q__19 (g__14@q__19 g__15@q__19))", "SEQ_SCAN(g__0@q__19)"
      , "INDEX_ONLY_SCAN(g__1@q__19 \"checks_core\".\"Ran__pkey\")", "INDEX_ONLY_SCAN(g__14@q__19 \"checks_core\".\"Ran__pkey\")"
      , "INDEX_ONLY_SCAN(g__15@q__19 \"checks_core\".\"Refusal__pkey\")"
      , "NO_GATHER(q__16@exists_1)", "NO_GATHER(q__17@exists_2)", "NO_GATHER(q__18@exists_3)" ]
  ++ keyedAt "currentRefusedCounts" "q__19" ["q__16", "q__18"] ["g__5@q__16", "g__3@q__16", "g__4@q__16", "g__13@q__18", "g__11@q__18"]
  ++ oneFanOut "currentRefusedCounts" ["q__16", "q__18"]
  ++ (case lookup "loadPullPage" ws of
        Nothing => ["loadPullPage was not planned"]
        Just sts =>
          let appends = filter (isPrefixOf "append ") sts
              locks = filter (isInfixOf "FOR NO KEY UPDATE OF ") appends
              advances = filter (\s => isInfixOf "UPDATE \"checks_core\"." s && not (isInfixOf "FOR NO KEY UPDATE OF " s)) appends
              noopUpd = filter (\s => isInfixOf "UPDATE \"checks_core\"." s && not (isInfixOf " + " s) && not (isInfixOf " - " s)) appends in
          (if isNil locks then ["loadPullPage does not lock owners with FOR NO KEY UPDATE: " ++ show appends] else [])
          ++ (if length locks == length advances then [] else ["loadPullPage owner lock count (" ++ show (length locks) ++ ") differs from advance count (" ++ show (length advances) ++ ")"])
          ++ (if isNil noopUpd then [] else ["loadPullPage emits a no-op UPDATE to lock owners: " ++ show noopUpd])
          ++ concatMap (\s =>
               (if isInfixOf "AS MATERIALIZED (SELECT 1 FROM (SELECT DISTINCT " s && isInfixOf "ORDER BY g__" s && not (isInfixOf "UPDATE \"" s) then []
                else ["loadPullPage owner lock has unexpected SQL shape: " ++ s])
               ++ (if isInfixOf "JOIN_ORDER(" s && isInfixOf "NESTED_LOOP_PLAIN(" s && isInfixOf "INDEX_SCAN(" s
                     && (isInfixOf "\"checks_core\".\"Pull__pkey\"" s || isInfixOf "\"checks_core\".\"Subject__pkey\"" s)
                     && isInfixOf "NO_GATHER(" s
                     then [] else ["loadPullPage owner lock missing PK index-scan advice: " ++ s])) locks)
  where
    -- the work law at `tested`: every term of each tested fence's work (Plan.Node.Work) counts in at most one size, so
    -- the rows its scans visit for one outer row grow with one fan-out, never with one nested in another
    oneFanOut : String -> List String -> List String
    oneFanOut name tested = case filter (\rg => rg.name == name) rs of
      [rg] => concatMap (\f => if elem f.fenceName tested
                                 then concatMap (\(c, ss) => if length ss <= 1 then []
                                                            else [name ++ ": " ++ f.fenceName ++ "'s work holds a term of " ++ show (length ss) ++ " sizes: " ++ show c ++ " * " ++ show ss]) f.work
                                 else []) rg.fences
              ++ concatMap (\q => if any (\f => f.fenceName == q) rg.fences then [] else [name ++ ": no fence " ++ q ++ " among " ++ show (map (.fenceName) rg.fences)]) tested
      _ => [name ++ " is not planned once: " ++ show (map (.name) rs)]
    -- the law at `regions`: every alias there but the walk g__0 (occurrence n is alias g__n) is reached by a seek bound
    -- by a prefix of its index (a key, prefix, range or filtered seek), never a walk of the index or a whole read, and is
    -- advised INDEX_SCAN or INDEX_ONLY_SCAN, never SEQ_SCAN; each alias of `whole` binds its whole key (at most one row an outer row); the
    -- outer region `outer`'s order starts with the walk of g__0
    keyedAt : String -> String -> List String -> List String -> List String
    keyedAt name outer regions whole = case filter (\rg => rg.name == name) rs of
      [rg] =>
        let aliases = nub (filter (\t => any (\q => isSuffixOf ("@" ++ q) t) regions && t /= "g__0@" ++ outer)
                                  (concatMap (words . pack . map (\c => if c == '(' || c == ')' then ' ' else c) . unpack) rg.items)) in
        (if any (isPrefixOf ("JOIN_ORDER(g__0@" ++ outer ++ " ")) rg.items then [] else [name ++ ": its order does not start with the walk of g__0: " ++ rg.advice])
        ++ concatMap (\a => (if any (isPrefixOf ("SEQ_SCAN(" ++ a ++ ")")) rg.items then [name ++ ": " ++ a ++ " is read whole: " ++ rg.advice] else [])
                            ++ (if any (\it => isPrefixOf ("INDEX_SCAN(" ++ a ++ " ") it || isPrefixOf ("INDEX_ONLY_SCAN(" ++ a ++ " ") it) rg.items then [] else [name ++ ": " ++ a ++ " is advised by no INDEX_SCAN: " ++ rg.advice])
                            ++ (case occurrenceOf a rg.occById of
                                  Found o => if isInfixOf " seek " o && not (isInfixOf " walk at-scan" o) then [] else [name ++ ": " ++ a ++ " is reached by no bound seek: " ++ o]
                                  Missing => [name ++ ": " ++ a ++ " has no occurrence: " ++ show rg.occById])) aliases
        ++ concatMap (\a => case scanOf a rg.allScans of
                              Found s => if isConstantBound s.visits then [] else [name ++ ": " ++ a ++ " does not bind its whole key, at most one row: " ++ s.relation]
                              Missing => [name ++ ": " ++ a ++ " has no scan"]) whole
      _ => [name ++ " is not planned once: " ++ show (map (.name) rs)]
      where
        aliasNum : String -> Lookup Nat
        aliasNum a = case forget (split (== '@') a) of
          (g :: _) => case parsePositive {a = Nat} (pack (drop 3 (unpack g))) of
            Just n => Found n
            Nothing => Missing
          _ => Missing
        -- alias g__n's occurrence, matched by its OccId number
        occurrenceOf : String -> List (Nat, String) -> Lookup String
        occurrenceOf a os = case aliasNum a of
          Found n => mapLookup snd (findFirst (\p => fst p == n) os)
          Missing => Missing
        scanOf : String -> List ScanFacts -> Lookup ScanFacts
        scanOf a ss = case aliasNum a of
          Found n => findFirst (\s => s.relation /= "" && s.occ == n) ss
          Missing => Missing
    occurrences : String -> String -> Nat
    occurrences needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] n = n
        go cs@(_ :: rest) n = if isPrefixOf (unpack needle) cs then go rest (S n) else go rest n

    scanned : String -> ScanFacts -> List String
    scanned name s = case (s.relation, s.shape == Missing, s.bound) of
      ("", _, _) => []
      ("PullTest", _, _) => []
      (rel, True, _) => [name ++ " reads " ++ rel ++ " by a whole scan"]
      (rel, False, False) => [name ++ " seeks " ++ rel ++ " bound by no row"]
      _ => []

    one : String -> List String -> List String -> List String
    one name tested items = case filter (\rg => rg.name == name) rs of
      [rg] => (if occurrences "NOT EXISTS (SELECT 1 FROM LATERAL (" rg.sql == length tested
                 then [] else [name ++ " does not print its " ++ show (length tested) ++ " tested fences as NOT EXISTS over LATERAL: " ++ rg.sql])
              ++ (if occurrences " AS MATERIALIZED " rg.sql == 1 then []
                  else [name ++ " reads its walk through a fence of its own, not in one pass under its grouping: " ++ rg.sql])
              ++ concatMap (\it => if elem it rg.items then [] else [name ++ ": its advice lacks " ++ it ++ ": " ++ rg.advice]) items
              ++ concatMap (\it => if andB (isPrefixOf "JOIN_ORDER(" it || isPrefixOf "NESTED_LOOP" it) (any (\f => isInfixOf (f ++ "@q__") it) tested)
                                       then [name ++ " joins a tested fence: " ++ it] else []) rg.items
              ++ concatMap (\p => concatMap (scanned name) p.scans) rg.plan
      _ => [name ++ " is not planned once: " ++ show (map (.name) rs)]

-- The own-row controls (nested-antijoin-grouped with passedRuns' Ran correlated on digest alone, own-row-partial-key;
-- or with a condition of Ran's own beyond the correlation, check <> 'gate-allow-review', own-row-residual): the inner
-- Ran is not the run's own row (a digest's runs are many; a filtered Ran may hold none), so Ran ▷ (Ran ▷ Refusal) stays
-- a NOT EXISTS over Ran with Refusal's NOT EXISTS inside it, Ran read twice (Opt OwnRowTest takes no such test).
ownRowControlChecks : String -> Planned -> List String
ownRowControlChecks which (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "pullRefusedCounts") rs of
  [rg] => (if occurrences "\"Checks\".\"Ran\" AS" rg.sql == 2 then [] else [which ++ ": pullRefusedCounts does not keep its own Ran test: " ++ rg.sql])
          ++ (if isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM \"Checks\".\"Ran\" AS g__4 WHERE NOT EXISTS (SELECT 1 FROM \"Checks\".\"Refusal\"" rg.sql
                then [] else [which ++ ": Refusal's NOT EXISTS is not inside Ran's: " ++ rg.sql])
  _ => [which ++ ": pullRefusedCounts is not planned once: " ++ show (map (.name) rs)]
  where
    occurrences : String -> String -> Nat
    occurrences needle hay = go (unpack hay) 0
      where
        go : List Char -> Nat -> Nat
        go [] n = n
        go cs@(_ :: rest) n = if isPrefixOf (unpack needle) cs then go rest (S n) else go rest n

-- The reject-probe case (nested-antijoin-grouped.desc without the inclusion PullDone ⊆ Pull, its scan Pull again): Pull
-- is the walk, PullDone a key probe that can only reject a pull (at most one row), PullTest a fan-out. The work, the rows
-- the scans visit over each scan's own size (Plan.Node.Work): PullDone right after Pull costs a probe a pull; after
-- PullTest a probe a test, a strictly larger product of sizes. So PullDone is probed right after Pull, and every
-- relation but Pull (the declared scan) by a bound seek.
rejectProbeChecks : Planned -> List String
rejectProbeChecks (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "pullRefusedCounts") rs of
  [rg] => concatMap (\it => if elem it rg.items then [] else ["pullRefusedCounts: its advice lacks " ++ it ++ ": " ++ rg.advice])
            [ "JOIN_ORDER(g__0@q__5 g__1@q__5 g__2@q__5 g__3@q__5 g__4@q__5)"
            , "INDEX_SCAN(g__1@q__5 \"Checks\".\"PullDone__pkey\")", "NESTED_LOOP_PLAIN(g__1@q__5)" ]
  _ => ["pullRefusedCounts is not planned once: " ++ show (map (.name) rs)]

-- The lmv schema's served reads and writes (la2-lmv-*.desc).
lmvReads : List String
lmvReads = ["crossedParts", "endingParts", "memberTarget", "openVisit", "responseTarget", "resumingSitting", "unreadEnds", "unreadEndsMain"]

lmvWrites : List String
lmvWrites = ["answerFix", "answerMain", "beacon", "endFix", "endMain", "enterFix", "enterMain", "present", "suspend", "take"]

-- qti-pie LA2's antijoins (its N-SURFACE repro and the ledger's lmv schema, imported from their descriptions): an
-- antijoin of a base relation on its full key with a constant (visit-only, `Visit` at k = 0), of a derived relation
-- (Paused, SittingEnd: rules over two relations), and of a bound query (openVisit) under writes that read them. Each was
-- the planner's internal error (GZ0920, the side laid as a statement of its own, uncorrelated, so no plan bound its
-- relations). Now every read and write plans: each read's every relation sought by a key or an index prefix (bound by a
-- row, a claim or a parameter), never read whole nor an index walked whole (none of these programs declares a scan),
-- and no write advised a sequential scan.
la2Checks : String -> List String -> List String -> Planned -> List String
la2Checks file reads writes (MkPlannedReads rs _ ws) =
  concatMap (\n => if any (\rg => rg.name == n) rs then [] else [file ++ ": read " ++ n ++ " is not planned: " ++ show (map (.name) rs)]) reads
  ++ concatMap (\n => if any (\(w, _) => isSuffixOf n w) ws then [] else [file ++ ": write " ++ n ++ " is not planned: " ++ show (map fst ws)]) writes
  ++ concatMap (\rg => concatMap (\p => concatMap (scanned rg.name) p.scans) rg.plan) rs
  ++ concatMap (\(w, sts) => if isInfixOf "SEQ_SCAN(" (concat sts) then [file ++ ": write " ++ w ++ " reads a relation whole: " ++ show sts] else []) ws
  where
    scanned : String -> ScanFacts -> List String
    scanned name s = case (s.relation, s.shape) of
      ("", _) => []
      (rel, Missing) => [file ++ ": " ++ name ++ " reads " ++ rel ++ " by a whole scan"]
      (rel, Found IndexWalk) => [file ++ ": " ++ name ++ " walks the whole of an index of " ++ rel]
      _ => []

-- One fixture's failures under its checks.
covering
fixtureFailures : (0 pg : Pg19Assumed) -> String -> (Planned -> List String) -> IO (List String)
fixtureFailures pg file checksOf = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case (planned pg) i.description of
      Done rs => checksOf rs
      Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- The stored Listed's maintenance (stored-derived.desc: Listed = the Product rows not named 'hidden', keyed by sku,
-- decided Stored): each write changing Product (addProducts, renameProducts, dropProducts) calls Listed's function
-- once, over the skus its own rows reach (read off its parameters alone); addReviews, changing nothing Listed reads,
-- calls none; the function deletes the reached keys the definition no longer holds, updates those whose row differs
-- (record_image_ne), and inserts those Listed lacks, every table sought by its primary key, none scanned.
maintainedChecks : List (String, List String) -> List String
maintainedChecks ws =
  concatMap (\w => expect (w ++ " calls Listed's maintenance over its own rows") calls w) ["addProducts", "renameProducts", "dropProducts"]
    ++ expect "addReviews calls no maintenance" (\ss => not (any (isPrefixOf "maintain") ss)) "addReviews"
    ++ expect "Listed's function deletes, updates and inserts by key, each table sought by its primary key" function "function Listed"
  where
    expect : String -> (List String -> Bool) -> String -> List String
    expect what ok name = case lookupAssoc name ws of
      Found ss => if ok ss then [] else [what ++ ": " ++ show ss]
      Missing => [what ++ ": no " ++ name ++ " among " ++ show (map fst ws)]
    calls : List String -> Bool
    calls ss = case filter (isPrefixOf "maintain") ss of
      [c] => andB (isPrefixOf "maintain Listed WITH" c) (andB (isInfixOf "FROM unnest($1" c) (not (isInfixOf "\"Shop\"." c)))
      _ => False
    sought : String -> Bool
    sought s = all (\t => isInfixOf t s) ["\"Shop\".\"Product__pkey\")", "\"Shop\".\"Listed__pkey\")"] && not (isInfixOf "SEQ_SCAN" s)
    function : List String -> Bool
    function [d, u, i] =
      isPrefixOf "WITH q__3 AS MATERIALIZED (" d && isInfixOf "ORDER BY \"sku\") DELETE FROM \"Shop\".\"Listed\" AS g__2 USING q__3 AS q__3" d
        && not (isInfixOf "OFFSET 0) AS q__3" d)
        && isPrefixOf "WITH q__3 AS MATERIALIZED (" u && isInfixOf "ORDER BY \"sku\") UPDATE \"Shop\".\"Listed\" AS g__2 SET " u
        && isInfixOf "FROM q__3 AS q__3" u && isInfixOf "record_image_ne" u && not (isInfixOf "OFFSET 0) AS q__3" u)
        && isPrefixOf "INSERT INTO \"Shop\".\"Listed\"" i && all sought [d, u, i]
    function _ = False

-- LiveFacetSubject, stored over LiveEntry's table, is kept by LiveEntry's maintenance: it calls LiveFacetSubject's over
-- the keys of the rows its kernels captured, so a change of LiveEntry's inputs reaches it.
cascadeChecks : List (String, List String) -> List String
cascadeChecks ws =
  if any (\(n, sts) => n == "function LiveEntry" && any (isPrefixOf "cascade LiveFacetSubject: ") sts) ws then []
  else ["live-entry: LiveEntry's maintenance calls no maintenance of LiveFacetSubject over the rows it captured"]

-- A fixture planned as the pipeline plans it, its storage decided once (Check.Installation): each write's statements as
-- text, and each stored relation's maintenance function's statements with their advice, its cascades (a dependent's
-- maintenance called over the keys its captured rows reach) after them, each `cascade <dependent>: `.
maintainedOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List (String, List String))
maintainedOf pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci in
  andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
  andThen (proveAccess cpl (storagePlanOf ls) ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => writesOf {c = plannedCatalogueOf pc} (factsOf (schemaOf ls) (namedIndexes (catalogueIndexNames pc))) (plannedWrites pc)
                     ++ map (\m => ("function " ++ m.relation.name.userNameText, map (\(_, st) => printBody st.sql ++ " advice " ++ printAdvice st.advice) m.statements
                                                                   ++ map (\(q, st) => "cascade " ++ q.name.userNameText ++ ": " ++ printBody st.sql) m.cascades)) (plannedMaintenance pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls)) (noImports (schemaRoot (envOf (schemaOf ls)))) []))

-- Each derived relation's storage decision as the pipeline decides it, by name: stored, computed (with its reason) or
-- elided.
decisionsOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List (String, String))
decisionsOf pg d =
  mapOutcome (\ci => map (\x => (x.name.name.userNameText, said x.storage)) (storagePlanOf (installationLogical ci)).decisions)
    (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])))
  where
    said : Storage -> String
    said (Stored _) = "stored"
    said (Elided NothingReads) = "elided: nothing reads it"
    said (Elided (EqualsRelation _)) = "elided: equals a relation"
    said (Computed NoBenefit) = "computed: no benefit"
    said (Computed NoDeltaForm) = "computed: no delta form"
    said (Computed RowTooWideForMultiplicity) = "computed: row too wide for multiplicity"
    said (Computed (NotIncrementalIn p _)) = "computed: not incremental in " ++ p.declName.name.userNameText
    said (Computed (ReadsImport q)) = "computed: reads the import " ++ q.name.userNameText

covering
decisionFailures : (0 pg : Pg19Assumed) -> String -> List (String, String) -> IO (List String)
decisionFailures pg file want = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case decisionsOf pg i.description of
      Done got => concatMap (\(n, w) => case lookupAssoc n got of
                    Found g => if g == w then [] else [file ++ ": " ++ n ++ " is " ++ g ++ ", not " ++ w]
                    Missing => [file ++ ": no decision for " ++ n ++ " among " ++ show got]) want
      Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- stored-derived.desc with listedPage declaring Listed among its scans: its keyset page's walk of the stored Listed is
-- the read side's to plan (B1's Half A), so this test reads its writes' maintenance alone.
listedScanned : SemanticDesc -> SemanticDesc
listedScanned d = either (const d) id (stackLayers (neMap schema (layerList d)))
  where
    query : QueryDesc -> QueryDesc
    query q = case (q.name.text == "listedPage", mkName "Listed") of
      (True, IsName n) => { scans := [n] } q
      _ => q
    schema : SchemaDesc -> SchemaDesc
    schema s = { queries := map query s.queries } s

-- The fixture's maintained writes under checks of their statements.
covering
maintainedFailures : (0 pg : Pg19Assumed) -> String -> (List (String, List String) -> List String) -> IO (List String)
maintainedFailures pg file checksOf = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case maintainedOf pg (listedScanned i.description) of
      Done ws => checksOf ws
      Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- The written-order case (probe.desc with every base relation's attributes reversed after decoding, as a description
-- built in memory may list them, den's lowering's: Product (sku, name), Review (sku, productName, body, author)): every probe seeks its relation's key by the key's own index, and the plan
-- builds no index beyond the keys' (one position space: the heading's, Analysis.Cover's and the checker's alike).
writtenOrderChecks : Planned -> List String
writtenOrderChecks (MkPlannedReads _ names ws) =
  concatMap (\ix => if isInfixOf "__idx" (identText ix.ident.name) then ["an index beyond the keys: " ++ identText ix.ident.name] else []) names
  ++ concatMap (\(w, sts) => concatMap (check w) sts) ws
  where
    -- after each tag, up to the next part: some seek, and every seek of the key's own index
    seekTargets : List String -> List String
    seekTargets ("seek" :: ix :: rest) = ix :: seekTargets rest
    seekTargets (_ :: rest) = seekTargets rest
    seekTargets [] = []
    partOf : List String -> List String
    partOf = takeWhile (\x => not (elem x ["fk-probe", "conflict", "checks", "computed-check"]))
    seeksKey : String -> String -> Bool
    seeksKey tag st = case break (== tag) (words st) of
      (_, _ :: rest) => case seekTargets (partOf rest) of
        [] => False
        ts => all (isInfixOf "__pkey") ts
      _ => True
    check : String -> String -> List String
    check w st =
      (if seeksKey "replay-occ" st then [] else [w ++ ": its replay probe does not seek its key: " ++ st])
      ++ (if seeksKey "fk-occ" st then [] else [w ++ ": its foreign-key probe does not seek its parent's key: " ++ st])

-- The stamped case (probe.desc with Review gaining at, its writing transaction's time): addReviews inserts at as the
-- statement's transaction time, and its replay probe compares the columns the caller gives alone (a replay in a later
-- transaction is identical).
stampedChecks : Planned -> List String
stampedChecks (MkPlannedReads _ _ ws) = case filter (\(w, _) => isSuffixOf "addReviews" w) ws of
  [(_, [ins])] =>
    (if isInfixOf "(\"at\", \"author\", \"body\", \"productName\", \"sku\")" ins then [] else ["addReviews does not insert at: " ++ ins])
    ++ (if isInfixOf "replay-probe" ins && not (isInfixOf "g__1.\"at\" <>" ins) then [] else ["addReviews' replay probe compares the transaction time: " ++ ins])
  _ => ["addReviews is not planned as one insert: " ++ show ws]

-- The clocked case (Codex's epoch proof): addReviews extends its rows by atMillis = epochMillis(transactionTime), a
-- caller-written int8 the input does not carry. The insert writes it from the transaction's own reading, and its replay
-- probe compares neither it nor at: a retry in a later transaction repeats the caller's values alone.
clockedChecks : Planned -> List String
clockedChecks (MkPlannedReads _ _ ws) = case filter (\(w, _) => isSuffixOf "addReviews" w) ws of
  [(_, [ins])] =>
    (if isInfixOf "(\"at\", \"atMillis\", \"author\", \"body\", \"productName\", \"sku\")" ins then [] else ["addReviews does not insert atMillis: " ++ ins])
    ++ (if isInfixOf "SELECT x__2 AS \"at\", pg_catalog.floor(pg_catalog.timestamptz_send(x__2)::int8 * 0.001)::int8 + 946684800000 AS \"atMillis\"" ins then []
        else ["atMillis is not the reading of the transaction-time timestamp: " ++ ins])
    ++ (if isInfixOf "replay-probe" ins && not (isInfixOf "\"atMillis\" <>" ins) && not (isInfixOf "\"at\" <>" ins) then []
        else ["addReviews' replay probe compares a transaction reading: " ++ ins])
  _ => ["addReviews is not planned as one insert: " ++ show ws]

-- The clocked case with the reading in Review's key (sku, author, atMillis): the batch orders by the caller's key
-- columns alone in its fenced source (the reading is one value throughout the statement, so it breaks no tie), and
-- the replay probe seeks the stored row at the transaction's own reading, so a retry in a later transaction is a new
-- key, not a replay.
clockedKeyChecks : Planned -> List String
clockedKeyChecks (MkPlannedReads _ _ ws) = case filter (\(w, _) => isSuffixOf "addReviews" w) ws of
  [(_, [ins])] =>
    (if isInfixOf "ORDER BY g__0.\"sku\", g__0.\"author\" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING" ins then []
        else ["addReviews' batch is not ordered by its caller key alone: " ++ ins])
    ++ (if isInfixOf "g__1.\"atMillis\" = pg_catalog.floor(pg_catalog.timestamptz_send(x__2)::int8 * 0.001)::int8 + 946684800000 AND (" ins then []
        else ["addReviews' replay probe does not seek the transaction's own reading: " ++ ins])
  _ => ["addReviews is not planned as one insert: " ++ show ws]

-- The ruled-correlated case (den's write shape, its absence guard correlated with the Product row): addReviews over
-- scalar sku, author and body inserts the Review the Product its sku names gives, unless a Review of that sku and author
-- is stored. The stored rows it writes from are its split read, one SELECT over Product with that NOT EXISTS, projecting
-- the input's heading; the insert reads that read's rows as its parameters, as a parameter-fed insert does.
-- A change statement's own text, before its conflict probe's.
beforeConflict : String -> String
beforeConflict t = pack (go (unpack t))
  where
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf (unpack " conflict ") cs then [] else c :: go rest

ruledChecks : Planned -> List String
ruledChecks (MkPlannedReads _ _ ws) = case filter (\(w, _) => isSuffixOf "addReviews" w) ws of
  [(_, split :: ins :: _)] =>
    (if isPrefixOf "split 0 SELECT " split && isInfixOf "\"Shop\".\"Product\"" split && isInfixOf "NOT EXISTS (SELECT 1 FROM \"Shop\".\"Review\"" split then []
        else ["addReviews' split read is not one SELECT over Product with the Review absence: " ++ split])
    ++ (if isPrefixOf "change INSERT INTO \"Shop\".\"Review\"" ins && isInfixOf "FROM unnest($4, $5, $6, $7) AS g__0" ins
             && not (isInfixOf "\"Shop\".\"Product\"" (beforeConflict ins)) then []
        else ["addReviews' insert does not read its split read's rows alone: " ++ ins])
  _ => ["addReviews is not planned as a split read and an insert: " ++ show ws]

-- The ruled case (den's absence guard, bound by parameters alone): addReviews over scalar sku, author and body inserts the
-- Review the Product its sku names gives, unless a Review of that sku and author is stored, an absence that reads no
-- relation of the split read. The bound: one Product seek per call and one Review key seek per call, run once. The
-- split read states it as a constant probe, NOT EXISTS over Review's seek in a subquery of its own plan name, advised
-- by Review's key index under that name, its occurrence Review's own key seek; the insert reads the split read's rows.
ruledProbeChecks : Planned -> List String
ruledProbeChecks (MkPlannedReads _ _ ws) = case filter (\(w, _) => isSuffixOf "addReviews" w) ws of
  [(_, split :: ins :: _)] =>
    (if isPrefixOf "split 0 SELECT " split && isInfixOf "FROM \"Shop\".\"Product\" AS g__0 WHERE g__0.\"sku\" = $3" split
          && isInfixOf " AND NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM \"Shop\".\"Review\" AS g__1 WHERE g__1.\"author\" = $1 AND g__1.\"sku\" = $3 OFFSET 0) AS q__1)" split then []
        else ["addReviews' split read does not probe Review's absence once, in its own subquery: " ++ split])
    ++ (if isInfixOf "INDEX_ONLY_SCAN(g__1@q__1 \"Shop\".\"Review__pkey\") NO_GATHER(g__1@q__1) NO_GATHER(q__1@exists_1)" split
          && isInfixOf "\"own Review seek Review__pkey prefix at-scan 1\"" split then []
        else ["addReviews' Review probe is not advised and read by Review's key seek under q__1: " ++ split])
    ++ (if isPrefixOf "change INSERT INTO \"Shop\".\"Review\"" ins && not (isInfixOf "\"Shop\".\"Product\"" (beforeConflict ins)) then []
        else ["addReviews' insert does not read its split read's rows alone: " ++ ins])
  _ => ["addReviews is not planned as a split read and an insert: " ++ show ws]

-- The no-relation case (den's SweepsPause: a union one of whose rules reads no relation, guarded by the absence of a
-- row its parameters name): addReviewArms is the union of a row of its parameters where no Review of the author and sku
-- is stored and the named Product's row; addReviewRow is that rule alone. A rule reading no relation is one row, never a
-- join problem: its arm (or its statement) has no FROM of its own, its absence a constant probe, NOT EXISTS over
-- Review's key seek in its own subquery, advised by Review's key index under that name and run once (exists_1), its
-- occurrence Review's own key seek; the Product arm one key seek of its own. Each statement is printed whole on failure.
armNoRelationChecks : Planned -> List String
armNoRelationChecks (MkPlannedReads _ _ ws) =
  let probe = "NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM \"Shop\".\"Review\" AS g__"
      advised = "\"Shop\".\"Review__pkey\") NO_GATHER("
      once = "@exists_1)"
      seek = "\"own Review seek Review__pkey prefix at-scan 1\""
   in (case filter (\(w, _) => isSuffixOf "addReviewArms" w) ws of
        [(_, read :: _)] =>
          if isInfixOf probe read && isInfixOf advised read && isInfixOf once read && isInfixOf seek read
               && isInfixOf " UNION " read && isInfixOf "FROM \"Shop\".\"Product\" AS g__" read
               && isInfixOf "\"own Product seek Product__pkey" read then []
            else ["addReviewArms' read is not a union of a row under Review's probe and Product's seek: " ++ read]
        _ => ["addReviewArms is not planned: " ++ show ws])
      ++ (case filter (\(w, _) => isSuffixOf "addReviewRow" w) ws of
        [(_, read :: _)] =>
          if isInfixOf probe read && isInfixOf advised read && isInfixOf once read && isInfixOf seek read
               && not (isInfixOf " UNION " read) && not (isInfixOf "\"Shop\".\"Product\"" read) then []
            else ["addReviewRow's read is not one row under Review's probe: " ++ read]
        _ => ["addReviewRow is not planned: " ++ show ws])

-- The guard case (QTI's recordFollow: an insert of Follow proposals each of which must match a stored ChangeRevision):
-- the write's first statement is its one guard decision, the submitted keys no ChangeRevision matches (an antijoin over
-- ChangeRevision's key seek), refused under grizzle__guard before any change; its insert then follows unguarded.
guardChecks : Planned -> List String
guardChecks (MkPlannedReads _ _ ws) = case ws of
  [(w, g :: rest)] =>
    (if isSuffixOf "recordFollow" w then [] else ["the write planned is " ++ w])
    ++ (if isPrefixOf "guard grizzle__guard SELECT " g && isInfixOf "NOT EXISTS (SELECT 1 FROM " g && isInfixOf "\"ChangeRevision\"" g then []
        else ["its first statement is not the guard decision over ChangeRevision: " ++ g])
    ++ (case rest of
          [ins] => if isPrefixOf "change INSERT INTO " ins && not (isInfixOf "ChangeRevision" ins) then [] else ["its insert re-reads the guard: " ++ ins]
          _ => ["it is not one guard then one insert: " ++ show rest])
  _ => ["the writes planned are " ++ show ws]

-- The union case (QTI's putForbidden: two rules, the forbidden keys a set union of them): planned as one statement whose
-- arms are combined by UNION (set semantics: a key both arms forbid is one row), never UNION ALL, each arm its own
-- seeks.
unionChecks : Planned -> List String
unionChecks (MkPlannedReads rs _ _) = case filter (\rg => isSuffixOf "putForbidden" rg.name) rs of
  [rg] => if isInfixOf " UNION SELECT " rg.sql && not (isInfixOf " UNION ALL " rg.sql) then []
         else ["putForbidden is not one set union of its rules: " ++ rg.sql]
  _ => ["putForbidden is not planned once: " ++ show (map (.name) rs)]

-- The keyed case (probe.desc with Product open in lock group ShopSku, renamed and dropped by its key): each is ONE
-- statement, its input materialized once, its change a data-modifying CTE reaching the stored rows by Product's key index
-- and returning the keys it touched, its rows the submitted keys no stored row held.
keyedChecks : Planned -> List String
keyedChecks (MkPlannedReads _ _ ws) = concatMap check (filter (\(w, _) => isSuffixOf "renameProducts" w || isSuffixOf "dropProducts" w) ws)
  ++ (if length (filter (\(w, _) => isSuffixOf "renameProducts" w || isSuffixOf "dropProducts" w) ws) == 2 then [] else ["the keyed writes planned are " ++ show (map fst ws)])
  where
    check : (String, List String) -> List String
    check (w, [st]) =
      (if isInfixOf " AS MATERIALIZED (" st then [] else [w ++ ": its input is not materialized once: " ++ st])
      ++ (if isSuffixOf "renameProducts" w
            then (if isInfixOf "AS (UPDATE \"Shop\".\"Product\"" st && isInfixOf " SET \"name\" = " st then [] else [w ++ ": not an UPDATE of name: " ++ st])
            else (if isInfixOf "AS (DELETE FROM \"Shop\".\"Product\"" st then [] else [w ++ ": not a DELETE: " ++ st]))
      ++ (if isInfixOf " RETURNING " st && isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM " st then [] else [w ++ ": does not name the keys no stored row held: " ++ st])
      ++ (if isInfixOf " HAVING count(*) > 1" st then [] else [w ++ ": does not name the keys submitted twice: " ++ st])
    check (w, sts) = [w ++ " is not one statement: " ++ show sts]


-- The put case (Codex directput942: QTI's CurrentDocument replaced under a guard on its own stored row): the write's
-- first statement is its guard decision; its change one INSERT ... ON CONFLICT (key) DO UPDATE of the declared
-- columns, never a plain insert of the key. An unguarded put (put-unguarded) is the same upsert with no guard decision
-- before it.
putChecks : Planned -> List String
putChecks (MkPlannedReads _ _ ws) = case ws of
  [(w, g :: rest)] =>
    (if isSuffixOf "publish" w then [] else ["the write planned is " ++ w])
    ++ (if isPrefixOf "guard " g then [] else ["its first statement is not the guard decision: " ++ g])
    ++ (case filter (isPrefixOf "change ") rest of
          [ch] => (if isInfixOf " ON CONFLICT (" ch && isInfixOf " DO UPDATE SET " ch then [] else ["its change is not an upsert: " ++ ch])
                  ++ (if isInfixOf " WHERE pg_catalog.record_image_ne(ROW(" ch && isInfixOf "), ROW(excluded." ch then [] else ["an identical replay rewrites its row: " ++ ch])
          other => ["it is not one change: " ++ show rest])
  _ => ["the writes planned are " ++ show ws]

-- The unguarded put: its one statement the upsert, no guard decision before it.
putUnguardedChecks : Planned -> List String
putUnguardedChecks (MkPlannedReads _ _ ws) = case ws of
  [(w, [ch])] =>
    (if isPrefixOf "change " ch then [] else [w ++ "'s one statement is not its change: " ++ ch])
    ++ (if isInfixOf " ON CONFLICT (" ch && isInfixOf " DO UPDATE SET " ch then [] else ["its change is not an upsert: " ++ ch])
  _ => ["the writes planned are " ++ show ws]

-- A description with every base relation's attributes in reverse order.
reversedAttributes : SemanticDesc -> SemanticDesc
reversedAttributes d = either (const d) id (stackLayers (neMap schema (layerList d)))
  where
    rev : Grizzle.Base.Prelude.NonEmpty a -> Grizzle.Base.Prelude.NonEmpty a
    rev (MkNonEmpty x xs) = case reverse (x :: xs) of
      (y :: ys) => MkNonEmpty y ys
      [] => MkNonEmpty x xs
    relation : RelationDesc -> RelationDesc
    relation rg = case rg.definition of
      DefinitionBase k wm as => { definition := DefinitionBase k wm (rev as) } rg
      DefinitionDerived _ _ _ _ => rg
      DefinitionImported _ _ _ => rg
    schema : SchemaDesc -> SchemaDesc
    schema s = { relations := map relation s.relations } s

-- Keyed restriction (metis's PlanetScale triage, 14 Dec: the cutover loader read 581 million rows to answer a few
-- hundred keys, up to 43 s a call). The bound first: a read restricted by its keys costs O(keys * log n + rows
-- returned), one btree descent per key; a read binding no column of a table costs n, every row. fixtures/scan.desc:
-- products declares its scan of Product and plans as one sequential scan of it, advised SEQ_SCAN and no index scan
-- (its order, name then sku, is no index's: PostgreSQL builds no full index path for it, so an advised walk of the key
-- index would come back "matched, failed" as a disabled Seq Scan), delivering no order, its class a full read
-- (OFullScan), bound by no other relation; reviewsOfSkus is the loader's shape, a set of keys (its rows parameter)
-- against a table: Review is read by one prefix seek of its key (sku, author) per key, bound by the rows (a
-- parameterized probe, never a walk), its class O(log n) per probe. A plan walking Review, or a declared scan planned or
-- advised as an index scan, fails it.
scanChecks : Planned -> List String
scanChecks (MkPlannedReads rs _ _) = one "products" declared ++ one "reviewsOfSkus" keyed
  where
    tables : Read -> List ScanFacts
    tables rg = filter (\s => s.relation /= "") (concatMap (.scans) rg.plan)

    one : String -> (Read -> List String) -> List String
    one n f = case filter (\rg => rg.name == n) rs of
      [rg] => f rg
      _ => [n ++ " is not planned once"]

    declared : Read -> List String
    declared rg = case tables rg of
      [s] => (if s.relation == "Product" then [] else ["products scans " ++ s.relation])
             ++ (if s.shape == Missing then [] else ["products' declared scan is planned as an index seek, not its sequential scan"])
             ++ (if isInfixOf "SEQ_SCAN(" rg.advice && not (isInfixOf "INDEX_SCAN(" rg.advice) then [] else ["products' declared scan is not advised SEQ_SCAN alone: " ++ rg.advice])
             ++ (if s.ordered == 0 then [] else ["products' declared scan claims an order a sequential scan does not deliver"])
             ++ (if s.growth == OFullScan then [] else ["products' declared scan is not costed as a full read"])
             ++ (if s.bound then ["products' declared scan is bound by another relation"] else [])
      ss => ["products scans " ++ show (length ss) ++ " tables"]

    keyed : Read -> List String
    keyed rg = case tables rg of
      [s] => (if s.relation == "Review" then [] else ["reviewsOfSkus scans " ++ s.relation])
             ++ (if s.shape == Found PrefixSeek || s.shape == Found KeySeek then [] else ["reviewsOfSkus does not seek Review by its key's prefix"])
             ++ (if s.bound then [] else ["reviewsOfSkus' seek of Review is not one probe per key of its rows"])
             ++ (if growthRank s.growth < growthRank OFullScan then [] else ["reviewsOfSkus reads Review whole"])
      ss => ["reviewsOfSkus scans " ++ show (length ss) ++ " tables"]

-- A declared whole read under unordered arms (R4-MULTI's case, d74eacb5): fixtures/owner-whole.desc is owner-meets with
-- ownerUnmet's hasOwner binding dropped and LiveEntry declared among its scans, so it reads every live entry, its owner
-- filter's disjunction split into unordered union arms. PostgreSQL builds no index path for an arm that orders nothing,
-- so an arm advised INDEX_SCAN on LiveEntry's key comes back "matched, failed": every arm must read LiveEntry by its
-- declared sequential scan (planned as one, advised SEQ_SCAN), none by a walk of an index.
ownerWholeChecks : Planned -> List String
ownerWholeChecks (MkPlannedReads rs _ _) = case filter (\rg => rg.name == "ownerUnmet") rs of
  [rg] =>
    let entries = filter (\s => s.relation == "LiveEntry") (concatMap (.scans) rg.plan) in
    (if isNil entries then ["ownerUnmet reads no LiveEntry"] else [])
    ++ (if all (\s => s.shape == Missing) entries then [] else ["ownerUnmet reads LiveEntry by an index, not its declared sequential scan"])
    ++ (if isInfixOf "SEQ_SCAN(" rg.advice then [] else ["ownerUnmet's declared scan is not advised SEQ_SCAN: " ++ rg.advice])
    ++ (if isInfixOf "LiveEntry__pkey" rg.advice then ["ownerUnmet advises a walk of LiveEntry's key: " ++ rg.advice] else [])
  _ => ["ownerUnmet is not planned once"]

-- scan.desc with products' declared scan removed: the same whole read, undeclared.
undeclaredScan : SemanticDesc -> SemanticDesc
undeclaredScan d = either (const d) id (stackLayers (neMap schema (layerList d)))
  where
    query : QueryDesc -> QueryDesc
    query q = if q.name.text == "products" then { scans := [] } q else q
    schema : SchemaDesc -> SchemaDesc
    schema s = { queries := map query s.queries } s

-- Each named read planned.
readChecks : List String -> Planned -> List String
readChecks names (MkPlannedReads rs _ _) = concatMap (\n => if any (\rg => isInfixOf n rg.name) rs then [] else ["read " ++ n ++ " is not planned: " ++ show (map (.name) rs)]) names

-- Each named write planned.
writtenChecks : List String -> Planned -> List String
writtenChecks names p = concatMap (\n => if any (\(w, _) => isInfixOf n w) p.writes then [] else ["write " ++ n ++ " is not planned: " ++ show (map fst p.writes)]) names

-- scan.desc with reviewsOfSkus declaring products' scan of Product, which it reads nowhere whole: a declaration no
-- statement pays, dead, so refused.
unusedScan : SemanticDesc -> SemanticDesc
unusedScan d = either (const d) id (stackLayers (neMap schema (layerList d)))
  where
    schema : SchemaDesc -> SchemaDesc
    schema s =
      let declared = concatMap (.scans) (filter (\q => q.name.text == "products") s.queries)
          query = \q : QueryDesc => if q.name.text == "reviewsOfSkus" then { scans := declared } q else q in
      { queries := map query s.queries } s

-- One fixture's failures under its checks, its description first transformed.
covering
fixtureFailuresWith : (0 pg : Pg19Assumed) -> (SemanticDesc -> SemanticDesc) -> String -> (Planned -> List String) -> IO (List String)
fixtureFailuresWith pg t file checksOf = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case (planned pg) (t i.description) of
      Done rs => checksOf rs
      Refused (MkNonEmpty rg rs) => map (renderDoc . refusalMessage) (rg :: rs)
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- One fixture's description under checks of its own.
covering
descFailures : String -> (SemanticDesc -> List String) -> IO (List String)
descFailures file checksOf = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => checksOf i.description)

-- A fixture the pipeline must refuse once its description is transformed, each expected text in its refusals.
covering
refusalFailuresWith : (0 pg : Pg19Assumed) -> (SemanticDesc -> SemanticDesc) -> String -> List String -> IO (List String)
refusalFailuresWith pg t file expected = do
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (case decodeFixture text of
    NotDecoded u => [file ++ " does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case (planned pg) (t i.description) of
      Done _ => [file ++ " is planned, expected refused: " ++ show expected]
      Refused (MkNonEmpty rg rs) =>
        let texts = map (renderDoc . refusalMessage) (rg :: rs) in
        concatMap (\e => if any (isInfixOf e) texts then [] else [file ++ ": no refusal names " ++ e ++ ": " ++ show texts]) expected
      Internal ice => ["internal: " ++ renderDoc (iceDoc ice)])

-- A fixture the pipeline must refuse, each expected text in its refusals: none when it is refused so.
covering
refusalFailures : (0 pg : Pg19Assumed) -> String -> List String -> IO (List String)
refusalFailures pg = refusalFailuresWith pg id

-- A fixture the pipeline must refuse, each expected text in its refusals and no refusal naming any forbidden text: none
-- when it is refused exactly so.
covering
refusedExactly : (0 pg : Pg19Assumed) -> String -> List String -> List String -> IO (List String)
refusedExactly pg file expected forbidden = do
  missing <- (refusalFailures pg) file expected
  Right text <- readFile file
    | Left e => pure [file ++ " is unreadable: " ++ show e]
  pure (missing ++ case decodeFixture text of
    NotDecoded _ => []
    Decoded i => case (planned pg) i.description of
      Refused (MkNonEmpty r rs) =>
        let texts = map (renderDoc . refusalMessage) (r :: rs) in
        concatMap (\x => if any (isInfixOf x) texts then [file ++ ": a refusal names " ++ x ++ ": " ++ show texts] else []) forbidden
      _ => [])

-- Keyed locking probes for PutOp beside non-key inclusions (B-PUT-LOCK):
-- - Positive: Parent(id, v, computed v2 = sha256(v)) mutable in G(id) with Child[id > 0](id, v, v2) ⊆ Parent[id >= 0](id, v, v2).
--   putParent plans as an upsert setting only stored non-key column `v` (never computed `v2`), followed by a key-localized
--   FOR SHARE locking leavers' probe over Child (filtered by id > 0) and Parent (filtered by id >= 0), checking all three
--   paired columns against q__3 with advice JOIN_ORDER(r c l); addChild plans a FOR SHARE locking arrivals' probe.
-- - Negative: Child(v) ⊆ Parent(v) omitting Parent's PK `id` is refused PutBesideOtherConstraint.
putLockPosDesc : String
putLockPosDesc = "{\"description\":{\"root\":\"PutLock\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"v\",\"kind\":\"attribute\"},{\"attribute\":\"v2\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"id\",\"kind\":\"field\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"v\",\"kind\":\"attribute\"},{\"attribute\":\"v2\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"id\",\"kind\":\"field\"},\"op\":\"ge\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"G\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"worker\"],\"slaMillis\":1000}],\"name\":\"PutLock\",\"policies\":[{\"principal\":\"worker\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"worker\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addChild\",\"putParent\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v2\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"v\",\"kind\":\"field\"}],\"fn\":\"sha256\",\"kind\":\"compute\"},\"kind\":\"computed\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Parent\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v2\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"v\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}},{\"name\":\"v2\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"sha256\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v\"}},\"name\":\"v\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v2\"}},\"name\":\"v2\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"putParent\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"v\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v\"}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Parent\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

putLockNegDesc : String
putLockNegDesc = "{\"description\":{\"root\":\"PutLock\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"v\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"v\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"G\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"worker\"],\"slaMillis\":1000}],\"name\":\"PutLock\",\"policies\":[{\"principal\":\"worker\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"worker\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addChild\",\"putParent\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v2\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"v\",\"kind\":\"field\"}],\"fn\":\"sha256\",\"kind\":\"compute\"},\"kind\":\"computed\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Parent\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"v2\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"v\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}},{\"name\":\"v2\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"sha256\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v\"}},\"name\":\"v\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v2\"}},\"name\":\"v2\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"putParent\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"v\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"v\"}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Parent\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

putLockChecks : (0 pg : Pg19Assumed) -> List String
putLockChecks pg = posCheck ++ negCheck
  where
    posCheck : List String
    posCheck = case decodeInputBytes (bytesFromUtf8 putLockPosDesc) of
      NotDecoded u => ["putLockPosDesc failed to decode: " ++ u.message]
      Decoded i => case (planned pg) i.description of
        Refused (MkNonEmpty rg rs) => "putLockPosDesc refused" :: map (renderDoc . refusalMessage) (rg :: rs)
        Internal ice => ["putLockPosDesc internal: " ++ renderDoc (iceDoc ice)]
        Done (MkPlannedReads _ _ ws) =>
          (case filter (\(w, _) => isSuffixOf "putParent" w) ws of
             [(_, sts)] =>
               let changes = filter (isPrefixOf "change ") sts
                   probes = filter (isPrefixOf "probe ") sts in
               (case changes of
                  [ch] =>
                    (if isInfixOf "ON CONFLICT (\"id\") DO UPDATE SET \"v\" = excluded.\"v\"" ch && not (isInfixOf "\"v2\" = excluded" ch)
                       then [] else ["putParent upsert sets computed v2 or misses stored v: " ++ ch])
                  _ => ["putParent does not have one change: " ++ show sts])
               ++ (case probes of
                     [pr] =>
                       (if isInfixOf "FOR SHARE OF " pr then [] else ["putParent leavers probe lacks FOR SHARE: " ++ pr])
                       ++ (if isInfixOf ".\"id\" >= 0::int4" pr then [] else ["putParent leavers probe drops parent filter: " ++ pr])
                       ++ (if isInfixOf ".\"id\" > 0::int4" pr then [] else ["putParent leavers probe drops child filter: " ++ pr])
                       ++ (if isInfixOf "NOT EXISTS (SELECT 1 FROM q__" pr && isInfixOf ".\"v\" = " pr && isInfixOf ".\"v2\" = " pr
                             then [] else ["putParent leavers probe does not test paired columns (v, v2) against q_l: " ++ pr])
                       ++ (if isInfixOf "own Parent seek Parent__pkey" pr && isInfixOf "own Child seek Child__pkey" pr
                             then [] else ["putParent leavers probe misses Parent/Child key seeks: " ++ pr])
                     _ => ["putParent does not have one probe: " ++ show sts])
             _ => ["putParent is not planned once: " ++ show (map fst ws)])
          ++ (case filter (\(w, _) => isSuffixOf "addChild" w) ws of
                [(_, sts)] =>
                  case filter (isPrefixOf "probe ") sts of
                    [pr] =>
                      (if isInfixOf "FOR SHARE OF " pr && isInfixOf ".\"id\" >= 0::int4" pr && isInfixOf "WHERE $1 > 0::int4" pr
                         then [] else ["addChild arrivals probe misses FOR SHARE or side filters: " ++ pr])
                    _ => ["addChild does not have one probe: " ++ show sts]
                _ => ["addChild is not planned once: " ++ show (map fst ws)])
    negCheck : List String
    negCheck = case decodeInputBytes (bytesFromUtf8 putLockNegDesc) of
      NotDecoded u => ["putLockNegDesc failed to decode: " ++ u.message]
      Decoded i => case (planned pg) i.description of
        Done _ => ["putLockNegDesc was planned, expected refusal PutBesideOtherConstraint"]
        Refused (MkNonEmpty rg rs) =>
          let texts = map (renderDoc . refusalMessage) (rg :: rs) in
          if any (isInfixOf "columns outside its key") texts then []
          else ["putLockNegDesc refused without PutBesideOtherConstraint: " ++ show texts]
        Internal ice => ["putLockNegDesc internal: " ++ renderDoc (iceDoc ice)]

-- UpdateOp on a mutable child with an outgoing SetWise inclusion (PGL-09 BUG-1 regression):
-- - updateChild: full update into insert-only Parent -> plainArrivals directly off input (no extra Child scan).
-- - updateModChild: full update into mutable ModParent -> lockedArrivals FOR KEY SHARE probe.
-- - activateSelChild: partial update (active only, parent AssignKept) under SelChild[active=true](parent) ⊆ Parent(code)
--   -> updateArrivals joins SelChild on SelChild__pkey and checks NOT EXISTS Parent.
updateChildInclusionDesc : String
updateChildInclusionDesc = "{\"description\":{\"root\":\"UpdateChild\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"parent\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"code\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"modChildParent\",\"rule\":{\"from\":{\"relation\":\"ModChild\",\"terms\":[{\"attribute\":\"parent\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ModParent\",\"terms\":[{\"attribute\":\"code\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"selChildParent\",\"rule\":{\"from\":{\"relation\":\"SelChild\",\"terms\":[{\"attribute\":\"parent\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"active\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"code\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"code\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ModParentKeys\",\"retention\":{\"kind\":\"kept\"}},{\"firstInsert\":\"any\",\"key\":[{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ChildKeys\",\"retention\":{\"kind\":\"kept\"}},{\"firstInsert\":\"any\",\"key\":[{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ModChildKeys\",\"retention\":{\"kind\":\"kept\"}},{\"firstInsert\":\"any\",\"key\":[{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"SelChildKeys\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"user\"],\"slaMillis\":1000}],\"name\":\"UpdateChild\",\"policies\":[{\"principal\":\"user\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"user\",\"relation\":\"ModChild\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"user\",\"relation\":\"ModParent\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"user\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"user\",\"relation\":\"SelChild\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"user\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"activateSelChild\",\"deleteModParent\",\"updateChild\",\"updateModChild\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Code\"},{\"base\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Sku\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"sku\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"SelChildKeys\"}},\"name\":\"SelChild\"},{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"code\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ModParentKeys\"}},\"name\":\"ModParent\"},{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"code\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"},{\"definition\":{\"attributes\":[{\"name\":\"name\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"sku\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ChildKeys\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"name\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"sku\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ModChildKeys\"}},\"name\":\"ModChild\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"activateSelChild\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"update\",\"target\":{\"kind\":\"relation\",\"name\":\"SelChild\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"deleteModParent\",\"outcome\":[],\"params\":[{\"name\":\"keys\",\"type\":{\"heading\":[{\"name\":\"code\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"keys\"}}],\"op\":\"delete\",\"target\":{\"kind\":\"relation\",\"name\":\"ModParent\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"updateChild\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"name\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"parent\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"update\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"updateModChild\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"name\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"parent\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"}},{\"name\":\"sku\",\"type\":{\"kind\":\"refinement\",\"name\":\"Sku\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"update\",\"target\":{\"kind\":\"relation\",\"name\":\"ModChild\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

updateChildInclusionChecks : (0 pg : Pg19Assumed) -> List String
updateChildInclusionChecks pg = case decodeInputBytes (bytesFromUtf8 updateChildInclusionDesc) of
  NotDecoded u => ["updateChildInclusionDesc failed to decode: " ++ u.message]
  Decoded i => case (planned pg) i.description of
    Refused (MkNonEmpty rg rs) => "updateChildInclusionDesc refused" :: map (renderDoc . refusalMessage) (rg :: rs)
    Internal ice => ["updateChildInclusionDesc internal: " ++ renderDoc (iceDoc ice)]
    Done (MkPlannedReads _ _ ws) =>
      (case filter (\(w, _) => isSuffixOf "updateChild" w) ws of
         [(_, sts)] =>
           case filter (isPrefixOf "probe ") sts of
             [pr] =>
               (if isInfixOf "NOT EXISTS (SELECT 1 FROM \"UpdateChild\".\"Parent\"" pr
                   && isInfixOf "own Parent seek Parent__pkey" pr
                   && not (isInfixOf "own Child seek" pr)
                  then [] else ["updateChild plainArrivals probe unexpected: " ++ pr])
             _ => ["updateChild does not have one probe: " ++ show sts]
         _ => ["updateChild is not planned once: " ++ show (map fst ws)])
      ++ (case filter (\(w, _) => isSuffixOf "updateModChild" w) ws of
            [(_, sts)] =>
              case filter (isPrefixOf "probe ") sts of
                [pr] =>
                  (if isInfixOf "FOR KEY SHARE OF " pr && isInfixOf "own ModParent seek ModParent__pkey" pr
                     then [] else ["updateModChild lockedArrivals probe unexpected: " ++ pr])
                _ => ["updateModChild does not have one probe: " ++ show sts]
            _ => ["updateModChild is not planned once: " ++ show (map fst ws)])
      ++ (case filter (\(w, _) => isSuffixOf "activateSelChild" w) ws of
            [(_, sts)] =>
              case filter (isPrefixOf "probe ") sts of
                [pr] =>
                  (if isInfixOf "own SelChild seek SelChild__pkey" pr
                      && isInfixOf "own Parent seek Parent__pkey" pr
                      && isInfixOf ".\"active\" = true" pr
                     then [] else ["activateSelChild partial-update probe unexpected: " ++ pr])
                _ => ["activateSelChild does not have one probe: " ++ show sts]
            _ => ["activateSelChild is not planned once: " ++ show (map fst ws)])

-- SELECT DISTINCT with unifyWant rewriting multi-atom ORDER BY onto one equijoined table atom (BLK-32 / 42P10):
-- - metaEquals projects from relationParam `clauses` + `Entry` under SELECT DISTINCT while unifyWant aligns its
--   wanted order onto `Meta`; its ORDER BY must spell the output labels ("depth", "id", "path", "value") rather than
--   a table-qualified column absent from the SELECT DISTINCT list.
-- - entryIds (SetRows, no DISTINCT) keeps its qualified column ORDER BY.
distinctUnifiedOrderDesc : String
distinctUnifiedOrderDesc = "{\"description\":{\"root\":\"Blk32\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Blk32\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Entry\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Meta\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"entryIds\",\"metaEquals\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relationParam\",\"name\":\"clauses\"}},{\"bindings\":[{\"attribute\":\"depth\",\"value\":{\"atom\":0,\"attribute\":\"depth\",\"kind\":\"attribute\"}},{\"attribute\":\"kind\",\"value\":{\"kind\":\"param\",\"name\":\"kind\"}},{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"value\",\"value\":{\"atom\":0,\"attribute\":\"value\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Meta\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"kind\",\"value\":{\"kind\":\"param\",\"name\":\"kind\"}},{\"attribute\":\"metaSeq\",\"value\":{\"atom\":1,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Entry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"depth\",\"kind\":\"attribute\"}},\"name\":\"depth\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"value\",\"kind\":\"attribute\"}},\"name\":\"value\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"metaEquals\",\"params\":[{\"name\":\"clauses\",\"type\":{\"heading\":[{\"name\":\"depth\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"value\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"kind\",\"value\":{\"kind\":\"param\",\"name\":\"kind\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Entry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"entryIds\",\"params\":[{\"name\":\"kind\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"depth\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"value\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"kind\",\"id\",\"seq\",\"depth\",\"path\",\"at\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Meta\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"metaSeq\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"kind\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Entry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

distinctUnifiedOrderChecks : (0 pg : Pg19Assumed) -> List String
distinctUnifiedOrderChecks pg = case decodeInputBytes (bytesFromUtf8 distinctUnifiedOrderDesc) of
  NotDecoded u => ["distinctUnifiedOrderDesc failed to decode: " ++ u.message]
  Decoded i => case (planned pg) i.description of
    Refused (MkNonEmpty rg rs) => "distinctUnifiedOrderDesc refused" :: map (renderDoc . refusalMessage) (rg :: rs)
    Internal ice => ["distinctUnifiedOrderDesc internal: " ++ renderDoc (iceDoc ice)]
    Done (MkPlannedReads rs _ _) =>
      (case filter (\rg => rg.name == "metaEquals") rs of
         [rg] =>
           (if isInfixOf "SELECT DISTINCT " rg.sql
               && isInfixOf "ORDER BY \"depth\", \"id\", \"path\", \"value\"" rg.sql
              then [] else ["metaEquals SELECT DISTINCT ORDER BY did not use output labels: " ++ rg.sql])
         _ => ["metaEquals is not planned once: " ++ show (map (.name) rs)])
      ++ (case filter (\rg => rg.name == "entryIds") rs of
            [rg] =>
              (if not (isInfixOf "SELECT DISTINCT " rg.sql) && isInfixOf "ORDER BY g__0.\"id\"" rg.sql
                 then [] else ["entryIds SetRows ORDER BY unexpected: " ++ rg.sql])
            _ => ["entryIds is not planned once: " ++ show (map (.name) rs)])

-- SELECT DISTINCT rule-projected batch insert into a table with a computed (GENERATED ALWAYS AS ... STORED) primary
-- key (PGL-10-FINAL F1 / 42P10):
-- - insertProjected drops `score`, producing DedupedRows (SELECT DISTINCT) with SpelledOrder over computed `root`;
--   Plan.Project.projectUnder + Plan.Dml wrap the SELECT DISTINCT in an inner fenced subquery `q__3` so the outer
--   SELECT sorts by `sha256(... q__3."code" ... q__3."key" ...)` without triggering PG 42P10, and emits matching
--   plan advice `NO_GATHER(q__3@q__2) NO_GATHER(g__0@q__3) NO_GATHER(q__2)`.
-- - insertDirect (SetRows, no DISTINCT) stays unwrapped with `NO_GATHER(g__0@q__2) NO_GATHER(q__2)`.
distinctComputedPkInsertDesc : String
distinctComputedPkInsertDesc = "{\"description\":{\"root\":\"F1\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"F1\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Req\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"insertDirect\",\"insertProjected\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"key\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"root\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"code\",\"kind\":\"field\"},{\"attribute\":\"key\",\"kind\":\"field\"}],\"fn\":\"framedSha256\",\"kind\":\"compute\"},\"kind\":\"computed\"}}],\"key\":[\"root\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Req\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"insertDirect\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"code\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"key\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relationParam\",\"name\":\"rows\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"code\",\"kind\":\"attribute\"}},\"name\":\"code\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"key\",\"kind\":\"attribute\"}},\"name\":\"key\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Req\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"insertProjected\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"code\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"key\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"score\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relationParam\",\"name\":\"rows\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"code\",\"kind\":\"attribute\"}},\"name\":\"code\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"key\",\"kind\":\"attribute\"}},\"name\":\"key\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Req\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

distinctComputedPkInsertChecks : (0 pg : Pg19Assumed) -> List String
distinctComputedPkInsertChecks pg = case decodeInputBytes (bytesFromUtf8 distinctComputedPkInsertDesc) of
  NotDecoded u => ["distinctComputedPkInsertDesc failed to decode: " ++ u.message]
  Decoded i => case plannedWithAdvice i.description of
    Refused (MkNonEmpty rg rs) => "distinctComputedPkInsertDesc refused" :: map (renderDoc . refusalMessage) (rg :: rs)
    Internal ice => ["distinctComputedPkInsertDesc internal: " ++ renderDoc (iceDoc ice)]
    Done ws =>
      (case filter (\(w, _) => isSuffixOf "insertProjected" w) ws of
         [(_, sts)] =>
           case filter (\(sql, _) => isInfixOf "INSERT INTO \"F1\".\"Req\"" sql) sts of
             [(ins, adv)] =>
               (if isInfixOf "SELECT q__3.\"code\" AS \"code\", q__3.\"key\" AS \"key\" FROM (SELECT DISTINCT " ins
                   && isInfixOf "OFFSET 0) AS q__3 ORDER BY pg_catalog.sha256(" ins
                   && isInfixOf "q__3.\"code\"" ins
                   && isInfixOf "q__3.\"key\"" ins
                   && isInfixOf "NO_GATHER(q__3@q__2)" adv
                   && isInfixOf "NO_GATHER(g__0@q__3)" adv
                   && isInfixOf "NO_GATHER(q__2)" adv
                  then [] else ["insertProjected wrapped SELECT DISTINCT + computed PK SQL/advice unexpected: sql=" ++ ins ++ " advice=" ++ adv])
             _ => ["insertProjected does not have one insert statement: " ++ show sts]
         _ => ["insertProjected is not planned once: " ++ show (map fst ws)])
      ++ (case filter (\(w, _) => isSuffixOf "insertDirect" w) ws of
            [(_, sts)] =>
              case filter (\(sql, _) => isInfixOf "INSERT INTO \"F1\".\"Req\"" sql) sts of
                [(ins, adv)] =>
                  (if not (isInfixOf "SELECT DISTINCT " ins)
                      && not (isInfixOf "AS q__3" ins)
                      && isInfixOf "ORDER BY pg_catalog.sha256(" ins
                      && isInfixOf "NO_GATHER(g__0@q__2)" adv
                      && isInfixOf "NO_GATHER(q__2)" adv
                     then [] else ["insertDirect unwrapped SetRows SQL/advice unexpected: sql=" ++ ins ++ " advice=" ++ adv])
                _ => ["insertDirect does not have one insert statement: " ++ show sts]
            _ => ["insertDirect is not planned once: " ++ show (map fst ws)])
  where
    writeSqlAdv : PlannedWrite {r} v p c rp -> (String, List (String, String))
    writeSqlAdv w =
      ( case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText
      , concatMap (\s => case s of
          ChangeStmt _ _ st _ => [(printBody st.sql, printAdvice st.advice)]
          _ => []) (writeStatements w) )
    plannedWithAdvice : SemanticDesc -> Outcome (List (String, List (String, String)))
    plannedWithAdvice d =
      andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
      let ls = installationLogical ci
          cs = schemaOf ls
          sp = storagePlanOf ls in
      andThen (entailConstraints cs ls) $ \cpl =>
      andThen (proveAccess cpl sp ls) $ \proofs =>
      andThen (renderOf (schemaOf ls)) $ \cat =>
      andThen (watchedOf ci cat.catTable) $ \watched =>
      mapOutcome (\pc => map writeSqlAdv (plannedWrites pc))
        (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls)) (noImports (schemaRoot (envOf (schemaOf ls)))) []))

-- Multi-insert commit probes (`PlanProbeOverSeveralInserts`, `lockedArrivals`) and derived-parent over mutable base
-- (`childProbes` / `PlanLockingProbe`):
-- - addTwoPlainChildren: 2 inserts into PlainChild with PlainChild(code) ⊆ PlainParent(code) (ProbeArrivals)
--   -> 2 plain NOT EXISTS probes seeking PlainParent__code__idx.
-- - addTag: insert into Tag with Tag(item) ⊆ ActiveItem(id) where ActiveItem is derived over mutable LiveItem
--   -> plain NOT EXISTS probe seeking LiveItem__pkey with active = true (serialized by Analysis.Robust).
-- - addTwoModChildren: 2 inserts into ModChild with ModChild(parent) ⊆ ModParent(id) (ProbeBothWays KeyShareLock)
--   -> 1 locking probe (DmlLockingProbe) unioning both inserts in q_s and locking ModParent in KeyOrder FOR KEY SHARE.
multiInsertAndLockProbeDesc : String
multiInsertAndLockProbeDesc = "{\"description\":{\"root\":\"MultiProbe\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"modChildInModParent\",\"rule\":{\"from\":{\"relation\":\"ModChild\",\"terms\":[{\"attribute\":\"parent\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ModParent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"plainChildInParent\",\"rule\":{\"from\":{\"relation\":\"PlainChild\",\"terms\":[{\"attribute\":\"code\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"PlainParent\",\"terms\":[{\"attribute\":\"code\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"tagInActive\",\"rule\":{\"from\":{\"relation\":\"Tag\",\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveItem\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"LiveItems\",\"retention\":{\"kind\":\"kept\"}},{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ModParents\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"worker\"],\"slaMillis\":1000}],\"name\":\"MultiProbe\",\"policies\":[{\"principal\":\"worker\",\"relation\":\"LiveItem\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"ModChild\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"ModParent\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"PlainChild\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"PlainParent\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"worker\",\"relation\":\"Tag\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"worker\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addTag\",\"addTwoModChildren\",\"addTwoPlainChildren\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"LiveItems\"}},\"name\":\"LiveItem\"},{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PlainChild\"},{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PlainParent\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"item\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Tag\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"ModChild\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"val\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ModParents\"}},\"name\":\"ModParent\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"LiveItem\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"active\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"ActiveItem\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addTag\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"item\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addTwoModChildren\",\"outcome\":[],\"params\":[{\"name\":\"a\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}},{\"name\":\"b\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"parent\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"a\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"ModChild\"}}],\"lets\":[]},{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"b\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"ModChild\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addTwoPlainChildren\",\"outcome\":[],\"params\":[{\"name\":\"a\",\"type\":{\"heading\":[{\"name\":\"code\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}},{\"name\":\"b\",\"type\":{\"heading\":[{\"name\":\"code\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"a\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"PlainChild\"}}],\"lets\":[]},{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"b\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"PlainChild\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

multiInsertAndLockProbeChecks : (0 pg : Pg19Assumed) -> List String
multiInsertAndLockProbeChecks pg = case decodeInputBytes (bytesFromUtf8 multiInsertAndLockProbeDesc) of
  NotDecoded u => ["multiInsertAndLockProbeDesc failed to decode: " ++ u.message]
  Decoded i => case (planned pg) i.description of
    Refused (MkNonEmpty rg rs) => "multiInsertAndLockProbeDesc refused" :: map (renderDoc . refusalMessage) (rg :: rs)
    Internal ice => ["multiInsertAndLockProbeDesc internal: " ++ renderDoc (iceDoc ice)]
    Done (MkPlannedReads _ _ ws) =>
      (case filter (\(w, _) => isSuffixOf "addTwoPlainChildren" w) ws of
         [(_, sts)] =>
           case filter (isPrefixOf "probe ") sts of
             [p1, p2] =>
               (if isInfixOf "unnest($1)" p1 && isInfixOf "own PlainParent seek PlainParent__code__idx" p1
                   && isInfixOf "unnest($2)" p2 && isInfixOf "own PlainParent seek PlainParent__code__idx" p2
                  then [] else ["addTwoPlainChildren probes unexpected: " ++ show [p1, p2]])
             ps => ["addTwoPlainChildren expected 2 probes, got " ++ show (length ps) ++ ": " ++ show sts]
         _ => ["addTwoPlainChildren is not planned once: " ++ show (map fst ws)])
      ++ (case filter (\(w, _) => isSuffixOf "addTag" w) ws of
            [(_, sts)] =>
              case filter (isPrefixOf "probe ") sts of
                [pr] =>
                  (if isInfixOf "NOT EXISTS (SELECT 1 FROM \"MultiProbe\".\"LiveItem\"" pr
                      && isInfixOf "own LiveItem seek LiveItem__pkey" pr
                      && isInfixOf ".\"active\" = true" pr
                     then [] else ["addTag derived-mutable probe unexpected: " ++ pr])
                ps => ["addTag expected 1 probe, got " ++ show (length ps) ++ ": " ++ show sts]
            _ => ["addTag is not planned once: " ++ show (map fst ws)])
      ++ (case filter (\(w, _) => isSuffixOf "addTwoModChildren" w) ws of
            [(_, sts)] =>
              case filter (isPrefixOf "probe ") sts of
                [pr] =>
                  (if isInfixOf "FOR KEY SHARE OF " pr
                      && isInfixOf "UNION" pr
                      && isInfixOf "unnest($1)" pr
                      && isInfixOf "unnest($2)" pr
                      && isInfixOf "own ModParent seek ModParent__pkey" pr
                     then [] else ["addTwoModChildren multi-insert locking probe unexpected: " ++ pr])
                ps => ["addTwoModChildren expected 1 locking probe, got " ++ show (length ps) ++ ": " ++ show sts]
            _ => ["addTwoModChildren is not planned once: " ++ show (map fst ws)])

||| The fixtures' failures, none when every check holds.
export covering
catalogueFailures : IO (List String)
catalogueFailures = do
  pg <- assumePg19
  a <- (fixtureFailures pg) "fixtures/modulePathsOf.desc" checks
  b <- (fixtureFailures pg) "fixtures/semijoin.desc" testedChecks
  c <- (fixtureFailures pg) "fixtures/residual.desc" residualChecks
  d <- (fixtureFailures pg) "fixtures/probe.desc" probeChecks
  e <- (fixtureFailures pg) "fixtures/media.desc" mediaChecks
  g <- (fixtureFailuresWith pg) reversedAttributes "fixtures/probe.desc" writtenOrderChecks
  h <- (fixtureFailures pg) "fixtures/probe-stamped.desc" stampedChecks
  i <- (fixtureFailures pg) "fixtures/guard.desc" guardChecks
  j <- (fixtureFailures pg) "fixtures/union.desc" unionChecks
  k <- (fixtureFailures pg) "fixtures/keyed.desc" keyedChecks
  l <- (fixtureFailures pg) "fixtures/put.desc" putChecks
  m <- (fixtureFailures pg) "fixtures/put-unguarded.desc" putUnguardedChecks
  n <- descFailures "fixtures/probe.desc" (lookupChecks pg)
  -- Slot's overlap key SlotsApart (span, during WITHOUT OVERLAPS, violated as 23P01) reveals whether a stored Slot
  -- agrees with the written one on span with an overlapping during: addSlots plans, and its proved channels name it
  x <- (fixtureFailures pg) "fixtures/exclusion.desc" (\_ => [])
  y <- (channelFailures pg) "fixtures/exclusion.desc" ["SlotsApart"]
  o <- (fixtureFailures pg) "fixtures/clocked.desc" clockedChecks
  p <- (fixtureFailures pg) "fixtures/clocked-key.desc" clockedKeyChecks
  -- addReviews as a relation expression over scalar parameters (den's write shape): a Review from the Product its sku
  -- names, guarded by the absence of its own key, which reads no relation of the split read: one constant probe
  rg <- (fixtureFailures pg) "fixtures/ruled-correlated.desc" ruledChecks
  q <- (fixtureFailures pg) "fixtures/ruled.desc" ruledProbeChecks
  -- den's SweepsPause: a rule reading no relation beside an existence test, alone and as a union's arm, is one row
  -- under its constant probe, never a join problem (Plan.Node's ConstRow)
  anr <- (fixtureFailures pg) "fixtures/arm-no-relation.desc" armNoRelationChecks
  -- a Read policy on a derived relation (Reviewer, over Review) is implied by the clerk's Review grant, which reads all its
  -- body reads, so the clerk's reviewers query plans; with no policy over Review the derived grant is refused, its body
  -- reading Review outside every view (derived-read-hidden.desc)
  -- a semijoin and an antijoin whose source names Reviewer, derived of rules over Review, read its definition as an atom
  -- over it does: each plans, reading Review, and no statement names a Reviewer table (none exists)
  dr <- (fixtureFailures pg) "fixtures/derived-read.desc" (\p => derivedTestChecks "reviewedProducts" False p ++ derivedTestChecks "unreviewedProducts" True p)
  -- a release of Reviewer plans the reader owner's entry, reading as the owner the columns of Review its body reads;
  -- a query of the clerk's reading the released relation unfolds into the base relations its body reads, which the clerk
  -- (holding no Review grant) may not read: the release grants nothing to its programs
  rl <- (releaseFailures pg) "fixtures/released.desc" ["clerk releases Reviewer reading Review(author, sku)"]
  rq <- (refusalFailures pg) "fixtures/released-query.desc" ["query `Shop.reviewers` of principal `Shop.clerk` reads `Shop.Review`, which no policy of the role lets it read"]
  -- a released relation keeps its gates: the reader entry is built only with them, and a principal lacking a gate's
  -- claim (the clerk, no Org) is refused at its release (GZ0713), before any entry exists
  -- a derived relation no predicate connects (Product crossed with Review) plans as one join problem, the two crossed
  -- (metis's pseudonym, Learner crossed with ReviewKey: review.desc's ReviewLearner, released to its reviewer)
  xr <- (releaseFailures pg) "fixtures/cross.desc" ["clerk releases Pairing reading Product(sku); Review(author)"]
  xp <- (releaseFailures pg) "../ddl/sqltool/review.desc" ["reviewer releases ReviewLearner reading Learner(id); ReviewKey(key)"]
  rgd <- (refusalFailures pg) "fixtures/released-gated.desc" ["principal `Shop.clerk` reads the claims `Shop.Org`, which it does not hold"]
  -- the same read of Reviewer with no Read policy declared on it: the clerk's Review grant reads all its body reads, so the
  -- read is proved as the declared one is (QTI's itemTraitsOf over ItemTrait, CheckPulls' lifted subqueries); with no
  -- policy over Review it is no grant, and the query reading it is refused. The read is held at its proofs: the
  -- planner refuses every derived relation read by its name (derived-read.desc above alike)
  du <- (channelFailures pg) "fixtures/derived-undeclared.desc" []
  dv <- (refusalFailures pg) "fixtures/derived-undeclared-hidden.desc" ["query `Shop.reviewers` of principal `Shop.clerk` reads `Shop.Review`, which no policy of the role lets it read"]
  -- read through its body, a derived relation still holds its own gates: Reviewer gated on the Org claim, which the clerk
  -- does not hold, so the clerk's query reading it is refused before any statement (GZ0713)
  dg <- (refusalFailures pg) "fixtures/derived-undeclared-gated.desc" ["principal `Shop.clerk` reads the claims `Shop.Org`, which it does not hold"]
  dh <- (refusalFailures pg) "fixtures/derived-read-hidden.desc" ["relation `Shop.Reviewer` of principal `Shop.clerk` reads `Shop.Review`, which no policy of the role lets it read"]
  -- metis analytics (v1 refused it OutsideRole): refreshWriter, granted inserts into CourseBalance and CourseCohortMember
  -- alone, inserts both; CourseCohort, the count and first and last entry of a course cohort's members, is derived from
  -- the members and keyed by its group-by columns (course, cohort), so the write plans and is proved with no write grant on
  -- CourseCohort and no UPDATE statement at all, and cohortOf reads a cohort by that key
  co <- (fixtureFailures pg) "fixtures/counted-owner.desc" countedOwnerChecks
  -- sum cells: written whole by a rows parameter, read back and selected by their tag
  su <- (fixtureFailures pg) "fixtures/sums.desc" sumsChecks
  -- qti-history's owner filter, ordered by identifier: one prefix seek delivering its order, no sort
  zk <- (fixtureFailures pg) "fixtures/liveowner-keys.desc" (ownerReadChecks "filterOwnerKeysIdentifierAsc" ["OwnedKey"])
  z <- (fixtureFailures pg) "fixtures/liveowner.desc" (ownerReadChecks "filterOwnerIdentifierAsc" [])
  -- metis analytics' grade reads (v1 read class_current, learner_standing and enrollment_end whole): a match of a named
  -- query drives keyed probes from its rows, every relation read exactly as the same read written flat
  nq <- (fixtureFailures pg) "fixtures/nested-query.desc" nestedChecks
  -- metis analytics' LearnerStageDay over a school-day span, scalar and as a relation parameter of spans: one range
  -- seek of an index (subject, grade, schoolDay) per span
  rgc <- (fixtureFailures pg) "fixtures/range.desc" rangeChecks
  -- metis analytics' levelEndTests: a join never costs an earlier relation its index, LoopSitting probed by its key
  dor <- (fixtureFailures pg) "fixtures/drive-order.desc" driveChecks
  -- QTI's owner filter, a disjunction of existence tests: disjoint arms, each test a keyed probe under its outer row
  oe <- (fixtureFailures pg) "fixtures/or-exists.desc" orExistsChecks
  om <- (fixtureFailures pg) "fixtures/owner-meets.desc" ownerMeetsChecks
  ow <- (fixtureFailures pg) "fixtures/owner-whole.desc" ownerWholeChecks
  -- the owner read paged by keyset: each page one seek from its anchor, at most its rows, no sort
  zp <- (fixtureFailures pg) "fixtures/liveowner-page.desc" (pageChecks "pageOwnerIdentifierAsc" "g__0.\"identifier\"" "g__0.\"identifier\" > $5")
  -- descending: the same index read backward from its anchor, no sort
  zd <- (fixtureFailures pg) "fixtures/liveowner-page-desc.desc" (pageChecks "pageOwnerIdentifierDesc" "g__0.\"identifier\" DESC" "g__0.\"identifier\" < $5")
  -- by position: its rank index's Select of its position, then one seek from the row it finds, never OFFSET, no sort
  zq <- (fixtureFailures pg) "fixtures/liveowner-positioned.desc" positionedChecks
  -- by position in two directions: no rank index counts one order of its rows, so it is refused at its page
  zr <- (refusalFailures pg) "fixtures/positioned-mixed.desc" ["this positioned page is ordered by other than one direction of its relation's columns"]
  -- by position within a range of its order: the Count below the range's start plus the position, one seek
  zs <- (fixtureFailures pg) "fixtures/liveowner-positioned-range.desc" positionedRangeChecks
  -- N7: one MCP door served on two logins, each tool on every login whose principal serves its program: the clerk's
  -- till serves products and addReviews, the auditor's desk products alone, each part proved under its own principal
  dr1 <- (doorFailures pg) "fixtures/door.desc" ["shopDoor on till as clerk: addReviews, products", "shopDoor on auditDesk as auditor: products"]
  -- a principal two of the door's logins hold (the caller's claims choose a principal, never a pool): refused
  dr2 <- (refusalFailures pg) "fixtures/door-two-logins.desc" ["under two logins"]
  -- a tool whose program no login's principal serves: refused at the tool
  dr3 <- (refusalFailures pg) "fixtures/door-unserved.desc" ["calls a program no login's principal serves"]
  -- a confirmation (MCP elicitation) is its program's: a confirmed tool alone is admitted; an HTTP route to its program
  -- (which would run it unconfirmed) and another door serving it unconfirmed are refused at the confirming tool
  cf0 <- (doorFailures pg) "fixtures/door-confirm.desc" ["shopDoor on till as clerk: addReviews, products", "shopDoor on auditDesk as auditor: products"]
  cf1 <- (refusalFailures pg) "fixtures/door-confirm-routed.desc" ["calls unconfirmed; serve a confirmed program by its tools alone"]
  cf2 <- (refusalFailures pg) "fixtures/door-confirm-differs.desc" ["serves under another confirmation or none"]
  -- computed result columns: dropped from the order behind a key that determines them, else sorted by once
  -- an order mixing directions: one index storing a column descending, walked as one, no sort
  mx <- (fixtureFailures pg) "fixtures/liveowner-mixed.desc" mixedChecks
  ca <- (fixtureFailures pg) "fixtures/computed-after-key.desc" (computedChecks False "g__0.\"id\"")
  cf <- (fixtureFailures pg) "fixtures/computed-first.desc" (computedChecks True "\"fold\", g__0.\"id\"")
  -- keyed restriction: a declared scan plans as a full read, the loader's keys as one probe each, and the same whole
  -- read undeclared is refused, naming the program, the relation and the fix
  sc <- (fixtureFailures pg) "fixtures/scan.desc" scanChecks
  su' <- (refusalFailuresWith pg) undeclaredScan "fixtures/scan.desc"
           ["`Shop.products` reads `Shop.Product` whole", "declare `Shop.Product` among the program's scans"]
  -- a declared scan no read of the program pays is dead configuration, refused naming the program and the relation
  sn <- (refusalFailuresWith pg) unusedScan "fixtures/scan.desc"
           ["`Shop.reviewsOfSkus` declares a scan of `Shop.Product` but reads no row of it whole", "delete the declaration"]
  -- a read's cardinality proved where it is planned (Analysis.Cardinality): a held row's key and an inclusion chain from
  -- it admit one row (heldClaim) and at least one (heldSome); a caller's keys, a held relation's key left unbound, and
  -- an atom no inclusion reaches are refused, each naming the half that fails
  -- an existence test over a let (a bound query's stated rows): the let's statement fence, read by the test once
  lt <- (fixtureFailures pg) "fixtures/let-tested.desc" letTestedChecks
  lt <- map (lt ++) ((fixtureFailures pg) "../lower/fixtures/let-fenced.desc" letFencedChecks)
  -- a head stating a test as a value: a keyed EXISTS per row in its select list, its own advised SubPlan, and an
  -- unkeyed mark retaining its own planned secondary index through the fixed point
  mk <- (fixtureFailures pg) "fixtures/marked.desc" markedChecks
  mk <- map (mk ++) ((fixtureFailures pg) "fixtures/mark-own-index.desc" markOwnIndexChecks)
  -- den's standing, due and expired reads: an unlimited ordered union sorts itself alone, a limited one orders each arm
  ds <- (fixtureFailures pg) "fixtures/den-standing.desc" denStandingChecks
  -- update programs testing derived relations by name (rules, nested tests, lists of values): each test read through its
  -- definition where it stands, keyed by the written row; no derived table, statement fence or scan
  dw <- (fixtureFailures pg) "../lower/fixtures/derived-write.desc" derivedWriteChecks
  -- a derived parent losing rows by inserts under its antijoin: the children of the scored docs probed from the
  -- call's rows by key, tested against both arms of the parent (lane R4-LEAVER)
  dw <- map (dw ++) ((fixtureFailures pg) "../lower/fixtures/derived-leavers.desc" derivedLeaversChecks)
  -- tests over an aggregation's value its conjuncts key (KeyedGroups): its groups read at those keys alone
  kg <- (fixtureFailures pg) "../lower/fixtures/keyed-groups.desc" keyedGroupChecks
  ku <- (refusedExactly pg) "fixtures/keyed-groups-unbound.desc" ["binds by only part of its group key"] []
  ko <- (refusedExactly pg) "fixtures/keyed-groups-outer.desc" ["an aggregation whose group keys the outer row binds"] []
  -- a program union whose arms mix a placed query and a relation, read directly or as a derived relation's rules
  pu <- (fixtureFailures pg) "fixtures/program-union.desc" programUnionChecks
  -- an existence test whose inner side is itself a tested query: a nested test, its let the let's fence
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/self-joined-test.desc" selfJoinedChecks)
  -- an aggregation over a bare antijoin chain whose inner side is itself an antijoin (qti-pie's pullRefusedCounts)
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/nested-antijoin-grouped.desc" nestedAntiChecks)
  -- the current counts: antijoin chains of bound queries over a walked table, then a base or bound antijoin (qti-pie's Checks)
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/current-counts.desc" currentCountsChecks)
  -- a probe that can only reject runs right after its walk, before a fan-out (the work over each scan's own size)
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/reject-probe-early.desc" rejectProbeChecks)
  -- an existence test of the left row's own row collapses only on a residual-free correlation over a whole key
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/own-row-partial-key.desc" (ownRowControlChecks "own-row-partial-key"))
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/own-row-residual.desc" (ownRowControlChecks "own-row-residual"))
  -- a write whose insert reads one pinned row three times, through its own atom and two bound queries (qti-pie's bnd2)
  lt <- map (lt ++) ((fixtureFailures pg) "fixtures/self-joined-pin.desc" selfJoinedPinChecks)
  -- qti-pie LA2's antijoins of a keyed base relation, a derived relation and a bound query under its writes (la2Checks)
  la <- traverse (\(f, rds, wrs) => (fixtureFailures pg) ("fixtures/" ++ f) (la2Checks f rds wrs))
          [ ("la2-ok.desc", ["closedSitting", "openVisit", "visitedNow"], ["move"])
          , ("la2-visit-only.desc", ["visitedNow"], ["move"])
          , ("la2-antijoin-derived.desc", ["closedSitting", "openVisit", "visitedNow"], ["move"])
          , ("la2-antijoin-bound.desc", ["closedSitting", "openVisit", "visitedNow"], ["move"])
          , ("la2-lmv-derived.desc", lmvReads, lmvWrites)
          , ("la2-lmv-bound.desc", lmvReads, lmvWrites) ]
  lt <- pure (lt ++ concat la)
  cd <- (refusedExactly pg) "fixtures/cardinality.desc"
          [ "`Cardinality.callerClaim` claims exactly one row but its parameters are the caller's"
          , "`Cardinality.rootOnly` claims exactly one row but its parameters do not bind the key of `Cardinality.CardInput`"
          , "`Cardinality.heldOther` claims exactly one row but no chain of inclusions from the row its call holds reaches `Cardinality.CardOther`"
          , "`Cardinality.heldOtherSome` claims at least one row but no chain of inclusions" ]
          ["`Cardinality.heldClaim`", "`Cardinality.heldSome`"]
  -- QTI's firstVisible arm: EntryOwner carries kind, so the owner's first k of a kind are one prefix seek of EntryOwner
  -- cut to k, every row read output, whether the read names EntryOwner alone or states the semijoin over Entry; and the
  -- semijoin that outputs a column the inclusion does not carry still reads Entry
  ok <- (fixtureFailures pg) "fixtures/owned-kind.desc"
          (\p => ownedKindChecks "firstOwnedOfKind" p ++ ownedKindChecks "firstVisible" p ++ sameStatementChecks p
                  ++ flaggedChecks p)
  -- the same reads with EntryOwner mutable (fixtures/owned-setwise.desc), so its inclusion in Entry is set-wise, checked
  -- at commit by probes of the parent, whose rows only arrive: QTI's LiveOwner_in_DocumentKey. It holds of every
  -- committed state, so a read call (a READ ONLY transaction) reads EntryOwner alone as before; a write's read-back
  -- after a call that wrote EntryOwner keeps the semijoin (the inclusion may not hold of the call's own rows until its
  -- commit), and one after a call that wrote only Note reads EntryOwner alone
  sw <- (fixtureFailures pg) "fixtures/owned-setwise.desc"
          (\p => ownedKindChecks "firstOwnedOfKind" p ++ ownedKindChecks "firstVisible" p ++ sameStatementChecks p
                  ++ flaggedChecks p ++ readBackChecks "claimThenFirstVisible" True p
                  ++ readBackChecks "noteThenFirstVisible" False p)
  -- a stored derived relation maintained by the writes that change it (lane B1)
  mt <- (maintainedFailures pg) "../lower/fixtures/stored-derived.desc" maintainedChecks
  -- QTI's LiveOwner (OwnerClaim ▷ OwnerReleased, keyed by identifier), which firstOwnedOfKind takes in order: stored
  lo <- (decisionFailures pg) "../lower/fixtures/owned-setwise.desc" [("LiveOwner", "stored")]
  -- a computed head (a digest of a column, QTI's valueDigest/ownerDigest) has a delta shape: VersionDigest, paged, is
  -- stored, as LiveEntry beside it is; LiveFacetSubject, paged over LiveEntry's table, is stored, kept by LiveEntry's
  -- maintenance's cascade
  ld <- (decisionFailures pg) "../lower/fixtures/live-entry.desc" [("LiveEntry", "stored"), ("VersionDigest", "stored"), ("LiveFacetSubject", "stored")]
  lc <- (maintainedFailures pg) "../lower/fixtures/live-entry.desc" cascadeChecks
  lp <- (fixtureFailures pg) "../lower/fixtures/owned-setwise.desc" (\_ => [])
  -- a stored relation over a seller-scoped base: its table holds every seller's rows, so a reader scoped to one seller
  -- (its read stating the claim) is refused the read, never served the whole table (Access.Views: storedRowsOf)
  sv <- (refusalFailures pg) "fixtures/stored-scoped.desc" ["reads `Shop.Listed`, which no policy of the role lets it read"]
  -- a stored relation over a derived one (Listed over Visible): its definition's reads are Visible's own (Product), whose
  -- every-row grant reaches every row of it, so it plans whole, its readers granted its table
  sd2 <- (decisionFailures pg) "fixtures/stored-over-derived.desc" [("Listed", "stored")]
  sd3 <- (fixtureFailures pg) "fixtures/stored-over-derived.desc" (\_ => [])
  -- a derived relation over an imported one (Listed over the imported Product, which a page would otherwise store):
  -- another installation writes its rows, so it is decided computed and read through its definition, its clerk's
  -- policy on Listed admitted by the import's barrier view (its plan over the import's publisher is the CLI's,
  -- test/pg/cli/import-derived.test.ts: this harness plans no installation's imports)
  si <- (decisionFailures pg) "fixtures/stored-over-import.desc" [("Listed", "computed: reads the import Product")]
  -- claim-bound puts under a scope (qti-pie's learner puts keyed by `child`): a learner's own (child its session's
  -- subject) and a grader's through ClerkAccount (child its clerk's person) plan, each proved by its key's pins, the
  -- grader's through the mapping (Access.Terms pinVia); a program taking the learner as a parameter is refused there
  sd <- (fixtureFailures pg) "fixtures/scoped-direct.desc" (writtenChecks ["presence", "submit"])
  sm <- (fixtureFailures pg) "fixtures/scoped-mapped.desc" (writtenChecks ["grade"])
  sp <- (refusalFailures pg) "fixtures/scoped-param.desc" ["takes the parameter", "MappedParam.LearnerId"]
  pop <- postOptPrivilegeChecks pg
  -- an update by key whose rows a bound query reads from a relation its principal's view bounds (a constant
  -- predicate's publicWriter, a roster's member): the post-Opt verification reads the change's rows as the admission
  -- did, without the key order its plan adds, so the write plans and the two proofs agree
  bu <- (fixtureFailures pg) "fixtures/bound-update.desc" (writtenChecks ["updatePublicNote", "updateDoc"])
  -- a nested child that groups the rows of a relation its principal's claim bounds (myDrafts' kinds, a count for each
  -- kind): the planner orders it by its grouping attributes, its result key, which decides every row of a parent; the
  -- post-Opt verification reads the child as the admission did, without that order, so the read plans and the two
  -- proofs agree. The same child ordered by one column its author states is still refused where it was, by the
  -- admission (claim-ordered-child: kinds by kind alone, which ties two drafts of a kind)
  cgc <- (fixtureFailures pg) "fixtures/claim-grouped-child.desc" (readChecks ["myDrafts"])
  coc <- (refusalFailures pg) "fixtures/claim-ordered-child.desc" ["an order that does not decide every row"]
  let pl = putLockChecks pg
  let uc = updateChildInclusionChecks pg
  let duo = distinctUnifiedOrderChecks pg
  let dci = distinctComputedPkInsertChecks pg
  let mil = multiInsertAndLockProbeChecks pg
  pure (pop ++ bu ++ cgc ++ coc ++ mil ++ pl ++ uc ++ duo ++ dci ++ anr ++ cf0 ++ cf1 ++ cf2 ++ mt ++ lo ++ ld ++ lc ++ lp ++ sv ++ sd2 ++ sd3 ++ si ++ sw ++ lt ++ mk ++ ds ++ dw ++ kg ++ ku ++ ko ++ pu ++ sd ++ sm ++ sp ++ ok ++ cd ++ dr1 ++ dr2 ++ dr3 ++ rg ++ a ++ b ++ c ++ d ++ e ++ g ++ h ++ i ++ j ++ k ++ l ++ m ++ n ++ x ++ y ++ o ++ p ++ q ++ dr ++ du ++ dv ++ dg ++ rl ++ rq ++ xr ++ xp ++ rgd ++ dh ++ co ++ su ++ z ++ zk ++ nq ++ rgc ++ oe ++ om ++ zp ++ zd ++ zq ++ zr ++ zs ++ mx ++ ca ++ cf ++ dor ++ sc ++ su' ++ sn ++ ow)
