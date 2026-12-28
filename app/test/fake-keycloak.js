import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

/** A stand-in for the few Keycloak endpoints the app calls. Set `person` to choose who signs in. */
export async function startFakeKeycloak(clientId) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  const fake = { person: null };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, fake.issuer);
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (url.pathname.endsWith('/certs')) return json(200, { keys: [jwk] });
    if (url.pathname.endsWith('/auth')) {
      const code = randomUUID();
      codes.set(code, { person: fake.person, query: Object.fromEntries(url.searchParams) });
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.search = new URLSearchParams({ code, state: url.searchParams.get('state'), iss: fake.issuer });
      res.writeHead(302, { Location: back.href });
      return res.end();
    }
    if (url.pathname.endsWith('/token')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      const grant = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      if (!grant || grant.query.code_challenge !== challenge) return json(400, { error: 'invalid_grant' });
      const sign = (claims, audience) => new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'test' })
        .setIssuer(fake.issuer).setAudience(audience).setSubject(grant.person.id)
        .setIssuedAt().setExpirationTime('5m').sign(privateKey);
      return json(200, {
        token_type: 'Bearer',
        expires_in: 300,
        id_token: await sign({ nonce: grant.query.nonce, name: grant.person.name }, clientId),
        access_token: await sign({ realm_access: { roles: grant.person.roles } }, 'account'),
      });
    }
    json(404, {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.issuer = `http://127.0.0.1:${server.address().port}/realms/family`;
  fake.close = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return fake;
}
