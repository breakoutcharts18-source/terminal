# Server EOD migration (staged)
This branch does not grant market-data publication rights. NSE diagnostics stay separate from the market-data feed. Do not enable publication until the provider's permission covers public redistribution of prices and derived indicators, and the source is validated.

## Enable only after authorisation
- GitHub Actions variable EOD_PUBLICATION_APPROVED=true
- GitHub Actions secret EOD_INPUT_URL: HTTPS endpoint supplying a complete, authorised canonical snapshot, not an NSE MCP endpoint.
- Optional variable EOD_MIN_SYMBOLS (default 1000; tune against verified actual universe).
- The endpoint must supply JSON {format:"breakouts-eod-v1",source:"actual provider",adjusted:true/false,data:{"SYMBOL":[["YYYY-MM-DD",open,high,low,close,volume],...]}} with sorted, unique sessions, preferably 2 years of history, and consistent corporate-action treatment.
- Run the existing Pages workflow; its weekday schedule is 19:00 IST (GitHub may delay scheduled runs). A rejected build does not deploy a replacement. The current data provider has not been connected to this canonical contract.
- With approval off, the existing browser sync remains as before; this avoids leaving production users without a source.

## Architecture
The Node build runs the original indicator calculations, checks latest-session coverage and history depth, and writes a compact radar JSON plus versioned, individually fetched chart JSON. Browser rankings use precomputed inputs and respect local classification overrides. Local IndexedDB prices, research, watchlists and theme keys are not deleted. A failed radar fetch retains the current or saved radar and old local price history. Previously viewed charts are cached where Cache Storage is available; unviewed charts require connectivity. The latest-session coverage floor is not a verified complete NSE equity universe or exchange calendar. Unadjusted histories remain susceptible to corporate actions. A full NSE ingestion adapter and publication permission are outstanding.

The personal browser sync validates the adjusted historical archive before writing it. If the daily catch-up API is unavailable, it may use that archive only when its latest session is no more than four calendar days old and no partial catch-up rows were added. Stale or partially updated histories are rejected, preserving the saved database.

The chart header can also show a selected-symbol Yahoo Finance quote through the personal Cloudflare Worker (`?symbol=SYMBOL.NS`), refreshed every 60 seconds. This request is for the selected symbol only; it does not change chart candles, EOD rankings, or indicators. Quotes may be delayed or unavailable, and the Worker must allow the site origin and return Yahoo chart/quote JSON.

## Tests
Synthetic fixture verifies patch integration, JavaScript syntax, builder output, and invalid OHLCV rejection. It is not live NSE, Android, or full-universe verification. On a preview deployment manually check chart navigation, cache persistence, import fallback, theme, mobile sync and a failed refresh before enabling production. The large existing MCapital payload is unchanged.
