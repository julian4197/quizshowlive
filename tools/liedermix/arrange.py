# Band-Begleitung als MIDI und WAV (FluidSynth): Klavier, Streicher, Bass, Schlagzeug, Glockenspiel spielt leise die Melodie mit.
# Aufruf: arrange.py MELODIE AKKORDE takt bpm transpose out.wav [loops]
import sys, re, subprocess, mido
mel, chords, meter, bpm, tr, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
loops = int(sys.argv[7]) if len(sys.argv) > 7 else 1
NOTE = {'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(n):
    m = re.match(r'([A-G])([#b]?)(-?\d)', n); return 12*(int(m[3])+1) + NOTE[m[1]] + (1 if m[2]=='#' else -1 if m[2]=='b' else 0)
CH = {'C':(0,'maj'),'D':(2,'maj'),'E':(4,'maj'),'F':(5,'maj'),'G':(7,'maj'),'A':(9,'maj'),'Am':(9,'min'),'Dm':(2,'min'),'Em':(4,'min'),'G7':(7,'7'),'D7':(2,'7'),'E7':(4,'7'),'C7':(0,'7')}
IV = {'maj':[0,4,7],'min':[0,3,7],'7':[0,4,7,10]}
TPB = 480; ev = []  # (tick, msg)
def note(ch, n, t0, dur, vel):
    ev.append((int(t0*TPB), mido.Message('note_on', channel=ch, note=n, velocity=vel)))
    ev.append((int((t0+dur)*TPB)-1, mido.Message('note_off', channel=ch, note=n, velocity=0)))
mseq = [(t.split(':')[0], float(t.split(':')[1])) for t in mel.split()]
cseq = [(t.split(':')[0], float(t.split(':')[1])) for t in chords.split()]
mlen = sum(d for _, d in mseq); clen = sum(d for _, d in cseq)
t = 0
for L in range(loops):
    for n, d in mseq:
        if n != 'R': note(3, midi(n)+tr+12, t, d*.9, 62)
        t += d
total = t
t = 0
while t < total - .01:
    for c, d in cseq:
        if t >= total - .01: break
        if c != 'N':
            root, q = CH[c]; base = 48 + root + tr + 12
            notes = [base + i for i in IV[q]]
            notes = [x if x >= 52 else x + 12 for x in notes]
            note(1, base - 12 + 12, t, d, 50) if False else None
            for x in notes: note(2, x, t, d, 38)  # Streicher-Teppich
            b = 0
            while b < d - .01:  # Klavier auf jedem Schlag, Bass auf 1 und Taktmitte
                for x in notes: note(0, x, t+b, .9, 58 if b == 0 else 46)
                if b == 0: note(4, 36 + root + tr + 12 if 36 + root + tr + 12 < 48 else 24 + root + tr + 12, t+b, min(d, 2)*.95, 80)
                elif meter == 4 and abs(b-2) < .01: note(4, (36 if 36 + root + tr + 12 < 48 else 24) + root + tr + 12 + 7, t+b, .95, 70)
                b += 1
        t += d
# Schlagzeug
b = 0
while b < total - .01:
    pos = round(b % meter, 3)
    if pos == 0: note(9, 36, b, .2, 90)
    if meter == 4 and pos in (1, 3): note(9, 38, b, .2, 55)
    if meter == 3 and pos in (1, 2): note(9, 37, b, .2, 45)
    if meter == 6 and pos == 3: note(9, 38, b, .2, 55)
    note(9, 42, b, .1, 40); note(9, 42, b + .5, .1, 28)
    if pos != 0: note(9, 54, b, .1, 30)  # Tamburin als Schlittenglocken
    b += 1
mf = mido.MidiFile(ticks_per_beat=TPB); tr0 = mido.MidiTrack(); mf.tracks.append(tr0)
tr0.append(mido.MetaMessage('set_tempo', tempo=int(60e6/bpm)))
for ch, prog in [(0, 0), (2, 48), (3, 9), (4, 32)]: tr0.append(mido.Message('program_change', channel=ch, program=prog))
tr0.append(mido.Message('control_change', channel=2, control=7, value=70))
last = 0
for tk, m in sorted(ev, key=lambda x: (x[0], x[1].type == 'note_on')):
    m.time = tk - last; last = tk; tr0.append(m)
mf.save(out + '.mid')
subprocess.run(['fluidsynth', '-ni', '-g', '0.9', '-r', '44100', '-F', out, '/usr/share/sounds/sf2/FluidR3_GM.sf2', out + '.mid'], check=True, capture_output=True)
print('Länge', total * 60 / bpm)
