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
- **Playback & Binge Preferences**: Configurable "Are you still watching?" episode limit, watched completion threshold slider, Prefer Binge Group toggle, and Show "In Library" Badge toggle.
- **Portable Fork Backups**: Export and import sanitized Nuvio-fork JSON backups (profiles, library tracking, watch history, lists, and add-on ordering — excluding API secrets and PIN hashes).

## Native-Only Features Not Included on Web

Some upstream Nuvio native features require direct OS/native libraries that cannot run inside a standard web browser:
- Blu-ray BDAV / BDMV disc folder playback
- Embedded Usenet / NNTP engine
- Background offline torrent downloading
