const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

// Frontend (Netlify) ko connect hone ki permission
app.use(cors());
app.use(express.json());

// Server live hai ya nahi check karne ke liye
app.get("/", (req, res) => {
  res.json({
    status: "online",
    brand: "SURYANSH EDITS API",
    message: "Backend successfully chal raha hai!"
  });
});

// Video link receive aur check karne wala endpoint
app.post("/api/download", (req, res) => {
  const { url, quality } = req.body;

  if (!url) {
    return res.status(400).json({ error: "Video URL missing hai." });
  }

  // Direct MP4/WebM link ho toh seedha return karega
  const isDirectVideo = /\.(mp4|webm|mov)(\?.*)?$/i.test(url);

  res.json({
    success: true,
    receivedUrl: url,
    selectedQuality: quality || "1080p",
    directDownloadUrl: isDirectVideo ? url : null,
    message: isDirectVideo
      ? "Direct video link ready hai!"
      : "Link server tak pahunch gaya hai. Third-party sites (jaise YouTube) ke liye server par yt-dlp/FFmpeg add karna padega."
  });
});

app.listen(PORT, () => {
  console.log(`Suryansh Edits Backend running on port ${PORT}`);
});
