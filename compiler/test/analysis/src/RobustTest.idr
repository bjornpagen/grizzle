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
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Confluence
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Cycles
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Json
import Grizzle.Name

%default total

-- A numbered test name (`pfx ++ show i` follows the naming rule for every UserName prefix and Nat).
indexedName : UserName -> Nat -> UserName
indexedName pfx i = lookupElim pfx id (textUserName (pfx.userNameText ++ show i))

-- Catalogue builders --------------------------------------------------------------------------------------

sch : SchemaName
sch = MkSchemaName "t"

rel : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> RelRef
rel n = MkRelRef (MkQualName sch (userNameLit n))

con : (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> ConstraintRef
con c = ConstraintDecl (MkQualName sch (userNameLit c))

grp : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> QualName
grp n = MkQualName sch (userNameLit n)

acc : (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> AccessOp -> Access
acc r op = MkAccess (rel r) op [] ProgramAccess

||| The access binds lock group `g` at parameter `p`.
inGroup : (g : String) -> {auto 0 ok : followsNameRule (nameRule g) = True} -> String -> Access -> Access
inGroup g p a = { binds $= (MkGroupBinding (Declared (grp g)) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

||| The access as a check's read of constraint `c` (a read or a locking read; a write stays the program's).
checkRead : (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> CheckRead -> Access -> Access
checkRead c r (MkAccess rl (KeySel x) bs _) = MkAccess rl (KeySel x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (PredSel p x) bs _) = MkAccess rl (PredSel p x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (KeyLock o m x) bs _) = MkAccess rl (KeyLock o m x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (PredLock o m p) bs _) = MkAccess rl (PredLock o m p) bs (CheckAccess (con c) r)
checkRead _ _ a = a

-- A check's access that writes is unwritable: its origin admits a read or a locking read alone.
failing "Can't find an implementation for OriginOp (CheckAccess"
  checkDeletes : Access
  checkDeletes = MkAccess (rel "parent") (KeyDel OneRow) [] (CheckAccess (con "fk") ParentProbe)

stmt : Access -> List Access -> Statement
stmt a as = MkStatement (MkNonEmpty a as)

writerU : UserName -> Statement -> List Statement -> ProgramFacts
writerU n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty s ss)) []) [])

writer : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> Statement -> List Statement -> ProgramFacts
writer n = writerU (userNameLit n)

readerU : UserName -> ReadAccess -> List ReadAccess -> ProgramFacts
readerU n r rs = MkProgramFacts (MkDeclPath DeclQuery (MkQualName sch n)) (SnapshotRead (MkNonEmpty r rs))

reader : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> ReadAccess -> List ReadAccess -> ProgramFacts
reader n = readerU (userNameLit n)

||| The attributes of these names (each an author's name; a text that is none names every attribute).
named : List String -> Attrs
named = go []
  where
    go : List AttrName -> List String -> Attrs
    go acc [] = attrs acc
    go acc (s :: rest) = case identName s of
      IsIdentName u => go (Authored u :: acc) rest
      NotIdentName _ => allAttrs

||| The attributes `c<n>` of a test relation: its columns by name, their number standing for their place.
cols : List Nat -> Attrs
cols ns = named (map (\n => "c" ++ show n) ns)

v : Attrs
v = cols [1]

key : Attrs
key = cols [0]

-- Assertions ----------------------------------------------------------------------------------------------

record Outcome where
  constructor MkOutcome
  name : String
  ok : Bool
  detail : String

groupName : GroupId -> String
groupName (Declared q) = q.name.userNameText
groupName (ConstraintKey c) = (constraintPath c).declName.name.userNameText
groupName (GrainOf q _) = q.name.userNameText ++ "/grain"
groupName (StoredKey q) = q.name.userNameText ++ "/stored"
groupName (UniqueKey c) = (constraintPath c).declName.name.userNameText ++ "/unique"
groupName (UniqueExisting c _ _) = (constraintPath c).declName.name.userNameText ++ "/existing"

showTarget : LockTarget -> String
showTarget (GroupAt g k) = "group " ++ groupName g ++ "[" ++ show (length (neToList k.keyTys)) ++ "]"
showTarget (RelationLock r) = "relation " ++ r.relName.name.userNameText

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
  Internal m => [MkOutcome (name ++ ": planned") False (renderDoc (iceDoc m))]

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

expectEnforcement : String -> Catalogue -> (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> String -> List Outcome
expectEnforcement name cat c want =
  let co = decideCoordination cat
      got = case enforcementOf co (con c) of
        Found (NativePgLocked _) => "native"
        Found IConfluent => "confluent"
        Found (RowLockEPQ _ _) => "row lock"
        Found (LockGroupBarrier _) => "barrier"
        Missing => "missing"
   in [MkOutcome (name ++ ": " ++ c ++ " is " ++ want) (got == want) got]

||| The mode a RowLockEPQ constraint's probe takes.
expectProbe : String -> Catalogue -> (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> String -> List Outcome
expectProbe name cat c want =
  let got = case enforcementOf (decideCoordination cat) (con c) of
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
  [MkConstraintFacts (con "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| The inclusion dependency into open parents (the parent atom reads its status too), with a program closing a
||| parent by an update of no key column. FOR KEY SHARE would let that update through (FOR NO KEY UPDATE), so the
||| probe takes FOR SHARE.
inclusionOpen : Catalogue
inclusionOpen = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel (cols [0, 1])))) []]
  , writer "closeParent" (stmt (acc "parent" (KeyUpd OneRow NonKeyColumns noAttrs v)) [])
      [stmt (checkRead "fk" ViolationRead (acc "child" (PredSel key noAttrs))) []]
  ]
  [MkConstraintFacts (con "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) (cols [0, 1])])
              (KeyedInclusion 0 1))]

