import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const [chrome, ffmpeg, dist, inputFile, outputFile] = process.argv.slice(2);
const entry = "/__agent_video_renderer";
const framePath = "/__agent_video_frame";
const staticRoot = resolve(dist);
const input = JSON.parse(await readFile(inputFile, "utf8"));
const report = status => process.stdout.write(JSON.stringify(status) + "\n");
const frameToken = randomBytes(24).toString("hex");
let previousFrame;
let frameCount = 0;
let browser;
let encoder;
let cancelled = false;

const frames = createServer(async (request, response) => {
  if (request.url !== framePath || request.method !== "POST" || request.headers["x-video-frame-token"] !== frameToken) {
    response.writeHead(404).end();
    return;
  }
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > 40 * 1024 * 1024) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    if (bytes) previousFrame = Buffer.concat(chunks, bytes);
    if (!previousFrame || !encoder) throw new Error("No frame to write");
    await new Promise((accept, reject) => encoder.stdin.write(previousFrame, error => error ? reject(error) : accept()));
    frameCount++;
    response.writeHead(204).end();
  } catch {
    response.writeHead(500).end();
  }
});

process.stdin.once("end", () => {
  cancelled = true;
  encoder?.kill();
  void browser?.close().catch(() => undefined);
});
process.stdin.resume();

try {
  await new Promise(accept => frames.listen(0, "127.0.0.1", accept));
  const origin = "http://127.0.0.1:" + frames.address().port;
  browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true, headless: true });
  if (cancelled) throw new Error("Export cancelled");
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    serviceWorkers: "block",
    extraHTTPHeaders: { "x-video-frame-token": frameToken },
  });
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === framePath && route.request().method() === "POST") return route.continue();
    if (route.request().method() !== "GET") return route.abort();
    const image = input.images?.[url.pathname];
    if (image) return route.fulfill({ path: image.path, contentType: image.mime });
    if (url.pathname === entry) return route.fulfill({ path: resolve(staticRoot, "index.html") });
    const asset = resolve(staticRoot, "." + url.pathname);
    if (!asset.startsWith(resolve(staticRoot, "assets") + sep)) return route.abort();
    return route.fulfill({ path: asset });
  });
  const page = await context.newPage();
  await page.exposeFunction("reportAgentVideoProgress", progress => report({ progress }));
  await page.goto(origin + entry);
  await page.waitForFunction(() => typeof window.renderAgentVideo === "function");
  encoder = spawn(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe",
    "-framerate", String(input.request.fps), "-c:v", "png", "-i", "pipe:0",
    "-filter_threads", "1", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-profile:v", "high", "-preset", "veryfast", "-crf", "17", "-threads", "2",
    "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-movflags", "+faststart", outputFile,
  ], { stdio: ["pipe", "ignore", "inherit"], windowsHide: true });
  const encoding = new Promise((accept, reject) => {
    encoder.once("error", reject);
    encoder.once("close", code => code === 0 ? accept() : reject(new Error("服务端 FFmpeg 编码失败。")));
  });
  void encoding.catch(() => undefined);
  encoder.stdin.on("error", () => undefined);
  const { images: _images, ...payload } = input;
  const filename = await page.evaluate(data => window.renderAgentVideo(data), payload);
  encoder.stdin.end();
  await encoding;
  if (!frameCount) throw new Error("没有可导出的视频帧。");
  report({ filename });
} catch (error) {
  if (!cancelled) {
    const message = String(error?.message ?? "").split("\n")[0].replace(/^page\.evaluate: Error: /, "");
    const detail = browser ? "服务端浏览器渲染视频失败。" : "服务端无法启动 Chromium，请检查浏览器和沙箱配置。";
    report({ error: /[\u3400-\u9fff]/.test(message) ? message.slice(0, 200) : detail });
  }
  process.exitCode = 1;
} finally {
  process.stdin.pause();
  if (encoder && encoder.exitCode === null && encoder.signalCode === null) encoder.kill();
  frames.closeAllConnections();
  await new Promise(accept => frames.close(accept));
  await browser?.close().catch(() => undefined);
}
