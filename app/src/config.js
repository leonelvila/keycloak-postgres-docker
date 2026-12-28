function required(env, name) {
  const value = env[name];
  if (!value || value === '<change-me>') {
    throw new Error(`Set ${name} before starting the app.`);
  }
  return value;
}

export function loadConfig(env = process.env) {
  const issuer = required(env, 'OIDC_ISSUER').replace(/\/$/, '');
  const config = {
    appUrl: new URL(required(env, 'APP_URL')).origin,
    sessionSecret: required(env, 'APP_SESSION_SECRET'),
    currency: env.APP_CURRENCY || 'USD',
    locale: env.APP_LOCALE || 'en-US',
    timezone: env.APP_TIMEZONE || 'UTC',
    oidc: {
      issuer,
      // Inside Docker the app can't reach Keycloak at the browser's address.
      internalIssuer: (env.OIDC_INTERNAL_ISSUER || issuer).replace(/\/$/, ''),
      clientId: required(env, 'OIDC_CLIENT_ID'),
    },
  };
  // Throws now, not on the first page view, if one of these is not valid.
  new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.currency });
  new Intl.DateTimeFormat(config.locale, { timeZone: config.timezone });
  return config;
}
