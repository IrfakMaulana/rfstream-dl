const http = require("http");
const fs = require("fs");
const { spawn } = require("child_process");

const PORT = process.env.PORT || 7860;
const COOKIES_PATH = "/tmp/cookies.txt";

if (process.env.YT_COOKIES) {
  fs.writeFileSync(COOKIES_PATH, process.env.YT_COOKIES, "utf8");
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Length, Content-Type",
};

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders);
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === "/" || url.pathname === "/health") {
    res.writeHead(200, { ...corsHeaders, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, engine: "yt-dlp-render" }));
  }

  if (url.pathname !== "/download") {
    res.writeHead(404, { ...corsHeaders, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Endpoint tidak ditemukan" }));
  }

  const videoId = url.searchParams.get("id") || "";
  const mode = url.searchParams.get("mode") || "stream";
  const rawTitle = url.searchParams.get("title") || videoId;
  const safeTitle = rawTitle.replace(/[^\w\s-]/g, "").trim().slice(0, 80) || videoId;

  if (!/^[\w-]{11}$/.test(videoId)) {
    res.writeHead(400, { ...corsHeaders, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Video ID tidak valid" }));
  }

  const args = [
    "-f", "bestaudio[ext=m4a]/bestaudio",
    "--no-playlist",
    "-o", "-",
    `https://www.youtube.com/watch?v=${videoId}`,
  ];

  if (fs.existsSync(COOKIES_PATH)) {
    args.unshift("--cookies", COOKIES_PATH);
  }

  const ytdlp = spawn("yt-dlp", args);
  let headerSent = false;
  let errLog = "";

  ytdlp.stdout.on("data", (chunk) => {
    if (!headerSent) {
      headerSent = true;
      const headers = { ...corsHeaders, "Content-Type": "audio/mp4" };
      if (mode === "attachment") {
        headers["Content-Disposition"] = `attachment; filename="${safeTitle}.m4a"`;
      }
      res.writeHead(200, headers);
    }
    res.write(chunk);
  });

  ytdlp.stderr.on("data", (data) => {
    errLog += data.toString();
  });

  ytdlp.on("close", (code) => {
    if (!headerSent) {
      res.writeHead(502, { ...corsHeaders, "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "yt-dlp gagal menarik audio", detail: errLog.slice(-300) }));
    } else {
      res.end();
    }
  });

  req.on("close", () => {
    ytdlp.kill("SIGKILL");
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`rfstream-dl running on port ${PORT}`);
});
