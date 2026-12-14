import { randomBytes, randomInt } from 'node:crypto';
import type { QueryValue, SnipeItClient } from './client.js';
import { assetList, assetOverview, dueSort } from './asset-answers.js';
import { safePathSegment } from './path.js';

/**
 * The narrow operations of the embedded gateway (src/tools/gateway-tools.ts).
 *
 * Every answer is projected onto an allowlist of fields before it leaves: a
 * field that is not named here is never passed on. So a license's product
 * key (`product_key`, the `serial` of a license) is never returned, nor are
 * custom fields of assets (they can hold encrypted values such as recovery
 * keys), addresses, permissions or groups of users (phone numbers and
 * employee numbers only from the person tools, which set them), IP addresses
 * and user agents of the activity log, or anything Snipe-IT adds later.
 */

type Json = Record<string, unknown>;

/** Largest page a gateway list asks for. */
export const GATEWAY_MAX_LIMIT = 100;

function asObject(value: unknown): Json | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

/**
 * A plain value: a string, number or boolean as it is, or an object of only
 * such values (Snipe-IT's `{date, formatted}` dates and `{amount, ...}`
 * values); anything else is dropped.
 */
function plain(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  const object = asObject(value);
  if (object && Object.values(object).every(entry => entry === null || ['string', 'number', 'boolean'].includes(typeof entry))) {
    return { ...object };
  }
  return undefined;
}

/** A related record as `{id, name}` (and `type` where Snipe-IT gives one), or null. */
function ref(value: unknown): unknown {
  const object = asObject(value);
  if (!object) return value === null ? null : undefined;
  return pick(object, { id: plain, name: plain, type: plain });
}

/** Who something is assigned to: id, name and type, and for a person the user name and mail. */
function assignee(value: unknown): unknown {
  const object = asObject(value);
  if (!object) return value === null ? null : undefined;
  return pick(object, { id: plain, name: plain, type: plain, username: plain, email: plain });
}

type Projection = Record<string, (value: unknown) => unknown>;

/** Only the named fields of `source`, each through its projection; fields that come out undefined are left out. */
function pick(source: Json, projection: Projection): Json {
  const out: Json = {};
  for (const [field, project] of Object.entries(projection)) {
    if (!Object.hasOwn(source, field)) continue;
    const value = project(source[field]);
    if (value !== undefined) out[field] = value;
  }
  return out;
}

function projector(projection: Projection): (value: unknown) => Json {
  return value => pick(asObject(value) ?? {}, projection);
}

const ASSET = projector({
  id: plain,
  name: plain,
  asset_tag: plain,
  serial: plain,
  model: ref,
  model_number: plain,
  category: ref,
  manufacturer: ref,
  status_label: value => {
    const object = asObject(value);
    return object ? pick(object, { id: plain, name: plain, status_type: plain, status_meta: plain }) : undefined;
  },
  company: ref,
  location: ref,
  rtd_location: ref,
  assigned_to: assignee,
  supplier: ref,
  order_number: plain,
  purchase_date: plain,
  purchase_cost: plain,
  warranty_months: plain,
  warranty_expires: plain,
  notes: plain,
  requestable: plain,
  expected_checkin: plain,
  last_checkout: plain,
  last_audit_date: plain,
  next_audit_date: plain,
  created_at: plain,
  updated_at: plain,
});

/** A license without its product key: `product_key` and `serial` are not in the allowlist. */
const LICENSE = projector({
  id: plain,
  name: plain,
  company: ref,
  manufacturer: ref,
  category: ref,
  supplier: ref,
  license_name: plain,
  license_email: plain,
  order_number: plain,
  purchase_order: plain,
  purchase_date: plain,
  purchase_cost: plain,
  expiration_date: plain,
  termination_date: plain,
  seats: plain,
  free_seats_count: plain,
  reassignable: plain,
  maintained: plain,
  notes: plain,
  created_at: plain,
  updated_at: plain,
});

const SEAT = projector({
  id: plain,
  license_id: plain,
  name: plain,
  assigned_user: assignee,
  assigned_asset: ref,
  location: ref,
  reassignable: plain,
  notes: plain,
});

const STOCK_ITEM: Projection = {
  id: plain,
  name: plain,
  category: ref,
  manufacturer: ref,
  company: ref,
  location: ref,
  supplier: ref,
  model_number: plain,
  order_number: plain,
  purchase_date: plain,
  purchase_cost: plain,
  qty: plain,
  remaining: plain,
  notes: plain,
  created_at: plain,
  updated_at: plain,
};

const ACCESSORY = projector({ ...STOCK_ITEM, remaining_qty: plain, min_qty: plain, checkouts_count: plain });
const CONSUMABLE = projector({ ...STOCK_ITEM, item_no: plain, min_amt: plain });
const COMPONENT = projector({ ...STOCK_ITEM, serial: plain, min_amt: plain });