||| The constraint's key binds the access at parameter `p` (a lock per key value).
atKeyOf : (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> String -> Access -> Access
atKeyOf c p a = { binds $= (MkGroupBinding (ConstraintKey (con c)) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

-- A keyed inclusion child -> parent checked set-wise at commit.
keyedInclusionFacts : (c : String) -> {auto 0 okC : followsNameRule (nameRule c) = True}
                   -> (child : String) -> {auto 0 okCh : followsNameRule (nameRule child) = True}
                   -> (parent : String) -> {auto 0 okP : followsNameRule (nameRule parent) = True} -> ConstraintFacts
keyedInclusionFacts c child parent =
  MkConstraintFacts (con c)
    (SetWise (MkNonEmpty (MkAtom (rel child) PositiveAtom key) [MkAtom (rel parent) (NegativeAtom AtMostOneMatch) key])
             (KeyedInclusion 0 1))

||| A cycle of inclusions whose both sides are mutable (lane MUTABLE-CYCLE; metis's Person ⊆ PersonAccommodations ⊆
||| Person), as Analysis.Catalogue states its writes: `addBoth` inserts a row of each side (each bound to its lock group
||| `sku`), then its probes lock each side's parent rows FOR KEY SHARE in key order (Plan.Catalogue's locking probe);
||| `dropBoth` deletes both, then each leavers' probe reads the children of the values it removed and locks the parent
||| rows left at them; `addChild` inserts an insert-only child of `a` and locks its parent; each probe is bound to `sku` at
||| the values it locks, as Analysis.Catalogue binds a probe to its relation's declared group. The row locks hold every
||| check (RowLockEPQ, FOR KEY SHARE), and no check takes an advisory lock of its own: its leavers' read is out of the
||| summary graph, serialized by the row lock it reads under.
mutableCycle : Catalogue
mutableCycle = MkCatalogue
  [ writer "addBoth" (stmt (inGroup "sku" "k" (acc "a" (Ins KeyOrder KeySlotOnly))) [])
      [ stmt (inGroup "sku" "k" (acc "b" (Ins KeyOrder KeySlotOnly))) []
      , stmt (inGroup "sku" "k" (checkRead "aInB" ParentProbe (acc "b" (KeyLock KeyOrder ForKeyShare key)))) []
      , stmt (inGroup "sku" "k" (checkRead "bInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))) [] ]
  , writer "dropBoth" (stmt (inGroup "sku" "k" (acc "b" (KeyDel KeyOrder))) [])
      [ stmt (inGroup "sku" "k" (acc "a" (KeyDel KeyOrder))) []
      , stmt (inGroup "sku" "k" (checkRead "aInB" ViolationRead (acc "a" (PredSel key noAttrs))))
          [inGroup "sku" "k" (checkRead "aInB" ParentProbe (acc "b" (KeyLock KeyOrder ForKeyShare key)))]
      , stmt (inGroup "sku" "k" (checkRead "bInA" ViolationRead (acc "b" (PredSel key noAttrs))))
          [inGroup "sku" "k" (checkRead "bInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))]
      , stmt (inGroup "sku" "k" (checkRead "cInA" ViolationRead (acc "c" (PredSel key noAttrs))))
          [inGroup "sku" "k" (checkRead "cInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))] ]
  , writer "addChild" (stmt (acc "c" (Ins KeyOrder KeySlotOnly)) [])
      [stmt (inGroup "sku" "k" (checkRead "cInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))) []]
  ]
  [keyedInclusionFacts "aInB" "a" "b", keyedInclusionFacts "bInA" "b" "a", keyedInclusionFacts "cInA" "c" "a"]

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
  [MkConstraintFacts (con "fk")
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
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (cols [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (cols [1, 2]))]) []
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

||| The same inclusion dependency with no program deleting parents: invariant-confluent, no coordination.
inclusionInsertOnly : Catalogue
inclusionInsertOnly = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel key))) []]
  , writer "addParent" (stmt (acc "parent" (Ins OneRow KeySlotOnly)) []) []
  ]
  [MkConstraintFacts (con "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| A capacity: at most k enrolments per course, checked by counting the course's rows after the insert. Two
||| calls can each count k - 1: a lock group barrier, the course's lock.
capacity : Catalogue
capacity = MkCatalogue
  [ writer "enrol" (stmt (inGroup "course" "course" (acc "enrolment" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "cap" ViolationRead (inGroup "course" "course" (acc "enrolment" (PredSel key noAttrs)))) []]
  ]
  [MkConstraintFacts (con "cap")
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

fact : Attrs
fact = cols [0]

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
  [MkConstraintFacts (con "factIdentity")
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
  [MkConstraintFacts (con "covered")
     (SetWise (MkNonEmpty (MkAtom (rel "enrolment") PositiveAtom key) [MkAtom (rel "guardian") (NegativeAtom ManyMatches) key])
              Denial)]

||| An inclusion into a derived parent (Live, the rows of a mutable Item), checked through the definition: its facts are
||| a denial over the relations the definition reads, the parent's with their role turned (Item negative, several rows
||| may answer), never the view's own name, which no write touches. A tag's insert and an item's delete, each seeing the
||| other's row still there, break it together: the unlocked catalogue is not robust (lane N-DERIVED2; with the view's
||| name as the parent atom, the two writes had no atom in common and the skew went unseen).
derivedParent : Catalogue
derivedParent = MkCatalogue
  [ writer "tagItems" (stmt (acc "tag" (Ins OneRow KeySlotOnly)) [])
      [stmt (checkRead "taggedItem" ViolationRead (acc "tag" (PredSel allAttrs allAttrs)))
            [checkRead "taggedItem" ViolationRead (acc "item" (PredSel allAttrs allAttrs))]]
  , writer "dropItems" (stmt (inGroup "item" "id" (acc "item" (KeyDel OneRow))) [])
      [stmt (checkRead "taggedItem" ViolationRead (acc "tag" (PredSel allAttrs allAttrs)))
            [checkRead "taggedItem" ViolationRead (acc "item" (PredSel allAttrs allAttrs))]]
  ]
  [MkConstraintFacts (con "taggedItem")
     (SetWise (MkNonEmpty (MkAtom (rel "tag") PositiveAtom allAttrs) [MkAtom (rel "item") (NegativeAtom ManyMatches) allAttrs])
              Denial)]

||| The same inclusion locked at its paired values (lane DERIVED-SIDE-KEYED): the tag insert's probe reads Item at the
||| tag's item (its arrivals are its own rows, so it reads no tag), the tag insert at its item, and the item delete and
||| its leavers' probe at the item it deletes, each by the check's own key. The constraint's key lock, one per item,
||| serializes the two at the item both touch: no whole-relation lock, so writers of disjoint items never wait; a plan
||| where either writer drops its key lock (the two hold no common key lock) is refused.
derivedParentKeyed : Catalogue
derivedParentKeyed = MkCatalogue
  [ writer "tagItems" (stmt (atKeyOf "taggedItem" "item" (acc "tag" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "taggedItem" ViolationRead (atKeyOf "taggedItem" "item" (acc "item" (PredSel allAttrs allAttrs)))) []]
  , writer "dropItems" (stmt (atKeyOf "taggedItem" "id" (acc "item" (KeyDel OneRow))) [])
      [stmt (checkRead "taggedItem" ViolationRead (atKeyOf "taggedItem" "id" (acc "tag" (PredSel allAttrs allAttrs))))
            [checkRead "taggedItem" ViolationRead (atKeyOf "taggedItem" "id" (acc "item" (PredSel allAttrs allAttrs)))]]
  ]
  [MkConstraintFacts (con "taggedItem")
     (SetWise (MkNonEmpty (MkAtom (rel "tag") PositiveAtom allAttrs) [MkAtom (rel "item") (NegativeAtom ManyMatches) allAttrs])
              Denial)]

||| Two batch inserts into a relation with a secondary unique key, each in its own lock group: their key order
||| is not the secondary index's, so two calls can wait on each other's secondary keys. Only the relation's lock
||| orders them (the groups' locks do not: the waits are on key values across groups).
secondaryUnique : Catalogue
secondaryUnique = MkCatalogue
  [ writer "importUsers" (stmt (inGroup "org" "org" (acc "user" (Ins KeyOrder WithSecondaryUnique))) []) [] ]
  []

||| Two batch inserts into a relation whose secondary unique / overlap exclusion indexes all include its declared lock
||| group's lead: calls on distinct group keys never wait on each other in the secondary index, while unlocked multi-row
||| calls on the same key can still deadlock, so the declared lock group serializes them with zero whole-relation lock.
groupScopedSecondaryUnique : Catalogue
groupScopedSecondaryUnique = MkCatalogue
  [ writer "importSeats" (stmt (inGroup "student" "student" (acc "seat" (Ins KeyOrder GroupScopedUnique))) []) [] ]
  []

||| A batch update touching a group-scoped secondary unique column (`GroupKeyColumns`) stays serialized by the declared
||| lock group while still requiring serialization against concurrent calls on the same key.
groupScopedKeyUpdate : Catalogue
groupScopedKeyUpdate = MkCatalogue
  [ writer "moveSeats" (stmt (inGroup "student" "student" (acc "seat" (KeyUpd KeyOrder GroupKeyColumns key v))) []) [] ]
  []

||| A write whose leading SplitRead binds its declared lock group stays keyed at lock point 0 (zero whole-relation lock).
splitReadKeyed : Catalogue
splitReadKeyed = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "saveAnswer")))
      (WriteBody (MkNonEmpty (MkStratumBody
        [ MkSplitRead (FeedsChange 0)
            (MkNonEmpty (MkReadAccess (rel "sitting") (PredRead v v)) [])
            [(rel "sitting", [MkGroupBinding (Declared (grp "student")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "student" :& KNil))])] ]
        (MkNonEmpty (stmt (inGroup "student" "student" (acc "sitting" (KeyUpd OneRow NonKeyColumns noAttrs v))) []) [])) []) []) ]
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
  [MkConstraintFacts (con "fk") NativeInclusion]

upd : (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> String -> Access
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
acrossName (Conflicts (MkNonEmpty r _)) = renderDoc (besideDoc (besideConflict r))

expectAcross : String -> Catalogue -> Catalogue -> Bool -> List Outcome
expectAcross name old new together = case (planLocks old, planLocks new) of
  (Done op, Done np) =>
    let got = checkAcross (recordGeneration op) np
        ok = case got of { RunsTogether => together; Conflicts _ => not together }
     in [MkOutcome (name ++ ": across generations") ok (acrossName got)]
  _ => [MkOutcome (name ++ ": across generations") False "not planned"]

||| U17 with a key a read finds: the writer reads its fact from an incoming row first, then inserts and probes.
||| The constraint's key lock is taken right after that read (the lock point), still one lock per fact value.
factIdentityFromRead : Catalogue
factIdentityFromRead = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "addLearnerFact")))
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) []) []]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) []) [])) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []])
  , writer "addTailPlacement"
      (stmt (atKeyOf "factIdentity" "fact" (acc "tailPlacement" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "factIdentity" ViolationRead (atKeyOf "factIdentity" "fact" (acc "learnerFact" (PredSel fact noAttrs)))) []]
  ]
  [MkConstraintFacts (con "factIdentity")
     (SetWise (MkNonEmpty (MkAtom (rel "learnerFact") PositiveAtom fact) [MkAtom (rel "tailPlacement") PositiveAtom fact])
              Denial)]
  where
    fromRead : Access -> Access
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (con "factIdentity")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "fact" :& KNil)) ::) } a

||| The read-keyed writer's split read is Change 0 and its lock point is one statement in.
splitReadsCase : List Outcome
splitReadsCase = case planLocks factIdentityFromRead of
  Done rp => case programIx rp (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "addLearnerFact"))) of
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [FeedsChange 0]) (lockPointOf rp ix == 1))
                    (show (splitReadsOf rp ix) ++ " at " ++ show (lockPointOf rp ix)) ]
    Missing => [MkOutcome "split reads: named Changes and lock point" False "no program"]
  _ => [MkOutcome "split reads: named Changes and lock point" False "not planned"]

||| The installation audit's counterexample: N's relation r is (k, a, b, c); N+1 adds `_a0`, which sorts first, so every
||| later column's ordinal moves by one. f (N) reads r.a by key, then updates r.b reading r.a again under its row lock; g
||| (N+1) sets r.a by key; h (N) reads r.b by key, then updates r.c reading r.b again. Each generation alone is robust;
||| f beside g is not (f reads a, g writes it); h beside g is disjoint. By ordinal, the widened g set ordinal 2, which
||| is r.b in N: f beside it was admitted and h beside it refused. By name both are decided as the columns are.
auditF : ProgramFacts
auditF = writer "f" (stmt (acc "r" (KeySel (named ["a"]))) []) [stmt (acc "r" (KeyUpd OneRow NonKeyColumns (named ["a"]) (named ["b"]))) []]

auditG : ProgramFacts
auditG = writer "g" (stmt (acc "r" (KeyUpd OneRow NonKeyColumns noAttrs (named ["a"]))) []) []

auditH : ProgramFacts
auditH = writer "h" (stmt (acc "r" (KeySel (named ["b"]))) []) [stmt (acc "r" (KeyUpd OneRow NonKeyColumns (named ["b"]) (named ["c"]))) []]

genN : Catalogue
genN = MkCatalogue [auditF] []

genNh : Catalogue
genNh = MkCatalogue [auditH] []

||| N+1's g: the same column r.a, whatever ordinal `_a0` moved it to.
genN1 : Catalogue
genN1 = MkCatalogue [auditG] []

