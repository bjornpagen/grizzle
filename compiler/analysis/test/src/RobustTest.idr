||| Lane C-LOCKS: cases of the robustness proof and the lock plan, with negative controls.
|||
||| Each case is a hand-checked catalogue: whether it is robust without locks, which locks the minimal plan takes,
||| that no read program ever takes a lock, and that dropping any one lock of a plan fails `checkPlan` (the
||| negative control of architecture section 2.14).
module RobustTest

import Data.List
import System
import Data.Bits
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Confluence
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Cycles
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Analysis.LockPlanJson

%default total

-- Catalogue builders --------------------------------------------------------------------------------------

sch : SchemaName
sch = MkSchemaName "t"

rel : String -> RelRef
rel n = MkRelRef (MkQualName sch n)

grp : String -> QualName
grp n = MkQualName sch n

acc : String -> AccessOp -> Access
acc r op = MkAccess (rel r) op [] ProgramAccess

||| The access binds lock group `g` at parameter `p`.
inGroup : String -> String -> Access -> Access
inGroup g p a = { binds $= (MkGroupBinding (Declared (grp g)) (MkNonEmpty (KeyParam p) []) ::) } a

checkRead : String -> CheckRead -> Access -> Access
checkRead c r a = { origin := CheckAccess (MkConstraintRef c) r } a

stmt : Access -> List Access -> Statement
stmt a as = MkStatement (MkNonEmpty a as)

writer : String -> Statement -> List Statement -> ProgramFacts
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody [] (MkNonEmpty s ss))

reader : String -> ReadAccess -> List ReadAccess -> ProgramFacts
reader n r rs = MkProgramFacts (MkDeclPath DeclQuery (MkQualName sch n)) (SnapshotRead (MkNonEmpty r rs))

v : Attrs
v = attrs [1]

key : Attrs
key = attrs [0]

-- Assertions ----------------------------------------------------------------------------------------------

record Outcome where
  constructor MkOutcome
  name : String
  ok : Bool
  detail : String

groupName : GroupId -> String
groupName (Declared q) = q.name
groupName (ConstraintKey c) = c.constraintId

showTarget : LockTarget -> String
showTarget (GroupAt g (MkNonEmpty k ks)) = "group " ++ groupName g ++ "[" ++ show (length (k :: ks)) ++ "]"
showTarget (RelationLock r) = "relation " ++ r.relName.name

showMode : LockMode -> String
showMode SharedLock = "shared"
showMode ExclusiveLock = "exclusive"

showHeld : (Nat, Held) -> String
showHeld (p, x) = "p" ++ show p ++ ":" ++ showTarget x.target ++ "/" ++ showMode x.heldMode

showLocks : List (Nat, Held) -> String
showLocks [] = "no locks"
showLocks hs = concat (intersperse ", " (map showHeld hs))

holdsOk : PlanCheck cat plan -> Bool
holdsOk (PlanHolds _ _) = True
holdsOk _ = False

checkName : PlanCheck cat plan -> String
checkName (PlanHolds _ _) = "holds"
checkName (NotRobust _) = "not robust"
checkName (RowOrderBroken _ _) = "row order broken"
checkName (Malformed f) = "malformed: " ++ planFaultText f

||| The plan holds, and every single dropped lock is caught.
negativeControls : (cat : Catalogue) -> RobustPlan cat -> List String
negativeControls cat rp =
  [ showHeld (p, x) | (p, x) <- planLocksHeld rp.plan, holdsOk (checkPlan cat (dropLock rp.plan p x)) ]

sameLocks : List (Nat, String) -> List (Nat, Held) -> Bool
sameLocks want got =
  andB (length want == length got)
    (all (\(p, t) => any (\(q, x) => andB (p == q) (showTarget x.target == t)) got) want)

planned : (cat : Catalogue) -> (RobustPlan cat -> List Outcome) -> String -> List Outcome
planned cat k name = case planLocks cat of
  Done rp => k rp
  Refused _ => [MkOutcome (name ++ ": planned") False "refused"]
  Internal (MkIce m) => [MkOutcome (name ++ ": planned") False m]

