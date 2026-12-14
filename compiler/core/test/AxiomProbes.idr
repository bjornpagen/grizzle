||| Prints every PostgreSQL assumption's test (`axiomTest`) as one canonical JSON text, for the runner that executes the
||| probes on stock PostgreSQL 19.0.
module AxiomProbes

import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.PgAxiom

%default total

str : String -> Json
str = JString

immediate : Immediate -> Json
immediate Completes = JObject [("kind", str "completes")]
immediate (Returns s) = JObject [("kind", str "returns"), ("text", str s)]
immediate (FailsWith s) = JObject [("kind", str "fails"), ("sqlstate", str s)]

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
  JObject [("kind", str "limit"), ("setup", JArray (map str setup)), ("atLimit", str at), ("pastLimit", str past), ("sqlstate", str state)]
probeJson (ResultProbe setup q expected) =
  JObject [("kind", str "result"), ("setup", JArray (map str setup)), ("sql", str q), ("expected", str expected)]
probeJson (ErrorProbe setup q state) =
  JObject [("kind", str "error"), ("setup", JArray (map str setup)), ("sql", str q), ("sqlstate", str state)]
probeJson (SessionsProbe setup statements) =
  JObject [("kind", str "sessions"), ("setup", JArray (map str setup)), ("statements", JArray (map statement (neToList statements)))]
probeJson (AllProbes (MkNonEmpty p ps)) = JObject [("kind", str "all"), ("probes", JArray (probeJson p :: probes ps))]
  where
    probes : List AxiomProbe -> List Json
    probes [] = []
    probes (x :: xs) = probeJson x :: probes xs

spec : AxiomSpec -> List (String, Json)
spec (Probed c p) = [("citation", str c), ("probe", probeJson p)]
spec (Cryptographic c) = [("citation", str c), ("probe", JObject [("kind", str "none")])]

main : IO ()
main = putStrLn (printJson (JArray (map (\a => JObject (("index", JInt (cast (pgAxiomIndex a))) :: spec (axiomTest a))) allPgAxioms)))
