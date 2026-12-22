import {
  apiApp,
  resolveAuthUserFromToken,
  type ApiHostBindings,
  type DatabaseSchema,
} from './server/apiApp';
import {
  captureSnapshotIds,
  isSupabaseEnabled,
  loadStateFromSupabase,
  syncSupabaseSnapshot,
  type SnapshotIds,
  type SupabaseEnvInput,
} from './server/supabaseStore';

export interface WorkerEnv extends SupabaseEnvInput {
  ASSETS?: {
    fetch: (request: Request) => Promise<Response>;
  };
}

function createWorkerBindings(env: WorkerEnv): ApiHostBindings {
  let reqDb: DatabaseSchema | null = null;
  let reqPrevIds: SnapshotIds | null = null;

  return {
    env: {
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      APP_URL: env.APP_URL,
    },
    getDb: async () => {
      if (reqDb) return reqDb;
      if (!isSupabaseEnabled(env)) {
        throw new Error(
          'Chưa cấu hình Secrets trên Cloudflare Worker (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY).'
        );
      }
      const state = await loadStateFromSupabase(env);
      reqPrevIds = captureSnapshotIds(state);
      reqDb = {
        ...state,
        sessions: {},
        otps: {},
      };
      return reqDb;
    },
    persistDb: async (nextDb: DatabaseSchema) => {
      if (!isSupabaseEnabled(env)) return;
      await syncSupabaseSnapshot(nextDb, reqPrevIds, env);
      reqPrevIds = captureSnapshotIds(nextDb);
    },
  };
}

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('Referrer-Policy')) {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'geolocation=(), microphone=()');
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/events') {
      const auth = request.headers.get('authorization') || '';
      if (!auth.startsWith('Bearer ')) {
        return withSecurityHeaders(new Response(null, { status: 401 }));
      }
      const token = auth.slice(7).trim();
      const bindings = createWorkerBindings(env);
      try {
        const resolved = await resolveAuthUserFromToken(token, bindings);
        if (!resolved) {
          return withSecurityHeaders(new Response(null, { status: 401 }));
        }
        const body = `data: ${JSON.stringify({ scope: 'connected', mode: 'poll' })}\n\n`;
        return withSecurityHeaders(
          new Response(body, {
            status: 200,
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-store',
            },
          })
        );
      } catch {
        return withSecurityHeaders(new Response(null, { status: 401 }));
      }
    }

    if (url.pathname.startsWith('/api/')) {
      const bindings = createWorkerBindings(env);
      return withSecurityHeaders(await apiApp.fetch(request, bindings));
    }

    if (env.ASSETS) {
      return withSecurityHeaders(await env.ASSETS.fetch(request));
    }

    return withSecurityHeaders(new Response('Not Found', { status: 404 }));
  },
};