expectPlan : String -> Catalogue -> List (Nat, String) -> List Outcome
expectPlan name cat want = planned cat k name
  where
    k : RobustPlan cat -> List Outcome
    k rp =
      let got = planLocksHeld rp.plan
          check = checkPlan cat rp.plan
          coarse = checkPlan cat (coarsePlan cat)
          uncaught = negativeControls cat rp
       in [ MkOutcome (name ++ ": plan checks") (holdsOk check) (checkName check)
          , MkOutcome (name ++ ": coarse plan checks") (holdsOk coarse) (checkName coarse)
          , MkOutcome (name ++ ": locks") (sameLocks want got) (showLocks got)
          , MkOutcome (name ++ ": every dropped lock caught") (isNil uncaught) (concat (intersperse ", " uncaught))
          ]

||| The plan with every lock dropped is refused (the catalogue is not robust unlocked).
expectUnlockedRefused : String -> Catalogue -> List Outcome
expectUnlockedRefused name cat = planned cat k name
  where
    k : RobustPlan cat -> List Outcome
    k rp =
      let bare = foldl (\pl, (p, x) => dropLock pl p x) rp.plan (planLocksHeld rp.plan)
          check = checkPlan cat bare
       in [MkOutcome (name ++ ": unlocked catalogue refused") (not (holdsOk check)) (checkName check)]

expectNoReaderLock : String -> Catalogue -> List Nat -> List Outcome
expectNoReaderLock name cat readers = planned cat k name
  where
    k : RobustPlan cat -> List Outcome
    k rp =
      let got = planLocksHeld rp.plan
       in [MkOutcome (name ++ ": readers take no lock") (not (any (\(p, _) => elem p readers) got)) (showLocks got)]

expectEnforcement : String -> Catalogue -> String -> String -> List Outcome
expectEnforcement name cat c want =
  let co = decideCoordination cat
      got = case enforcementOf co (MkConstraintRef c) of
        Found (NativePgLocked _) => "native"
        Found IConfluent => "confluent"
        Found (RowLockEPQ _ _) => "row lock"
        Found (LockGroupBarrier _) => "barrier"
        Missing => "missing"
   in [MkOutcome (name ++ ": " ++ c ++ " is " ++ want) (got == want) got]

||| The mode a RowLockEPQ constraint's probe takes.
expectProbe : String -> Catalogue -> String -> String -> List Outcome
expectProbe name cat c want =
  let got = case enforcementOf (decideCoordination cat) (MkConstraintRef c) of
        Found (RowLockEPQ ForKeyShare _) => "for key share"
        Found (RowLockEPQ ForShare _) => "for share"
        _ => "no row lock"
   in [MkOutcome (name ++ ": " ++ c ++ "'s probe is " ++ want) (got == want) got]

||| A recorded plan that is not its catalogue's is refused before anything is proved of it.
expectMalformed : String -> Catalogue -> LockPlan -> List Outcome
expectMalformed name cat plan =
  let got = checkPlan cat plan
      ok = case got of { Malformed _ => True; _ => False }
   in [MkOutcome (name ++ ": refused as malformed") ok (checkName got)]

-- Cases ---------------------------------------------------------------------------------------------------

||| A counter: `UPDATE acct SET v = v + $2 WHERE key = $1`. Its read is under its own row lock (EvalPlanQual):
||| no counterflow edge, robust with no lock.
counter : Catalogue
counter = MkCatalogue [writer "deposit" (stmt (acc "acct" (KeyUpd OneRow NonKeyColumns v v)) []) []] []

||| Write skew: go off call if another doctor of the shift stays on call (a predicate read of the shift's rows,
||| then an update of one's own row). Two calls each see the other on call: not robust; the shift's lock group
||| serializes them.
writeSkew : Catalogue
writeSkew = MkCatalogue
  [ writer "offCall"
      (stmt (inGroup "shift" "shift" (acc "oncall" (PredSel v v))) [])
      [stmt (inGroup "shift" "shift" (acc "oncall" (KeyUpd OneRow NonKeyColumns noAttrs v))) []]
  , reader "onCallList" (MkReadAccess (rel "oncall") (PredRead v v)) []
  ] []

||| The same write skew with no lock group: the relation's own lock.
writeSkewNoGroup : Catalogue
writeSkewNoGroup = MkCatalogue
  [ writer "offCall" (stmt (acc "oncall" (PredSel v v)) [])
      [stmt (acc "oncall" (KeyUpd OneRow NonKeyColumns noAttrs v)) []]
  ] []

||| An inclusion dependency child -> parent checked set-wise, with a program deleting parents: a row lock on the
||| probed parent (`FOR KEY SHARE`) serializes the pair; no advisory lock.
inclusion : Catalogue
inclusion = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel key))) []]
  , writer "dropParent" (stmt (acc "parent" (KeyDel OneRow)) [])
      [stmt (checkRead "fk" ViolationRead (acc "child" (PredSel key noAttrs))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| The inclusion dependency into open parents (the parent atom reads its status too), with a program closing a
||| parent by an update of no key column. FOR KEY SHARE would let that update through (FOR NO KEY UPDATE), so the
||| probe takes FOR SHARE.
inclusionOpen : Catalogue
inclusionOpen = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel (attrs [0, 1])))) []]
  , writer "closeParent" (stmt (acc "parent" (KeyUpd OneRow NonKeyColumns noAttrs v)) [])
      [stmt (checkRead "fk" ViolationRead (acc "child" (PredSel key noAttrs))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) (attrs [0, 1])])
              (KeyedInclusion 0 1))]

