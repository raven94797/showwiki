const http = require("http");
const fs = require("fs");
const path = require("path");

const BASE = "C:\\Users\\Zhuji\\Documents\\????";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js":   "text/javascript; charset=utf-8",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
};

const server = http.createServer((req, res) => {
  const url = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const filePath = BASE + url.replace(/\//g, "\\");

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "text/plain" });
    res.end(data);
  });
});

server.listen(7777, "127.0.0.1", () => {
  console.log("OK:7777");
});
