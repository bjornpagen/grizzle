module MigrateGateTest

-- Migrate.Gate's decisions, held at compile time for any table, constraint and expression: a CHECK added NOT VALID
-- and validated in one transaction keeps ACCESS EXCLUSIVE through the validating scan, so the plan fails; the same
-- two changes in two transactions pass; a statement that must run outside a transaction block fails inside one, and
-- one that must run inside one fails alone. The proofs reduce `planFailures`, so a gate that stops checking a
-- transaction over every lock it keeps fails to build here.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Print
import Grizzle.PgAxiom
import Grizzle.Encoding.Sha256
import Grizzle.Base.Bytes

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

check : QualIdent -> SqlIdent -> SqlExpr NotNull -> NotValidAdd
check t n e = CheckAdd t (RowCheck n e) Refl

addCheck : QualIdent -> SqlIdent -> SqlExpr NotNull -> DdlChange Ev
addCheck t n e = AddNotValid (check t n e)

validate : QualIdent -> SqlIdent -> SqlExpr NotNull -> DdlChange Ev
validate t n e = ValidateConstraint (check t n e)

||| ADD CHECK NOT VALID then VALIDATE in one transaction: the scan runs under the ADD's ACCESS EXCLUSIVE.
export
0 combinedFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
               -> planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) [validate t n e])]
                  = [StopsTrafficWhileTouchingRows]
combinedFails t n e = Refl

||| The same two changes, one transaction each: the scan runs under SHARE UPDATE EXCLUSIVE alone.
export
0 splitPasses : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
             -> planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) []), InOne (MkNonEmpty (validate t n e) [])] = []
splitPasses t n e = Refl

||| A NOT VALID CHECK run outside a transaction block breaks its transaction mode (the runner writes its history row in the same transaction).
export
0 aloneFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
            -> planFailures [] [] [Alone (addCheck t n e)] = [WrongTxMode (AddCheck NotValid)]
aloneFails t n e = Refl

||| CREATE INDEX CONCURRENTLY inside a transaction block breaks its transaction mode; alone it passes.
export
0 concurrentlyInside : (i : IndexObj) -> planFailures {lockEv = Ev} [] [] [InOne (MkNonEmpty (CreateIndexConcurrently i) [])]
                                         = [WrongTxMode CreateIndexConcurrently]
concurrentlyInside i = Refl

export
0 concurrentlyAlone : (i : IndexObj) -> planFailures {lockEv = Ev} [] [] [Alone (CreateIndexConcurrently i)] = []
concurrentlyAlone i = Refl

||| A CHECK added NOT VALID and never validated leaves the plan; a VALIDATE of a constraint the plan never added refuses.
export
0 leftNotValid : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
              -> validationFailures [InOne (MkNonEmpty (addCheck t n e) [])] = [LeftNotValid (AddCheck NotValid)]
leftNotValid t n e = Refl

export
0 validatesUnadded : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
                  -> validationFailures [InOne (MkNonEmpty (validate t n e) [])] = [ValidatesUnadded ValidateCheck]
validatesUnadded t n e = Refl

addOne : NotValidAdd -> Transaction Ev
addOne a = InOne (MkNonEmpty (AddNotValid a) [])

validateOne : NotValidAdd -> Transaction Ev
validateOne a = InOne (MkNonEmpty (ValidateConstraint a) [])

||| A VALIDATE cannot change the lock row, even under the same name.
export
0 otherKind : (a, v : NotValidAdd)
           -> (addKey a == addKey v) = True -> (validateKind a == validateKind v) = False
           -> validationFailures [addOne a, validateOne v] = [ValidationMismatch a v, LeftNotValid (addKind a)]
otherKind a v names kinds = rewrite names in rewrite kinds in Refl

||| A foreign key with a different referenced table has the right lock row but the wrong subjects.
export
0 otherTarget : (a, v : ForeignKeyObj)
             -> (addKey (ForeignKeyAdd a) == addKey (ForeignKeyAdd v)) = True
             -> (constraintSubjects (ForeignKeyAdd a) == constraintSubjects (ForeignKeyAdd v)) = False
             -> validationFailures [addOne (ForeignKeyAdd a), validateOne (ForeignKeyAdd v)]
                = [ValidationMismatch (ForeignKeyAdd a) (ForeignKeyAdd v), LeftNotValid (AddForeignKey NotValid)]
otherTarget a v names subjects = rewrite names in rewrite subjects in Refl

||| Matching consumes exactly one open ADD, including within a single transaction.
export
0 onceOnly : (a, v : NotValidAdd) -> (addKey a == addKey v) = True -> (validateKind a == validateKind v) = True
          -> (constraintSubjects a == constraintSubjects v) = True
          -> validationFailures [addOne a, InOne (MkNonEmpty (ValidateConstraint v) [ValidateConstraint v])]
             = [ValidatesUnadded (validateKind v)]
