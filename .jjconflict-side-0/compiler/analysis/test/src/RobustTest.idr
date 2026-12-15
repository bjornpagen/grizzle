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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Refusal
import Grizzle.Json
=======
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Confluence
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Cycles
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Analysis.LockPlanJson
=======
import Grizzle.Json
import Grizzle.Name
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Json
import Grizzle.Name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Json
import Grizzle.Name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Json
import Grizzle.Name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- Catalogue builders --------------------------------------------------------------------------------------

sch : SchemaName
sch = MkSchemaName "t"

rel : String -> RelRef
rel n = MkRelRef (MkQualName sch n)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
con : String -> ConstraintRef
con c = ConstraintDecl (MkQualName sch c)

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
con : String -> ConstraintRef
con c = ConstraintDecl (MkQualName sch c)

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
con : String -> ConstraintRef
con c = ConstraintDecl (MkQualName sch c)

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
con : String -> ConstraintRef
con c = ConstraintDecl (MkQualName sch c)

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
grp : String -> QualName
grp n = MkQualName sch n

acc : String -> AccessOp -> Access
acc r op = MkAccess (rel r) op [] ProgramAccess

||| The access binds lock group `g` at parameter `p`.
inGroup : String -> String -> Access -> Access
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inGroup g p a = { binds $= (MkGroupBinding (Declared (grp g)) (MkNonEmpty (KeyParam p) []) ::) } a

checkRead : String -> CheckRead -> Access -> Access
checkRead c r a = { origin := CheckAccess (MkConstraintRef c) r } a
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inGroup g p a = { binds $= (MkGroupBinding (Declared (grp g)) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

||| The access as a check's read of constraint `c` (a read or a locking read; a write stays the program's).
checkRead : String -> CheckRead -> Access -> Access
checkRead c r (MkAccess rl (KeySel x) bs _) = MkAccess rl (KeySel x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (PredSel p x) bs _) = MkAccess rl (PredSel p x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (KeyLock o m x) bs _) = MkAccess rl (KeyLock o m x) bs (CheckAccess (con c) r)
checkRead c r (MkAccess rl (PredLock o m p) bs _) = MkAccess rl (PredLock o m p) bs (CheckAccess (con c) r)
checkRead _ _ a = a

-- A check's access that writes is unwritable: its origin admits a read or a locking read alone.
failing "Can't find an implementation for OriginOp (CheckAccess"
  checkDeletes : Access
  checkDeletes = MkAccess (rel "parent") (KeyDel OneRow) [] (CheckAccess (con "fk") ParentProbe)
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

stmt : Access -> List Access -> Statement
stmt a as = MkStatement (MkNonEmpty a as)

writer : String -> Statement -> List Statement -> ProgramFacts
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody [] (MkNonEmpty s ss))
=======
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty s ss)) []) [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty s ss)) []) [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty s ss)) []) [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
writer n s ss = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n)) (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty s ss)) []) [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

reader : String -> ReadAccess -> List ReadAccess -> ProgramFacts
reader n r rs = MkProgramFacts (MkDeclPath DeclQuery (MkQualName sch n)) (SnapshotRead (MkNonEmpty r rs))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
v : Attrs
v = attrs [1]

key : Attrs
key = attrs [0]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The attributes of these names (each an author's name; a text that is none names every attribute).
named : List String -> Attrs
named = go []
  where
    go : List AttrName -> List String -> Attrs
    go acc [] = attrs acc
    go acc (s :: rest) = case userName s of
      IsUserName u => go (Authored u :: acc) rest
      NotUserName _ _ => allAttrs

||| The attributes `c<n>` of a test relation: its columns by name, their number standing for their place.
cols : List Nat -> Attrs
cols ns = named (map (\n => "c" ++ show n) ns)

v : Attrs
v = cols [1]

key : Attrs
key = cols [0]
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

-- Assertions ----------------------------------------------------------------------------------------------

record Outcome where
  constructor MkOutcome
  name : String
  ok : Bool
  detail : String

groupName : GroupId -> String
groupName (Declared q) = q.name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
groupName (ConstraintKey c) = c.constraintId

showTarget : LockTarget -> String
showTarget (GroupAt g (MkNonEmpty k ks)) = "group " ++ groupName g ++ "[" ++ show (length (k :: ks)) ++ "]"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
groupName (ConstraintKey c) = (constraintPath c).declName.name
groupName (GrainOf q _) = q.name ++ "/grain"

showTarget : LockTarget -> String
showTarget (GroupAt g k) = "group " ++ groupName g ++ "[" ++ show (length (neToList k.keyTys)) ++ "]"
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Internal (MkIce m) => [MkOutcome (name ++ ": planned") False m]
=======
  Internal m => [MkOutcome (name ++ ": planned") False (renderDoc (iceDoc m))]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Internal m => [MkOutcome (name ++ ": planned") False (renderDoc (iceDoc m))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Internal m => [MkOutcome (name ++ ": planned") False (renderDoc (iceDoc m))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Internal m => [MkOutcome (name ++ ": planned") False (renderDoc (iceDoc m))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      got = case enforcementOf co (MkConstraintRef c) of
=======
      got = case enforcementOf co (con c) of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      got = case enforcementOf co (con c) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      got = case enforcementOf co (con c) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      got = case enforcementOf co (con c) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Found (NativePgLocked _) => "native"
        Found IConfluent => "confluent"
        Found (RowLockEPQ _ _) => "row lock"
        Found (LockGroupBarrier _) => "barrier"
        Missing => "missing"
   in [MkOutcome (name ++ ": " ++ c ++ " is " ++ want) (got == want) got]

||| The mode a RowLockEPQ constraint's probe takes.
expectProbe : String -> Catalogue -> String -> String -> List Outcome
expectProbe name cat c want =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let got = case enforcementOf (decideCoordination cat) (MkConstraintRef c) of
=======
  let got = case enforcementOf (decideCoordination cat) (con c) of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let got = case enforcementOf (decideCoordination cat) (con c) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let got = case enforcementOf (decideCoordination cat) (con c) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let got = case enforcementOf (decideCoordination cat) (con c) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "fk")
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "fk")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| The inclusion dependency into open parents (the parent atom reads its status too), with a program closing a
||| parent by an update of no key column. FOR KEY SHARE would let that update through (FOR NO KEY UPDATE), so the
||| probe takes FOR SHARE.
inclusionOpen : Catalogue
inclusionOpen = MkCatalogue
  [ writer "addChild" (stmt (acc "child" (Ins OneRow KeySlotOnly)) [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel (attrs [0, 1])))) []]
  , writer "closeParent" (stmt (acc "parent" (KeyUpd OneRow NonKeyColumns noAttrs v)) [])
      [stmt (checkRead "fk" ViolationRead (acc "child" (PredSel key noAttrs))) []]
  ]
  [MkConstraintFacts (MkConstraintRef "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) (attrs [0, 1])])
              (KeyedInclusion 0 1))]

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      [stmt (checkRead "fk" ParentProbe (acc "parent" (KeySel (cols [0, 1])))) []]
  , writer "closeParent" (stmt (acc "parent" (KeyUpd OneRow NonKeyColumns noAttrs v)) [])
      [stmt (checkRead "fk" ViolationRead (acc "child" (PredSel key noAttrs))) []]
  ]
  [MkConstraintFacts (con "fk")
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) (cols [0, 1])])
              (KeyedInclusion 0 1))]

