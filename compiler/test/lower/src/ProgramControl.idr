||| A login's data file is printed from the one lowering's values alone (lane N-EMIT, the representation cutover): no second
||| program representation (Emit.Contract's Program, its ReadProgram/WriteProgram arms, AnyProgram) and no second
||| verifier-case record (Emit.Codecs' VerifySpec) exists to print one from. Checked at compile time: this module builds
||| only while each is undefined.
module ProgramControl

import Grizzle.Program
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.LoginData

%default total

failing "Undefined name ReadProgram"
  ||| A program built outside the lowering, in the deleted second representation.
  handBuilt : Int
  handBuilt = case ReadProgram of _ => 0

failing "Undefined name AnyProgram"
  ||| A login's data file from anything but LoginSpec and ProgramSpec.
  fromContract : AnyProgram -> Int

failing "Undefined name MkVerifySpec"
  ||| A verifier case in the deleted second record.
  secondCase : Int
  secondCase = case MkVerifySpec of _ => 0
