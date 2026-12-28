# Scope and acceptance gates

Goal: DitooMic and DitooMic5 device control plus the original application's local creator and media workflows in a static, local-first web app.

| Area | Initial implementation | Remaining work |
| --- | --- | --- |
| Device control | 109 command definitions and domain forms | Hardware test, typed controls and field semantics |
| Connection | Web Serial permission, read probe, disconnect | Browser RFCOMM test, reconnect UX, cross-tab ownership |
| Creator | Pixel tools, timeline, import, preview, export and send | GIF export, video conversion, decoder fallback, project library |
| Saved animation | Explicit overwrite and bounded transfer/resends | Larger slot tests and storage capacity |
| Multi-response | Single-frame registry | SD pagination, celebration list, additional asset/font upload |
| Gallery | Optional direct API search and image import | Confirm API/CORS, metadata, filters, native formats and rights |
| Host audio | Local file and direct HTTPS stream | Station search, soundboard, voice capture and mixing |
| Automation | Device command forms | Schedule editing with readback; safe restoration |
| Other app features | Device notifications and manual weather | Weather provider, coloring, local favorites; authorized social/account/chat service |
| Platform limits | No native helper | OS-wide notifications and guaranteed closed-tab Bluetooth are unavailable to a normal web page |

Tests: packet vectors, command coverage, session behavior, pixel encoder, editor and gallery response handling. Compare all commands against the pinned reference SDK in CI. Physical acceptance: connect with Chrome, inspect display, change and restore brightness, show an image, test an expendable saved slot, and record observed results.

The initial browser implementation uses dependency-free ES modules. TypeScript migration and UI refinement can follow once connectivity and protocol behavior are confirmed.