/** A user: name, user name, mail, department, location and the counts of what is assigned. Nothing else. */
const USER = projector({
  id: plain,
  name: plain,
  username: plain,
  email: plain,
  department: ref,
  location: ref,
  assets_count: plain,
  licenses_count: plain,
  accessories_count: plain,
  consumables_count: plain,
});

const LOCATION = projector({
  id: plain,
  name: plain,
  parent: ref,
  company: ref,
  city: plain,
  country: plain,
  assets_count: plain,
  assigned_assets_count: plain,
  users_count: plain,
});

const ACTIVITY = projector({
  id: plain,
  created_at: plain,
  action_date: plain,
  action_type: plain,
  item: ref,
  target: ref,
  admin: ref,
  created_by: ref,
  location: ref,
  note: plain,
});

export const REFERENCE_KINDS = ['models', 'categories', 'manufacturers', 'statuslabels', 'suppliers', 'departments'] as const;
export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

const REFERENCE: Record<ReferenceKind, (value: unknown) => Json> = {
  models: projector({ id: plain, name: plain, model_number: plain, manufacturer: ref, category: ref, assets_count: plain }),
  categories: projector({ id: plain, name: plain, category_type: plain, item_count: plain }),
  manufacturers: projector({ id: plain, name: plain }),
  statuslabels: projector({ id: plain, name: plain, type: plain }),
  suppliers: projector({ id: plain, name: plain }),
  departments: projector({ id: plain, name: plain, company: ref, location: ref, users_count: plain }),
};

/** A list answer (`{total, rows}`) with every row projected. */
function list(response: unknown, project: (value: unknown) => Json): { total: number; rows: Json[] } {
  const object = asObject(response);
  const rows = Array.isArray(object?.rows) ? object.rows : [];
  const total = typeof object?.total === 'number' ? object.total : rows.length;
  return { total, rows: rows.map(project) };
}

/** A projection of plain (string, number, boolean or null) values only, for the raw records of a write answer. */
function scalars(fields: readonly string[]): (value: unknown) => Json {
  const scalar = (value: unknown) => (asObject(value) || Array.isArray(value) ? undefined : plain(value));
  return projector(Object.fromEntries(fields.map(field => [field, scalar])));
}

/** The fields of an asset write answer's payload that are passed on. Custom field columns are not among them. */
const ASSET_WRITE = scalars([
  'id',
  'name',
  'asset_tag',
  'serial',
  'model_id',
  'status_id',
  'company_id',
  'location_id',
  'rtd_location_id',
  'supplier_id',
  'assigned_to',
  'assigned_type',
  'order_number',
  'purchase_date',
  'purchase_cost',
  'warranty_months',
  'requestable',
  'notes',
  'note',
  'expected_checkin',
  'last_checkout',
  'last_audit_date',
  'next_audit_date',
  'created_at',
  'updated_at',
]);

/** The fields of a license seat write answer's payload that are passed on: never a serial or key of the license. */
const SEAT_WRITE = scalars(['id', 'license_id', 'assigned_to', 'asset_id', 'notes', 'updated_at']);

/** A write answer (`{status, messages, payload}`): the status, a message text and the allowlisted payload fields. */
function written(response: unknown, project: (value: unknown) => Json): Json {
  const object = asObject(response) ?? {};
  const messages = typeof object.messages === 'string' ? object.messages.slice(0, 500) : undefined;
  return {
    status: typeof object.status === 'string' ? object.status : 'success',
    ...(messages ? { messages } : {}),
    item: project(object.payload),
  };
}

function page(input: { limit?: number; offset?: number }): Record<string, QueryValue> {
  return { limit: Math.min(input.limit ?? 50, GATEWAY_MAX_LIMIT), offset: input.offset ?? 0 };
}

/** Snipe-IT stores the assignee type as its model class. */
const ASSIGNED_TYPES = { user: 'App\\Models\\User', asset: 'App\\Models\\Asset', location: 'App\\Models\\Location' } as const;
export type TargetType = keyof typeof ASSIGNED_TYPES;

// --- reads --------------------------------------------------------------------------------------------------------

/** The token's own user: who every call of an embedded gateway runs as. */
export async function checkConnection(client: SnipeItClient): Promise<unknown> {
  const me = asObject(await client.get('/users/me')) ?? {};
  return { connected: true, user: pick(me, { id: plain, name: plain, username: plain, email: plain }) };
}

