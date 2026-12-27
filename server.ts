import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clearAgentSession, runGenieTurn } from './server/agent.ts';
import {
  addItemToGroupOrder,
  addToCart,
  advanceOrderDemo,
  cancelOrder,
  clearCart,
  CommerceError,
  createGroupOrder,
  getGroupOrder,
  getMenu,
  getUsualOrders,
  listOrders,
  loadGroupOrderIntoHostCart,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from './server/commerce.ts';
import { eventBroker } from './server/events.ts';
import { getContextualMealPrompt, normalizeAllergens, normalizeDiet } from './server/guardrails.ts';
import { handleMcpRequest, MCP_TOOL_CATALOG } from './server/mcp.ts';
import { store, toSafeUser, verifyPassword } from './server/store.ts';
import type { UserRecord } from './server/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

store.init();

function parseCliFlag(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(`${name}=`));
  return eq ? eq.slice(name.length + 1) : undefined;
}

const app = express();
const PORT = Number(parseCliFlag('--port') || process.env.PORT || 3000);
const HOST = parseCliFlag('--host') || process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

interface AuthedRequest extends Request {
  user?: UserRecord;
  bearerToken?: string;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim() || null;
  }
  // Allow query token ONLY for EventSource SSE endpoints which cannot set custom headers
  if (
    typeof req.query.token === 'string' &&
    req.query.token.trim() &&
    (req.path === '/api/events/stream' || /^\/api\/orders\/[^/]+\/stream$/.test(req.path))
  ) {
    return req.query.token.trim();
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  const user = store.getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in or pass a valid bearer token.' });
    return;
  }
  req.user = user;
  req.bearerToken = token;
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('API error:', err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message });
}

// ---------- Health & Public Metadata ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    restaurants: store.restaurants.length,
    dishes: store.dishes.length,
    mcp_endpoint: '/mcp',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/meta', (_req, res) => {
  const cities = Array.from(new Set(store.restaurants.map((r) => r.city))).sort();
  const cuisines = Array.from(new Set(store.restaurants.map((r) => r.cuisine))).sort();
  const allergens = Array.from(new Set(store.dishes.flatMap((d) => d.allergens))).sort();
  res.json({
    cities,
    cuisines,
    allergens,
    restaurant_count: store.restaurants.length,
    dish_count: store.dishes.length,
    open_count: store.restaurants.filter((r) => r.is_open).length,
    meal_context: getContextualMealPrompt(),
    mcp_tools: MCP_TOOL_CATALOG,
  });
});

