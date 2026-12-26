# Busu Busu: foundation

## 1. Thesis

Every break app is a cop: it interrupts you and you resent it. Busu Busu is a creature:
it lives with you, notices how long you have been at it, and asks how you are. Taking
a break is something you do *together*. The one job is to make someone *want* the
interruption.

It is for people whose work happens on a laptop and takes more out of them than they
notice. So it cares about how someone feels, and not only about how long they worked.

**Not this:** productivity dashboards, team features, screen-time policing, guilt. And
not treatment: no diagnosis, no scores for a mood, no promise to make anyone better.

## 2. The idea

**Busu Busu gets sleepy. That is the timer.** Anyone who has seen a tired pet can read it
from across the room, so there is no metaphor to learn.

| In the room | What it means |
|---|---|
| Busu Busu's ears, lids and voice | How much is left before a break |
| The big woolly number | The same thing in minutes. Drag it to change it |
| A pom-pom | One finished session. Bigger took longer |
| The colour of a pom-pom | The time of day: pink morning, yellow day, orange evening, violet night |
| The colour of the room | The time of day now |

Words on screen are the ones people already use: focus, break, notes, settings, this
week. A label that needs explaining is the wrong label.

### Notes

A stray thought is a common reason to leave a task. Ctrl+Alt+N opens Busu Busu's
ear from any app: one line, Return, and the keyboard goes back to where you were.
Notes come back when you take a break.

In the room, notes are paper pegged to a line of yarn, newest first. The peg has the
colour of the hour you wrote it. Click one to read it up close, or pull it off. When
you are done with a note you feed it to Busu Busu, who gets rounder for about a minute.
"Bring it back" undoes that. With more notes than fit, scrolling pulls the line along.
Everything also works from the keyboard: Tab goes along the line, Return opens.

## 3. Manners

These rules matter more than any screen. They live in `src-tauri/src/clock.rs` and
each has a test.

1. **Wait for a pause.** When time is up Busu Busu waits for four seconds without input
   before it asks, for up to six minutes.
2. **Ask once.** No answer for a minute means no. Busu Busu goes home without a word and
   leaves it for fifteen minutes. Starting the break by itself is a choice, and off
   by default.
3. **Never ask an empty chair.**
4. **Give time back honestly.** When someone leaves, the minutes nobody was there
   are taken off again. Closing the lid does not erase the work before it.
5. **Walking off counts as a break.** After ten minutes of work, leaving by yourself
   earns a pom-pom too.
6. **Take nothing that was not offered.** Clicks pass through everything but Busu Busu
   and its words, and focus goes back to the app it came from.
7. **Never speak unprompted** except to ask how you are or answer something you did.
8. **Skipping costs nothing.** No score drops and no streak is put on the line. An ask
   you called for yourself, before time was up, does not even count as one.
9. **Sit where it is told.** Busu Busu starts in the lower right corner. Pick it up and
   put it down anywhere, or point at it and choose **Move Busu Busu**. It remembers the
   place as a share of the screen, so it still makes sense on another one. It can
   also stay out of sight until it is time to ask.

Still to do: stay home during Do Not Disturb, full-screen apps and presentations.

## 4. Breaks

Four ways, because tired eyes, a tight chest, stiff legs and a full head need different things.
Busu Busu does each one with you, and shows what it is like when you point at it.

- **Breathe with Busu Busu.** It swells for four seconds and settles for six. Hold the
  space bar and Busu Busu follows your own breath instead.
- **Rest your eyes.** The screen goes dark, words included, since the point is to
  look past it. A bell calls you back.
- **Get up and move.** No clock. Busu Busu notices when you return.
- **Let something go.** See below.

Doing nothing for fifteen seconds chooses the second. Escape always leaves.

### It starts with a question

Busu Busu comes over and asks how you are. Each answer leads straight to the break that fits:

| You say | You do |
|---|---|
| Wound up | Breathe together |
| Worn out | Rest your eyes |
| Stiff | Get up and move |
| Something's on my mind | Let it go |

"Take a break" is there for anyone who would rather not say. After four hours of
focus in a day, Busu Busu mentions how long the day has been. It says it once, in the same
card, and does not add advice.

**Let it go.** Write down what is bothering you and Busu Busu eats it. The words never leave
the window: they are not sent to the core, not saved and not logged. That is the point
of it, so it has to stay true.

**Afterwards** Busu Busu asks whether you feel better, about the same, or worse. All three
are fine answers. "Worse" gets no cheering up. Busu Busu stops dancing, says you do not have
to be alone with it, and offers a list of helplines. The same link is in Settings and
beside "Let it go". It opens findahelpline.com in the browser, and that address is fixed
in Rust.

Once four breaks of one kind have an answer, and most of them were "Better", **This week**
says so: "Breathing together left you feeling better 5 times out of 6." It counts what
you said and claims nothing else.

## 5. The character

Busu Busu has about 126,000 real strands of fur in its room and 43,000 on the desktop,
drawn in Three.js with no textures and no model files. Everything is grown in code when a window opens.

- **Fur** (`fur.ts`): every hair is a tapered ribbon that bends with movement, wind,
  gravity and your hand. Hairs gather in locks, which is what makes fur look like
  fur and not like grass.
