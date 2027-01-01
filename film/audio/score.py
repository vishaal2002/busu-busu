"""
The sound of the film: an original score in E major (the key of the app's own breaks), Busu Busu's own
voice and feet on the frames where they happen, and the narration, mastered to -14 LUFS.

Uses the explainer-video engine for reading, Foley, ducking and writing.
    EXPLAINER_ROOT=... python score.py 16x9 out.wav
"""
import json
import os
import re
import subprocess
import sys

import numpy as np
from scipy import signal

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.environ["EXPLAINER_ROOT"], "core", "audio"))
from mix_master import compute_ducking_envelope, read_wav_stereo  # noqa: E402
from synth_audio import SR, stereo_pan, synth_sfx, write_wav_stereo  # noqa: E402

SHAPE, OUT = sys.argv[1], sys.argv[2]
STEMS = os.path.join(HERE, "stems")
DUR = 59.0
N = int(DUR * SR)
BEAT = 0.7
rng = np.random.default_rng(5)
events = json.load(open(os.path.join(STEMS, f"events-{SHAPE}.json")))

music = np.zeros((N, 2))
music_room = np.zeros((N, 2))
foley = np.zeros((N, 2))
foley_room = np.zeros((N, 2))


def hz(semitones):
    """Semitones above E2, as in src/lib/soundscape.ts."""
    return 82.41 * 2 ** (semitones / 12)


def put(bus, at, clip, gain=1.0):
    i = int(round(at * SR))
    if i < 0:
        clip, i = clip[-i:], 0
    n = min(len(clip), N - i)
    if n > 0:
        bus[i:i + n] += clip[:n] * gain


def time(seconds):
    return np.arange(int(seconds * SR)) / SR


def low(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff / (SR / 2), output="sos"), x, axis=0)


def high(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff / (SR / 2), "high", output="sos"), x, axis=0)


# ─── Instruments ────────────────────────────────────────────────────────

def kalimba(at, note, gain=0.1, pan=0.0, send=0.5, bend=0.0):
    """The app's thumb piano."""
    t = time(1.7)
    f = hz(note) * 2 ** (-bend * t / 12)
    phase = 2 * np.pi * np.cumsum(f) / SR
    x = sum(share * np.sin(phase * ratio) * np.exp(-t * 5.5 / decay) for ratio, share, decay in ((1, 1, 1.5), (2, 0.16, 0.7), (5.42, 0.1, 0.1)))
    x *= np.minimum(t / 0.004, 1)
    clip = stereo_pan(x * gain, pan)
    put(music, at, clip)
    put(music_room, at, clip, send)


def piano(at, note, gain=0.12, pan=0.0, long=3.2, send=0.6):
    """Felt on the hammers."""
    t = time(long)
    f = hz(note)
    x = np.zeros_like(t)
    for k in range(1, 9):
        x += np.sin(2 * np.pi * f * k * np.sqrt(1 + 0.0004 * k * k) * t + k) * np.exp(-t * (1.1 + 0.55 * k)) / k ** 1.9
    x *= np.minimum(t / 0.007, 1) * np.minimum((long - t) / 0.2, 1)
    thud = low(rng.standard_normal(len(t)) * np.exp(-t * 60), 500) * 0.25
    clip = stereo_pan((x + thud) * gain, pan)
    put(music, at, clip)
    put(music_room, at, clip, send)


def strings(at, notes, long, gain=0.1, rise=0.5, fall=0.8, bright=1500, send=0.5, swell=0.0):
    t = time(long + fall)
    env = np.clip(t / rise, 0, 1) ** 1.3 * np.clip((long + fall - t) / fall, 0, 1) ** 1.2
    env *= 1 + swell * np.clip(t / long, 0, 1) ** 2
    out = np.zeros((len(t), 2))
    for i, n in enumerate(notes):
        for side in (0, 1):
            for d in (-7, 2, 8):
                f = hz(n) * 2 ** ((d + (1.5 if side else -1.5)) / 1200)
                wob = 0.0016 * np.sin(2 * np.pi * (4.6 + 0.3 * i) * t + i + side) * np.clip(t - 0.4, 0, 1)
                ph = np.cumsum(f * (1 + wob)) / SR + rng.random()
                out[:, side] += 2 * (ph % 1) - 1
    out = low(out / (3 * len(notes)), bright) * env[:, None] * gain
    put(music, at, out)
    put(music_room, at, out, send)


