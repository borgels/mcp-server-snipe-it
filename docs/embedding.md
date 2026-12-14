# Embedding

## Embedding (`./gateway`)

`mcp-server-snipe-it/gateway` lets a host application run a narrow set of
tools in-process instead of over MCP, in the same shape as
`mcp-server-template`. One process can run several gateway instances, for
example one per tenant, each on the customer's own Snipe-IT address.

```ts
import { createSnipeItGateway, normalizeSnipeItBaseUrl, snipeItToolCatalog } from 'mcp-server-snipe-it/gateway';

// Before storing an address a customer typed: throws GatewayConfigError, or returns https://<host>.
const baseUrl = normalizeSnipeItBaseUrl(input.address);

const gateway = createSnipeItGateway({
  apiToken: tenant.snipeItApiKey,
  baseUrl,
  policy: { enableWrites: true, audit: record => log(record) },
});
const result = await gateway.callTool('list_assets', { status: 'Deployed', limit: 20 }, { caller: 'user-1' });
```

The module exports:

- `createSnipeItGateway({ apiToken, baseUrl, fetchImpl?, timeoutMs?, resolveHost?, policy? })`.
  `apiToken` is a Snipe-IT personal API key (sent as `Authorization: Bearer`),
  `baseUrl` the customer's Snipe-IT address (`https://assets.example.com`; the
  client adds `/api/v1`). Both are required and never read from the
  environment. The gateway reads no `SNIPEIT_*` variable at all: not
  `SNIPEIT_API_TOKEN`, `SNIPEIT_BASE_URL`, `SNIPEIT_TIMEOUT_MS` (default 30
  seconds), `SNIPEIT_ENABLE_WRITES` (the host's policy decides), the per-user
  mode and its store (`SNIPEIT_PER_USER_AUTH`, `SNIPEIT_STORE_PATH`,
  `SNIPEIT_ENCRYPTION_KEY`, `SNIPEIT_PUBLIC_BASE_URL`,
  `SNIPEIT_TRUST_FORWARDED_USER`) or `SNIPEIT_AUDIT_LOG`. There are no
  connect, status or disconnect tools: every call runs as the user who owns
  the API key, with that user's Snipe-IT permissions. Per-person rights are
  the host's business.
- `normalizeSnipeItBaseUrl(url)`: a pure check a host can run before it
  stores an address. It returns `https://<host>` (lower case, no trailing slash
  or dot) or throws `GatewayConfigError` with a message starting
  `Snipe-IT address refused:` (`ADDRESS_REFUSED`) that never quotes the value.
  Refused: anything but `https://`, a user name or password, a port, a path, a
  query string or a fragment, an IP address, `localhost` and local or
  single-label names (`.local`, `.internal`, `.lan`, `.home.arpa`, ...).
- `gateway.tools` (the tools enabled on the instance) and
  `gateway.callTool(name, input, { caller, requestId })`. Names are accepted
  with or without the `snipeit_` prefix. Input is validated with the tool's zod
  schema before anything is sent, and unknown fields are refused. The audit
  records of a call hold `caller` only as an HMAC pseudonym (a per-process
  key) and a request id of the server's own; the host's `requestId` is not
  written. An error is recorded as a fixed code (`http_<status>`, `timeout` or
  `error`), never as its message.
- `snipeItGatewayTools`: the definitions (`name` without prefix, `title`,
  `description`, `riskLevel`, `enabledByDefault`, `inputSchema` as JSON Schema
  derived from the zod schema the call is validated with).
- `snipeItToolCatalog`: the same tools, deeply frozen, with `upstream` (method
  and path template of every Snipe-IT request the tool may make) and `broad`
  (no Snipe-IT gateway tool is broad).
- `GatewayConfigError`, `KEY_REFUSED`, `ADDRESS_REFUSED`,
  `PRIVATE_ADDRESS_REFUSED` and the types (`SnipeItGatewayOptions`,
  `SnipeItGateway`, `InstancePolicy`, `AuditSink`, `GatewayToolDefinition`,
  `GatewayToolCatalogEntry`, `GatewayUpstreamOperation`, `GatewayToolResult`,
  `GatewayCallContext` and the JSON types such as `GatewayJsonObject`).
- `list_assets` and `get_asset_overview` have a fixed answer form: their
  definition and catalog entry carry `outputSchema` (JSON Schema, object
  root), and a successful answer's `structuredContent` fits it. An answer that
  does not fit goes on as text only, without `structuredContent`, behind
  `OUTPUT_NOT_IN_FORM_NOTE`.

| Tool | Risk | Default | Snipe-IT requests (on `baseUrl`) |
|---|---|---|---|
| `search_capabilities` | read | on | none |
| `check_connection` | read | on | `GET /api/v1/users/me` |
| `list_assets` | read | on | `GET /api/v1/hardware`, `GET /api/v1/hardware/audits/{state}`, `GET /api/v1/hardware/checkins/{state}` |
| `get_asset_overview` | read | on | `GET /api/v1/hardware`, `GET /api/v1/hardware/audits/{state}`, `GET /api/v1/hardware/checkins/{state}`, `GET /api/v1/categories` |
| `get_asset` | read | on | `GET /api/v1/hardware/{assetId}`, `GET /api/v1/hardware/bytag/{assetTag}`, `GET /api/v1/hardware/byserial/{serial}` |
| `list_licenses` | read | on | `GET /api/v1/licenses` |
| `get_license` | read | on | `GET /api/v1/licenses/{licenseId}`, `GET /api/v1/licenses/{licenseId}/seats` |
| `list_accessories` | read | on | `GET /api/v1/accessories` |
| `list_consumables` | read | on | `GET /api/v1/consumables` |
| `list_components` | read | on | `GET /api/v1/components` |
| `list_users` | read | on | `GET /api/v1/users`, `GET /api/v1/users/{userId}` |
| `list_locations` | read | on | `GET /api/v1/locations` |
| `list_reference_data` | read | on | `GET /api/v1/models`, `/categories`, `/manufacturers`, `/statuslabels`, `/suppliers`, `/departments` (one per call) |
| `get_activity_report` | read | on | `GET /api/v1/reports/activity` |
| `create_asset` | write | off | `POST /api/v1/hardware` |
| `update_asset` | write | off | `PATCH /api/v1/hardware/{assetId}` |
| `checkout_asset` | write | off | `POST /api/v1/hardware/{assetId}/checkout` |
| `checkin_asset` | write | off | `POST /api/v1/hardware/{assetId}/checkin` |
| `audit_asset` | write | off | `POST /api/v1/hardware/{assetId}/audit` |
| `checkout_license_seat` | write | off | `GET /api/v1/licenses/{licenseId}/seats/{seatId}`, `PATCH /api/v1/licenses/{licenseId}/seats/{seatId}` (only a free seat) |
| `checkin_license_seat` | write | off | `PATCH /api/v1/licenses/{licenseId}/seats/{seatId}` |
| `create_user` | write | off | `POST /api/v1/users`, `GET /api/v1/users/{userId}` (read back) |
| `update_user` | write | off | `GET /api/v1/users/{userId}`, `PATCH /api/v1/users/{userId}` (only a person who cannot log in) |
| `delete_asset` | destructive | off | `GET /api/v1/hardware/{assetId}`, `GET /api/v1/maintenances`, `GET /api/v1/reports/activity`, `DELETE /api/v1/hardware/{assetId}` |
| `delete_license` | destructive | off | `GET /api/v1/licenses/{licenseId}`, `GET /api/v1/reports/activity`, `DELETE /api/v1/licenses/{licenseId}` |
| `delete_accessory` | destructive | off | `GET /api/v1/accessories/{accessoryId}`, `GET /api/v1/reports/activity`, `DELETE /api/v1/accessories/{accessoryId}` |
| `delete_consumable` | destructive | off | `GET /api/v1/consumables/{consumableId}`, `GET /api/v1/reports/activity`, `DELETE /api/v1/consumables/{consumableId}` |

The tools are narrow on purpose: there is no generic entity list, get, create
or update in the gateway, no free-form payload and no raw path. The four
delete tools delete only what was never handed out (below). `update_asset` changes only name, status label, location, default
location, notes, order number, purchase date and warranty months. Read tools
get a client that can only `GET`. The MCP server's own tools
(`snipeit_list_entities`, `snipeit_create_entity`, `snipeit_checkout`, ...)
are unchanged.

**People.** `create_user` and `update_user` are for the people equipment is
checked out to. They send only first and last name, user name, email,
employee number, job title, phone, department, location, company and notes.
Never login, passwords, permissions, groups, a manager, LDAP or two-factor
fields: the input schemas are strict, so such a field is refused before
anything is sent.

- `create_user` always sends `activated: false`, so the person cannot log in.
  Older Snipe-IT versions require a password on creation, so the tool sends a
  random one generated per call (32 random bytes plus one character of each
  kind a complexity setting may ask for); it is never returned, logged or
  stored. The person is read back, and the tool reports an error if Snipe-IT
  shows the person able to log in or holding permissions or groups. If the
  read-back fails, the error says the person was created (with its userId)
  but could not be checked, so it should be checked in Snipe-IT.
- `update_user` reads the person first and changes only one who cannot log in
  (`activated: false`) and holds no permission, role or groups. Accounts that
  can log in are changed in Snipe-IT itself, because changing the email or
  user name of such an account could hand someone its login. A field left out
  of Snipe-IT's answer refuses too. Only the fields given are sent, by PATCH.
  The answer has the old values of the fields sent (`before`) and what
  Snipe-IT holds afterwards (`after`, `user`). A new location also moves the
  assets checked out to the person (Snipe-IT does this itself), and the answer
  then has a `note` saying so.

Snipe-IT answers a refused value with HTTP 200 and `"status": "error"`; both
tools report that as an error. The embedded client has a fixed list of the
changes it sends (method and path); any other POST, PATCH or DELETE is
refused before anything is sent.

**Deletes.** Each delete tool reads the record first and refuses one with
history; a check that cannot be made (a field left out, a list without its
total) deletes nothing:

- `delete_asset`: `assigned_to`, `last_checkout` and `last_audit_date` given
  as null, `checkout_counter`, `checkin_counter` and `requests_counter` given
  as 0, no maintenance, and in the activity of the asset (as the item, and as
  the target of something else) only `create new` and `update`.
- `delete_license`: every seat free (`free_seats_count` equals `seats`) and
  only `create new` and `update` in its activity.
- `delete_accessory`: every unit in stock (`remaining_qty` equals `qty`),
  `checkouts_count` 0, and only `create new` and `update` in its activity.
- `delete_consumable`: every unit left (`remaining` equals `qty`) and only
  `create new` and `update` in its activity.

The activity's action types are compared as the API writes them in English
(Snipe-IT's default language): an instance in another language gives other
words, and then nothing is deleted. At most 100 activity entries are read; a
record with more is refused. Snipe-IT soft-deletes the record. It is read
again afterwards: `deleted: true` when it is gone (HTTP 404, or Snipe-IT's own
not-found answer) or marked deleted (`deleted_at` set, then `softDeleted`),
otherwise `deleted: "unknown"` with a note to look it up.

**What an answer holds.** Every answer is projected onto an allowlist of
fields per kind of record; a field not on the list is never passed on. A
license's product key (`product_key`, the license `serial`) is never
returned, nor are custom fields of assets (they can hold encrypted values such
as recovery keys), phone numbers, addresses, employee numbers or permissions
of users, or the IP address, user agent and change details of activity
entries. A user is returned as name, user name, email, department, location
and the counts of what is assigned. `create_user` and `update_user` return the
fields they can set (so also employee number, job title, phone, company and
notes) and whether the person can log in, never permissions or groups.

**Address and network.** Every connection goes only to public addresses:
the host name is resolved and every address must be public unicast
(private, loopback, link-local, carrier-grade NAT, unique local, metadata
and documentation ranges, and IPv4 embedded in IPv6 are refused). With the
built-in fetch the check runs in the connection's own lookup, so the address
checked is the address used (DNS rebinding is checked per connection). With
a host `fetchImpl` the name is checked before every request. A refusal
happens at the call, not at construction, as an error result
`Refused: the Snipe-IT address points to a private or local network address.`
(`PRIVATE_ADDRESS_REFUSED`); a name that does not resolve gives
`Network error calling the Snipe-IT API (GET) (ENOTFOUND).` Redirects are
never followed.

**Instance policy.** With `policy: { enableWrites, disabledTools, audit }`
the host decides the instance's policy: write tools run only with
`enableWrites: true`; disabled tools are left out of `tools` (and out of
`search_capabilities`) and refused when called; audit records go to `audit`
(none without it). `disabledTools` must name gateway tools. A sink that
throws on a start record refuses the call. Without `policy` the instance uses
the default policy (no writes, no disabled tools, no audit records). Every
call runs in a call scope of its own (AsyncLocalStorage), so a call made from
inside another instance's call never inherits its policy, sink, redactor or
caller. There is no process-wide registry of secrets.

**Results.** A successful result is a short English summary line, a blank
line and the data as compact JSON, exactly equal to `structuredContent`. The
data is redacted twice before it is serialised: credential-shaped text
(Authorization headers, Bearer and Basic values, JSON Web Tokens, credential
assignments) and the value of credential-named fields are masked, and the
instance's API key (exact, encoded, and any piece of 6 characters or more, in
strings, keys and the string form of numbers) is replaced by `‹redacted›`. An
answer from Snipe-IT that is not JSON is refused.

**Errors.** The text of an error result is our own English, never Snipe-IT's
response body or messages, a redirect's `Location` or the configured address.
An HTTP failure starts with `Snipe-IT API request failed with HTTP <status>`,
followed by our own hint (401, 403, 404, 422, 429) and the parsed
`retry-after` where there is one. Snipe-IT often answers HTTP 200 with
`{"status":"error","messages":...}`; the gateway turns that into
`Snipe-IT refused the request (it answered with status "error"). ...` without
its messages. Other errors start with `Invalid input for <tool>:`,
`Unsupported Snipe-IT gateway tool.`, `Snipe-IT API responded with a redirect
(HTTP <status>)`, `Network error calling the Snipe-IT API`, `Snipe-IT API
request timed out after`, `Snipe-IT answered with something that is not
JSON`, `Refused: the Snipe-IT address points to a private or local network
address.`, or a policy refusal (`writes are disabled. ...`, `tool is disabled
on this instance by the embedding host: <tool>`).

**Failure metadata.** When Snipe-IT answered with an error (an HTTP error, a
refused redirect, or an answer with `"status": "error"` with the status it
came with, usually 200), the error result also has
`failure: { httpStatus, requestId? }`: the status, and Snipe-IT's request id
from a response header (`REQUEST_ID_HEADERS` in `src/errors.ts`) only when it
is a hex id of 8 to 64 characters (one run of hex digits, or groups of four or
more joined by single hyphens, as in a UUID) and does not hold the shape of a
personal number. It is checked again after redaction. A host can count
failures from it without reading their text. Never the response body,
Snipe-IT's error code or message.

**Key admission and the sink check.** A gateway accepts only an API key of
printable ASCII (0x21-0x7E) of at least 16 characters that shares no piece of
6 characters with a string literal in `src/` (`src/fixed-corpus.generated.ts`,
kept up to date by a test), with the fixed fallbacks (`src/fallbacks.ts`) or
with the tool list. A refused key throws `GatewayConfigError` at construction
(`options.apiToken: A credential was refused: ...`), before anything is built
or sent; the refusal holds no piece of the key, and every error a gateway
throws has no `cause` and a `stack` of only `name: message`. As the very last
step every output (the tool list, each result, each audit record) is checked
in its final form, and one that still holds a piece of the key is replaced by
a fixed fallback. Whether Snipe-IT accepts the key is only known at the first
call (`check_connection`: HTTP 401).

**A key for the gateway.** In Snipe-IT, the user the gateway should act as
creates a personal API key under the user menu, *Manage API Keys* (their
permission group needs the *Self: Create API keys* permission). The key is a
long JSON Web Token; pass it whole. The gateway can do what
that user may do: for the read tools the user needs view rights on assets,
licenses, accessories, consumables, components, users, locations and the
reference data and reports; for the write tools also create, edit, checkout,
checkin and audit on assets and checkout on licenses. Snipe-IT records every
change as that user's.
