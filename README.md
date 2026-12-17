# Timor Averbuch

Live at [averbu.ch](https://averbu.ch). Move your pointer over the hands to reveal the chrome. Scroll or select **Scroll** to see the projects. Select **Back** or your name to return.

## Deployment

Every push to `main` builds the site and publishes it to GitHub Pages at averbu.ch, using [.github/workflows/deploy.yml](.github/workflows/deploy.yml). The workflow runs `npm ci` and `npm run build` on Node.js 22 and publishes `dist/`. `public/CNAME` keeps the custom domain attached.

- The homepage opens at `/`.
- The direct link to the projects ends in `/work/`. Keep the trailing slash when sharing it.
- Both views have an index.html file, so GitHub Pages serves them directly. No database, API keys or server-side code is needed.
- Keep credits.txt in `public/` for the model, font and software notices.

`npm run build` also writes **Preview.html**, a single offline copy with the font, code and artwork embedded. It is ignored by git. It uses a local #work link, so use the hosted /work/ address when sharing your projects.

## Edit the site

With Node.js and npm installed, open a terminal in the folder containing package.json and run these commands.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Save changes to see them in the browser. Press Ctrl+C to stop the development server.

- **src/content.js** contains your name, social destinations, email alias, project titles, dates and links. To add a project, copy an entry to the top of the list and give it a unique id. Use YYYY-MM-DD for the date. A project title links to its website if present, otherwise to its article.
- **src/style.css** sets the typography, alignment and responsive spacing.
- **src/art.js** controls the hand positions, brush size and automatic reveal. On touch devices it wanders whenever no finger is down; with a mouse it starts after the cursor rests for 3 seconds (`IDLE_MS`).
- **index.html** contains the browser title, description, icon links and JavaScript-free fallback.
- **public/icon.svg** is the teacup favicon. It shows dark ink on light browser themes and light ink on dark ones. public/favicon.ico (dark ink) and public/apple-touch-icon.png (on white) are fallbacks for browsers and home screens that can't use the SVG.

After editing, run `npm run build` and `npm run preview` to check the production build locally. Commit and push to `main` to publish your changes.

## Artwork

The website uses public/hands-polished.png, a transparent 4096 × 1440 render. The editable Blender scene (Chrome Hands.blend, made with Blender 4.5 and Cycles) is kept outside this repository. See public/credits.txt for the model credits. If you replace the image, keep its proportions and fingertip gap aligned with the original.

The sculpture adapts [The Creation of Adam by Loïc Norgeot](https://sketchfab.com/3d-models/the-creation-of-adam-4d1727c7b83e4e6284bbadb63dbb537e) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The dither and reveal effects are adapted from React Bits. Full credits are in [public/credits.txt](public/credits.txt).
