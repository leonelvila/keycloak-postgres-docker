import * as oidc from 'openid-client';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export const ALLOWED_ROLES = ['family-member', 'family-admin'];

/** Signs people in through Keycloak: authorization code flow with PKCE. */
export function createAuth({ appUrl, oidc: { issuer, internalIssuer, clientId } }) {
  const redirectUri = `${appUrl}/auth/callback`;
  const endpoint = (base, name) => `${base}/protocol/openid-connect/${name}`;

  // The browser visits the public address; the app itself calls the internal one.
  const client = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: endpoint(issuer, 'auth'),
      end_session_endpoint: endpoint(issuer, 'logout'),
      token_endpoint: endpoint(internalIssuer, 'token'),
      jwks_uri: endpoint(internalIssuer, 'certs'),
    },
    clientId,
    undefined,
    oidc.None(),
  );
  if (internalIssuer.startsWith('http://')) oidc.allowInsecureRequests(client);
  const keys = createRemoteJWKSet(new URL(endpoint(internalIssuer, 'certs')));

  return {
    async start() {
      const checks = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
      };
      const url = oidc.buildAuthorizationUrl(client, {
        redirect_uri: redirectUri,
        scope: 'openid profile',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(checks.verifier),
        code_challenge_method: 'S256',
      });
      return { url: url.href, checks };
    },

    /** Returns the signed-in user, with `allowed` false if they have no family role. */
    async finish(requestPath, checks) {
      const tokens = await oidc.authorizationCodeGrant(client, new URL(requestPath, appUrl), {
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        pkceCodeVerifier: checks.verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      // Keycloak puts realm roles in the access token, not in the ID token.
      const { payload } = await jwtVerify(tokens.access_token, keys, { issuer });
      const roles = payload.realm_access?.roles ?? [];
      return {
        id: claims.sub,
        name: claims.name || claims.preferred_username || 'Family member',
        idToken: tokens.id_token,
        allowed: ALLOWED_ROLES.some((role) => roles.includes(role)),
      };
    },

    logoutUrl(idToken) {
      return oidc.buildEndSessionUrl(client, {
        id_token_hint: idToken,
        post_logout_redirect_uri: `${appUrl}/`,
      }).href;
    },
  };
}