// ---------- REQUIRED AUTOMATED TEST CONTRACT ----------
app.post('/api/eval/token', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { user, token } = store.createEvalUserAndToken({
      diet: typeof body.diet === 'string' ? body.diet : 'nonveg',
      allergens: normalizeAllergens(body.allergens),
      city: typeof body.city === 'string' ? body.city : 'Bengaluru',
      budget: typeof body.budget === 'number' ? body.budget : Number(body.budget) || 500,
      address: typeof body.address === 'string' ? body.address : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
    });
    res.status(201).json({ token, user });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Auth & Profile (M1) ----------
app.post('/api/auth/signup', (req, res) => {
  try {
    const { name, email, password, address, city, diet, allergens, budget } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Name is required.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Valid email is required.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Password must be at least 6 characters.' });
      return;
    }
    const user = store.createUser({
      name,
      email,
      password,
      address: typeof address === 'string' ? address : undefined,
      city: typeof city === 'string' ? city : 'Bengaluru',
      diet: normalizeDiet(diet),
      allergens: normalizeAllergens(allergens),
      budget: typeof budget === 'number' ? budget : Number(budget) || 500,
    });
    const token = store.createSession(user.id);
    res.status(201).json({ token, user: toSafeUser(user) });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: err.message });
      return;
    }
    handleError(res, err);
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Email and password are required.' });
      return;
    }
    const user = store.userByEmail.get(email.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Incorrect email or password.' });
      return;
    }
    const token = store.createSession(user.id);
    res.json({ token, user: toSafeUser(user) });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.bearerToken) {
    store.revokeToken(req.bearerToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  res.json({
    user: toSafeUser(user),
    usuals: getUsualOrders(user),
    cart: viewCart(user),
  });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  try {
    const body = req.body ?? {};
    const updated = store.updateUserProfile(req.user!.id, {
      name: body.name,
      address: body.address,
      city: body.city,
      diet: body.diet,
      allergens: body.allergens,
      budget: typeof body.budget === 'number' ? body.budget : Number(body.budget) || undefined,
      lat: typeof body.lat === 'number' ? body.lat : undefined,
      lng: typeof body.lng === 'number' ? body.lng : undefined,
    });
    res.json({ user: toSafeUser(updated), cart: viewCart(updated) });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Commerce REST API (M2) ----------
app.get('/api/restaurants', requireAuth, (req: AuthedRequest, res) => {
  try {
    const result = searchRestaurants(req.user!, {
      query: typeof req.query.q === 'string' ? req.query.q : undefined,
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      veg_only: req.query.veg === 'true',
      jain_only: req.query.jain === 'true',
      max_price: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      min_rating: req.query.minRating ? Number(req.query.minRating) : undefined,
      max_eta_minutes: req.query.maxEta ? Number(req.query.maxEta) : undefined,
      include_closed: req.query.includeClosed === 'true',
      limit: req.query.limit ? Number(req.query.limit) : 120,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res) => {
  try {
    const result = getMenu(req.user!, {
      restaurant_id: String(req.params.id),
      veg_only: req.query.veg === 'true',
      jain_only: req.query.jain === 'true',
      max_price: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      max_spice: req.query.maxSpice ? Number(req.query.maxSpice) : undefined,
      min_spice: req.query.minSpice ? Number(req.query.minSpice) : undefined,
      safe_for_profile: req.query.safeOnly === 'true',
      query: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json(viewCart(req.user!));
});

app.post('/api/cart/items', requireAuth, (req: AuthedRequest, res) => {
  try {
    const result = addToCart(req.user!, {
      dish_id: String(req.body?.dish_id ?? ''),
      quantity: req.body?.quantity !== undefined ? Number(req.body.quantity) : 1,
      replace_cart: Boolean(req.body?.replace_cart),
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.patch('/api/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
  try {
    const cart = updateCartItem(req.user!, String(req.params.dishId), Number(req.body?.quantity));
    res.json({ cart });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
  try {
    const cart = updateCartItem(req.user!, String(req.params.dishId), 0);
    res.json({ cart });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json({ cart: clearCart(req.user!) });
});

app.post('/api/orders/preview', requireAuth, (req: AuthedRequest, res) => {
  try {
    const preview = previewOrder(req.user!, {
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      requested_address: typeof req.body?.delivery_address === 'string' ? req.body.delivery_address : undefined,
    });
    res.json(preview);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  try {
    const order = placeOrder(req.user!, {
      confirmation_id: typeof req.body?.confirmation_id === 'string' ? req.body.confirmation_id : undefined,
      confirm_high_value: Boolean(req.body?.confirm_high_value),
    });
    res.status(201).json({ order, cart: viewCart(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    orders: listOrders(req.user!),
    usuals: getUsualOrders(req.user!),
  });
});

app.get('/api/orders/:id', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ order: trackOrder(req.user!, String(req.params.id)) });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  try {
    const order = cancelOrder(
      req.user!,
      String(req.params.id),
      typeof req.body?.reason === 'string' ? req.body.reason : undefined
    );
    res.json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/orders/:id/advance', requireAuth, (req: AuthedRequest, res) => {
  try {
    const order = advanceOrderDemo(req.user!, String(req.params.id));
    res.json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

// Live SSE Order Tracking (G3)
app.get('/api/events/stream', requireAuth, (req: AuthedRequest, res) => {
  eventBroker.subscribe(req.user!.id, res);
});

app.get('/api/orders/:id/stream', requireAuth, (req: AuthedRequest, res) => {
  try {
    const order = trackOrder(req.user!, String(req.params.id));
    const cleanup = eventBroker.subscribe(req.user!.id, res, order.id);
    res.write(`event: order_update\ndata: ${JSON.stringify({ type: 'order_update', order })}\n\n`);
    req.on('close', cleanup);
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Group Orders (Bonus) ----------
app.post('/api/group-orders', requireAuth, (req: AuthedRequest, res) => {
  try {
    const group = createGroupOrder(req.user!, {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      restaurant_id: typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined,
    });
    res.status(201).json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/group-orders/:id', (req, res) => {
  try {
    res.json({ group: getGroupOrder(String(req.params.id)) });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/group-orders/:id/items', (req, res) => {
  try {
    const group = addItemToGroupOrder(String(req.params.id), {
      member_name: String(req.body?.member_name ?? 'Friend'),
      dish_id: String(req.body?.dish_id ?? ''),
      quantity: req.body?.quantity !== undefined ? Number(req.body.quantity) : 1,
    });
    res.json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/group-orders/:id/load-cart', requireAuth, (req: AuthedRequest, res) => {
  try {
    const cart = loadGroupOrderIntoHostCart(req.user!, String(req.params.id));
    res.json({ cart });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Genie Streaming Chat Agent (M4 + G1) ----------
app.post('/api/chat/reset', requireAuth, (req: AuthedRequest, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : 'default';
  clearAgentSession(req.user!.id, sessionId);
  res.json({ ok: true });
});

app.post('/api/chat', requireAuth, async (req: AuthedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const sessionId = typeof req.body?.sessionId === 'string' && req.body.sessionId.trim() ? req.body.sessionId.trim() : 'default';
  if (!message) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Message cannot be empty.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendSse = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await runGenieTurn({
      user: req.user!,
      bearerToken: req.bearerToken!,
      sessionId,
      message,
      port: PORT,
      callbacks: {
        onEvent: (ev) => sendSse(ev.type, ev.data),
      },
    });
    sendSse('done', {
      interactionId: result.interactionId,
      latencyMs: result.latencyMs,
      toolCallCount: result.toolCalls.length,
      estimatedCostUsd: result.estimatedCostUsd,
      estimatedInputTokens: result.estimatedInputTokens,
      estimatedOutputTokens: result.estimatedOutputTokens,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Genie encountered an error.';
    console.error('Chat error:', err);
    sendSse('error', { message: msg });
  } finally {
    res.end();
  }
});

// ---------- Evals Report Endpoint (M6) ----------
app.get('/api/evals/latest', (_req, res) => {
  const evalPath = path.resolve(process.cwd(), 'evals', 'results.json');
  if (!fs.existsSync(evalPath)) {
    res.json({ available: false, message: 'No eval run recorded yet. Run npm run eval to generate results.' });
    return;
  }
  try {
    const data = JSON.parse(fs.readFileSync(evalPath, 'utf8'));
    res.json({ available: true, ...data });
  } catch {
    res.status(500).json({ available: false, message: 'Could not read evals/results.json.' });
  }
});

// ---------- Remote Streamable HTTP MCP Server (/mcp) (M3) ----------
app.all('/mcp', handleMcpRequest);

// ---------- Vite Dev Middleware / Production Static Dist ----------
async function startServer() {
  let viteClose: (() => Promise<void>) | null = null;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    viteClose = () => vite.close();
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/mcp') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`Twiggy Genie server listening on http://${HOST}:${PORT} (MCP at /mcp)`);
  });

  const shutdown = () => {
    server.close(() => {
      if (viteClose) {
        void viteClose().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
