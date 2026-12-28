# Family finance sign-in

Keycloak and PostgreSQL in Docker, set up as the sign-in server for a family finance app.

## Start the setup

You need Docker with Docker Compose.

1. Copy the example settings:

   ```sh
   cp .env.example .env
   ```

2. Open `.env` and replace every `<change-me>` with a different password. Use letters and numbers only, because quotes and `$` can break the startup scripts. Git ignores `.env`, so your passwords stay out of the repository.

3. Start it:

   ```sh
   docker compose up -d
   ```

4. Wait until `docker compose logs keycloak` shows `Realm 'family' imported`, then open <http://localhost:8088/admin/>. Sign in with `KEYCLOAK_ADMIN_USER` and `KEYCLOAK_ADMIN_PASSWORD` from `.env`.

This runs Keycloak in development mode. It is for use on your own computer, not on the internet.

## Add a family member

People can't register themselves. You add each person in the admin console:

1. Select **Manage realms**, then **family**. The menu then shows "Family finances" as the current realm.
2. Select **Users** and add a user. Fill in the username, email, first name and last name, then select **Create**.
3. On the **Credentials** tab, select **Set password**. Enter a password of at least 12 characters and leave **Temporary** on, so the person has to choose their own at first sign-in.
4. Everyone gets the `family-member` role automatically. To make someone a family admin, open the **Role mapping** tab, select **Assign role**, then **Realm roles**, and pick `family-admin`.

There is no "forgot password" link, because no email server is set up. To reset a password, repeat step 3.

## What is set up

The settings are in [`keycloak/import/family-realm.json`](keycloak/import/family-realm.json). The file holds no passwords, secrets or users.

Values marked "guess" have not been confirmed.

| Setting | Value | Status |
| --- | --- | --- |
| Realm | `family` | Guess |
| Client ID | `family-finance-app` | Guess |
| App address | `http://localhost:3000` | Guess |
| Address the app returns to after sign-in | `http://localhost:3000/auth/callback` | Guess |
| Role for everyone | `family-member`: adds and sees entries | Confirmed |
| Role for managers | `family-admin`: manages the family's settings and all entries | Confirmed |
| Minimum password length | 12 characters | Guess |

Keycloak only puts the roles in the sign-in token, under `realm_access.roles`. The app decides what each role can do. `family-admin` gives no access to the Keycloak admin console.

The client is public, so it has no secret. It uses the authorization code flow and requires PKCE (S256).

## Change the settings later

Keycloak reads the import file only when the `family` realm doesn't exist yet. After the first start:

- Editing the file does not change a running setup. Make the same change in the admin console.
- Changes made in the admin console are not written back to the file.

To load the file again, delete the `family` realm in the admin console and run `docker compose restart keycloak`. **This deletes every user in the realm.**