||| The constraint's key binds the access at parameter `p` (a lock per key value).
atKeyOf : String -> String -> Access -> Access
atKeyOf c p a = { binds $= (MkGroupBinding (ConstraintKey (con c)) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam p :& KNil)) ::) } a

-- A keyed inclusion child -> parent checked set-wise at commit.
keyedInclusionFacts : String -> String -> String -> ConstraintFacts
keyedInclusionFacts c child parent =
  MkConstraintFacts (con c)
    (SetWise (MkNonEmpty (MkAtom (rel child) PositiveAtom key) [MkAtom (rel parent) (NegativeAtom AtMostOneMatch) key])
             (KeyedInclusion 0 1))

||| A cycle of inclusions whose both sides are mutable (lane MUTABLE-CYCLE; metis's Person ⊆ PersonAccommodations ⊆
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Person), as Analysis.Catalogue states its writes: `addBoth` inserts a row of each side, then its probes lock each
||| side's parent rows FOR KEY SHARE in key order (Plan.Catalogue's locking probe); `dropBoth` deletes both, then each
||| leavers' probe reads the children of the values it removed and locks the parent rows left at them; `addChild` inserts
||| an insert-only child of `a` and locks its parent. Every access of a check's cross terms binds the check's key at the
||| values it touches, and each access of `a` or `b` their lock group `sku` there. The row locks hold every check
||| (RowLockEPQ, FOR KEY SHARE), the plan takes keyed locks alone, never a relation's, and every one is needed.
mutableCycle : Catalogue
mutableCycle = MkCatalogue
  [ writer "addBoth" (stmt (atKeyOf "aInB" "k" (inGroup "sku" "k" (acc "a" (Ins KeyOrder KeySlotOnly)))) [])
      [ stmt (atKeyOf "bInA" "k" (inGroup "sku" "k" (acc "b" (Ins KeyOrder KeySlotOnly)))) []
      , stmt (atKeyOf "aInB" "k" (inGroup "sku" "k" (checkRead "aInB" ParentProbe (acc "b" (KeyLock KeyOrder ForKeyShare key))))) []
      , stmt (atKeyOf "bInA" "k" (inGroup "sku" "k" (checkRead "bInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key))))) [] ]
  , writer "dropBoth" (stmt (atKeyOf "aInB" "k" (inGroup "sku" "k" (acc "b" (KeyDel KeyOrder)))) [])
      [ stmt (atKeyOf "bInA" "k" (atKeyOf "cInA" "k" (inGroup "sku" "k" (acc "a" (KeyDel KeyOrder))))) []
      , stmt (leaver "aInB" (checkRead "aInB" ViolationRead (acc "a" (PredSel key noAttrs))))
          [leaver "aInB" (checkRead "aInB" ParentProbe (acc "b" (KeyLock KeyOrder ForKeyShare key)))]
      , stmt (leaver "bInA" (checkRead "bInA" ViolationRead (acc "b" (PredSel key noAttrs))))
          [leaver "bInA" (checkRead "bInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))]
      , stmt (leaver "cInA" (checkRead "cInA" ViolationRead (acc "c" (PredSel key noAttrs))))
          [leaver "cInA" (checkRead "cInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key)))] ]
  , writer "addChild" (stmt (atKeyOf "cInA" "k" (acc "c" (Ins KeyOrder KeySlotOnly))) [])
      [stmt (atKeyOf "cInA" "k" (inGroup "sku" "k" (checkRead "cInA" ParentProbe (acc "a" (KeyLock KeyOrder ForKeyShare key))))) []]
  ]
  [keyedInclusionFacts "aInB" "a" "b", keyedInclusionFacts "bInA" "b" "a", keyedInclusionFacts "cInA" "c" "a"]
  where
    -- a leavers' probe's access: the check's key at the removed values, and the group `sku` there
    leaver : String -> Access -> Access
    leaver c a = atKeyOf c "k" (inGroup "sku" "k" a)

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "fk")
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "fk")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (attrs [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (attrs [1, 2]))]) []
=======
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (cols [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (cols [1, 2]))]) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (cols [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (cols [1, 2]))]) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (cols [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (cols [1, 2]))]) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      [stmt (acc "b" (KeyUpd OneRow NonKeyColumns noAttrs (cols [1, 2]))) []]
  , writer "addFromB" (stmt (acc "a" (KeyUpd OneRow NonKeyColumns v v)) [acc "b" (KeySel (cols [1, 2]))]) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "fk")
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "fk")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "fk")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     (SetWise (MkNonEmpty (MkAtom (rel "child") PositiveAtom key) [MkAtom (rel "parent") (NegativeAtom AtMostOneMatch) key])
              (KeyedInclusion 0 1))]

