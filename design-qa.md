# Stock workspace design QA

## Target and tested states

- Selected source: local Codex generated-image artifact (not committed).
- Desktop implementation: local QA screenshot (not committed).
- Mobile implementation: local QA screenshot (not committed).
- Side-by-side comparison: local QA comparison artifact (not committed).
- Desktop viewport: 1440 × 1024; mobile viewport: 390 × 844.
- Test portfolio: AAPL, MSFT, NVDA, BRK.B; live Yahoo quotes/history and live SEC submissions.

## Comparison

- Hierarchy matches the selected direction: global header, equity/crypto switch, three summary blocks, compact portfolio Beta strip, workspace tabs, and disclosure list/detail split.
- The dark visual language, gold active indicators, blue risk treatment, restrained badges, and dense information spacing are consistent with the source.
- The implementation keeps three existing summary cards instead of fusing them into one container. This preserves the product's established component rhythm while retaining the target hierarchy.
- Fictional generated news was not copied. The disclosure view presents SEC form types and item codes, links to the original filing, and explicitly identifies that no generated summary is used.
- On mobile, the summary cards stack, the workspace navigation scrolls horizontally, and the disclosure list stacks above its detail view without page-level horizontal overflow.

## Interaction and data checks

- Portfolio Beta rendered as 1.29 with 104 weekly samples, R² 0.77, and 100% market-value coverage in the test state.
- BRK.B quote and history resolve through Yahoo's `BRK-B` symbol while preserving `BRK.B` in the UI.
- SEC disclosures loaded for all four holdings; selecting a new disclosure updated the detail panel and reduced the unread badge from 2 to 1.
- Symbol, filing type, unread-only, refresh, source-link, workspace tab, desktop, and mobile states were inspected.
- Browser console reported no warnings or errors after the tested flow.

## Fixes made during QA

- Corrected a disclosure loading-state ordering issue that could leave the panel showing a spinner after data arrived.
- Kept the Beta strip visible with an actionable refresh state before prices exist.
- Added dotted share-class normalization across quote, history, OHLC, sector, and local proxy requests so portfolio coverage is not understated.
- Documented the required `SEC_USER_AGENT` deployment variable with a real application name and contact email.

## Final result

passed