||| An invariant-confluent constraint's check read still orders schedules: P1 inserts a parent then sets a flag;
||| P2 reads the flag, then inserts a child whose check reads the parent. P2 -rw(flag)-> P1 -wr(parent)-> P2 is not
||| serializable under READ COMMITTED although no interleaving breaks the constraint, so the plan takes locks.
confluentReadOrders : Catalogue
confluentReadOrders = MkCatalogue
  [ writer "addParent" (stmt (acc "parent" (Ins OneRow KeySlotOnly)) [])
      [stmt (acc "flag" (KeyUpd OneRow NonKeyColumns noAttrs v)) []]
  , writer "addChild" (stmt (acc "flag" (KeySel v)) [])
      [stmt (acc "child" (Ins OneRow KeySlotOnly)) [], stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel key))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| RB-11-2 (reproduced on stock PostgreSQL 19, RESEARCH-B its PostgreSQL 19 probes, section 4): a joined update
||| `UPDATE a SET v = a.v + b.w FROM b WHERE a.id = b.id AND b.flag` that waits on its target row re-reads `a` after
||| the wait but keeps `b` at the statement's snapshot. Against a call that updates `a` and then `b`, it applies a
||| stale `b`: the joined read's counterflow edge out and the waited-for write's edge in meet at one writing statement,
||| a dangerous pair the summary graph must flag, and a lock must serialize the two.
joinedUpdate : Catalogue
joinedUpdate = MkCatalogue
  [ writer "moveBoth" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns noAttrs v)) [])
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (attrs [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (attrs [1, 2]))]) []
  ] []

||| qti-pie's per-kind live total (C-DELTA's stored count): a writer adds to one partial row of its kind's counter,
||| keyed by (kind, shard) under the shard's lock group; the total read sums the kind's partial rows in one statement
||| at one snapshot. The read takes no lock (a single-snapshot read never does: every cycle through it holds a
||| writers' counterflow edge, which the writers' locks break), so no total read queues behind a writer.
countTotal : Catalogue
countTotal = MkCatalogue
  [ writer "addItem" (stmt (acc "item" (Ins OneRow KeySlotOnly)) [])
      [stmt (inGroup "kindShard" "shard" (acc "kindCount" (KeyUpd OneRow NonKeyColumns v v))) []]
  , reader "kindTotal" (MkReadAccess (rel "kindCount") (PredRead key v)) []
  ] []

||| C-DELTA's stored join j = p join q on f, maintained in each writer's call: one call inserts p and reads q's rows
||| at f to add j's rows, the other inserts q and reads p's. Each maintenance read misses the other's uncommitted
||| row, so the joined row is never stored: a dangerous cycle, which the plan breaks by serializing the two on the
||| join value's lock group.
storedJoin : Catalogue
storedJoin = MkCatalogue
  [ writer "addP" (stmt (inGroup "joinF" "f" (acc "p" (Ins OneRow KeySlotOnly))) [])
      [stmt (inGroup "joinF" "f" (acc "q" (PredSel v v))) [acc "j" (Ins OneRow KeySlotOnly)]]
  , writer "addQ" (stmt (inGroup "joinF" "f" (acc "q" (Ins OneRow KeySlotOnly))) [])
      [stmt (inGroup "joinF" "f" (acc "p" (PredSel v v))) [acc "j" (Ins OneRow KeySlotOnly)]]
  ] []

