<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'; PREPARE s__7qmducnm7pklh2cppddk7gs4dqso7pst6dpsgk7jwtxxocu7ipca(int8, text) AS SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1::int8 AND g__0."owner" = $2::text ORDER BY g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__flagged__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'; PREPARE s__p2stso4smt4to2mfs6az6u5koklhebxrv5cd2xf3gb4i6cjwizyq(int8, text) AS SELECT g__0."flagged" AS "flagged", g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1::int8 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2::text) ORDER BY g__0."flagged", g__0."identifier" LIMIT 3::int8;
<<<<<<< b2786255986217be40918c801099ad0c28f91159
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6
<<<<<<< 09355407071a28045a71bb39d308fdd8d1024fce
<<<<<<< bb0bcb8524277672f36e1f8636d17585651abd27
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3
SET pg_plan_advice.advice = E''; PREPARE s__7yold262lz2awvr4jz4fsnhnr2zwj75n6tp4iye3sagru3oe522a(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__pwqase77zpc3xtzbmj2wgnszng7r5xpxi6ulyombaa64hwx3lroq(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__s6uyq2eu626fxy53gyr7tugqizacfu2tg5vkbinu223pvsvbxojq($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
>>>>>>> 323d7c62b02ea3cfb8331af54debb66b2f0d2d32
SET pg_plan_advice.advice = E''; PREPARE s__aj3xrmnwoluf6dni2snshk22lhu4vqoc7uj2v6voukdioxdjwluq(int8, text[], text) AS SELECT * FROM "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq($1::int8, $2::text[], $3::text) AS __c;
=======
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'; PREPARE s__dpxxdzar7it2kswvcdhwt3trlkw7g4dgup222zdkgblmngtgltqa(int8, text) AS SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1::int8 AND g__0."owner" = $2::text ORDER BY g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) INDEX_ONLY_SCAN(g__0 "Owned"."Entry__kind__flagged__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'; PREPARE s__yzts2mimjmxqan3vkwyarmf3rfqw4carm4nknb4pavpo4yzy2x3a(int8, text) AS SELECT g__0."flagged" AS "flagged", g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1::int8 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2::text) ORDER BY g__0."flagged", g__0."identifier" LIMIT 3::int8;
SET pg_plan_advice.advice = E''; PREPARE s__uddqeen74t4qgsisx2sjczwtpwia4niz5ouk6sojgnai2h3huncq(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__ebvgpqnnrvfgpwp5nb5ebgiw7rkdfo74av5rf7iuv7x2kz4iyqga($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__m7m6rex7ja5vidy2qjoabadx7serw5m2pwfdamde5wu3vgzqx7jq(int8, text[], text) AS SELECT * FROM "__grizzle__Owned".w__qqfjwwc6qou236vh5nyiyg2pizopv4i3sqv7jceisckd7xeiws2q($1::int8, $2::text[], $3::text) AS __c;
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7
=======
SET pg_plan_advice.advice = E''; PREPARE s__m7eqqjrpjs25zwrgn3vjavzpy6qmfrip5uoec23kygzk5k5gncaq(int8, text, "__grizzle__Owned"."t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea"[]) AS SELECT * FROM "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika($1::int8, $2::text, $3::"__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5dmmyxclyk3jljo4eodgynefdrnntpuc7xuk5fcr7tescs2cecra(int8, "__grizzle__Owned"."t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa"[], text) AS SELECT * FROM "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a($1::int8, $2::"__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], $3::text) AS __c;
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35
=======
SET pg_plan_advice.advice = E''; PREPARE s__m7eqqjrpjs25zwrgn3vjavzpy6qmfrip5uoec23kygzk5k5gncaq(int8, text, "__grizzle__Owned"."t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea"[]) AS SELECT * FROM "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika($1::int8, $2::text, $3::"__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5dmmyxclyk3jljo4eodgynefdrnntpuc7xuk5fcr7tescs2cecra(int8, "__grizzle__Owned"."t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa"[], text) AS SELECT * FROM "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a($1::int8, $2::"__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], $3::text) AS __c;
>>>>>>> 9497676b47d67895ac5e47e101c52a1ffc03faf3
=======
SET pg_plan_advice.advice = E''; PREPARE s__m7eqqjrpjs25zwrgn3vjavzpy6qmfrip5uoec23kygzk5k5gncaq(int8, text, "__grizzle__Owned"."t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea"[]) AS SELECT * FROM "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika($1::int8, $2::text, $3::"__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5dmmyxclyk3jljo4eodgynefdrnntpuc7xuk5fcr7tescs2cecra(int8, "__grizzle__Owned"."t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa"[], text) AS SELECT * FROM "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a($1::int8, $2::"__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], $3::text) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00
=======
SET pg_plan_advice.advice = E''; PREPARE s__m7eqqjrpjs25zwrgn3vjavzpy6qmfrip5uoec23kygzk5k5gncaq(int8, text, "__grizzle__Owned"."t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea"[]) AS SELECT * FROM "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika($1::int8, $2::text, $3::"__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5dmmyxclyk3jljo4eodgynefdrnntpuc7xuk5fcr7tescs2cecra(int8, "__grizzle__Owned"."t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa"[], text) AS SELECT * FROM "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a($1::int8, $2::"__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], $3::text) AS __c;
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7
=======
SET pg_plan_advice.advice = E''; PREPARE s__ne4tablwxdhhc33swowdgo32dx4mqrpa55hahp2a7tewmojqjysq(int8, text, text[], int8[], text[]) AS SELECT * FROM "__grizzle__Owned".w__t4evi435mjnsu5ifhurrz4kwm34q2s4zpdalsvjt7co7gedoredq($1::int8, $2::text, $3::text[], $4::int8[], $5::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__2ahecd7o2f3ncwchqk6ptahpf4v2y24t4epmo42nf3ugusbd3nna(int8, text[], text) AS SELECT * FROM "__grizzle__Owned".w__rd5sqol7ka2n5qx3ieehburv35yypswem6xz3d73getznv5lrmra($1::int8, $2::text[], $3::text) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675
=======
SET pg_plan_advice.advice = E''; PREPARE s__uiqc2ohzmzwqvtzprkl3epcykpzc5erziuemzhul7oxe5wi4bpba(int8, text, "__grizzle__Owned"."t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea"[]) AS SELECT * FROM "__grizzle__Owned".w__bmjhjpt2qukdqqy7y4ehzukpbulk3couv3c2nlmolv3w35l5zy3a($1::int8, $2::text, $3::"__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__dfezjke6f4iixm3chxr72sxyrwwciybx6eiibq3ts5udv2qvafqa(int8, "__grizzle__Owned"."t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa"[], text) AS SELECT * FROM "__grizzle__Owned".w__y7awxwnwczwlgi2uwk3ykcaeabfdm27mz2lom6suqctzhmymay5q($1::int8, $2::"__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], $3::text) AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86
