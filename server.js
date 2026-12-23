const express = require('express');
const cors = require('cors');
const { Readable } = require('stream');

const app = express();
app.use(cors());
app.use(express.json());

// Extract YouTube Video ID
function getYouTubeId(url) {
  if (!url) return null;
  const match = url.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'online', brand: 'SURYANSH EDITS API', message: 'Cloud Downloader Active!' });
});

// Direct Download Proxy (Forces browser to download instead of playing)
app.get('/proxy', async (req, res) => {
  const { url, filename = 'suryansh-edits-video.mp4' } = req.query;
  if (!url) return res.status(400).send('Missing URL');

  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      return res.status(500).send('Failed to fetch video stream');
    }

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', response.headers.get('content-type') || 'video/mp4');
    if (response.headers.get('content-length')) {
      res.setHeader('Content-Length', response.headers.get('content-length'));
    }

    Readable.fromWeb(response.body).pipe(res);
  } catch (err) {
    res.status(500).send('Download error: ' + err.message);
  }
});

// Handle ANY POST download route
app.post('*', async (req, res) => {
  const { url, quality = '720p', format = 'mp4' } = req.body || {};
  if (!url) return res.status(400).json({ error: 'Missing URL' });

  const videoId = getYouTubeId(url);
  if (!videoId) return res.status(400).json({ error: 'Please paste a valid YouTube link' });

  try {
    const host = (process.env.RAPIDAPI_HOST || '').trim();
    const key = (process.env.RAPIDAPI_KEY || '').trim();

    const apiUrl = `https://${host}/dl?id=${videoId}`;
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'x-rapidapi-key': key,
        'x-rapidapi-host': host
      }
    });

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return res.status(500).json({ error: 'RapidAPI returned non-JSON' });
    }

    const formats = data.formats || data.adaptiveFormats || [];
    const mp4 = formats.find(f => f.mimeType?.includes('video/mp4') && f.url) || formats[0];

    if (!mp4 || !mp4.url) {
      return res.status(500).json({ error: data.message || 'Could not fetch video stream.' });
    }

    const filename = `suryansh-edits-${videoId}.${format.toLowerCase()}`;
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const directDownloadUrl = `${baseUrl}/proxy?url=${encodeURIComponent(mp4.url)}&filename=${encodeURIComponent(filename)}`;

    return res.json({
      status: 'ready',
      message: `Downloading: ${data.title || 'YouTube Video'}`,
      downloadUrl: directDownloadUrl,
      filename
    });
  } catch (err) {
    return res.status(500).json({ error: 'Cloud API error: ' + err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

app.listen(process.env.PORT || 3000, () => console.log('SURYANSH EDITS Cloud API running'));
