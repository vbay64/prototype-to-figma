# prototype-to-figma
convert claude artifacts/prototypes to figma
# Claude Design to Figma

A Figma plugin that turns Claude design artifacts into editable Figma layers.
No build step, no account, nothing uploaded.

## Install (once, Figma desktop app)

1. Unzip this folder somewhere it can stay, such as Documents.
2. Open the Figma desktop app and open any design file.
3. Open the Figma menu > Plugins > Development > Import plugin from manifest...
4. Choose `manifest.json` in this folder.

## Use

1. In Claude, open the design: Share > Export > Entire project. You get a .zip.
2. In Figma: Plugins > Development > Claude Design to Figma.
3. Drop the .zip on the plugin and press Convert.

Works with: Design canvases (.zip or .dc.html), HTML pages, and single-file React
artifacts (.jsx, .tsx). You can also paste any of these, or SVG code.

## Files

- `manifest.json`  plugin settings and the hosts it may contact
- `code.js`        builds the Figma layers
- `ui.html`        reads the design, renders it in a sandbox, measures it

Edit a file, then run the plugin again to see the change.
Plugins > Development > Show/Hide console shows errors.

## Known limits

- React artifacts that import local files or `@/components/...` need an HTML export.
- React and Tailwind artifacts need an internet connection.
- Design-system code components (`x-import`) become labelled placeholders.
- No Figma equivalent: videos, iframes, masks, clip-path, 3D transforms, CSS colour filters.
- Uneven spacing and multi-row grids keep exact positions instead of auto layout.
- Fonts missing from your Figma are swapped for the closest match and listed after import.