def pad(at, notes, long, gain=0.1, rise=1.0, fall=1.6, warmth=800, send=0.55):
    t = time(long + fall)
    env = np.sin(np.clip(t / rise, 0, 1) * np.pi / 2) ** 2 * np.sin(np.clip((long + fall - t) / fall, 0, 1) * np.pi / 2) ** 2
    out = np.zeros((len(t), 2))
    for i, n in enumerate(notes):
        for side, d in ((0, -5), (1, 4)):
            out[:, side] += signal.sawtooth(2 * np.pi * hz(n) * 2 ** (d / 1200) * t + i, 0.5)
    out = low(out / len(notes), warmth) * env[:, None] * gain
    put(music, at, out)
    put(music_room, at, out, send)


def bass(at, note, long=0.6, gain=0.24, bend=0.0):
    t = time(long + 0.15)
    f = hz(note - 12) * 2 ** (-bend * t / 12)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.tanh((np.sin(ph) + 0.35 * np.sin(2 * ph) * np.exp(-t * 6)) * 1.3) * np.minimum(t / 0.008, 1) * np.clip((long + 0.15 - t) / 0.15, 0, 1) * np.exp(-t * 1.5)
    put(music, at, stereo_pan(x * gain, 0))


def kick(at, gain=0.5):
    t = time(0.4)
    x = np.sin(2 * np.pi * np.cumsum(46 + 95 * np.exp(-t * 32)) / SR) * np.exp(-t * 9)
    put(music, at, stereo_pan(np.tanh(x * 1.4) * gain, 0))


def snap(at, gain=0.16):
    """Fingers, more than hands."""
    t = time(0.25)
    x = sum(np.where(t >= d, rng.standard_normal(len(t)) * np.exp(-np.maximum(t - d, 0) * 70), 0) for d in (0, 0.011, 0.019))
    x = signal.sosfilt(signal.butter(2, [1100 / (SR / 2), 4200 / (SR / 2)], "band", output="sos"), x)
    clip = stereo_pan(x * gain, 0.12)
    put(music, at, clip)
    put(music_room, at, clip, 0.35)


def shaker(at, gain=0.05, pan=0.3):
    t = time(0.09)
    x = high(rng.standard_normal(len(t)) * np.sin(np.pi * np.clip(t / 0.09, 0, 1)) ** 2, 5200)
    put(music, at, stereo_pan(x * gain, pan))


def pizz(at, note, gain=0.17, pan=0.0):
    t = time(0.5)
    f = hz(note)
    x = sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (11 + 5 * k)) / k for k in range(1, 6)) * np.minimum(t / 0.003, 1)
    clip = stereo_pan(x * gain, pan)
    put(music, at, clip)
    put(music_room, at, clip, 0.4)


def boom(at, gain=0.7, long=1.6, f0=36):
    t = time(long)
    x = np.sin(2 * np.pi * np.cumsum(f0 + 70 * np.exp(-t * 14)) / SR) * np.exp(-t * 3.0)
    x = np.tanh(x * 1.6) + low(rng.standard_normal(len(t)) * np.exp(-t * 22), 900) * 0.7
    clip = stereo_pan(x * gain, 0)
    put(music, at, clip)
    put(music_room, at, clip, 0.3)


def air(at, long, lo, hi, gain=0.1, peak=0.5, bus=None):
    """Wind that opens and shuts: a breath, or a rush towards something."""
    t = np.linspace(0, 1, int(long * SR))
    x = np.stack([rng.standard_normal(len(t)), rng.standard_normal(len(t))], -1)
    x = low(high(x, lo), hi)
    env = np.where(t < peak, (t / peak) ** 2, ((1 - t) / (1 - peak)) ** 1.5)
    put(foley if bus is None else bus, at, x * env[:, None] * gain)
    put(foley_room, at, x * env[:, None] * gain * 0.4)


def shimmer(at, gain=0.03, notes=(48, 52, 55, 60, 64, 67), step=0.045):
    for i, n in enumerate(notes):
        t = time(1.6)
        clip = stereo_pan(np.sin(2 * np.pi * hz(n) * t) * np.exp(-t * 3.6) * np.minimum(t / 0.004, 1) * gain, np.sin(i * 2.1) * 0.7)
        put(music, at + i * step, clip)
        put(music_room, at + i * step, clip, 1.2)