- **Light** (`light.ts`): one lamp, one sky, one warm rim. Thirteen soft spheres
  follow the body and shade the fur, the floor and each other, in place of a shadow
  map.
- **Face** (`face.ts`): eyes with depth behind the cornea, furry lids, a mouth drawn
  as a shape that can smile, yawn and laugh. Uneven on purpose: one tooth, one
  higher brow.
- **Body** (`rig.ts`): every joint is a spring, so nothing stops dead and the ears
  arrive late.
- **Mind** (`brain.ts`): a mood, a level of energy, and small habits. Eyes move
  first and the head follows. It watches your pointer, but not all the time.

It must never look like a mascot waiting for input. If it stands still for ten
seconds and nothing about it changes, that is a bug.

### Coming over

When it is time to ask, Busu Busu walks from where it lives to the middle of your screen, and
grows as things do when they come towards you: slowly, then all at once. By the end it is
three quarters of the height of the screen. Afterwards it turns round and walks home.

- **Nothing moves but Busu Busu** (`visit.rs`, `visit.ts`). A see-through window covers the
  screen and stays put. The big Busu Busu is drawn exactly over the small one before the small
  one is taken away, so you never see a swap.
- **It really walks** (`rig.ts`). There is an invisible floor. Feet stay where they land,
  the hips go over the standing foot and the head stays level. Each step has its own sound,
  heavier the closer it is.
- **From a high perch** it jumps down first, and climbs back up at the end.
- **No waiting.** The window opens twelve seconds early. It draws the biggest Busu Busu a few
  times where nobody can see, and settles on a sharpness this machine can keep up with.
- **With reduced motion** it fades in where it would have ended up.
- If any of this fails, the small Busu Busu asks from where it sits.

### Getting bigger

Busu Busu changes size often, and always for a reason:

| When | What happens |
|---|---|
| Time is up | It walks up to you and stays until you answer |
| A session is finished | It shoots up, arms in the air |
| It eats a note | Rounder with each one, then back to normal by itself |
| You stroke it for a while | It fluffs up |
| You hold its belly | It fills like a balloon and floats. Let go and it flies about |
| You click its head twice | It walks up until its face fills the window |

It also comes to the glass by itself every few minutes when nobody is using the
pointer. It says nothing then, because of rule 7. A heavy Busu Busu shakes the floor, and
a big sneeze moves the number, the notes and the pom-poms.

## 6. Look

A photo studio, painted one colour at a time. Everything in the room is that colour
except Busu Busu and its pom-poms, so the creature is always what you see first.

- **Words** stand in the room, in the darkest shade of the paint (at night, the
  lightest). Solid things are that shade with the words cut out of it.
- **No panels.** Notes, the week and settings are the same room: Busu Busu hops aside, the
  camera moves, and the words take its place.
- **Type:** Gabarito for everything, including the woolly numerals. It ships with the
  app. Nothing is fetched while it runs.
- **Shape:** things you press are pills, things Busu Busu says are bubbles.
- **Colour** lives in `src/busu3d/moods.ts` (the room) and `src/styles/tokens.css`
  (the words). Text keeps at least 4.5:1 against the paint behind it.

## 7. Motion and cost

Motion moves the words, Three.js moves the room, and neither touches the other.

- Every movement has to say something: a mood, an answer, a change of place.
- Reduced motion keeps the face and removes hops, sway and travel.
- The room draws at full rate while something is happening and at 24 frames a second
  when it is not, or 12 when another app is in front, and
  slower still while Busu Busu is walking over. On the desktop Busu Busu idles at 20. Nothing is drawn when a window is
  hidden or the screen has gone dark for a break.
- When a machine cannot keep up, the picture gets softer before it gets slower.
- Anything that must happen on time, such as the bell, uses a timer. Animation
  frames stop when a screen sleeps.

## 8. Sound

All synthesised, with no audio files. `src/lib/sound.ts` is Busu Busu's voice, its feet and
wool landing on the floor. `src/lib/soundscape.ts` is the break: a shore, warm chords,
a small kalimba and a room for them to ring in, all in one key. Every wave is its own
event, so nothing loops. Each part of a break has its own mix:

| Part | What you hear |
|---|---|
| Choosing | Shore, slow chords, a plucked note now and then |
| Breathe | The water rises as you breathe in and drains as you breathe out. Two soft notes mark each turn, so it works with your eyes shut |
| Rest your eyes | Far-off water and one deep chord |
| Get up and move | A light, steady tune |
| Let it go, and afterwards | Shore and chords, brighter |

A bowl calls you back after resting your eyes or moving. It is the only sound that asks
for attention. Everything fades before the window closes. The shore can also be turned
up from silence while you work, in Settings.

## 9. What is saved

| File | Holds |
|---|---|
| `settings.json` | Settings |
| `stats.json` | Daily totals, breaks, firsts |
| `journal.json` | Sessions and how you said you felt, notes, the current task |
| `perch.json` | Where Busu Busu sits, and whether it is hidden |

Files are written beside the old one and swapped in. One that cannot be read is set
aside as `.unreadable`, never overwritten. Settings, stats and sessions from earlier
versions still load.

## 10. Next

1. Stay home during Do Not Disturb, full-screen apps and presentations
2. Signing and updates
3. Windows and Linux
