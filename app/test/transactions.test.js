import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTransaction, today } from '../src/transactions.js';

const form = { kind: 'expense', amount: '12.50', description: 'Groceries', occurredOn: '2026-12-10' };

test('accepts a valid transaction, with a point or a comma for cents', () => {
  assert.deepEqual(parseTransaction(form).errors, []);
  const { errors, transaction } = parseTransaction({ ...form, amount: ' 12,5 ', description: ' Groceries ' });
  assert.deepEqual(errors, []);
  assert.equal(transaction.amount, '12.5');
  assert.equal(transaction.description, 'Groceries');
});

test('refuses bad amounts', () => {
  for (const amount of ['', '0', '0.00', '-5', '1.234', '1,250', '1e3', 'abc', 'NaN', '12345678901']) {
    assert.equal(parseTransaction({ ...form, amount }).errors.length, 1, amount);
  }
});

test('refuses bad types, descriptions and dates', () => {
  for (const change of [
    { kind: 'gift' }, { kind: ['expense', 'income'] }, { description: '   ' }, { description: 'x'.repeat(201) },
    { occurredOn: '2026-02-30' }, { occurredOn: '10/12/2026' }, { occurredOn: '0000-01-01' },
  ]) {
    assert.equal(parseTransaction({ ...form, ...change }).errors.length, 1, JSON.stringify(change));
  }
  assert.equal(parseTransaction(undefined).errors.length, 4);
});

test('uses the family time zone to decide the day', () => {
  const now = new Date('2027-01-01T02:00:00Z');
  assert.equal(today('UTC', now), '2027-01-01');
  assert.equal(today('America/New_York', now), '2026-12-31');
});
