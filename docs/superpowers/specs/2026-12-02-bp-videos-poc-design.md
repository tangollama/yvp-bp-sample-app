# BibleProject Videos on YouVersion Platform: PoC Design

Date: 2026-12-02
Status: draft for approval (builder check done)

## Intent

BibleProject (BP) is partnering with YouVersion to deliver BP videos through the YouVersion Platform API. This proof of concept is a showcase for the developers and ministry teams who could use BP resources through that API. Success means a viewer thinks "I could build that" and sees three concrete patterns worth copying: reading Scripture with videos, embedding videos anywhere, and a modern swipe-through video experience.

## Goals

- One mobile-first, desktop-friendly web app with three surfaces:
  1. **Read + Search**: read any passage in a licensed Bible, with related BP videos shown alongside. One search box returns verses and videos together.
  2. **Embed builder**: pick a passage and language, preview a drop-in `<bp-video>` tag live, and copy the snippet.
  3. **Swipe feed**: swipe up through BP videos related to a passage, in a vertical full-screen feed.
- Real data only: live YouVersion API, real BP footage, real Bible text.
- Multilingual: English, Spanish, Portuguese and French video catalogs, each paired with a Bible in the same language.
- Code clean enough that partner developers can read it as a reference.

## Non-goals

- User accounts, sign-in, highlights, notes or saved progress.
- A production backend, analytics or SEO.
- Native mobile apps.
- Making new vertical video. The feed adapts the existing landscape videos.
- Full test coverage. This is a PoC; test only the logic that matters (see Testing).

## Anti-goals (a failure even if it works)

- Looks like a generic API demo instead of something inspiring.
- Copies BP or YouVersion branding in a way that could pass as an official product. Visuals are inspired by BP's style but clearly labeled as a sample app.
- Shows Bible text without its copyright attribution.
- Breaks under the API's rate limit because of request fan-out.

## Constraints and API facts (verified 2026-12-02)

- Base URL `https://api.youversion.com/v1`, header `X-YVP-App-Key`. App keys are meant for client apps, so the key lives in the browser (in `.env` as `VITE_YVP_APP_KEY`, gitignored).
- BP organization id `6a4552c4-96eb-4df9-aa89-b2cae8db310d`.
- Catalog via `GET /v1/videos` with `Accept-Language`: en 215, es 196, pt 177, fr 83. All landscape, 3–12 minutes long.
- 208 of the 215 English videos have `passage_ids` (USFM, mixed granularity: `PSA`, `GEN.1`, `GEN.1.26`, `MAT.13.31-32`), covering 74 books.
- There is no "videos for this passage" endpoint. The app pages the whole catalog (3 requests per language) and builds a passage index on the client.
- Video `id` changes on every response, so it can't be stored. The stable key, within one language, is `{lang}:{n}` using the legacy video number in the HLS URL path (`/legacy/videos/videos/{n}/{lang}/playlist.m3u8`). If that pattern is missing (12 English videos), fall back to the asset UUID in the thumbnail or HLS path.
- Only 26 videos have `playback_preview_sources` (mp4 clips).
- Other languages are tagged too: es 183/196, pt 156/177, fr 82/83 have `passage_ids`. So a per-language passage index works the same way as English.
- The legacy video number is NOT a reliable cross-language link. Only 12 of the 215 English videos lack it, but Portuguese uses entirely different numbers (0 shared with English). Spanish shares 78 and French 70. Cross-language pairing is therefore done by passage, never by video number.
- HLS (`playback_sources`, format `hls`) and thumbnails are served from `cdn.youversion.com` with `Access-Control-Allow-Origin: *` and need no key. Playback uses hls.js, or native HLS on Safari/iOS.
- `search-videos` matches titles only ("forgiveness" returns 0). `search-unified` is topical and returns verse references and video ids, but no text or details. Its video results are sparse ("forgiveness" en: 0 videos, "perdón" es: 0, "criação" pt: 10). Its ids do resolve through `GET /v1/videos/{id}` in the same language.
- 18 BP playlists exist (How To Read The Bible, Torah Series, Word Studies, ...).
- Default Bibles: en 3034 (BSB), es 128 (NVI-S), pt 129. French has no `default_bible_id`, so the app uses 93 (LSG). All of these return passages.
- Bible text must show the version's `copyright`, falling back to `promotional_content`.
- 429 responses are plain text with no CORS headers. Cache aggressively and never fetch per verse.

