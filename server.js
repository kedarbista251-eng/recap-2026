import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PHOTOS_PICKER_API = 'https://photospicker.googleapis.com/v1';

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isAllowedGooglePhotoHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'lh3.googleusercontent.com' ||
      host.endsWith('.googleusercontent.com') ||
      host === 'photos.google.com'
    );
  } catch {
    return false;
  }
}

function isValidSessionId(sessionId) {
  return typeof sessionId === 'string' && /^[a-zA-Z0-9._-]{1,256}$/.test(sessionId);
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Public runtime configuration (OAuth Web Client ID is public, never a secret).
app.get('/api/config', (_req, res) => {
  const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
  res.json({
    googleClientId,
    configured: Boolean(googleClientId && !googleClientId.startsWith('YOUR_CLIENT_ID')),
  });
});

// Create a Google Photos Picker session
app.post('/api/photos/sessions', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }

  try {
    const maxItemCount = Number(req.body?.pickingConfig?.maxItemCount);
    const body =
      Number.isInteger(maxItemCount) && maxItemCount > 0 && maxItemCount <= 2000
        ? { pickingConfig: { maxItemCount: String(maxItemCount) } }
        : {};

    const upstream = await fetch(`${PHOTOS_PICKER_API}/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const text = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') || 'application/json');
    return res.send(text);
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to reach Google Photos Picker API.',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// Poll an existing Google Photos Picker session
app.get('/api/photos/sessions/:sessionId', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }
  const { sessionId } = req.params;
  if (!isValidSessionId(sessionId)) {
    return res.status(400).json({ error: 'Invalid sessionId.' });
  }

  try {
    const upstream = await fetch(
      `${PHOTOS_PICKER_API}/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const text = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') || 'application/json');
    return res.send(text);
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to poll Google Photos Picker session.',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// Delete / clean up a completed Google Photos Picker session
app.delete('/api/photos/sessions/:sessionId', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }
  const { sessionId } = req.params;
  if (!isValidSessionId(sessionId)) {
    return res.status(400).json({ error: 'Invalid sessionId.' });
  }

  try {
    const upstream = await fetch(
      `${PHOTOS_PICKER_API}/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const text = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') || 'application/json');
    return res.send(text || '{}');
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to delete Google Photos Picker session.',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// List media items picked in a completed session
app.get('/api/photos/media-items', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
  if (!isValidSessionId(sessionId)) {
    return res.status(400).json({ error: 'Invalid or missing sessionId.' });
  }

  const params = new URLSearchParams({ sessionId });
  if (typeof req.query.pageToken === 'string' && req.query.pageToken.length > 0) {
    params.set('pageToken', req.query.pageToken);
  }
  const pageSize = Number(req.query.pageSize);
  if (Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 100) {
    params.set('pageSize', String(pageSize));
  }

  try {
    const upstream = await fetch(`${PHOTOS_PICKER_API}/mediaItems?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') || 'application/json');
    return res.send(text);
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to list picked media items.',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// Secure image proxy for Google Photos Picker baseUrls (which require Authorization: Bearer header)
app.post('/api/photos/image-proxy', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }
  const baseUrl = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : '';
  const size = typeof req.body?.size === 'string' ? req.body.size : 'w1200-h1200';
  if (!isAllowedGooglePhotoHost(baseUrl)) {
    return res.status(400).json({ error: 'Invalid media baseUrl.' });
  }
  if (!/^(w\d{2,4}-h\d{2,4}(-c)?(-no)?|d)$/.test(size)) {
    return res.status(400).json({ error: 'Invalid size modifier.' });
  }

  try {
    const targetUrl = `${baseUrl}=${size}`;
    const upstream = await fetch(targetUrl, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'follow',
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Failed to fetch photo content (${upstream.status}).`,
      });
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return res.send(buffer);
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to stream photo content.',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`2026 Photo Recap running at http://localhost:${port}`);
});
