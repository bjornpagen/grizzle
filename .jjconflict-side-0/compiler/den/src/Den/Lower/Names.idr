||| Den.Lower.Names: every name den mints for a flow, as closed sums. A name is the flow's stem followed by one word
||| of a sum, so a name is never spelt by string concatenation at a use site: the lowering and the programs name a
||| relation, an enumeration, a constraint or a program by its constructor, and `mint` is the one site that spells it.
|||
||| The census is by construction: within a namespace the words are distinct (`relationWordsDistinct` and the others,
||| proved by `Refl` over the whole sum, so a new constructor whose word repeats one fails to compile), and stems are
||| pairwise prefix-free (Den.Check's `DistinctStems`), so two names den mints in one namespace are equal only when
||| their flow and constructor are. A name past PostgreSQL's 63 bytes is refused at the flow (`NameTooLong`).
module Den.Lower.Names

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Den.Flow
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Den.Flow
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Den.Flow
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Den.Flow
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| den's relations of a flow's attempts (slice 1): a root's record, its tasks, each task's claims, each claim's one
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| end, a task's one result, and the next attempt an end that is not a result queues. Relations and programs share
||| the namespace `ProgramsAndRelations`, so relation words are nouns and program words are verbs.
public export
data DenRelation = RRoot | RTask | RClaim | RAttemptEnd | RResult | RRequeue

public export
denRelations : List DenRelation
denRelations = [RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| end, a task's one result, the next attempt an end that is not a result queues, and a task's spent ends counted
||| (derived, the retry ladder's input). Relations and programs share
||| the namespace `ProgramsAndRelations`, so relation words are nouns and program words are verbs.
public export
data DenRelation = RRoot | RTask | RClaim | RAttemptEnd | RResult | RRequeue | RSpent | RAdmission | RPending | RGroup | RMember
  | RSeat | RSeatRelease | RSeatOpen | RSeatFreed | RPausing | RResumption | RPaused | RKindUses | RPausedKind | RAwaiting
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  | RSlot | RHold | RHoldRelease | RFreeFirst | RFreeAgain | RFirstFree | RKindNeeds | RStarved | RRootTargets | RPausedRoot | RLease | RReadyFirst | RReadyAgain | RUnadmitted

public export
denRelations : List DenRelation
denRelations = [RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue, RSpent, RAdmission, RPending, RGroup, RMember, RSeat, RSeatRelease, RSeatOpen, RSeatFreed, RPausing, RResumption, RPaused, RKindUses, RPausedKind, RAwaiting, RSlot, RHold, RHoldRelease, RFreeFirst, RFreeAgain, RFirstFree, RKindNeeds, RStarved, RRootTargets, RPausedRoot, RLease, RReadyFirst, RReadyAgain, RUnadmitted]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  | RSlot | RHold | RHoldRelease | RFreeFirst | RFreeAgain | RFirstFree | RKindNeeds | RStarved | RRootTargets | RPausedRoot | RLease | RReadyFirst | RReadyAgain | RUnadmitted | ROpen

public export
denRelations : List DenRelation
denRelations = [RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue, RSpent, RAdmission, RPending, RGroup, RMember, RSeat, RSeatRelease, RSeatOpen, RSeatFreed, RPausing, RResumption, RPaused, RKindUses, RPausedKind, RAwaiting, RSlot, RHold, RHoldRelease, RFreeFirst, RFreeAgain, RFirstFree, RKindNeeds, RStarved, RRootTargets, RPausedRoot, RLease, RReadyFirst, RReadyAgain, RUnadmitted, ROpen]
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | RSlot | RHold | RHoldRelease | RFreeFirst | RFreeAgain | RFirstFree | RKindNeeds | RStarved | RRootTargets | RPausedRoot | RLease | RReadyFirst | RReadyAgain | RUnadmitted | ROpen | REnded

public export
denRelations : List DenRelation
denRelations = [RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue, RSpent, RAdmission, RPending, RGroup, RMember, RSeat, RSeatRelease, RSeatOpen, RSeatFreed, RPausing, RResumption, RPaused, RKindUses, RPausedKind, RAwaiting, RSlot, RHold, RHoldRelease, RFreeFirst, RFreeAgain, RFirstFree, RKindNeeds, RStarved, RRootTargets, RPausedRoot, RLease, RReadyFirst, RReadyAgain, RUnadmitted, ROpen, REnded]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
relationWord : DenRelation -> String
relationWord RRoot = "Root"
relationWord RTask = "Task"
relationWord RClaim = "Claim"
relationWord RAttemptEnd = "AttemptEnd"
relationWord RResult = "Result"
relationWord RRequeue = "Requeue"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| den's enumerated types of a flow: its task kinds, its root kinds, and how an attempt ended.
public export
data DenEnumeration = ETaskKind | ERootKind | EHow

public export
denEnumerations : List DenEnumeration
denEnumerations = [ETaskKind, ERootKind, EHow]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationWord RSpent = "Spent"
relationWord RAdmission = "Admission"
relationWord RPending = "Pending"
relationWord RGroup = "Group"
relationWord RMember = "Member"
relationWord RSeat = "Seat"
relationWord RSeatRelease = "SeatRelease"
relationWord RSeatOpen = "SeatOpen"
relationWord RSeatFreed = "SeatFreed"
relationWord RPausing = "Pausing"
relationWord RResumption = "Resumption"
relationWord RPaused = "Paused"
relationWord RKindUses = "KindUses"
relationWord RPausedKind = "PausedKind"
relationWord RAwaiting = "Awaiting"
relationWord RSlot = "Slot"
relationWord RHold = "Hold"
relationWord RHoldRelease = "HoldRelease"
relationWord RFreeFirst = "FreeFirstSlot"
relationWord RFreeAgain = "FreeAgainSlot"
relationWord RFirstFree = "FirstFreeSlot"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
relationWord REnded = "Ended"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationWord RKindNeeds = "KindNeeds"
relationWord RStarved = "Starved"
relationWord RRootTargets = "RootTargets"
relationWord RPausedRoot = "PausedRoot"
relationWord RLease = "Lease"
relationWord RReadyFirst = "ReadyFirst"
relationWord RReadyAgain = "ReadyAgain"
relationWord RUnadmitted = "Unadmitted"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

||| den's enumerated types of a flow: its task kinds, its root kinds, and how an attempt ended.
public export
data DenEnumeration = ETaskKind | ERootKind | EHow | EAdmission | EGroupKind | EPauseTarget | EResource | EStandingAdmission | EStandingFinish

public export
denEnumerations : List DenEnumeration
denEnumerations = [ETaskKind, ERootKind, EHow, EAdmission, EGroupKind, EPauseTarget, EResource, EStandingAdmission, EStandingFinish]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationWord ROpen = "Open"

||| den's enumerated types of a flow: its task kinds, its root kinds, and how an attempt ended.
public export
data DenEnumeration = ETaskKind | ERootKind | EHow | EAdmission | EGroupKind | EPauseTarget | EResource | EStandingAdmission | EStandingFinish | EFlow

public export
denEnumerations : List DenEnumeration
denEnumerations = [ETaskKind, ERootKind, EHow, EAdmission, EGroupKind, EPauseTarget, EResource, EStandingAdmission, EStandingFinish, EFlow]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
enumerationWord : DenEnumeration -> String
enumerationWord ETaskKind = "TaskKind"
enumerationWord ERootKind = "RootKind"
enumerationWord EHow = "How"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
enumerationWord EAdmission = "AdmissionOutcome"
enumerationWord EGroupKind = "GroupKind"
enumerationWord EPauseTarget = "PauseTarget"
enumerationWord EResource = "Resource"
enumerationWord EStandingAdmission = "StandingAdmission"
enumerationWord EStandingFinish = "StandingFinish"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
enumerationWord EFlow = "Flow"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
enumerationWord EFlow = "Flow"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
enumerationWord EFlow = "Flow"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| den's named constraints of a flow's attempts. Each is named so a program can classify the one it raised by name
||| (Den.Lower.Schema's `conflicts`), never by the relation it stands on.
public export
data DenConstraint
  = CTaskOfRoot | CClaimOfTask | CClaimAfterEnd | CClaimLease | CEndOfClaim | CResultOfEnd | CRequeueOfEnd
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | CRequeueNext
=======
  | CRequeueNext | CRootAdmitted | CGroupOfRoot | CGroupParent | CGroupFinish | CMemberOfTask | CMemberOfGroup | CResultKind
  | CSeatOfRoot | CSeatTurn | CSeatAfterRelease | CReleaseOfSeat | CReleaseNext | CReleaseNextKey
  | CResumptionOfPausing | CPausingAfterResumption | CResumptionNext | CResumptionNextKey
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:.jjconflict-side-0/compiler/den/src/Den/Lower/Names.idr
  | CHoldTurn | CHoldAfterRelease | CHoldReleaseOf | CHoldReleaseNext | CHoldReleaseNextKey | CHoldOfClaim | CClaimOnce | CLeaseOfClaim | CLeaseKind | CLeaseOnce | CRequeueKind | CPausedPausing
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  | CHoldTurn | CHoldAfterRelease | CHoldReleaseOf | CHoldReleaseNext | CHoldReleaseNextKey | CHoldOfClaim | CLeaseOfClaim | CLeaseKind | CRequeueKind | CPausedPausing
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/den/src/Den/Lower/Names.idr
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | CRequeueNext | CRootAdmitted | CGroupOfRoot | CGroupParent | CGroupFinish | CMemberOfTask | CMemberOfGroup | CResultKind
  | CSeatOfRoot | CSeatTurn | CSeatAfterRelease | CReleaseOfSeat | CReleaseNext | CReleaseNextKey
  | CResumptionOfPausing | CPausingAfterResumption | CResumptionNext | CResumptionNextKey
  | CHoldTurn | CHoldAfterRelease | CHoldReleaseOf | CHoldReleaseNext | CHoldReleaseNextKey | CHoldOfClaim | CLeaseOfClaim | CLeaseKind | CRequeueKind | CPausedPausing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
denConstraints : List DenConstraint
denConstraints =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [CTaskOfRoot, CClaimOfTask, CClaimAfterEnd, CClaimLease, CEndOfClaim, CResultOfEnd, CRequeueOfEnd, CRequeueNext]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  [ CTaskOfRoot, CClaimOfTask, CClaimAfterEnd, CClaimLease, CEndOfClaim, CResultOfEnd, CRequeueOfEnd, CRequeueNext
  , CRootAdmitted, CGroupOfRoot, CGroupParent, CGroupFinish, CMemberOfTask, CMemberOfGroup, CResultKind
  , CSeatOfRoot, CSeatTurn, CSeatAfterRelease, CReleaseOfSeat, CReleaseNext, CReleaseNextKey
  , CResumptionOfPausing, CPausingAfterResumption, CResumptionNext, CResumptionNextKey
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:.jjconflict-side-0/compiler/den/src/Den/Lower/Names.idr
  , CHoldTurn, CHoldAfterRelease, CHoldReleaseOf, CHoldReleaseNext, CHoldReleaseNextKey, CHoldOfClaim, CClaimOnce, CLeaseOfClaim, CLeaseKind, CLeaseOnce, CRequeueKind, CPausedPausing ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  , CHoldTurn, CHoldAfterRelease, CHoldReleaseOf, CHoldReleaseNext, CHoldReleaseNextKey, CHoldOfClaim, CLeaseOfClaim, CLeaseKind, CRequeueKind, CPausedPausing ]
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/den/src/Den/Lower/Names.idr
=======
  , CHoldTurn, CHoldAfterRelease, CHoldReleaseOf, CHoldReleaseNext, CHoldReleaseNextKey, CHoldOfClaim, CLeaseOfClaim, CLeaseKind, CRequeueKind, CPausedPausing ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , CHoldTurn, CHoldAfterRelease, CHoldReleaseOf, CHoldReleaseNext, CHoldReleaseNextKey, CHoldOfClaim, CLeaseOfClaim, CLeaseKind, CRequeueKind, CPausedPausing ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , CHoldTurn, CHoldAfterRelease, CHoldReleaseOf, CHoldReleaseNext, CHoldReleaseNextKey, CHoldOfClaim, CLeaseOfClaim, CLeaseKind, CRequeueKind, CPausedPausing ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
constraintWord : DenConstraint -> String
constraintWord CTaskOfRoot = "TaskOfRoot"
constraintWord CClaimOfTask = "ClaimOfTask"
constraintWord CClaimAfterEnd = "ClaimAfterEnd"
constraintWord CClaimLease = "ClaimLease"
constraintWord CEndOfClaim = "EndOfClaim"
constraintWord CResultOfEnd = "ResultOfEnd"
constraintWord CRequeueOfEnd = "RequeueOfEnd"
constraintWord CRequeueNext = "RequeueNext"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| den's programs of a flow's attempts: claim a task's next attempt, end the claimed attempt with a result (done or
||| failed) or requeued (spent, transient, later, fenced), and lapse an attempt whose lease ran out.
public export
data DenProgram = PClaim | PCommit | PFail | PRequeue | PLapse

public export
denPrograms : List DenProgram
denPrograms = [PClaim, PCommit, PFail, PRequeue, PLapse]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
constraintWord CRootAdmitted = "RootAdmitted"
constraintWord CGroupOfRoot = "GroupOfRoot"
constraintWord CGroupParent = "GroupParent"
constraintWord CGroupFinish = "GroupFinish"
constraintWord CMemberOfTask = "MemberOfTask"
constraintWord CMemberOfGroup = "MemberOfGroup"
constraintWord CResultKind = "ResultKind"
constraintWord CSeatOfRoot = "SeatOfRoot"
constraintWord CSeatTurn = "SeatTurn"
constraintWord CSeatAfterRelease = "SeatAfterRelease"
constraintWord CReleaseOfSeat = "ReleaseOfSeat"
constraintWord CReleaseNext = "ReleaseNext"
constraintWord CReleaseNextKey = "ReleaseNextKey"
constraintWord CResumptionOfPausing = "ResumptionOfPausing"
constraintWord CPausingAfterResumption = "PausingAfterResumption"
constraintWord CResumptionNext = "ResumptionNext"
constraintWord CResumptionNextKey = "ResumptionNextKey"
constraintWord CHoldTurn = "HoldTurn"
constraintWord CHoldAfterRelease = "HoldAfterRelease"
constraintWord CHoldReleaseOf = "HoldReleaseOf"
constraintWord CHoldReleaseNext = "HoldReleaseNext"
constraintWord CHoldReleaseNextKey = "HoldReleaseNextKey"
constraintWord CHoldOfClaim = "HoldOfClaim"
constraintWord CLeaseOfClaim = "LeaseOfClaim"
constraintWord CLeaseKind = "LeaseKind"
constraintWord CRequeueKind = "RequeueKind"
constraintWord CPausedPausing = "PausedPausing"

||| den's fixed programs of a flow: claim a task's next attempt, fail the claimed attempt, requeue it: spent (due at
||| the retry ladder's rung), or transient, later or fenced (due after the delay asked); lapse an attempt whose lease
||| ran out; admit pending requests; and spawn each root's finish once nothing of it is unfinished. A done end is each
||| task kind's own commit (`<stem>Commit<Kind>[<Tag>]`, Programs), which writes its output and spawns its edges.
public export
data DenProgram = PClaim | PFail | PSpend | PRequeue | PLapse | PAdmit | PFinish | PPause | PResume

public export
denPrograms : List DenProgram
denPrograms = [PClaim, PFail, PSpend, PRequeue, PLapse, PAdmit, PFinish, PPause, PResume]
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

public export
programWord : DenProgram -> String
programWord PClaim = "ClaimAttempt"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
programWord PCommit = "CommitAttempt"
programWord PFail = "FailAttempt"
programWord PRequeue = "RequeueAttempt"
programWord PLapse = "LapseAttempt"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
programWord PFail = "FailAttempt"
programWord PSpend = "SpendAttempt"
programWord PRequeue = "RequeueAttempt"
programWord PLapse = "LapseAttempt"
programWord PAdmit = "AdmitRoots"
programWord PFinish = "FinishGroups"
programWord PPause = "Pause"
programWord PResume = "Resume"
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

||| Every word of a list distinct, ignoring case, as PostgreSQL compares an unquoted identifier.
||| A word as PostgreSQL compares an unquoted identifier: ASCII letters in lower case.
public export
caseless : String -> String
caseless s = pack (map toLower (unpack s))

public export
distinctWords : List String -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
distinctWords [] = True
distinctWords (w :: ws) = if occurs ws then False else distinctWords ws
  where
    occurs : List String -> Bool
    occurs [] = False
    occurs (v :: vs) = if caseless v == caseless w then True else occurs vs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
distinctWords ws = distinct (map caseless ws)
  where
    -- each word folded once, then compared as it stands
    distinct : List String -> Bool
    distinct [] = True
    distinct (v :: vs) = if elem v vs then False else distinct vs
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

-- Each census list holds every constructor of its sum: the match is total, so a new constructor fails to compile
-- until it joins its list, and so its word joins the distinctness proofs below.
export
inRelations : (r : DenRelation) -> Elem r Names.denRelations
inRelations RRoot = Here
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inRelations RTask = There Here
inRelations RClaim = There (There Here)
inRelations RAttemptEnd = There (There (There Here))
inRelations RResult = There (There (There (There Here)))
inRelations RRequeue = There (There (There (There (There Here))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inRelations RTask = There (Here)
inRelations RClaim = There (There (Here))
inRelations RAttemptEnd = There (There (There (Here)))
inRelations RResult = There (There (There (There (Here))))
inRelations RRequeue = There (There (There (There (There (Here)))))
inRelations RSpent = There (There (There (There (There (There (Here))))))
inRelations RAdmission = There (There (There (There (There (There (There (Here)))))))
inRelations RPending = There (There (There (There (There (There (There (There (Here))))))))
inRelations RGroup = There (There (There (There (There (There (There (There (There (Here)))))))))
inRelations RMember = There (There (There (There (There (There (There (There (There (There (Here))))))))))
inRelations RSeat = There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))
inRelations RSeatRelease = There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))
inRelations RSeatOpen = There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))
inRelations RSeatFreed = There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))
inRelations RPausing = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))
inRelations RResumption = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))
inRelations RPaused = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))
inRelations RKindUses = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))
inRelations RPausedKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))
inRelations RAwaiting = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))
inRelations RSlot = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))
inRelations RHold = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))
inRelations RHoldRelease = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))
inRelations RFreeFirst = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
inRelations RFreeAgain = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))
inRelations RFirstFree = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))
inRelations RKindNeeds = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))
inRelations RStarved = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))
inRelations RRootTargets = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))
inRelations RPausedRoot = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))
inRelations RLease = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))
inRelations RReadyFirst = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))
inRelations RReadyAgain = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))
inRelations RUnadmitted = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
inRelations ROpen = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inRelations ROpen = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inRelations ROpen = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))
inRelations REnded = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
inEnumerations : (e : DenEnumeration) -> Elem e Names.denEnumerations
inEnumerations ETaskKind = Here
inEnumerations ERootKind = There Here
inEnumerations EHow = There (There Here)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inEnumerations EAdmission = There (There (There Here))
inEnumerations EGroupKind = There (There (There (There Here)))
inEnumerations EPauseTarget = There (There (There (There (There (Here)))))
inEnumerations EResource = There (There (There (There (There (There (Here))))))
inEnumerations EStandingAdmission = There (There (There (There (There (There (There (Here)))))))
inEnumerations EStandingFinish = There (There (There (There (There (There (There (There (Here))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
inEnumerations EFlow = There (There (There (There (There (There (There (There (There (Here)))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inEnumerations EFlow = There (There (There (There (There (There (There (There (There (Here)))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inEnumerations EFlow = There (There (There (There (There (There (There (There (There (Here)))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
inConstraints : (c : DenConstraint) -> Elem c Names.denConstraints
inConstraints CTaskOfRoot = Here
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inConstraints CClaimOfTask = There Here
inConstraints CClaimAfterEnd = There (There Here)
inConstraints CClaimLease = There (There (There Here))
inConstraints CEndOfClaim = There (There (There (There Here)))
inConstraints CResultOfEnd = There (There (There (There (There Here))))
inConstraints CRequeueOfEnd = There (There (There (There (There (There Here)))))
inConstraints CRequeueNext = There (There (There (There (There (There (There Here))))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inConstraints CClaimOfTask = There (Here)
inConstraints CClaimAfterEnd = There (There (Here))
inConstraints CClaimLease = There (There (There (Here)))
inConstraints CEndOfClaim = There (There (There (There (Here))))
inConstraints CResultOfEnd = There (There (There (There (There (Here)))))
inConstraints CRequeueOfEnd = There (There (There (There (There (There (Here))))))
inConstraints CRequeueNext = There (There (There (There (There (There (There (Here)))))))
inConstraints CRootAdmitted = There (There (There (There (There (There (There (There (Here))))))))
inConstraints CGroupOfRoot = There (There (There (There (There (There (There (There (There (Here)))))))))
inConstraints CGroupParent = There (There (There (There (There (There (There (There (There (There (Here))))))))))
inConstraints CGroupFinish = There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))
inConstraints CMemberOfTask = There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))
inConstraints CMemberOfGroup = There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))
inConstraints CResultKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))
inConstraints CSeatOfRoot = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))
inConstraints CSeatTurn = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))
inConstraints CSeatAfterRelease = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))
inConstraints CReleaseOfSeat = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))
inConstraints CReleaseNext = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))
inConstraints CReleaseNextKey = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))
inConstraints CResumptionOfPausing = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))
inConstraints CPausingAfterResumption = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))
inConstraints CResumptionNext = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))
inConstraints CResumptionNextKey = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
inConstraints CHoldTurn = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))
inConstraints CHoldAfterRelease = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))
inConstraints CHoldReleaseOf = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))
inConstraints CHoldReleaseNext = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))
inConstraints CHoldReleaseNextKey = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))
inConstraints CHoldOfClaim = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:.jjconflict-side-0/compiler/den/src/Den/Lower/Names.idr
inConstraints CClaimOnce = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))
inConstraints CLeaseOfClaim = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))
inConstraints CLeaseKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))
inConstraints CPausedPausing = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))
inConstraints CRequeueKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))
inConstraints CLeaseOnce = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inConstraints CLeaseOfClaim = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))
inConstraints CLeaseKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))
inConstraints CPausedPausing = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))
inConstraints CRequeueKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/den/src/Den/Lower/Names.idr
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
inPrograms : (p : DenProgram) -> Elem p Names.denPrograms
inPrograms PClaim = Here
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inPrograms PCommit = There Here
inPrograms PFail = There (There Here)
inPrograms PRequeue = There (There (There Here))
inPrograms PLapse = There (There (There (There Here)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inPrograms PFail = There Here
inPrograms PSpend = There (There Here)
inPrograms PRequeue = There (There (There Here))
inPrograms PLapse = There (There (There (There Here)))
inPrograms PAdmit = There (There (There (There (There Here))))
inPrograms PFinish = There (There (There (There (There (There Here)))))
inPrograms PPause = There (There (There (There (There (There (There (Here)))))))
inPrograms PResume = There (There (There (There (There (There (There (There (Here))))))))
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

-- The census: relations and programs share a namespace, so their words together are distinct.
export
relationAndProgramWordsDistinct : Names.distinctWords (map Names.relationWord Names.denRelations ++ map Names.programWord Names.denPrograms) = True
relationAndProgramWordsDistinct = Refl

export
enumerationWordsDistinct : Names.distinctWords (map Names.enumerationWord Names.denEnumerations) = True
enumerationWordsDistinct = Refl

export
constraintWordsDistinct : Names.distinctWords (map Names.constraintWord Names.denConstraints) = True
constraintWordsDistinct = Refl

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Columns ------------------------------------------------------------------------------------------------------------

||| Every column den itself declares, on its fixed relations and beside an author's fields on the relations it composes
||| per flow. A den module names a column by its constructor; `colName` is its one spelling.
public export
data DenCol
  = ColRoot | ColTask | ColKind | ColAt | ColDue | ColAttempt | ColUntil | ColHow | ColOutcome | ColNext | ColHolder
  | ColSpent | ColGroup | ColParent | ColFinish | ColKey | ColPosition | ColPrior | ColValue | ColSeat | ColTurn | ColTarget | ColResource | ColSlot
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  | ColFlow
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | ColFlow
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | ColFlow
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
denCols : List DenCol
denCols =
  [ ColRoot, ColTask, ColKind, ColAt, ColDue, ColAttempt, ColUntil, ColHow, ColOutcome, ColNext, ColHolder, ColSpent
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , ColGroup, ColParent, ColFinish, ColKey, ColPosition, ColPrior, ColValue, ColSeat, ColTurn, ColTarget, ColResource, ColSlot ]
=======
  , ColGroup, ColParent, ColFinish, ColKey, ColPosition, ColPrior, ColValue, ColSeat, ColTurn, ColTarget, ColResource, ColSlot
  , ColFlow ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , ColGroup, ColParent, ColFinish, ColKey, ColPosition, ColPrior, ColValue, ColSeat, ColTurn, ColTarget, ColResource, ColSlot
  , ColFlow ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , ColGroup, ColParent, ColFinish, ColKey, ColPosition, ColPrior, ColValue, ColSeat, ColTurn, ColTarget, ColResource, ColSlot
  , ColFlow ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
colName : DenCol -> Name
colName ColRoot = MkName "root" Refl
colName ColTask = MkName "task" Refl
colName ColKind = MkName "kind" Refl
colName ColAt = MkName "at" Refl
colName ColDue = MkName "due" Refl
colName ColAttempt = MkName "attempt" Refl
colName ColUntil = MkName "until" Refl
colName ColHow = MkName "how" Refl
colName ColOutcome = MkName "outcome" Refl
colName ColNext = MkName "next" Refl
colName ColHolder = MkName "holder" Refl
colName ColSpent = MkName "spent" Refl
colName ColGroup = MkName "group" Refl
colName ColParent = MkName "parent" Refl
colName ColFinish = MkName "finish" Refl
colName ColKey = MkName "key" Refl
colName ColPosition = MkName "position" Refl
colName ColPrior = MkName "prior" Refl
colName ColValue = MkName "value" Refl
colName ColSeat = MkName "seat" Refl
colName ColTurn = MkName "turn" Refl
colName ColTarget = MkName "target" Refl
colName ColResource = MkName "resource" Refl
colName ColSlot = MkName "slot" Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
colName ColFlow = MkName "flow" Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
colName ColFlow = MkName "flow" Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
colName ColFlow = MkName "flow" Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
inCols : (c : DenCol) -> Elem c Names.denCols
inCols ColRoot = Here
inCols ColTask = There Here
inCols ColKind = There (There Here)
inCols ColAt = There (There (There Here))
inCols ColDue = There (There (There (There Here)))
inCols ColAttempt = There (There (There (There (There Here))))
inCols ColUntil = There (There (There (There (There (There Here)))))
inCols ColHow = There (There (There (There (There (There (There Here))))))
inCols ColOutcome = There (There (There (There (There (There (There (There Here)))))))
inCols ColNext = There (There (There (There (There (There (There (There (There Here))))))))
inCols ColHolder = There (There (There (There (There (There (There (There (There (There Here)))))))))
inCols ColSpent = There (There (There (There (There (There (There (There (There (There (There Here))))))))))
inCols ColGroup = There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))
inCols ColParent = There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))
inCols ColFinish = There (There (There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))))
inCols ColKey = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))))
inCols ColPosition = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))))))
inCols ColPrior = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))))))
inCols ColValue = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))))))))
inCols ColSeat = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))
inCols ColTurn = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))
inCols ColTarget = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))
inCols ColResource = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))
inCols ColSlot = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
inCols ColFlow = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inCols ColFlow = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inCols ColFlow = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
colWordsDistinct : Names.distinctWords (map (\c => (Names.colName c).text) Names.denCols) = True
colWordsDistinct = Refl

