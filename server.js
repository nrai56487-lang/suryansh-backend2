const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Match website quality & format buttons to API format codes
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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'online', brand: 'SURYANSH EDITS API', message: 'Merged 4K/8K Cloud Downloader Active!' });
});

// Handle ANY POST download route
app.post('*', async (req, res) => {
  const { url, quality = '1080p', format = 'mp4' } = req.body || {};
  if (!url) return res.status(400).json({ error: 'Missing URL' });

  const host = (process.env.RAPIDAPI_HOST || 'youtube-info-download-api.p.rapidapi.com').trim();
  const key = (process.env.RAPIDAPI_KEY || '').trim();
  const { apiFormat, ext } = pickFormat(quality, format);

  try {
    // 1. Start server-side video + audio merge job
    const startUrl = `https://${host}/ajax/download.php?format=${encodeURIComponent(apiFormat)}&url=${encodeURIComponent(url.trim())}&add_info=0`;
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
      return res.status(500).json({ error: 'API returned non-JSON: ' + startText.slice(0, 100) });
    }

    if (!startRes.ok || (!startData.success && !startData.progress_url && !startData.download_url)) {
      return res.status(500).json({ error: startData.message || startData.text || 'Failed to start download job.' });
    }

    let finalUrl = startData.download_url || '';

    // 2. Poll progress_url (free) until audio + video merge reaches 100%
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
          return res.status(500).json({ error: prog.message || prog.error || prog.text || 'Video conversion failed.' });
        }
      }
    }

    if (!finalUrl) {
      return res.status(504).json({ error: 'Merging took too long. Try a shorter video or 1080p.' });
    }

    const cleanTitle = (startData.title || 'suryansh-edits-video')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 50);

    return res.json({
      status: 'ready',
      message: `Ready (${quality} with Audio): ${startData.title || 'YouTube Video'}`,
      downloadUrl: finalUrl,
      filename: `${cleanTitle}-${quality}.${ext}`
    });
  } catch (err) {
    return res.status(500).json({ error: 'Cloud API error: ' + err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

const server = app.listen(process.env.PORT || 3000, () => console.log('SURYANSH EDITS Merged Cloud API running'));
server.setTimeout(180000);
