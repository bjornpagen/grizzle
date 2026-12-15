ALTER TABLE "__grizzle__TimebackLists".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
