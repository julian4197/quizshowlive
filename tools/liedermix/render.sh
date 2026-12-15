#!/usr/bin/env bash
# Liedermix-Clip bauen: singt einen Text Silbe für Silbe exakt auf eine Melodie (espeak-ng + MBROLA), dazu Glockenspiel und Schlittenglocken.
# Nur gemeinfreie Lieder verwenden (Text und Melodie). Braucht: espeak-ng, mbrola, mbrola-de6, ffmpeg, python3 mit numpy.
#   sudo apt-get install espeak-ng mbrola mbrola-de6 ffmpeg && pip install numpy
# Aufruf: tools/liedermix/render.sh <id> "<Text>" "<Melodie als Note:Schläge ...>" <bpm> <Halbtöne>
# Beispiel: tools/liedermix/render.sh mix7 "Alle Jahre wieder ..." "C4:1 C4:1 G4:1 ..." 150 -12
# Ergebnis: public/assets/mix/<id>.mp3, die Länge in Sekunden kommt als "secs" ins Spiel.
set -e
here=$(cd "$(dirname "$0")" && pwd); d=$(mktemp -d); out="$here/../../public/assets/mix"; mkdir -p "$out"
id=$1
python3 "$here/sing.py" "$2" "$3" $4 $d/voc.wav de6 $5
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $d/voc.wav)
python3 "$here/band.py" "$3" $4 $5 $d/band.wav $dur
ffmpeg -v error -y -i $d/voc.wav -i $d/band.wav -filter_complex "[0:a]aresample=22050,chorus=0.6:0.9:50|60:0.4|0.32:0.25|0.4:2|1.3,volume=1.6,aecho=0.8:0.7:60:0.25[v];[1:a]volume=0.9[b];[v][b]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5" -ac 1 -ar 44100 -b:a 64k "$out/$id.mp3"
echo "$id: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$id.mp3") s"
