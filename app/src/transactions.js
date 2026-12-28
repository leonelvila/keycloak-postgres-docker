/** Today's date as YYYY-MM-DD in the family's time zone. */
export function today(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && value >= '1900-01-01';
}

/** Checks a submitted form. Amounts stay strings so that no cents are lost to rounding. */
export function parseTransaction(form = {}) {
  const text = (name) => (typeof form[name] === 'string' ? form[name].trim() : '');
  const values = {
    kind: text('kind'),
    amount: text('amount'),
    description: text('description'),
    occurredOn: text('occurredOn'),
  };
  const errors = [];
  if (!['expense', 'income'].includes(values.kind)) errors.push('Choose expense or income.');

  const amount = values.amount.replace(',', '.');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) === 0) {
    errors.push('Enter an amount above zero, such as 12.50, without thousands separators.');
  }
  if (!values.description) errors.push('Say what it was for.');
  if (values.description.length > 200) errors.push('Keep the description under 200 characters.');
  if (!isDate(values.occurredOn)) errors.push('Enter a valid date.');

  return { values, errors, transaction: { ...values, amount } };
}

export async function addTransaction(db, user, { kind, amount, description, occurredOn }) {
  await db.query(
    `INSERT INTO transactions (kind, amount, description, occurred_on, created_by, created_by_name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [kind, amount, description, occurredOn, user.id, user.name],
  );
}

/** Everything the family recorded in the month that contains `day`. */
export async function monthSummary(db, day) {
  const inMonth = `occurred_on >= date_trunc('month', $1::date)
    AND occurred_on < date_trunc('month', $1::date) + interval '1 month'`;
  const [totals, list] = await Promise.all([
    db.query(
      `SELECT coalesce(sum(amount) FILTER (WHERE kind = 'expense'), 0)::text AS spent,
              coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0)::text AS received,
              coalesce(sum(CASE kind WHEN 'income' THEN amount ELSE -amount END), 0)::text AS net
       FROM transactions WHERE ${inMonth}`,
      [day],
    ),
    db.query(
      `SELECT kind, amount::text, description, to_char(occurred_on, 'YYYY-MM-DD') AS "occurredOn",
              created_by_name AS "createdByName"
       FROM transactions WHERE ${inMonth} ORDER BY occurred_on DESC, id DESC`,
      [day],
    ),
  ]);
  return { ...totals.rows[0], transactions: list.rows };
}
