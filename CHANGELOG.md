# WSTED release notes

What changed in each version, newest first. Based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), with plainer headings.

- **Numbers:** the first changes when WSTED works in a very different way, the second for an update people will notice, the third for a small fix. GitHub tags and `package.json` spell out all three (`v1.1.0` is 1.1).
- **Headings:** New, Improved, Fixed, and For admins. The For admins part is never shown to residents.
- **Words:** plain, for neighbors. Security work is only ever "Security updates".

## 1.3.2 (not live yet)

WSTED opens faster and works better with a keyboard or a screen reader.

### Improved

- Words and buttons no longer wait for the map to load, which helps most on a slow connection.
- Every spot on the map can also be opened from a list, with a keyboard or a screen reader.
- Each page has its own title, so it's easier to tell which one is open.

### For admins

- Heat maps load only the spots they need, so they use much less data.
- The Live log no longer reads the whole list aloud each time something changes.

## 1.3.1 (not live yet)

A small update for the team.

### Improved

- Small changes to the tools our team uses.

### For admins

- Training photos, under More: take photos of waste to test the AI photo check. Each spot gets a plain photo, one with the size plate, its measurements and two ratings, and the second person can't see the first answer.
- These photos never reach the map, the counts or the daily photo clean-up. They stay until someone deletes them, and you can download them with their ratings.

## 1.3 (December 29, 2026)

Better tools for the team that checks and cleans your spots.

### Improved

- When our team marks a spot cleaned up, they can take a photo of the clean ground to back it up.

### Fixed

- If your phone can't open a photo, WSTED now says so and asks for another one.

### For admins

- Take a photo of the clean spot before you press Cleaned up. It's optional, only admins see it, and it's deleted after a day like every other photo.
- Give a spot a number, to match the one chalked beside it on the street.
- Export CSV has two more columns at the end, for the number and the building.
- Built but switched off: a crew screen for logging and cleaning with chalk numbers, building names on spots, and a report on each building for any month or week of the past year.

## 1.2.3 (December 29, 2026)

A small fix to Send.

### Fixed

- Pressing Send on a weak connection could show an error even though your spot was logged.

## 1.2.2 (December 28, 2026)

A small update to match the new look.

### Improved

- The icon is now white on black when you add WSTED to your home screen. One you've already added may stay yellow.

### Fixed

- Browser tabs show the WSTED mark.

## 1.2.1 (December 24, 2026)

A small update behind the scenes.

### Improved

- Security updates.

## 1.2 (December 24, 2026)

A new look: black on white, with bigger words and more room for the map.

### New

- A bar at the bottom takes you between Map, My spots and Feedback.
- Tap a spot to see where it is, how big it is and when it was logged.
- My spots counts what's still on the street and what's been cleaned.
- About has a page of its own, at the top right. It says why we started WSTED, shows how the app works in pictures, and covers what you can do to help, who we are and what comes next.
- A new FAQ, inside About, answers questions about your data, the app and why pet waste matters.
- What's new, this page, opens from About.

### Improved

- The map fills the screen, and the key is behind the ? button.
- Spots to steer clear of have a white mark with a !. Yellow now only means cleaned.

### For admins

- Admin opens from Team sign-in, at the foot of About. The passcode is the same.
- Admin has the new look too, with a bar for Spots, Feedback, Live log and Heat maps. Settings is under More.
- To check shows one spot at a time, real ones first. Skip moves on to the next, and Where shows it on the map.
- On a computer, the map fills the window.

## 1.1 (December 24, 2026)

This update makes logging a spot more dependable when your signal isn't.

### Improved

- The map and My spots catch up when you come back to the app.
- The app loads only what each screen needs.
- If our team rejects a log, its photo is deleted right away.
- Our terms have one new line: to stop spam, we keep a scrambled form of your internet address for an hour or so. We'll ask you to agree again.
- Security updates.

### Fixed

- If your connection drops while you send a spot, WSTED tells you and tries again. The same spot won't be logged twice.

### For admins

- The passcode is asked for again after 4 hours, not 12.
- Heat maps, zone numbers and Live log counts leave out tests, sample data and rejected logs. Heat maps will look sparse until more real logs come in.
- Hot spot days follow New York time.

## 1.0 (December 22, 2026)

The first version of WSTED made for neighbors in Williamsburg and Greenpoint.

### New

- Log waste in three steps: take a photo, check the spot, send it. Then log another.
- See a card on the map that says how much waste is within a 5-minute walk.
- Spot what to steer clear of, what's been cleaned, and where dog park drop-offs are.
- Send us feedback from the app.
- Read what WSTED is, how it works and what it won't do.

### Improved

- The app opens straight into one map, with fewer screens to get through.
- Logging now covers all of Williamsburg and Greenpoint.

### For admins

- Admin opens with a team passcode.
- Approve or reject each log, rate its size and how hard it is to clean, and mark spots still there or cleaned up.
- Test spots stay off the map unless an admin turns them on.
- Photos older than a day are deleted on a schedule.

## Before 1.0

Early demos went live on December 7, 8, 9 and 15, 2026.