# ─── Busu Busu, from its own code ───────────────────────────────────────

def stem(name):
    return np.fromfile(os.path.join(STEMS, f"{name}.f32"), dtype=np.float32).reshape(-1, 2).astype(np.float64)


CACHE = {}


def own(name, at, gain=1.0, send=0.25):
    if name not in CACHE:
        x = stem(name)
        CACHE[name] = x / max(np.abs(x).max(), 1e-6)
    put(foley, at, CACHE[name], gain)
    put(foley_room, at, CACHE[name], gain * send)


# ─── The film, from the top ─────────────────────────────────────────────

E, A, CSM, B, FSM = (0, 12, 16, 19, 26), (5, 12, 17, 21, 28), (9, 16, 21, 24, 28), (7, 14, 19, 23, 30), (2, 9, 14, 17, 21)
MOTIF = (28, 31, 36)  # How are you?

# Something breathing in the dark.
pad(0, (0, 7, 12), 3.9, 0.20, rise=0.9, fall=1.1, warmth=260)
air(0.05, 1.5, 180, 900, 0.16, 0.45)
own("purr", 0.1, 0.16, 0.1)
air(2.55, 1.9, 180, 800, 0.10, 0.4)
boom(1.5, 0.42, 1.8)
shimmer(1.56, 0.032, (36, 43, 48, 55))
for i, n in enumerate((24, 31, 28)):
    kalimba(2.95 + i * 0.35, n, 0.05, (i - 1) * 0.3, 0.9)
strings(2.6, (12, 19, 26), 1.6, 0.05, 0.9, 0.5, 900)

# The laptop. Work goes on.
t = time(4.2)
hum = (np.sin(2 * np.pi * 120 * t) * 0.5 + np.sin(2 * np.pi * 240 * t) * 0.18 + low(rng.standard_normal(len(t)), 700) * 0.5) * np.clip(t / 0.3, 0, 1) * np.clip((4.2 - t) / 0.4, 0, 1)
put(foley, 4.6, stereo_pan(hum, 0), 0.022)
put(foley, 4.6, synth_sfx("click"), 0.18)
pad(4.6, (9, 16), 3.8, 0.09, rise=0.8, fall=0.8, warmth=340)
for at, n in ((5.3, 21), (6.35, 28), (7.4, 24), (8.1, 23)):
    piano(at, n, 0.085, 0.1, 2.6, 0.9)
at, k = 4.72, 0
while at < 8.52:
    put(foley, at, synth_sfx("keystroke", seed=300 + k, pan=-0.25 + 0.5 * ((k * 0.618) % 1)), 0.30 * (0.7 + 0.5 * ((k * 0.37) % 1)))
    at += 0.085 + 0.06 * ((k * 0.73) % 1) + (0.16 if k % 7 == 6 else 0)
    k += 1

# Who is that?
pizz(8.72, 12, 0.15, 0.2)
pizz(8.9, 19, 0.13, 0.2)
pizz(9.18, 23, 0.09, 0.35)
pizz(9.63, 23, 0.09, -0.35)
for i, n in enumerate((12, 16, 19, 24)):
    pizz(10.02 + i * 0.085, n, 0.17, (i - 1.5) * 0.25)
pizz(11.0, 24, 0.05)
own("boop", 10.72, 0.10)
pad(10.2, (12, 19, 23), 1.7, 0.05, rise=0.6, fall=0.25, warmth=700)
pizz(11.97, 7, 0.13, -0.1)
pizz(12.12, 11, 0.13, 0.1)
air(12.0, 0.56, 300, 5000, 0.14, 0.95)
put(foley, 12.525, synth_sfx("stamp", seed=4), 0.95)
put(foley, 12.525, synth_sfx("shutter", seed=8), 0.4)
put(foley_room, 12.525, synth_sfx("stamp", seed=4), 0.5)
air(12.72, 0.3, 500, 9000, 0.10, 0.97)