||| A recorded generation reads back as itself (its catalogue and plan, typed keys at their slot types), legacy
||| pre-8be8e82c splitReads without "binds" decode to splitBinds = [] with exact lock-behaviour identity, malformed
||| "binds" is still refused, and a plan that is not its catalogue's (a lock point past its programs) is refused.
recordedCases : List Outcome
recordedCases =
  [ roundTrip "recorded: transfer reads back as itself" transfer
  , roundTrip "recorded: a key read from a split read reads back as itself" factIdentityFromRead
  , roundTrip "recorded: keyed split read reads back as itself" splitReadKeyed
  , roundTrip "recorded: group-scoped secondary unique reads back as itself" groupScopedSecondaryUnique
  , legacySplitReadChange
  , legacySplitReadLet
  , legacySecondaryUniqueReach
  , legacySplitReadSingularBinding
  , malformedSplitBinds "recorded: malformed non-array splitReads.binds is refused" (JString "bad")
  , malformedSplitBinds "recorded: malformed entry in splitReads.binds is refused"
      (JArray [JObject [("relation", JString "bad")]])
  , MkOutcome "recorded: a lock point past the programs is refused on reading"
      (case recordedGenerationFromJson (pointPast counter) of { Left (NotItsPlan _) => True; _ => False }) "" ]
  where
    roundTrip : String -> Catalogue -> Outcome
    roundTrip name cat = case planLocks cat of
      Done rp =>
        let j = recordedGenerationJson (recordGeneration rp) in
        MkOutcome name (case recordedGenerationFromJson j of
                          Right g => printJson (recordedGenerationJson g) == printJson j
                          Left _ => False) ""
      _ => MkOutcome name False "not planned"

    onKey : String -> (Json -> Json) -> Json -> Json
    onKey k f (JObject ms) = JObject (map (\(k', v) => if k' == k then (k', f v) else (k', v)) ms)
    onKey _ _ j = j

    onArray : (Json -> Json) -> Json -> Json
    onArray f (JArray xs) = JArray (map f xs)
    onArray _ j = j

    onObj : (List (String, Json) -> List (String, Json)) -> Json -> Json
    onObj f (JObject ms) = JObject (f ms)
    onObj _ j = j

    mapCatalogueSplitReads : (List (String, Json) -> List (String, Json)) -> Json -> Json
    mapCatalogueSplitReads f =
      onKey "programs" (onArray (onKey "body" (onKey "strata" (onArray (onKey "splitReads" (onArray (onObj f)))))))

    dropBinds : List (String, Json) -> List (String, Json)
    dropBinds = filter (\(k, _) => k /= "binds")

    setBinds : Json -> List (String, Json) -> List (String, Json)
    setBinds v ms = ("binds", v) :: dropBinds ms

    -- Pre-8be8e82c snapshots omitted "binds" on splitReads: those deployed programs had binds = [] on every
    -- split-read access, so decoding absent "binds" as [] preserves exact lock-behaviour identity and round-trips.
    legacySplitReadChange : Outcome
    legacySplitReadChange = case planLocks factIdentityFromRead of
      Done rp =>
        let canonical = recordedGenerationJson (recordGeneration rp)
            legacy = onKey "catalogue" (mapCatalogueSplitReads dropBinds) canonical
            legacyCat = mapCatalogueSplitReads dropBinds (catalogueJson factIdentityFromRead) in
        case (recordedGenerationFromJson legacy, catalogueFromJson legacyCat) of
          (Right g, Found cat') =>
            let roundTrips = printJson (recordedGenerationJson g) == printJson canonical
                splitAccessesUnbound = case cat'.programs of
                  (p :: _) =>
                    let stmts = programStatements p in
                    all (\a => isNil a.binds) (neToList (neHead stmts).accesses)
                  [] => False
                runsBeside = case checkAcross g rp of { RunsTogether => True; Conflicts _ => False }
             in MkOutcome "recorded: legacy pre-8be8e82c splitReads (change, no binds) decodes with splitBinds = [] and runs beside"
                  (andB roundTrips (andB splitAccessesUnbound runsBeside))
                  ("roundTrips=" ++ show roundTrips ++ ", unbound=" ++ show splitAccessesUnbound ++ ", runsBeside=" ++ show runsBeside)
          _ => MkOutcome "recorded: legacy pre-8be8e82c splitReads (change, no binds) decodes with splitBinds = [] and runs beside"
                 False "rejected legacy splitReads without binds"
      _ => MkOutcome "recorded: legacy pre-8be8e82c splitReads (change, no binds) decodes with splitBinds = [] and runs beside"
             False "not planned"

    legacySplitReadLet : Outcome
    legacySplitReadLet =
      let cat = MkCatalogue
            [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "fillFromLet")))
                (WriteBody (MkNonEmpty (MkStratumBody
                  [MkSplitRead (FillsLet 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead v)) []) []]
                  (MkNonEmpty (stmt (acc "target" (Ins OneRow KeySlotOnly)) []) [])) []) []) ] []
          canonical = catalogueJson cat
          legacy = mapCatalogueSplitReads dropBinds canonical in
      case catalogueFromJson legacy of
        Found cat' =>
          let ok = printJson (catalogueJson cat') == printJson canonical in
          MkOutcome "recorded: legacy pre-8be8e82c splitReads (let, no binds) decodes with splitBinds = []" ok
            (if ok then "" else "round-trip mismatch")
        Missing =>
          MkOutcome "recorded: legacy pre-8be8e82c splitReads (let, no binds) decodes with splitBinds = []"
            False "rejected legacy let splitRead without binds"

    legacySecondaryUniqueReach : Outcome
    legacySecondaryUniqueReach =
      let cat = MkCatalogue [writer "updKey" (stmt (acc "r" (KeyUpd OneRow KeyColumns noAttrs v)) []) []] []
          canonical = catalogueJson cat
          toLegacyReach : Json -> Json
          toLegacyReach (JString "key") = JString "secondaryUnique"
          toLegacyReach x = x
          legacy = onKey "programs" (onArray (onKey "body" (onKey "strata" (onArray
            (onKey "statements" (onArray (onArray (onKey "op" (onKey "reach" toLegacyReach))))))))) canonical in
      case catalogueFromJson legacy of
        Found cat' =>
          let ok = printJson (catalogueJson cat') == printJson canonical in
          MkOutcome "recorded: legacy reach secondaryUnique decodes to KeyColumns" ok
            (if ok then "" else "round-trip mismatch")
        Missing =>
          MkOutcome "recorded: legacy reach secondaryUnique decodes to KeyColumns"
            False "rejected legacy secondaryUnique reach"

    legacySplitReadSingularBinding : Outcome
    legacySplitReadSingularBinding =
      let b1 = MkGroupBinding (Declared (grp "student")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "a" :& KNil))
          b2 = MkGroupBinding (Declared (grp "student")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "b" :& KNil))
          cat = MkCatalogue
            [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "splitSingular")))
                (WriteBody (MkNonEmpty (MkStratumBody
                  [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead v)) []) [(rel "incoming", [b1, b2])]]
                  (MkNonEmpty (stmt (acc "target" (Ins OneRow KeySlotOnly)) []) [])) []) []) ] []
          canonical = catalogueJson cat
          toSingular : Json -> List Json
          toSingular (JObject ms) = case (member "relation" ms, member "binds" ms) of
            (Found rj, Found (JArray bs)) => map (\bj => JObject [("binding", bj), ("relation", rj)]) bs
            _ => [JObject ms]
          toSingular j = [j]
          expandBinds : List (String, Json) -> List (String, Json)
          expandBinds = map (\(k, val) => case (k, val) of
            ("binds", JArray es) => ("binds", JArray (concatMap toSingular es))
            _ => (k, val))
          legacy = mapCatalogueSplitReads expandBinds canonical in
      case catalogueFromJson legacy of
        Found cat' =>
          let ok = printJson (catalogueJson cat') == printJson canonical in
          MkOutcome "recorded: legacy splitReads singular binding entries merge and round-trip" ok
            (if ok then "" else "round-trip mismatch")
        Missing =>
          MkOutcome "recorded: legacy splitReads singular binding entries merge and round-trip"
            False "rejected legacy singular binding entry"

    malformedSplitBinds : String -> Json -> Outcome
    malformedSplitBinds name bad = case planLocks factIdentityFromRead of
      Done rp =>
        let broken = onKey "catalogue" (mapCatalogueSplitReads (setBinds bad)) (recordedGenerationJson (recordGeneration rp)) in
        MkOutcome name (case recordedGenerationFromJson broken of { Left NotRecorded => True; _ => False }) ""
      _ => MkOutcome name False "not planned"

    -- the counter's catalogue recorded with a lock point for a fifth program it does not have
    pointPast : Catalogue -> Json
    pointPast cat = JObject [ ("catalogue", catalogueJson cat), ("holdings", JArray [])
                            , ("points", JArray [JObject [("point", JInt 1), ("program", JInt 5)]]) ]

auditCases : List Outcome
auditCases =
     expectAcross "audit: N beside itself" genN genN True
  ++ expectAcross "audit: N+1 beside itself" genN1 genN1 True
  ++ expectAcross "audit: N.f beside N+1.g conflicts (control, same heading)" genN genN1 False
  ++ expectAcross "audit: N.f beside N+1.g conflicts after N+1 added _a0 (was a false admit)" genN genN1 False
  ++ expectAcross "audit: N.h beside N+1.g runs together after N+1 added _a0 (was a false refusal)" genNh genN1 True

||| A bulk group's two writers (QTI's itemsMetadataWrite and a single key's patch): `item` keyed by (id, kind) under
||| group `meta`, bulk by `kind`. Each reads its rows and then updates them (a write skew each, against itself and the
||| other). The batch writer binds the grain alone (its keys are its rows'); the single key's writer binds its key and
||| the grain. The plan: the batch writer holds the grain exclusively, the single key's writer the grain shared and its
||| key exclusively, so two batches and a batch beside a key serialize on the grain, two keys on their keys alone.
grainAt : KeyTerm SpellInt8 -> Access -> Access
grainAt t a = { binds $= (MkGroupBinding (GrainOf (grp "meta") (FiniteGrain 3)) (MkGroupKey (MkNonEmpty SpellInt8 []) (t :& KNil)) ::) } a

metaKeyAt : Access -> Access
metaKeyAt a = { binds $= (MkGroupBinding (Declared (grp "meta")) (MkGroupKey (MkNonEmpty SpellInt8 [SpellInt8]) (KeyParam "id" :& KeyParam "kind" :& KNil)) ::) } a

singleKey : Access -> Access
singleKey a = metaKeyAt (grainAt (KeyParam "kind") a)

batchRows : Access -> Access
batchRows = grainAt (KeyBatchField "items" "kind")

bulkGroup : Catalogue
bulkGroup = MkCatalogue
  [ writer "patchOne" (stmt (singleKey (acc "item" (PredSel v v))) [])
      [stmt (singleKey (acc "item" (KeyUpd OneRow NonKeyColumns noAttrs v))) []]
  , writer "patchMany" (stmt (batchRows (acc "item" (PredSel v v))) [])
      [stmt (batchRows (acc "item" (KeyUpd KeyOrder NonKeyColumns noAttrs v))) []]
  ] []

||| The modes the bulk group's plan holds: the single key's writer the grain shared and its key exclusively, the batch
||| writer the grain exclusively.
bulkModes : List Outcome
bulkModes = planned bulkGroup k "bulk group"
  where
    k : RobustPlan bulkGroup -> List Outcome
    k rp =
      let got = planLocksHeld rp.plan
          want = [(0, "group meta/grain[1]/shared"), (0, "group meta[2]/exclusive"), (1, "group meta/grain[1]/exclusive")]
          shown = map (\(p, x) => (p, showTarget x.target ++ "/" ++ showMode x.heldMode)) got
       in [MkOutcome "bulk group: modes" (andB (length want == length shown) (all (\w => elem w shown) want)) (showLocks got)]

||| A plan where the batch writer holds the grain shared beside the single key's writer's shared grain is refused: a
||| bulk writer and a keyed writer of one group must conflict on the grain.
bulkUnserialized : List Outcome
bulkUnserialized =
  let grainLock = \t => GroupAt (GrainOf (grp "meta") (FiniteGrain 3)) (MkGroupKey (MkNonEmpty SpellInt8 []) (t :& KNil))
      held = insertMap 1 [MkHeld (grainLock (KeyBatchField "items" "kind")) SharedLock]
               (insertMap 0 [ MkHeld (grainLock (KeyParam "kind")) SharedLock
                            , MkHeld (GroupAt (Declared (grp "meta")) (MkGroupKey (MkNonEmpty SpellInt8 [SpellInt8]) (KeyParam "id" :& KeyParam "kind" :& KNil))) ExclusiveLock ]
                  emptyMap)
      got = checkPlan bulkGroup (planOf (MkHoldings held) emptyMap)
      ok = case got of { NotRobust _ => True; _ => False }
   in [MkOutcome "bulk group: a batch writer sharing the grain with a keyed writer is refused" ok (checkName got)]

||| A guard source relation synchronized by `guardLocks`: when every write-side access touching the guard source
||| binds a common declared lock group (`tenant`), `guardLocks` takes keyed `GroupAt` locks (shared for readers,
||| exclusive for writers) instead of escalating to `RelationLock`, while snapshot readers take no lock.
guardKeyedCat : Catalogue
guardKeyedCat = MkCatalogue
  [ writer "guardedInsert"
      (stmt (inGroup "tenant" "t" (acc "gate" (KeySel v))) [])
      [stmt (acc "other" (Ins OneRow KeySlotOnly)) []]
  , writer "mutateGate"
      (stmt (inGroup "tenant" "t" (acc "gate" (KeyUpd OneRow NonKeyColumns noAttrs v))) []) []
  , reader "readGate" (MkReadAccess (rel "gate") (KeyRead v)) []
  ] []

||| When a write touching a guard source binds no common declared lock group, `guardLocks` falls back to
||| `RelationLock` (shared for readers, exclusive for writers) and preserves `PlanHolds`.
guardFallbackCat : Catalogue
guardFallbackCat = MkCatalogue
  [ writer "guardedInsert"
      (stmt (inGroup "tenant" "t" (acc "gate" (KeySel v))) [])
      [stmt (acc "other" (Ins OneRow KeySlotOnly)) []]
  , writer "mutateGateUnbound"
      (stmt (acc "gate" (KeyUpd OneRow NonKeyColumns noAttrs v)) []) []
  ] []

||| A writer whose guard-source read occurs before a late lock point: `guardLocks` moves it to lock point 0 and
||| falls back to `RelationLock` because the later `KeyFromRead` binding is not readable at lock point 0, preserving
||| `PlanHolds` without `KeyUnreadAtPoint`.
guardLateMoveCat : Catalogue
guardLateMoveCat = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "readThenGuard")))
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "gate") (KeyRead v)) []) []]
        (MkNonEmpty (stmt (fromRead (acc "gate" (KeySel v))) []) [stmt (acc "other" (Ins OneRow KeySlotOnly)) []])) []) [])
  , writer "mutateGate"
      (stmt (inGroup "tenant" "t" (acc "gate" (KeyUpd OneRow NonKeyColumns noAttrs v))) []) []
  ] []
  where
    fromRead : Access -> Access
    fromRead a = { binds $= (MkGroupBinding (Declared (grp "tenant")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "t" :& KNil)) ::) } a

