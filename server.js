const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
// === SURYANSH EDITS ADMIN v2 + SUPABASE PERMANENT DB ===
app.set('trust proxy', 1);

const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SB_KEY = process.env.SUPABASE_KEY || '';

function sbHeaders(extra = {}) {
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json', ...extra };
  if (SB_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SB_KEY}`;
  return h;
}

async function sbFetch(path, options = {}) {
  if (!SB_URL || !SB_KEY) return null;
  try {
    const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
      ...options,
      headers: sbHeaders(options.headers || {})
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : true;
  } catch {
    return null;
  }
}

let activityLogs = [];
let bannedIps = new Set();
let siteConfig = {
  announcement: '',
  announcementActive: false,
  maintenanceMode: false,
  maintenanceMessage: 'SURYANSH EDITS is upgrading to 8K Quantum Engine. Back in a few minutes!'
};
const geoCache = new Map();

async function loadFromSupabase() {
  const [logs, bans, cfgs] = await Promise.all([
    sbFetch('activity_logs?select=*&order=time.desc&limit=500'),
    sbFetch('banned_ips?select=ip'),
    sbFetch('site_config?id=eq.1&select=*')
  ]);
  if (Array.isArray(logs)) activityLogs = logs;
  if (Array.isArray(bans)) bannedIps = new Set(bans.map(b => b.ip));
  if (Array.isArray(cfgs) && cfgs[0]) {
    siteConfig = {
      announcement: cfgs[0].announcement || '',
      announcementActive: !!cfgs[0].announcement_active,
      maintenanceMode: !!cfgs[0].maintenance_mode,
      maintenanceMessage: cfgs[0].maintenance_message || siteConfig.maintenanceMessage
    };
  }
}
loadFromSupabase();

function countryCodeToFlag(cc) {
  if (!cc || cc.length !== 2) return '🌐';
  return cc.toUpperCase().replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt()));
}

async function getGeoInfo(ip) {
  if (!ip || ip === 'Unknown' || ip.startsWith('127.') || ip === '::1') {
    return { location: 'Localhost', flag: '💻' };
  }
  if (geoCache.has(ip)) return geoCache.get(ip);
  try {
    const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`);
    const d = await r.json();
    const info = d && d.success
      ? { location: `${d.city || 'Unknown'}, ${d.country_code || ''}`.replace(/, $/, ''), flag: countryCodeToFlag(d.country_code) }
      : { location: 'Unknown', flag: '🌐' };
    geoCache.set(ip, info);
    return info;
  } catch {
    return { location: 'Unknown', flag: '🌐' };
  }
}

function getClientInfo(req) {
  const ip = (req.headers['x-forwarded-for'] || req.ip || 'Unknown').split(',')[0].trim();
  const ua = req.headers['user-agent'] || 'Unknown';
  let device = 'Desktop';
  if (/android/i.test(ua)) device = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) device = 'iPhone / iOS';
  else if (/windows/i.test(ua)) device = 'Windows PC';
  else if (/macintosh/i.test(ua)) device = 'Mac';

  let browser = 'Browser';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/chrome/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (/firefox/i.test(ua)) browser = 'Firefox';

  return { ip, device, browser };
}

async function addLog(type, req, extra = {}) {
  const info = getClientInfo(req);
  const geo = await getGeoInfo(info.ip);
  const entry = {
    id: Date.now() + Math.random().toString(36).slice(2, 6),
    time: new Date().toISOString(),
    type,
    ip: info.ip,
    location: geo.location,
    flag: geo.flag,
    device: info.device,
    browser: info.browser,
    url: extra.url || '-',
    quality: extra.quality || '-',
    platform: extra.platform || '-'
  };
  activityLogs.unshift(entry);
  if (activityLogs.length > 500) activityLogs.pop();
  sbFetch('activity_logs', { method: 'POST', body: JSON.stringify(entry) });
}

function isAdmin(req) {
  const pass = process.env.ADMIN_PASSWORD || 'suryansh123';
  const provided = req.headers['x-admin-password'] || (req.headers['authorization'] || '').replace('Bearer ', '') || req.query.password;
  return provided === pass;
}

app.use((req, res, next) => {
  if (req.path.startsWith('/api/admin') || req.path === '/api/config') return next();
  const { ip } = getClientInfo(req);
  if (bannedIps.has(ip)) return res.status(403).json({ error: 'Access denied. Your IP has been banned.' });
  next();
});