onceOnly a v names kinds subjects = rewrite names in rewrite kinds in rewrite subjects in Refl

||| An ADD cannot discharge its own validation in the transaction that installs it.
export
0 validateLater : (a : NotValidAdd)
               -> validationFailures {lockEv = Ev} [InOne (MkNonEmpty (AddNotValid a) [ValidateConstraint a])]
                  = [ValidatesUnadded (validateKind a), LeftNotValid (addKind a)]
validateLater a = Refl

||| A second ADD with the same name cannot replace an earlier, unvalidated constraint.
export
0 duplicateAdd : (a, b : NotValidAdd) -> (addKey a == addKey b) = True
              -> validationFailures [addOne a, addOne b] = [DuplicateNotValid b, LeftNotValid (addKind a)]
duplicateAdd a b names = rewrite names in Refl

export
0 matches : (a, v : NotValidAdd) -> (addKey a == addKey v) = True -> (validateKind a == validateKind v) = True
         -> (constraintSubjects a == constraintSubjects v) = True
         -> validationFailures [addOne a, validateOne v] = []
matches a v names kinds subjects = rewrite names in rewrite kinds in rewrite subjects in Refl

-- The eight plans of Bjorn's GATE3 repro (parity/validation), run on concrete names: before the exact discharge the
-- gate passed seven wrong ones; each now refuses with exactly the failures named.

fkTo : QualIdent -> SqlIdent -> QualIdent -> NotValidAdd
fkTo t n d = ForeignKeyAdd (MkForeignKeyObj n t d (PlainRef (MkNonEmpty (n, n) []) Refl NoAction))

tx1 : DdlChange Ev -> List (DdlChange Ev) -> Transaction Ev
tx1 c cs = InOne (MkNonEmpty c cs)

||| Each case: its name, and whether `validationFailures` gave exactly the failures stated.
export
validationCases : List (String, Bool)
validationCases =
  case (userName "Assessment", userName "Attempt", userName "Item", userName "Candidate", userName "source") of
    (IsUserName q, IsUserName t0, IsUserName a0, IsUserName b0, IsUserName n0) =>
      let tab = \u => spellIn (UserSchema q) (UserRelation u)
          t = tab t0
          n = spell (UserColumn n0)
          good = fkTo t n (tab a0)
          wrong = fkTo t n (tab b0)
          cross = NotNullAdd t n n
          add = AddNotValid {lockEv = Ev} good
          v = ValidateConstraint {lockEv = Ev} good
          w = ValidateConstraint {lockEv = Ev} wrong
          x = ValidateConstraint {lockEv = Ev} cross
          leftFk = LeftNotValid (AddForeignKey NotValid)
          dc = MkNamedCheck n NfcCheck
          is = \ts, fs => map unsafetyCode (validationFailures ts) == map unsafetyCode fs in
      [ ("an honest foreign key's ADD then VALIDATE passes", is [tx1 add [], tx1 v []] [])
      , ("a VALIDATE stating another referenced table refuses", is [tx1 add [], tx1 w []] [ValidationMismatch good wrong, leftFk])
      , ("a VALIDATE stating another kind refuses", is [tx1 add [], tx1 x []] [ValidationMismatch good cross, leftFk])
      , ("a second VALIDATE in one transaction refuses", is [tx1 add [], tx1 v [v]] [ValidatesUnadded ValidateForeignKey])
      , ("a second VALIDATE in a later transaction refuses", is [tx1 add [], tx1 v [], tx1 v []] [ValidatesUnadded ValidateForeignKey])
      , ("a duplicate ADD refuses", is [tx1 add [add], tx1 v []] [DuplicateNotValid good])
      , ("a duplicate ADD and VALIDATE pair refuses", is [tx1 add [add], tx1 v [v]] [DuplicateNotValid good, ValidatesUnadded ValidateForeignKey])
      , ("a wrong VALIDATE then the right one refuses the wrong one alone", is [tx1 add [], tx1 w [v]] [ValidationMismatch good wrong])
      , ("a re-ADD of a constraint this plan validated refuses", is [tx1 add [], tx1 v [], tx1 add [], tx1 v []] [DuplicateNotValid good, ValidatesUnadded ValidateForeignKey])
      , ("dropping the constraint between ADD and VALIDATE refuses", is [tx1 add [], tx1 (DropConstraint t n) [], tx1 v []] [PendingInvalidated good DropConstraint, ValidatesUnadded ValidateForeignKey])
      , ("dropping the constraint after its VALIDATE lets it be added again", is [tx1 add [], tx1 v [], tx1 (DropConstraint t n) [], tx1 add [], tx1 v []] [])
      , ("renaming the table between ADD and VALIDATE refuses", is [tx1 add [], tx1 (RenameTable t n) [], tx1 v []] [PendingInvalidated good RenameTable, ValidatesUnadded ValidateForeignKey])
      , ("renaming the referenced table between ADD and VALIDATE refuses", is [tx1 add [], tx1 (RenameTable (tab a0) n) [], tx1 v []] [PendingInvalidated good RenameTable, ValidatesUnadded ValidateForeignKey])
      , ("dropping a column of the table between ADD and VALIDATE refuses", is [tx1 add [], tx1 (DropColumn t n) [], tx1 v []] [PendingInvalidated good DropColumn, ValidatesUnadded ValidateForeignKey])
      , ("dropping another column of the table between ADD and VALIDATE passes", is [tx1 add [], tx1 (DropColumn t (spell (UserColumn t0))) [], tx1 v []] [])
      , ("renaming a column between ADD and VALIDATE passes", is [tx1 add [], tx1 (RenameColumn t n (spell (UserColumn t0))) [], tx1 v []] [])
      , ("renaming another table onto the referenced table's name refuses", is [tx1 add [], tx1 (RenameTable (tab b0) (spell (UserRelation a0))) [], tx1 v []] [PendingInvalidated good RenameTable, ValidatesUnadded ValidateForeignKey])
      , ("a domain CHECK added NOT VALID and never validated refuses", is [tx1 (AlterDomainAddNotValid t dc) []] [LeftNotValid (AddDomainCheck NotValid)])
      , ("a domain CHECK validated in a later transaction passes the validation pass", is [tx1 (AlterDomainAddNotValid t dc) [], tx1 (AlterDomainValidate t n) []] [])
      , ("a domain CHECK validated in its own transaction refuses", is [tx1 (AlterDomainAddNotValid t dc) [AlterDomainValidate t n]] [ValidatesUnadded ValidateDomainCheck, LeftNotValid (AddDomainCheck NotValid)])
      , ("a domain CHECK dropped before its VALIDATE refuses", is [tx1 (AlterDomainAddNotValid t dc) [], tx1 (AlterDomainDropCheck t n) [], tx1 (AlterDomainValidate t n) []] [DomainCheckInvalidated t n DropDomainCheck, ValidatesUnadded ValidateDomainCheck])
      ]
    _ => [("the validation cases' names are author names", False)]

