# Synkaeon website

This front-end showcase uses Astro, React, TypeScript and Tailwind CSS. Astro renders the React phone previews and Lucide icons during the build. The browser gets static HTML, a local font, a responsive WebP wallpaper, CSS, and a small script for interaction. The site does not require a database, a GitHub token or a CDN.

## Run locally

Use pnpm with a current Node.js release. Development and tests were run with Node 26 and pnpm 12.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

| Command | Purpose |
| --- | --- |
| `pnpm check` | Check Astro and TypeScript |
| `pnpm build` | Generate static files in `apps/web/dist` |
| `pnpm preview` | Serve the production build locally |
| `pnpm test` | Build and run Chrome smoke tests, including axe accessibility checks |
| `pnpm showcase` | Export `Synkaeon.html` and `Downloads.html` into `showcase/`. Keep them together for offline navigation. |

The tests use the local Chrome installation through Playwright. Set `CHROME_CHANNEL` to another installed Chromium channel if needed.

## Content and behavior

- [Project profile](https://github.com/Synkaeon) and [device trees](https://github.com/Synkaeon-Devices) inform the showcase. Device data is a snapshot in [data.ts](apps/web/src/data.ts). Update it when bring-up status changes.
- Open `/downloads/` to browse the sample catalogue. Share a selection using a fragment such as `/downloads/#venus/recovery`. The `/recovery/` shortcut opens the POCO F5 recovery view.
- [Demo data](apps/web/src/demo.ts) supplies fictional builds, recovery files and changelogs. Download buttons only display previews. The copy controls use checksums generated from sample labels. **Never use these values to verify a real file.** The demo has no file hosting or OTA integration.
- [Synk Lab](https://github.com/Synkaeon/packages_apps_SynkLab) inspired the clock, Quick Settings and accent controls. The mockups illustrate possible styles. They are not screenshots of a shipped build.
- The five color palettes come from Google's Material Color Utilities at build time. Mode and color persist locally where browser storage is available. Clock and tile styles reset on a new visit.
- The device checks in [site.ts](apps/web/src/site.ts) affect optional transitions only. A fine pointer, hover support, no reduced-motion preference, no reported data saving, at least four reported threads and at least 4 GB of memory when reported enable enhanced effects. Hardware signals are hints, not a benchmark. The page does not transmit them.
- Browser-native dialogs, disclosure menus and radio groups handle common interactions. The [phone previews](apps/web/src/components/Phone.tsx) and illustrations are project-specific. There are no animation loops or external fonts.

## Browser checks

Chrome checks cover viewport widths from 320 to 1920 pixels, portrait and landscape touch controls, light and dark themes, local preferences, keyboard navigation, reduced motion, dialogs and simulated lower-end hardware. Automated tests do not cover every device or browser.

## Artwork

The original [Synkaeon banner](https://raw.githubusercontent.com/Synkaeon/.github/refs/heads/main/profile/Banner.svg) is stored in [Banner.svg](apps/web/src/assets/Banner.svg). The navigation frames the wordmark with its original paths and gradients.

The lock-screen artwork was generated with the built-in image generation tool and saved in [fold.png](apps/web/src/assets/fold.png). Astro outputs 360 and 624 pixel WebP variants.

<details>
<summary>Wallpaper generation prompt</summary>

> Create a gorgeous flagship phone stock abstract WALLPAPER ARTWORK ONLY. Vertical full bleed borderless portrait image 1:2 (tall). A single sculptural 3D abstract composition of flowing, curved ribbed silk-glass ribbons, shaped like large undulating, folded rolling hills, looping and folding toward the upper right, with a beautiful dramatic swoop across the bottom and middle. Extremely refined premium Android OEM wallpaper, modern, tactile, minimal, elegant and bold. Monochromatic violet and periwinkle spectrum. Richly shaded inky near-black indigo and deep electric violet shadows, bright luminous lavender ridges and cool soft lilac highlights. Very fine parallel hairline pleats following the curved surface like a silky vinyl record, fine iridescent detail, convincing three-dimensional depth, dreamy soft directional studio lighting. Vary between smooth broad flowing surfaces and precise pinstripes. Keep the upper third calm deep violet and dim for legibility of light text to be placed later. The brightest, most interesting volume visible in the bottom 60% of the composition. Strong contrast of hues and values. Pure art from edge to edge. Absolutely no typography or text, no numbers, no logos, no phone, no clock, no icons, no UI, no border, no mockup, no objects other than the artwork.

</details>

Website by [Deruroi](https://delroy-pires.vercel.app/).
