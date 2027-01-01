// The poster: one frame made of 64 pictures. EXPLAINER_ROOT=... EXPLAINER_PYTHON=... node film/poster.mjs
import { fileURLToPath } from "node:url";
import path from "node:path";

const { renderExplainer } = await import(path.join(process.env.EXPLAINER_ROOT, "core/render/render-video.mjs"));
const here = fileURLToPath(new URL(".", import.meta.url));
await renderExplainer({ target: `${here}index.html?poster=1&pictures=64`, aspect: "16:9", outPoster: `${here}out/poster.webp`, posterTime: 0, posterWidth: 1920 });
console.log("out/poster.webp");
