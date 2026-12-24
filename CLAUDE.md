# Puzzles

Simon Tatham's puzzles as a PWA (`web/`), an Android app (`android/`) and an iPhone, iPad and Mac app (`apple/`), all on the same C code. README.md says how each is built.

- `vendor/puzzles` is upstream's code: don't edit it.
- `web/wasm/` and `apple/Puzzles.xcodeproj` are generated and ignored.
- Merging to `main` on GitHub publishes the web app.

## Checks

```bash
./build.sh && node --test test/*.test.mjs &
for f in web/js/*.js web/sw.js; do node --check "$f" || exit 1; done
xcodegen generate --spec apple/project.yml --project apple
xcodebuild -project apple/Puzzles.xcodeproj -scheme Puzzles -destination 'generic/platform=iOS Simulator' -derivedDataPath apple/build/dd CODE_SIGNING_ALLOWED=NO build
```

- **Kind:** web and iphone
- **Look:** web: `python3 dev-server.py`, port 8642. iPhone: the simulator. Start a game of each puzzle, tap, drag, undo, in the light, dark and e-ink themes.
- **Setup:** Emscripten and XcodeGen
- **Deploy:** merging to `main` on GitHub builds, tests and publishes https://bouliboule.github.io/puzzles/. The iPhone, Mac and Android apps are installed by hand.
- **Not covered:** the native apps beyond building; pinch, long press and how the boards look (the page tests open, play and solve each puzzle once); Android (`cd android && ./gradlew assembleDebug`, when it changes); e-ink screens; Apple Pencil
