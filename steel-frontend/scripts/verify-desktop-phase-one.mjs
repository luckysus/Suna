import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const [appPath, screenshotPath] = process.argv.slice(2);
if (process.platform !== "win32" || !appPath) {
  throw new Error("Usage on Windows: node scripts/verify-desktop-phase-one.mjs <installed-exe> [screenshot]");
}
if (basename(appPath) === "steel-agent-desktop.exe") {
  const installedFiles = await readdir(dirname(resolve(appPath)));
  for (const oldUtility of ["export_protocol.exe", "sign_domain_package.exe"]) {
    assert.ok(!installedFiles.includes(oldUtility), oldUtility + " must be excluded from the desktop installer");
  }
}

const dataDir = await mkdtemp(join(tmpdir(), "steel-desktop-test-"));
const apiKey = "verification-" + randomUUID();
const firstQuestion = "用一句话介绍 Q355B 演示材料";
const firstChunk = "这是第一段钢铁材料回答。";
const secondChunk = " 流式回答完成。";
const stopQuestion = "请开始这轮等待停止的演示";
const stopChunk = "这段回答已写入历史，等待停止。";
const requests = [];
let finishFirst;
let cancelledByDesktop = false;

function sendDelta(response, content) {
  response.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) + "\n\n");
}

const provider = createServer(async (request, response) => {
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    assert.equal(request.url, "/v1/chat/completions");
    assert.equal(request.headers.authorization, "Bearer " + apiKey);
    assert.equal(body.model, "steel-phase-one-test");
    assert.equal(body.stream, true);
    requests.push(body);
    const question = body.messages.at(-1).content;
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (question === firstQuestion) {
      finishFirst = () => {
        sendDelta(response, secondChunk);
        response.end("data: [DONE]\n\n");
      };
      sendDelta(response, firstChunk);
    } else if (question === stopQuestion) {
      response.once("close", () => { cancelledByDesktop = !response.writableEnded; });
      sendDelta(response, stopChunk);
    } else {
      sendDelta(response, "重启后仍可接着当前会话回答。");
      response.end("data: [DONE]\n\n");
    }
  } catch {
    response.writeHead(422);
    response.end("fixture request did not match the provider contract");
  }
});

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

const endpoint = "http://127.0.0.1:" + await listen(provider) + "/v1";
let child;
let browser;
let page;
let logs = "";

async function waitUntil(check, message, timeout = 15_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error(message);
}

