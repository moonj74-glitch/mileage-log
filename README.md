# Mileage Log

Two taps a drive: type the odometer when you start driving for Lyft, and again when you stop. Yearly miles, the IRS mileage rate, a spreadsheet and a saved copy. No GPS, no account, works with no signal. The records stay on the phone.

- `miles.js` the sums and the list of rates. When the IRS sets a new rate, add one line there.
- `app.js`, `index.html` the page. `sw.js` keeps it working offline: change its number whenever a file changes.
- Tests: `node --test test-miles.js` and `node test-page.cjs` (needs Playwright).

This is record keeping, not tax advice.