||| CLOCK's stamped instants: `i_G` upserts G's head row h at each stamped key, in ascending key order within one
||| call, each head row locked (FOR UPDATE on the conflict path) to commit. A write stamping once per call needs no
||| lock (every caller takes heads in one key order); a write stamping in two statements does (its two calls' head
||| rows interleave with another's), and the plan serializes it on G at the stamped keys.
stamp : Access
stamp = inGroup "g" "k" (acc "h" (KeyUpd KeyOrder NonKeyColumns v v))

stampHead : Access
stampHead = inGroup "g" "k" (acc "h" (Ins KeyOrder KeySlotOnly))

stampOnce : Catalogue
stampOnce = MkCatalogue
  [ writer "addA" (stmt (acc "a" (Ins KeyOrder KeySlotOnly)) []) [stmt stampHead [stamp]]
  , writer "addB" (stmt (acc "b" (Ins KeyOrder KeySlotOnly)) []) [stmt stampHead [stamp]]
  ] []

stampTwice : Catalogue
stampTwice = MkCatalogue
  [ writer "addAB" (stmt (acc "a" (Ins KeyOrder KeySlotOnly)) [])
      [stmt stampHead [stamp], stmt (acc "b" (Ins KeyOrder KeySlotOnly)) [], stmt stampHead [stamp]]
  , writer "addBA" (stmt (acc "b" (Ins KeyOrder KeySlotOnly)) [])
      [stmt stampHead [stamp], stmt (acc "a" (Ins KeyOrder KeySlotOnly)) [], stmt stampHead [stamp]]
  ] []

||| The same inclusion dependency with no program deleting parents: invariant-confluent, no coordination.
inclusionInsertOnly : Catalogue
inclusionInsertOnly = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel key))) []]
  , writer "addParent" (stmt (acc "parent" (Ins OneRow KeySlotOnly)) []) []
  ]
  [MkConstraintFacts (MkConstraintRef "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| A capacity: at most k enrolments per course, checked by counting the course's rows after the insert. Two
||| calls can each count k - 1: a lock group barrier, the course's lock.
capacity : Catalogue
capacity = MkCatalogue
  [ writer "enrol" (stmt (inGroup "course" "course" (acc "enrolment" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "cap" ViolationRead (inGroup "course" "course" (acc "enrolment" (PredSel key noAttrs)))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "cap")
     (SetWise (MkNonEmpty (MkAtom (rel "enrolment") AggregateGrows key) []) Denial)]

||| A transfer updates two accounts, `from` then `to`. Robust (key updates only), but two transfers in opposite
||| directions can deadlock: the bank's lock group at both keys orders them.
transfer : Catalogue
transfer = MkCatalogue
  [ writer "transfer"
      (stmt (inGroupAt "from" (acc "acct" (KeyUpd OneRow NonKeyColumns v v))) [])
      [stmt (inGroupAt "to" (acc "acct" (KeyUpd OneRow NonKeyColumns v v))) []]
  ] []
  where
    inGroupAt : String -> Access -> Access
    inGroupAt p = inGroup "bank" p

||| A read-only anomaly shape: a writer reads `a` and writes `b`, another writes `a`, a reader reads both. The
||| writers' counterflow edge is locked; the reader never is.
readOnlyAnomaly : Catalogue
readOnlyAnomaly = MkCatalogue
  [ writer "w1" (stmt (acc "a" (KeySel v)) []) [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs v)) []]
  , writer "w2" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns noAttrs v)) []) []
  , reader "r" (MkReadAccess (rel "a") (KeyRead v)) [MkReadAccess (rel "b") (KeyRead v)]
  ] []

||| The constraint's key binds the access at parameter `p` (a lock per key value).
atKeyOf : String -> String -> Access -> Access
atKeyOf c p a = { binds $= (MkGroupBinding (ConstraintKey (MkConstraintRef c)) (MkNonEmpty (KeyParam p) []) ::) } a

fact : Attrs
fact = attrs [0]

