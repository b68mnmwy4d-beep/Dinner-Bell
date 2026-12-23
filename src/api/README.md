# Cloud service client

- `config.ts`: the service's address and how a phone connects to it.
- `suggest.ts`: step 2, "Find new recipes". Calls the service in `worker/`, which holds the Claude API key.
- `sales.ts`: step 3 (not built yet), weekly sale items from Costco, Lunds & Byerlys and Target.
