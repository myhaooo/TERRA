# T122 Physical iPad Hardware Verification — BLOCKED (`Q13`)

- **Card**: `T122` — Map Interaction & Tablet Adaptation (`v0.1.121`)
- **Status**: `BLOCKED` (hardware unavailable in headless/desktop test environment)
- **Date**: 2026-12-31

## Blocked Physical iPad Hardware Items (`Q13`)
1. **Physical iPad Safari / WebKit multi-touch pinch momentum & gesture inertia**: Cannot be verified without a physical iPadOS device and Safari touch compositor.
2. **Real iOS virtual keyboard viewport resize (`visualViewport`)**: Headless desktop Playwright cannot trigger real iPadOS software keyboard overlays or Safari safe-area inset shifts.
3. **Hardware Safari `localStorage` persistence & file download/share-sheet behavior**: Physical iPadOS Safari file export sheet and storage eviction behavior are untestable on desktop Chromium.
4. **Physical tablet landscape/portrait thumb-reach ergonomics**: Ergonomic comfort and glare/contrast perception on a physical iPad display require manual device inspection.

## Desktop Simulation Coverage (Completed in `domain_ui.py T122`)
All non-hardware T122 requirements were verified via Playwright Chromium with `has_touch=True` across `1024x768`, `768x1024`, `390x844`, and `1280x800` viewports (see `ui122_0.log`).