||| metis U17: a key over a derived relation whose two arms lie in two declared groups (FactIdentity = a learner's
||| facts in union with a stream's tail placements, key(fact)). Each insert probes the other arm at its fact; two
||| calls inserting one fact on both sides would each miss the other. The constraint's own key lock, one per fact
||| value, serializes them: no whole-relation lock, no other group's lock.
factIdentity : Catalogue
factIdentity = MkCatalogue
  [ writer "addLearnerFact"
      (stmt (inGroup "learner" "learner" (atKeyOf "factIdentity" "fact" (acc "learnerFact" (Ins OneRow KeySlotOnly)))) [])
      [stmt (checkRead "factIdentity" ViolationRead
               (atKeyOf "factIdentity" "fact" (acc "tailPlacement" (PredSel fact noAttrs)))) []]
  , writer "addTailPlacement"
      (stmt (inGroup "stream" "stream" (atKeyOf "factIdentity" "fact" (acc "tailPlacement" (Ins OneRow KeySlotOnly)))) [])
      [stmt (checkRead "factIdentity" ViolationRead
               (atKeyOf "factIdentity" "fact" (acc "learnerFact" (PredSel fact noAttrs)))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "factIdentity")
     (SetWise (MkNonEmpty (MkAtom (rel "learnerFact") PositiveAtom fact) [MkAtom (rel "tailPlacement") PositiveAtom fact])
              Denial)]

||| A negative atom several rows answer: a student stays enrolled only while some guardian row covers them; two
||| calls each removing one of the last two guardians see the other's still there. The guardians' deletes form a
||| cross term on their own atom: a barrier, the student's lock.
lastGuardian : Catalogue
lastGuardian = MkCatalogue
  [ writer "removeGuardian" (stmt (inGroup "student" "student" (acc "guardian" (KeyDel OneRow))) [])
      [stmt (checkRead "covered" ViolationRead (inGroup "student" "student" (acc "guardian" (PredSel key noAttrs)))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "covered")
     (SetWise (MkNonEmpty (MkAtom (rel "enrolment") PositiveAtom key) [MkAtom (rel "guardian") (NegativeAtom ManyMatches) key])
              Denial)]

||| Two batch inserts into a relation with a secondary unique key, each in its own lock group: their key order
||| is not the secondary index's, so two calls can wait on each other's secondary keys. Only the relation's lock
||| orders them (the groups' locks do not: the waits are on key values across groups).
secondaryUnique : Catalogue
secondaryUnique = MkCatalogue
  [ writer "importUsers" (stmt (inGroup "org" "org" (acc "user" (Ins KeyOrder WithSecondaryUnique))) []) [] ]
  []

||| A child insert's foreign key check (`FOR KEY SHARE` on the parent, PostgreSQL's own) is out of the summary
||| graph but its row lock counts: against a program deleting the parent then the children in the other order,
||| the row order cycles until one relation is serialized.
nativeForeignKey : Catalogue
nativeForeignKey = MkCatalogue
  [ writer "addChild"
      (stmt (acc "child" (Ins OneRow KeySlotOnly))
            [checkRead "fk" ParentProbe (acc "parent" (KeyLock OneRow ForKeyShare key))]) []
  , writer "dropFamily" (stmt (acc "parent" (KeyDel OneRow)) []) [stmt (acc "child" (PredDel OneRow key)) []]
  ]
  [MkConstraintFacts (MkConstraintRef "fk") NativeInclusion]

upd : String -> String -> Access
upd r k = inGroup "g" k (acc r (KeyUpd OneRow NonKeyColumns v v))

||| Two generations: the installed one updates R1 then R2 in one program and R2 then R1 in another, so its plan
||| serializes them by group g; a new generation keeps only the second program, which alone needs no lock. Run
||| beside the installed first program, it deadlocks: `checkAcross` refuses. The new generation equal to the old
||| runs together.
oldGeneration : Catalogue
oldGeneration = MkCatalogue
  [ writer "f" (stmt (upd "r1" "k") []) [stmt (upd "r2" "k") []]
  , writer "g" (stmt (upd "r2" "k") []) [stmt (upd "r1" "k") []]
  ] []

newGeneration : Catalogue
newGeneration = MkCatalogue [writer "g" (stmt (upd "r2" "k") []) [stmt (upd "r1" "k") []]] []

acrossName : AcrossCheck -> String
acrossName RunsTogether = "runs together"
acrossName (Conflicts (MkNonEmpty r _)) = renderConflict r

expectAcross : String -> Catalogue -> Catalogue -> Bool -> List Outcome
expectAcross name old new together = case (planLocks old, planLocks new) of
  (Done op, Done np) =>
    let got = checkAcross old op.plan np
        ok = case got of { RunsTogether => together; Conflicts _ => not together }
     in [MkOutcome (name ++ ": across generations") ok (acrossName got)]
  _ => [MkOutcome (name ++ ": across generations") False "not planned"]

||| U17 with a key a read finds: the writer reads its fact from an incoming row first, then inserts and probes.
||| The constraint's key lock is taken right after that read (the lock point), still one lock per fact value.
factIdentityFromRead : Catalogue
factIdentityFromRead = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch "addLearnerFact"))
      (WriteBody [MkSplitRead 0 (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []]))
  , writer "addTailPlacement"
      (stmt (atKeyOf "factIdentity" "fact" (acc "tailPlacement" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "factIdentity" ViolationRead (atKeyOf "factIdentity" "fact" (acc "learnerFact" (PredSel fact noAttrs)))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "factIdentity")
     (SetWise (MkNonEmpty (MkAtom (rel "learnerFact") PositiveAtom fact) [MkAtom (rel "tailPlacement") PositiveAtom fact])
              Denial)]
  where
    fromRead : Access -> Access
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (MkConstraintRef "factIdentity")) (MkNonEmpty (KeyFromRead 0 "fact") []) ::) } a