export interface GatewayListAssetsInput {
  search?: string;
  status?: 'RTD' | 'Deployed' | 'Pending' | 'Undeployable' | 'Archived' | 'Requestable';
  statusId?: number;
  modelId?: number;
  categoryId?: number;
  manufacturerId?: number;
  companyId?: number;
  locationId?: number;
  assignedTo?: number;
  assignedType?: TargetType;
  due?: 'audits-due' | 'audits-overdue' | 'checkins-due' | 'checkins-overdue';
  limit?: number;
  offset?: number;
}

export async function listAssets(client: SnipeItClient, input: GatewayListAssetsInput): Promise<unknown> {
  const query: Record<string, QueryValue> = {
    search: input.search,
    status: input.status,
    status_id: input.statusId,
    model_id: input.modelId,
    category_id: input.categoryId,
    manufacturer_id: input.manufacturerId,
    company_id: input.companyId,
    location_id: input.locationId,
    assigned_to: input.assignedTo,
    assigned_type: input.assignedTo === undefined ? undefined : ASSIGNED_TYPES[input.assignedType ?? 'user'],
    ...page(input),
  };
  const { limit, offset } = page(input) as { limit: number; offset: number };
  if (input.due) {
    const [kind, state] = input.due.split('-') as ['audits' | 'checkins', 'due' | 'overdue'];
    return assetList(await client.get(`/hardware/${kind}/${state}`, { ...query, ...dueSort(kind) }), offset, limit);
  }
  return assetList(await client.get('/hardware', query), offset, limit);
}

/** Counts of the assets per status, due for audit or check-in, and per category (get_asset_overview). */
export async function getAssetOverview(client: SnipeItClient): Promise<unknown> {
  return assetOverview(client);
}

export async function getAsset(
  client: SnipeItClient,
  input: { assetId?: number; assetTag?: string; serial?: string },
): Promise<unknown> {
  const given = [input.assetId !== undefined, input.assetTag !== undefined, input.serial !== undefined].filter(Boolean);
  if (given.length !== 1) {
    throw new Error('Give exactly one of assetId, assetTag or serial.');
  }
  if (input.assetTag !== undefined) {
    return { asset: ASSET(await client.get(`/hardware/bytag/${safePathSegment(input.assetTag, 'assetTag')}`)) };
  }
  if (input.serial !== undefined) {
    // Several assets can share a serial number: Snipe-IT answers with a list.
    return list(await client.get(`/hardware/byserial/${safePathSegment(input.serial, 'serial')}`), ASSET);
  }
  return { asset: ASSET(await client.get(`/hardware/${input.assetId}`)) };
}

export async function listLicenses(
  client: SnipeItClient,
  input: { search?: string; categoryId?: number; manufacturerId?: number; companyId?: number; expired?: boolean; limit?: number; offset?: number },
): Promise<unknown> {
  return list(
    await client.get('/licenses', {
      search: input.search,
      category_id: input.categoryId,
      manufacturer_id: input.manufacturerId,
      company_id: input.companyId,
      // Snipe-IT reads any filled value as "on": only sent when asked for.
      expires: input.expired === true ? 'true' : undefined,
      ...page(input),
    }),
    LICENSE,
  );
}

export async function getLicense(
  client: SnipeItClient,
  input: { licenseId: number; includeSeats?: boolean; seatsOffset?: number },
): Promise<unknown> {
  const license = LICENSE(await client.get(`/licenses/${input.licenseId}`));
  if (!input.includeSeats) {
    return { license };
  }
  const seats = list(
    await client.get(`/licenses/${input.licenseId}/seats`, { limit: GATEWAY_MAX_LIMIT, offset: input.seatsOffset ?? 0 }),
    SEAT,
  );
  return { license, seats };
}

interface StockListInput {
  search?: string;
  categoryId?: number;
  manufacturerId?: number;
  companyId?: number;
  locationId?: number;
  limit?: number;
  offset?: number;
}

function stockQuery(input: StockListInput): Record<string, QueryValue> {
  return {
    search: input.search,
    category_id: input.categoryId,
    manufacturer_id: input.manufacturerId,
    company_id: input.companyId,
    location_id: input.locationId,
    ...page(input),
  };
}

export async function listAccessories(client: SnipeItClient, input: StockListInput): Promise<unknown> {
  return list(await client.get('/accessories', stockQuery(input)), ACCESSORY);
}

export async function listConsumables(client: SnipeItClient, input: StockListInput): Promise<unknown> {
  return list(await client.get('/consumables', stockQuery(input)), CONSUMABLE);
}

export async function listComponents(client: SnipeItClient, input: StockListInput): Promise<unknown> {
  return list(await client.get('/components', stockQuery(input)), COMPONENT);
}

