# mcp-server-snipe-it

A [Model Context Protocol](https://modelcontextprotocol.io) server for the [Snipe-IT](https://snipe-it.readme.io/reference/api-overview) asset management REST API (v1, tested against Snipe-IT v8.6.x). It lets Claude, or any other MCP-capable assistant, answer questions about the company's hardware, licenses, accessories and consumables, and, when changes are turned on, check equipment out and in, register audits and keep assets up to date.

This is an independent, unofficial project. It is not developed, endorsed or supported by Snipe-IT.

- **Reads by default.** Changes run only when you turn them on, and the MCP server has no delete tools.
- **Every person as themselves.** With per-user sign-in, each person links their own Snipe-IT key, so Snipe-IT applies their permissions and records their name.
- **Built to be run for others.** A host can embed a narrow set of tools, and the key is kept out of errors, logs and results.

## What you can ask

The answers below are shortened. The company, people and numbers are made up.

**"Which laptops are checked out to people in Sales?"**
> 14 laptops: 9 MacBook Pro 14 and 5 ThinkPad T14. Two of them (LT-0412 and LT-0433) are past their warranty.

Uses `snipeit_list_entities` (users in the department) and `snipeit_list_assets`.

**"Which assets are due for an audit this month?"**
> 31 assets, most of them in the Aarhus office (19). The oldest was last audited 14 months ago.

Uses `snipeit_list_assets` with the audit due list.

**"How many free seats do we have left on our design software licenses?"**
> 3 of 25 seats are free. The license expires on 31 March.

Uses `snipeit_list_entities` and `snipeit_get_entity` for licenses.

**"Check laptop LT-0519 out to Maria Jensen, who starts on Monday."**
> LT-0519 is checked out to Maria Jensen, with a note that she starts on Monday.

Uses `snipeit_checkout`.

**"Who has had asset MON-0088 over the last year?"**
> Three people: Peter Holm until March, then the meeting room until August, now Lise Bach.

Uses `snipeit_get_asset` with its history.

## What it covers

| Area | What the assistant can do |
|---|---|
| Assets | Search and read, with history, licenses and what is assigned; create and update; check out, check in and audit |
| Licenses, accessories, consumables, components | Read, with seats and checked-out rows; check out and in |
| People and locations | Read users with their assets, locations, departments and companies |
| Reference data | Models, categories, manufacturers, status labels, suppliers, custom fields, fieldsets, kits, maintenances |
| Reports | The activity report |

Settings, backups, LDAP sync, imports and deletes are not offered by the MCP server. Every tool, with filters and custom fields, is in [docs/tools.md](docs/tools.md).

## Quick start

Requires Node.js 22 or later, your Snipe-IT address and a personal API key (in Snipe-IT under your profile, *Manage API Keys*). Build from source:

```bash
git clone https://github.com/borgels/mcp-server-snipe-it.git
cd mcp-server-snipe-it
npm ci
npm run build
# the stdio server is then: node dist/stdio.js
```

Claude Code:

```bash
claude mcp add snipe-it \
  --env SNIPEIT_BASE_URL=<Snipe-IT address> --env SNIPEIT_API_TOKEN=<key> \
  -- node /path/to/mcp-server-snipe-it/dist/stdio.js
```

Claude Desktop (`claude_desktop_config.json`), or any client that launches stdio servers:

```json
{
  "mcpServers": {
    "snipe-it": {
      "command": "node",
      "args": ["/path/to/mcp-server-snipe-it/dist/stdio.js"],
      "env": {
        "SNIPEIT_BASE_URL": "<Snipe-IT address>",
        "SNIPEIT_API_TOKEN": "<key>"
      }
    }
  }
}
```

Add `SNIPEIT_ENABLE_WRITES=true` to allow changes. The HTTP transport, per-user sign-in and every setting are in [docs/configuration.md](docs/configuration.md). Docker images: `ghcr.io/borgels/mcp-server-snipe-it`.

## Security in short

- With one shared key, every caller acts as the key's owner. With per-user sign-in, each person acts with their own key, which goes from their browser to the server and never into the conversation.
- Deciding who may reach the server belongs in a gateway in front of it; the server does not terminate TLS.
- Redirects are never followed, so the key is only sent to your Snipe-IT address, and it is redacted from errors.
- Text from Snipe-IT is treated as data. Users and assignments contain personal data, which reaches the language model your client uses.

More in [docs/security.md](docs/security.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## Documentation

- [docs/tools.md](docs/tools.md): every tool, filters, custom fields, kits and Snipe-IT quirks.
- [docs/configuration.md](docs/configuration.md): shared key or per-user sign-in, settings and the HTTP transport.
- [docs/security.md](docs/security.md): security model.
- [docs/embedding.md](docs/embedding.md): running a narrow set of tools inside your own application (`./gateway`), with deletes, answers, errors and key admission.
- [docs/development.md](docs/development.md): running and testing locally.
- [CHANGELOG.md](CHANGELOG.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The code is source-available under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE) (FSL-1.1-ALv2).

In plain words:

- **Allowed:** reading the code, running it, changing it, using it inside your own organisation (also commercially), using it for non-commercial education and research, and contributing changes back.
- **Not allowed:** making it, or something built from it, available to others as a commercial product or service that competes with it, for example a hosted service with the same functionality.
- **Becomes Apache-2.0:** each version is also licensed under the Apache License 2.0 from two years after it is released.
- **Earlier versions:** versions released before 0.7.0 were licensed under Apache-2.0 and remain so.

The terms in [LICENSE](LICENSE) are what apply; this summary does not replace them. See also [NOTICE](NOTICE).