||| The read-keyed writer's split read is Change 0 and its lock point is one statement in.
splitReadsCase : List Outcome
splitReadsCase = case planLocks factIdentityFromRead of
  Done rp => case programIx rp (MkDeclPath DeclUpdateProgram (MkQualName sch "addLearnerFact")) of
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [0]) (lockPointOf rp ix == 1))
                    (show (splitReadsOf rp ix) ++ " at " ++ show (lockPointOf rp ix)) ]
    Missing => [MkOutcome "split reads: named Changes and lock point" False "no program"]
  _ => [MkOutcome "split reads: named Changes and lock point" False "not planned"]

constKeyed : Catalogue
constKeyed = MkCatalogue
  [writer "touch" (stmt ({ binds := [MkGroupBinding (Declared (grp "tenant")) (MkNonEmpty (KeyConst TyInt8 "1") [])] }
                          (acc "acct" (KeyUpd OneRow NonKeyColumns v v))) []) []] []

||| The snapshot codecs read back what they write.
codecRoundTrips : List Outcome
codecRoundTrips =
  [ MkOutcome "codec: catalogue round trip" (sameText (mapLookup catalogueJson (catalogueFromJson (catalogueJson factIdentityFromRead)))
                                                       (printJson (catalogueJson factIdentityFromRead))) ""
  , MkOutcome "codec: typed constant key round trip"
      (sameText (mapLookup catalogueJson (catalogueFromJson (catalogueJson constKeyed))) (printJson (catalogueJson constKeyed))) ""
  , case planLocks transfer of
      Done rp => MkOutcome "codec: lock plan round trip"
                   (sameText (mapLookup lockPlanJson (lockPlanFromJson (lockPlanJson rp.plan))) (printJson (lockPlanJson rp.plan))) ""
      _ => MkOutcome "codec: lock plan round trip" False "not planned" ]
  where
    sameText : Lookup Json -> String -> Bool
    sameText (Found j) t = printJson j == t
    sameText Missing _ = False

