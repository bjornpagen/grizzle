<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0@q__3 "Shop"."Version__pkey") NO_GATHER(g__0@q__3) JOIN_ORDER(g__1 q__3) INDEX_SCAN(g__1 "Shop"."Version__pkey") NO_GATHER(g__1) NO_GATHER(q__3) NESTED_LOOP_PLAIN(q__3)'; PREPARE s__p2s3bmgyumna4kmugkf4xacgcoqctgejhitgtdpptbitslttxlha("Shop"."Sku") AS SELECT DISTINCT $1::"Shop"."Sku" AS "identifier", q__3."number" + 1::int8 AS "number" FROM "Shop"."Version" AS g__1 JOIN LATERAL (SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = g__1."identifier" ORDER BY g__0."number" DESC LIMIT 1::int8 OFFSET 0) AS q__3 ON true WHERE g__1."identifier" = $1::"Shop"."Sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__fnv625mcsqjfcowqezgixbhpsxt5g667ouiasosextqqp552ro5q("Shop"."Sku") AS SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = $1::"Shop"."Sku" ORDER BY g__0."number" DESC LIMIT 1::int8;
<<<<<<< b2786255986217be40918c801099ad0c28f91159
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174
SET pg_plan_advice.advice = E''; PREPARE s__pkdrmv5l7olb2uotlc4gk4by6ufdaymefgdtnlg6ffus4iqb6zoq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__hzxvdmudsrca7ptwlupuvna2wys6iy2c33kbb3zoe2vbkihjlxsa($1::"Shop"."Sku") AS __c;
=======
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0@q__3 "Shop"."Version__pkey") NO_GATHER(g__0@q__3) JOIN_ORDER(g__1 q__3) INDEX_ONLY_SCAN(g__1 "Shop"."Version__pkey") NO_GATHER(g__1) NO_GATHER(q__3) NESTED_LOOP_PLAIN(q__3)'; PREPARE s__apniufxxg266d5vnqo7oiufz6mixqun3ilmnzosr6y2sbuq7blra("Shop"."Sku") AS SELECT DISTINCT $1::"Shop"."Sku" AS "identifier", q__3."number" + 1::int8 AS "number" FROM "Shop"."Version" AS g__1 JOIN LATERAL (SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = g__1."identifier" ORDER BY g__0."number" DESC LIMIT 1::int8 OFFSET 0) AS q__3 ON true WHERE g__1."identifier" = $1::"Shop"."Sku";
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Shop"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__5j7z4mvsryk3mzolhcazubahbtqde7tcsx6x347nrggw3c36gvtq("Shop"."Sku") AS SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = $1::"Shop"."Sku" ORDER BY g__0."number" DESC LIMIT 1::int8;
SET pg_plan_advice.advice = E''; PREPARE s__4wyncsnnsvnpg4pds4fl2bgkd3umwiy6qrmacbjebyhjv2qcuzjq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__e6yxsawstmeavgpkd4c7zsk5zc3feehdungqpfna7di6h3myz7va($1::"Shop"."Sku") AS __c;
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7
=======
SET pg_plan_advice.advice = E''; PREPARE s__jdz5rwlrgi3ouhc7tetf6jrucamzchcaldgpjckx2maby432ernq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__u2accmcir6rc5hwaqka2evrhpzjzqwaoxlqfr24sihdyc2dcpkka($1::"Shop"."Sku") AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675
=======
SET pg_plan_advice.advice = E''; PREPARE s__jdz5rwlrgi3ouhc7tetf6jrucamzchcaldgpjckx2maby432ernq("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__u2accmcir6rc5hwaqka2evrhpzjzqwaoxlqfr24sihdyc2dcpkka($1::"Shop"."Sku") AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86