||| The relations den composes per flow, by the columns den declares on them beside an author's fields: a given root's
||| request (its key its own), a derived root's (its key the author's fields), a task's or a group's input, a kind's
||| value (output or typed failure), a sequence field's rows, a commit's relation parameter of a sequence's rows (of
||| tuples, or of values), and a tagged field's arm.
public export
data ComposedShape
  = SGivenRequest | SDerivedRequest | STaskInput | SGroupInput | SValueOwner | SSeq | SGroupSeq | SRootSeq | SSeqParam | SSeqValueParam | SArm

public export
composedShapes : List ComposedShape
composedShapes = [SGivenRequest, SDerivedRequest, STaskInput, SGroupInput, SValueOwner, SSeq, SGroupSeq, SRootSeq, SSeqParam, SSeqValueParam, SArm]

||| A relation of den's by what fixes its own columns: one of den's fixed relations, or a shape it composes.
public export
data RelShape = Fixed DenRelation | Composed ComposedShape

public export
relShapes : List RelShape
relShapes = map Fixed Names.denRelations ++ map Composed Names.composedShapes

public export
composedCols : ComposedShape -> NonEmpty DenCol
composedCols SGivenRequest = MkNonEmpty ColRoot [ColKey]
composedCols SDerivedRequest = MkNonEmpty ColRoot []
composedCols STaskInput = MkNonEmpty ColRoot [ColTask]
composedCols SGroupInput = MkNonEmpty ColRoot [ColGroup]
composedCols SValueOwner = MkNonEmpty ColRoot [ColTask]
composedCols SSeq = MkNonEmpty ColRoot [ColTask, ColPosition, ColPrior]
composedCols SGroupSeq = MkNonEmpty ColRoot [ColGroup, ColPosition, ColPrior]
composedCols SRootSeq = MkNonEmpty ColRoot [ColKey, ColPosition, ColPrior]
composedCols SSeqParam = MkNonEmpty ColPosition [ColPrior]
composedCols SSeqValueParam = MkNonEmpty ColPosition [ColPrior, ColValue]
composedCols SArm = MkNonEmpty ColRoot [ColTask]