export async function listUsers(
  client: SnipeItClient,
  input: { search?: string; userId?: number; departmentId?: number; locationId?: number; companyId?: number; limit?: number; offset?: number },
): Promise<unknown> {
  if (input.userId !== undefined) {
    return { user: USER(await client.get(`/users/${input.userId}`)) };
  }
  return list(
    await client.get('/users', {
      search: input.search,
      department_id: input.departmentId,
      location_id: input.locationId,
      company_id: input.companyId,
      ...page(input),
    }),
    USER,
  );
}

export async function listLocations(
  client: SnipeItClient,
  input: { search?: string; parentId?: number; limit?: number; offset?: number },
): Promise<unknown> {
  return list(await client.get('/locations', { search: input.search, parent_id: input.parentId, ...page(input) }), LOCATION);
}

export async function listReferenceData(
  client: SnipeItClient,
  input: { kind: ReferenceKind; search?: string; limit?: number; offset?: number },
): Promise<unknown> {
  return { kind: input.kind, ...list(await client.get(`/${input.kind}`, { search: input.search, ...page(input) }), REFERENCE[input.kind]) };
}

export async function getActivityReport(
  client: SnipeItClient,
  input: {
    itemType?: string;
    itemId?: number;
    actionType?: string;
    targetType?: TargetType;
    targetId?: number;
    limit?: number;
    offset?: number;
  },
): Promise<unknown> {
  // Snipe-IT applies an item or target filter only when both its type and its id are given; one alone would be
  // ignored silently and the answer would look filtered.
  if ((input.itemType === undefined) !== (input.itemId === undefined)) {
    throw new Error('Give itemType and itemId together, or neither.');
  }
  if ((input.targetType === undefined) !== (input.targetId === undefined)) {
    throw new Error('Give targetType and targetId together, or neither.');
  }
  return list(
    await client.get('/reports/activity', {
      item_type: input.itemType,
      item_id: input.itemId,
      action_type: input.actionType,
      target_type: input.targetType,
      target_id: input.targetId,
      limit: Math.min(input.limit ?? 25, GATEWAY_MAX_LIMIT),
      offset: input.offset ?? 0,
    }),
    ACTIVITY,
  );
}

// --- writes -------------------------------------------------------------------------------------------------------

export interface AssetFieldsInput {
  name?: string;
  statusId?: number;
  locationId?: number;
  defaultLocationId?: number;
  notes?: string;
  orderNumber?: string;
  purchaseDate?: string;
  warrantyMonths?: number;
}

function assetFields(input: AssetFieldsInput): Json {
  const body: Json = {
    name: input.name,
    status_id: input.statusId,
    location_id: input.locationId,
    rtd_location_id: input.defaultLocationId,
    notes: input.notes,
    order_number: input.orderNumber,
    purchase_date: input.purchaseDate,
    warranty_months: input.warrantyMonths,
  };
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));
}

export async function createAsset(
  client: SnipeItClient,
  input: AssetFieldsInput & {
    modelId: number;
    statusId: number;
    assetTag?: string;
    serial?: string;
    companyId?: number;
    supplierId?: number;
    purchaseCost?: number;
    requestable?: boolean;
  },
): Promise<unknown> {
  const body: Json = {
    ...assetFields(input),
    model_id: input.modelId,
    status_id: input.statusId,
    ...(input.assetTag !== undefined ? { asset_tag: input.assetTag } : {}),
    ...(input.serial !== undefined ? { serial: input.serial } : {}),
    ...(input.companyId !== undefined ? { company_id: input.companyId } : {}),
    ...(input.supplierId !== undefined ? { supplier_id: input.supplierId } : {}),
    ...(input.purchaseCost !== undefined ? { purchase_cost: input.purchaseCost } : {}),
    ...(input.requestable !== undefined ? { requestable: input.requestable } : {}),
  };
  return written(await client.post('/hardware', body), ASSET_WRITE);
}

export async function updateAsset(client: SnipeItClient, input: AssetFieldsInput & { assetId: number }): Promise<unknown> {
  const body = assetFields(input);
  if (Object.keys(body).length === 0) {
    throw new Error('Give at least one field to change.');
  }
  // PATCH, never PUT: PUT is a full replace and nulls out omitted fields.
  return written(await client.patch(`/hardware/${input.assetId}`, body), ASSET_WRITE);
}

export async function checkoutAsset(
  client: SnipeItClient,
  input: { assetId: number; targetType?: TargetType; targetId: number; expectedCheckin?: string; statusId?: number; note?: string },
): Promise<unknown> {
  const targetType = input.targetType ?? 'user';
  const field = targetType === 'user' ? 'assigned_user' : targetType === 'asset' ? 'assigned_asset' : 'assigned_location';
  return written(
    await client.post(`/hardware/${input.assetId}/checkout`, {
      checkout_to_type: targetType,
      [field]: input.targetId,
      expected_checkin: input.expectedCheckin,
      status_id: input.statusId,
      note: input.note,
    }),
    ASSET_WRITE,
  );
}

