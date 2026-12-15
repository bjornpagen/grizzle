||| Den.Lower.Forms: the census of a checked flow's forms the lowering does not lower yet, so none is ever dropped. Every
||| kind record of the checked flow (TaskKind, Finish, GroupKind, RootKind) is read here by its constructor, every field
||| named: a field the lowering lowers is named and passed over (its lowering cited), a field of a form it does not lower
||| yet yields that form, which `refusalOf` refuses by name. A new field of a kind does not compile here until it is
||| placed, so a form den adds is lowered or refused, never silently dropped (the bug class of awaits and resource
||| seats, which the lowering once ignored).
module Den.Lower.Forms

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow

%default total

||| A form of a checked flow that the lowering does not lower yet.
public export
data Form : Type where
  ||| A kind retried once (Programs' retryEnds fails it at its first requeueing end) that fails with a value, or
  ||| finishes an exclusive root: its once end would owe a typed failure, or a seat's release.
  RetryOnce : (kind : Name) -> Form
  ||| A kind waiting once (Programs' waitsOf fails it at its first asked requeue) that fails with a value, or finishes
  ||| an exclusive root: its once end would owe a typed failure, or a seat's release.
  WaitsOnce : (kind : Name) -> Form
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| A root admitted only when named flows are idle.
  IdleRoot : (root : Name) -> Form
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The refusal of a form, by name.
export
refusalOf : Form -> Unimplemented
refusalOf (RetryOnce k) = DenRetryOnce k
refusalOf (WaitsOnce k) = DenWaitsOnce k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
refusalOf (IdleRoot r) = DenIdleAtAdmission r
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether a kind finishes an exclusive root: its once end would owe the root's seat a release.
data Seating = NotSeated | SeatedFinish

||| A kind retried or waiting once is lowered (Programs' retryEnds, over retriesOf or waitsOf) unless it fails with a
||| value or finishes an exclusive root; `form` names which of the two it is.
onceForms : (Name -> Form) -> Name -> Failure -> Seating -> Again -> List Form
onceForms _ _ _ _ UntilSettled = []
onceForms form k (FailsWith _) _ Once = [form k]
onceForms form k NeverFails SeatedFinish Once = [form k]
onceForms _ _ NeverFails NotSeated Once = []

||| A task kind's forms. Lowered: input (Payload), output and failure (Payload, Programs' ends), retry, reads and their rows
||| (Reads), awaits (Programs' <P>Awaiting), founded (Payload's inclusion constraints), uses (Schema's pausing and resource holds), due (Spawn), commit (Programs' commitProgram).
taskForms : TaskKind -> List Form
taskForms (MkTaskKind n input0 output0 failure reads0 awaits0 founded0 uses retry waits due0 commit0) =
  onceForms RetryOnce n failure NotSeated retry ++ onceForms WaitsOnce n failure NotSeated waits

||| A finish's forms (`seat`: whether it finishes an exclusive root). Lowered: output and failure, uses, commit, retry.
finishForms : Seating -> Finish -> List Form
finishForms seat (MkFinishKind k output0 failure uses retry waits commit0) =
  onceForms RetryOnce k failure seat retry ++ onceForms WaitsOnce k failure seat waits

||| A group kind's forms. Lowered: input (Payload); its finish's own.
groupForms : GroupKind -> List Form
groupForms (MkGroupKind name0 input0 fin) = finishForms NotSeated fin

||| A root kind's forms. Lowered: entry (Request: given, derived, scheduled), input, exclusive (Schema's seats), window
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| (Admit); its finish's own; the idle precondition is not yet.
rootForms : RootKind -> List Form
rootForms (MkRootKind n entry0 input0 fin exclusive window0 pre) = finishForms (seating exclusive) fin ++ preForms pre
=======
||| (Admit); its finish's own, precondition (Admit's idleGates).
rootForms : RootKind -> List Form
rootForms (MkRootKind n entry0 input0 fin exclusive window0 pre0) = finishForms (seating exclusive) fin
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| (Admit); its finish's own, precondition (Admit's idleGates).
rootForms : RootKind -> List Form
rootForms (MkRootKind n entry0 input0 fin exclusive window0 pre0) = finishForms (seating exclusive) fin
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| (Admit); its finish's own, precondition (Admit's idleGates).
rootForms : RootKind -> List Form
rootForms (MkRootKind n entry0 input0 fin exclusive window0 pre0) = finishForms (seating exclusive) fin
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    seating : Exclusivity -> Seating
    seating NotExclusive = NotSeated
    seating (ExclusiveBy _ _) = SeatedFinish
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    preForms : Precondition -> List Form
    preForms Unconditional = []
    preForms (Idle _) = [IdleRoot n]
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every form of a flow the lowering does not lower yet, in its kinds' order: tasks, groups, roots.
export
formsOf : Flow -> List Form
formsOf f = concatMap taskForms (taskList f.sigs) ++ concatMap groupForms (groupList f.sigs)
            ++ concatMap rootForms (neToList (rootsOf f.sigs))