||| A writer whose late lock point reads an unrelated table (`incoming`) while its post-lock-point access to `gate`
||| binds `tenant` via `KeyFromRead 0`: `guardLocks` keeps lock point 1 and takes keyed `GroupAt` locks on both
||| writers because `KeyFromRead 0` is readable at lock point 1.
guardLateKeyedCat : Catalogue
guardLateKeyedCat = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "lookupThenGuard")))
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead v)) []) []]
        (MkNonEmpty (stmt (fromRead (acc "gate" (KeySel v))) []) [stmt (acc "other" (Ins OneRow KeySlotOnly)) []])) []) [])
  , writer "mutateGate"
      (stmt (inGroup "tenant" "t" (acc "gate" (KeyUpd OneRow NonKeyColumns noAttrs v))) []) []
  ] []
  where
    fromRead : Access -> Access
    fromRead a = { binds $= (MkGroupBinding (Declared (grp "tenant")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "t" :& KNil)) ::) } a

expectGuardLocks : String -> Catalogue -> List RelRef -> List (Nat, String) -> List Outcome
expectGuardLocks name cat rels want = case planLocks cat of
  Done rp0 => case guardLocks rels rp0 of
    Done rp =>
      let got = planLocksHeld rp.plan
          check = checkPlan cat rp.plan
          shown = map (\(p, x) => (p, showTarget x.target ++ "/" ++ showMode x.heldMode)) got
          okLocks = andB (length want == length shown) (all (\w => elem w shown) want)
       in [ MkOutcome (name ++ ": plan checks") (holdsOk check) (checkName check)
          , MkOutcome (name ++ ": locks") okLocks (showLocks got) ]
    Refused _ => [MkOutcome (name ++ ": guardLocks") False "refused"]
    Internal m => [MkOutcome (name ++ ": guardLocks") False (renderDoc (iceDoc m))]
  Refused _ => [MkOutcome (name ++ ": planLocks") False "refused"]
  Internal m => [MkOutcome (name ++ ": planLocks") False (renderDoc (iceDoc m))]

-- G7 AlphaTest hot-path regression tests (root causes 1, 2, 3) ----------------------------------------------