||| Each relation's own columns, in its heading's order: the one table both its declaration (Den.Lower.Schema's
||| `heading`, which maps over it) and every reference to its columns (`HasCol`) are read from.
public export
relCols : RelShape -> NonEmpty DenCol
relCols (Fixed RRoot) = MkNonEmpty ColRoot [ColKind, ColAt]
relCols (Fixed RTask) = MkNonEmpty ColRoot [ColTask, ColKind, ColDue]
relCols (Fixed RClaim) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColHolder, ColAt, ColUntil]
relCols (Fixed RAttemptEnd) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColHow, ColAt]
relCols (Fixed RResult) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColOutcome, ColKind]
relCols (Fixed RRequeue) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColKind, ColDue, ColNext]
relCols (Fixed RSpent) = MkNonEmpty ColRoot [ColTask, ColSpent]
relCols (Fixed RAdmission) = MkNonEmpty ColRoot [ColOutcome, ColAt]
relCols (Fixed RPending) = MkNonEmpty ColRoot [ColGroup]
relCols (Fixed RGroup) = MkNonEmpty ColRoot [ColGroup, ColKind, ColParent, ColFinish]
relCols (Fixed RMember) = MkNonEmpty ColRoot [ColTask, ColGroup]
relCols (Fixed RSeat) = MkNonEmpty ColRoot [ColKind, ColSeat, ColTurn, ColAt]
relCols (Fixed RSeatRelease) = MkNonEmpty ColKind [ColSeat, ColTurn, ColNext]
relCols (Fixed RSeatOpen) = MkNonEmpty ColRoot [ColKind, ColSeat, ColTurn]
relCols (Fixed RSeatFreed) = MkNonEmpty ColKind [ColSeat, ColTurn, ColNext]
relCols (Fixed RPausing) = MkNonEmpty ColTarget [ColTurn, ColAt]
relCols (Fixed RResumption) = MkNonEmpty ColTarget [ColTurn, ColNext, ColAt]
relCols (Fixed RPaused) = MkNonEmpty ColTarget [ColTurn]
relCols (Fixed RKindUses) = MkNonEmpty ColKind [ColTarget]
relCols (Fixed RPausedKind) = MkNonEmpty ColKind []
relCols (Fixed RAwaiting) = MkNonEmpty ColRoot [ColTask]
relCols (Fixed RSlot) = MkNonEmpty ColResource [ColSlot]
relCols (Fixed RHold) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColResource, ColSlot, ColTurn, ColAt]
relCols (Fixed RHoldRelease) = MkNonEmpty ColResource [ColSlot, ColTurn, ColNext]
relCols (Fixed RFreeFirst) = MkNonEmpty ColResource [ColSlot]
relCols (Fixed RFreeAgain) = MkNonEmpty ColResource [ColSlot, ColTurn, ColNext]
relCols (Fixed RFirstFree) = MkNonEmpty ColResource [ColSlot, ColTurn]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
relCols (Fixed REnded) = MkNonEmpty ColHow []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relCols (Fixed RKindNeeds) = MkNonEmpty ColKind [ColResource]
relCols (Fixed RStarved) = MkNonEmpty ColKind []
relCols (Fixed RRootTargets) = MkNonEmpty ColKind [ColTarget]
relCols (Fixed RPausedRoot) = MkNonEmpty ColRoot []
relCols (Fixed RLease) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColKind, ColHolder, ColUntil]
relCols (Fixed RReadyFirst) = MkNonEmpty ColRoot [ColTask, ColKind, ColDue]
relCols (Fixed RUnadmitted) = MkNonEmpty ColRoot [ColKind]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
relCols (Fixed ROpen) = MkNonEmpty ColRoot [ColFlow]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
relCols (Fixed ROpen) = MkNonEmpty ColRoot [ColFlow]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
relCols (Fixed ROpen) = MkNonEmpty ColRoot [ColFlow]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relCols (Fixed RReadyAgain) = MkNonEmpty ColRoot [ColTask, ColAttempt, ColKind, ColDue]
relCols (Composed s) = composedCols s

