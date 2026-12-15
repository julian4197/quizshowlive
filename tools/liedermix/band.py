# Begleitung: Glockenspiel spielt die Melodie, Schlittenglocken auf jedem Schlag. Aufruf: band.py MELODIE bpm transpose out.wav total_secs
import sys, re, numpy as np, wave
mel, bpm, tr, out, total = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), sys.argv[4], float(sys.argv[5])
SR = 22050
NOTE = {'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(n):
    m = re.match(r'([A-G])([#b]?)(-?\d)', n); return 12*(int(m[3])+1) + NOTE[m[1]] + (1 if m[2]=='#' else -1 if m[2]=='b' else 0)
y = np.zeros(int(SR*total)+SR)
rng = np.random.default_rng(1)
t = 0.0; beat = 60/bpm
seq = [tok.split(':') for tok in mel.split()]
while t < total:
    for n, d in seq:
        d = float(d)*beat
        if t >= total: break
        if n != 'R':
            f = 440*2**((midi(n)+tr+12-69)/12)  # eine Oktave über der Stimme
            L = int(SR*min(1.6, d*2)); tt = np.arange(L)/SR
            env = np.exp(-tt*3.2)
            s = (np.sin(2*np.pi*f*tt) + .35*np.sin(2*np.pi*2.76*f*tt)*np.exp(-tt*9) + .2*np.sin(2*np.pi*2*f*tt))*env
            i = int(t*SR); y[i:i+L] += .16*s[:len(y)-i]
        t += d
# Schlittenglocken
b = 0.0
while b < total:
    L = int(SR*.18); tt = np.arange(L)/SR
    s = rng.standard_normal(L)*np.exp(-tt*28)
    s = np.diff(np.concatenate([[0], s]))  # hell
    i = int(b*SR); y[i:i+L] += (.05 if int(round(b/beat)) % 2 else .08)*s[:len(y)-i]
    b += beat
y = y[:int(SR*total)]
fade = int(SR*1.0); y[-fade:] *= np.linspace(1, 0, fade)
w = wave.open(out, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(y, -1, 1)*32767).astype(np.int16).tobytes()); w.close()