||| Exact AlphaTest hot-path catalogue:
|||   0 assignSitting:     sitting Ins(KeyOrder, WithSecondaryUnique) [student] + SittingPublicAssignmentId probe [NONE]
|||                        + owedGapAnalysis maintenance [student]
|||   1 claimSession:      sitting KeyUpd(KeyOrder, NonKeyColumns, phase) [student]
|||                        + playerSession Ins(KeyOrder, WithSecondaryUnique) & KeyUpd(KeyOrder, KeyColumns) [student]
|||                        + PlayerSessionIdKey probe [NONE]
|||   2 saveAnswer:        sitting KeyUpd(KeyOrder, NonKeyColumns, phase) [student]
|||                        + playerSession KeyUpd(KeyOrder, NonKeyColumns, lastSeen) [student]
|||                        + sitting KeyLock(KeyOrder, ForKeyShare) [student]
|||   3 heartbeat:         playerSession KeyUpd(KeyOrder, NonKeyColumns, lastSeen) [student]
|||   4 enterClock:        sitting KeySel [student] + sitting KeyLock(KeyOrder, ForKeyShare) [student]
|||   5 invalidateSitting: sitting KeyUpd(KeyOrder, NonKeyColumns, standing) [student]
|||                        + owedGapAnalysis maintenance (reads sitting, gapAnalysis, owedGapAnalysis; writes owedGapAnalysis) [student]
||| Expected: ZERO whole-table RelationLocks on saveAnswer (2), heartbeat (3), enterClock (4), invalidateSitting (5);
||| assignSitting (0) takes relation sitting (not owedGapAnalysis/gapAnalysis); claimSession (1) takes relation playerSession (not sitting).
alphaTestHotPath : Catalogue
alphaTestHotPath = MkCatalogue
  [ writer "assignSitting"
      (stmt (inGroup "student" "s" (acc "sitting" (Ins KeyOrder WithSecondaryUnique))) [])
      [ stmt (checkRead "sittingPubId" ViolationRead (acc "sitting" (PredSel (named ["pubId"]) (named ["pubId", "sittingId", "studentId"])))) []
      , stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (KeyDel KeyOrder)) ]
      , stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (KeyUpd KeyOrder NonKeyColumns (named ["sittingId", "studentId"]) (named ["pubId"]))) ]
      , stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (Ins KeyOrder KeySlotOnly)) ] ]
  , writer "claimSession"
      (stmt (inGroup "student" "s" (acc "sitting" (KeyUpd KeyOrder NonKeyColumns (named ["sittingId", "studentId"]) (named ["phase"])))) [])
      [ stmt (inGroup "student" "s" (acc "playerSession" (Ins KeyOrder WithSecondaryUnique)))
             [ inGroup "student" "s" (acc "playerSession" (KeyUpd KeyOrder KeyColumns (named ["studentId", "targetId"]) (named ["sessionId", "lastSeen"]))) ]
      , stmt (checkRead "sessionIdKey" ViolationRead (acc "playerSession" (PredSel (named ["sessionId"]) (named ["sessionId", "studentId", "targetId"])))) [] ]
  , writer "saveAnswer"
      (stmt (inGroup "student" "s" (acc "playerSession" (KeyUpd KeyOrder NonKeyColumns (named ["studentId", "targetId"]) (named ["lastSeen"])))) [])
      [ stmt (inGroup "student" "s" (acc "sitting" (KeyUpd KeyOrder NonKeyColumns (named ["sittingId", "studentId"]) (named ["phase"])))) []
      , stmt (inGroup "student" "s" (checkRead "clockSittingFk" ParentProbe (acc "sitting" (KeyLock KeyOrder ForKeyShare (named ["sittingId", "studentId"]))))) [] ]
  , writer "heartbeat"
      (stmt (inGroup "student" "s" (acc "playerSession" (KeyUpd KeyOrder NonKeyColumns (named ["studentId", "targetId"]) (named ["lastSeen"])))) []) []
  , writer "enterClock"
      (stmt (inGroup "student" "s" (acc "sitting" (PredSel (named ["sittingId", "studentId", "phase"]) (named ["sittingId", "studentId", "phase"])))) [])
      [ stmt (inGroup "student" "s" (checkRead "clockSittingFk" ParentProbe (acc "sitting" (KeyLock KeyOrder ForKeyShare (named ["sittingId", "studentId"]))))) [] ]
  , writer "invalidateSitting"
      (stmt (inGroup "student" "s" (acc "sitting" (KeyUpd KeyOrder NonKeyColumns (named ["sittingId", "studentId"]) (named ["standing"])))) [])
      [ stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (KeyDel KeyOrder)) ]
      , stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (KeyUpd KeyOrder NonKeyColumns (named ["sittingId", "studentId"]) (named ["pubId"]))) ]
      , stmt (inGroup "student" "s" (acc "owedGapAnalysis" (PredSel allAttrs allAttrs)))
             [ inGroup "student" "s" (acc "gapAnalysis" (PredSel (named ["status", "sittingId", "studentId"]) (named ["status", "sittingId", "studentId"])))
             , inGroup "student" "s" (acc "sitting" (PredSel (named ["pubId", "sittingId", "standing", "studentId"]) (named ["pubId", "sittingId", "standing", "studentId"])))
             , inGroup "student" "s" (acc "owedGapAnalysis" (Ins KeyOrder KeySlotOnly)) ] ]
  ]
  [ MkConstraintFacts (con "sittingPubId") NativeKey
  , MkConstraintFacts (con "sessionIdKey") NativeKey
  , MkConstraintFacts (con "clockSittingFk") NativeInclusion ]

||| orderRows cycle preference: a row-order cycle between `aCross` (has a cross-group secondary unique) and `bKeyed`
||| (group-scoped only) MUST pick `bKeyed` (pure keyed `group student[1]`, ZERO whole-table RelationLock).
orderRowsPreferKeyed : Catalogue
orderRowsPreferKeyed = MkCatalogue
  [ writer "p1"
      (stmt (inGroup "student" "s" (acc "aCross" (Ins OneRow WithSecondaryUnique))) [])
      [ stmt (inGroup "student" "s" (acc "bKeyed" (KeyUpd OneRow NonKeyColumns key v))) [] ]
  , writer "p2"
      (stmt (inGroup "student" "s" (acc "bKeyed" (KeyUpd OneRow NonKeyColumns key v))) [])
      [ stmt (inGroup "student" "s" (acc "aCross" (KeyUpd OneRow NonKeyColumns key v))) [] ]
  ] []

||| Soundness negative control (proved on live PG19): P0 locks ungrouped `globalQ`, then inserts into `sitting`
||| (WithSecondaryUnique); P1 updates `sitting` (NonKeyColumns, under `student`), then locks `globalQ`.
||| In PG19, P0's `_bt_check_unique` WAITS on P1's HOT/non-HOT non-key update on `sitting`, while P1 waits on P0 on
||| `globalQ` — a real 40P01 deadlock if neither `globalQ` nor both sides of `sitting` hold a whole-relation lock!
secondaryUniqueCrossDeadlock : Catalogue
secondaryUniqueCrossDeadlock = MkCatalogue
  [ writer "p0"
      (stmt (acc "globalQ" (KeyUpd OneRow NonKeyColumns key v)) [])
      [ stmt (inGroup "student" "s" (acc "sitting" (Ins OneRow WithSecondaryUnique))) [] ]
  , writer "p1"
      (stmt (inGroup "student" "s" (acc "sitting" (KeyUpd OneRow NonKeyColumns key v))) [])
      [ stmt (acc "globalQ" (KeyUpd OneRow NonKeyColumns key v)) [] ]
  ] []

||| Soundness control: a forged plan giving P0 (RelationLock sitting + GroupAt student) and P1 (GroupAt student only,
||| without RelationLock globalQ or RelationLock sitting) MUST be refused as RowOrderBroken.
secondaryUniqueCrossDeadlockForged : List Outcome
secondaryUniqueCrossDeadlockForged =
  let grpKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "s" :& KNil)
      gLock = GroupAt (Declared (grp "student")) grpKey
      held = insertMap 1 [MkHeld gLock ExclusiveLock]
               (insertMap 0 [MkHeld (RelationLock (rel "sitting")) ExclusiveLock, MkHeld gLock ExclusiveLock] emptyMap)
      got = checkPlan secondaryUniqueCrossDeadlock (planOf (MkHoldings held) emptyMap)
      ok = case got of { RowOrderBroken _ _ => True; _ => False }
   in [MkOutcome "secondary-unique cross-table deadlock: forged split plan refused as RowOrderBroken" ok (checkName got)]

||| KeyLock (FOR KEY SHARE) vs secondary-unique PredSel probe: two read-only accesses NEVER conflict in MVRC, so
||| `enterClock` (KeyLock ForKeyShare under `student`) must take ZERO RelationLock on `sitting`.
keyLockVsSecondaryProbe : Catalogue
keyLockVsSecondaryProbe = MkCatalogue
  [ writer "assignSitting"
      (stmt (inGroup "student" "s" (acc "sitting" (Ins KeyOrder WithSecondaryUnique))) [])
      [ stmt (checkRead "sittingPubId" ViolationRead (acc "sitting" (PredSel (named ["pubId"]) (named ["pubId", "sittingId", "studentId"])))) [] ]
  , writer "enterClock"
      (stmt (inGroup "student" "s" (acc "sitting" (PredSel (named ["sittingId", "studentId", "phase"]) (named ["sittingId", "studentId", "phase"])))) [])
      [ stmt (inGroup "student" "s" (checkRead "clockSittingFk" ParentProbe (acc "sitting" (KeyLock KeyOrder ForKeyShare (named ["sittingId", "studentId"]))))) [] ]
  ]
  [ MkConstraintFacts (con "sittingPubId") NativeKey
  , MkConstraintFacts (con "clockSittingFk") NativeInclusion ]

-- G7 Phase 3 regression & soundness tests ---------------------------------------------------------------------

