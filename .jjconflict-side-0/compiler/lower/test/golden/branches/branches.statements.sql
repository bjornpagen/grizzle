SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Branches"."Banned__pkey") NO_GATHER(g__0)'; PREPARE s__cvafpieeugironilli47n37h6fl7kutngk3o5gsw3ckwcnptfh5q(text) AS SELECT g__0."id" AS "id" FROM "Branches"."Banned" AS g__0 WHERE g__0."id" = $1::text;
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Branches"."Item__pkey") NO_GATHER(g__0)'; PREPARE s__j25pk5tjsovkwp2zhkc6caycndc4svdpxcpfphj4ma2r2sg3e5ia(text) AS SELECT g__0."id" AS "id" FROM "Branches"."Item" AS g__0 WHERE g__0."id" = $1::text;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
SET pg_plan_advice.advice = E''; PREPARE s__ge34yihfqf6c55qmxieycghuihkbggv3mdmmbmuhoxngnbbr2lla(text) AS SELECT * FROM "__grizzle__Branches".w__l7msigrnbjyfbgla2lgv673snac6j6rnnymlifau4j7tsyiku6wq($1::text) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__ncdemgvadb5rhsz4vqsm6uzij54cowrzy5fc5inq6hymtqoxuexa(text) AS SELECT * FROM "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca($1::text) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__ncdemgvadb5rhsz4vqsm6uzij54cowrzy5fc5inq6hymtqoxuexa(text) AS SELECT * FROM "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca($1::text) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