||| A capacity: at most k enrolments per course, checked by counting the course's rows after the insert. Two
||| calls can each count k - 1: a lock group barrier, the course's lock.
capacity : Catalogue
capacity = MkCatalogue
  [ writer "enrol" (stmt (inGroup "course" "course" (acc "enrolment" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "cap" ViolationRead (inGroup "course" "course" (acc "enrolment" (PredSel key noAttrs)))) []]
  ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "cap")
=======
  [MkConstraintFacts (con "cap")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "cap")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "cap")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "cap")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The constraint's key binds the access at parameter `p` (a lock per key value).
atKeyOf : String -> String -> Access -> Access
atKeyOf c p a = { binds $= (MkGroupBinding (ConstraintKey (MkConstraintRef c)) (MkNonEmpty (KeyParam p) []) ::) } a

fact : Attrs
fact = attrs [0]
=======
fact : Attrs
fact = cols [0]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fact : Attrs
fact = cols [0]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fact : Attrs
fact = cols [0]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fact : Attrs
fact = cols [0]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "factIdentity")
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "covered")
     (SetWise (MkNonEmpty (MkAtom (rel "enrolment") PositiveAtom key) [MkAtom (rel "guardian") (NegativeAtom ManyMatches) key])
              Denial)]

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "fk") NativeInclusion]
=======
  [MkConstraintFacts (con "fk") NativeInclusion]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "fk") NativeInclusion]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "fk") NativeInclusion]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "fk") NativeInclusion]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
