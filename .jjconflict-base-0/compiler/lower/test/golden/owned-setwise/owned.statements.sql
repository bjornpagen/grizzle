<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Owned"."EntryOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'; PREPARE s__bxv6vbxqlkmu2xgeswuzwxlmnragyum3mhghtdme6tuw5fxdbhqa(int8, text) AS SELECT g__0."identifier" AS "identifier" FROM "Owned"."EntryOwner" AS g__0 WHERE g__0."kind" = $1::int8 AND g__0."owner" = $2::text ORDER BY g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__flagged__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."EntryOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'; PREPARE s__2r4pntjxygyhrt3bcnaxlj6meqkdblxbo2midbfji6jg24zxlt5q(int8, text) AS SELECT g__0."flagged" AS "flagged", g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 JOIN "Owned"."EntryOwner" AS g__1 ON g__1."identifier" = g__0."identifier" AND g__1."owner" = $2::text WHERE g__0."kind" = $1::int8 ORDER BY g__0."flagged", g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E''; PREPARE s__64thcy5dkvaxvk6pxifh5agrzgycpaihqaep3jcndwob6rm6rcea(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__ki5tsjuvi4zckc63zqlvczkinkcd5llwq67vefju6oshghdignqa($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__27ed6eam5xbsvtrowl6aq6c3oapbndpicr3vdvob2kahluhpq5ca(int8, text[], text) AS SELECT * FROM "__grizzle__Owned".w__ozyqk2hez6bagr6i6dm26dy5kkr7mglbsacl4vu5bdkwpnvbiadq($1::int8, $2::text[], $3::text) AS __c;
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'; PREPARE s__7qmducnm7pklh2cppddk7gs4dqso7pst6dpsgk7jwtxxocu7ipca(int8, text) AS SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1::int8 AND g__0."owner" = $2::text ORDER BY g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__flagged__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'; PREPARE s__p2stso4smt4to2mfs6az6u5koklhebxrv5cd2xf3gb4i6cjwizyq(int8, text) AS SELECT g__0."flagged" AS "flagged", g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1::int8 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2::text) ORDER BY g__0."flagged", g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E''; PREPARE s__7yold262lz2awvr4jz4fsnhnr2zwj75n6tp4iye3sagru3oe522a(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__aj3xrmnwoluf6dni2snshk22lhu4vqoc7uj2v6voukdioxdjwluq(int8, text[], text) AS SELECT * FROM "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq($1::int8, $2::text[], $3::text) AS __c;
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
