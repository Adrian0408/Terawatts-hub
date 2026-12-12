# Setup (about 10 minutes)

## What you get
- **Check-in page** (`/checkin/`, public): students, mentors/volunteers and community guests clock in and out. Hours land in your Google Sheet automatically.
- **Hub** (`/tracker/`, team only): dashboard, hours, grants, community reach, receipts, QR poster, "here right now".
- **Game** (`/game/`, public, separate).

## 1. Use the pre-built Google Sheet
A sheet named **Terawatts Hub Data** with every tab and header already exists in the Google Drive that Claude was connected to. If that Drive is a school account (e.g. @usc.edu), school admins often block public web apps and ownership transfers. Safer: open the sheet, **File > Make a copy**, and do the copy from a **personal Gmail**. That Gmail becomes the owner and holds the data until you transfer it.

## 2. Add the script
1. In the sheet: **Extensions > Apps Script**. Delete the sample code, paste all of `apps-script/Code.gs`, click Save.
2. Choose the function **setup** in the toolbar, click **Run**, approve permissions (Advanced > Go to project > Allow).
3. **View > Logs**. Copy the **TEAM KEY** (private, for the Hub) and the **CHECK-IN CODE** (printed on the poster so only people at your meetings can check in).
4. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, then copy the URL that starts with `https://script.google.com/`.

## 3. Connect the site
- Put the URL in `config.js` (`apiUrl`). It is not secret. Commit and push; the site redeploys itself.
- In the Hub: **Settings** > paste the URL (if not in config) and the **team key** > Test connection > Sync now.

## 4. Print the poster
Hub > **Check-in Station**. Type the check-in code, click Print poster. Put it by the door. For a tablet, open the check-in page, tick **Shared tablet**, and leave it on the stand.

## How check-in works
- **Clock in**: name (first + last initial), team or school, what they are doing. Timer starts.
- **Clock out**: one tap. Hours are rounded to hundredths and saved with a running season total.
- Forgot to clock out? At about 11:30 pm the script closes open sessions with an estimated 2 hours (change `AUTO_HOURS` in Script Properties) and marks them **Auto-closed** so you can fix them. Sessions longer than 12 hours are capped and flagged.
- **Community guests** tap "Check in", choose how many people and how they heard about you. Counts only, no names. These feed the grant report.
- No signal? It saves on the phone and syncs when back online.

## Privacy
- The repo is public and holds code only. Never commit rosters or exports.
- The public pages can only add check-ins/plays and read the game leaderboard. Everything else needs the team key.
- Keep the Sheet private. Share it with mentors only.
- Change the check-in code any time: Project Settings > Script Properties > `CHECKIN_CODE`. Delete it to turn the code off.

## Handing it to the team later
1. Create a team Google account (or use a mentor's) and **Share > Transfer ownership** of the sheet.
2. The new owner opens Extensions > Apps Script, runs **setup** once, and **Deploy > Manage deployments > edit > New version** (the web app runs as the owner).
3. Update `apiUrl` in `config.js` if the URL changed.

## Changing code later
After editing `Code.gs`: Deploy > Manage deployments > pencil > Version: New version > Deploy.