acrossName (Conflicts (MkNonEmpty r _)) = renderConflict r
=======
acrossName (Conflicts (MkNonEmpty r _)) = renderDoc (besideDoc (besideConflict r))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
acrossName (Conflicts (MkNonEmpty r _)) = renderDoc (besideDoc (besideConflict r))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
acrossName (Conflicts (MkNonEmpty r _)) = renderDoc (besideDoc (besideConflict r))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
acrossName (Conflicts (MkNonEmpty r _)) = renderDoc (besideDoc (besideConflict r))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

expectAcross : String -> Catalogue -> Catalogue -> Bool -> List Outcome
expectAcross name old new together = case (planLocks old, planLocks new) of
  (Done op, Done np) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    let got = checkAcross old op.plan np
=======
    let got = checkAcross (recordGeneration op) np
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    let got = checkAcross (recordGeneration op) np
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    let got = checkAcross (recordGeneration op) np
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    let got = checkAcross (recordGeneration op) np
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        ok = case got of { RunsTogether => together; Conflicts _ => not together }
     in [MkOutcome (name ++ ": across generations") ok (acrossName got)]
  _ => [MkOutcome (name ++ ": across generations") False "not planned"]

||| U17 with a key a read finds: the writer reads its fact from an incoming row first, then inserts and probes.
||| The constraint's key lock is taken right after that read (the lock point), still one lock per fact value.
factIdentityFromRead : Catalogue
factIdentityFromRead = MkCatalogue
  [ MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch "addLearnerFact"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (WriteBody [MkSplitRead 0 (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []]))
=======
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) []) [])) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) []) [])) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) []) [])) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (WriteBody (MkNonEmpty (MkStratumBody [MkSplitRead (FeedsChange 0) (MkNonEmpty (MkReadAccess (rel "incoming") (KeyRead fact)) [])]
        (MkNonEmpty (stmt (fromRead (acc "learnerFact" (Ins OneRow KeySlotOnly))) []) [])) [])
          [stmt (checkRead "factIdentity" ViolationRead (fromRead (acc "tailPlacement" (PredSel fact noAttrs)))) []])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , writer "addTailPlacement"
      (stmt (atKeyOf "factIdentity" "fact" (acc "tailPlacement" (Ins OneRow KeySlotOnly))) [])
      [stmt (checkRead "factIdentity" ViolationRead (atKeyOf "factIdentity" "fact" (acc "learnerFact" (PredSel fact noAttrs)))) []]
  ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [MkConstraintFacts (MkConstraintRef "factIdentity")
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [MkConstraintFacts (con "factIdentity")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     (SetWise (MkNonEmpty (MkAtom (rel "learnerFact") PositiveAtom fact) [MkAtom (rel "tailPlacement") PositiveAtom fact])
              Denial)]
  where
    fromRead : Access -> Access
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (MkConstraintRef "factIdentity")) (MkNonEmpty (KeyFromRead 0 "fact") []) ::) } a
=======
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (con "factIdentity")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "fact" :& KNil)) ::) } a
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (con "factIdentity")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "fact" :& KNil)) ::) } a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (con "factIdentity")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "fact" :& KNil)) ::) } a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    fromRead a = { binds $= (MkGroupBinding (ConstraintKey (con "factIdentity")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyFromRead 0 "fact" :& KNil)) ::) } a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The read-keyed writer's split read is Change 0 and its lock point is one statement in.
splitReadsCase : List Outcome
splitReadsCase = case planLocks factIdentityFromRead of
  Done rp => case programIx rp (MkDeclPath DeclUpdateProgram (MkQualName sch "addLearnerFact")) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [0]) (lockPointOf rp ix == 1))
=======
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [FeedsChange 0]) (lockPointOf rp ix == 1))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [FeedsChange 0]) (lockPointOf rp ix == 1))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [FeedsChange 0]) (lockPointOf rp ix == 1))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Found ix => [ MkOutcome "split reads: named Changes and lock point" (andB (splitReadsOf rp ix == [FeedsChange 0]) (lockPointOf rp ix == 1))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    (show (splitReadsOf rp ix) ++ " at " ++ show (lockPointOf rp ix)) ]
    Missing => [MkOutcome "split reads: named Changes and lock point" False "no program"]
  _ => [MkOutcome "split reads: named Changes and lock point" False "not planned"]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A recorded generation reads back as itself (its catalogue and plan, typed keys at their slot types), and a plan
