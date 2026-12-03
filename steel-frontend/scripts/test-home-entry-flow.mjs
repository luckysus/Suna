import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";

const distDir = path.resolve(process.cwd(), "dist");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

let authState = {
  authenticated: false,
  registrationEnabled: true,
};

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const pathname = url.pathname;

  if (pathname === "/api/auth/me") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify(
        authState.authenticated
          ? { authenticated: true, username: "demo-steel", email: "demo@example.com", role: "researcher" }
          : { authenticated: false },
      ),
    );
    return;
  }
  if (pathname === "/api/auth/captcha-config") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({ provider: "none", turnstile_site_key: "", geetest_captcha_id: "" }),
    );
    return;
  }
  if (pathname === "/api/auth/security-config") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        registration_enabled: authState.registrationEnabled,
        email_verify_enabled: false,
        password_reset_enabled: true,
        frontend_url: "",
      }),
    );
    return;
  }
  if (pathname === "/api/platform/site") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({ name: "钢铁智能体", announcement: "", maintenance: false }),
    );
    return;
  }
  if (pathname === "/api/platform/usage/stream") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" }).end(": keepalive\n\n");
    return;
  }
  if (pathname === "/api/platform/models") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({ models: [], grant: { enabled: false, daily_tokens: 0, concurrency: 0 }, remaining_tokens_today: null }),
    );
    return;
  }
  if (pathname === "/api/agent/members") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ members: [] }));
    return;
  }
  if (pathname === "/api/knowledge/bases") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ knowledge_bases: [] }));
    return;
  }
  if (pathname.startsWith("/api/")) {
    const emptyArrayPaths = new Set([
      "/api/agent/conversations",
      "/api/agent/conversation-summaries",
      "/api/agent/tools",
      "/api/agent/skills",
      "/api/literature/folders",
    ]);
    const payload = emptyArrayPaths.has(pathname) ? [] : {};
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
    return;
  }

  const candidate = path.resolve(distDir, pathname.replace(/^\/+/, ""));
  const inDist = candidate === distDir || candidate.startsWith(distDir + path.sep);
  const filePath = inDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : path.join(distDir, "index.html");
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  channel: process.env.STEEL_TEST_BROWSER_CHANNEL || "chrome",
  headless: true,
});

