import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import connectPg from 'connect-pg-simple';
import { createAuth } from './auth.js';
import { addTransaction, monthSummary, parseTransaction, today } from './transactions.js';
import { messagePage, monthPage, signedOutPage, signOutForm } from './views.js';

const EIGHT_HOURS = 8 * 60 * 60 * 1000;

const regenerate = (req) => new Promise((resolve, reject) => {
  req.session.regenerate((error) => (error ? reject(error) : resolve()));
});
const destroy = (req) => new Promise((resolve, reject) => {
  req.session.destroy((error) => (error ? reject(error) : resolve()));
});

export function createApp({ config, db, now = () => new Date() }) {
  const app = express();
  const auth = createAuth(config);
  const PgStore = connectPg(session);
  const store = new PgStore({ pool: db });
  app.locals.sessionStore = store;
  const secure = config.appUrl.startsWith('https://');

  app.disable('x-powered-by');
  if (secure) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });
  app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Refuse forms submitted from other sites, which would carry the person's cookie.
    if (req.method === 'POST' && req.get('Origin') !== config.appUrl) {
      return res.status(403).send(messagePage('Not allowed', `Open the app at ${config.appUrl} and try again.`));
    }
    next();
  });
  app.use(session({
    name: 'finance.sid',
    secret: config.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure, maxAge: EIGHT_HOURS },
  }));

  app.get('/auth/login', async (req, res) => {
    const { url, checks } = await auth.start();
    req.session.checks = checks;
    res.redirect(url);
  });

  app.get('/auth/callback', async (req, res) => {
    const { checks } = req.session;
    // Each sign-in attempt can be used once.
    delete req.session.checks;
    const tryAgain = '<p><a class="button" href="/auth/login">Try again</a></p>';
    if (!checks) {
      return res.status(400).send(messagePage('Sign-in expired', 'That sign-in link is no longer valid.', tryAgain));
    }
    let user;
    try {
      user = await auth.finish(req.originalUrl, checks);
    } catch (error) {
      console.error('Sign-in failed:', error.code ?? '', error.message);
      return res.status(400).send(messagePage('Sign-in failed', 'Keycloak did not complete the sign-in.', tryAgain));
    }
    await regenerate(req);
    req.session.user = user;
    res.redirect('/');
  });

  app.post('/auth/logout', async (req, res) => {
    const idToken = req.session.user?.idToken;
    await destroy(req);
    res.clearCookie('finance.sid');
    res.redirect(303, idToken ? auth.logoutUrl(idToken) : '/');
  });

  function requireMember(req, res, next) {
    const { user } = req.session;
    if (!user) return res.status(401).send(signedOutPage());
    if (!user.allowed) {
      return res.status(403).send(messagePage(
        'No access yet',
        `${user.name} is signed in but is not a family member in Keycloak. Ask whoever manages the accounts to add the family-member role, then sign in again.`,
        signOutForm,
      ));
    }
    next();
  }

  async function showMonth(req, res, { values, errors, notice } = {}) {
    const day = today(config.timezone, now());
    const summary = await monthSummary(db, day);
    res.send(monthPage({
      config,
      user: req.session.user,
      day,
      summary,
      errors,
      notice,
      values: values ?? { kind: 'expense', amount: '', description: '', occurredOn: day },
    }));
  }

  app.get('/', (req, res, next) => {
    if (!req.session.user) return res.send(signedOutPage());
    next();
  }, requireMember, async (req, res) => {
    const { notice } = req.session;
    delete req.session.notice;
    await showMonth(req, res, { notice });
  });

  app.post('/transactions', requireMember, express.urlencoded({ extended: false }), async (req, res) => {
    const { values, errors, transaction } = parseTransaction(req.body);
    if (errors.length) {
      res.status(422);
      return showMonth(req, res, { values, errors });
    }
    await addTransaction(db, req.session.user, transaction);
    const thisMonth = today(config.timezone, now()).slice(0, 7);
    req.session.notice = transaction.occurredOn.startsWith(thisMonth)
      ? 'Added.'
      : `Saved for ${transaction.occurredOn}, so it is not part of this month's total.`;
    res.redirect(303, '/');
  });

  app.use((req, res) => res.status(404).send(messagePage('Not found', 'There is no page here.')));
  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    res.status(status).send(messagePage('Something went wrong', 'The app could not finish that. Please go back and try again.'));
  });
  return app;
}
