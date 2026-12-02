# BibleProject Videos PoC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a mobile-first React web app (Read + Search, Embed builder, Swipe feed) and a standalone `<bp-video>` web component that show BibleProject videos through the YouVersion Platform API.

**Architecture:** A framework-free data layer in `src/api/` holds the HTTP cache, catalog loading, USFM parsing, passage matching and search. Both the React app (`src/app/`) and the vanilla custom element (`src/embed/`) import it. Vite builds the app as a single-page app and the embed as a separate ES-module library bundle (`bp-video.js`).

**Tech Stack:** Vite 5, React 18, TypeScript 5, react-router-dom 6, hls.js 1.5, Vitest + happy-dom, plain CSS modules.

**Spec:** `docs/superpowers/specs/2026-12-02-bp-videos-poc-design.md`

## Global Constraints

- API base `https://api.youversion.com/v1`; header `X-YVP-App-Key`; key from `import.meta.env.VITE_YVP_APP_KEY` (`.env`, gitignored; commit `.env.example` with `VITE_YVP_APP_KEY=` and `VITE_EMBED_BASE_URL=http://localhost:5173`).
- Plan decision (spec "left to builder"): every call goes through `src/api/http.ts` using `fetch`, not `@youversion/platform-core`. That gives one cache and one rate-limit policy for both the app and the embed.
- BP organization id `6a4552c4-96eb-4df9-aa89-b2cae8db310d`.
- Languages: `en`, `es`, `pt`, `fr`. Paired Bibles: en 3034 (BSB), es 128 (NVI-S), pt 129, fr 93 (LSG).
- Video `id` is never stored or used as a key. The stable key is `{lang}:{n}` from `/legacy/videos/videos/{n}/{lang}/playlist.m3u8`, falling back to `{lang}:{uuid}` from the asset UUID in the thumbnail or HLS URL.
- Catalog cache: in memory plus `localStorage`, TTL 12 hours, every storage access in try/catch.
- 204 means empty. 429: wait `Retry-After` seconds once, then throw `RateLimitError`. Never call `.json()` on a 429 body.
- Bible text always shows the version `copyright`, falling back to `promotional_content`.
- Scripture font: Untitled Serif from `https://api.youversion.com/v1/fonts/1/stylesheet?app_key=<key>`. Never self-host it.
- No BP or YouVersion logos as app branding. Footer text exactly: "Sample app built on the YouVersion Platform. Videos © BibleProject."
- Embed snippets always contain `app-key="YOUR_APP_KEY"`, never the real key, plus a note linking https://platform.youversion.com/platform/licenses.
- Test fixtures contain only public video metadata. No personal data.
- Local only. No deploy tasks.
- Not a git repo yet: Task 1 runs `git init`. Commit steps need the engineer's go-ahead for the first commit.

## Review Focus

1. **Cross-chapter refs** (`JHN.3.16-4.2`, or typed "John 3:16-4:2"): the passage API returns 404 for them. Clamp verse-text fetches to the starting chapter, and keep matching on the full range. Test in Task 3 (`clampForFetch`).
2. **A passage no video matches** (e.g. `OBA.1`, any ref in a book with zero tags): the reader rail shows an empty state with a link to search; the feed falls back to same-book, then whole-catalog order; the embed shows a "Read this passage" link. Test in Task 3 (`relatedVideos` returns `[]`, never throws) and Task 9 (feed fallback).
3. **localStorage unavailable or full** (private mode, quota): everything works from memory. Test in Task 5 with a throwing `Storage` stub.
4. **A 429 mid-session:** one wait-and-retry, then a friendly "Busy, try again" state, never a blank screen or an uncaught TypeError. Test in Task 4.
5. **A ref with no video in the chosen language** (French has 83 videos): the embed language preview says "No French video for this passage yet" and still shows the French verse text. Test in Task 10 (element renders the fallback).

---

## File Structure

