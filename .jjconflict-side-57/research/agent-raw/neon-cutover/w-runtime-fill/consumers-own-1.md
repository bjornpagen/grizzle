# own-1 consumers (NC-KEYGEN-REFUSAL, interim)

Reproduced at origin/main 07a5d10d: R(b, p, x, h = sha256(p)) keyed (b, h) or (h), ChangeSet.insertAllComputed({ R: [{ b, x }] }, { p: param }) compiles, then bindWrite refuses the member as EncodingFailure factShape.

Consumer writes of that shape: NONE.
- qti-pie: two insertAllComputed writes. pantry/src/qti/logins.ts insertWrite computes `package` over every Qti relation; ledger/src/publication.ts publishWriteOf computes `package` for CompileVerdict. No generated field of qti-pie (every g.generated in pantry, ledger, checks) reads `package`: each digest reads one text (lexical, value, local, uri, prefix, charsAfter, charsWas, stringValue, id, target), the rest read other own fields. So no key generation reads a computed field.
- metis: seven insertAllComputed writes (den's claims in essay, gap-analysis, gradebook, investigation, review, speech, xp), each computing `until` of a *Claim relation; Claim (vendor/den lower/fragment.ts) holds no generated field, keyed (step, root, attempt). metis schemas declare no sha256 generation; their g.generated fields (assignment/proctoring `next`) are not key fields and read no computed field.
Not a cutover blocker; fix proceeds on grizzle main.

Fix in progress (NC-KEYGEN-REFUSAL): a key generation over computed fields alone joins the call's computed record (its generation over the record's terms, ir/law.ts generationOver), so the host never fills it and the statement writes it; one over a computed field beside a stated one is refused at compile as UnsupportedOperation. Witnesses: test/unit/write/computed-key-generation.test.ts (red at main), test/pg/write/computed Digested cases (green on PG 19).
