import "./random";
import { ExplainerStage } from "/core/runtime/stage.js";
import { Player } from "./player";
import { DURATION } from "./timeline";
import { posterShot } from "./shots";
import { overlay, posterType } from "./type";

const ask = new URLSearchParams(location.search);
/** A piece of the film can be shot on its own: ?from=13&to=17.2 */
const from = Number(ask.get("from") ?? 0);
const to = Number(ask.get("to") ?? DURATION);

/** Pieces run on a little, so that they can be cut to the frame afterwards. */
const HANDLE = ask.has("to") ? 0.5 : 0;

const st = new ExplainerStage({
  id: "busu-busu-launch", title: "Busu Busu", duration: to - from + HANDLE, fps: 30, bg: "#000000", bgm: "none",
  // The narration, the score and Busu Busu's own voice are mixed in film/audio.
  events: [],
});
st.ctx.fontKerning = "normal";

const fail = (e) => { console.error(e); throw e; };
Promise.all(["800 190px", "500 36px", "700 38px", "600 44px"].map((f) => document.fonts.load(`${f} "Gabarito Variable"`, "busu 0123456789"))).then(() => {
  const player = new Player(st, { density: Number(ask.get("density") ?? 1), pictures: Number(ask.get("pictures") ?? 16) });
  window.PLAYER = player;
  if (ask.has("poster")) {
    st.start(() => { player.draw(1.5, posterShot); posterType(st); });
    return;
  }
  st.start((t) => {
    const time = Math.min(from + t, to - 1 / 60);
    overlay(st, player.w, player.draw(time), time);
  });
}).catch(fail);