## Approaches considered

- **A. React app (chosen).** A Vite + React + TypeScript single-page app using `@youversion/platform-core` (and React SDK components where they help, such as Bible text rendering), plus hls.js. The embed is a separate web-component bundle in the same repo. Static hosting. Chosen because it's the fastest route to a polished result, and partner developers will recognize the code from YouVersion's own SDK examples.
- **B. Next.js with server routes.** Key and cache on a server, server rendering for share links. Not chosen: more moving parts and hosting, with no payoff for an inspiration demo.
- **C. Plain web components first.** The most framework-neutral reference for partners. Not chosen: hand-building the screens is slower. The embed is still a web component, so partners get that benefit where it matters.

## Design

### Data layer (`src/api/`)

- A thin client over `@youversion/platform-core` where the SDK covers an endpoint, and `fetch` with the same header where it doesn't (videos, playlists, unified search).
- **Catalog loader:** for the active language, page `GET /v1/videos` to the end. Normalize each video to `{ key, title, description, passages: ParsedRef[], runtime, thumbnail, hls, preview?, shareUrl, lang }`. Cache in memory and in `localStorage` with a 12-hour TTL, wrapped in try/catch.
- **Passage index:** parse every USFM ref into `{ book, chapterStart, verseStart?, chapterEnd, verseEnd? }`, where a book-only ref covers the whole book. `relatedVideos(ref)` scores each video:
  1. exact or overlapping verse range
  2. same chapter
  3. a book-level tag for the same book
  4. other refs in the same book

  Ties go to the more specific match, then the shorter runtime.
- **Search (builder check, my call):** `search-unified` alone returns too few videos, so video results merge three sources, deduped by stable key:
  1. `search-unified` video ids, resolved through `GET /v1/videos/{id}` and matched to the catalog by stable key
  2. `search-videos` title matches
  3. client-side keyword match over the cached catalog's titles and descriptions

  Verses come from `search-unified`, with text fetched lazily for at most the top 10.
- **Language state:** a single `lang` drives `Accept-Language`, the catalog, and the paired Bible id (table above). Languages offered: en, es, pt, fr.
- **Rate-limit handling (builder check, my call):** no numeric limit is published, so stay frugal:
  - All requests go through one de-duplicating cache: in-flight promises are shared and responses are kept in memory.
  - Catalogs are also stored in `localStorage`.
  - The embed bundle shares one catalog load per page and per language across every `<bp-video>` on it.
  - Feed verse text is fetched only for the visible card and the next one.
  - Honor `Retry-After` once, then show a friendly retry state. Treat a 204 as an empty result.
  - A build-time snapshot is not used: live data was a goal, and the cache makes it unnecessary.

### Surface 1: Read + Search (home, `/read/:ref?`)

- A top bar with the search box, language picker and Bible version label.
- Passage navigation: book and chapter picker, and previous/next chapter. Default `GEN.1`.
- **Mobile:** Bible text first, with a horizontal "Videos for this passage" strip under the chapter heading. Tapping a video opens the player sheet.
- **Desktop:** text on the left, a sticky video rail on the right.
- Each video card shows the thumbnail, title, runtime and the matched passage chip ("Genesis 1:26–28"). A "Swipe through these" button opens the feed seeded with this passage.
- **Player sheet:** HLS player, title, description, passage chips linking back to the reader, and the BP share link.
- **Search results:** a query routes to `/search?q=`, showing a Videos section (cards) and a Verses section (reference, text, link to the reader). If the query parses as a reference ("John 3"), go straight to the reader.
- Attribution: the version copyright appears under the passage text.

### Surface 2: Embed builder (`/embed`)

