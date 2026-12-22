import express, { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  apiApp,
  resolveAuthUserFromToken,
  type ApiHostBindings,
  type BroadcastPayload,
  type DatabaseSchema,
} from './src/server/apiApp';
import {
  enqueueSupabaseSync,
  isSupabaseEnabled,
  loadStateFromSupabase,
  markSupabaseLoadedSnapshot,
} from './src/server/supabaseStore';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'splitfun-db.json');

function createInitialDb(): DatabaseSchema {
  return {
    users: {},
    sessions: {},
    otps: {},
    projects: {},
    members: [],
    joinRequests: [],
    expenses: [],
    fundTransactions: [],
    settlementPayments: [],
    handovers: [],
    backups: [],
    reportLinks: [],
    notifications: [],
    activityLogs: [],
    feedbacks: [],
  };
}

function loadLocalDb(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw) as DatabaseSchema;
  } catch {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

let db: DatabaseSchema = loadLocalDb();
let supabaseInitPromise: Promise<void> | null = null;
let supabaseLoaded = false;

async function ensureDbReady(): Promise<void> {
  if (!isSupabaseEnabled()) return;
  if (supabaseLoaded) return;
  if (!supabaseInitPromise) {
    supabaseInitPromise = (async () => {
      const state = await loadStateFromSupabase();
      db = {
        ...state,
        sessions: {},
        otps: {},
      };
      markSupabaseLoadedSnapshot(state);
      supabaseLoaded = true;
    })().catch((err) => {
      supabaseInitPromise = null;
      throw err;
    });
  }
  await supabaseInitPromise;
}

async function saveDb(nextDb: DatabaseSchema): Promise<void> {
  db = nextDb;
  if (isSupabaseEnabled()) {
    await enqueueSupabaseSync({
      users: db.users,
      projects: db.projects,
      members: db.members,
      joinRequests: db.joinRequests,
      expenses: db.expenses,
      fundTransactions: db.fundTransactions,
      settlementPayments: db.settlementPayments,
      handovers: db.handovers,
      backups: db.backups,
      reportLinks: db.reportLinks,
      notifications: db.notifications,
      activityLogs: db.activityLogs,
      feedbacks: db.feedbacks,
    });
    return;
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

type SseClient = { res: ExpressResponse; userId: string };
const sseClients = new Set<SseClient>();

function broadcastEvent(payload: BroadcastPayload) {
  const allowed = payload.recipientUserIds
    ? new Set(payload.recipientUserIds)
    : payload.projectId
    ? new Set(
        db.members
          .filter((m) => m.projectId === payload.projectId)
          .map((m) => m.userId)
      )
    : null;
  const data = JSON.stringify({
    projectId: payload.projectId,
    scope: payload.scope,
    actorId: payload.actorId,
    timestamp: Date.now(),
  });
  for (const client of sseClients) {
    if (allowed && !allowed.has(client.userId)) continue;
    try {
      client.res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

const nodeBindings: ApiHostBindings = {
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_URL: process.env.APP_URL,
  },
  getDb: async () => {
    nodeBindings.env.SUPABASE_URL = process.env.SUPABASE_URL;
    nodeBindings.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
    nodeBindings.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
    nodeBindings.env.APP_URL = process.env.APP_URL;
    await ensureDbReady();
    return db;
  },
  persistDb: saveDb,
  broadcastEvent,
};

async function startServer() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
    next();
  });

  app.get('/api/events', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ')) return res.status(401).end();
      const token = auth.slice(7).trim();
      const resolved = await resolveAuthUserFromToken(token, nodeBindings);
      if (!resolved) return res.status(401).end();

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-store',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ scope: 'connected' })}\n\n`);
      const client: SseClient = { res, userId: resolved.user.id };
      sseClients.add(client);
      req.on('close', () => sseClients.delete(client));
    } catch {
      res.status(401).end();
    }
  });

  app.use(
    '/api',
    express.raw({ type: '*/*', limit: '15mb' }),
    async (req: ExpressRequest, res: ExpressResponse) => {
      try {
        const origin = `${req.protocol}://${req.get('host')}`;
        const fullUrl = new URL(req.originalUrl, origin).toString();
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers.set(k, v);
          else if (Array.isArray(v)) headers.set(k, v.join(', '));
        }
        const hasBody =
          req.method !== 'GET' &&
          req.method !== 'HEAD' &&
          Buffer.isBuffer(req.body) &&
          req.body.length > 0;
        const webReq = new Request(fullUrl, {
          method: req.method,
          headers,
          body: hasBody ? new Uint8Array(req.body) : undefined,
        });

        const webRes = await apiApp.fetch(webReq, nodeBindings);
        res.status(webRes.status);
        webRes.headers.forEach((v, k) => {
          res.setHeader(k, v);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.send(buf);
      } catch (err) {
        console.error('API bridge error:', err);
        res.status(500).json({ error: 'INVALID_INPUT', message: 'Lỗi máy chủ nội bộ' });
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SplitFun server running on http://localhost:${PORT}`);
  });
}

startServer();
