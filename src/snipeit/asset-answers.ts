import { z } from 'zod/v4';
import type { QueryValue, SnipeItClient } from './client.js';

/**
 * The fixed answer forms (MCP outputSchema) of the gateway's list_assets and get_asset_overview, and the mapping of
 * Snipe-IT's answers into them. A host can list the form and check every answer against it, and so read the same
 * fields the same way every time. Conventions:
 *
 * - Field names stay as in Snipe-IT's own answers (snake_case), so the answer reads as it did before the form.
 * - Ids are numbers, as Snipe-IT gives them and as the tools' inputs take them.
 * - Dates as YYYY-MM-DD. Snipe-IT gives its timestamps in its own time zone without an offset, so a timestamp
 *   (last_checkout, last_audit_date, created_at, updated_at) is given as its date only.
 * - The purchase cost as a decimal string with two decimals. Snipe-IT's asset answer does not say the currency, so
 *   there is none; it is never a float.
 * - Status as Snipe-IT's fixed codes (status_type, status_meta), never a translated text.
 * - A value Snipe-IT did not give is null, never left out, so every row has the same fields.
 * - Text as Snipe-IT holds it: the HTML escaping its API adds (&amp; and the like) is undone.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d+\.\d{2}$/;

/** Snipe-IT's status label types. */
export const STATUS_TYPES = ['deployable', 'pending', 'archived', 'undeployable'] as const;
/** status_meta: the status label type, or `deployed` for a deployable asset that is checked out. */
export const STATUS_METAS = ['deployed', 'deployable', 'pending', 'archived', 'undeployable'] as const;
/** The list_assets status filters the overview counts by. */
export const OVERVIEW_STATUSES = ['RTD', 'Deployed', 'Pending', 'Undeployable', 'Archived'] as const;
/** The list_assets `due` lists the overview counts. */
export const OVERVIEW_DUE = ['audits-due', 'audits-overdue', 'checkins-overdue'] as const;
export const ASSIGNEE_TYPES = ['user', 'asset', 'location'] as const;

const dateField = (what: string) => z.string().regex(ISO_DATE).nullable().describe(`${what}, YYYY-MM-DD.`);
const textField = (what: string) => z.string().nullable().describe(what);
const ref = (what: string) =>
  z
    .strictObject({ id: z.number().int(), name: z.string().nullable() })
    .nullable()
    .describe(what);

/** One asset of list_assets. Strict: a field the mapping does not fill is a bug, not data. */
export const assetRowShape = {
  id: z.number().int().describe('Asset id (get_asset assetId).'),
  name: textField('Asset name.'),
  asset_tag: textField('Asset tag.'),
  serial: textField('Serial number.'),
  model: ref('Model.'),
  model_number: textField('Model number.'),
  category: ref('Category.'),
  manufacturer: ref('Manufacturer.'),
  status_label: z
    .strictObject({
      id: z.number().int(),
      name: z.string().nullable().describe('The status label as named in Snipe-IT.'),
      status_type: z.enum(STATUS_TYPES).nullable().describe('The label type.'),
      status_meta: z.enum(STATUS_METAS).nullable().describe('The label type, or deployed when checked out.'),
    })
    .nullable()
    .describe('Status label.'),
  company: ref('Company.'),
  location: ref('Current location.'),
  rtd_location: ref('Default location (where the asset returns to).'),
  assigned_to: z
    .strictObject({
      id: z.number().int(),
      name: z.string().nullable(),
      type: z.enum(ASSIGNEE_TYPES).nullable(),
      username: z.string().nullable().describe('For a user only.'),
      email: z.string().nullable().describe('For a user only.'),
    })
    .nullable()
    .describe('Who or what the asset is checked out to; null when not checked out.'),
  supplier: ref('Supplier.'),
  order_number: textField('Order number.'),
  purchase_date: dateField('Purchase date'),
  purchase_cost: z
    .string()
    .regex(DECIMAL)
    .nullable()
    .describe('Purchase cost as a decimal string with two decimals, in the currency Snipe-IT is set up with (not given).'),
  warranty_months: z.number().int().nullable().describe('Warranty in months.'),
  warranty_expires: dateField('Warranty expiry date'),
  notes: textField('Notes.'),
  requestable: z.boolean().nullable().describe('Whether users can request the asset.'),
  expected_checkin: dateField('Expected check-in date'),
  last_checkout: dateField('Date of the last checkout'),
  last_audit_date: dateField('Date of the last audit'),
  next_audit_date: dateField('Next audit date'),
  created_at: dateField('Date created'),
  updated_at: dateField('Date last changed'),
};

export const listAssetsOutputShape = {
  total: z.number().int().min(0).describe('Assets matching the filters in Snipe-IT, on every page.'),
  offset: z.number().int().min(0).describe('Rows skipped before this page.'),
  limit: z.number().int().min(1).describe('Rows asked for on this page.'),
  complete: z.boolean().describe('False when Snipe-IT gave no total, so total counts this page only.'),
  rows: z
    .array(z.strictObject(assetRowShape))
    .describe("This page. With due: the earliest due first; otherwise in Snipe-IT's order (newest first)."),
};

