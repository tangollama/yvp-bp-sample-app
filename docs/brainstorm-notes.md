# BibleProject × YouVersion Videos PoC: brainstorm notes (2026-11-30)

## Purpose
Inspire developers and ministry partners who could use BibleProject (BP) resources through the YouVersion Platform API ("I could build that").

## Agreed shape (one mobile-friendly web app, three surfaces)
1. **Reader + search**: read a passage in any licensed Bible; related BP videos alongside (matched by `passage_ids` overlap). One search box via `GET /v1/search-unified` returns verses and videos together.
2. **Embed builder**: pick a passage, get a copyable `<bp-video ref="JHN.3">` tag with live preview; language option shows the same teaching paired with a local-language Bible.
3. **Swipe feed**: swipe up through videos related to a passage. BP videos are landscape, so each 9:16 card shows the 16:9 video over a blurred copy of itself; muted `playback_preview_sources` autoplay; "Watch full" opens the landscape player. Order: overlapping passages, then same book, then theme search. (Proposed; not yet confirmed.)

## Not yet decided
- Approaches / stack (not laid out yet). Next step: lay out approaches, then the design doc, then the plan.

## API findings
- Base `https://api.youversion.com/v1`, header `X-YVP-App-Key`. JS SDK: `@youversion/platform-core`; React SDK exists.
- Video fields: `id` (NOT stable across responses), `organization_id`, `title`, `description`, `passage_ids` (USFM), `language_tag`, `runtime`, `orientation`, `thumbnail`, `playback_sources` (HLS), `playback_preview_sources`, `share_url`.
- No "videos by passage" endpoint: page `GET /v1/videos` and build the passage-to-video index yourself.
- Org playlists: `GET /v1/organizations/{id}/playlists`.
- 429s are plain text with no CORS headers; cache responses.
- Bible text requires copyright attribution.

## Catalog after license (2026-12-02)
- BP org id `6a4552c4-96eb-4df9-aa89-b2cae8db310d`. en 215 videos, es 196, pt 177, fr 83 (via `Accept-Language`).
- All landscape; runtime 3–12 min (median 6). 208/215 have `passage_ids`, covering 74 books (Genesis/Matthew/Exodus heaviest).
- Only 26 have `playback_preview_sources` (mp4); the rest need the poster image or a muted HLS start for the feed.
- 18 playlists (How To Read The Bible, Torah Series, Word Studies, Sermon on the Mount, ...).
- `search-videos` is keyword/title-like ("forgiveness" returns 0, "Exodus" returns 11); `search-unified` is topical and does return video ids.
- HLS and thumbnails on cdn.youversion.com: no key needed, `Access-Control-Allow-Origin: *`, so they play in browsers via hls.js.
- Stable key candidate: the legacy video number in the HLS path (e.g. `/legacy/videos/videos/25439/`), since `id` changes per response.

## Blocker (as of 2026-11-30, resolved 2026-12-02)
The app key works (428 Bibles, search) but has **zero videos licensed**: `/v1/videos` returns 204, video search is empty, and BP is not in `/v1/organizations`. The engineer is approving the video license in the Portal. First step next session: re-check `GET /v1/videos` and find BP's `organization_id`.
