# Experimental video clips

Sound → Video accepts a YouTube video URL or local MP4/WebM. Use only video you have permission to download and process. The entire video is downloaded once at up to 360p into a local Blob, with audio and video in a single browser-compatible stream. No remote clip extraction, account cookies, or permanent media cache is used. Select a start/end range in seconds or use the preview's current position. Trimming is non-destructive range playback, not an exported re-encoded media file.

The experiment pins @project516/yt-dlp-wasm 0.9.5 (AGPL-3.0-or-later AND Unlicense as declared by the upstream package). Its worker and snapshot or wheel are prepared from npm without install scripts and served from the same release directory; see https://github.com/Project516/yt-dlp-wasm for corresponding source and upstream notices. Review licensing before merging into the 0BSD project. Python/WASM and FFmpeg runtime resources use the library's configured CDN. Use current Chrome/Edge with JSPI. The package may require a compatible trusted CORS proxy. Set its HTTPS base URL in the experimental downloader settings. AllOrigins is not assumed compatible; the upstream proxy protocol is documented at https://github.com/Project516/yt-dlp-wasm/tree/master/packages/cors-proxy. No proxy is selected automatically.

Run locally:
    python scripts/prepare-video-vendor.py
    python -m http.server 8000 --directory web

The 40 MiB download cap is checked in metadata, yt-dlp options, progress and returned bytes. Only muxed video+audio MP4/WebM formats up to 360p are selected; unavailable formats, live streams, or larger videos fail rather than downloading unbounded streams. The local media element plays audio through the OS output (select DitooMic-Audio). The serial session switches to custom display mode once, then sends current video frames sampled at 5 fps to the 16x16 matrix. Slow writes skip frames; no backlog, no persistent slot writes. Stop, route changes and disconnect pause playback; the full local preview remains until replaced or the tab is left. Browser and Bluetooth buffering introduce latency; physical frame-rate and A/V synchronization are experimental.

CI tests URL and range validation, the full-file downloader contract with a fake engine, frame pacing, local video preview and serial writes with a fake speaker. Real YouTube extraction, compatible proxy and physical speaker playback need manual validation. The production branch is unchanged until this experiment is reviewed and merged.