||| that is not its catalogue's (a lock point past its programs) is refused on reading.
recordedCases : List Outcome
recordedCases =
  [ roundTrip "recorded: transfer reads back as itself" transfer
  , roundTrip "recorded: a key read from a split read reads back as itself" factIdentityFromRead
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

cases : List Outcome
cases =
  expectPlan "counter" counter []
  ++ expectPlan "write skew" writeSkew [(0, "group shift[1]")]
  ++ expectUnlockedRefused "write skew" writeSkew
  ++ expectNoReaderLock "write skew" writeSkew [1]
  ++ expectPlan "write skew, no group" writeSkewNoGroup [(0, "relation oncall")]
  ++ expectEnforcement "inclusion" inclusion "fk" "row lock"
  ++ expectPlan "inclusion" inclusion []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ++ expectMalformed "a point past the programs" counter (recordedPlan noHoldings (insertMap 5 1 emptyMap))
  ++ expectMalformed "a late point without split reads" counter (recordedPlan noHoldings (insertMap 0 1 emptyMap))
  ++ expectMalformed "a snapshot read holding a lock" writeSkew
       (recordedPlan (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "oncall")) SharedLock] emptyMap)) emptyMap)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ expectMalformed "a point past the programs" counter (planOf noHoldings (insertMap 5 1 emptyMap))
  ++ expectMalformed "a late point without split reads" counter (planOf noHoldings (insertMap 0 1 emptyMap))
  ++ expectMalformed "a snapshot read holding a lock" writeSkew
       (planOf (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "oncall")) SharedLock] emptyMap)) emptyMap)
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
  ++ expectUnlockedRefused "joined update keeps its joined row at its snapshot" joinedUpdate
  ++ expectNoReaderLock "a kind's total read" countTotal [1]
  ++ expectUnlockedRefused "a stored join's two maintaining writers" storedJoin
  ++ expectPlan "a stored join's two maintaining writers" storedJoin
       [(0, "group joinF[1]"), (1, "group joinF[1]")]
  ++ expectMalformed "a kind's total read given a shared lock on its counter" countTotal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
       (recordedPlan (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "kindCount")) SharedLock] emptyMap)) emptyMap)
  ++ expectProbe "inclusion" inclusion "fk" "for key share"
  ++ expectProbe "inclusion into open parents" inclusionOpen "fk" "for share"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       (planOf (MkHoldings (insertMap 1 [MkHeld (RelationLock (rel "kindCount")) SharedLock] emptyMap)) emptyMap)
  ++ expectProbe "inclusion" inclusion "fk" "for key share"
  ++ expectProbe "inclusion into open parents" inclusionOpen "fk" "for share"
  ++ expectEnforcement "mutable cycle" mutableCycle "cInA" "row lock"
  ++ expectProbe "mutable cycle" mutableCycle "cInA" "for key share"
  ++ expectPlan "mutable cycle" mutableCycle
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
       [(0, "group sku[1]"), (1, "group cInA[1]"), (1, "group sku[1]"), (2, "group cInA[1]"), (2, "group sku[1]")]
  ++ expectUnlockedRefused "mutable cycle" mutableCycle
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
       [(0, "group sku[1]"), (1, "group sku[1]"), (2, "group sku[1]")]
  ++ expectUnlockedRefused "mutable cycle" mutableCycle
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
       [(0, "group sku[1]"), (1, "group sku[1]"), (2, "group sku[1]")]
  ++ expectUnlockedRefused "mutable cycle" mutableCycle
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
       [(0, "group sku[1]"), (1, "group sku[1]"), (2, "group sku[1]")]
  ++ expectUnlockedRefused "mutable cycle" mutableCycle
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ++ expectUnlockedRefused "derived parent" derivedParent
  ++ expectPlan "derived parent, keyed" derivedParentKeyed [(0, "group taggedItem[1]"), (1, "group taggedItem[1]")]
  ++ expectUnlockedRefused "derived parent, keyed" derivedParentKeyed
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ++ expectUnlockedRefused "derived parent" derivedParent
  ++ expectPlan "derived parent, keyed" derivedParentKeyed [(0, "group taggedItem[1]"), (1, "group taggedItem[1]")]
  ++ expectUnlockedRefused "derived parent, keyed" derivedParentKeyed
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ++ expectUnlockedRefused "derived parent" derivedParent
  ++ expectPlan "derived parent, keyed" derivedParentKeyed [(0, "group taggedItem[1]"), (1, "group taggedItem[1]")]
  ++ expectUnlockedRefused "derived parent, keyed" derivedParentKeyed
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ++ expectUnlockedRefused "derived parent" derivedParent
  ++ expectPlan "derived parent, keyed" derivedParentKeyed [(0, "group taggedItem[1]"), (1, "group taggedItem[1]")]
  ++ expectUnlockedRefused "derived parent, keyed" derivedParentKeyed
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ expectPlan "secondary unique" secondaryUnique [(0, "relation user")]
  ++ expectUnlockedRefused "secondary unique" secondaryUnique
  ++ expectUnlockedRefused "native foreign key" nativeForeignKey
  ++ expectPlan "fact identity from a read" factIdentityFromRead [(0, "group factIdentity[1]"), (1, "group factIdentity[1]")]
  ++ expectUnlockedRefused "fact identity from a read" factIdentityFromRead
  ++ splitReadsCase
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ++ codecRoundTrips
  ++ expectPlan "old generation" oldGeneration [(0, "group g[1]"), (1, "group g[1]")]
  ++ expectAcross "dropped lock group" oldGeneration newGeneration False
  ++ expectAcross "same generation" oldGeneration oldGeneration True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ expectPlan "old generation" oldGeneration [(0, "group g[1]"), (1, "group g[1]")]
  ++ expectAcross "dropped lock group" oldGeneration newGeneration False
  ++ expectAcross "same generation" oldGeneration oldGeneration True
  ++ auditCases
  ++ recordedCases
  ++ expectPlan "bulk group" bulkGroup [(0, "group meta/grain[1]"), (0, "group meta[2]"), (1, "group meta/grain[1]")]
  ++ expectUnlockedRefused "bulk group" bulkGroup
  ++ bulkModes
  ++ bulkUnserialized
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      a1 = attrs [cast (pick (lcg (lcg s)) 4)]
      op = case kind of
             0 => KeySel a1
             1 => PredSel (attrs [0]) a1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      a1 = cols [pick (lcg (lcg s)) 4]
      op = case kind of
             0 => KeySel a1
             1 => PredSel (cols [0]) a1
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
             2 => Ins OneRow KeySlotOnly
             3 => KeyUpd OneRow NonKeyColumns a1 a1
             4 => KeyDel OneRow
             _ => PredSel a1 a1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkNonEmpty (KeyParam "org") [])