# Lights.
C = 13.0
boom(C, 0.85, 1.9, 41)
air(C, 1.6, 900, 12000, 0.17, 0.02)
shimmer(C + 0.02, 0.05)
for i, (chord, root) in enumerate(((E, 0), (A, 5), (B, 7))):
    at = C + i * 2 * BEAT
    strings(at, [n + 12 for n in chord[1:]], 2 * BEAT - 0.1, 0.24, 0.05 if i == 0 else 0.15, 0.4, 3000, swell=0.25)
    pad(at, chord, 2 * BEAT, 0.16, rise=0.05, fall=0.4, warmth=1500)
    bass(at, root, 0.62, 0.34)
    bass(at + BEAT, root, 0.5, 0.28)
    bass(at + 1.5 * BEAT, root + 7, 0.25, 0.2)
    notes = [n + 12 for n in chord[1:]] + [chord[1] + 24]
    for s in range(8):
        kalimba(at + s * BEAT / 4, notes[(s * 3) % 5] + (12 if s in (3, 6) else 0), 0.085, np.sin(s * 1.9) * 0.5, 0.4)
for b in range(6):
    kick(C + b * BEAT, 0.5)
    if b % 2:
        snap(C + b * BEAT, 0.3)
    for s in range(4):
        shaker(C + (b + s / 4) * BEAT, 0.05 + 0.035 * (s % 2))
for at, n in ((13.98, 28), (14.19, 31), (14.4, 36), (14.68, 40)):
    piano(at, n + 12, 0.10, 0, 2.2, 0.7)

# A whole day. The band gets as tired as Busu Busu does.
D = C + 6 * BEAT
chords = ((E, 0), (CSM, 9), (A, 5), (FSM, 2), (A, 5), (E, 0))
riff = (24, 31, 28, 36, 31, 28, 33, 31)
at, s = D, 0
while at < 24.35:
    done = (at - D) / 7.7
    tired = np.clip((done - 0.38) / 0.62, 0, 1)
    step = BEAT / 4 * (1 + 1.9 * tired ** 2)
    chord, root = chords[min(int(done * 6), 5)]
    fresh = 1 - tired
    if s % 2 == 0 or fresh > 0.55:
        near = min(chord[1:], key=lambda c: abs(c + 12 - riff[s % 8])) + 12
        kalimba(at, near, 0.075 * (0.45 + 0.55 * fresh), np.sin(s * 1.7) * 0.5, 0.45 + 0.5 * tired, bend=1.6 * tired ** 2)
    if s % 4 == 0:
        bass(at, root, 0.5, 0.26 * (0.35 + 0.65 * fresh), bend=1.5 * tired ** 2)
        if fresh > 0.3:
            kick(at, 0.34 * fresh)
    if s % 8 == 4 and fresh > 0.4:
        snap(at, 0.2 * fresh)
    if fresh > 0.45:
        shaker(at, 0.045 * fresh)
    at += step
    s += 1
for i, (chord, _) in enumerate(chords):
    done = i / 6
    pad(D + i * 7.7 / 6, chord, 7.7 / 6, 0.12 * (1 - 0.45 * done), rise=0.35, fall=0.6, warmth=1150 - 800 * done)
pad(23.3, (0, 7), 1.0, 0.1, rise=0.5, fall=1.1, warmth=200)

# The desktop, and one unfinished evening.
pad(24.9, (9, 16, 21), 2.2, 0.07, rise=0.8, fall=0.5, warmth=420)
pad(25.0, (9,), 2.1, 0.05, rise=0.5, fall=0.4, warmth=300)

# It stops. So does everything else. Then, feet.
steps = [e["t"] for e in events if e["kind"] == "step" and 27 < e["t"] < 34]
here = next(e["t"] for e in events if e["kind"] == "here")
for i, n in enumerate((19, 24)):
    pizz(27.97 + i * 0.09, n, 0.16)
for i, at in enumerate(steps):
    k = (i + 1) / len(steps)
    own(f"step{i % 4}", at, 0.16 + 0.42 * k ** 1.5)
    tt = time(0.28)
    thump = np.sin(2 * np.pi * np.cumsum(62 + 50 * np.exp(-tt * 40)) / SR) * np.exp(-tt * 17)
    put(foley, at, stereo_pan(thump * (0.05 + 0.5 * k ** 2), 0.5 * (1 - k)))
    pizz(at, (0, 7, 5, 7, 9, 7, 11, 12, 7, 12, 9, 11, 7, 12)[i % 14], 0.06 + 0.09 * k, 0.5 * (1 - k))
strings(here, (12, 19, 28), 33.9 - here, 0.10, 0.5, 0.25, 1100)
pad(here, E, 33.9 - here, 0.13, rise=0.35, fall=0.3, warmth=900)
bass(here, 0, 0.9, 0.24)
for i, n in enumerate(MOTIF):
    piano(here + 0.3 + i * 0.28, n, 0.15, 0, 2.6, 0.7)
