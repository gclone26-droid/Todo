# To Do (PWA)

A simple to-do list you can install on your phone. Plain HTML, CSS and JS with no build step.

## Features
- Add tasks, with an optional due date and time (overdue tasks show in red, today's in orange)
- Several lists (e.g. Home, Work, Shopping): switch with the chips at the top, "All" shows everything; rename or delete a list with the ⋯ button
- Tap the circle to complete a task; tap its text to edit it, change its date/time, move it to another list, or add it to your calendar
- Swipe left (or tap ✕) to delete, with Undo
- Filter by All / Active / Done, and clear completed tasks
- Share a task with someone (WhatsApp, SMS, email…): they get a link that adds it to their own list, and can also add it to their calendar as a reminder
- Progress bar, dark mode, works offline
- Tasks are saved on the device (localStorage)

## Install on your phone
A PWA has to be served over **HTTPS**. Pick one option:

- **Netlify Drop (easiest):** go to https://app.netlify.com/drop and drag this folder onto the page. You get an https URL.
- **GitHub Pages:** push this folder to a repo, then turn on Settings → Pages → "Deploy from branch".
- **Cloudflare Pages / Vercel:** import the folder as a static site with no build command.

Then open the URL on your phone:
- **iPhone (Safari):** Share → Add to Home Screen
- **Android (Chrome):** tap the **Install** button in the app, or ⋮ → Install app

## Updating
After changing any file, bump `CACHE` in `sw.js` (e.g. `todo-v2`) so installed copies pick up the new version.

## Run locally
    python3 -m http.server 8000
then open http://localhost:8000