app.use((req, res, next) => {
  if (req.path.includes('download') || req.path.includes('info') || req.path.includes('fetch')) {
    const targetUrl = req.query.url || (req.body && req.body.url) || '';
    const quality = req.query.quality || (req.body && req.body.quality) || 'Auto';
    let platform = 'Web';
    if (targetUrl.includes('youtu')) platform = 'YouTube';
    else if (targetUrl.includes('insta')) platform = 'Instagram';
    if (targetUrl) addLog('download', req, { url: targetUrl, quality, platform });
  }
  next();
});

app.post('/api/track', (req, res) => {
  addLog('visit', req, { platform: 'Site Visit' });
  res.json({ ok: true });
});

app.get('/api/config', (req, res) => {
  const { ip } = getClientInfo(req);
  res.json({ ...siteConfig, banned: bannedIps.has(ip) });
});

app.get('/api/admin/logs', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Wrong password' });
  await loadFromSupabase();
  res.json({ success: true, totalLogs: activityLogs.length, logs: activityLogs, bannedIps: [...bannedIps], config: siteConfig });
});

app.delete('/api/admin/logs', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Wrong password' });
  activityLogs = [];
  await sbFetch('activity_logs?id=not.is.null', { method: 'DELETE' });
  res.json({ success: true });
});

app.post('/api/admin/ban', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Wrong password' });
  const ip = req.body && req.body.ip ? req.body.ip.trim() : '';
  if (ip) {
    bannedIps.add(ip);
    await sbFetch('banned_ips', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({ ip })
    });
  }
  res.json({ success: true, bannedIps: [...bannedIps] });
});

app.post('/api/admin/unban', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Wrong password' });
  const ip = req.body && req.body.ip ? req.body.ip.trim() : '';
  if (ip) {
    bannedIps.delete(ip);
    await sbFetch(`banned_ips?ip=eq.${encodeURIComponent(ip)}`, { method: 'DELETE' });
  }
  res.json({ success: true, bannedIps: [...bannedIps] });
});

app.post('/api/admin/config', async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Wrong password' });
  siteConfig = { ...siteConfig, ...(req.body || {}) };
  await sbFetch('site_config?id=eq.1', {
    method: 'PATCH',
    body: JSON.stringify({
      announcement: siteConfig.announcement,
      announcement_active: siteConfig.announcementActive,
      maintenance_mode: siteConfig.maintenanceMode,
      maintenance_message: siteConfig.maintenanceMessage
    })
  });
  res.json({ success: true, config: siteConfig });
});

/**
 * Simple async delay utility for polling merge progress.
 */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Detect whether a URL belongs to Instagram or YouTube.
 */
function isInstagramUrl(url) {
  return /(?:^|\/\/)(?:www\.|m\.)?instagram\.com\//i.test(url);
}

function isYouTubeUrl(url) {
  return /(?:youtube\.com|youtu\.be)/i.test(url);
}

/**
 * Match website quality & format buttons to YouTube API format codes.
 */
function pickFormat(quality = '1080p', format = 'mp4') {
  const f = String(format).toLowerCase();
  const q = String(quality).toLowerCase();

  if (f.includes('mp3') || f.includes('audio')) return { apiFormat: 'mp3', ext: 'mp3' };
  if (q.includes('8k') || q.includes('4320')) {
    return f.includes('webm') ? { apiFormat: '8k', ext: 'webm' } : { apiFormat: 'mp48k', ext: 'mp4' };
  }
  if (q.includes('4k') || q.includes('2160')) return { apiFormat: '4k', ext: 'mp4' };
  if (q.includes('2k') || q.includes('1440')) return { apiFormat: '1440', ext: 'mp4' };
  if (q.includes('1080')) return { apiFormat: '1080', ext: 'mp4' };
  return { apiFormat: '720', ext: 'mp4' };
}

/**
 * Clean a title string so it is safe to use as a filename.
 */
function sanitizeFilename(rawTitle, fallback = 'suryansh-edits-media') {
  const cleaned = String(rawTitle || fallback)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50);
  return cleaned || fallback;
}

/**
 * Recursively inspect a RapidAPI Instagram JSON response to extract
 * the best direct video/media URL regardless of which IG RapidAPI provider is used.
 */