async function boot() {
  const portHolder = createServer();
  const port = await listen(portHolder);
  await new Promise((resolveClose) => portHolder.close(resolveClose));
  child = spawn(resolve(appPath), [], {
    windowsHide: true,
    env: {
      ...process.env,
      STEEL_DESKTOP_DATA_DIR: dataDir,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", chunk => { logs += chunk.toString(); });
  child.stderr.on("data", chunk => { logs += chunk.toString(); });
  let launchError;
  child.once("error", error => { launchError = error; });
  const address = "http://127.0.0.1:" + port;
  await waitUntil(async () => {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error("Desktop exited with code " + child.exitCode);
    return fetch(address + "/json/version").then(response => response.ok).catch(() => false);
  }, "WebView2 did not open the CDP port.");
  browser = await chromium.connectOverCDP(address);
  page = await waitUntil(() => browser.contexts().flatMap(context => context.pages())
    .find(candidate => candidate.url().startsWith("http://127.0.0.1:")), "Desktop did not load its UI.");
  const startupErrors = [];
  const recordError = (message) => { if (startupErrors.length < 8) startupErrors.push(message.slice(0, 220)); };
  page.on("pageerror", error => recordError(error.message));
  page.on("console", message => { if (message.type() === "error") recordError(message.text()); });
  try {
    await page.getByRole("button", { name: "模型配置", exact: true }).waitFor({ timeout: 12_000 });
  } catch (error) {
    const rendered = await page.locator("body").innerText({ timeout: 1000 }).catch(() => "");
    console.error({ title: await page.title(), rendered: rendered.slice(0, 500), startupErrors });
    throw error;
  }
}

async function shutdown() {
  if (browser) await browser.close().catch(() => undefined);
  browser = undefined;
  if (child && child.exitCode === null && child.pid) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  child = undefined;
}

async function localFetch(path, body, method = "GET") {
  return page.evaluate(async ({ path, body, method }) => {
    const response = await fetch(path, {
      method,
      headers: {
        "x-steel-desktop-token": window.__STEEL_DESKTOP_TOKEN__,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, text: await response.text() };
  }, { path, body, method });
}

const send = async (question) => {
  await page.getByLabel("输入问题或目标").fill(question);
  const request = page.waitForRequest(candidate => new URL(candidate.url()).pathname === "/api/agent/stream");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  return (await request).postDataJSON();
};

try {
  await boot();
  const appOrigin = new URL(page.url()).origin;
  assert.equal((await fetch(appOrigin + "/api/auth/me")).status, 401);
  assert.equal((await fetch(appOrigin + "/api/auth/me", { headers: { origin: "https://example.invalid" } })).status, 403);
  assert.equal((await localFetch("/api/unimplemented")).status, 404);
  console.log("PASS local authorization and route scope");

  await page.getByRole("button", { name: "模型配置", exact: true }).click();
  await page.getByLabel("服务地址").fill(endpoint);
  await page.getByLabel("模型名称").fill("steel-phase-one-test");
  await page.getByLabel("API 密钥").fill(apiKey);
  await page.getByRole("button", { name: "保存配置" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const model = JSON.parse((await localFetch("/api/agent/settings/chat-model")).text);
  assert.equal(model.has_key, true);
  assert.equal(JSON.stringify(model).includes(apiKey), false);

  const first = await send(firstQuestion);
  await page.getByText(firstChunk, { exact: true }).waitFor();
  assert.equal(requests.length, 1);
  assert.ok(finishFirst);
  await page.getByRole("button", { name: "停止整轮运行" }).waitFor();
  finishFirst();
  await page.getByText(firstChunk + secondChunk, { exact: true }).waitFor();
  await page.getByRole("navigation", { name: "最近聊天" }).getByRole("button", { name: firstQuestion }).waitFor();
  const replay = await localFetch("/api/agent/stream", first, "POST");
  assert.equal(replay.status, 200);
  assert.match(replay.text, /"type":"final"/);
  assert.equal(requests.length, 1);
  const conflict = await localFetch("/api/agent/stream", { ...first, query: firstQuestion + " 改了" }, "POST");
  assert.equal(conflict.status, 409);
  const events = JSON.parse((await localFetch("/api/agent/runs/" + first.client_request_id + "/events?after_seq=1")).text);
  assert.equal(events.settled, true);
  assert.ok(events.events.length > 0 && events.events.every(event => event.seq > 1));
  console.log("PASS streamed a partial reply before completion, replayed and rejected request-ID conflicts");

  await send(stopQuestion);
  await page.getByText(stopChunk, { exact: true }).waitFor();
  await delay(550);
  await page.getByRole("button", { name: "停止整轮运行" }).click();
  await page.getByText("已停止", { exact: true }).waitFor();
  await waitUntil(() => cancelledByDesktop, "Rust did not close the provider response after stopping.");
  assert.ok(requests[1].messages.some(message => message.role === "assistant" && message.content === firstChunk + secondChunk));
  console.log("PASS stopped the in-flight provider request and kept the partial reply");

  await shutdown();
  await boot();
  await page.getByRole("navigation", { name: "最近聊天" }).getByRole("button", { name: firstQuestion }).click();
  await page.getByText(firstChunk + secondChunk, { exact: true }).waitFor();
  await page.getByText(stopChunk, { exact: true }).waitFor();
  await page.getByText("已停止", { exact: true }).waitFor();
  await send("重启后继续当前会话");
  await page.getByText("重启后仍可接着当前会话回答。", { exact: true }).waitFor();
  assert.equal(requests.length, 3);
  assert.ok(requests[2].messages.some(message => message.content === firstQuestion));
  const database = await readFile(join(dataDir, "steel-agent.sqlite3"));
  assert.ok(!database.includes(apiKey));
  if (screenshotPath) await page.screenshot({ path: resolve(screenshotPath) });
  console.log("PASS restart restored both replies, cancellation status, provider key and conversation context");
} catch (error) {
  if (logs) console.error(logs.slice(-4000));
  throw error;
} finally {
  if (page && !page.isClosed()) {
    await localFetch("/api/agent/settings/chat-model", {
      base_url: endpoint, model: "steel-phase-one-test", clear_key: true,
    }, "PUT").catch(() => undefined);
  }
  await shutdown();
  provider.closeAllConnections();
  await new Promise((done) => provider.close(done));
}
