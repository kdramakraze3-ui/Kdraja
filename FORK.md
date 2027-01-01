# Pineapple — Nuvio Fork

This repository is an **unofficial community fork** inspired by and aligned with the open-source **Nuvio** ecosystem (`NuvioMedia/NuvioMobile 1.1.0` & `NuvioTV 1.2.0`), adapted for web browsers and hybrid mobile wrappers.

> **Disclaimer:** Pineapple is an independent community fork and is **not** officially affiliated with, endorsed by, or maintained by NuvioMedia.

## License & Attribution

Upstream Nuvio repositories are distributed under the **GNU General Public License v3.0 (GPL-3.0)**.
Modifications and web-native additions in this fork remain compatible with GPL-3.0 terms, preserving attribution to the original NuvioMedia project.

- Upstream Mobile Reference: `https://github.com/NuvioMedia/NuvioMobile`
- Upstream TV Reference: `https://github.com/NuvioMedia/NuvioTV`

## Feature Parity (Web Fork)

- **5-Status Library**: `Watching`, `Plan to Watch`, `On Hold`, `Completed`, and `Dropped` with per-profile tab memory, year/genre/format filters, search, sort, and inline status switching.
- **Live Episode Calendar**: Real-time TVmaze & TMDB `next_episode_to_air` schedules in Agenda and Month views, season premiere badges, tracked show highlighting, and a `Hide On Hold & Dropped` toggle.
- **Add-on Management**: Drag-to-reorder and accessible Move Up/Down priority buttons, dynamic 7-day & permanent Discord token URL workflows (e.g., HdHub), and Stremio/Nuvio manifest support.
- **Profiles & Security**: Multi-profile switching with optional scrypt-hashed 4-digit PIN locks and an inline profile manager.
- **Playback & Binge Preferences**: Configurable "Are you still watching?" episode limit, watched completion threshold slider, Prefer Binge Group toggle, Show "In Library" Badge toggle, and ExoPlayer/libmpv engine resolver.
- **Subtitles & Sync**: Manual subtitle sync modal, long-press subtitle toggle, base font size up to 60px/sp, outline width selector (0–3px), SDH stripping, and separate ASS/SSA style preference.
- **APK Release Architecture & Channels**: `Stable` / `Beta` update channel preference in Settings, full multi-ABI Gradle split support (`arm64-v8a`, `armeabi-v7a`, `x86_64`, `x86`, `universal`), canonical release naming, SHA-256 checksums, and structured release notes in GitHub Actions.
- **Reliability & API Parity**: `Retry-After` header honoring (delta-seconds & HTTP-date) on Trakt and Nuvio cloud API rate limits, `behaviorHints: null` manifest normalization, skip-segment failure caching, and Streailer-first series trailer resolution.
- **Portable Fork Backups**: Export and import sanitized Nuvio-fork JSON backups (profiles, library tracking, watch history, lists, and add-on ordering — excluding API secrets and PIN hashes).

## Native Android APK Modules (Wired in `android/`)

These upstream Nuvio native features are wired as Capacitor plugins in `android/` for GitHub Actions APK builds (browser preview falls back gracefully where OS sockets/filesystem/services aren't available):
- **Background Offline Downloads** (`OfflineDownloadService` + `OfflineDownloadPlugin`): Android 14+ foreground `dataSync` service with WakeLock, notification progress bar, HTTP byte-range resume, rolling transfer speed, and local torrent-stream queueing.
- **ASS/SSA Subtitles & libass/libmpv Probe** (`AssSubtitleParser` + `AssSubtitlePlugin`): Native ASS/SSA v4/v4+ script parser (styles, BGR hex colors, override tags, timing) plus runtime `libass.so` / `libmpv.so` / `libffmpeg.so` detection.
- **Blu-ray BDMV / BDAV** (`BluRayDiscParser` + `BluRayPlugin`): Reads `index.bdmv`, parses binary `PLAYLIST/*.mpls` headers (45 kHz `PlayItem` timing), selects the longest main-feature playlist, and lists `.m2ts`/`.mts` streams.
- **Embedded Usenet / NNTP** (`NntpClient` + `NntpUsenetPlugin`): RFC 3977/4643/8143 TCP/TLS NNTP client (`AUTHINFO`, `BODY` dot-unstuffing), yEnc binary decoder, and XXE-hardened NZB XML parser.
