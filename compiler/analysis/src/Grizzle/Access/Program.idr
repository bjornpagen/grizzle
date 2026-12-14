||| A program's access proofs for one principal: a read or page (`ReadsWithin`), a write or load (`ReadsWithin`,
||| `ChangesWithin`, `ErrorChannelWithin`), each indexed by the principal, the program's path and the digest of the IR
||| it was proved over (the one the lowered program carries). Each proof is bound to what it produced (the
||| report, the plan, the channels): the constructors are this module's alone and only `proveFor` builds one, from the
||| program itself, so no caller pairs a proof with a plan it did not produce or with another program.
module Grizzle.Access.Program

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Access.Views
import Grizzle.Access.Terms
import Grizzle.Access.ReadWrite
import Grizzle.Access.ErrorChannel

%default total

public export
record ProgramRef where
  constructor MkProgramRef
  path : DeclPath
  digest : Digest

||| A program's proofs for one principal against one catalogue's views.
export
data ProgramAccess : (0 views : PolicyViews) -> (principal : DeclPath) -> ProgramRef -> Type where
  ReadAccess : (0 sees : ReadsWithin vs p pa d) -> ReadReport -> ProgramAccess vs p (MkProgramRef pa d)
  WriteAccess : (0 sees : ReadsWithin vs p pa d) -> (0 changes : ChangesWithin vs p pa d) ->
                (0 errors : ErrorChannelWithin vs p pa d) -> WritePlan -> List (ChannelEntry p) ->
                ProgramAccess vs p (MkProgramRef pa d)

||| What a proof carries, by the program's kind.
public export
data AccessPayload : (principal : DeclPath) -> Type where
  ReadPayload : ReadReport -> AccessPayload p
  WritePayload : WritePlan -> List (ChannelEntry p) -> AccessPayload p

export
payloadOf : ProgramAccess vs p ref -> AccessPayload p
payloadOf (ReadAccess _ r) = ReadPayload r
payloadOf (WriteAccess _ _ _ plan entries) = WritePayload plan entries

||| The reference a program's proofs are indexed by.
public export
refOf : LogicalProgram -> ProgramRef
refOf prog = MkProgramRef (programPath prog) (programDigest prog)

||| One principal's proof that a read stays inside its views, at the read's own reference (its path and the digest of
||| the IR proved): a read's proof, never a write's, and never another program's. Built by `proveReadFor` alone.
export
data ReadProof : (0 views : PolicyViews) -> ProgramRef -> Type where
  MkReadProof : (principal : DeclPath) -> (0 sees : ReadsWithin vs principal pa d) -> ReadReport
             -> ReadProof vs (MkProgramRef pa d)

export
readPrincipal : ReadProof vs ref -> DeclPath
readPrincipal (MkReadProof p _ _) = p

export
readReport : ReadProof vs ref -> ReadReport
readReport (MkReadProof _ _ r) = r

||| A read's proof as the program proof its endpoints take.
export
readAccess : (rp : ReadProof vs ref) -> ProgramAccess vs (readPrincipal rp) ref
readAccess (MkReadProof _ sees r) = ReadAccess sees r

||| Proves one program for one principal against that principal's views, every refusal at the program's node.
export
proveFor : CheckedSchema -> CheckedPolicies -> (views : PolicyViews) -> (principal : DeclPath) -> (prog : LogicalProgram) ->
           Outcome (ProgramAccess views principal (refOf prog))
proveFor cs cp views principal prog = case viewsOf views principal of
  NoViews => Internal (MkIce "a principal serving a program has no views")
  ViewsFound v => decide v prog
  where
    site : Site
    site = MkSite principal (programPath prog) (programAt prog)
    decide : ViewsFor views principal -> (q : LogicalProgram) -> Outcome (ProgramAccess views principal (refOf q))
    decide v (ReadLogical ir) = mapOutcome (\(ReadsProved ok r) => ReadAccess ok r) (readsWithin site v ir)
    decide v (WriteLogical ir) =
      mapOutcome (\(WritesProved r c plan, ChannelsProved e entries) => WriteAccess r c e plan entries)
        (both (writesWithin site cs v ir) (errorChannelWithin site cs cp v ir))

||| Proves one read for one principal, every refusal at the read's node: its ReadProof at the read's own reference.
export
proveReadFor : CheckedSchema -> CheckedPolicies -> (views : PolicyViews) -> (principal : DeclPath) -> (ir : ReadIR) ->
               Outcome (ReadProof views (refOf (ReadLogical ir)))
proveReadFor cs cp views principal ir = case viewsOf views principal of
  NoViews => Internal (MkIce "a principal serving a read has no views")
  ViewsFound v =>
    mapOutcome (\(ReadsProved ok r) => MkReadProof principal ok r)
      (readsWithin (MkSite principal (programPath (ReadLogical ir)) (programAt (ReadLogical ir))) v ir)
