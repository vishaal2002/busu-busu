// Writes audio/stems: Busu Busu's own sounds, and what happens when in each version of the film.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.EXPLAINER_ROOT;
const { startStaticServer, REPO_ROOT } = await import(path.join(root, "core/render/server.mjs"));
const { launchHeadlessBrowser } = await import(path.join(root, "core/render/browser.mjs"));
const film = fileURLToPath(new URL("..", import.meta.url));
const stems = path.join(film, "audio/stems");
fs.mkdirSync(stems, { recursive: true });
const srv = await startStaticServer({ rootDir: REPO_ROOT, extraMount: film });
const browser = await launchHeadlessBrowser();
const open = async (url) => {
  const page = await browser.newPage();
  page.on("pageerror", (e) => { console.error(e.message); process.exit(1); });
  await page.goto(`${srv.baseUrl}/external/${url}`);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 25000 });
  return page;
};
await Promise.all([
  open("audio/stems.html").then(async (page) => {
    for (const [name, data] of Object.entries(await page.evaluate(() => window.record()))) fs.writeFileSync(path.join(stems, `${name}.f32`), Buffer.from(data, "base64"));
  }),
  ...["16:9", "9:16"].map(async (aspect) => {
    const page = await open(`index.html?aspect=${aspect}&capture=1&pictures=1&density=0.05`);
    const events = await page.evaluate(() => window.PLAYER.listen());
    fs.writeFileSync(path.join(stems, `events-${aspect.replace(":", "x")}.json`), JSON.stringify(events));
    console.log(aspect, events.length, "events");
  }),
]);
await browser.close();
await srv.close();
