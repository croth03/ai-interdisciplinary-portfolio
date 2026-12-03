# AI for Interdisciplinary Design Portfolio

A static interactive portfolio built with HTML, CSS, and JavaScript. It is designed to run without a backend and to deploy under a GitHub Pages repository subdirectory.

## Pages

- `index.html` — interactive name-painting homepage and project navigation
- `depth-perception.html` — Depth Perception game-design showcase
- `album.html` — Album Art — Seasons of Solitude
- `workspace.html` — 2035 Creative Workspace
- `final-project.html` — Portfolio as Interface final-project case study

## Portfolio styles

The experience switcher offers three coordinated presentations without duplicating the project content:

- **Editorial** — a restrained black-and-white layout with clean typographic letter surfaces
- **Canvas Gallery** — hanging canvases, framed project paintings, and painterly image reveals
- **Ultra Modern** — ombré color tiles, a geometric letter system, straight-line pen marks, shapes, and repeating patterns

Background and text settings are remembered independently for each style in the browser. The selected style follows the visitor onto project pages.

## Local preview

The painting canvas loads and exports image assets, so preview the project through a small local web server rather than opening the HTML files directly from the filesystem.

From the `web` directory, run either:

```powershell
py -m http.server 8000
```

or, if `py` is unavailable:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000/`.

## GitHub Pages deployment

1. Commit the complete `web` directory to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the branch containing the site and the folder where these files live.
5. Save and wait for GitHub Pages to publish the site.

All links and asset paths are relative, so the site works when GitHub Pages hosts it beneath a repository subdirectory.

## Painting controls

- Editorial and Canvas Gallery provide Pencil and Brush tools.
- Ultra Modern replaces paint textures with Pen, Shapes, and Patterns.
- Select color directly from the photographic palette or the ombré swatches; Black and White remain available in every style.
- Click or tap to place a mark, drag to draw or repeat, and use Undo to remove the previous action.
- Focus the name surface for keyboard mode. Arrow keys move the cursor; Space or Enter places a mark; Shift + Arrow draws or repeats; R chooses Random; [ and ] change size; Ctrl + Z undoes; Delete resets; Escape exits.

Painting is stored in `sessionStorage`, so it remains when navigating among the three pages in the same browser tab.

## Assets

The original project assets remain at the project root and are referenced without renaming:

- `Paint Splatter and Brush Stroke Asset Sheet.png` — transparent 5×4 sheet containing 10 splatters and 10 brush strokes; the browser crops the 20 cells at runtime
- `aLbum_cover.png`, `aLbum_CD.png`, `aLbum_record.png`
- `wOrkspace_1080p upscaled.mp4`
- `wOrkspace_Entrance.png`, `wOrkspace_Commons.png`, `wOrkspace_Contact_Sheet.png`

Theme treatments, supporting backgrounds, interface imagery, and final-project documentation are organized under `assets/`. The site does not require external JavaScript libraries.
