**Holds**

**Also seen**
- `test/support/kernel/naming.ts :: stampCall` — now returns an unaliased parenthesized subquery `(SELECT ...)` instead of a bare function call, so any caller placing it in a `FROM` clause without appending its own alias will fail in PostgreSQL with `subquery in FROM must have an alias`.
- `test/support/served-db.ts :: movedServedFixture` — acquires the `"the clock's grant"` owner session in the caller's `Scope.Scope` instead of wrapping the `GRANT` in `Effect.scoped`, keeping that database session open for the entire enclosing scope and unnecessarily adding `Scope.Scope` to its requirements.