||| No relation declares a column twice.
export
relColsDistinct : all (\s => Names.distinctWords (map (\c => (Names.colName c).text) (neToList (Names.relCols s)))) Names.relShapes = True
relColsDistinct = Refl

||| Relation `s` declares column `c`: an erased membership in its heading, found by `auto` at each literal use.
public export
HasCol : RelShape -> DenCol -> Type
HasCol s c = Elem c (neToList (relCols s))

||| A column of relation `s`: a reference to a column `s` lacks is not a value.
public export
data ColOf : RelShape -> Type where
  MkCol : (c : DenCol) -> {auto 0 ok : HasCol s c} -> ColOf s

public export
colOfName : ColOf s -> Name
colOfName (MkCol c) = colName c

export infixr 5 :+

||| A row's value for each column of a list, in its order (a relation's heading, read off `relCols`). Its constructors
||| are its own, never a list literal's: an overloaded `[...]` beside List's would be elaborated against every
||| alternative, nested.
public export
data AllCols : (DenCol -> Type) -> List DenCol -> Type where
  HNil : AllCols p []
  (:+) : p c -> AllCols p cs -> AllCols p (c :: cs)

-- Parameters and read-backs -------------------------------------------------------------------------------------------

||| den's own parameters of the programs it lowers, each one spelling (an end's output and its app commit's parameters
||| are an author's names, beside these).
public export
data DenParam = PRoot | PTask | PAttempt | PHolder | PLease | PDelay | PHow | PRequests | PLimit | PTarget

