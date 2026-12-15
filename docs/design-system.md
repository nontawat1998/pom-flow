# Approved design system

Current UI implementation: feature controls now use official shadcn/ui source components and shared semantic theme mappings. See [UI update and verification](shadcn-ui-update.md) for component adaptations, current sizing and test evidence. Earlier component/sizing statements below describe the original implementation history.

Source: supplied dashboard image and Master prompt sections 7–10. Brand lock: soft lavender, light cards and a unified shell. No alternate visual concept is introduced.

Tokens are centralized in `apps/web/src/app/globals.css`: primary #7657E8, deep #5639CE, lavender #A99AF4, pale #F0ECFF, background #F7F7FC, sidebar #F9F8FE, card #FFFFFF, border #E7E5F1, text #202139. Muted text is slightly darker than reference to support contrast. Semantic success/warning/danger/info are separate from decorative pastels.

Font assets are self-hosted npm fontsource files: Inter, Noto Sans Thai and Noto Sans SC. No font CDN request is needed. Shell radius 27px, cards 20px, buttons 11px. Four equal KPI grid tracks, analytics 1.65:1, records in corresponding columns. Desktop keeps reference composition; tablet uses two KPI columns and one analytics column; mobile uses a drawer and stacked cards. Tables scroll within their own container.

Button and Dialog follow shadcn's source-owned component pattern (CVA/Slot and Radix Dialog). Radix supplies focus trapping, Escape and focus return. Tokens are shared across navigation, cards, forms and dialogs. Motion respects reduced-motion. No stock avatar photo is invented; the avatar uses initials.

Some screenshot details intentionally differ: sidebar is joined to main content per explicit written requirement; reference image's illustrative numbers have a visible preview label; unavailable real approval actions open an explanatory detail preview. Native language select and date select retain keyboard semantics.

## Supplied logo and live-data update

The user supplied POM Flow logo1.png (75×75). The unmodified original remains public/brand/pom-flow.png. A transparent cutout is public/brand/pom-flow-transparent.png and is also used as app/icon.png. The shared Brand component uses the new asset at 30–38 CSS pixels, with no background tile, border or shadow. Mobile displays the mark in the main header even when its drawer is closed. The normal workspace no longer displays preview figures or fake approval actions.

Image editing used the built-in ImageGen tool, not the CLI. Final refinement prompt: "Refine this transparent POM Flow logo cutout only. Keep the exact blue-purple P logo geometry and gradient colors unchanged. Remove ALL stray cyan/blue/purple speckles and ragged alpha fringe outside the solid logo and inside its counter. The alpha silhouette must be perfectly clean, smooth and antialiased, with fully transparent empty areas (alpha zero), no stray pixels, no background tile, no shadow or glow. Keep the P's inner hole completely transparent. Crop framing to a square with approximately 4 percent transparent padding. This is a tiny website logo/favicon; crisp clean edges matter. Deliver a small optimized 256x256 PNG if supported." The returned PNG is 1254×1254 with alpha transparency; no 256px output is claimed. Its corner alpha was verified as zero and it was inspected at the actual UI size.
