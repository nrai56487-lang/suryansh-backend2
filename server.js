const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Extract YouTube Video ID from any YouTube link
function getYouTubeId(url) {
  const match = url.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'online', brand: 'SURYANSH EDITS API', message: 'Cloud Downloader Active!' });
});

// Cloud Download Endpoint
app.post('/download', async (req, res) => {
  const { url, quality = '720p', format = 'mp4' } = req.body;
  if (!url) return res.status(400).json({ error: 'Missing URL' });

  const videoId = getYouTubeId(url);
  if (!videoId) return res.status(400).json({ error: 'Please paste a valid YouTube link' });

  try {
    const apiUrl = `https://${process.env.RAPIDAPI_HOST}/dl?id=${videoId}`;
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'x-rapidapi-key': process.env.RAPIDAPI_KEY,
        'x-rapidapi-host': process.env.RAPIDAPI_HOST
      }
    });

    const data = await response.json();

    // Pick the best available MP4 stream from the API response
    const formats = data.formats || data.adaptiveFormats || [];
    const mp4 = formats.find(f => f.mimeType?.includes('video/mp4') && f.url) || formats[0];

    if (!mp4 || !mp4.url) {
      return res.status(500).json({ error: 'Could not fetch video stream. Try another link.' });
    }

    return res.json({
      status: 'ready',
      message: `Ready: ${data.title || 'YouTube Video'}`,
      downloadUrl: mp4.url,
      filename: `suryansh-edits-${videoId}.${format.toLowerCase()}`
    });
  } catch (err) {
    return res.status(500).json({ error: 'Cloud API error: ' + err.message });
  }
});

app.listen(process.env.PORT || 3000, () => console.log('SURYANSH EDITS Cloud API running'));
