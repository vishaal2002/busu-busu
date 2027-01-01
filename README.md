<div align="center">

# Busu Busu

**A fluffy creature that lives on your desktop and looks after you while you work.**

<a href="https://github.com/vishaal2002/busu-busu/releases/latest/download/Busu-Busu.dmg"><img src="docs/media/button-mac.png" height="52" alt="Download for Mac"></a>&nbsp;&nbsp;<a href="https://apps.microsoft.com/detail/9PH600SGXKF4"><img src="docs/media/button-windows.png" height="52" alt="Get it for Windows"></a>

Free, with no account. On a Mac, [read this first](#bring-it-home).

<a href="docs/media/film.mp4?raw=true"><img src="docs/media/film.webp" alt="Scenes from the film. An eye opens in orange fur. Two teal ears rise behind a laptop. Busu Busu appears between two woolly words that spell its name, gets sleepier as a number counts down, walks across a desktop to ask how you are, eats a worry, and sneezes the words Go on, take a break all over the place." width="100%"></a>

**[Get the film with sound](docs/media/film.mp4?raw=true)** (59 seconds, 9.5 MB) &nbsp;·&nbsp; [Meet it on its website](https://vishaal2002.github.io/busu-busu/) &nbsp;·&nbsp; [Buy it a coffee](https://buymeacoffee.com/vishaalkarthik)

</div>

<br>

Your computer sees you every single day. It has never once asked how you are.

Busu Busu does. It sits in the corner and keeps you company while you work, and the longer you
go without a break, the sleepier it gets. When it's time, it waits for a pause in your typing,
walks right up to you and asks how you're feeling.

<img src="docs/media/visit.webp" alt="Busu Busu walks from the corner of the screen to the middle, growing as it comes closer, and asks how you are" width="100%">

<br>

## Whatever you answer, you do it together

| You say | Busu Busu says | What happens |
|:--|:--|:--|
| **Wound up** | Breathe together | It swells and settles, and you breathe along. Or hold the space bar and it follows you. |
| **Worn out** | Rest your eyes | The screen goes dark. A bell calls you back. |
| **Stiff** | Get up and move | No clock. It notices when you come back. |
| **Something's on my mind** | Let it go | You write the worry down, and it eats it. |

<img src="docs/media/let-it-go.webp" alt="A worry is typed on the break screen, handed over, and Busu Busu eats it" width="100%">

What you give it to eat is never saved. Not in a file, not in a log, not anywhere.

<br>

## Good manners

- **It waits for a pause.** Mid-sentence? It holds on until you stop typing, for up to six minutes.
- **It asks once.** No answer means no, and it goes home without a word for a while.
- **Skipping costs nothing.** No lost streaks, no guilt, no grade for your mood.
- **It keeps to itself.** No account and no tracking. Everything it remembers is in a few readable files on your computer. [Privacy](PRIVACY.md)
- **It knows what it isn't.** Busu Busu is good company, not medical care. If things are heavy, it can point you to [people trained to listen](https://findahelpline.com).

<br>

## It has a nose, and you can press it

Three times, if you dare.

<img src="docs/media/nose.webp" alt="Busu Busu's nose is pressed three times. The third time it sneezes, and the pom-poms fly" width="100%">

<table>
<tr>
<td width="50%" valign="top">

**In its room**

- Stroke its head. Pull its ears.
- Hold its belly, keep holding, then let go.
- Click its head twice and it comes right up to the glass.
- Throw a pom-pom at it. Balance one on its head.
- Drag the big woolly number to change your time.

</td>
<td width="50%" valign="top">

**On your desktop**

- Pick it up and put it down wherever you like.
- Press <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>N</kbd> in any app to hand it a stray thought.
- Feed it a note when you're done with it.
- Choose **Come over now** in the menu bar if you'd rather not wait.

</td>
</tr>
</table>

<br>

## The room changes with your day

<img src="docs/media/four-rooms.webp" alt="The same room at dawn in pink, by day in teal, at dusk in yellow and at night in blue" width="100%">

<br>

## Bring it home

### [Download for Mac](https://github.com/vishaal2002/busu-busu/releases/latest/download/Busu-Busu.dmg)

Free, for any Mac with macOS 12 or later. Apple hasn't checked Busu Busu yet, so your Mac will stop it the first time:

1. Drag Busu Busu into Applications and open it. When your Mac stops it, choose **Done**.
2. Open System Settings, then Privacy & Security.
3. Scroll down to Busu Busu and choose **Open Anyway**.

### [Get it for Windows](https://apps.microsoft.com/detail/9PH600SGXKF4)

Free from the Microsoft Store, for Windows 10 (version 2004 or later) and Windows 11.

### Good to know

- **Before you present, pause it** from the menu bar. It doesn't notice full-screen apps or Do Not Disturb yet.
- **Reading or watching for a long time looks like being away**, because nobody touches the keyboard or mouse. You can change the limit in **Settings**.

<br>

## Help Busu Busu grow

It's free. Coffees pay for new features, and for Apple's yearly fee, so it can open on your Mac without any warnings.

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-FFCB2E?style=for-the-badge&logo=buymeacoffee&logoColor=2B1B05)](https://buymeacoffee.com/vishaalkarthik)
[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-17181C?style=for-the-badge&logo=githubsponsors&logoColor=EA4AAA)](https://github.com/sponsors/vishaal2002)

<br>

## Build it yourself

You need [Node](https://nodejs.org), Rust and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/vishaal2002/busu-busu.git
cd busu-busu
npm install
npm run tauri dev
```

Just want to meet it? `npm run dev` opens its room in your browser, at `http://localhost:5173`.

> [!NOTE]
> It builds on macOS and Windows. Nobody has tried Linux yet.

<br>

## Under the fur

Every strand is real geometry: about **126,000 hairs** in its room and 43,000 on your desktop, each one
bending, trailing and being stroked on the graphics card. There are no sound files either. The voice, the
footsteps, the purr and the shore you hear on a break are all synthesised as they play.

| | |
|:--|:--|
| **Desktop** | [Tauri 2](https://tauri.app) and Rust: the clock, the windows, the walk, your files |
| **Creature** | [Three.js](https://threejs.org) with its own fur, lighting and springs |
| **Screens** | React, TypeScript, [Motion](https://motion.dev) and Zustand |
| **Sound** | Web Audio, and nothing else |

<details>
<summary><b>Commands</b></summary>
<br>

| Command | What it does |
|---|---|
| `npm run tauri dev` | The desktop app |
| `npm run dev` | The screens in a browser, on a simulated core |
| `npm test` | Tests for dates, durations, energy, advice and what helps |
| `cd src-tauri && cargo test` | Tests for the clock, saved files, screens, walking and touch |
| `npm run tauri build` | An app bundle for this machine |
| `npm run site` | The website, at `http://localhost:5180/busu-busu/` |

`BUSU_SPEED=60 npm run tauri dev` makes an hour of focus take a minute. It works in debug builds only.

</details>

<details>
<summary><b>See any moment without waiting for it</b></summary>
<br>

With `npm run dev`, choose the moment in the address:

| Try | To see |
|---|---|
| `/?hour=20&at=0.9` | The evening, with a very tired Busu Busu |
| `/?empty` | A first day |
| `/?window=visit&ask` | Busu Busu walking over to ask how you are |
| `/?window=break&feeling=onMyMind` | Letting something go |
| `/?window=break&rest=30` | A break that takes 30 seconds |

</details>

<details>
<summary><b>Where things are</b></summary>
<br>

- `src-tauri/src/clock.rs`: the clock, and every rule about when Busu Busu may speak
- `src-tauri/src/records.rs`: settings, stats and the journal, and how they are saved
- `src-tauri/src/companion.rs`: Busu Busu's window, its walks, being carried, and what can be touched
- `src-tauri/src/visit.rs`: the see-through window Busu Busu walks across to reach you
- `src-tauri/src/desk.rs`: screens, and where on them Busu Busu can sit
- `src-tauri/src/unbound.rs`: lets Busu Busu's window reach the top corners on macOS
- `src-tauri/src/focus.rs`: gives the keyboard back to the app you were in
- `src-tauri/src/main.rs`: commands, windows, tray menu, shortcut
- `src/busu3d/`: Busu Busu itself, its fur, its room, its pom-poms, your notes and its walk (Three.js)
- `site/`: the website, with the same creature in it
- `packaging/windows/`: what the Microsoft Store needs
- `film/`: how the film was made, from this same code. [How it works](film/README.md)
- `src/windows/`: one screen per window (`Home`, `Companion`, `Visit`, `Break`)
- `src/ui/`: the pieces those screens share
- `src/lib/feelings.ts`: what you can answer, and which break fits it
- `src/lib/name.ts`: the name people see, and where else it is written
- `src/lib/soundscape.ts`: the shore, chords and bell you hear on a break
- `src/lib/core.ts`: the only door between the screens and the Rust core
- `docs/FOUNDATION.md`: why it is like this

Saved files are in the app's data folder, `app.busubusu.desktop`: `settings.json`, `stats.json`,
`journal.json` and `perch.json`. How you said you felt is part of the journal.
Until December 2026 the app was called Nook. The first start under the new name copies what was
saved in `app.nook.desktop`.

</details>

<details>
<summary><b>Not done yet</b></summary>
<br>

- Staying home during Do Not Disturb, full-screen apps and presentations.
- Giving the keyboard back to the app you were in works on macOS only.
- The Mac app isn't checked by Apple, and it doesn't update itself.

</details>

<br>

Why is it like this? [docs/FOUNDATION.md](docs/FOUNDATION.md) has the whole idea, from its manners to its fur.

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-night.webp">
  <img src="docs/media/hero-day.webp" alt="Busu Busu waving goodbye between two woolly words that spell its name" width="100%">
</picture>

<div align="center">
<sub>Go on, take a break.</sub>
</div>