```
.env.example  .gitignore  index.html  package.json  tsconfig.json
vite.config.ts            # app build + vitest config
vite.embed.config.ts      # library build -> dist-embed/bp-video.js
src/api/
  types.ts        # Video, ParsedRef, Lang, Bible, SearchResult
  config.ts       # API_BASE, BP_ORG_ID, BIBLE_BY_LANG, LANGS, CATALOG_TTL_MS
  books.ts        # USFM book order, chapter counts, English names + aliases
  usfm.ts         # parseRef, formatRef, parseHumanRef, clampForFetch, refContains
  normalize.ts    # stableKey, normalizeVideo
  match.ts        # scoreMatch, relatedVideos
  http.ts         # createClient: dedupe cache, 204, 429, errors
  storage.ts      # safeGet/safeSet with TTL
  catalog.ts      # loadCatalog
  bibles.ts       # getBible, getPassage, loadBookNames, attribution
  search.ts       # searchAll
src/app/
  main.tsx  App.tsx  app.css
  state/LangContext.tsx    # lang, bibleId, client, catalog, bookNames
  components/ TopBar.tsx  HlsVideo.tsx  PlayerSheet.tsx  VideoCard.tsx  VideoRail.tsx  Footer.tsx  ErrorState.tsx
  pages/ ReadPage.tsx  SearchPage.tsx  FeedPage.tsx  EmbedPage.tsx
src/embed/
  bp-video.ts     # custom element
  index.ts        # defines element; library entry
tests/
  fixtures/videos.sample.json   # 6 trimmed real video records (see Task 2)
  api/*.test.ts  embed/*.test.ts
```

---

### Task 1: Scaffold and USFM parsing

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore` (`node_modules`, `dist*`, `.env`, `.superpowers/`), `.env.example`, `src/api/types.ts`, `src/api/config.ts`, `src/api/books.ts`, `src/api/usfm.ts`
- Test: `tests/api/usfm.test.ts`

**Interfaces:**
- Produces:
  - `type Lang = 'en'|'es'|'pt'|'fr'`
  - `interface ParsedRef { book: string; chapterStart?: number; verseStart?: number; chapterEnd?: number; verseEnd?: number }` (book-only means no chapter fields)
  - `parseRef(usfm: string): ParsedRef | null`
  - `formatRef(r: ParsedRef, bookName: (book: string) => string): string`, using an en dash for ranges
  - `toUsfm(r: ParsedRef): string`
  - `parseHumanRef(input: string): ParsedRef | null`, English names and aliases only
  - `clampForFetch(r: ParsedRef): string` returns a USFM string the passage API accepts
  - `refContains(outer: ParsedRef, inner: ParsedRef): boolean`
  - `refsOverlap(a: ParsedRef, b: ParsedRef): boolean`
  - `BOOKS: { id: string; name: string; chapters: number; aliases: string[] }[]` (66 Protestant books; also accept the deuterocanon ids TOB, JDT, 1MA, 2MA, WIS, SIR, BAR in `parseRef`)
  - `config.ts` exports the Global Constraints constants

- [ ] **Step 1: Scaffold.** Run `git init`, then `npm create vite@5 . -- --template react-ts`. Add `react-router-dom@6 hls.js@1.5` and dev deps `vitest happy-dom @types/node`. Set `test: { environment: 'happy-dom' }` in `vite.config.ts` and add a `"test": "vitest run"` script.
- [ ] **Step 2: Write failing tests** in `tests/api/usfm.test.ts`:

```ts
expect(parseRef('PSA')).toEqual({ book: 'PSA' })
expect(parseRef('GEN.1')).toEqual({ book: 'GEN', chapterStart: 1, chapterEnd: 1 })
expect(parseRef('GEN.1.26')).toEqual({ book:'GEN', chapterStart:1, verseStart:26, chapterEnd:1, verseEnd:26 })
expect(parseRef('MAT.13.31-32')).toEqual({ book:'MAT', chapterStart:13, verseStart:31, chapterEnd:13, verseEnd:32 })
expect(parseRef('JHN.3.16-4.2')).toEqual({ book:'JHN', chapterStart:3, verseStart:16, chapterEnd:4, verseEnd:2 })
expect(parseRef('nonsense')).toBeNull()
expect(clampForFetch(parseRef('JHN.3.16-4.2')!)).toBe('JHN.3.16')
expect(clampForFetch(parseRef('PSA')!)).toBe('PSA.1.1-3')
expect(clampForFetch(parseRef('GEN.1')!)).toBe('GEN.1.1-3')
expect(parseHumanRef('John 3')).toEqual(parseRef('JHN.3'))
expect(parseHumanRef('1 cor 13:4-5')).toEqual(parseRef('1CO.13.4-5'))
expect(parseHumanRef('forgiveness')).toBeNull()
expect(formatRef(parseRef('GEN.1.26-28')!, b => b==='GEN'?'Genesis':b)).toBe('Genesis 1:26–28')
expect(refsOverlap(parseRef('EXO.20')!, parseRef('EXO.20.13')!)).toBe(true)
expect(refsOverlap(parseRef('EXO.20.1-3')!, parseRef('EXO.20.13')!)).toBe(false)
expect(refContains(parseRef('PSA')!, parseRef('PSA.23.1')!)).toBe(true)
```

- [ ] **Step 3: Run** `npm test -- usfm`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement** `books.ts` and `usfm.ts`. Compare refs as `(chapter, verse)` tuples, with a missing verse meaning the whole chapter (verse 1 to verse ∞).
- [ ] **Step 5: Run** `npm test -- usfm`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: scaffold app and USFM parsing`.

