# Launch video

A 1:45 narrated launch film for Timechain Express, drawn in code from the app's own artwork,
screens and bundled real fixtures. It is separate from the site build.

| File | What it is |
| --- | --- |
| `script.json` | Narration text, voice and speed per line |
| `cues.json` | When each line starts, in seconds |
| `film.js`, `film.html` | The animation. Open `film.html#play` to preview it without sound |
| `mix.py` | Original score, sound effects and final mix, all synthesised |
| `capture.ts` | Captures the real app with fixture data. Fiat prices are off because the test mocks invent them |
| `render.cjs` | Draws frames to video |

## Rebuild

Needs ffmpeg, Playwright with Chromium, and Python with `kokoro-onnx soundfile numpy scipy`. Download
`kokoro-v1.0.onnx` (save as `kokoro.onnx`) and `voices-v1.0.bin` (save as `voices.bin`) from the
[kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0).

```sh
npm run build                                   # repo root
npx tsx launch-video/capture.ts film            # repo root
cd launch-video && npm install
python narrate.py <folder with the voice model>
node data.mjs && python mix.py && python captions.py
node render.cjs video 60 4
ffmpeg -i out/silent.mp4 -i out/mix.wav -c:v libx264 -crf 19 -preset slow -pix_fmt yuv420p \
  -c:a aac -b:a 256k -movflags +faststart -shortest out/timechain-express-launch.mp4
```

Block numbers, times and transaction sentences come from real blocks. The queue size and fee
levels on screen are fixture values, not live readings.