const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => errors.push(err.stack || err.message));

  // 1. Unauthenticated root shows HomePage
  await page.goto(baseUrl + "/");
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();
  const header = page.locator("header").first();
  await header.getByRole("link", { name: "首页", exact: true }).waitFor();
  await header.getByRole("link", { name: "关于我们", exact: true }).waitFor();
  await header.getByRole("button", { name: "登录", exact: true }).waitFor();
  await header.getByRole("button", { name: "注册", exact: true }).waitFor();
  await page.getByRole("button", { name: "立即开始使用" }).first().waitFor();

  // Check scroll-reactive sticky header (transparent at top -> frosted on scroll, stays pinned at top=0)
  const headerInitial = await page.evaluate(() => {
    const h = document.querySelector(".home-header");
    return h ? { scrolled: h.getAttribute("data-scrolled"), bg: getComputedStyle(h).backgroundColor } : null;
  });
  assert.equal(headerInitial?.scrolled, "false");
  assert.equal(headerInitial?.bg, "rgba(0, 0, 0, 0)");
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(260);
  const headerScrolled = await page.evaluate(() => {
    const h = document.querySelector(".home-header");
    return h ? {
      scrolled: h.getAttribute("data-scrolled"),
      bg: getComputedStyle(h).backgroundColor,
      top: Math.round(h.getBoundingClientRect().top),
    } : null;
  });
  assert.equal(headerScrolled?.scrolled, "true");
  assert.notEqual(headerScrolled?.bg, "rgba(0, 0, 0, 0)");
  assert.equal(headerScrolled?.top, 0, "sticky header must stay pinned to top when scrolled");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(260);

  // Check interactive Hero micro-view tabs (DemoReplay video -> RAG split view -> Grain comparator)
  await page.locator(".home-preview-frame video").waitFor();

  await page.getByRole("tab", { name: "知识库与 Wiki" }).click();
  await page.getByText("耐磨钢工艺知识库").waitFor();
  await page.getByRole("heading", { name: "奥氏体化与回火工艺窗口" }).waitFor();
  await page.getByText(/奥氏体化温度过高会导致原奥氏体晶粒粗化/).waitFor();

  await page.getByRole("tab", { name: "金相组织识别" }).click();
  await page.getByText("G 10.0").waitFor();
  await page.getByRole("button", { name: "晶界分割图" }).click();
  const sliderVal = await page.getByRole("slider").getAttribute("aria-valuenow");
  assert.equal(sliderVal, "4", "clicking segmented view preset should reveal full segmented layer");
  await page.getByRole("tab", { name: "多智能体协同" }).click();

  await page.getByRole("heading", { name: /钢铁智能体 打通研发全链路/ }).waitFor();
  assert.equal(await page.locator("#capabilities").count(), 0, "homepage should not contain redundant #capabilities section");
  assert.equal(await page.locator("#architecture").count(), 0, "homepage should not contain removed #architecture section");
  assert.equal(await page.locator("#about").count(), 0, "homepage should not contain an inline #about section");
  const marqueeInfo = await page.evaluate(() => {
    const track = document.querySelector(".home-marquee-track");
    const group = document.querySelector(".home-marquee-group");
    const primaryCards = group ? group.querySelectorAll(".home-marquee-card").length : 0;
    const cards = document.querySelectorAll(".home-marquee-track .home-marquee-card").length;
    const duration = track ? parseFloat(getComputedStyle(track).animationDuration) : 0;
    const groupWidth = group ? group.getBoundingClientRect().width : 0;
    return { primaryCards, cards, duration, groupWidth, speedPxPerSec: duration > 0 ? groupWidth / duration : 0 };
  });
  assert.ok(marqueeInfo.primaryCards >= 4, "marquee primary set should contain items");
  assert.equal(marqueeInfo.cards, marqueeInfo.primaryCards * 2, "marquee should render primary and duplicate card sets for seamless loop");
  assert.ok(marqueeInfo.speedPxPerSec >= 24 && marqueeInfo.speedPxPerSec <= 26, `marquee speed (${marqueeInfo.speedPxPerSec}) should match ~25 px/s`);

  // Check Legal modal & ICP/Gongan footer
  await page.getByText("冀ICP备2026010950号-2").waitFor();
  await page.getByText("冀公网安备13012502000102号").waitFor();
  await page.getByRole("button", { name: "《服务条款》" }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "关闭" }).click();

  // Check default system theme follows OS colorScheme even if stale localStorage has charcoal
  assert.equal(await header.getByRole("button", { name: "外观" }).count(), 0);
  await page.evaluate(() => localStorage.setItem("steel_agent_settings_theme", "charcoal"));
  await page.reload();
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(220);
    const themeState = await page.evaluate(() => {
      const btn = document.querySelector(".home-cta-primary");
      const sec = document.querySelector(".home-cta-secondary");
      const bs = btn ? getComputedStyle(btn) : null;
      const ss = sec ? getComputedStyle(sec) : null;
      return {
        theme: document.documentElement.dataset.theme,
        scheme: document.documentElement.dataset.scheme,
        primaryBg: bs?.backgroundColor,
        primaryColor: bs?.color,
        secondaryBg: ss?.backgroundColor,
        secondaryColor: ss?.color,
      };
    });
    assert.equal(themeState.theme, scheme === "dark" ? "charcoal" : "warm-white");
    assert.equal(themeState.scheme, scheme);
    assert.notEqual(themeState.primaryBg, "rgba(0, 0, 0, 0)", `${scheme} primary CTA must have solid background`);
    assert.notEqual(themeState.primaryBg, themeState.primaryColor, `${scheme} primary CTA text must contrast with background`);
    assert.notEqual(themeState.secondaryBg, themeState.secondaryColor, `${scheme} secondary CTA text must contrast with background`);
  }
  await page.evaluate(() => localStorage.removeItem("steel_agent_settings_theme"));
  await page.getByRole("button", { name: "语言" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await page.getByRole("heading", { name: /Smarter Steel R&D/ }).waitFor();
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("menuitemradio", { name: "简体中文" }).click();
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  assert.equal(desktopOverflow, false, "desktop homepage must not overflow horizontally");

  // 2. Top nav 关于我们 -> dedicated /about page -> browser Back + anchor return to /
  await header.getByRole("link", { name: "关于我们", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/about");
  await page.getByRole("heading", { name: "吴思炜" }).waitFor();
  await page.getByRole("heading", { name: "苏天龙" }).waitFor();
  const aboutOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  assert.equal(aboutOverflow, false, "about page must not overflow horizontally");
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();

  await header.getByRole("link", { name: "关于我们", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/about");
  await header.getByRole("link", { name: "首页", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();

  // 3. Top-right 登录 -> two-column LoginPage (/login) -> browser Back (no 返回首页 button)
  await header.getByRole("button", { name: "登录", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/login");
  await page.getByRole("heading", { name: "欢迎回来" }).waitFor();
  assert.equal(await page.locator(".auth-brand-panel").isVisible(), true);
  assert.equal(await page.getByRole("button", { name: "返回首页" }).count(), 0);
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();

  // 3. Top-right 注册 -> Register mode (/register) -> browser Back
  await header.getByRole("button", { name: "注册", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/register");
  await page.getByRole("heading", { name: "创建账户" }).waitFor();
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();

  // 4. Mobile responsiveness check (375px)
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  assert.equal(mobileOverflow, false, "mobile homepage (375px) must not overflow horizontally");

  // 5. Reset password URL goes straight to reset form
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/?reset_password=1&email=${encodeURIComponent("user@example.com")}&token=test-token`);
  await page.getByRole("heading", { name: "设置新密码" }).waitFor();

  // 6. Registration disabled hides CTA and falls back cleanly on /register
  authState.registrationEnabled = false;
  await page.goto(`${baseUrl}/`);
  await page.getByRole("heading", { name: /让钢铁研发更聪明/ }).waitFor();
  await page.waitForFunction(
    () => ![...document.querySelectorAll("header button")].some((b) => b.textContent?.trim() === "注册"),
  );
  await page.goto(`${baseUrl}/register`);
  await page.getByText("当前系统未开放注册").waitFor();
  await page.getByRole("heading", { name: "欢迎回来" }).waitFor();

  // 7. Authenticated user on / or /login bypasses homepage/login and enters workspace
  authState.authenticated = true;
  authState.registrationEnabled = true;
  await page.goto(`${baseUrl}/login`);
  await page.waitForFunction(() => new URL(window.location.href).pathname === "/");
  await page.waitForFunction(() => !document.querySelector(".auth-brand-panel") && !document.querySelector(".home-shell"));

  assert.deepEqual(errors, []);
  console.log("HomePage -> Login/Register entry flow & responsiveness verification passed.");
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