atUniqueKey : (c : String) -> {auto 0 ok : followsNameRule (nameRule c) = True} -> String -> Access -> Access
atUniqueKey c p a =
  { binds $= (MkGroupBinding (UniqueKey (con c)) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

atUniqueExisting : (c : String) -> {auto 0 ok1 : followsNameRule (nameRule c) = True}
                -> (r : String) -> {auto 0 ok2 : followsNameRule (nameRule r) = True}
                -> (g : String) -> {auto 0 ok3 : followsNameRule (nameRule g) = True}
                -> String -> Access -> Access
atUniqueExisting c r g p a =
  { binds $= (MkGroupBinding (UniqueExisting (con c) (MkQualName sch (userNameLit r)) (grp g))
                             (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

||| G7-P3: PutOp (`claimSession`) mutating a plain-column cross-group secondary unique (`sessionIdKey`) alongside
||| `saveAnswer` (`KeyUpd NonKeyColumns`): ZERO whole-table RelationLocks on both! `claimSession` holds Tier-1
||| `student` + Tier-2 `UniqueKey(sessionIdKey)` + Tier-2 `UniqueExisting(sessionIdKey, playerSession, student)`;
||| `saveAnswer` holds ONLY Tier-1 `student`.
keyableSecondaryUniquePutSwap : Catalogue
keyableSecondaryUniquePutSwap = MkCatalogue
  [ writer "claimSession"
      (stmt (atUniqueKey "sessionIdKey" "sid" (inGroup "student" "s"
              (acc "playerSession" (Ins KeyOrder (KeyableSecondaryUnique (MkNonEmpty (con "sessionIdKey") []))))))
            [ atUniqueExisting "sessionIdKey" "playerSession" "student" "s"
                (atUniqueKey "sessionIdKey" "sid" (inGroup "student" "s"
                  (acc "playerSession" (KeyUpd KeyOrder (KeyableUniqueColumns (MkNonEmpty (con "sessionIdKey") []))
                                               (named ["studentId", "targetId"]) (named ["sessionId", "lastSeen"]))))) ])
      [ stmt (atUniqueKey "sessionIdKey" "sid"
              (checkRead "sessionIdKey" ViolationRead
                (acc "playerSession" (PredSel (named ["sessionId"]) (named ["sessionId", "studentId", "targetId"]))))) [] ]
  , writer "saveAnswer"
      (stmt (atUniqueExisting "sessionIdKey" "playerSession" "student" "s"
              (inGroup "student" "s"
                (acc "playerSession" (KeyUpd KeyOrder NonKeyColumns (named ["studentId", "targetId"]) (named ["lastSeen"]))))) []) []
  ]
  [ MkConstraintFacts (con "sessionIdKey") NativeKey ]

||| Soundness control: forged plan giving `claimSession` ONLY `student` + `UniqueKey(sessionIdKey)` (omitting
||| `UniqueExisting` so swap `S1 <-> S2` would deadlock in PG19!) MUST be refused by `checkPlan`.
keyablePutSwapMissingExistingForged : List Outcome
keyablePutSwapMissingExistingForged =
  let sKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "s" :& KNil)
      uKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "sid" :& KNil)
      held = insertMap 1 [MkHeld (GroupAt (Declared (grp "student")) sKey) ExclusiveLock]
               (insertMap 0 [ MkHeld (GroupAt (Declared (grp "student")) sKey) ExclusiveLock
                            , MkHeld (GroupAt (UniqueKey (con "sessionIdKey")) uKey) ExclusiveLock ] emptyMap)
      got = checkPlan keyableSecondaryUniquePutSwap (planOf (MkHoldings held) emptyMap)
      ok = not (holdsOk got)
   in [MkOutcome "G7-P3 PutOp swap deadlock: forged plan omitting UniqueExisting refused" ok (checkName got)]

||| Soundness control: forged plan holding `UniqueExisting` WITHOUT its exclusive Tier-1 `Declared` guard MUST be
||| refused by `checkPlan` as `Malformed (UniqueExistingUnheldGuard)`.
keyablePutUnguardedExistingForged : List Outcome
keyablePutUnguardedExistingForged =
  let sKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "s" :& KNil)
      uKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "sid" :& KNil)
      held = insertMap 0 [ MkHeld (GroupAt (UniqueKey (con "sessionIdKey")) uKey) ExclusiveLock
                         , MkHeld (GroupAt (UniqueExisting (con "sessionIdKey") (MkQualName sch (userNameLit "playerSession")) (grp "student")) sKey) ExclusiveLock ] emptyMap
      got = checkPlan keyableSecondaryUniquePutSwap (planOf (MkHoldings held) emptyMap)
      ok = case got of { Malformed (UniqueExistingUnheldGuard 0) => True; _ => False }
   in [MkOutcome "G7-P3 UniqueExisting without exclusive Declared guard refused as Malformed" ok (checkName got)]

||| G7-P3: Self-cycle of `KeyUpd(NonKeyColumns)` followed by `Ins(KeyableSecondaryUnique)` on `gapAnalysis`
||| (`handInSitting` Stratum 8 -> Stratum 9): Tier 0.5b breaks the self-deadlock with ZERO RelationLock by taking
||| Tier-2 `UniqueExisting` + `UniqueKey` alongside Tier-1 `student`.
keyableGapUpdateThenInsert : Catalogue
keyableGapUpdateThenInsert = MkCatalogue
  [ writer "handIn"
      (stmt (atUniqueExisting "gapIdKey" "gapAnalysis" "student" "s"
              (inGroup "student" "s"
                (acc "gapAnalysis" (KeyUpd KeyOrder NonKeyColumns (named ["studentId", "sittingId"]) (named ["status"]))))) [])
      [ stmt (atUniqueKey "gapIdKey" "gid"
              (inGroup "student" "s"
                (acc "gapAnalysis" (Ins KeyOrder (KeyableSecondaryUnique (MkNonEmpty (con "gapIdKey") [])))))) []
      , stmt (atUniqueKey "gapIdKey" "gid"
              (checkRead "gapIdKey" ViolationRead
                (acc "gapAnalysis" (PredSel (named ["gapId"]) (named ["gapId", "studentId", "sittingId"]))))) [] ]
  ]
  [ MkConstraintFacts (con "gapIdKey") NativeKey ]

||| G7-P3: Den flow wake (`handIn`) beside `admitRoots`: global whole-relation serialization keeps ONLY
||| `Shared(Admission)` on `handIn` and `Exclusive(Admission)` on `admitRoots` (ZERO exclusive whole-table locks on
||| `handIn`, ZERO locks on `request` and `unadmitted`!).
denFlowSharedAdmission : Catalogue
denFlowSharedAdmission = MkCatalogue
  [ writer "handIn"
      (stmt (acc "flowRequest" (Ins KeyOrder KeySlotOnly)) [])
      [ stmt (acc "flowAdmission" (PredSel (named ["root"]) (named ["root"]))) []
      , stmt (acc "flowUnadmitted" (Ins KeyOrder KeySlotOnly)) [] ]
  , writer "admitRoots"
      (stmt (acc "flowRequest" (PredSel (named ["root"]) (named ["root"])))
            [ acc "flowUnadmitted" (PredSel (named ["root"]) (named ["root"])) ])
      [ stmt (acc "flowAdmission" (Ins KeyOrder KeySlotOnly)) []
      , stmt (acc "flowUnadmitted" (KeyDel KeyOrder)) [] ]
  ] []

||| Locking reads (`KeyLock` / `PredLock`, i.e. FK `FOR KEY SHARE` / `FOR SHARE` probes) MUST take `SharedLock`
||| by construction, never `ExclusiveLock`, while tuple-modifying writers (`KeyUpd` / `KeyDel` / `Ins`) take
||| `ExclusiveLock`. Mirrors AlphaTest's `claimSittingSession` (`SittingBoundOrg -> OrgPolicy` under `orgPolicy`)
||| beside `updateOrgPolicy` so concurrent campus starts never serialize behind `OrgPolicyLockGroup`.
lockingReadSharedGroupCat : Catalogue
lockingReadSharedGroupCat = MkCatalogue
  [ writer "claimSittingKeyShare"
      (stmt (inGroup "student" "s" (acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["phase"])))) [])
      [ stmt (inGroup "student" "s" (acc "boundOrg" (Ins OneRow KeySlotOnly)))
             [ inGroup "orgPolicy" "org" (checkRead "boundOrgPolicyFk" ParentProbe (acc "orgPolicy" (KeyLock OneRow ForKeyShare (named ["org", "active"])))) ] ]
  , writer "claimSittingShare"
      (stmt (inGroup "student" "s" (acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["phase"])))) [])
      [ stmt (inGroup "student" "s" (acc "boundOrg" (Ins OneRow KeySlotOnly)))
             [ inGroup "orgPolicy" "org" (checkRead "boundOrgPolicyFk" ParentProbe (acc "orgPolicy" (KeyLock OneRow ForShare (named ["org", "active"])))) ] ]
  , writer "deleteOrgPolicy"
      (stmt (inGroup "orgPolicy" "org" (acc "orgPolicy" (KeyDel OneRow))) [])
      [ stmt (acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["phase"]))) [] ]
  , writer "updateOrgPolicy"
      (stmt (inGroup "orgPolicy" "org" (acc "orgPolicy" (KeyUpd OneRow KeyColumns key (named ["active"])))) [])
      [ stmt (acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["phase"]))) [] ]
  ]
  [ MkConstraintFacts (con "boundOrgPolicyFk") NativeInclusion ]

||| Whole-relation locking read (`TestVersion` ungrouped FK probe in `assignSitting`) beside `updateTestVersion`:
||| the locking reader holds `SharedLock` on `RelationLock(testVersion)` (concurrent assigns never serialize),
||| while the writer holds `ExclusiveLock` on `RelationLock(testVersion)`.
lockingReadSharedRelationCat : Catalogue
lockingReadSharedRelationCat = MkCatalogue
  [ writer "assignSitting"
      (stmt (inGroup "student" "s" (acc "sitting" (Ins OneRow KeySlotOnly)))
            [ checkRead "sittingVersionFk" ParentProbe (acc "testVersion" (KeyLock OneRow ForKeyShare (named ["version", "standing"]))) ]) []
  , writer "updateTestVersion"
      (stmt (acc "testVersion" (KeyUpd OneRow NonKeyColumns key (named ["standing"]))) [])
      [ stmt (acc "sitting" (PredSel (named ["version"]) (named ["version", "s"]))) [] ]
  , mover "moveSitting", mover "swapSitting"
  ]
  [ MkConstraintFacts (con "sittingVersionFk") NativeInclusion ]
  where
    -- Writers of `sitting` that only read `testVersion`, so the lock of `sitting` is the most contended one and `testVersion`'s is the one kept.
    mover : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> ProgramFacts
    mover n = writer n
      (stmt (acc "testVersion" (PredSel (named ["standing"]) (named ["version", "standing"]))) [])
      [ stmt (acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["version"]))) [] ]