for i in range(4):
    kalimba(here + 1.27 + i * 0.13, (24, 28, 31, 35)[i], 0.065, (i - 1.5) * 0.25)
air(33.6, 0.42, 500, 7000, 0.09, 0.96)

# Wound up: in, and out.
W = 34.0
waves = stem("waves")
waves /= np.abs(waves).max()
t = time(2.9)
breath = np.where(t < 1.45, np.clip(t / 1.45, 0, 1) ** 1.4, np.clip((2.9 - t) / 1.45, 0, 1) ** 1.2)
put(foley, W, waves[8 * SR:8 * SR + len(t)] * breath[:, None], 0.34)
air(W, 2.8, 400, 5200, 0.085, 0.52)
strings(W, (12, 19, 24, 28), 1.35, 0.20, 1.1, 0.35, 1900)
strings(W + 1.42, (5, 17, 21, 28), 1.1, 0.17, 0.25, 0.8, 1300)
bass(W, 0, 1.1, 0.26)
bass(W + 2 * BEAT, 5, 1.0, 0.24)
kick(W, 0.4)
for s, n in enumerate((24, 28, 31, 36, 33, 31, 28, 24)):
    kalimba(W + s * BEAT / 2, n, 0.07, np.sin(s) * 0.5, 0.7)

# Worn out: lights.
at = W + 4 * BEAT
pad(at, CSM, 1.1, 0.17, rise=0.06, fall=0.25, warmth=1100)
bass(at, 9, 0.9, 0.26)
kick(at, 0.4)
for s, n in enumerate((28, 24, 21)):
    kalimba(at + s * BEAT / 2, n, 0.075, 0.3 - s * 0.3, 0.6)
put(foley, 37.98, synth_sfx("click", seed=3), 0.5)
boom(38.0, 0.34, 1.4, 34)
bell = stem("bell")
bell /= np.abs(bell).max()
t = np.arange(len(bell)) / SR
put(foley, 38.05, bell * np.clip((1.75 - t) / 0.5, 0, 1)[:, None], 0.42)
pad(38.0, (0, 7, 12), 1.35, 0.15, rise=0.3, fall=0.3, warmth=240)

# Stiff: up.
at = W + 8 * BEAT
for b in range(4):
    root = (0, 0, 5, 7)[b]
    kick(at + b * BEAT, 0.55)
    bass(at + b * BEAT, root, 0.24, 0.34)
    bass(at + (b + 0.5) * BEAT, root + 12, 0.14, 0.2)
    bass(at + (b + 0.75) * BEAT, root + 7, 0.14, 0.22)
    snap(at + (b + 0.5) * BEAT, 0.28)
    for s in range(4):
        shaker(at + (b + s / 4) * BEAT, 0.07 + 0.04 * (s == 2))
    strings(at + (b + 0.5) * BEAT, [n + 12 for n in ((E, E, A, B)[b])[1:]], 0.12, 0.24, 0.01, 0.12, 3400, 0.3)
for s, n in enumerate((24, 28, 31, None, 36, 31, None, 28, 26, 31, 33, None, 38, 36, 33, 31)):
    if n is not None:
        kalimba(at + s * BEAT / 4, n + 12, 0.10, np.sin(s * 1.3) * 0.5, 0.35)
        pizz(at + s * BEAT / 4, n, 0.08, -0.2)

# What is on your mind. Then it is not.
at = W + 12 * BEAT
pad(at, (9, 16, 21, 24), 1.9, 0.14, rise=0.25, fall=0.3, warmth=620)
strings(at + 0.35, (21, 28, 35), 1.9, 0.07, 0.8, 0.08, 1500, swell=1.2)
piano(at + 0.35, 28, 0.10, -0.2, 1.8, 0.9)
piano(at + 1.05, 27, 0.09, -0.2, 1.6, 0.9)
eaten = next(e["t"] for e in events if e["kind"] == "eaten")
tada = eaten + 1.72
for i, n in enumerate((12, 19, 24, 28)):
    piano(tada + i * 0.06, n, 0.13, (i - 1.5) * 0.2, 2.0, 0.7)
kalimba(tada + 0.28, 36, 0.10, 0.2, 0.9)
kalimba(tada + 0.42, 40, 0.10, -0.2, 0.9)
pad(tada, E, 0.7, 0.12, rise=0.1, fall=0.5, warmth=900)

