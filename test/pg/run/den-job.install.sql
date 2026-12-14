-- A den flow's installation as the den-lease harness runs it, in the shape den's runtime calls (packages/run/src/den.ts):
-- one task kind's tasks and their endings, the ending its own relation (a task is ended exactly when a row of
-- den_job.ended names it), and the rows a done ending commits with it (a LoadStandards release's, at scale: each task
-- states how many). The stand-in for the install SQL Den.Emit generates for a real flow, which replaces this file
-- through den-lease.job.ts. Run as a superuser after web.install.sql, so the fixture login l_qti_web holds its grants
-- and a case's login, granted l_qti_web, inherits them.
CREATE SCHEMA den_job;
CREATE TABLE den_job.task (
	root text NOT NULL,
	task text NOT NULL,
	input text NOT NULL,
	rows int8 NOT NULL CHECK (rows >= 0),
	attempt int8 NOT NULL,
	holder text NOT NULL,
	claimed_until int8 NOT NULL,
	PRIMARY KEY (root, task)
);
CREATE TABLE den_job.ended (
	root text NOT NULL,
	task text NOT NULL,
	how text NOT NULL CHECK (how IN ('done', 'failed', 'spent', 'lapsed')),
	PRIMARY KEY (root, task),
	FOREIGN KEY (root, task) REFERENCES den_job.task (root, task)
);
CREATE TABLE den_job.output (
	root text NOT NULL,
	task text NOT NULL,
	n int8 NOT NULL,
	body text NOT NULL,
	PRIMARY KEY (root, task, n),
	FOREIGN KEY (root, task) REFERENCES den_job.ended (root, task)
);
GRANT USAGE ON SCHEMA den_job TO l_qti_web;
GRANT SELECT, UPDATE ON den_job.task TO l_qti_web;
GRANT SELECT, INSERT ON den_job.ended TO l_qti_web;
GRANT INSERT ON den_job.output TO l_qti_web;
