# Cloud service client

- `config.ts`: the service's address and how a phone connects to it.
- `client.ts`: sends calls to the service and explains failures.
- `importPage.ts`: "Import from a link". The service fetches the page; `lib/recipePage.ts` reads it.
- `suggest.ts`: step 2, "Find new recipes". Calls the service in `worker/`, which holds the Claude API key.
