<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Profile club verification bypasses result and headline cache reads on opening while sharing concurrent requests; keep existing profile data and manual overrides visible so freshness never blocks rendering.
- The /players hall lists a fixed name-only roster plus players seen in this device's bubbles (localStorage `fb:seen-players`); clubs are never stored, only verified live — because there is no shared database.
- Stable player facts for well-known players live in a built-in pack (`player-pack.ts`) and skip the AI profile call; current club is still read live and verified — keeps profiles complete without AI credits.
- Search uses open data and roster matches first; unresolved or unsupported compound queries use one cached, bounded AI web-search call with independently checked source quotes and Wikidata identities; this keeps ordinary search free and prevents invented results.
- AI may write a short profile biography only when no pack or existing biography exists and verified facts are available; never overwrite stable facts or live club evidence, so credit failures remain non-fatal.
- AI fallback uses the Gateway SDK with a short output budget, shared requests, per-worker concurrency/hour limits and credit/policy circuit breaking; in-memory cache and budgets are not durable cross-worker spending guarantees.
- Completed-transfer extraction is conservative and requires independent outlets plus recent lineup proof for automatic club changes; headlines alone must not turn speculation into facts.
- Refresh mutations write the returned profile directly to the shared query cache; this avoids a second request and makes fresh fields immediately visible.
- All Wikipedia/Wikidata requests go through `wiki-fetch.server.ts` (descriptive User-Agent, capped parallelism, retry on 429/5xx); search keeps a 7-day last-good answer — open-data rate limits must never empty search or profiles.
- Profile club aura colours and archetype badges come from a fixed client-side table (`club-aura.ts`), never from AI — instant and free.
- Capture favorite add/remove intent before optimistic updates, scope reads and writes to the account, and serialize pending favorite changes — optimistic hearts must never reverse the database operation.
- Keep one shared auth-state subscriber in AuthSessionProvider and invalidate router state only on identity transitions — protected favorites must follow sign-in and sign-out without token-refresh churn.
- Include only Bun's test API declarations in the app typecheck, not Bun runtime globals — production fetch types must stay browser/Worker-compatible while tests remain checked.
- Name search compares three free searches (Wikidata labels, Wikidata full text limited to footballers, Wikipedia search) and settles close races with Wikipedia reads; the scoring is pure (`candidate-score.ts`) and each extra search is optional — one failing must never empty the answer or be cached as "nothing found".
- Profile facts are reconciled from free sources only: the curated pack, Wikidata and the English Wikipedia infobox (`infobox.ts`, one optional read) each vote with a weight, agreeing claims are grouped, implausible values are dropped, and confidence is computed from coverage and agreement (`reconcile.ts`, `profile-merge.ts`) — never a fixed number; every extra read is optional so a failing source can only lower detail, never fail or empty a profile.
- The profile biography is first written deterministically from verified facts (`profile-summary.ts`) and the AI summary runs only when those facts are too thin — keeps profiles rich without credits; social links are built only from validated account names on fixed hosts (`wikidata-extras.ts`), never from free text.
- The comparison screen shows a standing amber notice (`UPDATE_NOTICE` in `compare.ts`, drawn by `CompareUpdateNotice`) that the comparisons are still being updated and may contain errors or missing facts — the owner asked for it; remove it only when he says the comparisons are finished.
- Search suggestions while typing have two layers: instant rows from names already on the device (players seen on this phone, then `HOME_POOL`; no network) and Wikidata rows after a 260 ms pause (`suggest.server.ts`, footballers only through `haswbstatement:P106=Q937857`, cached 10 minutes). The web part is optional — a failure never errors, never empties the list and is never cached as "nothing"; web rows are appended after the instant ones so nothing moves under a finger. Keep the list's surface nearly solid (`--popover`): the floating bubbles behind it otherwise show through the glass and spoil the names.
- League and nation lists still take their candidates from Wikidata (most languages first) but are ordered by what people look up now: English Wikipedia reads over 60 days (`viewsByQid` in `popularity.server.ts`: two small cached requests under a 3.5 s budget). The first three stay on top and the varied part draws only from the next twelve (`shuffleTop` with a pool). It is only ever an improvement: if the numbers cannot be had in time, or cover under half of the list, the old order stays — and since the whole answer is cached for 6 hours, such a list keeps the old order until it expires.