export async function checkinAsset(
  client: SnipeItClient,
  input: { assetId: number; locationId?: number; statusId?: number; note?: string },
): Promise<unknown> {
  return written(
    await client.post(`/hardware/${input.assetId}/checkin`, {
      location_id: input.locationId,
      status_id: input.statusId,
      note: input.note,
    }),
    ASSET_WRITE,
  );
}

export async function auditAsset(
  client: SnipeItClient,
  input: { assetId: number; locationId?: number; nextAuditDate?: string; note?: string },
): Promise<unknown> {
  return written(
    await client.post(`/hardware/${input.assetId}/audit`, {
      location_id: input.locationId,
      next_audit_date: input.nextAuditDate,
      note: input.note,
    }),
    ASSET_WRITE,
  );
}

export async function checkoutLicenseSeat(
  client: SnipeItClient,
  input: { licenseId: number; seatId: number; targetType?: 'user' | 'asset'; targetId: number; note?: string },
): Promise<unknown> {
  // Only a free seat is assigned: Snipe-IT keeps an existing assignment of the other kind, so a taken seat is refused.
  const seat = asObject(await client.get(`/licenses/${input.licenseId}/seats/${input.seatId}`)) ?? {};
  if (asObject(seat.assigned_user) || asObject(seat.assigned_asset)) {
    throw new Error('The seat is taken. Free it first with checkin_license_seat, or pick a free seat (get_license with includeSeats).');
  }
  const target = (input.targetType ?? 'user') === 'user' ? { assigned_to: input.targetId } : { asset_id: input.targetId };
  return written(
    await client.patch(`/licenses/${input.licenseId}/seats/${input.seatId}`, { ...target, notes: input.note }),
    SEAT_WRITE,
  );
}

export async function checkinLicenseSeat(
  client: SnipeItClient,
  input: { licenseId: number; seatId: number; note?: string },
): Promise<unknown> {
  return written(
    await client.patch(`/licenses/${input.licenseId}/seats/${input.seatId}`, { assigned_to: null, asset_id: null, notes: input.note }),
    SEAT_WRITE,
  );
}

// --- people (users who are handed equipment) ----------------------------------------------------------------------
//
// The person records equipment is checked out to. Only the fields of an allowlist are ever sent: names, user name,
// email, employee number, job title, phone, department, location, company and notes. Never a password the caller
// chooses, `activated` (whether the person can log in) other than false on creation, permissions, groups, two-factor
// settings, LDAP flags or a manager. A new person is created unable to log in, and only a person who cannot log in
// and holds no permissions or groups is changed.

/** The input fields of the person tools and the Snipe-IT field each one is sent as. */
const PERSON_FIELDS = {
  firstName: 'first_name',
  lastName: 'last_name',
  username: 'username',
  email: 'email',
  employeeNumber: 'employee_num',
  jobTitle: 'jobtitle',
  phone: 'phone',
  departmentId: 'department_id',
  locationId: 'location_id',
  companyId: 'company_id',
  notes: 'notes',
} as const;

export type PersonFieldsInput = { [K in keyof typeof PERSON_FIELDS]?: K extends `${string}Id` ? number : string };

/** The Snipe-IT fields of a person as the person tools return them, read back from Snipe-IT. */
const PERSON = projector({
  id: plain,
  name: plain,
  first_name: plain,
  last_name: plain,
  username: plain,
  email: plain,
  employee_num: plain,
  jobtitle: plain,
  phone: plain,
  department: ref,
  location: ref,
  company: ref,
  notes: plain,
  activated: plain,
});

/** The check of a person could not be made: nothing was changed. Our own text. */
export const PERSON_NOT_CHECKED = 'Snipe-IT did not give what is needed to check the person, so nothing was changed.';

/** Our own text for a person who can log in or holds permissions or groups. */
export const PERSON_REFUSED =
  'Refused: this person can log in to Snipe-IT or holds permissions or groups. Such accounts are changed in Snipe-IT itself, not here. Nothing was changed.';

/** The allowlisted fields given, as Snipe-IT names them. Anything else in the input is never sent. */
function personFields(input: PersonFieldsInput): Json {
  const body: Json = {};
  for (const [field, upstream] of Object.entries(PERSON_FIELDS) as Array<[keyof typeof PERSON_FIELDS, string]>) {
    if (input[field] !== undefined) body[upstream] = input[field];
  }
  return body;
}