||| Three assigners read and row-lock `testVersion` and write `sitting`; two editors read `sitting` and write
||| `testVersion`. Either relation's lock serves the cycle. Five programs write or row-lock `testVersion`, three write
||| `sitting`, so `testVersion`'s is dropped, as it was when locking reads held their locks exclusively: a plan that
||| kept `testVersion`'s instead could not serve beside the generation installed then.
lockingReadKeepsChoiceCat : Catalogue
lockingReadKeepsChoiceCat = MkCatalogue
  [ assigner "assignFirst", assigner "assignSecond", assigner "assignThird"
  , editor "editFirst", editor "editSecond" ] []
  where
    assigner : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> ProgramFacts
    assigner n = writer n
      (stmt (acc "testVersion" (PredSel (named ["standing"]) (named ["version", "standing"]))) [])
      [ stmt (acc "testVersion" (KeyLock OneRow ForKeyShare (named ["version"])))
             [ acc "sitting" (KeyUpd OneRow NonKeyColumns key (named ["version"])) ] ]
    editor : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> ProgramFacts
    editor n = writer n
      (stmt (acc "sitting" (PredSel (named ["version"]) (named ["version", "s"]))) [])
      [ stmt (acc "testVersion" (KeyUpd OneRow NonKeyColumns key (named ["standing"]))) [] ]

expectNoRelLocksFor : String -> Catalogue -> List Nat -> List Outcome
expectNoRelLocksFor name cat progs = planned cat k name
  where
    k : RobustPlan cat -> List Outcome
    k rp =
      let got = planLocksHeld rp.plan
          bad = filter (\(p, h) => andB (elem p progs) (case h.target of { RelationLock _ => True; _ => False })) got
          check = checkPlan cat rp.plan
          coarse = checkPlan cat (coarsePlan cat)
          uncaught = negativeControls cat rp
       in [ MkOutcome (name ++ ": plan checks") (holdsOk check) (checkName check)
          , MkOutcome (name ++ ": coarse plan checks") (holdsOk coarse) (checkName coarse)
          , MkOutcome (name ++ ": zero RelationLocks on hot programs") (isNil bad) (showLocks got)
          , MkOutcome (name ++ ": every dropped lock caught") (isNil uncaught) (concat (intersperse ", " uncaught)) ]

cases : List Outcome
cases =
  expectPlan "counter" counter []
  ++ expectPlan "write skew" writeSkew [(0, "group shift[1]")]
  ++ expectUnlockedRefused "write skew" writeSkew
  ++ expectNoReaderLock "write skew" writeSkew [1]
  ++ expectPlan "write skew, no group" writeSkewNoGroup [(0, "relation oncall")]
  ++ expectEnforcement "inclusion" inclusion "fk" "row lock"
  ++ expectPlan "inclusion" inclusion []
  ++ expectMalformed "a point past the programs" counter (planOf noHoldings (insertMap 5 1 emptyMap))
  ++ expectMalformed "a late point without split reads" counter (planOf noHoldings (insertMap 0 1 emptyMap))
  ++ expectMalformed "a snapshot read holding a lock" writeSkew
       (planOf (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "oncall")) SharedLock] emptyMap)) emptyMap)
  ++ expectUnlockedRefused "joined update keeps its joined row at its snapshot" joinedUpdate
  ++ expectNoReaderLock "a kind's total read" countTotal [1]
  ++ expectUnlockedRefused "a stored join's two maintaining writers" storedJoin
  ++ expectPlan "a stored join's two maintaining writers" storedJoin
       [(0, "group joinF[1]"), (1, "group joinF[1]")]
  ++ expectMalformed "a kind's total read given a shared lock on its counter" countTotal
       (planOf (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "kindCount")) SharedLock] emptyMap)) emptyMap)
  ++ expectProbe "inclusion" inclusion "fk" "for key share"
  ++ expectProbe "inclusion into open parents" inclusionOpen "fk" "for share"
  ++ expectEnforcement "mutable cycle" mutableCycle "cInA" "row lock"
  ++ expectProbe "mutable cycle" mutableCycle "cInA" "for key share"
  ++ expectPlan "mutable cycle" mutableCycle
       [(0, "group sku[1]"), (1, "group sku[1]"), (2, "group sku[1]")]
  ++ expectUnlockedRefused "mutable cycle" mutableCycle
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
  ++ expectUnlockedRefused "derived parent" derivedParent
  ++ expectPlan "derived parent, keyed" derivedParentKeyed [(0, "group taggedItem[1]"), (1, "group taggedItem[1]")]
  ++ expectUnlockedRefused "derived parent, keyed" derivedParentKeyed
  ++ expectPlan "secondary unique" secondaryUnique [(0, "relation user")]
  ++ expectUnlockedRefused "secondary unique" secondaryUnique
  ++ expectPlan "group-scoped secondary unique" groupScopedSecondaryUnique [(0, "group student[1]")]
  ++ expectUnlockedRefused "group-scoped secondary unique" groupScopedSecondaryUnique
  ++ expectPlan "group-scoped key update" groupScopedKeyUpdate [(0, "group student[1]")]
  ++ expectUnlockedRefused "group-scoped key update" groupScopedKeyUpdate
  ++ expectPlan "split read keyed" splitReadKeyed [(0, "group student[1]")]
  ++ expectUnlockedRefused "split read keyed" splitReadKeyed
  ++ expectUnlockedRefused "native foreign key" nativeForeignKey
  ++ expectPlan "fact identity from a read" factIdentityFromRead [(0, "group factIdentity[1]"), (1, "group factIdentity[1]")]
  ++ expectUnlockedRefused "fact identity from a read" factIdentityFromRead
  ++ splitReadsCase
  ++ expectPlan "old generation" oldGeneration [(0, "group g[1]"), (1, "group g[1]")]
  ++ expectAcross "dropped lock group" oldGeneration newGeneration False
  ++ expectAcross "same generation" oldGeneration oldGeneration True
  ++ auditCases
  ++ recordedCases
  ++ expectPlan "bulk group" bulkGroup [(0, "group meta/grain[1]"), (0, "group meta[2]"), (1, "group meta/grain[1]")]
  ++ expectUnlockedRefused "bulk group" bulkGroup
  ++ bulkModes
  ++ bulkUnserialized
  ++ expectGuardLocks "guardLocks: common declared group takes keyed locks" guardKeyedCat [rel "gate"]
       [(0, "group tenant[1]/shared"), (1, "group tenant[1]/exclusive")]
  ++ expectGuardLocks "guardLocks: missing common group falls back to RelationLock" guardFallbackCat [rel "gate"]
       [(0, "relation gate/shared"), (1, "relation gate/exclusive")]
  ++ expectGuardLocks "guardLocks: late lock point moved to 0 falls back safely" guardLateMoveCat [rel "gate"]
       [(0, "relation gate/shared"), (1, "relation gate/exclusive")]
  ++ expectGuardLocks "guardLocks: late lock point preserved takes keyed locks" guardLateKeyedCat [rel "gate"]
       [(0, "group tenant[1]/shared"), (1, "group tenant[1]/exclusive")]
  ++ expectNoRelLocksFor "G7 AlphaTest hot-path (saveAnswer, heartbeat, enterClock, invalidateSitting)" alphaTestHotPath [2, 3, 4, 5]
  ++ expectUnlockedRefused "G7 AlphaTest hot-path" alphaTestHotPath
  ++ planned alphaTestHotPath (\rp =>
       let got = planLocksHeld rp.plan
           noBad0 = not (any (\(p, h) => andB (p == 0) (orB (h.target == RelationLock (rel "owedGapAnalysis")) (h.target == RelationLock (rel "gapAnalysis")))) got)
           noBad1 = not (any (\(p, h) => andB (p == 1) (h.target == RelationLock (rel "sitting"))) got)
        in [ MkOutcome "G7 AlphaTest hot-path: assignSitting has no RelationLock on owedGapAnalysis/gapAnalysis" noBad0 (showLocks got)
           , MkOutcome "G7 AlphaTest hot-path: claimSession has no RelationLock on sitting" noBad1 (showLocks got) ])
       "G7 AlphaTest hot-path extra"
  ++ expectPlan "G7 orderRows prefers keyed relation in cycle" orderRowsPreferKeyed [(0, "group student[1]"), (1, "group student[1]")]
  ++ expectUnlockedRefused "G7 orderRows prefers keyed relation in cycle" orderRowsPreferKeyed
  ++ expectUnlockedRefused "G7 secondary-unique cross-table deadlock" secondaryUniqueCrossDeadlock
  ++ secondaryUniqueCrossDeadlockForged
  ++ planned secondaryUniqueCrossDeadlock (\rp =>
       let check = checkPlan secondaryUniqueCrossDeadlock rp.plan
           uncaught = negativeControls secondaryUniqueCrossDeadlock rp
        in [ MkOutcome "G7 secondary-unique cross-table deadlock: plan checks" (holdsOk check) (checkName check)
           , MkOutcome "G7 secondary-unique cross-table deadlock: every dropped lock caught" (isNil uncaught) (concat (intersperse ", " uncaught)) ])
       "G7 secondary-unique cross-table deadlock"
  ++ expectNoRelLocksFor "G7 KeyLock ForKeyShare vs secondary-unique PredSel probe" keyLockVsSecondaryProbe [1]
  ++ expectUnlockedRefused "G7 KeyLock ForKeyShare vs secondary-unique PredSel probe" keyLockVsSecondaryProbe
  ++ expectNoRelLocksFor "G7-P3 keyable PutOp secondary unique (claimSession + saveAnswer -> 0 RelationLocks)" keyableSecondaryUniquePutSwap [0, 1]
  ++ expectUnlockedRefused "G7-P3 keyable PutOp secondary unique" keyableSecondaryUniquePutSwap
  ++ keyablePutSwapMissingExistingForged
  ++ keyablePutUnguardedExistingForged
  ++ expectNoRelLocksFor "G7-P3 keyable KeyUpd -> Ins self-cycle (gapAnalysis -> 0 RelationLocks)" keyableGapUpdateThenInsert [0]
  ++ expectUnlockedRefused "G7-P3 keyable KeyUpd -> Ins self-cycle" keyableGapUpdateThenInsert
  ++ planned denFlowSharedAdmission (\rp =>
       let got = planLocksHeld rp.plan
           check = checkPlan denFlowSharedAdmission rp.plan
           uncaught = negativeControls denFlowSharedAdmission rp
           hLocks = map (\(_, h) => (h.target, h.heldMode)) (filter (\(p, _) => p == 0) got)
           aLocks = map (\(_, h) => (h.target, h.heldMode)) (filter (\(p, _) => p == 1) got)
           okH = hLocks == [(RelationLock (rel "flowAdmission"), SharedLock)]
           okA = elem (RelationLock (rel "flowAdmission"), ExclusiveLock) aLocks
                   && not (elem (RelationLock (rel "flowRequest"), SharedLock) aLocks)
                   && not (elem (RelationLock (rel "flowRequest"), ExclusiveLock) aLocks)
        in [ MkOutcome "G7-P3 Den flow shared admission: plan checks" (holdsOk check) (checkName check)
           , MkOutcome "G7-P3 Den flow shared admission: handIn holds ONLY Shared(flowAdmission)" okH (showLocks got)
           , MkOutcome "G7-P3 Den flow shared admission: admitRoots holds Exclusive(flowAdmission) without locking flowRequest" okA (showLocks got)
           , MkOutcome "G7-P3 Den flow shared admission: every dropped lock caught" (isNil uncaught) (concat (intersperse ", " uncaught)) ])
       "G7-P3 Den flow shared admission"
  ++ expectUnlockedRefused "G7-P3 Den flow shared admission" denFlowSharedAdmission
  ++ planned lockingReadSharedGroupCat (\rp =>
       let got = planLocksHeld rp.plan
           check = checkPlan lockingReadSharedGroupCat rp.plan
           coarse = checkPlan lockingReadSharedGroupCat (coarsePlan lockingReadSharedGroupCat)
           uncaught = negativeControls lockingReadSharedGroupCat rp
           orgKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil)
           orgTarget = GroupAt (Declared (grp "orgPolicy")) orgKey
           locksOf = \p => map (\(_, h) => (h.target, h.heldMode)) (filter (\(q, _) => q == p) got)
           ok0 = elem (orgTarget, SharedLock) (locksOf 0) && not (elem (orgTarget, ExclusiveLock) (locksOf 0))
           ok1 = elem (orgTarget, SharedLock) (locksOf 1) && not (elem (orgTarget, ExclusiveLock) (locksOf 1))
           ok2 = elem (orgTarget, ExclusiveLock) (locksOf 2)
           ok3 = elem (orgTarget, ExclusiveLock) (locksOf 3)
           -- Upgrade compatibility with old generation where locking readers took ExclusiveLock:
           oldJson = case recordedGenerationJson (recordGeneration rp) of
             JObject fs => JObject (map (\(k, v) =>
               if k == "holdings"
                 then (k, case v of
                   JArray hs => JArray (map (\h => case h of
                     JObject hfs => JObject (map (\(hk, hv) =>
                       if hk == "locks"
                         then (hk, case hv of
                           JArray ls => JArray (map (\l => case l of
                             JObject lfs => JObject (map (\(lk, lv) =>
                               if lk == "mode" then (lk, JString "exclusive") else (lk, lv)) lfs)
                             other => other) ls)
                           other => other)
                         else (hk, hv)) hfs)
                     other => other) hs)
                   other => other)
                 else (k, v)) fs)
             other => other
           acrossOk = case recordedGenerationFromJson oldJson of
             Right oldGen => case checkAcross oldGen rp of { RunsTogether => True; Conflicts _ => False }
             Left _ => False
        in [ MkOutcome "Locking read keyed group: plan checks" (holdsOk check) (checkName check)
           , MkOutcome "Locking read keyed group: coarse plan checks" (holdsOk coarse) (checkName coarse)
           , MkOutcome "Locking read keyed group: ForKeyShare reader holds SharedLock (never Exclusive)" ok0 (showLocks got)
           , MkOutcome "Locking read keyed group: ForShare reader holds SharedLock (never Exclusive)" ok1 (showLocks got)
           , MkOutcome "Locking read keyed group: delete writer holds ExclusiveLock" ok2 (showLocks got)
           , MkOutcome "Locking read keyed group: key-update writer holds ExclusiveLock" ok3 (showLocks got)
           , MkOutcome "Locking read keyed group: RunsTogether beside old ExclusiveLock generation" acrossOk (showLocks got)
           , MkOutcome "Locking read keyed group: every dropped lock caught" (isNil uncaught) (concat (intersperse ", " uncaught)) ])
       "Locking read keyed group"
  ++ expectUnlockedRefused "Locking read keyed group" lockingReadSharedGroupCat
  ++ planned lockingReadSharedRelationCat (\rp =>
       let got = planLocksHeld rp.plan
           check = checkPlan lockingReadSharedRelationCat rp.plan
           coarse = checkPlan lockingReadSharedRelationCat (coarsePlan lockingReadSharedRelationCat)
           uncaught = negativeControls lockingReadSharedRelationCat rp
           tvTarget = RelationLock (rel "testVersion")
           locksOf = \p => map (\(_, h) => (h.target, h.heldMode)) (filter (\(q, _) => q == p) got)
           ok0 = elem (tvTarget, SharedLock) (locksOf 0) && not (elem (tvTarget, ExclusiveLock) (locksOf 0))
           ok1 = elem (tvTarget, ExclusiveLock) (locksOf 1)
        in [ MkOutcome "Locking read whole relation: plan checks" (holdsOk check) (checkName check)
           , MkOutcome "Locking read whole relation: coarse plan checks" (holdsOk coarse) (checkName coarse)
           , MkOutcome "Locking read whole relation: FK locking reader holds SharedLock" ok0 (showLocks got)
           , MkOutcome "Locking read whole relation: writer holds ExclusiveLock" ok1 (showLocks got)
           , MkOutcome "Locking read whole relation: every dropped lock caught" (isNil uncaught) (concat (intersperse ", " uncaught)) ])
       "Locking read whole relation"
  ++ expectUnlockedRefused "Locking read whole relation" lockingReadSharedRelationCat
  ++ planned lockingReadKeepsChoiceCat (\rp =>
       let got = planLocksHeld rp.plan
           on = \r => any (\(_, h) => h.target == RelationLock r) got
        in [ MkOutcome "Locking read keeps the choice of locks: the most row-locked relation's lock is dropped"
               (not (on (rel "testVersion")) && on (rel "sitting")) (showLocks got) ])
       "Locking read keeps the choice of locks"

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
benchRel i = MkRelRef (MkQualName bsch (indexedName (userNameLit "r") i))

