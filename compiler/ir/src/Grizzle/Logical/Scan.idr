||| A program's declared scans: the relations it states it reads whole, the one way a statement reads a table binding
||| none of its columns. A keyed restriction reads O(keys * log n + rows returned); a scan reads all n rows, so a
||| program pays it only where its description says so (QueryDesc.scans, UpdateProgramDesc.scans), and the planner
||| walks a whole index only with the declaration's proof (Plan.Node's Restricted).
|||
||| The set is minted by the program checker from the relations it resolved the description's names to (Check.Program
||| refuses a name no relation of the schema holds at its node), and by the generated list program of a relation; a
||| ScanDeclared is minted only by `scanDecision` from that set, so no plan forges one.
module Grizzle.Logical.Scan

import Grizzle.Base.Prelude
import Grizzle.Types

%default total

||| The relations a program declares it reads whole.
export
record DeclaredScans where
  constructor MkDeclaredScans
  relations : List QualName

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
declaredScans : List QualName -> DeclaredScans
declaredScans = MkDeclaredScans

||| The relations of a program's declared scans (for its report and its refusals).
export
scannedRelations : DeclaredScans -> List QualName
scannedRelations = relations

||| Whether a program declares a scan of `relation`.
export
scanDecision : DeclaredScans -> (relation : QualName) -> ScanDecision relation
scanDecision ds r = if elem r ds.relations then Declared IsDeclared else Undeclared

||| No declared scan: a program reading every relation it reads by a bound column (grizzle's own generated programs,
||| whose reads are keyed by construction).
export
noScans : DeclaredScans
noScans = MkDeclaredScans []
