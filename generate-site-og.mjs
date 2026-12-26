import { basename } from "node:path";
import { preview } from "astro";
import { chromium } from "playwright-core";
import sharp from "sharp";

// Match the original AstroPaper artboard. Each tile is a 1200 × 800 browser
// viewport, scaled to 936 × 624. Offsets are relative to the light home page.
const size = { width: 2455, height: 1381 };
const tiles = [
  ["/search/", "dark", -1183, -297],
  ["/tags/", "light", -1183, 462],
  ["/tags/", "dark", 0, -760],
  ["/", "light", 0, 0],
  ["/search/", "light", 0, 760],
  ["/posts/", "dark", 0, 1512],
  ["/", "dark", 1183, -297],
  ["/tags/", "light", 1183, 462],
  ["/posts/", "light", 1183, 1218],
];

const artboard = `<!doctype html>
<style>
  body {
    margin: 0;
    height: 100vh;
    overflow: hidden;
    background: linear-gradient(118deg, #d4e1df, #f5f3ed);
  }
  main {
    position: absolute;
    left: 401px;
    top: 489px;
    transform-origin: top left;
    transform: rotate(-33.36deg);
  }
  iframe {
    position: absolute;
    width: 1200px;
    height: 800px;
    border: 0;
    transform-origin: top left;
    transform: translateZ(0) scale(.78);
    box-shadow: -44px 92px 120px -34px rgb(17 42 36 / 36%);
  }
</style>
<main>
  ${tiles
    .map(
      ([path, theme, x, y]) =>
        `<iframe src="${path}" data-theme="${theme}" style="left:${x}px;top:${y}px"></iframe>`
    )
    .join("")}
</main>`;

async function prepareTile(frame, query) {
  const path = new URL(frame.url()).pathname;
  const tile = await frame.frameElement();
  const theme = await tile.getAttribute("data-theme");
  if (theme === "dark") {
    // Use the site's toggle without scrolling an off-screen tile into view.
    await frame.locator("#theme-btn").evaluate(button => button.click());
  }
  await frame.locator(`html[data-theme="${theme}"] #main-content`).waitFor();

  if (path === "/") {
    // The portrait is unpacked and painted asynchronously, even with motion off.
    await frame.waitForFunction(() => {
      const canvas = document.getElementById("portrait");
      return canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height)
        .data.some(Boolean);
    });
  }
  if (path === "/search/") {
    const input = frame.locator(".pagefind-ui__search-input");
    await input.waitFor();
    if (query) {
      await input.fill(query);
      await frame
        .locator(".pagefind-ui__results")
        .waitFor({ state: "attached" });
    }
  }
  await frame.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function render(browser, origin) {
  const page = await browser.newPage({
    viewport: size,
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    colorScheme: "light",
  });
  // Keep the artboard local to this render and load each frame from dist.
  const url = new URL("/__share-preview", origin).href;
  await page.route(url, route =>
    route.fulfill({ contentType: "text/html", body: artboard })
  );
  await page.goto(url);
  // Use the same asset the built site advertises, leaving public/ untouched.
  const home = page.frameLocator('iframe[src="/"]').first();
  const image = await home
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  const filename = basename(new URL(image).pathname);

  // Leave Search empty until there's a published title to search for.
  const posts = page.frameLocator('iframe[src="/posts/"]').first();
  const [latest] = await posts.locator("main h2").allTextContents();
  const query = latest?.match(/[\p{L}\p{N}]+/u)?.[0];
  await Promise.all(
    page
      .mainFrame()
      .childFrames()
      .map(frame => prepareTile(frame, query))
  );

  await sharp(await page.screenshot())
    .resize(size)
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", force: false })
    .toFile(`dist/${filename}`);
}

const server = await preview({ server: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await render(browser, server.urls.local[0]);
  } finally {
    await browser.close();
  }
} finally {
  await server.stop();
}
