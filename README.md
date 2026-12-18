# Timor Averbuch

Live at [averbu.ch](https://averbu.ch). Move your pointer over the hands to reveal the chrome. Scroll or select **Scroll** to see the projects. Select **Ask about Timor** to open the local chat in the palm. Select **Back** or your name to return.

## Deployment

Every push to `main` builds the site and publishes it to GitHub Pages at averbu.ch, using [.github/workflows/deploy.yml](.github/workflows/deploy.yml). The workflow runs `npm ci` and `npm run build` on Node.js 22 and publishes `dist/`. `public/CNAME` keeps the custom domain attached.

- The homepage opens at `/`.
- The direct link to the projects ends in `/work/`, and the one to the assistant in `/ask/`. Keep the trailing slash when sharing them.
- Each view has an index.html file, so GitHub Pages serves them directly. No database, API keys or server-side code is needed.
- Keep credits.txt in `public/` for the model, font and software notices.

`npm run build` also writes **Preview.html**, a single offline copy with both fonts, code and artwork embedded. It is ignored by git. It uses a local #work link, so use the hosted /work/ address when sharing your projects. It leaves out Ask, which needs a network connection.

## Web analytics

Open [Cloudflare Web Analytics](https://dash.cloudflare.com/?to=/:account/web-analytics) and select **averbu.ch**. Use **Visits** for incoming visits and **Country** and **Referer** to see where they came from. A visitor can make several visits. Use **Page views** and filter by **Path** to compare views within the site.

| Path | What it shows |
| --- | --- |
| `/` | Home |
| `/work/` | Project list |
| `/ask/` | Chat opened, including a restored conversation |
| `/chat/` | Conversation view after sending a question or choosing a starter |

The first submission replaces the current chat URL so Back still closes chat in one step. Follow-up messages keep the same path. Reloading or sharing `/chat/` opens `/ask/`. Treat conversation views as an estimate of engagement. Navigation back to a conversation can add a view, and content blockers or browsers that miss in-page route changes can undercount it.

Only the production site at `https://averbu.ch` loads the Cloudflare beacon. The app passes fixed paths and keeps messages, answers and IDs out of analytics. The script is configured in `src/analytics.js` with a public site token.

## Edit the site

With Node.js 22.15 or later and npm installed, open a terminal in the folder containing package.json and run these commands.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Save changes to see them in the browser. Press Ctrl+C to stop the development server.

- **src/content.js** contains your name, social destinations, email alias, project titles, dates and links. To add a project, copy an entry to the top of the list and give it a unique id. Use YYYY-MM-DD for the date. A project title links to its website if present, otherwise to its article.
- **src/ask/guide.json** holds the assistant’s public answers, topic list and aliases. Keep the topic list and ordering paired with **src/ask/adapter.gguf**.
- **src/style.css** sets the typography, alignment and responsive spacing.
- **src/art.js** controls the hand positions, brush size and automatic reveal. On touch devices it wanders whenever no finger is down; with a mouse it starts after the cursor rests for 3 seconds (`IDLE_MS`).
- **index.html** contains the browser title, description, icon links and JavaScript-free fallback.
- **public/icon.svg** is the teacup favicon. It shows dark ink on light browser themes and light ink on dark ones. public/favicon.ico (dark ink) and public/apple-touch-icon.png (on white) are fallbacks for browsers and home screens that can't use the SVG.

After editing, run `npm test`, `npm run build` and `npm run preview` to check the production build locally. Commit and push to `main` to publish your changes.

## Ask

The prompt outline and download animation use the background's Bayer grid. A wave fills the prompt as bytes arrive. A one-second chrome glow and a ripple along the outline signal that chat is available. Select **Ask about Timor** to open a text field in the palm. The color reveal pauses and the waves flow around individual messages. The white row below the input identifies the active model and processor or the local guide. Replies use one selection token, so the interface omits a streaming rate.

Send with Enter, use Shift+Enter for a line break, and press Escape to stop a response or close chat.

Scroll within the conversation to read earlier replies. Use the down arrow to return to the newest message. At the first message, scroll up again or pull down on a touchscreen to close chat. The same gesture works on the background. Scrolling the page to the projects reverses the hand animation. Returning to the cover restores the conversation and open palm. Direct visits to /ask/ open the chat as soon as it can answer.

- **Runtime.** [wllama](https://github.com/ngxson/wllama) runs Qwen3 0.6B in the browser using WebGPU or the CPU. Both WebAssembly builds are hosted with the site. Qwen needs HTTPS or localhost, WebAssembly, workers and browser storage. On iOS it uses one download stream, a smaller context and a single CPU thread.
- **Local guide.** If model storage is blocked, chat opens without downloading weights. During a slow iOS download the guide becomes available after three seconds. On any device it can answer during a slow warm-up or after a failure. It matches common questions and project names against the same reviewed answers using src/ask/local.js. It can miss unfamiliar phrasing. Once Qwen finishes warming up, the next question uses Qwen and the conversation stays open. After a failed download or startup, use **Retry Qwen** below the input to try again.
- **Download.** A supported browser begins downloading the 397 MB model from Hugging Face on the first visit, including on phones and metered connections. The 2.3 MB LoRA adapter is served with the site and versioned by its content hash. The origin-private file system caches the base weights and supports resuming a partial transfer. Clearing site data or changing the model revision can trigger another download.
- **History.** First-party cookies named timor_model and timor_chat last up to a year. They reference the cached model revision and the localStorage entry timor.ask.v1. Questions and answers stay on this browser. Use the trash icon and confirm **Clear chat** to remove the conversation while keeping the model.
- **Content.** Qwen selects a single topic. src/ask/guide.js checks the request, handles named topics and resolves short follow-ups against the most recent matching answer. src/ask/Answer.jsx uses links from src/content.js. The model can still misunderstand a question. Only the reviewed public export belongs in this repository. Keep all training inputs and private notes separate.
- **Configuration.** src/ask/config.js sets the pinned GGUF address, and context size. The model host must allow cross-origin requests. The controls and progress indicator are in src/ask/Ask.jsx and src/ask/CallChip.jsx.

## Training

[Training and export instructions](training/README.md) cover the local review process, an offline fictional example, the single-GPU LoRA job and verification of its GGUF export. Supply your own private data directory outside the checkout. The website build has no dependency on training data, Python or a cluster.

## Artwork

The website uses 61 transparent WebP frames in public/frames, rendered from the rigged Blender scene. src/sequence.js plays them in either direction and keeps a rolling window of decoded images. src/gap.js supplies the split positions between the hands. Update those bounds if replacing the artwork. The animation respects reduced motion.

The sculpture adapts [The Creation of Adam by Loïc Norgeot](https://sketchfab.com/3d-models/the-creation-of-adam-4d1727c7b83e4e6284bbadb63dbb537e) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The dither and reveal effects are adapted from React Bits. Full credits, including the model and software behind Ask, are in [public/credits.txt](public/credits.txt).
