# Setup

## 1. Publish on GitHub Pages
1. Create a **public** repo (e.g. `terawatts-hub`) and push this folder to `main`.
2. Repo Settings > Pages > Source: **GitHub Actions**. The included workflow deploys on every push.
3. Your site: `https://<your-username>.github.io/terawatts-hub/`
   - Tracker: `/tracker/`   Game: `/game/`

## 2. Google Sheet backend (so data is shared and plays from any phone are counted)
1. Create a new Google Sheet named "Terawatts Hub Data". Keep it private.
2. Extensions > Apps Script. Delete the sample code, paste `apps-script/Code.gs`, save.
3. Select the function `setupTeamKey`, click Run, approve permissions. Open View > Logs and copy the **team key**.
4. Deploy > New deployment > type **Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the Web app URL (starts with `https://script.google.com/`).
5. Put the URL in `config.js` (`apiUrl`). This is safe to commit; it is not the key. Commit and push.
6. On each mentor's device: Tracker > Settings. Paste the URL (if not already in config) and the **team key**. Click Test connection, then Sync now.

How it stays safe: the key is checked server-side for pull/push. The game can only add a play row (validated, length limited) and read the top-10 leaderboard.

## 3. Using it
- Import: drag in any file or paste text. Review the detected table and column mapping before importing.
- Attendance rows count toward volunteer/community hours; Literacy rows feed the grant report.
- Reports > pick a date range > copy/download the impact summary for grant applications.
- Backups: Settings > Download backup. Store it somewhere private, not in the repo.

## Notes
- Rotating the key: run `setupTeamKey` again and update devices.
- If you change `Code.gs`, redeploy (Deploy > Manage deployments > edit > New version).
