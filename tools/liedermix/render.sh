#!/usr/bin/env bash
# Liedermix-Clip bauen: singt einen Text Silbe für Silbe exakt auf eine Melodie (espeak-ng + MBROLA)
# und legt eine Band darunter (Klavier, Streicher, Bass, Schlagzeug, Glockenspiel; FluidSynth mit FluidR3_GM).
# Nur gemeinfreie Lieder verwenden (Text und Melodie).
#   sudo apt-get install espeak-ng mbrola mbrola-de6 fluidsynth fluid-soundfont-gm ffmpeg && pip install numpy mido
# Aufruf: tools/liedermix/render.sh <id> "<Text>" "<Melodie>" "<Akkorde>" <Schläge pro Takt> <bpm> <Halbtöne>
# Melodien und Akkorde stehen in melodien.sh, z. B.:
#   source tools/liedermix/melodien.sh
#   tools/liedermix/render.sh mix1 "Stille Nacht, ..." "$JINGLE" "$JINGLE_C" 4 190 -12
# Ergebnis: public/assets/mix/<id>.mp3; die Länge in Sekunden kommt als "secs" ins Spiel.
set -e
here=$(cd "$(dirname "$0")" && pwd); d=$(mktemp -d); out="$here/../../public/assets/mix"; mkdir -p "$out"
id=$1
python3 "$here/sing.py" "$2" "$3" $6 $d/voc.wav de6 $7 >/dev/null
python3 "$here/arrange.py" "$3" "$4" $5 $6 $7 $d/band.wav 2 >/dev/null
vd=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $d/voc.wav)
end=$(python3 -c "print(round($vd+1.5,2))"); fo=$(python3 -c "print($end-1.2)")
ffmpeg -v error -y -i $d/voc.wav -i $d/band.wav -filter_complex "[0:a]aresample=44100,highpass=f=90,chorus=0.6:0.9:50|60:0.4|0.32:0.25|0.4:2|1.3,aecho=0.8:0.6:70|140:0.22|0.12,volume=2.2[v];[1:a]volume=0.8[b];[v][b]amix=inputs=2:normalize=0:duration=longest,atrim=0:$end,afade=t=out:st=$fo:d=1.2,loudnorm=I=-15:TP=-1.5" -ac 2 -ar 44100 -b:a 128k "$out/$id.mp3"
echo "$id: $end s"
