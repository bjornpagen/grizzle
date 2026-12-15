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

||| The arms den's programs answer: a resource's slot a concurrent claim of another root took first (a root's own
||| programs serialize on its lock, so a second claim, end or result of one root is read back, never met; admissions
||| serialize on the lock group they delete Unadmitted under, so two never meet on a seat's turn). Den's whole
||| vocabulary: a den program names no other arm.
public export
data DenArm : Type where
  ResourceBusy : DenArm

||| Every den arm, once.
public export
denArms : List DenArm
denArms = [ResourceBusy]

||| A den arm's name: the tag its outcome carries on the wire.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/src/Grizzle/Logical/Arm.idr
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
denArmName : DenArm -> UserName
denArmName ResourceBusy = userNameLit "resourceBusy"

||| Den's arm of a name, if den names one so.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
denArmNamed : String -> Lookup DenArm
denArmNamed n = findFirst (\d => (denArmName d).userNameText == n) denArms
=======
denArmNamed : UserName -> Lookup DenArm
=======
denArmName : DenArm -> IdentName
denArmName AlreadyClaimed = identLit (userNameLit "alreadyClaimed")
denArmName AlreadyEnded = identLit (userNameLit "alreadyEnded")
denArmName AlreadyResulted = identLit (userNameLit "alreadyResulted")
denArmName SeatTaken = identLit (userNameLit "seatTaken")
denArmName ResourceBusy = identLit (userNameLit "resourceBusy")

||| Den's arm of a name, if den names one so.
export
denArmNamed : IdentName -> Lookup DenArm
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/src/Grizzle/Logical/Arm.idr
denArmNamed n = findFirst (\d => denArmName d == n) denArms
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
denArmNamed : UserName -> Lookup DenArm
denArmNamed n = findFirst (\d => denArmName d == n) denArms
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
denArmNamed : UserName -> Lookup DenArm
denArmNamed n = findFirst (\d => denArmName d == n) denArms
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The tag a call answers when it committed and states no outcome arm (`{tag: "committed", row}`, `row` its read-backs): no arm
||| takes it.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/src/Grizzle/Logical/Arm.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
committedTag : String
committedTag = "committed"
=======
committedTag : UserName
committedTag = userNameLit "committed"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
committedTag : IdentName
committedTag = identLit (userNameLit "committed")
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/src/Grizzle/Logical/Arm.idr
=======
committedTag : UserName
committedTag = userNameLit "committed"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
committedTag : UserName
committedTag = userNameLit "committed"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An arm's name, indexed by who wrote its program: an author names arms with its own names, den with its vocabulary
||| alone, so a den arm in an author's program, or an author's name in den's, is no term; and no author's arm is named
||| `committed` (its erased proof), the tag of a call that states no arm.
public export
data ArmTag : Writer -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/src/Grizzle/Logical/Arm.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ArmAuthored : (u : UserName) -> (0 notCommitted : (u.userNameText == Arm.committedTag) = False) -> ArmTag ByAuthor
=======
  ArmAuthored : (u : UserName) -> (0 notCommitted : (u == Arm.committedTag) = False) -> ArmTag ByAuthor
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ArmAuthored : (u : IdentName) -> (0 notCommitted : (u == Arm.committedTag) = False) -> ArmTag ByAuthor
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/src/Grizzle/Logical/Arm.idr
=======
  ArmAuthored : (u : UserName) -> (0 notCommitted : (u == Arm.committedTag) = False) -> ArmTag ByAuthor
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ArmAuthored : (u : UserName) -> (0 notCommitted : (u == Arm.committedTag) = False) -> ArmTag ByAuthor
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ArmInternal : DenArm -> ArmTag ByDen

||| An arm's name as its outcome's tag spells it.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
armTagName : ArmTag w -> IdentName
=======
armTagName : ArmTag w -> UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
armTagName : ArmTag w -> UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
denArmsNotCommitted : all (\d => (denArmName d).userNameText /= Arm.committedTag) Arm.denArms = True
=======
denArmsNotCommitted : all (\d => denArmName d /= Arm.committedTag) Arm.denArms = True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
denArmsNotCommitted : all (\d => denArmName d /= Arm.committedTag) Arm.denArms = True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
denArmsNotCommitted : all (\d => denArmName d /= Arm.committedTag) Arm.denArms = True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
denArmsNotCommitted = Refl
