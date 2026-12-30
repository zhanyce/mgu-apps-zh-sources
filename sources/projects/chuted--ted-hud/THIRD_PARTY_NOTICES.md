# Third-party notices

Ted HUD is MIT licensed (`LICENSE`). It includes the works below, each under its own licence. The full texts are in
`docs/licenses/`, and are packed with the installed app (`apps/ted_hud/LICENSE`).

## Code

| Work | Licence | Used for |
|---|---|---|
| [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) | MIT | Base of `hud/` and `car/nowplaying.js`, and the kit as used here |
| [arefahmad/idrive7-apps](https://github.com/arefahmad/idrive7-apps) | MIT | The track reader |
| [nickgcode/idrive7-apps](https://github.com/nickgcode/idrive7-apps) | MIT | The HUD layer (`hud/music_cluster.js`, `hud/viz.js`) |
| [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) | MIT | MGU App Kit (`kit/`), tyre data (`car/tyres.js`) |

## Fonts

All letters are pictures made from **Noto Sans CJK TC**, under the **SIL Open Font License 1.1**.

| File | Weight | Made with |
|---|---|---|
| `apps/ted_hud/data/hanzi.pack` | Bold | `tools/bake_hanzi.py` |
| `kit/runtime/fonts/*.json` | Light, Regular, Medium, Bold | `tools/bake_kit_fonts.py` |

The font's copyright notice and licence are in `docs/licenses/NotoSansCJK-OFL-1.1.txt`, with a copy beside each set of
files. The OFL allows use, change and redistribution with software, sold or free; the font files may not be sold by
themselves, and stay under the OFL. The kit's original letter pictures, made from another font family, were replaced and
are not in this repository.

## Trademarks

BMW, iDrive, Apple CarPlay and NetEase Cloud Music are trademarks of their owners. This project is not affiliated with or
endorsed by them. No BMW code or SDK is in this repository.