||| The printer prints exactly the plan the gate passed, transaction by transaction; a plan the gate refuses has no text.
export
printCases : (0 pg : Pg19Assumed) -> List (String, Bool)
printCases pg =
  case (userName "Assessment", userName "Attempt", userName "Item", userName "source") of
    (IsUserName q, IsUserName t0, IsUserName a0, IsUserName n0) =>
      let tab = \u => spellIn (UserSchema q) (UserRelation u)
          good = fkTo (tab t0) (spell (UserColumn n0)) (tab a0)
          add = AddNotValid {lockEv = Ev} good
          v = ValidateConstraint {lockEv = Ev} good
          gate = \ts => decidePlan (axiomHolds pg AxDdlLockTable) [] [] ts in
      [ ( "a passed plan prints its ADD NOT VALID and its VALIDATE as two transactions, in order"
        , case gate [tx1 add [], tx1 v []] of
            PlanPasses ok => case transactions (printPlan [tx1 add [], tx1 v []] ok) of
              [InTx (MkNonEmpty a []), InTx (MkNonEmpty b [])] =>
                a == "ALTER TABLE \"Assessment\".\"Attempt\" ADD CONSTRAINT \"source\" FOREIGN KEY (\"source\") REFERENCES \"Assessment\".\"Item\" (\"source\") NOT VALID"
                && b == "ALTER TABLE \"Assessment\".\"Attempt\" VALIDATE CONSTRAINT \"source\""
              _ => False
            PlanFails _ => False )
      , ( "the same changes in one transaction are refused, so they have no text"
        , case gate [tx1 add [v]] of
            PlanPasses _ => False
            PlanFails _ => True ) ]
    _ => [("the print cases' names are author names", False)]

||| A destructive change refuses outside a drained transaction and passes the drain rule inside one; a constraint's ADD
||| is not destructive.
export
drainCases : List (String, Bool)
drainCases =
  case (userName "Assessment", userName "Attempt", userName "source") of
    (IsUserName q, IsUserName t0, IsUserName n0) =>
      let t = spellIn (UserSchema q) (UserRelation t0)
          n = spell (UserColumn n0)
          old = sha256 (bytesFromUtf8 "the retired image's contract")
          drains = \ts => filter (\f => fst (unsafetyCode f) == 14) (planFailures {lockEv = Ev} [] [] ts) in
      [ ("a column drop outside a drained transaction refuses", length (drains [tx1 (DropColumn t n) []]) == 1)
      , ("a column drop in a drained transaction passes the drain rule", null (drains [Drained old (MkNonEmpty (DropColumn t n) [])]))
      , ("a table rename outside a drained transaction refuses", length (drains [tx1 (RenameTable t n) []]) == 1)
      , ("an ADD NOT VALID needs no drain", null (drains [tx1 (AddNotValid (NotNullAdd t n n)) []])) ]
    _ => [("the drain cases' names are author names", False)]
