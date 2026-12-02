# Scripture + Video

A sample app showing what developers can build with BibleProject videos on the YouVersion Platform. It pairs videos with the Bible passages they cover, in English, Spanish, Portuguese and French.

## Surfaces

- **Read + Search** (`/read/:ref`, `/search`): read a chapter with related videos alongside; search passages, videos and keywords together.
- **Swipe feed** (`/feed/:ref`): a vertical, swipeable feed of videos for a passage.
- **Embed builder** (`/embed`): configure and preview the `<bp-video>` web component and copy its snippet.
- **`<bp-video>` web component**: a standalone embed any site can drop in (see below).

## Setup

Requires Node 24 (developed on v24.21.0).

```sh
npm install
cp .env.example .env
```

1. Get an app key at https://platform.youversion.com and set `VITE_YVP_APP_KEY` in `.env`.
2. Accept the BibleProject video license for your developer account at https://platform.youversion.com/platform/licenses. Without it the video list is empty.
3. `npm run dev`, then open http://localhost:5173.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm test` | Vitest unit tests |
| `npm run build` | Type-check and build the app to `dist/` |
| `npm run preview` | Serve the built app |
| `npm run build:embed` | Build the `<bp-video>` bundle to `dist-embed/` |

`npm run build` inlines the real `VITE_YVP_APP_KEY` from `.env` into the JavaScript in `dist/`. That is normal for a client-side Vite app (the browser sends the key on every request), but it means `dist/` must not be shared or deployed publicly with your key in it. The `<bp-video>` bundle in `dist-embed/` contains no key; the embedding page supplies `app-key`.

## Embed

```html
<script type="module" src="https://your-host.example/bp-video.js"></script>

<bp-video
  ref="JHN.1"
  lang="en"
  variant="card"
  show-text
  app-key="YOUR_APP_KEY"
></bp-video>
```

| Attribute | Values | Notes |
| --- | --- | --- |
| `ref` | USFM reference, e.g. `JHN.1` or `JHN.1.1-5` | Passage to find a video for |
| `lang` | `en`, `es`, `pt`, `fr` | Defaults to `en` |
| `variant` | `card`, `inline`, `compact` | Layout. `compact` is a one-line row (thumbnail + title) that opens the player beneath it |
| `show-text` | boolean attribute | Also show the Bible text, with its copyright attribution. Works with every variant; with `compact` the text and attribution sit beneath the row |
| `app-key` | your app key | Required |

Every variant ends with a "Videos © BibleProject" credit. Bible text only appears when both the passage and its Bible (for the copyright line) load; if either fails, the text block is left out rather than shown without attribution.

States the element can show: no matching video, license needed (links to the license page), missing `app-key`, and a busy message with a Retry button when rate limited.

Run `npm run build:embed` first. While `npm run dev` is running, the dev server then serves the built files from `dist-embed/` at its origin root, so the builder's default snippet URL `http://localhost:5173/bp-video.js` works as-is (rebuild the embed after changing `src/embed/`). To host elsewhere, copy both files in `dist-embed/` (`bp-video.js` and the hashed hls chunk `hls-*.js`) into the same directory, since the player loads hls.js lazily, and set `VITE_EMBED_BASE_URL` to that directory's URL; the embed builder uses it (default `http://localhost:5173`) as the base URL in the snippet it generates. The key in the snippet is visible to page visitors, so use a key intended for client-side use.

## How it works

- The video catalog is paged once per language and cached for 12 hours in localStorage.
- Passage matching uses each video's `passage_ids`; there is no "videos by passage" endpoint.
- Video ids change per response, so a stable key is derived from the legacy video number.
- Search merges search-unified, search-videos and a local keyword match.
- hls.js is used whenever MediaSource exists; native HLS is only used without MSE (for example iOS).
- Bible text always shows its copyright attribution.
- Untitled Serif is loaded through the YouVersion Fonts API.

## Languages and paired Bibles

| Language | Bible | ID |
| --- | --- | --- |
| en | BSB | 3034 |
| es | NVI-S | 128 |
| pt | Portuguese Bible | 129 |
| fr | LSG | 93 |

## Notes

This is a sample app, not an official BibleProject or YouVersion product. The footer reads: "Sample app built on the YouVersion Platform. Videos © BibleProject." It runs locally only; there is no deployment.
