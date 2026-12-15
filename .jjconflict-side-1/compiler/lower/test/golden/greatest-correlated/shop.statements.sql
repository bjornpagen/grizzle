SET pg_plan_advice.advice = E'INDEX_SCAN(g__0@q__3 "Shop"."Version__pkey") NO_GATHER(g__0@q__3) JOIN_ORDER(g__1 q__3) INDEX_SCAN(g__1 "Shop"."Version__pkey") NO_GATHER(g__1) NO_GATHER(q__3) NESTED_LOOP_PLAIN(q__3)'; PREPARE s__p2s3bmgyumna4kmugkf4xacgcoqctgejhitgtdpptbitslttxlha("Shop"."Sku") AS SELECT DISTINCT $1::"Shop"."Sku" AS "identifier", q__3."number" + 1::int8 AS "number" FROM "Shop"."Version" AS g__1 JOIN LATERAL (SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = g__1."identifier" ORDER BY g__0."number" DESC LIMIT 1::int8 OFFSET 0) AS q__3 ON true WHERE g__1."identifier" = $1::"Shop"."Sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__fnv625mcsqjfcowqezgixbhpsxt5g667ouiasosextqqp552ro5q("Shop"."Sku") AS SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = $1::"Shop"."Sku" ORDER BY g__0."number" DESC LIMIT 1::int8;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__ei73qfu3izogv2samfmzg3yqefslxlbqzmw63n7h7qj2c5g2vnpa("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__tpbm64xxesurvb3loekfav4vofabzevjmvi36f2e5cz26torwexa($1::"Shop"."Sku") AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__pkdrmv5l7olb2uotlc4gk4by6ufdaymefgdtnlg6ffus4iqb6zoq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__hzxvdmudsrca7ptwlupuvna2wys6iy2c33kbb3zoe2vbkihjlxsa($1::"Shop"."Sku") AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__pkdrmv5l7olb2uotlc4gk4by6ufdaymefgdtnlg6ffus4iqb6zoq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__hzxvdmudsrca7ptwlupuvna2wys6iy2c33kbb3zoe2vbkihjlxsa($1::"Shop"."Sku") AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__pkdrmv5l7olb2uotlc4gk4by6ufdaymefgdtnlg6ffus4iqb6zoq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__hzxvdmudsrca7ptwlupuvna2wys6iy2c33kbb3zoe2vbkihjlxsa($1::"Shop"."Sku") AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
