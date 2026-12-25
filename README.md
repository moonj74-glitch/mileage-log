# Mileage Log

Tap Start when you begin driving and Stop when you finish. The page reads the phone's location and adds up the miles. Yearly miles, the IRS mileage rate, a spreadsheet and a saved copy. No numbers to type, no account, no server. The records stay on the phone, and only miles and times are kept, not the places.

**The limit:** a web page is paused by the phone while another app is on the screen or the screen is off. The page keeps the screen on while driving, notices a pause, measures it in a straight line and says so on the drive.

- `miles.js` the sums: readings to distance, the year, the spreadsheet, the list of rates. When the IRS sets a new rate, add one line there.
- `app.js`, `index.html` the page. `sw.js` keeps it working offline: change its number whenever a file changes.
- Drives from the first version, with odometer numbers, still count and can be fixed.
- Tests: `node --test test-miles.js` and `node test-page.cjs` (needs Playwright).

This is record keeping, not tax advice.