=======
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      grp = MkGroupBinding (Declared (MkQualName bsch ("g" ++ show (modNatNZ r 10 SIsNonZero)))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in MkAccess (benchRel r) op (if modNatNZ r 3 SIsNonZero == 0 then [] else [grp]) ProgramAccess

accesses : Nat -> Bits64 -> Nat -> (Bits64, List Access)
accesses Z s _ = (s, [])
accesses (S k) s rels = let (s', rest) = accesses k (lcg s) rels in (s', accessOf s rels :: rest)

writerOf : Nat -> Bits64 -> Nat -> Nat -> (Bits64, ProgramFacts)
writerOf i s rels n =
  let (s1, as) = accesses n s rels
      stmts = map (\a => MkStatement (MkNonEmpty a [])) as
      body = case stmts of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
               [] => WriteBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])
               (x :: xs) => WriteBody [] (MkNonEmpty x xs)
=======
               [] => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])) []) []
               (x :: xs) => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty x xs)) []) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
               [] => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])) []) []
               (x :: xs) => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty x xs)) []) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
               [] => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])) []) []
               (x :: xs) => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty x xs)) []) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
               [] => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (accessOf s rels) [])) [])) []) []
               (x :: xs) => WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty x xs)) []) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in (s1, MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName bsch ("w" ++ show i))) body)

readerOf : Nat -> Bits64 -> Nat -> ProgramFacts
readerOf i s rels =
  MkProgramFacts (MkDeclPath DeclQuery (MkQualName bsch ("q" ++ show i)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (attrs [0]) (attrs [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (attrs [1]))]))
=======
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (cols [0]) (cols [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (cols [1]))]))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (cols [0]) (cols [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (cols [1]))]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (cols [0]) (cols [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (cols [1]))]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (SnapshotRead (MkNonEmpty (MkReadAccess (benchRel (pick s rels)) (PredRead (cols [0]) (cols [1])))
                              [MkReadAccess (benchRel (pick (lcg s) rels)) (KeyRead (cols [1]))]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
