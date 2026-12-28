const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

function layout(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body><main>${body}</main></body>
</html>`;
}

export function messagePage(title, text, action = '') {
  return layout(title, `<h1>${escape(title)}</h1><p>${escape(text)}</p>${action}`);
}

export const signOutForm = '<form method="post" action="/auth/logout"><button class="quiet">Sign out</button></form>';

export function signedOutPage() {
  return messagePage(
    'Family finances',
    'Sign in to add transactions and see this month\'s total.',
    '<p><a class="button" href="/auth/login">Sign in</a></p>',
  );
}

export function monthPage({ config, user, day, summary, values, errors = [], notice }) {
  const money = new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.currency });
  // Noon UTC, formatted in UTC, so that a plain date never shifts by a day.
  const date = (value, options) =>
    new Intl.DateTimeFormat(config.locale, { timeZone: 'UTC', ...options }).format(new Date(`${value}T12:00:00Z`));

  const rows = summary.transactions.map((item) => `<li>
    <span><strong>${escape(item.description)}</strong>
    <small>${escape(date(item.occurredOn, { month: 'short', day: 'numeric' }))} · ${escape(item.createdByName)}</small></span>
    <span class="${item.kind}">${escape(money.format(item.kind === 'income' ? item.amount : `-${item.amount}`))}</span>
  </li>`).join('');

  return layout('Family finances', `
<header><span>${escape(user.name)}</span>${signOutForm}</header>
<section>
  <h1>Spent in ${escape(date(day, { month: 'long', year: 'numeric' }))}</h1>
  <p class="total" id="spent">${escape(money.format(summary.spent))}</p>
  <p>Received <b id="received">${escape(money.format(summary.received))}</b> · Balance <b id="net">${escape(money.format(summary.net))}</b></p>
</section>
<section>
  <h2>Add a transaction</h2>
  ${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}
  ${errors.length ? `<ul class="errors" role="alert">${errors.map((error) => `<li>${escape(error)}</li>`).join('')}</ul>` : ''}
  <form method="post" action="/transactions" class="entry">
    <fieldset>
      <legend>Type</legend>
      <label><input type="radio" name="kind" value="expense" ${values.kind === 'income' ? '' : 'checked'}> Expense</label>
      <label><input type="radio" name="kind" value="income" ${values.kind === 'income' ? 'checked' : ''}> Income</label>
    </fieldset>
    <label>Amount (${escape(config.currency)})
      <input name="amount" inputmode="decimal" autocomplete="off" required value="${escape(values.amount)}"></label>
    <label>What for
      <input name="description" maxlength="200" required value="${escape(values.description)}"></label>
    <label>Date
      <input name="occurredOn" type="date" required value="${escape(values.occurredOn)}"></label>
    <button>Add transaction</button>
  </form>
</section>
<section>
  <h2>This month</h2>
  ${rows ? `<ul class="list">${rows}</ul>` : '<p>Nothing recorded yet.</p>'}
</section>`);
}
