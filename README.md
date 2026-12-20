# Yuga

**WIP centralised, interconnected, super versatile and cross-platform workspace with local AI ("Everything App")**

- WIP local AI integration (terminal, qwen3-4b/-8b)
- canvas with vector and presentation functionality (like figma designer, miro, freeform, powerpoint & prezi combined)
- text documents (like google docs)
- widgets in canvas & text (many many widgets, from websites to places to stocks to chess & 3D-graph)
- pixel IMP (like paint.net)
- video & audio editor
- maps with live navigation
- code editor
- 3D CAD with 3D printing slicer
- WIP tasks
- WIP calendar
- WIP e-mail
- WIP databases
- graph view (like obsidian)
- interconnection & links
- file manager with trash bin

### todo
- better connection node unwinding in canvas
- 3D app polishing (slicer, construction planes, general features)
- snapping & geometry tools in canvas & 3D app
- more effects in pixel IMP
  - AI based effects
  - more distortion effects
- community extensions
- mobile device compatibility, apps
- multiple accounts, comments, chats, video calls, guests: live polls, quizzes, forms
- AI API keys addable

### ideas
- (notebooklm inspired) learning features
- game/learningapp creation sandbox

WIP means it's in a very early stage of development. To be exact, everything is unfinished and WIP.

The goal is to make it hostable (RaspberryPi, Cloudflare, etc.) AND/OR local (like Obsidian).

I heard about Odysseus AI after the idea of this came up, some later features are inspired by it. I promise Yuga is or will be better though.

Yuga is a name for eras in Hindu mythology, I picked it because it articulates the organisation (everything is planned) and routine (history repeats itself) aspect. I'm not fully convinced this is a good name, as it is too similar to Yoga. I also thought about Gita (poem), pointing out the creative aspect, which is too similar to Git though and is the abbreviation of the Bhagavad Gita, an extremely popular Hindu text, that's why I stucked with Yuga.

*vibecoded with* **DeepSeek V4.1 Flash 1017 high** *,* **Muse Spark 1.3** *&* **DeepSeek V4.1 Flash 1214 balanced** *using Freebuff CLI*

### run

The UI is React/Vite. The local server (mail IMAP/SMTP bridge, stock proxy,
static hosting) is Rust in `server-rs/`.

- dev: `npm run server` (Rust API on 8788, needs Rust; see `server-rs/README.md`)
  and `npm run dev` (Vite on 5173, proxies `/api` to the Rust server)
- build and serve: `npm run build`, then `npm start` (Rust serves `dist` on 4173)
- setup for Cloudflare, local, Docker, Raspberry Pi and Tailscale: see [`SETUP.md`](SETUP.md)
- local Raspberry Pi backend details: see [`docs/LOCAL_BACKEND.md`](docs/LOCAL_BACKEND.md); `npm run local` starts the local HTTP/SQLite server on 4173