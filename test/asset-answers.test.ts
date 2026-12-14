// The fixed answer forms of list_assets and get_asset_overview (src/snipeit/asset-answers.ts). Every record here is made
// up; none comes from a real Snipe-IT.
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it, vi } from 'vitest';
import { createSnipeItGateway, OUTPUT_NOT_IN_FORM_NOTE, snipeItGatewayTools, snipeItToolCatalog } from '../src/gateway.js';
import { decimalCost, isoDate, text } from '../src/snipeit/asset-answers.js';

const TOKEN = 'qqqqwwwwzzzzxxxx1';
const BASE = 'https://assets.example.com';
const resolveHost = vi.fn(async () => ['93.184.216.34']); // A public unicast test address, never contacted. hygiene:allow

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

type Route = (url: URL) => Response | undefined;

/** A Snipe-IT that answers by path (and query), and records every request. */
function snipeit(route: Route) {
  return vi.fn<typeof fetch>(async input => route(new URL(String(input))) ?? jsonResponse({ message: 'not found' }, 404));
}

function gateway(fetchImpl: typeof fetch) {
  return createSnipeItGateway({ apiToken: TOKEN, baseUrl: BASE, fetchImpl, resolveHost });
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
function validatorFor(tool: string) {
  const schema = snipeItToolCatalog.find(entry => entry.name === tool)?.outputSchema;
  expect(schema).toBeDefined();
  return ajv.compile(structuredClone(schema) as object);
}

/** A Snipe-IT hardware row as its API gives it (made up). */
const LAPTOP = {
  id: 41,
  name: 'Bærbar &amp; dock',
  asset_tag: 'LAP-0041',
  serial: 'SN-TEST-0041',
  model: { id: 3, name: 'Notebook 14' },
  byod: false,
  model_number: 'NB14-G2',
  eol: null,
  status_label: { id: 2, name: 'Udleveret', status_type: 'deployable', status_meta: 'deployed' },
  category: { id: 5, name: 'Bærbare' },
  manufacturer: { id: 8, name: 'Eksempel A/S' },
  supplier: null,
  notes: 'Ny skærm 2026',
  order_number: 'PO-1001',
  company: null,
  location: { id: 2, name: 'Kontoret i Aarhus' },
  rtd_location: { id: 1, name: 'Lageret' },
  image: 'https://assets.example.com/uploads/x.png',
  assigned_to: {
    id: 12,
    username: 'mje',
    name: 'Mette Jensen',
    first_name: 'Mette',
    last_name: 'Jensen',
    email: 'mje@example.com',
    employee_number: 'E-12',
    type: 'user',
  },
  warranty_months: '36 months',
  warranty_expires: { date: '2028-03-01', formatted: '01.03.2028' },
  created_at: { datetime: '2025-03-01 09:12:00', formatted: '01.03.2025 09.12' },
  updated_at: { datetime: '2026-11-30 14:02:00', formatted: '30.11.2026 14.02' },
  last_audit_date: { datetime: '2025-12-01 10:00:00', formatted: '01.12.2025 10.00' },
  next_audit_date: { date: '2026-12-01', formatted: '01.12.2026' },
  deleted_at: null,
  purchase_date: { date: '2025-03-01', formatted: '01.03.2025' },
  last_checkout: { datetime: '2025-03-03 08:30:00', formatted: '03.03.2025 08.30' },
  expected_checkin: null,
  purchase_cost: '12.400,00',
  requestable: false,
  custom_fields: { 'Recovery key': { field: '_snipeit_recovery_1', value: 'SECRET-RECOVERY' } },
  available_actions: { checkout: true },
};

const IN_STOCK = {
  id: 42,
  name: null,
  asset_tag: 'LAP-0042',
  serial: null,
  model: { id: 3, name: 'Notebook 14' },
  status_label: { id: 1, name: 'Klar', status_type: 'deployable', status_meta: 'deployable' },
  category: { id: 5, name: 'Bærbare' },
  assigned_to: null,
  warranty_months: null,
  purchase_cost: null,
  next_audit_date: null,
};

describe('list_assets in its fixed form', () => {
  it('declares an outputSchema on list_assets and get_asset_overview only, with an object root', () => {
    const withForm = snipeItToolCatalog.filter(tool => tool.outputSchema).map(tool => tool.name);
    expect(withForm).toEqual(['list_assets', 'get_asset_overview']);
    for (const tool of snipeItToolCatalog.filter(entry => entry.outputSchema)) {
      expect(tool.outputSchema!.type).toBe('object');
      expect(tool.outputSchema!.additionalProperties).toBe(false);
    }
    expect(snipeItGatewayTools.find(tool => tool.name === 'list_assets')?.outputSchema).toEqual(
      snipeItToolCatalog.find(tool => tool.name === 'list_assets')?.outputSchema,
    );
  });

  it('maps each row to the fixed form, with the total of every page', async () => {
    const fetchImpl = snipeit(url => (url.pathname === '/api/v1/hardware' ? jsonResponse({ total: 37, rows: [LAPTOP, IN_STOCK] }) : undefined));
    const result = await gateway(fetchImpl).callTool('list_assets', { categoryId: 5, limit: 2 });
    expect(result.isError).toBeUndefined();
    const data = result.structuredContent as Record<string, unknown>;
    expect(validatorFor('list_assets')(data)).toBe(true);
    expect(data).toMatchObject({ total: 37, offset: 0, limit: 2, complete: true });
    const [laptop, inStock] = data.rows as Array<Record<string, unknown>>;
    expect(laptop).toEqual({
      id: 41,
      name: 'Bærbar & dock',
      asset_tag: 'LAP-0041',
      serial: 'SN-TEST-0041',
      model: { id: 3, name: 'Notebook 14' },
      model_number: 'NB14-G2',
      category: { id: 5, name: 'Bærbare' },
      manufacturer: { id: 8, name: 'Eksempel A/S' },
      status_label: { id: 2, name: 'Udleveret', status_type: 'deployable', status_meta: 'deployed' },
      company: null,
      location: { id: 2, name: 'Kontoret i Aarhus' },
      rtd_location: { id: 1, name: 'Lageret' },
      assigned_to: { id: 12, name: 'Mette Jensen', type: 'user', username: 'mje', email: 'mje@example.com' },
      supplier: null,
      order_number: 'PO-1001',
      purchase_date: '2025-03-01',
      purchase_cost: '12400.00',
      warranty_months: 36,
      warranty_expires: '2028-03-01',
      notes: 'Ny skærm 2026',
      requestable: false,
      expected_checkin: null,
      last_checkout: '2025-03-03',
      last_audit_date: '2025-12-01',
      next_audit_date: '2026-12-01',
      created_at: '2025-03-01',
      updated_at: '2026-11-30',
    });
    // Every field is there, null where Snipe-IT gave nothing.
    expect(Object.keys(inStock!).sort()).toEqual(Object.keys(laptop!).sort());
    expect(inStock).toMatchObject({ name: null, assigned_to: null, warranty_months: null, purchase_cost: null, manufacturer: null });
    // Custom fields, images and actions never leave; the text holds exactly the data.
    expect(JSON.stringify(result)).not.toContain('SECRET-RECOVERY');
    expect(JSON.stringify(result)).not.toContain('uploads');
    expect(result.content[0]!.text).toBe(`Snipe-IT assets.\n\n${JSON.stringify(data)}`);
    const sent = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(sent.searchParams.get('category_id')).toBe('5');
  });

  it('asks for the earliest due first in the audit and check-in lists', async () => {
    const fetchImpl = snipeit(url => (url.pathname.startsWith('/api/v1/hardware/') ? jsonResponse({ total: 1, rows: [LAPTOP] }) : undefined));
    await gateway(fetchImpl).callTool('list_assets', { due: 'audits-due' });
    await gateway(fetchImpl).callTool('list_assets', { due: 'checkins-overdue' });
    const [audits, checkins] = fetchImpl.mock.calls.map(call => new URL(String(call[0])));
    expect(audits!.pathname).toBe('/api/v1/hardware/audits/due');
    expect([audits!.searchParams.get('sort'), audits!.searchParams.get('order')]).toEqual(['next_audit_date', 'asc']);
    expect(checkins!.pathname).toBe('/api/v1/hardware/checkins/overdue');
    expect([checkins!.searchParams.get('sort'), checkins!.searchParams.get('order')]).toEqual(['expected_checkin', 'asc']);
  });

  it('takes the Pending status filter', async () => {
    const fetchImpl = snipeit(() => jsonResponse({ total: 0, rows: [] }));
    const result = await gateway(fetchImpl).callTool('list_assets', { status: 'Pending' });
    expect(result.structuredContent).toEqual({ total: 0, offset: 0, limit: 50, complete: true, rows: [] });
    expect(new URL(String(fetchImpl.mock.calls[0]![0])).searchParams.get('status')).toBe('Pending');
  });

  it('is not complete when Snipe-IT gives no total', async () => {
    const result = await gateway(snipeit(() => jsonResponse({ rows: [IN_STOCK] }))).callTool('list_assets', {});
    expect(result.structuredContent).toMatchObject({ total: 1, complete: false });
    expect(validatorFor('list_assets')(result.structuredContent)).toBe(true);
  });

  it('passes an answer that does not fit the form on as text only, never as an error', async () => {
    const result = await gateway(snipeit(() => jsonResponse({ total: 1, rows: [{ ...IN_STOCK, id: 'x-42' }] }))).callTool('list_assets', {});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toBeUndefined();
    expect(result.content).toHaveLength(1);
    expect(result.content[0]!.text).toContain(OUTPUT_NOT_IN_FORM_NOTE);
    expect(result.content[0]!.text).toContain('"asset_tag":"LAP-0042"');
  });

  it('never passes a nested value of Snipe-IT on through an id that is not a number', async () => {
    const odd = { ...IN_STOCK, id: { custom_fields: { recovery: 'NESTED-SECRET-VALUE' } } };
    const result = await gateway(snipeit(() => jsonResponse({ total: 1, rows: [odd] }))).callTool('list_assets', {});
    expect(result.structuredContent).toBeUndefined();
    expect(result.content[0]!.text).toContain(OUTPUT_NOT_IN_FORM_NOTE);
    expect(result.content[0]!.text).toContain('"id":null');
    expect(JSON.stringify(result)).not.toContain('NESTED-SECRET-VALUE');
  });
});

describe('the value mapping', () => {
  it('reads Snipe-IT costs in either separator style, and nothing it would have to guess', () => {
    expect(decimalCost('1,234.56')).toBe('1234.56');
    expect(decimalCost('1.234,56')).toBe('1234.56');
    expect(decimalCost('12400.50')).toBe('12400.50');
    expect(decimalCost('99,00')).toBe('99.00');
    expect(decimalCost('1500')).toBe('1500.00');
    expect(decimalCost(1499.9)).toBe('1499.90');
    expect(decimalCost('1,234')).toBeNull();
    expect(decimalCost('kr. 100,00')).toBeNull();
    expect(decimalCost('1.005')).toBeNull();
    expect(decimalCost(0.125)).toBeNull();
    expect(decimalCost(null)).toBeNull();
  });

  it('gives dates as YYYY-MM-DD and undoes the HTML escaping', () => {
    expect(isoDate({ date: '2026-12-01', formatted: '01.12.2026' })).toBe('2026-12-01');
    expect(isoDate({ datetime: '2026-12-01 14:02:00', formatted: 'x' })).toBe('2026-12-01');
    expect(isoDate('2026-12-01T14:02:00+01:00')).toBe('2026-12-01');
    expect(isoDate({ formatted: '01.12.2026' })).toBeNull();
    expect(isoDate('01.12.2026')).toBeNull();
    expect(text('Lager &amp; drift &#039;A&#039; &lt;1&gt;')).toBe("Lager & drift 'A' <1>");
    expect(text('&amp;lt;')).toBe('&lt;');
    expect(text('  ')).toBeNull();
  });
});

/** A Snipe-IT with a count for each list (made up), and categories. */
function overviewSnipeit(overrides: { status?: number; categories?: unknown; failAt?: string } = {}) {
  const counts: Record<string, number> = { RTD: 14, Deployed: 61, Pending: 3, Undeployable: 2, Archived: 9 };
  return snipeit(url => {
    const key = `${url.pathname}?${url.searchParams.get('status') ?? ''}`;
    if (overrides.failAt === key) return jsonResponse({ message: 'boom' }, 500);
    if (url.pathname === '/api/v1/hardware') {
      const status = url.searchParams.get('status');
      if (!status) return overrides.status ? jsonResponse({ message: 'no' }, overrides.status) : jsonResponse({ total: 80, rows: [IN_STOCK] });
      return jsonResponse({ total: counts[status] ?? 0, rows: [] });
    }
    if (url.pathname === '/api/v1/hardware/audits/due') return jsonResponse({ total: 7, rows: [] });
    if (url.pathname === '/api/v1/hardware/audits/overdue') return jsonResponse({ total: 4, rows: [] });
    if (url.pathname === '/api/v1/hardware/checkins/overdue') return jsonResponse({ total: 1, rows: [] });
    if (url.pathname === '/api/v1/categories') {
      return jsonResponse(
        overrides.categories ?? {
          total: 3,
          rows: [
            { id: 6, name: 'Skærme', category_type: 'asset', assets_count: 22 },
            { id: 5, name: 'Bærbare', category_type: 'asset', assets_count: 48 },
            { id: 9, name: 'Telefoner', category_type: 'Aktiv', assets_count: 0 },
          ],
        },
      );
    }
    return undefined;
  });
}

describe('get_asset_overview', () => {
  it('counts per status, due and category in one call, each with its list_assets filter', async () => {
    const fetchImpl = overviewSnipeit();
    const result = await gateway(fetchImpl).callTool('get_asset_overview', {});
    expect(result.isError).toBeUndefined();
    expect(validatorFor('get_asset_overview')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toEqual({
      total: 80,
      by_status: [
        { status: 'RTD', count: 14, filter: { status: 'RTD' } },
        { status: 'Deployed', count: 61, filter: { status: 'Deployed' } },
        { status: 'Pending', count: 3, filter: { status: 'Pending' } },
        { status: 'Undeployable', count: 2, filter: { status: 'Undeployable' } },
        { status: 'Archived', count: 9, filter: { status: 'Archived' } },
      ],
      due: [
        { due: 'audits-due', count: 7, filter: { due: 'audits-due' } },
        { due: 'audits-overdue', count: 4, filter: { due: 'audits-overdue' } },
        { due: 'checkins-overdue', count: 1, filter: { due: 'checkins-overdue' } },
      ],
      categories: {
        total: 3,
        rows: [
          { id: 5, name: 'Bærbare', assets_count: 48, filter: { categoryId: 5 } },
          { id: 6, name: 'Skærme', assets_count: 22, filter: { categoryId: 6 } },
          { id: 9, name: 'Telefoner', assets_count: 0, filter: { categoryId: 9 } },
        ],
      },
      complete: true,
    });
    // Counts are read with one row each; only GETs, only the declared paths.
    const requests = fetchImpl.mock.calls.map(call => [call[1]?.method ?? 'GET', new URL(String(call[0]))] as const);
    expect(requests).toHaveLength(10);
    for (const [method, url] of requests) {
      expect(method).toBe('GET');
      if (url.pathname !== '/api/v1/categories') expect(url.searchParams.get('limit')).toBe('1');
      else expect(url.searchParams.get('category_type')).toBe('asset');
    }
    // The filters it names are valid list_assets input.
    for (const row of [...(result.structuredContent as { by_status: Array<{ filter: object }> }).by_status]) {
      const listed = await gateway(overviewSnipeit()).callTool('list_assets', row.filter as never);
      expect(listed.isError).toBeUndefined();
    }
  });

  it('gives null and complete false for a count it could not read, and keeps the rest', async () => {
    const result = await gateway(overviewSnipeit({ failAt: '/api/v1/hardware?Pending' })).callTool('get_asset_overview', {});
    expect(validatorFor('get_asset_overview')(result.structuredContent)).toBe(true);
    expect(result.structuredContent).toMatchObject({
      total: 80,
      complete: false,
      by_status: expect.arrayContaining([{ status: 'Pending', count: null, filter: { status: 'Pending' } }]),
    });
  });

  it('is not complete when there are more categories than one page', async () => {
    const categories = { total: 140, rows: [{ id: 5, name: 'Bærbare', category_type: 'asset', assets_count: 48 }] };
    const result = await gateway(overviewSnipeit({ categories })).callTool('get_asset_overview', {});
    expect(result.structuredContent).toMatchObject({ complete: false, categories: { total: 1 } });
  });

  it('fails as a whole when Snipe-IT refuses the key', async () => {
    const result = await gateway(overviewSnipeit({ status: 401 })).callTool('get_asset_overview', {});
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(result.failure).toEqual({ httpStatus: 401 });
  });
});
