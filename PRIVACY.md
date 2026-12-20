# Privacy Policy for Discord Status

Last updated: December 19, 2026

Discord Status is a Chrome extension that shows supported browser activity as Discord Rich Presence through the Discord Status Companion app.

## Data Stored Locally

Discord Status stores extension settings, selected mode, detected activity, and diagnostic logs locally in Chrome storage.

This may include:

- enabled site settings
- backend URL
- selected status mode
- recent detected activity title/state
- local diagnostic logs used for troubleshooting

## Data Sent To The Companion App

When enabled, the extension sends the current activity to the Discord Status Companion app running on the same computer, usually at `http://localhost:17654`.

The companion app forwards the current activity to Discord through Discord's local Rich Presence connection.

## Data Collection

Discord Status does not sell user data.

Discord Status does not use browsing activity for advertising.

Discord Status does not send browsing activity to an external analytics server.

Discord Status does not collect passwords, payment information, personal communications, or authentication credentials.

## Third Parties

The companion sends Rich Presence data to Discord. Public image URLs may be loaded by Discord and by local previews. Image hosts, including Icons8 for Visual Studio, may receive network information such as an IP address. Avoid links containing credentials or private tokens.

The extension can list regular open tabs locally for manual drafts. Choosing a draft copies the hostname and page title into editable fields. The draft is shared only when you set the status. The picker excludes incognito tabs and blocked domains.

Other websites are off by default. Preview reads the current page locally. Share this tab uses temporary access, and Always share requests optional access for the specific site. The extension stores choices on this device. When enabled, the site name, title, playback details and public artwork links may be shared via the companion with Discord. The generic detector omits the page URL. Incognito tabs are excluded. Sensitive-page filters cannot identify every sensitive site. Reset a site in extension settings to stop automatic access.

Supported websites such as YouTube, Netflix, Spotify, GitHub, ChatGPT, Google Meet, Twitch, Crunchyroll, Hotstar, Google, and Wikipedia are only inspected locally in the browser to detect activity for the user's status.

## Optional artwork uploads

Choosing a picture previews it locally. Confirming Upload image sends a re-encoded PNG through Discord Status Companion to [BasePic](https://basepic.com/developers). Images are public and have no scheduled expiry. The host receives your IP address and can remove content. The originating app stores the link and deletion key locally. Use Manage uploaded images there to delete an image before clearing data or uninstalling. Losing the key can prevent deletion. Clearing a status does not delete a picture. Discord and other services may cache copies. Older PixelVault uploads retain their original expiry dates.

Favorites and recent picks store source names and preset titles locally. Extension presets are also stored in local extension storage for keyboard shortcuts. Appearance and the companion privacy shield preference stay on this device. The shield prevents publishing through this companion while it is on. Fallback artwork uses public GitHub image links. Image requests can disclose network information to the host.

## Version checks

The extension reports its version to the local companion. The companion and extension check the public GitHub releases API when opened or focused and cache successful results for six hours. GitHub receives network information including your IP address. These requests contain no activity titles, browsing history, artwork or installed version numbers.

## Presets, schedules and backups

Presets, site and application rules, and pending schedules are stored locally. Scheduled statuses may publish automatically when the apps run. Local previews can contact the host of a pasted image URL. Drafts are temporarily passed from the extension popup to its editor using browser session storage. Idle clearing uses elapsed time since input without collecting what you typed. Settings exports contain presets, URLs and privacy rules. They exclude live activity, logs, pending schedules, upload deletion tokens and the Windows startup preference.

## User Control

Users can disable the extension, clear their current activity, clear extension logs, or uninstall the extension at any time.

Users can also stop the Discord Status Companion app to stop Discord Rich Presence updates.

## Contact

For privacy questions or security reports, contact the maintainer through the GitHub repository:

https://github.com/GSUS2K/discord-status
