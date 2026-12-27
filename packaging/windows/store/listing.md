# Microsoft Store: what goes in every box

It has been in the Store since December 27, 2026: <https://apps.microsoft.com/detail/9PH600SGXKF4>

For the next version: Partner Center, Busu Busu, **Start submission**. Then section by section.

## Pricing and availability

- Markets: all (leave as it is)
- Price: **Free**

## Properties

- Category: **Productivity**
- Secondary category: **Health + fitness**
- Does it access, collect or transmit personal information? **Yes**. It keeps notes and moods, only on the person's own computer.
- Privacy policy: `https://github.com/vishaal2002/busu-busu/blob/main/PRIVACY.md`
- Website: `https://vishaal2002.github.io/busu-busu/`
- Support contact: `https://github.com/vishaal2002/busu-busu/issues`
- Product declarations: leave "tested for accessibility" and "generative AI" unticked

## Age ratings

Choose the category for a utility or productivity app, not a game. Then answer what is asked. These are the facts:

- No violence, fear, sex, bad language, drugs or gambling
- People can't talk to each other or share anything through it
- It doesn't share location or personal details with anyone
- Nothing is for sale inside it
- It isn't a web browser

## Packages

Upload `Busu-Busu.msix`.

## Store listing, English (United States)

**Description**

```
You give most of your day to a laptop. Busu Busu gives some of it back.

Busu Busu is a fluffy creature that lives on your desktop and keeps you company while you work. The longer you go without a break, the sleepier it gets. When it's time, it waits for a pause in your typing, walks right up to you and asks how you're feeling.

Whatever you answer, you do it together:

- Wound up? Breathe together. It swells and settles, and you breathe along.
- Worn out? Rest your eyes. The screen goes dark, and a bell calls you back.
- Stiff? Get up and move. There's no clock. It notices when you come back.
- Something on your mind? Write the worry down, and Busu Busu eats it. It is never saved.

It also has a nose, and you can press it. Stroke its head, pull its ears, throw it a pom-pom, or pick it up and put it down wherever you like.

GOOD MANNERS
It asks once, and no answer means no. Skipping a break costs nothing: no lost streaks, no guilt, no grade for your mood.

PRIVATE
No account, no ads and no tracking. Everything it remembers stays in a few readable files on your computer.

Busu Busu is good company, not medical care. If things are heavy, it can point you to people trained to listen.
```

**Short description**

```
A fluffy creature that lives on your desktop, notices when you've worked too long, and comes over to ask how you are. Breathe, rest your eyes, move, or feed it a worry.
```

**Product features**, one per box

```
A fluffy companion that sits on your desktop and gets sleepy as you work
Breaks that fit how you feel: breathe, rest your eyes, move, or let something go
Waits for a pause in your typing before it speaks
Feed it a worry: it's eaten, and never saved
Jot down a stray thought from any app with Ctrl + Alt + N
Your week as a pile of pom-poms, one for every session
A room that changes with the time of day
No account, no ads, no tracking
```

**Screenshots**, in this order, with captions

| File | Caption |
|:--|:--|
| `1-focus.png` | The woolly minutes count down while you focus. |
| `2-break.png` | Time for a break. You choose what would help. |
| `3-breathe.png` | Breathe along with Busu Busu. |
| `4-let-it-go.png` | Write down a worry, and it eats it. |
| `5-notes.png` | Keep stray thoughts on the line until you need them. |
| `6-week.png` | Your week in pom-poms. Bigger ones took longer. |
| `7-morning.png` | The room changes with your day. |

**Store logos**

- 1:1 App tile icon: `tile-300x300.png`
- 16:9 Super hero art: `hero-art-1920x1080.png`

## Submission options

**Why does it need runFullTrust?**

```
Busu Busu is a classic Win32 desktop app built with Tauri and packaged as MSIX, so it runs as a full-trust process. It needs this to show a small always-on-top companion window on the desktop, to keep an icon in the notification area, to register one global keyboard shortcut for writing a note, and to read how many seconds have passed since the last keyboard or mouse input so it can wait for a pause before suggesting a break. It does not read what is typed, does not ask for administrator rights, and sends no data.
```

**Notes for certification**

```
No account is needed. Choose a focus length and start. To see a break straight away, press Take a break in the main window. The companion is the small creature on the desktop: click it, stroke it or drag it.
```