/** True when a decoded permissions value grants anything (Snipe-IT writes a grant as 1, "1" or true). */
function grantsSomething(permissions: unknown): boolean {
  if (permissions === null || permissions === '') return false;
  if (typeof permissions === 'string') {
    // Some versions give the stored JSON text; text that is not JSON is taken as a grant.
    try {
      return grantsSomething(JSON.parse(permissions) as unknown);
    } catch {
      return true;
    }
  }
  if (Array.isArray(permissions)) return permissions.length > 0;
  const object = asObject(permissions);
  if (!object) return true;
  return Object.values(object).some(value => {
    if (value === 0 || value === '0' || value === -1 || value === '-1' || value === false || value === null) return false;
    return true;
  });
}

/**
 * Whether a person read from Snipe-IT cannot log in and holds no permissions, role or groups. A field that is left out
 * is not a no: the check fails (PERSON_NOT_CHECKED).
 */
function cannotLogIn(person: Json): boolean {
  if (typeof person.activated !== 'boolean' || !Object.hasOwn(person, 'permissions') || !Object.hasOwn(person, 'groups')) {
    throw new Error(PERSON_NOT_CHECKED);
  }
  const hasRole = person.role !== undefined && person.role !== null;
  return person.activated === false && !grantsSomething(person.permissions) && !holdsGroups(person.groups) && !hasRole;
}

/** Whether a user's `groups` holds any group. Only null, an empty list or `{total: 0}` without rows is none. */
function holdsGroups(groups: unknown): boolean {
  if (groups === null) return false;
  if (Array.isArray(groups)) return groups.length > 0;
  const object = asObject(groups);
  if (object && object.total === 0 && (object.rows === undefined || (Array.isArray(object.rows) && object.rows.length === 0))) {
    return false;
  }
  return true;
}

/** A person read from Snipe-IT, with the id asked for and not deleted. */
async function readPerson(client: SnipeItClient, userId: number): Promise<Json> {
  const person = asObject(await client.get(`/users/${userId}`));
  if (!person || person.id !== userId) throw new Error(PERSON_NOT_CHECKED);
  if (person.deleted_at !== null && person.deleted_at !== undefined) {
    throw new Error('Refused: the person is deleted in Snipe-IT. Nothing was changed.');
  }
  return person;
}

/** The value a person read from Snipe-IT holds for a field the tools send (a related record by its id). */
function heldValue(person: Json, upstream: string): unknown {
  if (upstream.endsWith('_id')) {
    const related = person[upstream.slice(0, -3)];
    if (related === null || related === undefined) return null;
    const id = asObject(related)?.id;
    return typeof id === 'number' ? id : null;
  }
  const value = plain(person[upstream]);
  return value === undefined ? null : value;
}

/**
 * A password nobody knows, for Snipe-IT versions that require one on creation: 32 random bytes and one character of
 * each kind a complexity setting may ask for. It is never returned, logged or stored; the person is created with
 * `activated: false`, so it cannot be used to log in.
 */
function unknownPassword(): string {
  const pick = (set: string) => set[randomInt(set.length)]!;
  return `${randomBytes(32).toString('base64url')}${pick('ABCDEFGHJKLMNPQRSTUVWXYZ')}${pick('abcdefghijkmnopqrstuvwxyz')}${pick('23456789')}${pick('!#%+:=?@')}`;
}

/**
 * Create a person who is handed equipment. Created unable to log in (`activated: false`), with no permissions and no
 * groups; read back afterwards, and an error if Snipe-IT shows the person able to log in anyway.
 */
export async function createPerson(
  client: SnipeItClient,
  input: PersonFieldsInput & { firstName: string; username: string },
): Promise<unknown> {
  const password = unknownPassword();
  const answer = asObject(
    await client.post('/users', { ...personFields(input), activated: false, password, password_confirmation: password }),
  );
  const userId = asObject(answer?.payload)?.id;
  if (answer?.status !== 'success' || typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Snipe-IT did not confirm the new person with an id. Look it up with list_users before trying again.');
  }
  // The person exists from here on: a failed read-back must say so, never that nothing changed.
  let person: Json;
  let checked: boolean;
  try {
    person = await readPerson(client, userId);
    checked = cannotLogIn(person);
  } catch {
    throw new Error(
      `Snipe-IT created the person (userId ${userId}), but reading it back failed, so it could not be checked that the person cannot log in and holds no permissions or groups. Check the person in Snipe-IT.`,
    );
  }
  if (!checked) {
    throw new Error(
      `Snipe-IT created the person (userId ${userId}) but shows it able to log in or holding permissions or groups. Check the person in Snipe-IT.`,
    );
  }
  return { created: true, userId, user: PERSON(person) };
}

/**
 * Change a person who is handed equipment. Reads the person first and changes only one who cannot log in and holds no
 * permissions, role or groups; sends only the fields given, by PATCH; reads the person again and returns what
 * Snipe-IT holds, with the old values of the fields sent as `before`.
 */
