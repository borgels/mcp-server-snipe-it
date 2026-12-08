# Security

Report vulnerabilities as described in [SECURITY.md](../SECURITY.md). The gateway's key admission, sink check, answers and errors are described in [embedding.md](embedding.md).

## Security model

- In shared-token mode every caller acts as the owner of `SNIPEIT_API_TOKEN`. With per-user auth each caller acts with their own enrolled Snipe-IT token, so Snipe-IT applies that person's permissions.
- Deciding who may reach this server, and asserting who the caller is (`X-MCP-User`), belongs in an identity-aware gateway in front of it. `MCP_HTTP_TOKEN` only authenticates that gateway.
- Tool access is not data access: `SNIPEIT_ENABLE_WRITES` and the tool set limit what can be called, not what the token can read.
- The HTTP server does not terminate TLS. Run it on a private network or behind a TLS-terminating proxy; the enrollment page in particular must only be exposed over HTTPS.
- Upstream redirects are never followed, so the token is only sent to `SNIPEIT_BASE_URL`. Error bodies are read up to 64 KB, tokens are redacted before error text is truncated, and error URLs omit query strings.
