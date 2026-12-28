# Family finance app

A family member signs in through Keycloak, adds an expense or income, and sees the current month's total.

It is a Node.js server that renders plain HTML pages (Express) and stores everything in its own Postgres database. There is no build step and no JavaScript in the browser.

## Run it

The app needs the `family` realm in Keycloak, with the `family-finance-app` client and the `family-member` and `family-admin` roles.

1. Copy `.env.example` to `.env`, or add its "Finance app" section to the `.env` you have. Replace each `<change-me>`.
2. **If you have started this setup before**, Postgres already has data and will not run the new database script by itself. Run it once:

   ```sh
   docker compose up -d --wait db
   docker compose exec db bash /docker-entrypoint-initdb.d/init-app-db.sh
   ```

3. Start everything with `docker compose up -d --build`, then open <http://localhost:3000>.

`APP_URL` must be exactly the address people type in the browser, and Keycloak must allow `APP_URL` + `/auth/callback` as a redirect. If you change `KEYCLOAK_HOSTNAME` or `KEYCLOAK_HOSTNAME_PORT`, change `APP_OIDC_ISSUER` to match.

## Guesses to confirm

| Guess | Where to change it |
| --- | --- |
| Everyone in the family sees every transaction and one shared total | `src/transactions.js` |
| One installation serves one family | A larger change |
| One currency, US dollars | `APP_CURRENCY` and `APP_LOCALE` |
| The month follows UTC | `APP_TIMEZONE`, for example `America/New_York` |
| The large number is spending; income and the balance are shown under it | `src/views.js` |
| `family-member` and `family-admin` can do the same things | `src/auth.js` |
| A sign-in lasts 8 hours, so a removed role can keep working for that long | `src/app.js` |

Transactions can't be edited or deleted yet.

## Test it

The tests need Node.js 22 and any Postgres database. They work in a temporary schema that they delete afterwards, and use a stand-in for Keycloak.

```sh
docker run -d --name finance-test-db -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:alpine
npm ci
TEST_DATABASE_URL=postgres://postgres:test@localhost:55432/postgres npm test
```
