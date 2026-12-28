import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { startFakeKeycloak } from './fake-keycloak.js';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('Set TEST_DATABASE_URL to a Postgres database. See README.md.');

// Everything happens in a throwaway schema, so existing tables are never touched.
const schema = `test_${randomBytes(6).toString('hex')}`;
const ana = { id: 'ana-id', name: 'Ana', roles: ['family-member'] };
const ben = { id: 'ben-id', name: 'Ben', roles: ['family-admin'] };
let admin, db, keycloak, app, server, appUrl;
let now = new Date('2026-12-15T12:00:00Z');

before(async () => {
  admin = new pg.Client({ connectionString });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = new pg.Pool({ connectionString, options: `-c search_path=${schema}` });
  await db.query(await readFile(new URL('../src/schema.sql', import.meta.url), 'utf8'));

  keycloak = await startFakeKeycloak('family-finance-app');
  server = createServer((req, res) => app(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${server.address().port}`;
  app = createApp({
    config: loadConfig({
      APP_URL: appUrl, APP_SESSION_SECRET: 'test', OIDC_ISSUER: keycloak.issuer, OIDC_CLIENT_ID: 'family-finance-app',
    }),
    db,
    now: () => now,
  });
});

after(async () => {
  await app?.locals.sessionStore.close();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  await keycloak?.close();
  await db?.end();
  await admin?.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin?.end();
});

beforeEach(async () => {
  now = new Date('2026-12-15T12:00:00Z');
  await db.query('TRUNCATE transactions');
});

/** A minimal browser: keeps the app's cookie and does not follow redirects. */
function browser() {
  let cookie = '';
  const request = async (path, options = {}) => {
    const response = await fetch(new URL(path, appUrl), {
      redirect: 'manual', ...options, headers: { cookie, ...options.headers },
    });
    const set = response.headers.get('set-cookie');
    if (set && new URL(path, appUrl).origin === appUrl) cookie = set.split(';')[0];
    return { status: response.status, location: response.headers.get('location'), text: await response.text() };
  };
  return {
    get: request,
    post: (path, form, origin = appUrl) => request(path, {
      method: 'POST', body: new URLSearchParams(form), headers: { origin },
    }),
    async signIn(person) {
      keycloak.person = person;
      const login = await request('/auth/login');
      const back = await request(login.location);
      return request(back.location);
    },
    get cookie() { return cookie; },
  };
}

const total = (page, id) => page.text.match(new RegExp(`id="${id}">([^<]*)<`))[1];
const entry = (change) => ({ kind: 'expense', amount: '10', description: 'Bread', occurredOn: '2026-12-15', ...change });

test('a family member signs in, adds a transaction and sees the month total', async () => {
  const visitor = browser();
  assert.match((await visitor.get('/')).text, /Sign in/);

  const signedIn = await visitor.signIn(ana);
  assert.equal(signedIn.status, 302);
  assert.equal(signedIn.location, '/');
  assert.equal(total(await visitor.get('/'), 'spent'), '$0.00');

  const added = await visitor.post('/transactions', entry({ amount: '42.10', description: 'Groceries' }));
  assert.equal(added.status, 303);
  const page = await visitor.get('/');
  assert.equal(total(page, 'spent'), '$42.10');
  assert.match(page.text, /Groceries/);
  assert.match(page.text, /Added\./);
  assert.doesNotMatch((await visitor.get('/')).text, /Added\./);
});

test('the family shares one total, and income is kept apart from spending', async () => {
  const first = browser();
  const second = browser();
  await first.signIn(ana);
  await second.signIn(ben);
  await first.post('/transactions', entry({ amount: '0.10' }));
  await second.post('/transactions', entry({ amount: '0.20' }));
  await second.post('/transactions', entry({ kind: 'income', amount: '1000', description: 'Salary' }));

  const page = await first.get('/');
  assert.equal(total(page, 'spent'), '$0.30');
  assert.equal(total(page, 'received'), '$1,000.00');
  assert.equal(total(page, 'net'), '$999.70');
  assert.match(page.text, /Ben/);
});

test('only the current month counts', async () => {
  const visitor = browser();
  await visitor.signIn(ana);
  for (const [occurredOn, amount] of [['2026-11-30', '1'], ['2026-12-01', '2'], ['2026-12-31', '4'], ['2027-01-01', '8']]) {
    await visitor.post('/transactions', entry({ occurredOn, amount }));
  }
  const page = await visitor.get('/');
  assert.equal(total(page, 'spent'), '$6.00');
  assert.match(page.text, /not part of this month/);

  now = new Date('2027-01-02T12:00:00Z');
  assert.equal(total(await visitor.get('/'), 'spent'), '$8.00');
});

test('a mistake keeps what was typed and saves nothing', async () => {
  const visitor = browser();
  await visitor.signIn(ana);
  const page = await visitor.post('/transactions', entry({ amount: 'lots', description: '<b>Bread</b>' }));
  assert.equal(page.status, 422);
  assert.match(page.text, /Enter an amount above zero/);
  assert.match(page.text, /value="&lt;b&gt;Bread&lt;\/b&gt;"/);
  assert.equal((await db.query('SELECT FROM transactions')).rowCount, 0);
});

test('descriptions are shown as text, not as HTML', async () => {
  const visitor = browser();
  await visitor.signIn(ana);
  await visitor.post('/transactions', entry({ description: '<script>alert(1)</script>' }));
  assert.doesNotMatch((await visitor.get('/')).text, /<script>/);
});

test('people who are signed out, lack a family role or come from another site cannot add', async () => {
  const signedOut = browser();
  assert.equal((await signedOut.post('/transactions', entry())).status, 401);

  const guest = browser();
  await guest.signIn({ id: 'guest-id', name: 'Guest', roles: ['offline_access'] });
  assert.equal((await guest.get('/')).status, 403);
  assert.equal((await guest.post('/transactions', entry())).status, 403);

  const member = browser();
  await member.signIn(ana);
  assert.equal((await member.post('/transactions', entry(), 'https://evil.example')).status, 403);
  assert.equal((await db.query('SELECT FROM transactions')).rowCount, 0);
});

test('a sign-in answer is refused when it was not started here, was altered or is reused', async () => {
  keycloak.person = ana;
  const attacker = browser();
  const stolen = (await attacker.get((await attacker.get('/auth/login')).location)).location;

  const victim = browser();
  assert.equal((await victim.get(stolen)).status, 400);
  await victim.get('/auth/login');
  assert.equal((await victim.get(stolen)).status, 400);
  assert.match((await victim.get('/')).text, /Sign in/);

  assert.equal((await attacker.get(stolen)).status, 302);
  assert.equal((await attacker.get(stolen)).status, 400);
});

test('signing in changes the session cookie, and signing out ends the session', async () => {
  const visitor = browser();
  await visitor.get('/auth/login');
  const before = visitor.cookie;
  await visitor.signIn(ana);
  const signedInCookie = visitor.cookie;
  assert.notEqual(signedInCookie, before);

  const out = await visitor.post('/auth/logout', {});
  assert.equal(out.status, 303);
  assert.match(out.location, /\/protocol\/openid-connect\/logout\?id_token_hint=/);
  const reused = await fetch(appUrl, { headers: { cookie: signedInCookie } });
  assert.match(await reused.text(), /Sign in/);
});