function extractInstagramMedia(payload) {
  const candidates = [];
  let title = '';

  const preferredKeys = [
    'download_url',
    'downloadUrl',
    'video_url',
    'videoUrl',
    'media',
    'url',
    'link',
    'hd',
    'sd',
    'src'
  ];

  function scan(node, depth = 0) {
    if (!node || depth > 7) return;

    if (typeof node === 'string') {
      const trimmed = node.trim();
      if (/^https?:\/\//i.test(trimmed) && !/instagram\.com\/(p|reel|reels|tv)\//i.test(trimmed)) {
        candidates.push(trimmed);
      }
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) scan(item, depth + 1);
      return;
    }

    if (typeof node === 'object') {
      if (!title && typeof node.title === 'string' && node.title.trim()) {
        title = node.title.trim();
      } else if (!title && typeof node.caption === 'string' && node.caption.trim()) {
        title = node.caption.trim();
      }

      // Check high-priority download keys first
      for (const key of preferredKeys) {
        if (key in node) scan(node[key], depth + 1);
      }

      // Scan remaining nested objects/arrays
      for (const [k, v] of Object.entries(node)) {
        if (preferredKeys.includes(k)) continue;
        if (/thumb|avatar|profile|pic|cover/i.test(k)) continue;
        if (v && typeof v === 'object') scan(v, depth + 1);
      }
    }
  }

  scan(payload);

  // Prefer direct video files or CDN video streams over static images
  const bestVideo = candidates.find((u) => /\.mp4(\?|$)|video|cdninstagram|fbcdn|rapidcdn/i.test(u) && !/\.(jpg|jpeg|png|webp)(\?|$)/i.test(u));
  return {
    downloadUrl: bestVideo || candidates[0] || '',
    title
  };
}

// =============================================================================
// PLATFORM HANDLERS
// =============================================================================

/**
 * Handle YouTube 720p / 1080p / 4K / 8K / MP3 downloads via RapidAPI.
 */
async function handleYouTubeDownload(cleanUrl, quality, format) {
  const host = (process.env.RAPIDAPI_HOST || 'youtube-info-download-api.p.rapidapi.com').trim();
  const key = (process.env.RAPIDAPI_KEY || '').trim();
  if (!key) {
    return { statusCode: 500, body: { error: 'Missing RAPIDAPI_KEY in Render Environment Variables.' } };
  }

  const { apiFormat, ext } = pickFormat(quality, format);

  // 1. Start server-side video + audio merge job
  const startUrl = `https://${host}/ajax/download.php?format=${encodeURIComponent(apiFormat)}&url=${encodeURIComponent(cleanUrl)}&add_info=0`;
  const startRes = await fetch(startUrl, {
    method: 'GET',
    headers: {
      'x-rapidapi-key': key,
      'x-rapidapi-host': host
    }
  });

  const startText = await startRes.text();
  let startData;
  try {
    startData = JSON.parse(startText);
  } catch {
    return { statusCode: 500, body: { error: 'YouTube API returned non-JSON: ' + startText.slice(0, 100) } };
  }

  if (!startRes.ok || (!startData.success && !startData.progress_url && !startData.download_url)) {
    return {
      statusCode: 500,
      body: { error: startData.message || startData.text || 'Failed to start YouTube download job.' }
    };
  }

  let finalUrl = startData.download_url || '';

  // 2. Poll progress_url until audio + video merge reaches 100%
  if (!finalUrl && startData.progress_url) {
    for (let i = 0; i < 60; i++) {
      await wait(2000);
      const progRes = await fetch(startData.progress_url);
      const prog = await progRes.json().catch(() => ({}));

      if (prog.success === 1 && prog.download_url) {
        finalUrl = prog.download_url;
        break;
      }
      if (prog.error || (prog.text && /^(failed|expired|error)$/i.test(prog.text.trim()))) {
        return {
          statusCode: 500,
          body: { error: prog.message || prog.error || prog.text || 'Video conversion failed.' }
        };
      }
    }
  }

  if (!finalUrl) {
    return { statusCode: 504, body: { error: 'Merging took too long. Try a shorter video or 1080p.' } };
  }

  const cleanTitle = sanitizeFilename(startData.title, 'suryansh-edits-video');
  return {
    statusCode: 200,
    body: {
      status: 'ready',
      platform: 'youtube',
      title: startData.title || 'YouTube Video',
      message: `Ready (${quality} with Audio): ${startData.title || 'YouTube Video'}`,
      downloadUrl: finalUrl,
      ext,
      filename: `${cleanTitle}-${quality}.${ext}`
    }
  };
}

/**
 * Handle Instagram Reels / Video downloads via your RapidAPI Instagram subscription.
 *
 * Render Environment Variables:
 *   IG_RAPIDAPI_HOST   -> Required (e.g., instagram-downloader-download-instagram-videos-stories1.p.rapidapi.com)
 *   IG_RAPIDAPI_PATH   -> Optional (default: /get-info-rapidapi)
 *   IG_RAPIDAPI_METHOD -> Optional (default: GET, or set to POST)
 *   IG_RAPIDAPI_PARAM  -> Optional (default: url)
 *   IG_RAPIDAPI_KEY    -> Optional (defaults to your existing RAPIDAPI_KEY)
 */