cases : List Outcome
cases =
  expectPlan "counter" counter []
  ++ expectPlan "write skew" writeSkew [(0, "group shift[1]")]
  ++ expectUnlockedRefused "write skew" writeSkew
  ++ expectNoReaderLock "write skew" writeSkew [1]
  ++ expectPlan "write skew, no group" writeSkewNoGroup [(0, "relation oncall")]
  ++ expectEnforcement "inclusion" inclusion "fk" "row lock"
  ++ expectPlan "inclusion" inclusion []
  ++ expectMalformed "a point past the programs" counter (recordedPlan noHoldings (insertMap 5 1 emptyMap))
  ++ expectMalformed "a late point without split reads" counter (recordedPlan noHoldings (insertMap 0 1 emptyMap))
  ++ expectMalformed "a snapshot read holding a lock" writeSkew
       (recordedPlan (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "oncall")) SharedLock] emptyMap)) emptyMap)
  ++ expectUnlockedRefused "joined update keeps its joined row at its snapshot" joinedUpdate
  ++ expectNoReaderLock "a kind's total read" countTotal [1]
  ++ expectPlan "an instant stamped once per write" stampOnce []
  ++ expectPlan "an instant stamped twice per write" stampTwice [(0, "group g[1]"), (1, "group g[1]")]
  ++ expectUnlockedRefused "an instant stamped twice per write" stampTwice
  ++ expectUnlockedRefused "a stored join's two maintaining writers" storedJoin
  ++ expectPlan "a stored join's two maintaining writers" storedJoin
       [(0, "group joinF[1]"), (1, "group joinF[1]")]
  ++ expectMalformed "a kind's total read given a shared lock on its counter" countTotal
       (recordedPlan (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "kindCount")) SharedLock] emptyMap)) emptyMap)
  ++ expectProbe "inclusion" inclusion "fk" "for key share"
  ++ expectProbe "inclusion into open parents" inclusionOpen "fk" "for share"
  ++ expectEnforcement "confluent read orders" confluentReadOrders "fk" "confluent"
  ++ expectUnlockedRefused "confluent read orders" confluentReadOrders
  ++ expectEnforcement "inclusion, insert only" inclusionInsertOnly "fk" "confluent"
  ++ expectPlan "inclusion, insert only" inclusionInsertOnly []
  ++ expectEnforcement "capacity" capacity "cap" "barrier"
  ++ expectPlan "capacity" capacity [(0, "group course[1]")]
  ++ expectUnlockedRefused "capacity" capacity
  ++ expectPlan "transfer" transfer [(0, "group bank[1]"), (0, "group bank[1]")]
  ++ expectUnlockedRefused "transfer" transfer
  ++ expectNoReaderLock "read-only anomaly" readOnlyAnomaly [2]
  ++ expectEnforcement "fact identity" factIdentity "factIdentity" "barrier"
  ++ expectPlan "fact identity" factIdentity [(0, "group factIdentity[1]"), (1, "group factIdentity[1]")]
  ++ expectUnlockedRefused "fact identity" factIdentity
  ++ expectEnforcement "last guardian" lastGuardian "covered" "barrier"
  ++ expectPlan "last guardian" lastGuardian [(0, "group student[1]")]
  ++ expectUnlockedRefused "last guardian" lastGuardian
  ++ expectPlan "secondary unique" secondaryUnique [(0, "relation user")]
  ++ expectUnlockedRefused "secondary unique" secondaryUnique
  ++ expectUnlockedRefused "native foreign key" nativeForeignKey
  ++ expectPlan "fact identity from a read" factIdentityFromRead [(0, "group factIdentity[1]"), (1, "group factIdentity[1]")]
  ++ expectUnlockedRefused "fact identity from a read" factIdentityFromRead
  ++ splitReadsCase
  ++ codecRoundTrips
  ++ expectPlan "old generation" oldGeneration [(0, "group g[1]"), (1, "group g[1]")]
  ++ expectAcross "dropped lock group" oldGeneration newGeneration False
  ++ expectAcross "same generation" oldGeneration oldGeneration True

-- The planner's budget ----------------------------------------------------------------------------------------

bsch : SchemaName
bsch = MkSchemaName "b"

||| A synthetic catalogue of metis's size: `writers` write functions of up to eight statements over 60 relations
||| (a third outside any lock group), half as many two-relation reads; a deterministic LCG draws the accesses.
lcg : Bits64 -> Bits64
lcg x = x * 6364136223846793005 + 1442695040888963407

pick : Bits64 -> Nat -> Nat
pick s n = if n == 0 then 0 else cast ((shiftR s 33) `mod` cast n)

benchRel : Nat -> RelRef
benchRel i = MkRelRef (MkQualName bsch ("r" ++ show i))

accessOf : Bits64 -> Nat -> Access
accessOf s rels =
  let r = pick s rels
      kind = pick (lcg s) 6
      a1 = attrs [cast (pick (lcg (lcg s)) 4)]
      op = case kind of
             0 => KeySel a1
             1 => PredSel (attrs [0]) a1
             2 => Ins OneRow KeySlotOnly
             3 => KeyUpd OneRow NonKeyColumns a1 a1
             4 => KeyDel OneRow
             _ => PredSel a1 a1
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkNonEmpty (KeyParam "org") [])
   in MkAccess (benchRel r) op (if modNatNZ r 3 SIsNonZero == 0 then [] else [grp]) ProgramAccess

accesses : Nat -> Bits64 -> Nat -> (Bits64, List Access)
accesses Z s _ = (s, [])
accesses (S k) s rels = let (s', rest) = accesses k (lcg s) rels in (s', accessOf s rels :: rest)

writerOf : Nat -> Bits64 -> Nat -> Nat -> (Bits64, ProgramFacts)
writerOf i s rels n =
  let (s1, as) = accesses n s rels
      stmts = map (\a => MkStatement (MkNonEmpty a [])) as
      body = case stmts of
               [] => WriteBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])
               (x :: xs) => WriteBody [] (MkNonEmpty x xs)
   in (s1, MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName bsch ("w" ++ show i))) body)

