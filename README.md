# Ditoo Studio

Browser-based controller and pixel editor for Divoom DitooMic and DitooMic5. Connect a paired speaker using Web Serial in desktop Chrome or Edge. No local helper is required if the browser can open its RFCOMM port.

## Run locally

```sh
python3 -m http.server 8000 --directory web
```

Open http://localhost:8000. Pair the speaker in system Bluetooth settings and follow the connection screen. The workspace opens only after a valid device status reply.

## Initial features

- Bluetooth framing, serialized requests, model validation and write/read synchronization.
- 109 command definitions; ordinary controls are organized by user task, with raw commands isolated in Developer tools.
- Device, Create, Media, Schedules and Tools workspaces, local pixel studio, image/animation import, PNG/project/native export, temporary display and opt-in slot upload.
- Built-in starter artwork, automatic community recommendations, category browsing, search and compatible image import, with official gallery links.
- Local music and direct HTTPS stream playback, redacted diagnostic logs, light/dark theme.
- Experimental full-video local preview and clip playback in Media → Video. See [video experiment](docs/VIDEO.md) for setup, dependency licensing, proxy compatibility, and hardware limitations.

Physical browser connection, firmware-specific operations and gallery CORS are not yet verified. A successful transfer does not establish storage. See the [SDK hardware reports](https://github.com/HRAshton/ditoo-mic-sdk/tree/0e26d0c26ce350ad7c9b3ed2ab08439e12491d0d/reports).

## Publication

GitHub Pages hosts one combined static artifact:
- Preview: https://hrashton.github.io/ditoo-mic-web/feat-web-app/
- Production after merge: https://hrashton.github.io/ditoo-mic-web/ and /ditoo-mic-web/main/

Each push runs protocol, unit and browser tests before publication. The combined site uses only tested commits; a failed branch update retains its latest eligible tested ancestor. Branch names are lowercased and non-alphanumeric runs become hyphens. Colliding paths fail rather than overwrite another branch. Pages must use GitHub Actions as its source, with the github-pages environment permitting trusted preview branches. See [deployment](docs/DEPLOYMENT.md).

## Development

Node.js 22 for tests. No bundler; the opt-in video experiment uses a lazily loaded pinned yt-dlp-wasm distribution. Browser modules are separated by responsibility.

```sh
node --test tests/*.test.mjs
```

CI tests every push (including main after merge) and compares the complete command registry against the pinned Python SDK. Fork PRs are tested without deployment; same-repository PRs use their push CI. Hardware and third-party service tests are manual acceptance gates.

See [design principles](DESIGN.md), [scope and verification](docs/SCOPE.md), [deployment](docs/DEPLOYMENT.md) and [gallery](docs/GALLERY.md).

[0BSD](LICENSE). Artwork retains its own license; no third-party gallery images are bundled.
