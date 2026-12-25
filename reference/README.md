# UI references (Resolve-like and historical CapCut editors)

Local clones used to accelerate Creative Editor UX. They are **not** part of the production runtime. Our Electron app, command bus, Creative Project Graph, and Nest API remain authoritative.

## Current references (ADR-027)

| Folder | Upstream | License | Role |
|---|---|---|---|
| [`kinoklip/`](kinoklip/) | [SeniorMatt/kinoklip](https://github.com/SeniorMatt/kinoklip) | GPL-3.0 | Resolve-like pages, layout, shortcuts, look. Linux/Qt. **Study only — do not copy source into `@acp/ui`.** |
| [`picasso/`](picasso/) | [fabox-os/Picasso-Suite](https://github.com/fabox-os/Picasso-Suite) | GPL-3.0 | Media / Cut / Edit / Color / Fairlight / Deliver-style pages, resizable panels. **Study only.** |

DaVinci Resolve itself is closed source. These clones are independent and **not affiliated with Blackmagic Design**. No Blackmagic assets, icons, or trademarks.

## Historical CapCut references (M7)

| Folder | Upstream | License | Role |
|---|---|---|---|
| [`caprocket/`](caprocket/) | [medhachim/CapRocket](https://github.com/medhachim/CapRocket) | MIT | CapCut-style desktop chrome used for the first editor shell |
| [`aicut/`](aicut/) | [ipmotionmc/AiCut](https://github.com/ipmotionmc/AiCut) | MIT | Embeddable React editor notes |

## Refresh

```powershell
Remove-Item -Recurse -Force reference/kinoklip, reference/picasso, reference/caprocket, reference/aicut -ErrorAction SilentlyContinue
git clone --depth 1 https://github.com/SeniorMatt/kinoklip.git reference/kinoklip
git clone --depth 1 https://github.com/fabox-os/Picasso-Suite.git reference/picasso
git clone --depth 1 https://github.com/medhachim/CapRocket.git reference/caprocket
git clone --depth 1 https://github.com/ipmotionmc/AiCut.git reference/aicut
```

## How we use them

1. **Kinoklip / Picasso** — layout, page order, panel proportions, and shortcut *ideas*. Extracted map: [`docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md`](../docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md). Edits still go through our command bus. **Do not vendor GPL code.**
2. **CapRocket / AiCut** — historical notes from the CapCut-chrome milestone.

## Attribution

Preserve LICENSE files if a future decision ever copies MIT code. GPL clones stay read-only study trees.