accessOf : Bits64 -> Nat -> Access
accessOf s rels =
  let r = pick s rels
      kind = pick (lcg s) 6
      a1 = cols [pick (lcg (lcg s)) 4]
      op = case kind of
             0 => KeySel a1
             1 => PredSel (cols [0]) a1
             2 => Ins OneRow KeySlotOnly
             3 => KeyUpd OneRow NonKeyColumns a1 a1
             4 => KeyDel OneRow
             _ => PredSel a1 a1
      grp = MkGroupBinding (Declared (MkQualName bsch (indexedName (userNameLit "g") (modNatNZ r 10 SIsNonZero)))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil))
   in MkAccess (benchRel r) op (if modNatNZ r 3 SIsNonZero == 0 then [] else [grp]) ProgramAccess

accesses : Nat -> Bits64 -> Nat -> (Bits64, List Access)
accesses Z s _ = (s, [])
accesses (S k) s rels = let (s', rest) = accesses k (lcg s) rels in (s', accessOf s rels :: rest)

writerOf : Nat -> Bits64 -> Nat -> Nat -> (Bits64, ProgramFacts)
writerOf i s rels n =
  let (s1, as) = accesses n s rels
      stmts = map (\a => MkStatement (MkNonEmpty a [])) as
      body = case stmts of
               [] => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])) []) []
               (x :: xs) => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty x xs)) []) []
   in (s1, MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName bsch (indexedName (userNameLit "w") i))) body)

readerOf : Nat -> Bits64 -> Nat -> ProgramFacts
readerOf i s rels =
  MkProgramFacts (MkDeclPath DeclQuery (MkQualName bsch (indexedName (userNameLit "q") i)))
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (cols [0]) (cols [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (cols [1]))]))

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
         then writerU (indexedName (userNameLit "w") k) (stmt (inGroup "shift" "shift" (acc "hot" (PredSel v v))) [])
                [stmt (inGroup "shift" "shift" (acc "hot" (KeyUpd OneRow NonKeyColumns noAttrs v))) []]
         else writerU (indexedName (userNameLit "w") k) (stmt (inGroup "shift" "shift" (acc "hot" (KeyUpd OneRow NonKeyColumns v v))) []) [])
      :: ws k
    rs : Nat -> List ProgramFacts
    rs Z = []
    rs (S k) = readerU (indexedName (userNameLit "r") k) (MkReadAccess (rel "hot") (PredRead v v)) [] :: rs k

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
