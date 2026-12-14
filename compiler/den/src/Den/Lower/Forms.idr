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
  ||| A kind retried once: a spent attempt ending the task.
  RetryOnce : (kind : Name) -> Form
  ||| A kind waiting once.
  WaitsOnce : (kind : Name) -> Form
  ||| A kind holding a seat of a resource (its concurrency bound).
  HoldsSeat : (kind : Name) -> (resource : Name) -> Form
  ||| A root admitted only when named flows are idle.
  IdleRoot : (root : Name) -> Form

||| The refusal of a form, by name.
export
refusalOf : Form -> Unimplemented
refusalOf (RetryOnce k) = DenRetryOnce k
refusalOf (WaitsOnce k) = DenWaitsOnce k
refusalOf (HoldsSeat k r) = DenResourceSeats k r
refusalOf (IdleRoot r) = DenIdleAtAdmission r

againForms : (() -> Form) -> Again -> List Form
againForms _ UntilSettled = []
againForms once Once = [once ()]

||| What a kind uses: its pause handles are lowered (Den.Lower.Schema's pausing); a resource's seats are not yet.
usesForms : Name -> Uses -> List Form
usesForms k (MkUses resources handles0) = map (HoldsSeat k) resources

||| A task kind's forms. Lowered: input (Payload), output and failure (Payload, Programs' ends), reads (Reads), awaits
||| (Programs' <P>Awaiting), due (Spawn), commit (Programs' commitProgram).
taskForms : TaskKind -> List Form
taskForms (MkTaskKind n input0 output0 failure0 reads0 awaits0 uses retry waits due0 commit0) =
  usesForms n uses ++ againForms (const (RetryOnce n)) retry ++ againForms (const (WaitsOnce n)) waits

||| A finish's forms. Lowered: output and failure, commit.
finishForms : Finish -> List Form
finishForms (MkFinishKind k output0 failure0 uses retry waits commit0) =
  usesForms k uses ++ againForms (const (RetryOnce k)) retry ++ againForms (const (WaitsOnce k)) waits

||| A group kind's forms. Lowered: input (Payload); its finish's own.
groupForms : GroupKind -> List Form
groupForms (MkGroupKind name0 input0 fin) = finishForms fin

||| A root kind's forms. Lowered: entry (Request: given, derived, scheduled), input, exclusive (Schema's seats), window
||| (Admit); its finish's own; the idle precondition is not yet.
rootForms : RootKind -> List Form
rootForms (MkRootKind n entry0 input0 fin exclusive0 window0 pre) = finishForms fin ++ preForms pre
  where
    preForms : Precondition -> List Form
    preForms Unconditional = []
    preForms (Idle _) = [IdleRoot n]

||| Every form of a flow the lowering does not lower yet, in its kinds' order: tasks, groups, roots.
export
formsOf : Flow -> List Form
formsOf f = concatMap taskForms (taskList f.sigs) ++ concatMap groupForms (groupList f.sigs)
            ++ concatMap rootForms (neToList (rootsOf f.sigs))
