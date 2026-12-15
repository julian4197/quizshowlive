# Singt einen Text (espeak-ng + MBROLA) exakt auf eine Melodie. Aufruf: sing.py "Text" "MELODIE" bpm out.wav [voice] [transpose]
import sys, subprocess, re
text, mel, bpm, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
voice = sys.argv[5] if len(sys.argv) > 5 else 'de6'
tr = int(sys.argv[6]) if len(sys.argv) > 6 else 0
NOTE = {'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(n):
    m = re.match(r'([A-G])([#b]?)(-?\d)', n); v = NOTE[m[1]] + (1 if m[2]=='#' else -1 if m[2]=='b' else 0)
    return 12*(int(m[3])+1) + v
notes = []
for tok in mel.split():
    n, d = tok.split(':')
    notes.append((None if n == 'R' else midi(n)+tr, float(d)*60000/bpm))
pho = subprocess.run(['espeak-ng','-v','mb-'+voice,'-q','--pho',text],capture_output=True,text=True).stdout
ph = []
for line in pho.splitlines():
    p = line.split()
    if not p: continue
    ph.append((p[0], int(p[1])))
V = set('a a: e e: E E: i i: I o o: O u u: U y y: Y 2 2: 9 @ aI aU OY a~ E~ O~ 9~'.split())
def isv(i):
    s = ph[i][0]
    if s in V: return True
    if s == '6': return i == 0 or ph[i-1][0] not in V
    return False
# Silben bilden: jeder Vokal ist ein Kern
sy = []; cur = {'on': [], 'v': None, 'co': []}
pend = []
for i, (s, d) in enumerate(ph):
    if s == '_':
        if cur['v']: cur['co'] += pend; pend = []
        continue
    if isv(i):
        if cur['v']:
            # Konsonanten zwischen zwei Vokalen: der erste schließt die alte Silbe, wenn es mehrere sind
            if len(pend) >= 2: cur['co'].append(pend[0]); pend = pend[1:]
            sy.append(cur); cur = {'on': [], 'v': None, 'co': []}
        cur['on'] = pend; pend = []; cur['v'] = (s, d)
    else:
        pend.append((s, d))
if cur['v']: cur['co'] += pend; sy.append(cur)
lines = []; k = 0
f = lambda m: 440*2**((m-69)/12)
for s in sy:
    while notes[k % len(notes)][0] is None:
        lines.append(f"_ {int(notes[k % len(notes)][1])}"); k += 1
    m, dur = notes[k % len(notes)]; k += 1
    hz = round(f(m))
    on = [(a, min(b, 70)) for a, b in s['on']]; co = [(a, min(b, 60)) for a, b in s['co']]
    used = sum(b for _, b in on) + sum(b for _, b in co)
    room = dur - 15 - 60  # Platz für Konsonanten, Vokal mindestens 60 ms
    if used > room and used > 0:  # Konsonanten stauchen, damit die Silbe genau auf die Note passt
        sc = max(room, 20 * (len(on) + len(co))) / used
        on = [(a, max(20, int(b * sc))) for a, b in on]; co = [(a, max(20, int(b * sc))) for a, b in co]
        used = sum(b for _, b in on) + sum(b for _, b in co)
    vd = max(40, dur - used - 15)
    for a, b in on: lines.append(f"{a} {b} 0 {hz} 100 {hz}")
    lines.append(f"{s['v'][0]} {int(vd)} 0 {hz} 50 {hz} 100 {hz}")
    for a, b in co: lines.append(f"{a} {b} 0 {hz} 100 {hz}")
    lines.append("_ 15")
lines.append("_ 300")
open(out + '.pho', 'w').write('\n'.join(lines) + '\n')
subprocess.run(['mbrola', '-e', f'/usr/share/mbrola/{voice}/{voice}', out + '.pho', out], check=True)
print(len(sy), 'Silben,', k, 'Noten benutzt von', len(notes))
