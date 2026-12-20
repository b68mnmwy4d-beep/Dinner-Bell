# Future hooks (not wired up in step 1)

- `suggest.ts`: step 2, "Find new recipes" via a cloud function that holds the Claude API key.
- `sales.ts`: step 3, weekly sale items from Costco, Lunds & Byerlys and Target.

The app never calls these yet. When the cloud function exists, set `API_BASE` in `config.ts`.