# Most of your day. Some of it back.
G = W + 19 * BEAT
for i, (chord, root, line) in enumerate(((CSM, 9, (28, 31, 33)), (A, 5, (33, 31, 28)), (E, 0, (31, 36, 35)), (B, 7, (38, 35, 31)))):
    at = G + i * 2 * BEAT
    k = i / 3
    strings(at, [n + (12 if i > 1 else 0) for n in chord[1:]], 2 * BEAT, 0.08 + 0.17 * k, 0.35, 0.5, 900 + 2100 * k, swell=0.3)
    pad(at, chord, 2 * BEAT, 0.09 + 0.05 * k, rise=0.3, fall=0.5, warmth=500 + 700 * k)
    bass(at, root, 1.2, 0.14 + 0.12 * k)
    for j, n in enumerate(line):
        piano(at + j * BEAT * 0.66, n, 0.11 + 0.03 * k, (j - 1) * 0.2, 2.6, 0.7)
    if i > 1:
        for s in range(8):
            kalimba(at + s * BEAT / 4, [n + 12 for n in chord[1:]][(s * 3) % 4], 0.045 + 0.02 * (i - 2), np.sin(s * 2) * 0.6, 0.6)
t = time(5.6)
put(foley, G, waves[3 * SR:3 * SR + len(t)] * (np.sin(np.pi * np.clip(t / 5.6, 0, 1)) ** 1.2)[:, None], 0.12)
air(G + 4.2, 1.45, 700, 10000, 0.10, 0.97)

# Go on.
H = W + 27 * BEAT
boom(H, 0.5, 1.6, 41)
shimmer(H + 0.02, 0.045)
for i, (chord, root) in enumerate(((E, 0), (A, 5), (E, 0))):
    at = H + i * 2 * BEAT
    long = 2 * BEAT - 0.06
    strings(at, [n + 12 for n in chord[1:]], long, 0.19, 0.06 if i == 0 else 0.2, 0.3, 2600)
    pad(at, chord, long, 0.14, rise=0.06, fall=0.3, warmth=1300)
    for b in range(2):
        kick(at + b * BEAT, 0.42)
        bass(at + b * BEAT, root, 0.5, 0.28)
        for s in range(4):
            shaker(at + (b + s / 4) * BEAT, 0.045 + 0.03 * (s % 2))
    snap(at + BEAT, 0.24)
    for s in range(8):
        kalimba(at + s * BEAT / 4, ([n + 12 for n in chord[1:]] + [chord[1] + 24])[(s * 3) % 5], 0.07, np.sin(s * 1.9) * 0.5, 0.45)
for i, n in enumerate(MOTIF):
    piano(H + 0.62 + i * 0.28, n + 12, 0.12, 0, 2.2, 0.7)
# A breath in, and the whole band holds it.
air(56.35, 0.7, 500, 4200, 0.13, 0.94)
for i, n in enumerate((31, 28)):
    kalimba(57.95 + i * 0.16, n, 0.09, 0.2 - i * 0.4, 0.9)
for i, n in enumerate((0, 12, 19, 24, 28, 36)):
    piano(58.27, n, 0.11, (i - 2.5) * 0.15, 0.73, 0.9)
kalimba(58.27, 36, 0.10, 0, 0.9)

# ─── Everything that really happened ────────────────────────────────────
LOUD = {"greet": 0.30, "yawn": 0.34, "hum": 0.16, "hop": 0.26, "clap": 0.2, "tada": 0.3, "munch": 0.52, "blast": 0.72, "boop": 0.2}
last = -1.0
for i, e in enumerate(events):
    kind, at, value = e["kind"], e["t"], e.get("value")
    if kind == "cue" and value in LOUD:
        # Somebody is talking over both yawns.
        own(value, at, LOUD[value] * (0.5 if value == "yawn" else 1))
    elif kind == "knock" and at - last > 0.045 and value > 0.5:
        own(f"knock{i % 4}", at, min(0.05 + value * 0.035, 0.24))
        last = at
    elif kind == "rustle":
        own("rustle", at, 0.3)
    elif kind == "film":
        if value == "key":
            put(foley, at, synth_sfx("keystroke", seed=700 + i, pan=-0.2), 0.5)
        elif value == "tick":
            put(foley, at, synth_sfx("pop", seed=i), 0.10)
            own("knock1", at, 0.10)
        elif value == "wool":
            for j in range(7):
                own(f"knock{j % 4}", at + 0.03 + j * 0.05, 0.13)
        elif value == "sign":
            for j in range(8):
                own(f"knock{j % 4}", at + j * 0.055, 0.16)
        elif value == "ask":
            put(foley, at, synth_sfx("pop", seed=2), 0.55)
