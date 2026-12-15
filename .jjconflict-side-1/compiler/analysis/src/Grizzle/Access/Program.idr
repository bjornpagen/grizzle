||| A program's access proofs for one principal: a read or page (`ReadsWithin`), a write or load (`ReadsWithin`,
||| `ChangesWithin`, `ErrorChannelWithin`), each indexed by the principal, the program's path and the digest of the IR
||| it was proved over (the one the lowered program carries). Each proof is bound to what it produced (the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| report, the plan, the channels): the constructors are this module's alone and only `proveFor` builds one, from the
||| program itself, so no caller pairs a proof with a plan it did not produce or with another program.
=======
||| report, the plan, the channels): the constructors are this module's alone and only `proveReadFor` and
||| `proveWriteFor` build one, from the program itself, so no caller pairs a proof with a plan it did not produce or
||| with another program.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| report, the plan, the channels): the constructors are this module's alone and only `proveReadFor` and
||| `proveWriteFor` build one, from the program itself, so no caller pairs a proof with a plan it did not produce or
||| with another program.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| report, the plan, the channels): the constructors are this module's alone and only `proveReadFor` and
||| `proveWriteFor` build one, from the program itself, so no caller pairs a proof with a plan it did not produce or
||| with another program.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| report, the plan, the channels): the constructors are this module's alone and only `proveReadFor` and
||| `proveWriteFor` build one, from the program itself, so no caller pairs a proof with a plan it did not produce or
||| with another program.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module Grizzle.Access.Program

import Grizzle.Base.Prelude
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Scalar.Registry
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Scalar.Registry
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Scalar.Registry
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Scalar.Registry
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Build
import Grizzle.Check.Schema
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ProgramAccess : (0 views : PolicyViews) -> (principal : DeclPath) -> ProgramRef -> Type where
=======
data ProgramAccess : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> ProgramRef -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ProgramAccess : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> ProgramRef -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ProgramAccess : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> ProgramRef -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ProgramAccess : (0 views : (PolicyViews r)) -> (principal : DeclPath) -> ProgramRef -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
refOf : LogicalProgram -> ProgramRef
refOf prog = MkProgramRef (programPath prog) (programDigest prog)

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refOf : RosterSpell r -> LogicalProgram r -> ProgramRef
refOf sp prog = MkProgramRef (programPath prog) (programDigest sp prog)

||| One principal's proof that a read stays inside its views, at the read's own reference (its path and the digest of
||| the IR proved): a read's proof, never a write's, and never another program's. Built by `proveReadFor` alone.
export
data ReadProof : (0 views : (PolicyViews r)) -> ProgramRef -> Type where
  MkReadProof : (principal : DeclPath) -> (0 sees : ReadsWithin vs principal pa d) -> ReadReport
             -> ReadProof vs (MkProgramRef pa d)

export
readPrincipal : ReadProof vs ref -> DeclPath
readPrincipal (MkReadProof p _ _) = p

export
readReport : ReadProof vs ref -> ReadReport
readReport (MkReadProof _ _ r) = r

||| One principal's proofs that a write stays inside its views (what it reads, what it changes, what a refusal of it
||| reveals) with its write plan and error channels, at the write's own reference. Built by `proveWriteFor` alone.
export
data WriteProof : (0 views : (PolicyViews r)) -> ProgramRef -> Type where
  MkWriteProof : (principal : DeclPath) -> (0 sees : ReadsWithin vs principal pa d) -> (0 changes : ChangesWithin vs principal pa d)
              -> (0 errors : ErrorChannelWithin vs principal pa d) -> WritePlan -> List (ChannelEntry principal)
              -> WriteProof vs (MkProgramRef pa d)

export
writePrincipal : WriteProof vs ref -> DeclPath
writePrincipal (MkWriteProof p _ _ _ _ _) = p

export
writePlan : WriteProof vs ref -> WritePlan
writePlan (MkWriteProof _ _ _ _ plan _) = plan

export
writeChannels : (wp : WriteProof vs ref) -> List (ChannelEntry (writePrincipal wp))
writeChannels (MkWriteProof _ _ _ _ _ entries) = entries

||| A write's proofs as the program proof its endpoints take.
export
writeAccess : (wp : WriteProof vs ref) -> ProgramAccess vs (writePrincipal wp) ref
writeAccess (MkWriteProof _ r c e plan entries) = WriteAccess r c e plan entries

||| A read's proof as the program proof its endpoints take.
export
readAccess : (rp : ReadProof vs ref) -> ProgramAccess vs (readPrincipal rp) ref
readAccess (MkReadProof _ sees r) = ReadAccess sees r

||| Proves one read for one principal, every refusal at the read's node: its ReadProof at the read's own reference.
export
proveReadFor : (cs : CheckedSchema) -> (views : PolicyViews (rosterOf (envOf cs))) -> (principal : DeclPath) -> (ir : ReadIR (rosterOf (envOf cs))) ->
               Outcome (ReadProof views (refOf (spellerOf (rosterNames (envOf cs))) (ReadLogical ir)))
proveReadFor cs views principal ir = case viewsOf views principal of
  NoViews => Internal (MkIce InAccessProgram (Disagreed PrincipalViewless (SubjectDecl principal)))
  ViewsFound v =>
    mapOutcome (\(ReadsProved ok r) => MkReadProof principal ok r)
      (readsWithin (spellerOf (rosterNames (envOf cs))) (refinementEqOf (rosterOf (envOf cs))) (MkSite principal (programPath (ReadLogical ir)) (programAt (ReadLogical ir))) v ir)

||| Proves one write for one principal, every refusal at the write's node: its WriteProof at the write's own reference.
export
proveWriteFor : (cs : CheckedSchema) -> (views : PolicyViews (rosterOf (envOf cs))) -> (principal : DeclPath) -> (ir : WriteIR (rosterOf (envOf cs))) ->
                Outcome (WriteProof views (refOf (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)))
proveWriteFor cs views principal ir = case viewsOf views principal of
  NoViews => Internal (MkIce InAccessProgram (Disagreed PrincipalViewless (SubjectDecl principal)))
  ViewsFound v =>
    let site = MkSite principal (programPath (WriteLogical ir)) (programAt (WriteLogical ir)) in
    mapOutcome (\(WritesProved r c plan, ChannelsProved e entries) => MkWriteProof principal r c e plan entries)
      (both (writesWithin site cs v ir) (errorChannelWithin site cs v ir))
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
