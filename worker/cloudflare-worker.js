/**
 * Cloud & Git Manager - Cloudflare Worker Proxy for Cloudinary Admin API
 * Deploy on Cloudflare Workers (Free tier: 100,000 req/day)
 * Set Environment Variables (Secrets) in Cloudflare Dashboard:
 *   - CLOUDINARY_CLOUD_NAME
 *   - CLOUDINARY_API_KEY
 *   - CLOUDINARY_API_SECRET
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

async function sha1Hex(str) {
  const buf = new TextEncoder().encode(str);
  const hash = await crypto.subtle.digest('SHA-1', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signParams(params, secret) {
  const keys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort();
  const str = keys.map((k) => `${k}=${params[k]}`).join('&') + secret;
  return sha1Hex(str);
}

async function cloudinaryFetch(env, method, apiPath, bodyObj) {
  const auth = btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`);
  const init = {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
    },
  };
  if (bodyObj) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(bodyObj);
  }
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}${apiPath}`;
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  return jsonResponse(data, res.status);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const configured = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

    if (request.method === 'GET' && pathname === '/api/cloudinary/health') {
      return jsonResponse({ ok: true, configured, cloudName: env.CLOUDINARY_CLOUD_NAME || '' });
    }

    if (!configured) {
      return jsonResponse({ error: 'Missing CLOUDINARY_* secrets in Cloudflare Worker' }, 400);
    }

    try {
      if (request.method === 'GET' && pathname === '/api/cloudinary/usage') {
        return cloudinaryFetch(env, 'GET', '/usage');
      }

      if (request.method === 'GET' && pathname === '/api/cloudinary/folders') {
        const sub = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
        const apiPath = sub ? `/folders/${sub.split('/').map(encodeURIComponent).join('/')}` : '/folders';
        return cloudinaryFetch(env, 'GET', apiPath);
      }

      if (request.method === 'POST' && pathname === '/api/cloudinary/folders') {
        const body = await request.json().catch(() => ({}));
        const folderPath = String(body.path || '').replace(/^\/+|\/+$/g, '');
        if (!folderPath) return jsonResponse({ error: 'Missing folder path' }, 400);
        return cloudinaryFetch(env, 'POST', `/folders/${folderPath.split('/').map(encodeURIComponent).join('/')}`);
      }

      if (request.method === 'GET' && pathname === '/api/cloudinary/resources') {
        const folder = (url.searchParams.get('folder') || '').replace(/^\/+|\/+$/g, '');
        const resourceType = url.searchParams.get('type') || 'all';
        const q = (url.searchParams.get('q') || '').trim();
        const nextCursor = url.searchParams.get('next_cursor') || '';

        const exprParts = [];
        if (folder) {
          const safeF = folder.replace(/"/g, '\\"');
          exprParts.push(`(folder="${safeF}" OR asset_folder="${safeF}")`);
        } else if (!q) {
          exprParts.push('(folder="" OR asset_folder="")');
        }
        if (resourceType !== 'all') exprParts.push(`resource_type:${resourceType}`);
        if (q) {
          const safeQ = q.replace(/"/g, '\\"');
          exprParts.push(`(filename:*${safeQ}* OR public_id:*${safeQ}*)`);
        }
        const searchBody = {
          expression: exprParts.join(' AND ') || 'resource_type:image OR resource_type:video OR resource_type:raw',
          max_results: 100,
          sort_by: [{ created_at: 'desc' }],
        };
        if (nextCursor) searchBody.next_cursor = nextCursor;
        return cloudinaryFetch(env, 'POST', '/resources/search', searchBody);
      }

      if (request.method === 'POST' && pathname === '/api/cloudinary/sign-upload') {
        const body = await request.json().catch(() => ({}));
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { timestamp };
        if (body.folder) params.folder = String(body.folder).replace(/^\/+|\/+$/g, '');
        if (body.public_id) params.public_id = String(body.public_id);
        const signature = await signParams(params, env.CLOUDINARY_API_SECRET);
        return jsonResponse({
          cloudName: env.CLOUDINARY_CLOUD_NAME,
          apiKey: env.CLOUDINARY_API_KEY,
          timestamp,
          signature,
          folder: params.folder || '',
        });
      }

      if (request.method === 'DELETE' && pathname === '/api/cloudinary/resources') {
        const body = await request.json().catch(() => ({}));
        const publicIds = Array.isArray(body.public_ids) ? body.public_ids : [];
        const resourceType = body.resource_type || 'image';
        if (!publicIds.length) return jsonResponse({ error: 'Missing public_ids' }, 400);
        const qs = publicIds.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join('&');
        return cloudinaryFetch(env, 'DELETE', `/resources/${encodeURIComponent(resourceType)}/upload?${qs}`);
      }

      if (request.method === 'POST' && pathname === '/api/cloudinary/rename') {
        const body = await request.json().catch(() => ({}));
        const { from_public_id, to_public_id, resource_type = 'image' } = body;
        if (!from_public_id || !to_public_id) {
          return jsonResponse({ error: 'Missing from_public_id / to_public_id' }, 400);
        }
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = await signParams({ from_public_id, to_public_id, timestamp }, env.CLOUDINARY_API_SECRET);
        return cloudinaryFetch(env, 'POST', `/${encodeURIComponent(resource_type)}/rename`, {
          from_public_id,
          to_public_id,
          timestamp,
          api_key: env.CLOUDINARY_API_KEY,
          signature,
        });
      }

      return jsonResponse({ error: 'Not found' }, 404);
    } catch (err) {
      return jsonResponse({ error: err.message || 'Worker error' }, 500);
    }
  },
};