### Task 2: Video normalization and stable keys

**Files:**
- Create: `src/api/normalize.ts`, `tests/fixtures/videos.sample.json`
- Test: `tests/api/normalize.test.ts`

**Interfaces:**
- Consumes: `parseRef`, `Lang`
- Produces:
  - `interface Video { key: string; title: string; description: string; passages: ParsedRef[]; rawPassages: string[]; runtime: number; thumbnail: string; hls: string; preview?: string; shareUrl: string; lang: Lang }`
  - `stableKey(raw: RawVideo, lang: Lang): string`
  - `normalizeVideo(raw: RawVideo, lang: Lang): Video | null` (null when there's no HLS source)
  - `type RawVideo` matches the API Video object

- [ ] **Step 1: Build the fixture.** Fetch `GET /v1/videos?page_size=99` with the dev key and keep 6 records:
  - one with a preview (e.g. "6th Commandment: Do Not Kill")
  - one book-only tag ("The Book of Psalms")
  - one with `passage_ids: []` ("Plot")
  - one Spanish record (fetched with `Accept-Language: es`)
  - two more ordinary English records

  Also add one hand-edited copy of a record whose HLS URL lacks `/legacy/videos/videos/` (to cover the fallback).
- [ ] **Step 2: Write failing tests:**
  - the stable key of the "6th Commandment" record matches `/^en:\d+$/`
  - the hand-edited record's key matches `/^en:[0-9a-f-]{36}$/`
  - stable keys are equal for two fetches of the same record that differ only in `id` (copy the record and change `id`)
  - `normalizeVideo(plot).passages` equals `[]`
  - the Psalms record has `passages[0]` equal to `{ book:'PSA' }`
  - `preview` is set only on the preview record
  - unparseable `passage_ids` are dropped, not thrown
- [ ] **Step 3: Run** `npm test -- normalize`. Expected: FAIL.
- [ ] **Step 4: Implement** `normalize.ts`. `hls` is the first `playback_sources` entry with `format === 'hls'`; `preview` is the first `playback_preview_sources` entry with `format === 'mp4'`.
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: normalize videos with stable keys`.

### Task 3: Passage matching

**Files:**
- Create: `src/api/match.ts`
- Test: `tests/api/match.test.ts`

**Interfaces:**
- Consumes: `Video`, `ParsedRef`, `refsOverlap`, `refContains`
- Produces:
  - `scoreMatch(video: Video, target: ParsedRef): { score: number; matched: ParsedRef } | null`
  - `relatedVideos(catalog: Video[], target: ParsedRef, opts?: { limit?: number }): { video: Video; matched: ParsedRef; score: number }[]`

Scores per video passage (keep the max):

| Score | Condition |
|---|---|
| 4 | verse-level overlap: both sides have verses and the ranges overlap |
| 3 | same chapter: a chapter-level tag, or the target is a chapter |
| 2 | book-level tag for the target's book |
| 1 | any other ref in the same book |
| 0 | otherwise (excluded) |

Sort by score descending, then specificity descending (verse span ascending; book-only last), then `runtime` ascending.

- [ ] **Step 1: Write failing tests** with in-test `Video` stubs:
  - target `EXO.20`: a `EXO.20.13` video scores 4 (a verse tag inside a chapter target counts as verse overlap), `EXO.20` scores 3, `EXO` scores 2, `EXO.3` scores 1, `GEN.1` is excluded
  - `relatedVideos` order for target `EXO.20.13`: the `EXO.20.13` video comes before `EXO.20.1-17`, which comes before `EXO`
  - equal scores sort by shorter runtime
  - target `OBA.1` with no Obadiah videos returns `[]`
  - an empty catalog returns `[]`
  - `matched` is the passage that produced the score
- [ ] **Step 2: Run** `npm test -- match`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: score videos against passages`.

### Task 4: HTTP client

**Files:**
- Create: `src/api/http.ts`
- Test: `tests/api/http.test.ts`

**Interfaces:**
- Produces:
  - `createClient(opts: { appKey: string; base?: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void> }): Client`
  - `interface Client { get<T>(path: string, opts?: { lang?: Lang; query?: Record<string, string | string[]> }): Promise<T | null> }` (null on 204)
  - `class ApiError extends Error { status: number }`
  - `class RateLimitError extends ApiError`

Behavior:
- The cache key is `lang + path + sorted query`. In-flight and resolved promises are kept in a `Map`, and a rejected promise is evicted.
- Array params are encoded as repeated `name[]=v`.

- [ ] **Step 1: Write failing tests** with a mocked `fetchImpl`:
  - the request has an `X-YVP-App-Key` header and, for `lang:'es'`, `Accept-Language: es`
  - two concurrent identical `get` calls produce one fetch
  - a 204 resolves `null`
  - a 429 with `Retry-After: 2` then a 200 calls `sleep(2000)` once and resolves the data
  - 429 twice rejects with `RateLimitError`, and the 429 body's `.json()` is never called (the mock throws if it is)
  - a 404 rejects with `ApiError` having `status` 404, and a later identical call refetches
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: cached API client with rate-limit handling`.

### Task 5: Catalog and Bibles

**Files:**
- Create: `src/api/storage.ts`, `src/api/catalog.ts`, `src/api/bibles.ts`
- Test: `tests/api/catalog.test.ts`, `tests/api/bibles.test.ts`

**Interfaces:**
- Consumes: `Client`, `normalizeVideo`, constants
- Produces:
  - `safeGet<T>(key: string, ttlMs: number, store?: Storage): T | null`
  - `safeSet(key: string, value: unknown, store?: Storage): void`
  - `loadCatalog(client: Client, lang: Lang, store?: Storage): Promise<Video[]>`
    - pages `/videos?page_size=99` until there's no `next_page_token`
    - shares one promise per language at module level
    - storage key `bpv:catalog:{lang}:v1`
  - `getBible(client, id): Promise<{ id: number; abbreviation: string; attribution: string }>`, where `attribution` is `copyright ?? promotional_content ?? ''`
  - `getPassage(client, bibleId: number, usfm: string): Promise<{ reference: string; text: string }>`, using `format=text`
  - `getChapterHtml(client, bibleId, usfm): Promise<string>`, using `format=html`
  - `loadBookNames(client, bibleId): Promise<Record<string,string>>`, from `/bibles/{id}/books`, mapping `data[].id` to `data[].title` (verified: `{"id":"GEN","title":"Genesis",...}`)

- [ ] **Step 1: Write failing tests:**
  - `loadCatalog` with a mocked client returning 2 pages yields both pages normalized
  - a second call within the TTL with a fresh client makes zero requests (it reads from storage)
  - an expired entry refetches
  - a `Storage` stub whose methods all throw still returns the catalog
  - a 204 from the first page yields `[]`
  - `getBible` falls back to `promotional_content` when `copyright` is null
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Verify live** with a throwaway `node --env-file=.env` script: the catalog loads en ≈215, es ≈196, pt ≈177, fr ≈83. Delete the script afterwards.
- [ ] **Step 6: Commit** `feat: catalog and Bible loaders`.

### Task 6: Search

**Files:**
- Create: `src/api/search.ts`
- Test: `tests/api/search.test.ts`

**Interfaces:**
- Consumes: `Client`, `Video[]`, `stableKey`, `parseHumanRef`
- Produces:
  - `searchAll(client: Client, catalog: Video[], query: string, lang: Lang, bibleId: number): Promise<{ ref?: ParsedRef; videos: Video[]; verses: { usfm: string }[] }>`
    - If `parseHumanRef(query)` succeeds, return `{ ref }` only, with no network call.
    - Otherwise run three sources in parallel:
      - `search-unified` (`fields[]=verses&fields[]=videos`, `language_ranges[]=lang`): resolve each video id through `/videos/{id}`, map to `stableKey`, then find it in the catalog
      - `search-videos?query=` (title matches)
      - local match: every query word (case-insensitive) appears in title or description
    - Order: unified hits, then title hits, then local hits, deduped by key.
    - Verses: the first 10 `search-unified` verse references.
  - Verse text is NOT fetched here. The page fetches it lazily.

- [ ] **Step 1: Write failing tests:**
  - `'John 3'` returns a `ref`, and the mock is never called
  - with unified returning 0 videos, title returning 1 and local matching 2 (one a duplicate of the title hit), the result is 2 videos in title-then-local order
  - one source rejecting still returns the others' results
  - more than 10 verses are trimmed to 10
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use `Promise.allSettled`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: merged video and verse search`.

### Task 7: App shell and shared components

**Files:**
- Create: `src/app/main.tsx`, `App.tsx`, `app.css`, `state/LangContext.tsx`, `components/{TopBar,HlsVideo,PlayerSheet,VideoCard,VideoRail,Footer,ErrorState}.tsx`
- Modify: `index.html` (add the fonts stylesheet `<link>` built from the env key at runtime in `main.tsx`)

**Interfaces:**
- Consumes: all of `src/api`
- Produces:
  - `useLang(): { lang; setLang; bibleId; client; catalog: Video[] | null; error: Error | null; bookName: (id: string) => string; bible: { abbreviation; attribution } | null }`. `lang` is persisted in `localStorage` via `safeSet`, default `'en'`.
  - `<HlsVideo src: string; poster?: string; muted?: boolean; autoPlay?: boolean; loop?: boolean; controls?: boolean; videoRef?: Ref<HTMLVideoElement> />` uses native HLS when `canPlayType('application/vnd.apple.mpegurl')` is true, otherwise a dynamically imported hls.js. It destroys the hls.js instance on unmount or when `src` changes. If `src` ends in `.mp4`, it sets `src` directly.
  - `<PlayerSheet video: Video | null; onClose(): void />` is a bottom sheet on mobile and a centered modal at ≥ 900px. It shows the player, title, description, passage chips (links to `/read/:usfm`) and a "View on Bible.com" link to `shareUrl`.
  - `<VideoCard video; matched?: ParsedRef; onPlay(v: Video): void />`
  - `<VideoRail items: ReturnType<typeof relatedVideos>; seed: string />` is a horizontal strip below 900px and a sticky right column at 900px and up. It includes a "Swipe through these" link to `/feed/:seed` and an empty state with a link to `/search?q=<book name>`.
  - `<ErrorState error; onRetry() />` shows "Busy, try again in a moment" for `RateLimitError`.
  - Routes: `/` → `/read/GEN.1`, `/read/:ref`, `/search`, `/feed/:ref`, `/embed`.
  - `<TopBar>`: search input (submits to `/search?q=`), language `<select>` (en/es/pt/fr shown as English/Español/Português/Français), Bible abbreviation label, nav links Read / Feed / Embed.
  - `<Footer>`: the exact footer text from Global Constraints.

- [ ] **Step 1: Implement** the components and routes, using the CSS variables for light and dark mode (`prefers-color-scheme`). Pages are placeholders for now.
- [ ] **Step 2: Verify:** run `npm run dev` and open `/`.
  - The top bar renders, and switching language changes the Bible label (BSB, then NVI-S).
  - A temporary button on a placeholder page opens `PlayerSheet` with `catalog[0]` and the video plays in Chrome. Remove the button afterwards.
  - The console shows no errors.
- [ ] **Step 3: Run** `npm test && npx tsc --noEmit`. Expected: tests pass and there are no type errors.
- [ ] **Step 4: Commit** `feat: app shell, player and shared components`.

### Task 8: Read and Search pages

**Files:**
- Create/replace: `src/app/pages/ReadPage.tsx`, `src/app/pages/SearchPage.tsx`

**Interfaces:**
- Consumes: `useLang`, `getChapterHtml`, `relatedVideos`, `searchAll`, `getPassage`, `VideoRail`, `PlayerSheet`, `BOOKS`

**ReadPage** (`/read/:ref`):
- An invalid `ref` redirects to `/read/GEN.1`.
- Show a book `<select>`, a chapter `<select>` (from `BOOKS[].chapters`), and previous/next chapter buttons that cross book boundaries.
- Render the chapter HTML in the Scripture serif, then the `bible.attribution` line.
- The rail uses `relatedVideos(catalog, parseRef(ref))`.
- The chapter shown is always the whole chapter of `ref`. A verse ref scrolls to the verse when the HTML has verse anchors; otherwise it just shows the chapter.

**SearchPage** (`/search?q=`):
- When `searchAll` returns `ref`, navigate with `replace` to `/read/<toUsfm(ref)>`.
- Otherwise show a "Videos" grid of `VideoCard`s and a "Verses" list. Each verse loads its text lazily through `getPassage` when it scrolls into view (IntersectionObserver) and links to `/read/<chapter>`.
- Empty state: "No results for "<q>"".

- [ ] **Step 1: Implement both pages.**
- [ ] **Step 2: Verify** in the browser at 375×812 and 1280×800:
  - `/read/EXO.20` shows the Ten Commandments videos first.
  - `/read/OBA.1` shows the empty state.
  - Previous on `/read/EXO.1` goes to `GEN.50`.
  - Searching "John 3" lands on `/read/JHN.3`.
  - Searching "Exodus" shows video cards.
  - Searching "forgiveness" shows verses (and any local video matches).
  - With Español selected, the text is NVI-S and the rail shows Spanish videos.
  - Attribution is visible under the text.
- [ ] **Step 3: Commit** `feat: reader with related videos and search`.

### Task 9: Swipe feed (layout B)

**Files:**
- Create: `src/app/pages/FeedPage.tsx`, `src/app/pages/feed.css`, `src/app/feedOrder.ts`
- Test: `tests/app/feedOrder.test.ts`

**Interfaces:**
- Consumes: `relatedVideos`, `clampForFetch`, `getPassage`, `HlsVideo`, `PlayerSheet`
- Produces: `buildFeed(catalog: Video[], seed: ParsedRef): { video: Video; matched?: ParsedRef }[]`, built in this order, deduped by key:
  1. `relatedVideos` with score ≥ 2
  2. score-1 videos from the same book
  3. if still empty, the first 20 catalog videos

  The spec's playlist fallback was dropped: playlist entries are opaque per-response ids, so resolving them would cost about 200 requests.

- [ ] **Step 1: Write failing tests** for `buildFeed`:
  - order is score ≥ 2 first, then same-book score-1
  - there are no duplicates
  - with no matches at all it returns the first 20 catalog videos, never `[]` when the catalog is non-empty
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `buildFeed`.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Implement `FeedPage`** to match the approved mockup (`.superpowers/brainstorm/*/content/swipe-card.html`, option B):
  - full-viewport `scroll-snap-type: y mandatory`
  - dark card, with a 16:9 video near the top below `env(safe-area-inset-top)` and a "🔇 tap to unmute" pill at its top right
  - chip with `formatRef(matched)` · runtime, the title, and up to 6 serif lines of verse text
  - "▶ Watch full" (opens `PlayerSheet`) and "Read <ref>" (goes to `/read/<clampForFetch chapter>`)

  Behavior:
  - An IntersectionObserver at 0.6 plays the visible card and pauses the others.
  - Cards render the `<video>` only for the current card ±1; the rest show the poster image.
  - Verse text loads only for the visible card and the next one.
  - The feed source is `preview` when present, otherwise `hls`.
  - Arrow keys and PageUp/PageDown scroll one card.
  - When the list ends, show a "You've seen these, starting over" divider and repeat the list once.
- [ ] **Step 6: Verify** at 375×812:
  - `/feed/EXO.20` opens on the 10 Commandments videos with preview clips autoplaying muted.
  - Swiping pauses the previous card.
  - Tap-to-unmute works.
  - `/feed/GEN.1` plays HLS cards (no previews).
  - `/feed/OBA.1` still shows a feed.
  - Watch full plays the full stream.
  - Only 3 or fewer `<video>` elements are in the DOM (check with devtools).
- [ ] **Step 7: Commit** `feat: vertical swipe feed`.

### Task 10: `<bp-video>` web component

**Files:**
- Create: `src/embed/bp-video.ts`, `src/embed/index.ts`, `vite.embed.config.ts`
- Modify: `package.json` (script `"build:embed": "vite build -c vite.embed.config.ts"`)
- Test: `tests/embed/bp-video.test.ts`

**Interfaces:**
- Consumes: `createClient`, `loadCatalog`, `relatedVideos`, `parseRef`, `clampForFetch`, `getPassage`, `getBible`, `loadBookNames`, `BIBLE_BY_LANG`, `formatRef`
- Produces: `class BpVideoElement extends HTMLElement`, defined as `bp-video`.
  - Attributes: `ref` (USFM), `lang` (default `en`), `variant` (`card` | `inline` | `compact`, default `card`), `show-text` (boolean), `app-key`.
  - Observes all attributes and re-renders on change.
  - Uses shadow DOM, with no external CSS.
  - Exposes `static clientFor(appKey): Client` so one client, and therefore one catalog load, is shared per key across instances.

Render states:
- **loading:** a skeleton
- **ok:** depends on `variant`
  - `card`: thumbnail with a play button, then title, chip and verse text if `show-text`
  - `inline`: the player directly
  - `compact`: a one-line thumbnail + title row

  Play lazy-imports hls.js unless HLS is native.
- **no match:** "No <Language> video for this passage yet", plus verse text if `show-text`, plus a "Read on Bible.com" link to `https://www.bible.com/bible/{bibleId}/{clampForFetch}`
- **empty catalog or 403:** "This app key needs the BibleProject video license", linking https://platform.youversion.com/platform/licenses
- **rate limited:** "Busy, try again" with a retry button

Bible text is followed by its attribution.

- [ ] **Step 1: Write failing tests** (happy-dom, with a mocked `fetch` on `globalThis`):
  - an element with `ref="EXO.20"` renders the title of the best match from fixture-like data
  - two elements with the same key make one catalog request sequence
  - `lang="fr"` with no matching French video renders the "No French video" text
  - an empty catalog (204) renders the license message with the licenses URL
  - changing the `ref` attribute re-renders
- [ ] **Step 2: Run** `npm test -- bp-video`. Expected: FAIL.
- [ ] **Step 3: Implement.** Vite library mode (`formats: ['es']`, `fileName: 'bp-video'`, `outDir: 'dist-embed'`) with hls.js split out by dynamic import. In dev, the app serves the element from `/src/embed/index.ts`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Run** `npm run build:embed`. Expected: `dist-embed/bp-video.js` exists. Open a scratch HTML page outside the repo that loads it with the real key: the card renders and plays.
- [ ] **Step 6: Commit** `feat: bp-video embeddable web component`.

### Task 11: Embed builder page

**Files:**
- Create: `src/app/pages/EmbedPage.tsx`

**Interfaces:**
- Consumes: `bp-video` (import `src/embed/index.ts` for its side effect), `parseHumanRef`, `parseRef`, `toUsfm`, `LANGS`
- Produces: the `/embed` page.

Controls:
- passage input (accepts "John 3" or `JHN.3`, with inline validation)
- language select
- variant radio
- "show verse text" checkbox

Preview:
- the live `<bp-video>` with the real key, for the chosen language
- beside it (stacked on mobile), headed "Same passage, another language": a second `<bp-video>` for a comparison-language select (default: the first language that isn't the chosen one)

Snippet panel:

```html
<script type="module" src="{VITE_EMBED_BASE_URL}/bp-video.js"></script>
<bp-video ref="{USFM}" lang="{lang}" variant="{variant}"{ show-text} app-key="YOUR_APP_KEY"></bp-video>
```

- Include a Copy button.
- Show this note: "Each developer account must accept the BibleProject video license before its key returns videos:", followed by the licenses link.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify:**
  - `JHN.3`, en → es shows two previews with different-language text.
  - French for a ref with no French video shows the fallback message.
  - The copied snippet contains `YOUR_APP_KEY` and not the real key: search the page DOM for the first 8 characters of the key in snippet text and expect none.
  - Invalid input shows validation and keeps the last good preview.
- [ ] **Step 3: Commit** `feat: embed builder`.

### Task 12: Final verification

- [ ] **Step 1: Run** `npm test && npx tsc --noEmit && npm run build && npm run build:embed`. Expected: all green.
- [ ] **Step 2: Check manually** at 375×812, 768×1024 and 1280×800, in light and dark mode:
  - every surface works in all 4 languages
  - Safari plays HLS natively on the reader, feed and embed
  - the footer text is exact on every page
  - attribution appears wherever Bible text appears
- [ ] **Step 3: Simulate 429** (devtools request blocking, or mocking the API host to return 429): the friendly busy state shows and the app doesn't crash.
- [ ] **Step 4: Write `README.md`:** setup (`cp .env.example .env`, add your key, accept the license at the licenses URL), `npm run dev`, the three surfaces, and the embed build. Never include a key value.
- [ ] **Step 5: Commit** `docs: README and final checks`.
