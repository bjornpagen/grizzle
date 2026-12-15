||| Prints every PostgreSQL assumption's test (`axiomTest`) as one canonical JSON text, for the runner that executes the
||| probes on stock PostgreSQL 19.0.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
module Main

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module AxiomProbes

import Data.Fin
import Data.Vect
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
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.PgAxiom

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A SQLSTATE's five characters.
sqlStateCode : PgSqlState -> String
sqlStateCode ProgramLimitExceeded = "54000"
sqlStateCode TooManyColumns = "54011"
sqlStateCode TooManyArguments = "54023"
sqlStateCode InvalidParameterValue = "22023"
sqlStateCode InvalidRegularExpression = "2201B"
sqlStateCode LockNotAvailable = "55P03"
sqlStateCode InsufficientPrivilege = "42501"
sqlStateCode UniqueViolation = "23505"
sqlStateCode ExclusionViolation = "23P01"
sqlStateCode CheckViolation = "23514"
sqlStateCode ForeignKeyViolation = "23503"
sqlStateCode NumericValueOutOfRange = "22003"
sqlStateCode ProbeRaised = "GZ001"

||| The condition a SQLSTATE names.
sqlStateOf : String -> Lookup PgSqlState
sqlStateOf "54000" = Found ProgramLimitExceeded
sqlStateOf "54011" = Found TooManyColumns
sqlStateOf "54023" = Found TooManyArguments
sqlStateOf "22023" = Found InvalidParameterValue
sqlStateOf "2201B" = Found InvalidRegularExpression
sqlStateOf "55P03" = Found LockNotAvailable
sqlStateOf "42501" = Found InsufficientPrivilege
sqlStateOf "23505" = Found UniqueViolation
sqlStateOf "23P01" = Found ExclusionViolation
sqlStateOf "23514" = Found CheckViolation
sqlStateOf "23503" = Found ForeignKeyViolation
sqlStateOf "22003" = Found NumericValueOutOfRange
sqlStateOf "GZ001" = Found ProbeRaised
sqlStateOf _ = Missing

||| Each condition's code reads back as it: no two conditions share a code.
0 sqlStateRoundTrip : (s : PgSqlState) -> sqlStateOf (sqlStateCode s) = Found s
sqlStateRoundTrip ProgramLimitExceeded = Refl
sqlStateRoundTrip TooManyColumns = Refl
sqlStateRoundTrip TooManyArguments = Refl
sqlStateRoundTrip InvalidParameterValue = Refl
sqlStateRoundTrip InvalidRegularExpression = Refl
sqlStateRoundTrip LockNotAvailable = Refl
sqlStateRoundTrip InsufficientPrivilege = Refl
sqlStateRoundTrip UniqueViolation = Refl
sqlStateRoundTrip ExclusionViolation = Refl
sqlStateRoundTrip CheckViolation = Refl
sqlStateRoundTrip ForeignKeyViolation = Refl
sqlStateRoundTrip NumericValueOutOfRange = Refl
sqlStateRoundTrip ProbeRaised = Refl

||| A value as PostgreSQL's text output prints it.
probeValueText : ProbeValue -> String
probeValueText (ValueBool True) = "t"
probeValueText (ValueBool False) = "f"
probeValueText (ValueInt n) = show n
probeValueText (ValueText s) = s
probeValueText (ValuePlan (SeqScanOn t)) = "Seq Scan on " ++ t
probeValueText (ValuePlan (IndexOnlyScanOn i t)) = "Index Only Scan using " ++ i ++ " on " ++ t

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
str : String -> Json
str = JString

immediate : Immediate -> Json
immediate Completes = JObject [("kind", str "completes")]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
immediate (Returns s) = JObject [("kind", str "returns"), ("text", str s)]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str s)]
=======
immediate (Returns v) = JObject [("kind", str "returns"), ("text", str (probeValueText v))]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str (sqlStateCode s))]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
immediate (Returns v) = JObject [("kind", str "returns"), ("text", str (probeValueText v))]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str (sqlStateCode s))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
immediate (Returns v) = JObject [("kind", str "returns"), ("text", str (probeValueText v))]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str (sqlStateCode s))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
immediate (Returns v) = JObject [("kind", str "returns"), ("text", str (probeValueText v))]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str (sqlStateCode s))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

outcome : StatementOutcome -> Json
outcome (Now i) = JObject [("blocks", JBool False), ("then", immediate i)]
outcome (BlocksThen i) = JObject [("blocks", JBool True), ("then", immediate i)]

session : ProbeSession -> Json
session First = JInt 0
session Second = JInt 1

statement : ProbeStatement -> Json
statement (MkProbeStatement s q o) = JObject [("session", session s), ("sql", str q), ("outcome", outcome o)]

probeJson : AxiomProbe -> Json
probeJson (LimitProbe setup at past state) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  JObject [("kind", str "limit"), ("setup", JArray (map str setup)), ("atLimit", str at), ("pastLimit", str past), ("sqlstate", str state)]
probeJson (ResultProbe setup q expected) =
  JObject [("kind", str "result"), ("setup", JArray (map str setup)), ("sql", str q), ("expected", str expected)]
probeJson (ErrorProbe setup q state) =
  JObject [("kind", str "error"), ("setup", JArray (map str setup)), ("sql", str q), ("sqlstate", str state)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  JObject [("kind", str "limit"), ("setup", JArray (map str setup)), ("atLimit", str at), ("pastLimit", str past), ("sqlstate", str (sqlStateCode state))]
probeJson (ResultProbe setup q expected) =
  JObject [("kind", str "result"), ("setup", JArray (map str setup)), ("sql", str q), ("expected", str (probeValueText expected))]
probeJson (ErrorProbe setup q state) =
  JObject [("kind", str "error"), ("setup", JArray (map str setup)), ("sql", str q), ("sqlstate", str (sqlStateCode state))]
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
probeJson (SessionsProbe setup statements) =
  JObject [("kind", str "sessions"), ("setup", JArray (map str setup)), ("statements", JArray (map statement (neToList statements)))]
probeJson (AllProbes (MkNonEmpty p ps)) = JObject [("kind", str "all"), ("probes", JArray (probeJson p :: probes ps))]
  where
    probes : List AxiomProbe -> List Json
    probes [] = []
    probes (x :: xs) = probeJson x :: probes xs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
spec : AxiomSpec -> List (String, Json)
=======
spec : AxiomSpec a -> List (String, Json)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
spec : AxiomSpec a -> List (String, Json)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spec : AxiomSpec a -> List (String, Json)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spec : AxiomSpec a -> List (String, Json)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spec (Probed c p) = [("citation", str c), ("probe", probeJson p)]
spec (Cryptographic c) = [("citation", str c), ("probe", JObject [("kind", str "none")])]

main : IO ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (pgAxiomIndex a))) :: spec (axiomTest a))) allPgAxioms)))
=======
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (finToNat (pgAxiomIndex a)))) :: spec (axiomTest a))) (toList allPgAxioms))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (finToNat (pgAxiomIndex a)))) :: spec (axiomTest a))) (toList allPgAxioms))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (finToNat (pgAxiomIndex a)))) :: spec (axiomTest a))) (toList allPgAxioms))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (finToNat (pgAxiomIndex a)))) :: spec (axiomTest a))) (toList allPgAxioms))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