export async function updatePerson(client: SnipeItClient, input: PersonFieldsInput & { userId: number }): Promise<unknown> {
  const body = personFields(input);
  if (Object.keys(body).length === 0) {
    throw new Error('Give at least one field to change.');
  }
  const person = await readPerson(client, input.userId);
  if (!cannotLogIn(person)) throw new Error(PERSON_REFUSED);
  const before = Object.fromEntries(Object.keys(body).map(field => [field, heldValue(person, field)]));
  const answer = asObject(await client.patch(`/users/${input.userId}`, body));
  if (answer?.status !== 'success') {
    throw new Error('Snipe-IT did not confirm the change. Look the person up with list_users before trying again.');
  }
  const after = await readPerson(client, input.userId);
  return {
    updated: true,
    userId: input.userId,
    before,
    after: Object.fromEntries(Object.keys(body).map(field => [field, heldValue(after, field)])),
    user: PERSON(after),
    ...(body.location_id !== undefined ? { note: LOCATION_MOVES_ASSETS } : {}),
  };
}

/** Our own note on a changed location: the rule Snipe-IT applies, not a checked effect. */
export const LOCATION_MOVES_ASSETS = "Snipe-IT moves the person's checked-out assets with them.";

// --- deletes ------------------------------------------------------------------------------------------------------
//
// Each delete reads the record and its activity first and deletes only what was never handed out: a check that cannot
// be made deletes nothing (a field that is left out is not a no). Snipe-IT soft-deletes: the record is kept, marked
// deleted. The record is read again afterwards, and the answer says what happened.

/** The check before a delete could not be made: nothing was deleted. Our own text. */
export const DELETE_NOT_CHECKED = 'Snipe-IT did not give what is needed to check it, so nothing was deleted.';

/**
 * Activity that is no history: the record was created and its fields changed. Compared with the action type as
 * Snipe-IT's API writes it in English (its default language); an instance in another language gives other words,
 * and then nothing is deleted.
 */
const NO_HISTORY_ACTIONS: ReadonlySet<string> = new Set(['create new', 'update']);

/** Activity rows read per check: one page, and a record with more activity is refused. */
const ACTIVITY_CHECKED = 100;

function refusedWithHistory(what: string): Error {
  return new Error(`Refused: the ${what} has history in Snipe-IT (it has been handed out, checked in, audited or the like), so it is not deleted. Nothing was deleted.`);
}

/** A whole number given in the answer, or the check fails. */
function count(record: Json, field: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(DELETE_NOT_CHECKED);
  return value;
}

/** A field given in the answer as null, or the check fails; a value means history. */
function nullField(record: Json, field: string, what: string): void {
  if (!Object.hasOwn(record, field)) throw new Error(DELETE_NOT_CHECKED);
  if (record[field] !== null) throw refusedWithHistory(what);
}

/**
 * The record itself, with the id asked for and not already deleted. An asset must give deleted_at (Snipe-IT shows a
 * deleted asset); for the other kinds Snipe-IT shows no deleted record, so a missing deleted_at is not needed.
 */
async function readRecord(client: SnipeItClient, path: string, recordId: number, deletedAtGiven = false): Promise<Json> {
  const record = asObject(await client.get(path));
  if (!record || record.id !== recordId) throw new Error(DELETE_NOT_CHECKED);
  if (deletedAtGiven && !Object.hasOwn(record, 'deleted_at')) throw new Error(DELETE_NOT_CHECKED);
  if (record.deleted_at !== null && record.deleted_at !== undefined) {
    throw new Error('Refused: it is already deleted in Snipe-IT. Nothing was deleted.');
  }
  return record;
}

/** Every activity row of the filter, read in full: only creation and changes of fields, or the record is refused. */
async function onlyCreatedOrChanged(client: SnipeItClient, query: Record<string, QueryValue>, what: string): Promise<void> {
  const answer = asObject(await client.get('/reports/activity', { ...query, limit: ACTIVITY_CHECKED, offset: 0 }));
  const rows = answer?.rows;
  const total = answer?.total;
  if (!Array.isArray(rows) || typeof total !== 'number' || rows.length !== total) throw new Error(DELETE_NOT_CHECKED);
  if (total > ACTIVITY_CHECKED) throw refusedWithHistory(what);
  for (const row of rows) {
    const action = asObject(row)?.action_type;
    if (typeof action !== 'string') throw new Error(DELETE_NOT_CHECKED);
    if (!NO_HISTORY_ACTIONS.has(action.trim().toLowerCase())) throw refusedWithHistory(what);
  }
}

/** The outcome of a delete is not known; our own fixed note. */
export const DELETE_OUTCOME_UNKNOWN =
  'Snipe-IT answered the delete, but reading the record again did not show it deleted. Look it up before trying again.';