const countField = z.number().int().min(0).nullable().describe('Null when the count could not be read.');

export const assetOverviewOutputShape = {
  total: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe(
      "Assets in Snipe-IT's asset list, as list_assets without filters counts them (archived left out unless Snipe-IT is set to show them). Null when Snipe-IT gave no total.",
    ),
  by_status: z
    .array(
      z.strictObject({
        status: z.enum(OVERVIEW_STATUSES).describe('RTD = ready to deploy.'),
        count: countField,
        filter: z.strictObject({ status: z.enum(OVERVIEW_STATUSES) }).describe('The list_assets input that lists them.'),
      }),
    )
    .describe('Assets per status, always the five in this order.'),
  due: z
    .array(
      z.strictObject({
        due: z.enum(OVERVIEW_DUE),
        count: countField,
        filter: z.strictObject({ due: z.enum(OVERVIEW_DUE) }).describe('The list_assets input that lists them.'),
      }),
    )
    .describe('Assets due or overdue for audit, and overdue for check-in, as Snipe-IT counts them.'),
  categories: z
    .strictObject({
      total: z.number().int().min(0).describe('Asset categories listed.'),
      rows: z
        .array(
          z.strictObject({
            id: z.number().int(),
            name: z.string().nullable(),
            assets_count: countField.describe("Snipe-IT's count of the category's assets."),
            filter: z.strictObject({ categoryId: z.number().int() }).describe('The list_assets input that lists them.'),
          }),
        )
        .describe('Asset categories, the most assets first.'),
    })
    .describe('Assets per asset category.'),
  complete: z.boolean().describe('False when a count could not be read, or there were more categories than one page.'),
};

// --- mapping ------------------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

/** Undoes the HTML escaping of Snipe-IT's API (Laravel's e()); &amp; last, so "&amp;lt;" stays "&lt;". */
function unescapeHtml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&');
}

export function text(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return null;
  const trimmed = unescapeHtml(value).trim();
  return trimmed === '' ? null : trimmed;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

/** The date of a Snipe-IT date or timestamp: `{date}`, `{datetime}` or a string starting with YYYY-MM-DD. */
export function isoDate(value: unknown): string | null {
  const object = asObject(value);
  const raw = object ? (object.date ?? object.datetime) : value;
  if (typeof raw !== 'string') return null;
  return /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(raw.trim())?.[1] ?? null;
}

/**
 * Snipe-IT's purchase cost as a decimal string with two decimals. Its API formats the cost with two decimals and the
 * separators it is set up with ("1,234.56" or "1.234,56"), so the last separator followed by exactly two digits is the
 * decimal one. Anything else is null, never guessed.
 */
export function decimalCost(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) >= 1e15) return null;
    const hundredths = Math.round(value * 100);
    return Math.abs(value * 100 - hundredths) < 1e-6 ? (hundredths / 100).toFixed(2) : null;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (/^-?\d+$/.test(raw)) return `${raw}.00`;
  const dot = /^(-?\d{1,3}(?:,\d{3})*|-?\d+)\.(\d{2})$/.exec(raw);
  if (dot) return `${dot[1]!.replace(/,/g, '')}.${dot[2]}`;
  const comma = /^(-?\d{1,3}(?:\.\d{3})*|-?\d+),(\d{2})$/.exec(raw);
  if (comma) return `${comma[1]!.replace(/\./g, '')}.${comma[2]}`;
  return null;
}

/** "36 months" (Snipe-IT's text) or 36. */
function months(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : null;
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,4})(?:\s|$)/.exec(value.trim());
  return match ? Number(match[1]) : null;
}

function refOf(value: unknown): { id: number; name: string | null } | null {
  const object = asObject(value);
  const id = int(object?.id);
  return object && id !== null ? { id, name: text(object.name) } : null;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : undefined;
  return values.find(entry => entry.toLowerCase() === lower) ?? null;
}

function statusLabel(value: unknown) {
  const object = asObject(value);
  const id = int(object?.id);
  if (!object || id === null) return null;
  return {
    id,
    name: text(object.name),
    status_type: oneOf(STATUS_TYPES, object.status_type),
    status_meta: oneOf(STATUS_METAS, object.status_meta),
  };
}

function assignee(value: unknown) {
  const object = asObject(value);
  const id = int(object?.id);
  if (!object || id === null) return null;
  return {
    id,
    name: text(object.name),
    type: oneOf(ASSIGNEE_TYPES, object.type),
    username: text(object.username),
    email: text(object.email),
  };
}

/**
 * One Snipe-IT asset in the fixed row form. An id that is not a number fails the form (the answer then goes on as text
 * only): a text id as it is, anything else as null, so no nested value of Snipe-IT's ever leaves through it.
 */
