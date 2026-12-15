||| An update program's arms: who wrote the program, and the names its arms take (an author's own, den's closed
||| vocabulary), indexed by the writer so a name of one stands in no program of the other.
module Grizzle.Logical.Arm

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Data.List
import Grizzle.UserName
import Grizzle.Types

%default total

||| Who wrote an update program: its author, or den's lowering of a flow (Den.Lower.Programs.expandFlows, its inserted
||| nodes). It decides what names the program's arms: an author's own names, or den's closed vocabulary.
public export
data Writer : Type where
  ByAuthor : Writer
  ByDen : Writer

||| The arms den's programs answer: a conflict met under concurrency (a second claim, end or result; a seat or a
||| resource a concurrent call took first). Den's whole vocabulary: a den program names no other arm.
public export
data DenArm : Type where
  AlreadyClaimed : DenArm
  AlreadyEnded : DenArm
  AlreadyResulted : DenArm
  SeatTaken : DenArm
  ResourceBusy : DenArm

||| Every den arm, once.
public export
denArms : List DenArm
denArms = [AlreadyClaimed, AlreadyEnded, AlreadyResulted, SeatTaken, ResourceBusy]

||| A den arm's name: the tag its outcome carries on the wire.
public export
denArmName : DenArm -> UserName
denArmName AlreadyClaimed = userNameLit "alreadyClaimed"
denArmName AlreadyEnded = userNameLit "alreadyEnded"
denArmName AlreadyResulted = userNameLit "alreadyResulted"
denArmName SeatTaken = userNameLit "seatTaken"
denArmName ResourceBusy = userNameLit "resourceBusy"

||| Den's arm of a name, if den names one so.
export
denArmNamed : String -> Lookup DenArm
denArmNamed n = findFirst (\d => (denArmName d).userNameText == n) denArms

||| The tag a call answers when it committed and states no outcome arm (`{tag: "committed", ...readBacks}`): no arm
||| takes it.
public export
committedTag : String
committedTag = "committed"

||| The committed tag as an arm's name spells it (the generated module's union member).
public export
committedName : UserName
committedName = userNameLit "committed"

||| An arm's name, indexed by who wrote its program: an author names arms with its own names, den with its vocabulary
||| alone, so a den arm in an author's program, or an author's name in den's, is no term; and no author's arm is named
||| `committed` (its erased proof), the tag of a call that states no arm.
public export
data ArmTag : Writer -> Type where
  ArmAuthored : (u : UserName) -> (0 notCommitted : (u.userNameText == Arm.committedTag) = False) -> ArmTag ByAuthor
  ArmInternal : DenArm -> ArmTag ByDen

||| An arm's name as its outcome's tag spells it.
export
armTagName : ArmTag w -> UserName
armTagName (ArmAuthored u _) = u
armTagName (ArmInternal d) = denArmName d

export
Eq (ArmTag w) where
  a == b = armTagName a == armTagName b

||| The nodes den's lowering inserted into the description an installation is checked from (Den.Lower.Programs'
||| Origin, by their paths): an update program at or under one is den's, every other its author's.
public export
record DenNodes where
  constructor MkDenNodes
  inserted : List JsonPath

||| A description den inserted nothing into: every program its author's.
public export
authorsOnly : DenNodes
authorsOnly = MkDenNodes []

||| Who wrote the update program at `at`.
export
writerAt : DenNodes -> JsonPath -> Writer
writerAt d at = if any (\x => isPrefixOf x at) d.inserted then ByDen else ByAuthor

||| No den arm takes the committed tag.
export
denArmsNotCommitted : all (\d => (denArmName d).userNameText /= Arm.committedTag) Arm.denArms = True
denArmsNotCommitted = Refl
