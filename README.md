# Terawatts Hub

Tracker + public robot game for FRC Team 6904 Terawatts (Watts, Los Angeles). No build step, no server: plain HTML/JS that runs on GitHub Pages.

- **Tracker** (`tracker/`): students, people, attendance, literacy events, grants, finances, game plays. Drop in a CSV, Excel file, JSON or pasted text and it detects the table, maps the columns, and imports it. Unknown data becomes a new custom table. Dashboard charts and a grant report generator are built in.
- **Check-in** (`checkin/`): public clock-in/out page for students, mentors/volunteers and community guests. Hours and counts go straight into the Google Sheet.
- **Terawatts Runner** (`game/`): three-lane robot runner. Logs each run by first name/nickname and team number or school.
- **Backend** (`apps-script/Code.gs`): optional Google Sheet that keeps data shared across devices.

## Privacy rules (read this)
This repo is **public**. It contains code only.
- Never commit student rosters, exports, or backups. `.gitignore` blocks csv/xlsx/json backups.
- The tracker stores data in the browser and, if you connect it, in **your** Google Sheet. The team key and Apps Script URL are saved in the browser only.
- The game is public and write-only: it can add a play row and read top scores, nothing else. Players give a first name or nickname and a team/school, never emails or full names.
- Keep the Google Sheet private (share it only with mentors).

## Quick start
1. Open `tracker/index.html` locally or on the Pages URL. Click "Load sample data" to explore, then "Remove sample data".
2. Go to Import and drop a file. Check the detected table and mapping, then Import.
3. Optional: set up the Google Sheet sync in `docs/SETUP.md`.

## Tests
`node tests/importer.test.js` and `node tests/codegs.test.js`

See `docs/SETUP.md` for GitHub Pages and Google Sheet setup.
