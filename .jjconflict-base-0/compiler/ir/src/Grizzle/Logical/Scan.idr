||| A program's declared scans: the relations it states it reads whole, the one way a statement reads a table binding
||| none of its columns. A keyed restriction reads O(keys * log n + rows returned); a scan reads all n rows, so a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| program pays it only where its description says so (QueryDesc.scans, UpdateProgramDesc.scans), and the planner
=======
||| program pays it only where its description says so (QueryDesc.scans, SnapshotBodyDesc.scans), and the planner
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| program pays it only where its description says so (QueryDesc.scans, SnapshotBodyDesc.scans), and the planner
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| program pays it only where its description says so (QueryDesc.scans, SnapshotBodyDesc.scans), and the planner
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| walks a whole index only with the declaration's proof (Plan.Node's Restricted).
|||
||| The set is minted by the program checker from the relations it resolved the description's names to (Check.Program
||| refuses a name no relation of the schema holds at its node), and by the generated list program of a relation; a
||| ScanDeclared is minted only by `scanDecision` from that set, so no plan forges one.
|||
||| A declaration is paid: one no read of its program makes whole is refused UnusedScan (Analysis.Index.scansUsed), as
||| an undeclared whole read is refused UndeclaredScan.
module Grizzle.Logical.Scan

import Grizzle.Base.Prelude
import Grizzle.Types

%default total

||| One declared scan: the relation its program names, and the relations a whole read of it reads (`covers`: itself,
||| then what its definition reads, a derived relation's in turn), each of which the declaration lets a statement read
||| whole.
public export
record ScanDeclaration where
  constructor MkScanDeclaration
  named : QualName
  covers : List QualName

||| The scans a program declares it reads whole.
export
record DeclaredScans where
  constructor MkDeclaredScans
  declarations : List ScanDeclaration

||| The program's declaration that it reads `relation` whole.
export
data ScanDeclared : (0 relation : QualName) -> Type where
  IsDeclared : ScanDeclared relation

||| Whether a program declares a scan of a relation: declared, with the declaration's proof, or not.
public export
data ScanDecision : (0 relation : QualName) -> Type where
  Declared : (0 declared : ScanDeclared relation) -> ScanDecision relation
  Undeclared : ScanDecision relation

||| A program's declared scans, from the relations its checker resolved them to.
export
declaredScans : List ScanDeclaration -> DeclaredScans
declaredScans = MkDeclaredScans

||| A program's declared scans, each as it named it (for its refusals).
export
scanDeclarations : DeclaredScans -> List ScanDeclaration
scanDeclarations = declarations

||| Whether a program declares a scan of `relation`.
export
scanDecision : DeclaredScans -> (relation : QualName) -> ScanDecision relation
scanDecision ds r = if any (\d => elem r d.covers) ds.declarations then Declared IsDeclared else Undeclared

||| No declared scan: a program reading every relation it reads by a bound column (grizzle's own generated programs,
||| whose reads are keyed by construction).
export
noScans : DeclaredScans
noScans = MkDeclaredScans []