public export
denParams : List DenParam
denParams = [PRoot, PTask, PAttempt, PHolder, PLease, PDelay, PHow, PRequests, PLimit, PTarget]

public export
paramName : DenParam -> Name
paramName PRoot = MkName "root" Refl
paramName PTask = MkName "task" Refl
paramName PAttempt = MkName "attempt" Refl
paramName PHolder = MkName "holder" Refl
paramName PLease = MkName "lease" Refl
paramName PDelay = MkName "delay" Refl
paramName PHow = MkName "how" Refl
paramName PRequests = MkName "requests" Refl
paramName PLimit = MkName "limit" Refl
paramName PTarget = MkName "target" Refl

export
inParams : (p : DenParam) -> Elem p Names.denParams
inParams PRoot = Here
inParams PTask = There Here
inParams PAttempt = There (There Here)
inParams PHolder = There (There (There Here))
inParams PLease = There (There (There (There Here)))
inParams PDelay = There (There (There (There (There Here))))
inParams PHow = There (There (There (There (There (There Here)))))
inParams PRequests = There (There (There (There (There (There (There Here))))))
inParams PLimit = There (There (There (There (There (There (There (There (Here))))))))
inParams PTarget = There (There (There (There (There (There (There (There (There (Here)))))))))

export
paramWordsDistinct : Names.distinctWords (map (\p => (Names.paramName p).text) Names.denParams) = True
paramWordsDistinct = Refl

