import { useCallback, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { AppleLogo } from "@phosphor-icons/react/AppleLogo";
import { Coffee } from "@phosphor-icons/react/Coffee";
import { GithubLogo } from "@phosphor-icons/react/GithubLogo";
import { PaperPlaneTilt } from "@phosphor-icons/react/PaperPlaneTilt";
import { SpeakerHigh } from "@phosphor-icons/react/SpeakerHigh";
import { SpeakerSlash } from "@phosphor-icons/react/SpeakerSlash";
import { WindowsLogo } from "@phosphor-icons/react/WindowsLogo";
import { setMuted } from "../src/lib/sound";
import type { DaySignal } from "../src/state/store";
import { LINKS } from "./links";
import { paintOf, SCENES, type SceneId } from "./scenes";
import { useBusuBusu, type BusuBusu } from "./useBusuBusu";
import { useTogether, type Together } from "./useTogether";

/** A phone or a tablet: Busu Busu can be met here, but it lives on computers. */
const inHand = window.matchMedia("(pointer: coarse) and (hover: none)").matches;
const onWindows = !inHand && /Windows/.test(navigator.userAgent);
const PAINT_BAR: Record<DaySignal, string> = { dawn: "#e78795", day: "#2aa79f", dusk: "#eb9d2c", night: "#0e2f7c" };

/** The words of one part of the page. They make way while the light changes. */
function Scene({ id, dark = false, children }: { id: SceneId; dark?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const arriving = useScroll({ target: ref, offset: ["start 0.55", "start 0.25"] }).scrollYProgress;
  const leaving = useScroll({ target: ref, offset: ["end 0.75", "end 0.5"] }).scrollYProgress;
  const first = id === SCENES[0].id;
  const last = id === SCENES[SCENES.length - 1].id;
  const opacity = useTransform(() => (first ? 1 : arriving.get()) * (last ? 1 : 1 - leaving.get()));
  return (
    <section ref={ref} id={id} className="scene" data-day-signal={dark ? "night" : paintOf(id)} aria-labelledby={`${id}-title`}>
      <motion.div className="part" style={{ opacity }}>{children}</motion.div>
    </section>
  );
}

function CoffeeButton() {
  return (
    <a className="pill" href={LINKS.coffee} target="_blank" rel="noreferrer">
      <Coffee weight="fill" aria-hidden /> <span><span className="long">Buy me a </span>coffee</span>
    </a>
  );
}

function MacButton() {
  return (
    <a className="pill big" href={LINKS.mac}>
      <AppleLogo weight="fill" aria-hidden /> Download for Mac
    </a>
  );
}

function WindowsButton() {
  return (
    <a className="pill big" href={LINKS.windows} target="_blank" rel="noreferrer">
      <WindowsLogo weight="fill" aria-hidden /> Get it for Windows
    </a>
  );
}

/** The phone's own way of sending things. Without one, the link is copied. */
function SendButton() {
  const [copied, setCopied] = useState(false);
  const send = async () => {
    const url = window.location.origin + import.meta.env.BASE_URL;
    try {
      if (navigator.share) await navigator.share({ title: "Busu Busu", text: "A fluffy friend for long laptop days", url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* They changed their mind. */
    }
  };
  return (
    <button type="button" className="pill big" onClick={send}>
      <PaperPlaneTilt weight="fill" aria-hidden /> <span aria-live="polite">{copied ? "Link copied" : "Send to my computer"}</span>
    </button>
  );
}

function TopBar({ still, paint, sound, onSound }: { still: boolean; paint: DaySignal; sound: boolean; onSound: () => void }) {
  const [away, setAway] = useState(false);
  const { scrollY } = useScroll();
  // On phones it makes way while you read on, and is back the moment you turn around.
  useMotionValueEvent(scrollY, "change", (y) => {
    const moved = y - (scrollY.getPrevious() ?? 0);
    if (Math.abs(moved) > 3) setAway(moved > 0 && y > 120);
  });
  return (
    <header className={`bar ${away ? "away" : ""} ${still ? "still-bar" : ""}`} data-day-signal={paint}>
      <a className="brand" href="#hello" aria-label="Busu Busu, back to the top">
        <img src={`${import.meta.env.BASE_URL}icon.png`} width={44} height={44} alt="" />
      </a>
      <nav aria-label="Main">
        <button type="button" className="round" aria-pressed={sound} aria-label="Sound" title={sound ? "Turn sound off" : "Turn sound on"} onClick={onSound}>
          {sound ? <SpeakerHigh weight="fill" aria-hidden /> : <SpeakerSlash weight="fill" aria-hidden />}
        </button>
        <a className="round" href={LINKS.github} target="_blank" rel="noreferrer" aria-label="Busu Busu on GitHub" title="GitHub">
          <GithubLogo weight="fill" aria-hidden />
        </a>
        <CoffeeButton />
      </nav>
    </header>
  );
}

function Visit({ together }: { together: Together }) {
  const { doing, line, answer, stop } = together;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={doing ?? "ask"} className="answers" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28 }}>
        {doing ? (
          <>
            <p className="saying" aria-live="polite">{line}</p>
            <button type="button" className="pill" onClick={stop}>That's better</button>
          </>
        ) : (
          <>
            <button type="button" className="pill" onClick={() => answer("woundUp")}>Wound up</button>
            <button type="button" className="pill" onClick={() => answer("wornOut")}>Worn out</button>
            <button type="button" className="pill" onClick={() => answer("stiff")}>Stiff</button>
            <a className="pill" href="#worry">Something's on my mind</a>
          </>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function Worry({ stage }: Pick<BusuBusu, "stage">) {
  const [text, setText] = useState("");
  const [eaten, setEaten] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const feed = (e: FormEvent) => {
    e.preventDefault();
    const worry = text.trim();
    if (!worry) {
      field.current?.focus();
      return;
    }
    // Put the phone's keyboard away first, or nobody sees it being eaten.
    if (inHand) field.current?.blur();
    setTimeout(() => {
      const box = field.current?.getBoundingClientRect();
      if (box) stage?.devour(worry, box.left + box.width / 2, box.top + box.height / 2);
    }, inHand ? 380 : 0);
    setText("");
    setEaten((n) => n + 1);
  };
  return (
    <form className="worry" onSubmit={feed}>
      <label htmlFor="worry-text">What's bothering you?</label>
      <div className="feeding">
        <input ref={field} id="worry-text" className="line-input ruled" maxLength={90} autoComplete="off" value={text}
          onChange={(e) => {
            setText(e.target.value);
            stage?.hark();
          }} />
        <button type="submit" className="pill">Feed it</button>
      </div>
      <p className="small" aria-live="polite">{eaten > 0 ? "All gone. Got another one?" : "Nothing you type here is sent or saved."}</p>
    </form>
  );
}

const MANNERS = [
  ["It waits for a pause", "Mid-sentence? It holds on until you stop typing."],
  ["It asks once", "No answer means no, and it goes home without a word."],
  ["Skipping costs nothing", "No lost streaks, no guilt, no grade for your mood."],
  ["It keeps to itself", "No account and no tracking. What it remembers stays on your computer."],
];

export function Site() {
  const [paint, setPaint] = useState<DaySignal>(SCENES[0].paint);
  const [sound, setSound] = useState(false);
  const { stage, day, canvas, failed } = useBusuBusu(sound, useCallback((_, next) => {
    setPaint(next);
    document.documentElement.dataset.daySignal = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAINT_BAR[next]);
  }, []));
  const together = useTogether(stage, day);
  const dark = together.doing === "wornOut" && stage !== null;

  return (
    <>
      <i className="svh" aria-hidden />
      <canvas ref={canvas} className={`backdrop ${stage ? "there" : ""}`} aria-hidden />
      <TopBar still={failed} paint={dark ? "night" : paint} sound={sound} onSound={() => {
        setMuted(sound);
        setSound(!sound);
      }} />
      <main className={failed ? "plain" : undefined}>
        <Scene id="hello">
          {failed && <img className="still" src={`${import.meta.env.BASE_URL}share.jpg`} alt="Busu Busu, a fluffy orange creature with teal ears" />}
          <h1 id="hello-title" className="title-xl">A fluffy friend for long laptop days</h1>
          <p className="lead">It lives on your desktop, notices when you've worked too long, and comes over to ask how you are.</p>
          {inHand ? <SendButton /> : (
            <div className="downloads">
              {onWindows ? <><WindowsButton /><MacButton /></> : <><MacButton /><WindowsButton /></>}
            </div>
          )}
        </Scene>

        <Scene id="tired">
          <h2 id="tired-title" className="title-xl">The longer you work, the sleepier it gets</h2>
          <p className="lead">Choose how long you want to focus. The woolly minutes count down, and Busu Busu runs low along with you.</p>
        </Scene>

        <Scene id="visit" dark={dark}>
          <h2 id="visit-title" className="title-xl">Then it walks right up to you</h2>
          <p className="lead">It waits until you stop typing, comes close, and asks how you're feeling. So, how are you?</p>
          <Visit together={together} />
        </Scene>

        <Scene id="worry">
          <h2 id="worry-title" className="title-xl">Give it a worry to eat</h2>
          <Worry stage={stage} />
        </Scene>

        <Scene id="manners">
          <h2 id="manners-title" className="title-xl">It knows when to leave you alone</h2>
          <dl>
            {MANNERS.map(([name, why]) => (
              <div key={name}><dt>{name}</dt><dd>{why}</dd></div>
            ))}
          </dl>
        </Scene>

        <Scene id="download">
          <h2 id="download-title" className="title-xl">Bring it home</h2>
          <div className="card">
            {inHand ? (
              <>
                <p className="lead">Busu Busu lives on computers. Send yourself the link and open it there.</p>
                <SendButton />
                <p>Free, for Macs with macOS 12 or later, and PCs with Windows 10 or 11.</p>
              </>
            ) : onWindows ? (
              <>
                <p className="lead">Free from the Microsoft Store, for Windows 10 and 11.</p>
                <WindowsButton />
                <p>On a Mac too? <a href={LINKS.mac}>Download it for Mac</a>, with macOS 12 or later.</p>
              </>
            ) : (
              <>
                <p className="lead">Free, for any Mac with macOS 12 or later.</p>
                <MacButton />
                <h3>The first time you open it</h3>
                <p>Apple hasn't checked Busu Busu yet, so your Mac will stop it once.</p>
                <ol>
                  <li>Drag Busu Busu into Applications and open it. When your Mac stops it, choose <b>Done</b>.</li>
                  <li>Open System Settings, then Privacy &amp; Security.</li>
                  <li>Scroll down to Busu Busu and choose <b>Open Anyway</b>.</li>
                </ol>
                <p>On a PC too? <a href={LINKS.windows} target="_blank" rel="noreferrer">Get it for Windows</a>, free from the Microsoft Store.</p>
              </>
            )}
          </div>
        </Scene>

        <Scene id="coffee">
          <h2 id="coffee-title" className="title-xl">Help Busu Busu grow</h2>
          <p className="lead">It's free. Coffees pay for new features, and for Apple's yearly fee, so it can open on your Mac without any warnings.</p>
          <CoffeeButton />
        </Scene>
      </main>
      <footer data-day-signal="dawn">
        <p>Busu Busu is good company, not medical care. If things are heavy, there are <a href={LINKS.helpline} target="_blank" rel="noreferrer">people trained to listen</a>. <a href={LINKS.privacy} target="_blank" rel="noreferrer">Privacy</a></p>
      </footer>
    </>
  );
}