export function assetRow(value: unknown): Json {
  const asset = asObject(value) ?? {};
  return {
    id: int(asset.id) ?? (typeof asset.id === 'string' ? asset.id : null),
    name: text(asset.name),
    asset_tag: text(asset.asset_tag),
    serial: text(asset.serial),
    model: refOf(asset.model),
    model_number: text(asset.model_number),
    category: refOf(asset.category),
    manufacturer: refOf(asset.manufacturer),
    status_label: statusLabel(asset.status_label),
    company: refOf(asset.company),
    location: refOf(asset.location),
    rtd_location: refOf(asset.rtd_location),
    assigned_to: assignee(asset.assigned_to),
    supplier: refOf(asset.supplier),
    order_number: text(asset.order_number),
    purchase_date: isoDate(asset.purchase_date),
    purchase_cost: decimalCost(asset.purchase_cost),
    warranty_months: months(asset.warranty_months),
    warranty_expires: isoDate(asset.warranty_expires),
    notes: text(asset.notes),
    requestable: typeof asset.requestable === 'boolean' ? asset.requestable : null,
    expected_checkin: isoDate(asset.expected_checkin),
    last_checkout: isoDate(asset.last_checkout),
    last_audit_date: isoDate(asset.last_audit_date),
    next_audit_date: isoDate(asset.next_audit_date),
    created_at: isoDate(asset.created_at),
    updated_at: isoDate(asset.updated_at),
  };
}

/** A Snipe-IT asset list (`{total, rows}`) in the fixed form of list_assets. */
export function assetList(response: unknown, offset: number, limit: number): Json {
  const object = asObject(response);
  const rows = Array.isArray(object?.rows) ? object.rows : [];
  const total = int(object?.total);
  return {
    total: total !== null && total >= 0 ? total : rows.length,
    offset,
    limit,
    complete: total !== null && total >= 0 && Array.isArray(object?.rows),
    rows: rows.map(assetRow),
  };
}

/** The sort that puts the earliest due first, for the audit and check-in lists. */
export function dueSort(kind: 'audits' | 'checkins'): Record<string, QueryValue> {
  return { sort: kind === 'audits' ? 'next_audit_date' : 'expected_checkin', order: 'asc' };
}

/** Categories read for the overview: one page. */
const CATEGORY_PAGE = 100;

function totalOf(response: unknown): number | null {
  const total = int(asObject(response)?.total);
  return total !== null && total >= 0 ? total : null;
}

/** The overview: every count with limit=1, the categories from one page of /categories. */
export async function assetOverview(client: SnipeItClient): Promise<Json> {
  const one = { limit: 1, offset: 0 };
  // The first call is not caught: a key Snipe-IT refuses, or an address it cannot reach, fails the whole call.
  const total = totalOf(await client.get('/hardware', one));
  const count = (path: string, query: Record<string, QueryValue>) =>
    client.get(path, query).then(totalOf, () => null);
  const [statusCounts, dueCounts, categories] = await Promise.all([
    Promise.all(OVERVIEW_STATUSES.map(status => count('/hardware', { ...one, status }))),
    Promise.all(
      OVERVIEW_DUE.map(due => {
        const [kind, state] = due.split('-') as ['audits' | 'checkins', 'due' | 'overdue'];
        return count(`/hardware/${kind}/${state}`, one);
      }),
    ),
    client
      .get('/categories', { category_type: 'asset', limit: CATEGORY_PAGE, offset: 0 })
      .then(response => response as unknown, () => undefined),
  ]);

  const categoryObject = asObject(categories);
  const categoryRows = Array.isArray(categoryObject?.rows) ? categoryObject.rows : undefined;
  const categoryTotal = totalOf(categories);
  const rows = (categoryRows ?? [])
    .map(asObject)
    // Snipe-IT filters by category_type itself; the type in its answer is a translated label, so it is not compared.
    .filter((row): row is Json => row !== undefined && int(row.id) !== null)
    .map(row => {
      const id = int(row.id) as number;
      const assets = int(row.assets_count) ?? int(row.item_count);
      return { id, name: text(row.name), assets_count: assets !== null && assets >= 0 ? assets : null, filter: { categoryId: id } };
    })
    .sort((a, b) => (b.assets_count ?? -1) - (a.assets_count ?? -1) || (a.name ?? '').localeCompare(b.name ?? ''));

  const categoriesComplete =
    categoryRows !== undefined && categoryTotal !== null && categoryTotal <= categoryRows.length;
  const complete =
    total !== null &&
    statusCounts.every(value => value !== null) &&
    dueCounts.every(value => value !== null) &&
    categoriesComplete &&
    rows.every(row => row.assets_count !== null);

  return {
    total,
    by_status: OVERVIEW_STATUSES.map((status, index) => ({ status, count: statusCounts[index] ?? null, filter: { status } })),
    due: OVERVIEW_DUE.map((due, index) => ({ due, count: dueCounts[index] ?? null, filter: { due } })),
    categories: { total: rows.length, rows },
    complete,
  };
}
