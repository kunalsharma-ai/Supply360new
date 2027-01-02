"""The music of the film, made from sine waves and noise, so nobody else holds rights to it: sound.py out.wav seconds"""
import sys, wave
import numpy as np

out, secs = sys.argv[1], float(sys.argv[2])
R = 44100
n = int(secs * R)
mix = np.zeros((n, 2))
rng = np.random.default_rng(360)
BEAT = 0.625  # 96 beats a minute: two bars are 5 seconds, as long as a scene
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def add(at, sig, pan=0.0, vol=1.0):
    i = int(at * R)
    if i >= n:
        return
    sig = sig[: n - i] * vol
    mix[i : i + len(sig), 0] += sig * np.sqrt((1 - pan) / 2)
    mix[i : i + len(sig), 1] += sig * np.sqrt((1 + pan) / 2)


def tone(m, d, a=0.01, r=0.3, parts=(1, 0.4, 0.15), detune=0.0):
    t = np.arange(int(d * R)) / R
    s = sum(p * np.sin(2 * np.pi * hz(m) * (k + 1) * t * (1 + detune)) for k, p in enumerate(parts))
    return s * np.minimum(1, t / a) * np.minimum(1, (d - t) / r).clip(0)


def kick():
    t = np.arange(int(0.35 * R)) / R
    return np.sin(2 * np.pi * (48 * t + 28 * (1 - np.exp(-t * 26)) / 6)) * np.exp(-t * 9)


def noise(d, fall):
    t = np.arange(int(d * R)) / R
    s = rng.standard_normal(len(t))
    return (s - np.convolve(s, np.ones(9) / 9, 'same')) * np.exp(-t * fall)


def whoosh(d=1.0):
    t = np.arange(int(d * R)) / R
    s = np.convolve(rng.standard_normal(len(t)), np.ones(40) / 40, 'same')
    return s * np.sin(np.pi * t / d) ** 2 * 3


# D minor while it is hard, then F major and its friends once the product is there.
CH = [[50, 57, 62, 65], [46, 53, 58, 62, 65], [43, 50, 58, 62], [41, 53, 57, 60, 65]]
GOOD = [[41, 53, 57, 60, 64], [48, 55, 60, 64], [50, 57, 62, 65], [46, 53, 58, 62, 65]]
cuts = [0, 5, 10, 15, 21, 26, 31, 36, 41, 46, 51, 58]
for k, c in enumerate(cuts[:-1]):
    chord = CH[k] if k < 3 else GOOD[(k - 3) % 4]
    d = cuts[k + 1] - c
    for j, m in enumerate(chord):
        for det, pan in ((0.0016, -0.6), (-0.0016, 0.6)):
            add(c, tone(m, d + 0.8, 0.7 if k else 2.0, 1.0, (1, 0.35, 0.12, 0.05), det), pan, 0.05)
    if k:
        add(c - 0.35, whoosh(1.1), (-1) ** k * 0.3, 0.22)
        add(c + 0.05, kick(), 0, 0.7)
    if k >= 3:
        steps = int(d / (BEAT / 2))
        for s in range(steps):
            m = chord[1:][[0, 2, 1, 3, 2, 1][s % 6] % (len(chord) - 1)] + 12
            add(c + s * BEAT / 2, tone(m, 0.5, 0.004, 0.45, (1, 0.5, 0.25, 0.1)), 0.5 if s % 2 else -0.5, 0.055)
    if 4 <= k <= 8 or k == 10:
        for s in range(int(d / BEAT)):
            add(c + s * BEAT, kick(), 0, 0.42)
            add(c + s * BEAT + BEAT / 2, noise(0.09, 60), 0.2, 0.05)
            add(c + s * BEAT, tone(chord[0], BEAT * 0.9, 0.01, 0.2, (1, 0.5, 0.2)), 0, 0.11)
            if s % 2:
                add(c + s * BEAT, noise(0.2, 22), -0.1, 0.07)
# The dot that falls, the logo, the press of Launch, the end.
add(0.75, tone(86, 2.2, 0.002, 2.0, (1, 0.3)), 0, 0.2)
for a in (1.0, 1.7):
    add(a, tone(81, 1.8, 0.002, 1.6, (1, 0.2)), 0, 0.09)
for at in (16.0, 53.4):
    for j, m in enumerate((65, 69, 72, 77, 81, 84)):
        add(at + j * 0.08, tone(m, 2.6, 0.003, 2.4, (1, 0.4, 0.2)), (j - 2.5) / 4, 0.1)
add(34.5, tone(89, 0.9, 0.002, 0.8, (1, 0.3)), 0, 0.16)
# A little room, then even loudness and a soft end.
for lag, g in ((0.113, 0.28), (0.197, 0.2), (0.331, 0.13)):
    i = int(lag * R)
    mix[i:] += mix[:-i][:, ::-1] * g
mix *= np.minimum(1, np.arange(n)[:, None] / (0.3 * R)) * np.minimum(1, (n - np.arange(n)[:, None]) / (2.2 * R))
mix = np.tanh(mix / np.abs(mix).max() * 1.6) * 0.82
with wave.open(out, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(R)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
