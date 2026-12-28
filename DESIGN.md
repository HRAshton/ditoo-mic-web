# Product design

Ditoo Studio is a device controller, not a protocol explorer.

## Experience
- The first screen is connection setup. Do not render or enable the workspace until a device answers a validated display-status request. On disconnect or a failed session return to setup.
- The user chooses the model; do not imply that a matching status response proves exact model identity.
- Prefer a Bluetooth SPP chooser; offer an explicit serial-port fallback for operating systems exposing COM ports.
- Navigation: Device, Create, Media, Schedules, Tools. Preferences and developer diagnostics are secondary.
- Use direct language (brightness, clock, alarms, voice effect). Use named choices, time inputs, color pickers, toggles, and sliders for known meanings. Avoid raw commands in product screens.
- Full-record editing must first load settings and preserve fields that the user does not change. Show readback when available. Never silently assume unknown enum meanings.
- Keep unverified settings and raw packets in Developer tools, which is reached from Settings. Use explicit confirmation for raw writes, recording, and destructive transfers.
- Use established preset-to-ID mappings from the model-specific device profile. Descriptive clock labels refer to actual visual designs; they are not vendor titles. Do not invent unsupported presets or claim successful readback. Unknown current enum values remain selected as 'Current device setting' rather than being silently reset.
- Numbered storage slots and numbered schedule records are valid user-facing positions, unlike protocol opcodes and unknown firmware enum values.

## Visual system
System typeface, restrained green accent, warm neutral surfaces, compact headings, thin dividers and small radii. Prefer rows and sections to repeated cards. Reserve strong emphasis for the next primary action. No decorative gradients, oversized marketing headers, badges or generic feature-card grids. Pixel editing is a workspace, not a dashboard. Support keyboard navigation, visible focus, mobile layout, light/dark theme and reduced motion.

## References
- Nielsen Norman Group, [10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/).
- Nielsen Norman Group, [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/).
- Chrome for Developers, [Serial over Bluetooth](https://developer.chrome.com/blog/serial-over-bluetooth/).

## Acceptance
Verify first visit, chooser cancellation, unsupported browser, wrong port, valid reply, disconnect and reconnect; hash navigation cannot bypass the connection gate. Check keyboard access and small-screen overflow. Review the user-facing routes separately from the raw command explorer.