readerOf : Nat -> Bits64 -> Nat -> ProgramFacts
readerOf i s rels =
  MkProgramFacts (MkDeclPath DeclQuery (MkQualName bsch ("q" ++ show i)))
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (attrs [0]) (attrs [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (attrs [1]))]))

catalogueOfSize : Nat -> Nat -> Nat -> Nat -> Catalogue
catalogueOfSize writers readers rels stmts =
  MkCatalogue (ws writers 7 ++ rs readers 11) []
  where
    ws : Nat -> Bits64 -> List ProgramFacts
    ws Z _ = []
    ws (S k) s = let (s', p) = writerOf k s rels (S (pick s stmts)) in p :: ws k (lcg s')
    rs : Nat -> Bits64 -> List ProgramFacts
    rs Z _ = []
    rs (S k) s = readerOf k s rels :: rs k (lcg (lcg s))

||| One hot relation: `n` write functions of two shapes (a predicate read then a key update of one lock group's
||| rows, and a key update alone) and `n` reads of it. Its accesses double with `n`; its classes do not.
hotRelation : Nat -> Catalogue
hotRelation n = MkCatalogue (ws n ++ rs n) []
  where
    ws : Nat -> List ProgramFacts
    ws Z = []
    ws (S k) =
      (if modNatNZ k 2 SIsNonZero == 0
         then writer ("w" ++ show k) (stmt (inGroup "shift" "shift" (acc "hot" (PredSel v v))) [])
                [stmt (inGroup "shift" "shift" (acc "hot" (KeyUpd OneRow NonKeyColumns noAttrs v))) []]
         else writer ("w" ++ show k) (stmt (inGroup "shift" "shift" (acc "hot" (KeyUpd OneRow NonKeyColumns v v))) []) [])
      :: ws k
    rs : Nat -> List ProgramFacts
    rs Z = []
    rs (S k) = reader ("r" ++ show k) (MkReadAccess (rel "hot") (PredRead v v)) [] :: rs k

||| The planner's budget, in the terms of its cost bound (`PlanWork`: full passes over the summary graph and local
||| edges), deterministic and independent of the machine's load. @limitKind AlgorithmBound: each need costs at most
||| three full passes and its local edges at most the accesses (`prune`), the search's rounds are at most the links
||| and relations (`breakCycles`, `orderRows`), and a plan check runs once per round of lock points (at most the
||| programs and one). @limitKind ScalingRatio: one relation's accesses doubled at a fixed set of shapes (classes and
||| needs fixed) at most doubles the work (the graph is the accesses plus the classes' links).
budget : IO (List Outcome)
budget = do
  let small = planWork (catalogueOfSize 150 75 60 8)
  let large = planWork (catalogueOfSize 300 150 60 8)
  let hs = planWork (hotRelation 400)
  let hl = planWork (hotRelation 800)
  pure ([ withinBound "150 write functions" 225 small, withinBound "300 write functions" 450 large
        , MkOutcome "budget: doubling one relation's accesses at most doubles the work"
            (graphWork hl <= 2 * graphWork hs) (show (graphWork hl) ++ " vs " ++ show (graphWork hs))
        ])
  where
    withinBound : String -> Nat -> PlanWork -> Outcome
    withinBound what programs w =
      let ok = all id [ w.prunePasses <= 3 * w.needs, w.localEdges <= w.needs * w.graphSize
                      , w.checks <= S programs, w.searchPasses <= w.graphSize + 3 ]
       in MkOutcome ("budget: " ++ what ++ " plan within the planner's pass bound") ok
            (show w.needs ++ " needs, " ++ show w.searchPasses ++ " + " ++ show w.prunePasses ++ " + " ++ show w.checks
              ++ " passes over " ++ show w.graphSize ++ ", " ++ show w.localEdges ++ " local edges")

report : Outcome -> String
report o = (if o.ok then "ok   " else "FAIL ") ++ o.name ++ (if o.ok then measured else "  -- got: " ++ o.detail)
  where
    -- a budget prints what it measured, met or not
    measured : String
    measured = if isPrefixOf (unpack "budget") (unpack o.name) then "  -- " ++ o.detail else ""

main : IO ()
main = do
  bs <- budget
  let all = cases ++ bs
  traverse_ (putStrLn . report) all
  let failed = length (filter (not . ok) all)
  putStrLn (show failed ++ " failed of " ++ show (length all))
  if failed == 0 then exitSuccess else exitFailure