own("tada", 13.06, 0.3)
own("giggle", 41.35, 0.16)
blast = next(e["t"] for e in events if e["kind"] == "cue" and e["value"] == "blast")
boom(blast, 0.45, 0.9, 50)
for j in range(9):
    own(f"knock{j % 4}", blast + 0.12 + j * 0.06, 0.13)


# ─── The mix ────────────────────────────────────────────────────────────
def room(bus, seconds, damp, pre):
    n = int(seconds * SR)
    t = np.arange(n) / n
    ir = np.stack([np.random.default_rng(s).standard_normal(n) for s in (1, 2)], -1) * np.exp(-5.6 * t)[:, None]
    ir = high(low(ir, damp, 1), 160, 1)
    ir[: int(pre * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    return signal.fftconvolve(bus, ir, axes=0)[: len(bus)]


def gate(points):
    """The level over time, from (second, level) pairs."""
    return np.interp(np.arange(N) / SR, [p[0] for p in points], [p[1] for p in points])[:, None]


# Nothing rings on after the lid is shut, while nobody types, or through the sneeze.
quiet = gate([(0, 1), (12.52, 1), (12.56, 0.12), (12.97, 0.0), (13.0, 1), (13.85, 1), (14.0, 0.62), (15.2, 0.62), (15.6, 1), (27.15, 1), (27.3, 0.25), (27.9, 0.25), (27.95, 1), (44.68, 1), (44.72, 0.2), (46.3, 0.2), (46.36, 1), (57.02, 1), (57.05, 0.12), (57.9, 0.12), (57.95, 1), (59, 1)])
score = (music + room(music_room, 2.6, 5200, 0.012) * 0.55) * quiet
sounds = foley + room(foley_room, 1.5, 4200, 0.008) * 0.4
voice_raw = read_wav_stereo(os.path.join(STEMS, "voice.wav"))[:N]
voice = np.zeros((N, 2))
voice[: len(voice_raw)] = voice_raw
# A little closer, a little clearer.
voice = high(voice, 75)
voice = voice + high(voice, 3500, 1) * 0.16 + (low(voice, 210) - low(voice, 90)) * 0.18
voice *= 0.2 / np.sqrt((voice[np.abs(voice).max(1) > 0.02] ** 2).mean())
duck = compute_ducking_envelope(voice, N, duck_db=-7.0)[:, None]
soft = compute_ducking_envelope(voice, N, duck_db=-3.5)[:, None]
mix = score * 1.05 * duck + sounds * soft + voice * 0.92 + room(voice * 0.05, 0.9, 5000, 0.01)
mix = high(mix, 28)
fade = np.ones(N)
fade[: int(0.02 * SR)] = np.linspace(0, 1, int(0.02 * SR))
fade[-int(0.35 * SR):] = np.linspace(1, 0, int(0.35 * SR)) ** 1.4
mix *= fade[:, None]

# Hold the peaks by looking a little ahead, so the loudness is real and nothing crackles.
for _ in range(3):
    path = OUT + ".pre.wav"
    write_wav_stereo(path, mix * (0.9 / np.abs(mix).max()))
    k = 0.9 / np.abs(mix).max()
    seen = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    loud = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", seen)[-1])
    mix = mix * k * 10 ** ((-14 - loud) / 20)
    ceiling = 10 ** (-2.0 / 20)
    need = np.minimum(1, ceiling / np.maximum(np.abs(mix).max(1), 1e-9))
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    need = uniform_filter1d(minimum_filter1d(need, int(0.012 * SR)), int(0.012 * SR))
    mix *= need[:, None]
os.remove(OUT + ".pre.wav")
write_wav_stereo(OUT, mix)
for name, bus in (("score", score * duck), ("sounds", sounds * soft), ("voice", voice)):
    print(name, "rms by 2 s:", " ".join(f"{20 * np.log10(np.sqrt((bus[i:i + 2 * SR] ** 2).mean()) + 1e-6):.0f}" for i in range(0, N, 2 * SR)))
