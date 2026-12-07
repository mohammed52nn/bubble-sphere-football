# Completion roadmap
- [x] Add economical AI fallback only after free search cannot answer, with validated identities and cached requests.
- [x] Add source-grounded optional profile summaries without altering live club verification or known facts.
- [x] Complete the existing AI connection: real mobile/desktop searches return a cited answer for the 2002 World Cup scorer; repeated searches share one gateway call, ordinary Salah search stays free, and all 111 tests pass.
- [x] Connect AI-free player, club, league and nationality search.
- [x] Fill profiles from Arabic Wikipedia, Wikidata and the existing pack; preserve last good data.
- [x] Expand fresh news searches and replace AI club extraction with conservative evidence rules.
- [x] Keep refresh, club evidence and manual corrections working without redesign.
- [x] Run focused tests and real desktop/mobile search and profile checks.
- [x] Add email/password and Google sign-in only, with sign-out and password reset; hosted settings confirm both providers enabled, phone disabled and email confirmation required.
- [x] Save favorite players privately per account and add a favorites page; verify add/remove persistence after reload and reject another account's writes.
- [x] Verify signed-in favorites and sign-out on desktop/mobile; all 58 tests pass and the preview build is clean.
- [ ] Complete real email/password login and recovery-link testing: the generated test account's password update returns HTTP 500 from auth, so a usable test password cannot be provisioned; Google consent also needs an interactive Google account.

Deferred outside this request: optional stable-facts pack expansion beyond 21 players.
