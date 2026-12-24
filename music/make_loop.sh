#!/bin/sh
# Makes the game's looping version of the original track (run from the project folder).
#
# The track is 172 BPM. Its groove runs from A (11.585 s) for exactly 112 bars to B, then rings out.
# The output is the track up to B, then the groove's first OVER seconds again with that ring-out
# laid on top. By then the ring-out is silent, so jumping from B+OVER back to A+OVER is seamless:
# those are loopEnd and loopStart in src/audio/audio.ts.
set -e
A=11.585
OVER=5
# A little more after the loop point, in case a browser decodes the file slightly offset.
EXTRA=0.2
B=$(echo "$A + 112*4*60/172" | bc -l)
ffmpeg -v error -y -i music/gravity_let_go.mp3 -filter_complex "
[0:a]aresample=44100,asplit=2[whole][again];
[whole]apad,atrim=0:$(echo "$B + $OVER + $EXTRA" | bc -l),afade=t=out:st=$(echo "$B + 3" | bc -l):d=1.9[track];
[again]atrim=$A:$(echo "$A + $OVER + $EXTRA" | bc -l),asetpts=PTS-STARTPTS,afade=t=in:d=0.004,adelay=delays=$(echo "$B*44100/1" | bc)S:all=1[start];
[track][start]amix=inputs=2:duration=first:normalize=0,volume=-1.5dB[out]" \
  -map "[out]" -map_metadata -1 -c:a libmp3lame -b:a 192k src/audio/music/gravity-let-go.mp3
echo "loopStart $(echo "$A + $OVER" | bc -l)  loopEnd $(echo "$B + $OVER" | bc -l)"