async function handleInstagramDownload(cleanUrl, quality) {
  const igHost = (process.env.IG_RAPIDAPI_HOST || '').trim();
  const igKey = (process.env.IG_RAPIDAPI_KEY || process.env.RAPIDAPI_KEY || '').trim();
  const igPathRaw = (process.env.IG_RAPIDAPI_PATH || '/get-info-rapidapi').trim();
  const igPath = igPathRaw.startsWith('/') ? igPathRaw : `/${igPathRaw}`;
  const igMethod = (process.env.IG_RAPIDAPI_METHOD || 'GET').trim().toUpperCase();
  const igParam = (process.env.IG_RAPIDAPI_PARAM || 'url').trim();

  if (!igKey) {
    return { statusCode: 500, body: { error: 'Missing RAPIDAPI_KEY in Render Environment Variables.' } };
  }

  if (!igHost) {
    return {
      statusCode: 400,
      body: {
        error: 'Instagram API not configured yet. Add IG_RAPIDAPI_HOST in Render Environment Variables.'
      }
    };
  }

  const headers = {
    'x-rapidapi-key': igKey,
    'x-rapidapi-host': igHost
  };

  let endpoint = `https://${igHost}${igPath}`;
  const fetchOptions = { method: igMethod, headers };

  if (igMethod === 'POST') {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify({ [igParam]: cleanUrl });
  } else {
    const joiner = endpoint.includes('?') ? '&' : '?';
    endpoint = `${endpoint}${joiner}${encodeURIComponent(igParam)}=${encodeURIComponent(cleanUrl)}`;
  }

  const igRes = await fetch(endpoint, fetchOptions);
  const igText = await igRes.text();

  let igData;
  try {
    igData = JSON.parse(igText);
  } catch {
    return { statusCode: 500, body: { error: 'Instagram API returned non-JSON: ' + igText.slice(0, 100) } };
  }

  if (!igRes.ok) {
    return {
      statusCode: igRes.status,
      body: { error: igData.message || igData.error || `Instagram API error (HTTP ${igRes.status})` }
    };
  }

  const { downloadUrl, title } = extractInstagramMedia(igData);
  if (!downloadUrl) {
    return {
      statusCode: 500,
      body: { error: igData.message || igData.error || 'Could not find downloadable Instagram video stream.' }
    };
  }

  const cleanTitle = sanitizeFilename(title, 'suryansh-edits-reel');
  return {
    statusCode: 200,
    body: {
      status: 'ready',
      platform: 'instagram',
      title: title || 'Instagram Reel',
      message: `Ready (Instagram): ${title || 'Instagram Reel'}`,
      downloadUrl,
      ext: 'mp4',
      filename: `${cleanTitle}-${quality}.mp4`
    }
  };
}

// =============================================================================
// ROUTES
// =============================================================================

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    brand: 'SURYANSH EDITS API',
    youtube: 'active',
    instagram: process.env.IG_RAPIDAPI_HOST ? 'active' : 'needs IG_RAPIDAPI_HOST',
    message: 'Universal YouTube 4K/8K + Instagram Cloud Downloader Active!'
  });
});

// Handle ANY POST download route (auto-detects YouTube vs Instagram)
app.post('*', async (req, res) => {
  const { url, quality = '1080p', format = 'mp4' } = req.body || {};
  const cleanUrl = String(url || '').trim();

  if (!cleanUrl) {
    return res.status(400).json({ error: 'Missing URL' });
  }

  try {
    if (isInstagramUrl(cleanUrl)) {
      const result = await handleInstagramDownload(cleanUrl, quality);
      return res.status(result.statusCode).json(result.body);
    }

    if (isYouTubeUrl(cleanUrl)) {
      const result = await handleYouTubeDownload(cleanUrl, quality, format);
      return res.status(result.statusCode).json(result.body);
    }

    return res.status(400).json({ error: 'Please paste a valid YouTube or Instagram link.' });
  } catch (err) {
    return res.status(500).json({ error: 'Cloud API error: ' + err.message });
  }
});

// Fallback for unknown GET routes
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// Start server with extended timeout for 4K/8K cloud merging
const server = app.listen(process.env.PORT || 3000, () => {
  console.log('SURYANSH EDITS Universal Cloud API running');
});
server.setTimeout(180000);
