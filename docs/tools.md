# Tools

The MCP server's tools, filters, custom fields, kits and the Snipe-IT quirks the server handles. The embedded gateway has its own narrower tool set, described in [embedding.md](embedding.md).

## Tools

**Read (always on):** `snipeit_list_assets` (search, meta-status, model/category/location filters, audit/checkin due-lists), `snipeit_get_asset` (by id/tag/serial + licenses/history/assigned), `snipeit_list_entities` + `snipeit_get_entity` (licenses incl. seats, accessories incl. checkedout rows, consumables, components, users incl. their assets, locations, status labels, categories, manufacturers, models, companies, departments, suppliers, custom fields, fieldsets, kits, maintenances, depreciations, groups), `snipeit_get_activity_report`, `snipeit_search_capabilities`.

**Write (opt-in via `SNIPEIT_ENABLE_WRITES=true`):** `snipeit_create_asset`, `snipeit_update_asset`, `snipeit_create_entity`, `snipeit_update_entity` (all PATCH semantics — PUT is never used because it nulls omitted fields), `snipeit_checkout`, `snipeit_checkin`, `snipeit_audit_asset`.

**Per-user auth (opt-in via `SNIPEIT_PER_USER_AUTH=true`):** `snipeit_connect`, `snipeit_status`, `snipeit_disconnect` — see [Authentication](configuration.md#authentication).

**Deliberately absent from the MCP server's own tools:** delete tools (no API restore for most entities), settings/backup endpoints, LDAP sync, import processing. The embedded gateway has four narrow delete tools for records that were never handed out (see [Embedding](embedding.md#embedding-gateway)).

## Filtering

`snipeit_list_entities` takes a `filters` object that goes straight to the index
endpoint, so narrowing happens server-side instead of by paging everything:

```json
{ "entity": "licenses",     "filters": { "expires": true } }
{ "entity": "licenses",     "filters": { "company_id": 3, "maintained": true } }
{ "entity": "users",        "filters": { "department_id": 2, "activated": true } }
{ "entity": "maintenances", "filters": { "asset_id": 17, "completed": false } }
```

The allowed keys per entity are transcribed from the `$request->filled('…')`
guards in each Snipe-IT controller's `index()`, so they are what the API really
honours. **An unknown key is an error, not a no-op** — Snipe-IT ignores
parameters it does not recognise, which would otherwise hand back an unfiltered
list with a 200 and look like a filtered answer. The error names the valid keys.
`search`, `sort`, `order`, `limit` and `offset` have their own arguments and are
refused inside `filters`.

## Custom fields

Custom-field values live on the asset, keyed by **`db_column_name`** (e.g.
`_snipeit_mac_address_1`) — never by display name, which silently does nothing.
Discover the keys first:

```
snipeit_get_entity  entity=fieldsets  id=<id>  include=fields
```

Each field comes back with `db_column_name`, `format` (the server-side
validation regex), `type`, `required`, `field_encrypted`, and
`field_values_array` (the allowed values for a dropdown). Put that key in the
`payload` of `snipeit_create_asset` or the `patch` of `snipeit_update_asset`.

## Kits

Kits can be listed and inspected, but **the API has no kit-checkout endpoint** —
only the web UI hands out a whole kit in one action. Through the API: read the
kit's contents (`entity=kits include=models|licenses|accessories|consumables`),
pick an available asset per model, then call `snipeit_checkout` per item. There
is no atomicity, so check each result rather than assuming the whole kit went
out.

## Gotchas encoded in the server

- Snipe-IT returns **HTTP 200 for business failures** — the client throws on the `status:"error"` envelope instead of trusting the status code.
- Snipe-IT also **ignores query parameters it does not recognise**, so a mistyped filter is indistinguishable from no filter in the response. Hence the per-entity allowlist.
- Accessory and component **checkin uses pivot-row ids**, not entity ids (fetch them via `snipeit_get_entity` with `include=checkedout` / `include=assets`).
- Consumable checkout is irreversible; license-seat checkin on a non-reassignable license burns the seat. Tool descriptions warn about both.
- Lists are `{total, rows}` with `limit`/`offset` (server caps `limit` at 500). Default API throttle is 120 req/min (HTTP 429 + Retry-After).
