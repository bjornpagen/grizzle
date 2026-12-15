SET pg_plan_advice.advice = E'NO_GATHER(q__0@setop_1) NO_GATHER(q__2@setop_2) SEQ_SCAN(g__1@q__2) NO_GATHER(g__1@q__2)'; PREPARE s__wdm6iz2gyj7autw77inbtrx3syltvpqi3mliha3zge7mcgikuxna AS SELECT q__0."number" AS "number" FROM (SELECT 0::int8 AS "number" OFFSET 0) AS q__0 UNION SELECT q__2."number" AS "number" FROM (SELECT g__1."number" AS "number" FROM "Shop"."AssignmentNumber" AS g__1 OFFSET 0) AS q__2 ORDER BY "number";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Shop"."AssignmentNumber__pkey") NO_GATHER(g__0)'; PREPARE s__kzjys7c52x3z6kc3s3zfgplnpjtkgqtvuckq26yjuzym3firy34q AS SELECT g__0."number" AS "number" FROM "Shop"."AssignmentNumber" AS g__0 ORDER BY g__0."number" DESC LIMIT 1::int8;
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."AssignmentNumber__pkey") NO_GATHER(g__0)'; PREPARE s__wiqdc3w3ebcbvrwkkdwwlzqmx3yyotmcjqnuesn67s6kgm6zsdka AS SELECT g__0."number" AS "number" FROM "Shop"."AssignmentNumber" AS g__0 ORDER BY g__0."number" DESC LIMIT 1::int8;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."AssignmentNumber__pkey") NO_GATHER(g__0)'; PREPARE s__wiqdc3w3ebcbvrwkkdwwlzqmx3yyotmcjqnuesn67s6kgm6zsdka AS SELECT g__0."number" AS "number" FROM "Shop"."AssignmentNumber" AS g__0 ORDER BY g__0."number" DESC LIMIT 1::int8;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."AssignmentNumber__pkey") NO_GATHER(g__0)'; PREPARE s__wiqdc3w3ebcbvrwkkdwwlzqmx3yyotmcjqnuesn67s6kgm6zsdka AS SELECT g__0."number" AS "number" FROM "Shop"."AssignmentNumber" AS g__0 ORDER BY g__0."number" DESC LIMIT 1::int8;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