- Controls: passage (reference input with validation), language, display variant (card / inline player / compact), and an option to show the verse text.
- **Live preview:** renders the real `<bp-video>` element on the page, plus a side-by-side "same passage, another language" preview. The language variant shows the best-scoring video for the same ref in that language's catalog, with the paired Bible's text of the ref. It can be a different video than the English one; the UI says "same passage", not "same video".
- **Snippet panel:** a copyable script tag plus element, e.g.
  ```html
  <script type="module" src="https://<host>/bp-video.js"></script>
  <bp-video ref="JHN.3" lang="es" variant="card" show-text app-key="YOUR_APP_KEY"></bp-video>
  ```
  The snippet always contains the `YOUR_APP_KEY` placeholder, never the real key.
- **Licensing note (from the engineer):** every developer account must accept the BP video license at https://platform.youversion.com/platform/licenses before its key returns BP videos. The snippet panel says this next to the key placeholder, with that link.
- **Empty-catalog state:** if `<bp-video>` gets a 204 or empty catalog, it shows a short message saying the key needs the video license, with that link, instead of rendering nothing.
- **The `<bp-video>` element** (`src/embed/`, built as a separate library bundle):
  - Vanilla custom element with shadow DOM, no React dependency.
  - Includes its own copy of the passage-index logic, shared source with the app.
  - Lazy-loads hls.js on play.
  - Renders the best match for `ref`. If nothing matches, it shows a link to the reader instead of an error.

### Surface 3: Swipe feed (`/feed/:ref`)

- Full-height vertical feed using CSS scroll-snap. The video in view plays and the rest pause (IntersectionObserver).
- **Card layout (approved by the engineer from a mockup, 2026-12-02; option B, "video + reading panel"):**
  - solid dark card background, no blurred backdrop
  - 16:9 video pinned near the top, below a small safe-area gap, with a "tap to unmute" pill over its top-right corner
  - under the video: the passage chip and runtime, the title, then up to about 6 lines of the matched verse text in serif type from the paired Bible
  - two buttons: "Watch full" (primary, opens the full HLS player) and "Read <passage>" (the reader at that ref)
  - Reference mockup: `.superpowers/brainstorm/*/content/swipe-card.html`
- Playback in the feed is muted autoplay, with a tap-to-unmute control.
  - The 26 videos with a preview clip use the mp4 preview.
  - The rest start the HLS stream from the beginning.
- Order follows the related-videos score for the seed ref. When that runs out, continue with same-book videos, then catalog order. (Playlist fallback dropped at planning, 2026-12-02: playlist entries are per-response opaque ids, so finding which playlist holds a video would cost about 200 extra requests.) The feed has no end within a session (it loops through the related set with a "you've seen these" divider).
- Swipe up and down on touch; arrow keys and the mouse wheel on desktop.

### Visual direction (builder's call within these lines)

- Mobile-first. Generous whitespace, strong serif headings for Scripture (YouVersion's Untitled Serif via the Fonts API stylesheet, as the docs require), clean sans for UI.
- Inspired by BP's warm, illustrated style without using BP or YouVersion logos as app branding. Footer: "Sample app built on the YouVersion Platform. Videos © BibleProject."
- Dark mode supported.

### Testing

- Unit tests (Vitest) for the USFM parser, overlap scoring, stable-key extraction and catalog normalization, using a small fixture copied from the real `/v1/videos` response shape. Fixtures contain only public video metadata, never personal data.
- A manual check of all three surfaces on a phone-sized viewport and on desktop, including Safari native HLS.

## Hosting

Local only for now (`npm run dev` / `npm run preview`). The embed script's base URL is a build-time setting (`VITE_EMBED_BASE_URL`, default the local dev origin). Deployment is out of scope; deploying anywhere on bibleproject.com counts as production and needs a separate decision.

## Left to the builder

- Component library and styling approach (Tailwind or CSS modules are both fine).
- Exact route library, state management and folder layout.
- Visual polish details within the direction above.
- Whether to use React SDK components or plain `fetch` for any given call.