/**
 * Send the delete, then read the record again. Snipe-IT's answer to the delete must be a success (an error answer
 * means nothing was deleted, and is thrown). Afterwards the record must be gone (HTTP 404, or Snipe-IT's own
 * not-found answer) or marked deleted (`deleted_at` set); otherwise the outcome is unknown.
 */
async function deleteAndConfirm(client: SnipeItClient, path: string, recordId: number, record: string): Promise<Json> {
  const answer = asObject(await client.delete(path));
  if (answer?.status !== 'success') throw new Error(DELETE_NOT_CHECKED.replace('to check it', 'to confirm the delete'));
  let after: Json | undefined;
  try {
    after = asObject(await client.get(path));
  } catch (error) {
    const status = (error as { status?: unknown }).status;
    // Gone: HTTP 404, or Snipe-IT's own not-found answer (HTTP 200 with status error).
    if (status === 404 || (error instanceof Error && error.name === 'SnipeItAnswerError' && status === 200)) {
      return { deleted: true, [`${record}Id`]: recordId };
    }
    return { deleted: 'unknown', [`${record}Id`]: recordId, note: DELETE_OUTCOME_UNKNOWN };
  }
  if (after && after.id === recordId && after.deleted_at !== null && after.deleted_at !== undefined) {
    return { deleted: true, [`${record}Id`]: recordId, softDeleted: true };
  }
  return { deleted: 'unknown', [`${record}Id`]: recordId, note: DELETE_OUTCOME_UNKNOWN };
}

/**
 * Delete an asset that was never handed out: not checked out now, never checked out or in, never requested or
 * audited (the counters and dates on the asset), no maintenance, and in its activity, as the item or as the target of
 * something else, only creation and changes of fields.
 */
export async function deleteAsset(client: SnipeItClient, input: { assetId: number }): Promise<unknown> {
  const path = `/hardware/${input.assetId}`;
  const asset = await readRecord(client, path, input.assetId, true);
  nullField(asset, 'assigned_to', 'asset');
  nullField(asset, 'last_checkout', 'asset');
  nullField(asset, 'last_audit_date', 'asset');
  for (const field of ['checkout_counter', 'checkin_counter', 'requests_counter']) {
    if (count(asset, field) > 0) throw refusedWithHistory('asset');
  }
  const maintenances = asObject(await client.get('/maintenances', { asset_id: input.assetId, limit: 1, offset: 0 }));
  if (!maintenances || typeof maintenances.total !== 'number' || !Array.isArray(maintenances.rows)) throw new Error(DELETE_NOT_CHECKED);
  if (maintenances.total > 0 || maintenances.rows.length > 0) throw refusedWithHistory('asset');
  await onlyCreatedOrChanged(client, { item_type: 'asset', item_id: input.assetId }, 'asset');
  await onlyCreatedOrChanged(client, { target_type: 'asset', target_id: input.assetId }, 'asset');
  return deleteAndConfirm(client, path, input.assetId, 'asset');
}

/** Delete a license whose seats are all free and whose activity is only creation and changes of fields. */
export async function deleteLicense(client: SnipeItClient, input: { licenseId: number }): Promise<unknown> {
  const path = `/licenses/${input.licenseId}`;
  const license = await readRecord(client, path, input.licenseId);
  if (count(license, 'free_seats_count') !== count(license, 'seats')) throw refusedWithHistory('license');
  await onlyCreatedOrChanged(client, { item_type: 'license', item_id: input.licenseId }, 'license');
  return deleteAndConfirm(client, path, input.licenseId, 'license');
}

/** Delete an accessory with every unit in stock, no checkouts, and only creation and changes in its activity. */
export async function deleteAccessory(client: SnipeItClient, input: { accessoryId: number }): Promise<unknown> {
  const path = `/accessories/${input.accessoryId}`;
  const accessory = await readRecord(client, path, input.accessoryId);
  if (count(accessory, 'remaining_qty') !== count(accessory, 'qty') || count(accessory, 'checkouts_count') > 0) {
    throw refusedWithHistory('accessory');
  }
  await onlyCreatedOrChanged(client, { item_type: 'accessory', item_id: input.accessoryId }, 'accessory');
  return deleteAndConfirm(client, path, input.accessoryId, 'accessory');
}

/** Delete a consumable with every unit left and only creation and changes in its activity. */
export async function deleteConsumable(client: SnipeItClient, input: { consumableId: number }): Promise<unknown> {
  const path = `/consumables/${input.consumableId}`;
  const consumable = await readRecord(client, path, input.consumableId);
  if (count(consumable, 'remaining') !== count(consumable, 'qty')) throw refusedWithHistory('consumable');
  await onlyCreatedOrChanged(client, { item_type: 'consumable', item_id: input.consumableId }, 'consumable');
  return deleteAndConfirm(client, path, input.consumableId, 'consumable');
}