||| The read-backs of the claim program: the holder's unended claim, another's, the task's result, its next due.
public export
data ClaimChannel = RbClaimed | RbHeld | RbResulted | RbDue

public export
claimChannels : List ClaimChannel
claimChannels = [RbClaimed, RbHeld, RbResulted, RbDue]

public export
claimChannelName : ClaimChannel -> Name
claimChannelName RbClaimed = MkName "claimed" Refl
claimChannelName RbHeld = MkName "held" Refl
claimChannelName RbResulted = MkName "resulted" Refl
claimChannelName RbDue = MkName "due" Refl

export
inClaimChannels : (c : ClaimChannel) -> Elem c Names.claimChannels
inClaimChannels RbClaimed = Here
inClaimChannels RbHeld = There Here
inClaimChannels RbResulted = There (There Here)
inClaimChannels RbDue = There (There (There Here))

export
claimChannelWordsDistinct : Names.distinctWords (map (\c => (Names.claimChannelName c).text) Names.claimChannels) = True
claimChannelWordsDistinct = Refl

||| What every end reads back: the attempt's end, whoever made it.
public export
endedChannel : Name
endedChannel = MkName "ended" Refl

||| What a holder's end reads back when its lease had passed: its claim's `until` (the end wrote nothing).
public export
leaseLostChannel : Name
leaseLostChannel = MkName "leaseLost" Refl

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
||| The lock group of every root's graph, one per installation (not under a stem): keyed by the root, written once a
||| key (a retired root's graph never recurs).
public export
rootLockGroup : Name
rootLockGroup = MkName "DenRoot" Refl

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| PostgreSQL's longest identifier, NAMEDATALEN - 1 bytes.
nameBytes : Nat
nameBytes = 63

||| A flow's name for a word: its stem, then the word. A name past 63 bytes is refused at the flow's node; a minted
||| name is never empty (a stem is a `Name`), so `EmptyName` is the engine's own fault.
mint : (at : JsonPath) -> (stem : Name) -> (word : String) -> Outcome Name
mint at stem w =
  let text = stem.text ++ w in
  if utf8Length text > nameBytes then Refused (MkNonEmpty (MkRefusal (InDescription at) (NameTooLong text)) [])
  else case mkName text of
    IsName n => Done n
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    EmptyName => Internal (MkIce ("den minted an empty name from the stem " ++ stem.text))
=======
    EmptyName => Internal (MkIce InDenLower (Unadmitted (AdmittedName (SubjectNode at))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    EmptyName => Internal (MkIce InDenLower (Unadmitted (AdmittedName (SubjectNode at))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    EmptyName => Internal (MkIce InDenLower (Unadmitted (AdmittedName (SubjectNode at))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    EmptyName => Internal (MkIce InDenLower (Unadmitted (AdmittedName (SubjectNode at))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every name of one flow, minted once (`mintNames`, its one maker: the constructor is private), so the lowering and
||| its programs read them and never spell one.
export
record FlowNames where
  constructor MkFlowNames
  relationOf  : DenRelation -> Name
  enumerationOf: DenEnumeration -> Name
  constraintOf: DenConstraint -> Name
  programOf   : DenProgram -> Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Each sum's names, minted one by one and handed out by a total match on the constructor, so no lookup can miss.

relationNames : JsonPath -> Name -> Outcome (DenRelation -> Name)
relationNames at s =
  let m = \r => mint at s (relationWord r) in
  both (both (m RRoot) (m RTask)) (both (both (m RClaim) (m RAttemptEnd)) (both (m RResult) (m RRequeue)))
  `andThen` \((a, b), ((c, d), (e, f))) => Done (\r => case r of
    RRoot => a; RTask => b; RClaim => c; RAttemptEnd => d; RResult => e; RRequeue => f)

enumerationNames : JsonPath -> Name -> Outcome (DenEnumeration -> Name)
enumerationNames at s =
  let m = \e => mint at s (enumerationWord e) in
  both (m ETaskKind) (both (m ERootKind) (m EHow))
  `andThen` \(a, (b, c)) => Done (\e => case e of ETaskKind => a; ERootKind => b; EHow => c)

constraintNames : JsonPath -> Name -> Outcome (DenConstraint -> Name)
constraintNames at s =
  let m = \c => mint at s (constraintWord c) in
  both (both (both (m CTaskOfRoot) (m CClaimOfTask)) (both (m CClaimAfterEnd) (m CClaimLease)))
       (both (both (m CEndOfClaim) (m CResultOfEnd)) (both (m CRequeueOfEnd) (m CRequeueNext)))
  `andThen` \(((a, b), (c, d)), ((e, f), (g, h))) => Done (\k => case k of
    CTaskOfRoot => a; CClaimOfTask => b; CClaimAfterEnd => c; CClaimLease => d; CEndOfClaim => e
    CResultOfEnd => f; CRequeueOfEnd => g; CRequeueNext => h)

programNames : JsonPath -> Name -> Outcome (DenProgram -> Name)
programNames at s =
  let m = \p => mint at s (programWord p) in
  both (both (m PClaim) (m PCommit)) (both (m PFail) (both (m PRequeue) (m PLapse)))
  `andThen` \((a, b), (c, (d, e))) => Done (\p => case p of
    PClaim => a; PCommit => b; PFail => c; PRequeue => d; PLapse => e)
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The flow's lock group of its roots' graphs (`<stem>RootLock`).
  rootLockOf  : Name
  ||| The flow's lock group of its live roots (`<stem>OpenLock`), keyed by the flow: <stem>Open is mutable in it.
  openLockOf  : Name

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each sum's names, minted once over its census list and handed out by the constructor's membership in that list
-- (`inRelations` and the others), so no lookup can miss and no minting is hand-wired per constructor.

||| A name minted for each element of a list, in its order: its own constructors (never Nil and (::), so a list
||| literal is never elaborated against it).
data Minted : List a -> Type where
  MNone : Minted []
  MOne : Name -> Minted xs -> Minted (x :: xs)

||| Every element's name, minted in order; a refusal of any is the whole's.
mintAll : (a -> Outcome Name) -> (xs : List a) -> Outcome (Minted xs)
mintAll _ [] = Done MNone
mintAll m (x :: xs) = both (m x) (mintAll m xs) `andThen` \(n, ns) => Done (MOne n ns)

||| The name minted for an element, by its membership.
mintedAt : Elem x xs -> Minted xs -> Name
mintedAt Here (MOne n _) = n
mintedAt (There e) (MOne _ ns) = mintedAt e ns

relationNames : JsonPath -> Name -> Outcome (DenRelation -> Name)
relationNames at s = mintAll (\r => mint at s (relationWord r)) denRelations `andThen` \t => Done (\r => mintedAt (inRelations r) t)

enumerationNames : JsonPath -> Name -> Outcome (DenEnumeration -> Name)
enumerationNames at s = mintAll (\e => mint at s (enumerationWord e)) denEnumerations `andThen` \t => Done (\e => mintedAt (inEnumerations e) t)

constraintNames : JsonPath -> Name -> Outcome (DenConstraint -> Name)
constraintNames at s = mintAll (\c => mint at s (constraintWord c)) denConstraints `andThen` \t => Done (\c => mintedAt (inConstraints c) t)

programNames : JsonPath -> Name -> Outcome (DenProgram -> Name)
programNames at s = mintAll (\p => mint at s (programWord p)) denPrograms `andThen` \t => Done (\p => mintedAt (inPrograms p) t)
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

export
mintNames : (at : JsonPath) -> (stem : Name) -> Outcome FlowNames
mintNames at s =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  both (both (relationNames at s) (enumerationNames at s)) (both (constraintNames at s) (programNames at s))
  `andThen` \((r, e), (c, p)) => Done (MkFlowNames r e c p)
=======
  both (both (relationNames at s) (enumerationNames at s)) (both (both (constraintNames at s) (programNames at s)) (both (mint at s "RootLock") (mint at s "OpenLock")))
  `andThen` \((r, e), ((c, p), (l, o))) => Done (MkFlowNames r e c p l o)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  both (both (relationNames at s) (enumerationNames at s)) (both (both (constraintNames at s) (programNames at s)) (both (mint at s "RootLock") (mint at s "OpenLock")))
  `andThen` \((r, e), ((c, p), (l, o))) => Done (MkFlowNames r e c p l o)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  both (both (relationNames at s) (enumerationNames at s)) (both (both (constraintNames at s) (programNames at s)) (both (mint at s "RootLock") (mint at s "OpenLock")))
  `andThen` \((r, e), ((c, p), (l, o))) => Done (MkFlowNames r e c p l o)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
(.relation) : FlowNames -> DenRelation -> Name
(.relation) = relationOf

export
(.enumeration) : FlowNames -> DenEnumeration -> Name
(.enumeration) = enumerationOf

export
(.constraint) : FlowNames -> DenConstraint -> Name
(.constraint) = constraintOf

export
(.program) : FlowNames -> DenProgram -> Name
(.program) = programOf
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
(.rootLock) : FlowNames -> Name
(.rootLock) = rootLockOf

export
(.openLock) : FlowNames -> Name
(.openLock) = openLockOf
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Composed names ------------------------------------------------------------------------------------------------------

||| The word a root kind's request program begins with, after the stem: `<stem>Request<Root>`, one per commanded root.
public export
requestWord : String
requestWord = "Request"

||| No word of den's fixed relations and programs begins with the request word (ignoring case), so a request program's
||| name (`<stem>Request<Root>`) is none of theirs, whatever its root kind is called: the census of the shared
||| namespace extends to every root kind's request.
export
requestWordFresh : all (\w => not (isPrefixOf (unpack (Names.caseless Names.requestWord)) (unpack (Names.caseless w))))
                       (map Names.relationWord Names.denRelations ++ map Names.programWord Names.denPrograms) = True
requestWordFresh = Refl

||| A kind's own end: its done end, which writes its output and spawns its edges, or its typed failure, which writes
||| its error value and spawns nothing.
public export
data End = Commits | Fails

||| The declaration an input relation names: the relation, its inclusion in its owner (`...InputOf<Task|Group>`), its
||| owner's inclusion in it (`...InputHeld`).
public export
data InputPart = InputRelation | InputOfOwner | InputHeld

||| The declaration a value's owner relation names: the relation, its inclusion in the results (`...OfResult`), the
||| results' inclusion in it (`...Held`).
public export
data ValuePart = ValueRelation | ValueOfResult | ValueHeld

||| The declaration a sequence field names: its relation, within its owner (`...Of`), dense (`...Dense`), its prior
||| (`...Prior`).
public export
data SeqPart = SeqRelation | SeqOf | SeqDense | SeqPrior

||| The declaration a tagged field's arm names: its relation, its tag (`...Tag`), within its owner (`...Of`), held by
||| its owner (`...Held`).
public export
data ArmPart = ArmRelation | ArmTag | ArmOf | ArmHeld

||| Every name den composes for a flow from its kinds' and an author's names, by what it names: a commanded root's
||| request relation and request program; a node's input declarations; a kind's value (output or typed failure), its
||| sequence fields', its tagged field's enumeration and arms' declarations; a kind's end; a task's read. A name is
||| spelt by `composedWord` alone, from the kind's name the signatures hold at its index.
public export
data ComposedName : (0 s : FlowSigs) -> Type where
  RequestRelation : Fin (S s.nExtraRoots) -> ComposedName s
  RequestProgram : Fin (S s.nExtraRoots) -> ComposedName s
  ||| An exclusive root kind's contenders: each seat's pending request of least root, the one admission may seat.
  SeatContender : Fin (S s.nExtraRoots) -> ComposedName s
  InputDecl : NodeIx s -> InputPart -> ComposedName s
  ValueDecl : KindIx s -> PayloadRole -> ValuePart -> ComposedName s
  SeqDecl : KindIx s -> PayloadRole -> (field : Name) -> SeqPart -> ComposedName s
  TagEnumeration : KindIx s -> PayloadRole -> (field : Name) -> ComposedName s
  ArmDecl : KindIx s -> PayloadRole -> (field : Name) -> (tag : Name) -> ArmPart -> ComposedName s
  ||| A kind's end, by the arm it writes of each tagged field of its value, in field order (none for a value of no
  ||| tagged field): `<Commit|Fail><Kind><Arm1>..<Armn>`.
  EndProgram : KindIx s -> End -> (arms : List Name) -> ComposedName s
  ReadQuery : Fin s.nTasks -> (read : Name) -> ComposedName s
  ||| A task input's inclusion in a relation it is founded on (`<Task>InputFoundedOn<Relation>`).
  InputFounded : NodeIx s -> (relation : Name) -> ComposedName s
  ||| The declaration a node's input sequence field names (`<Node>Input<Field>`, then the part).
  InputSeqDecl : NodeIx s -> (field : Name) -> SeqPart -> ComposedName s
  ||| The endings of a finish's children of one kind (`<stem>Endings<Finish><Child>`) and the outputs of its done
  ||| children of that kind (`<stem>Outputs<Finish><Child>`).
  EndingsQuery : KindIx s -> NodeIx s -> ComposedName s
  ||| Where a root of a kind stands (`<stem>Standing<Root>`), and every root of the kind (`<stem>Roots<Root>`).
  StandingQuery : Fin (S s.nExtraRoots) -> ComposedName s
  RootsQuery : Fin (S s.nExtraRoots) -> ComposedName s
  OutputsQuery : KindIx s -> NodeIx s -> ComposedName s
  ||| The done children's rows of one arm of a tagged output field (`<stem>Outputs<Finish><Child><Field><Arm>`), and
  ||| their rows of an output sequence field (`<stem>Outputs<Finish><Child><Field>`).
  OutputsArmQuery : KindIx s -> NodeIx s -> (field : Name) -> (tag : Name) -> ComposedName s
  OutputsSeqQuery : KindIx s -> NodeIx s -> (field : Name) -> ComposedName s
  ||| The declaration a given root's request sequence field names (`<Root>Request<Field>`, then the part).
  RequestSeqDecl : Fin (S s.nExtraRoots) -> (field : Name) -> SeqPart -> ComposedName s
  ||| The tasks of a kind due and unclaimed, the earliest first, at most `limit` (`<stem>Due<Kind>`).
  DueQuery : KindIx s -> ComposedName s
  ||| The leases of a kind that passed, the earliest first, at most `limit` (`<stem>Expired<Kind>`).
  ExpiredQuery : KindIx s -> ComposedName s
  ||| The lock group of the flow's pause targets (`<stem>PauseLock`), keyed by the target: Paused is mutable in it.
  PauseLock : ComposedName s
  ||| The enumerated type den derives for a field of literal values (`den.values`): the name of the relation the field
  ||| is first declared in, then the field. Every field of the flow stating the same values, in the same order, takes
  ||| that one type (Payload.valuesOf), so a spawn binds one such field from another of its values as itself.
  FieldValues : ComposedName s -> (field : Name) -> ComposedName s

||| A camelCase field name with its first letter upper-cased, so it composes into a PascalCase name.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
capitalised : Name -> String
capitalised n = case unpack n.text of
  [] => ""
  (c :: cs) => pack (toUpper c :: cs)

||| The word of a value's role in the names of its declarations.
roleName : PayloadRole -> Name
roleName PayloadOutput = MkName "Output" Refl
roleName PayloadError = MkName "Error" Refl

||| The one spelling of a composed name, after the stem.
composedWord : (s : FlowSigs) -> ComposedName s -> String
composedWord s (RequestRelation i) = (rootAt s i).name.text ++ requestWord
composedWord s (RequestProgram i) = requestWord ++ (rootAt s i).name.text
composedWord s (SeatContender i) = (rootAt s i).name.text ++ "Contender"
composedWord s (InputDecl n p) =
  (nodeName s n).text ++ case p of
    InputRelation => "Input"
    InputOfOwner => "InputOf" ++ (case n of { TaskIx _ => "Task"; GroupIx _ => "Group" })
    InputHeld => "InputHeld"
composedWord s (ValueDecl k r p) =
  (kindName s k).text ++ (roleName r).text ++ case p of { ValueRelation => ""; ValueOfResult => "OfResult"; ValueHeld => "Held" }
composedWord s (SeqDecl k r f p) =
  (kindName s k).text ++ (roleName r).text ++ capitalised f
    ++ case p of { SeqRelation => ""; SeqOf => "Of"; SeqDense => "Dense"; SeqPrior => "Prior" }
composedWord s (TagEnumeration k r f) = (kindName s k).text ++ (roleName r).text ++ capitalised f
composedWord s (ArmDecl k r f t p) =
  (kindName s k).text ++ (roleName r).text ++ capitalised f ++ t.text
    ++ case p of { ArmRelation => ""; ArmTag => "Tag"; ArmOf => "Of"; ArmHeld => "Held" }
composedWord s (EndProgram k e a) =
  (case e of { Commits => "Commit"; Fails => "Fail" }) ++ (kindName s k).text
    ++ concatMap (.text) a
composedWord s (ReadQuery i r) = "Read" ++ (taskAt s i).name.text ++ capitalised r
composedWord s (StandingQuery i) = "Standing" ++ (rootAt s i).name.text
composedWord s (RootsQuery i) = "Roots" ++ (rootAt s i).name.text
composedWord s (EndingsQuery k n) = "Endings" ++ (kindName s k).text ++ (nodeName s n).text
composedWord s (OutputsQuery k n) = "Outputs" ++ (kindName s k).text ++ (nodeName s n).text
composedWord s (OutputsArmQuery k n fld t) = "Outputs" ++ (kindName s k).text ++ (nodeName s n).text ++ capitalised fld ++ t.text
composedWord s (OutputsSeqQuery k n fld) = "Outputs" ++ (kindName s k).text ++ (nodeName s n).text ++ capitalised fld
composedWord s (InputFounded n r) = (nodeName s n).text ++ "InputFoundedOn" ++ capitalised r
composedWord s (InputSeqDecl n fld p) =
  (nodeName s n).text ++ "Input" ++ capitalised fld
    ++ case p of { SeqRelation => ""; SeqOf => "Of"; SeqDense => "Dense"; SeqPrior => "Prior" }
composedWord s (RequestSeqDecl i fld p) =
  (rootAt s i).name.text ++ requestWord ++ capitalised fld
    ++ case p of { SeqRelation => ""; SeqOf => "Of"; SeqDense => "Dense"; SeqPrior => "Prior" }
composedWord s (DueQuery k) = "Due" ++ (kindName s k).text
composedWord s (ExpiredQuery k) = "Expired" ++ (kindName s k).text
composedWord s PauseLock = "PauseLock"
composedWord s (FieldValues c fld) = composedWord s c ++ capitalised fld

||| A name den composes for a flow, `<stem><word>`, refused past 63 bytes at the flow's node. Composition is not
||| injective (no separator, PascalCase boundaries shift), so injectivity is not claimed here: every name of a flow,
||| fixed or composed, passes its namespace's census (Programs.distinctNames: relations, programs, queries and
||| enumerations in one, as PostgreSQL's types and relations share pg_type; constraints in another), compared as
||| PostgreSQL compares unquoted identifiers, two that meet refused as Twice.
export
mintComposed : (at : JsonPath) -> (stem : Name) -> (s : FlowSigs) -> ComposedName s -> Outcome Name
mintComposed at stem s c = mint at stem (composedWord s c)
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
