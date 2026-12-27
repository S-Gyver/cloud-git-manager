/**
 * Cloud & Git Manager - Zero-Dependency Local Server + Cloudinary Admin API Proxy
 * Run: node server.js (or double-click start.bat)
 */
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Load .env manually (zero external dependencies)
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (k && !process.env[k]) process.env[k] = v;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 8787);
const CLOUD_NAME = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
const API_KEY = (process.env.CLOUDINARY_API_KEY || '').trim();
const API_SECRET = (process.env.CLOUDINARY_API_SECRET || '').trim();

function isCloudinaryReady() {
  return Boolean(
    CLOUD_NAME &&
    API_KEY &&
    API_SECRET &&
    !API_KEY.includes('ใส่_') &&
    !API_SECRET.includes('ใส่_')
  );
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); }
      catch { resolve({ raw: text }); }
    });
    req.on('error', reject);
  });
}

function cloudinaryRequest(method, apiPath, bodyObj) {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(`${API_KEY}:${API_SECRET}`).toString('base64');
    const payload = bodyObj ? JSON.stringify(bodyObj) : '';
    const headers = {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
    };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = https.request(
      {
        hostname: 'api.cloudinary.com',
        path: `/v1_1/${encodeURIComponent(CLOUD_NAME)}${apiPath}`,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = {};
          try { json = JSON.parse(text || '{}'); } catch { json = { raw: text }; }
          resolve({ status: res.statusCode || 500, data: json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function signUploadParams(params) {
  const keys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort();
  const toSign = keys.map((k) => `${k}=${params[k]}`).join('&') + API_SECRET;
  return crypto.createHash('sha1').update(toSign).digest('hex');
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  // Serve index.html & logo.svg
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    const htmlPath = path.join(__dirname, 'index.html');
    if (fs.existsSync(htmlPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(htmlPath).pipe(res);
    }
  }
  if (req.method === 'GET' && pathname === '/logo.svg') {
    const svgPath = path.join(__dirname, 'logo.svg');
    if (fs.existsSync(svgPath)) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return fs.createReadStream(svgPath).pipe(res);
    }
  }

  // Health Check
  if (req.method === 'GET' && pathname === '/api/cloudinary/health') {
    return sendJson(res, 200, {
      ok: true,
      configured: isCloudinaryReady(),
      cloudName: CLOUD_NAME || '',
    });
  }

  // Local Team API Vault (stored in gitignored api-vault.json)
  const vaultPath = path.join(__dirname, 'api-vault.json');
  if (req.method === 'GET' && pathname === '/api/vault') {
    let items = [];
    if (fs.existsSync(vaultPath)) {
      try { items = JSON.parse(fs.readFileSync(vaultPath, 'utf8')); } catch { items = []; }
    } else {
      items = [
        { id: 'cld-name', service: 'Cloudinary', key: 'CLOUDINARY_CLOUD_NAME', value: CLOUD_NAME || 'xn7rvu6g', note: 'Cloud Name หลัก', secret: false },
        { id: 'cld-preset', service: 'Cloudinary', key: 'CLOUDINARY_UPLOAD_PRESET', value: 'gyver_live', note: 'Unsigned Upload Preset', secret: false },
        { id: 'cld-key', service: 'Cloudinary', key: 'CLOUDINARY_API_KEY', value: API_KEY || '', note: 'Admin API Key', secret: true },
        { id: 'cld-secret', service: 'Cloudinary', key: 'CLOUDINARY_API_SECRET', value: API_SECRET || '', note: 'Admin API Secret (ห้ามเผยแพร่สาธารณะ)', secret: true },
        { id: 'gh-user', service: 'GitHub', key: 'GITHUB_USERNAME', value: 'S-Gyver', note: 'ชื่อบัญชี GitHub หลัก', secret: false },
      ];
      try { fs.writeFileSync(vaultPath, JSON.stringify(items, null, 2), 'utf8'); } catch {}
    }
    return sendJson(res, 200, { items });
  }

  if (req.method === 'POST' && pathname === '/api/vault') {
    try {
      const body = await readBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      fs.writeFileSync(vaultPath, JSON.stringify(items, null, 2), 'utf8');
      return sendJson(res, 200, { ok: true, count: items.length });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // Require Cloudinary config for all other /api/cloudinary/* endpoints
  if (pathname.startsWith('/api/cloudinary/')) {
    if (!isCloudinaryReady()) {
      return sendJson(res, 400, {
        error: 'ยังไม่ได้ตั้งค่า CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET ในไฟล์ .env',
      });
    }

    try {
      // Usage stats
      if (req.method === 'GET' && pathname === '/api/cloudinary/usage') {
        const r = await cloudinaryRequest('GET', '/usage');
        return sendJson(res, r.status, r.data);
      }

      // List root folders or subfolders
      if (req.method === 'GET' && pathname === '/api/cloudinary/folders') {
        const sub = (parsedUrl.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
        const apiPath = sub
          ? `/folders/${sub.split('/').map(encodeURIComponent).join('/')}`
          : '/folders';
        const r = await cloudinaryRequest('GET', apiPath);
        return sendJson(res, r.status, r.data);
      }

      // Create folder
      if (req.method === 'POST' && pathname === '/api/cloudinary/folders') {
        const body = await readBody(req);
        const folderPath = String(body.path || '').replace(/^\/+|\/+$/g, '');
        if (!folderPath) return sendJson(res, 400, { error: 'กรุณาระบุชื่อโฟลเดอร์' });
        const r = await cloudinaryRequest(
          'POST',
          `/folders/${folderPath.split('/').map(encodeURIComponent).join('/')}`
        );
        return sendJson(res, r.status, r.data);
      }

      // List resources via Search API (supports both Dynamic Folder Mode & Fixed Folder Mode!)
      if (req.method === 'GET' && pathname === '/api/cloudinary/resources') {
        const folder = (parsedUrl.searchParams.get('folder') || '').replace(/^\/+|\/+$/g, '');
        const resourceType = parsedUrl.searchParams.get('type') || 'all';
        const q = (parsedUrl.searchParams.get('q') || '').trim();
        const nextCursor = parsedUrl.searchParams.get('next_cursor') || '';

        const exprParts = [];
        if (folder) {
          const safeF = folder.replace(/"/g, '\\"');
          exprParts.push(`(folder="${safeF}" OR asset_folder="${safeF}")`);
        } else if (!q) {
          exprParts.push('(folder="" OR asset_folder="")');
        }
        if (resourceType !== 'all') {
          exprParts.push(`resource_type:${resourceType}`);
        }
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

        const r = await cloudinaryRequest('POST', '/resources/search', searchBody);
        return sendJson(res, r.status, r.data);
      }

      // Generate signed upload parameters for direct browser-to-Cloudinary upload
      if (req.method === 'POST' && pathname === '/api/cloudinary/sign-upload') {
        const body = await readBody(req);
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { timestamp };
        if (body.folder) params.folder = String(body.folder).replace(/^\/+|\/+$/g, '');
        if (body.public_id) params.public_id = String(body.public_id);
        const signature = signUploadParams(params);
        return sendJson(res, 200, {
          cloudName: CLOUD_NAME,
          apiKey: API_KEY,
          timestamp,
          signature,
          folder: params.folder || '',
        });
      }

      // Permanently delete resources from Cloudinary
      if (req.method === 'DELETE' && pathname === '/api/cloudinary/resources') {
        const body = await readBody(req);
        const publicIds = Array.isArray(body.public_ids) ? body.public_ids : [];
        const resourceType = body.resource_type || 'image';
        if (!publicIds.length) return sendJson(res, 400, { error: 'ไม่มี public_ids ที่ต้องการลบ' });
        const qs = publicIds.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join('&');
        const r = await cloudinaryRequest('DELETE', `/resources/${encodeURIComponent(resourceType)}/upload?${qs}`);
        return sendJson(res, r.status, r.data);
      }

      // Rename / move resource
      if (req.method === 'POST' && pathname === '/api/cloudinary/rename') {
        const body = await readBody(req);
        const { from_public_id, to_public_id, resource_type = 'image' } = body;
        if (!from_public_id || !to_public_id) {
          return sendJson(res, 400, { error: 'กรุณาระบุ from_public_id และ to_public_id' });
        }
        const timestamp = Math.floor(Date.now() / 1000);
        const signParams = {
          from_public_id,
          to_public_id,
          timestamp,
        };
        const signature = signUploadParams(signParams);
        const r = await cloudinaryRequest('POST', `/${encodeURIComponent(resource_type)}/rename`, {
          from_public_id,
          to_public_id,
          timestamp,
          api_key: API_KEY,
          signature,
        });
        return sendJson(res, r.status, r.data);
      }

      return sendJson(res, 404, { error: 'ไม่พบ endpoint นี้' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Server error' });
    }
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('====================================================');
  console.log(`  Cloud & Git Manager running at http://localhost:${PORT}`);
  console.log(`  Cloudinary: ${isCloudinaryReady() ? `Connected (${CLOUD_NAME})` : 'Not configured (.env)'}`);
  console.log('====================================================');
});
