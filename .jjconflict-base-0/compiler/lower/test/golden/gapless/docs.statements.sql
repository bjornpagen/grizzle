<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__yg3xejtg437cl4edqilzt7yqikjx65fd6th2cbazcaau444sztga(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__xj4uw4zecnznt2b3wz6xlikpkgkz7dsxtp2hailase6rnj7g5yoa(int8[], text[]) AS SELECT * FROM "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa($1::int8[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__bc6a7uzhnbgox5d3yaiu5tezymffrcry2ainr4ey2cud7xsujykq(text[], int8[]) AS SELECT * FROM "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq($1::text[], $2::int8[]) AS __c;
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__etfmczri5rpymnaakojed5ihaimcdzc4wca2mh6wlhqiuw4wtzeq(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__getlhh3rbaxertlxed777vi3k346hoj2vhsv6r4qn6mh56tp6gqa(int8[], text[]) AS SELECT * FROM "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa($1::int8[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__67ggrrd6xzgrlr3qhhw22q6o5kk4p4frkp5b7lpcjpwfibny5jbq(text[], int8[]) AS SELECT * FROM "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq($1::text[], $2::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
