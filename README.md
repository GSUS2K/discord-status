# Discord Status

<p align="center">
  <img src="extension/icons/icon128.png" alt="Discord Status" width="88">
</p>

<p align="center"><strong>Show what you are watching, listening to, playing, or working on as Discord Rich Presence.</strong></p>

<p align="center">
  <a href="https://gsus2k.github.io/discord-status/"><img alt="Download site" src="https://img.shields.io/badge/Download-Setup_site-3979FF?style=flat-square"></a>
  <a href="https://chromewebstore.google.com/detail/discord-status/ekobpekegflobmheipgceigkldggkakd"><img alt="Chrome Web Store" src="https://img.shields.io/badge/Chrome-Web_Store-4285F4?style=flat-square&logo=googlechrome&logoColor=white"></a>
  <a href="https://github.com/GSUS2K/discord-status/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/GSUS2K/discord-status?style=flat-square&label=Companion"></a>
  <a href="https://github.com/GSUS2K/discord-status/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/GSUS2K/discord-status/total?style=flat-square&label=Downloads"></a>
  <a href="https://discord.gg/86mbTq2yZX"><img alt="Discord community" src="https://img.shields.io/badge/Discord-Community-5865F2?style=flat-square&logo=discord&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-68E5AA?style=flat-square"></a>
</p>

## Install

For browser activity, install both the Chrome extension and the companion.

1. Add the [Chrome extension](https://chromewebstore.google.com/detail/discord-status/ekobpekegflobmheipgceigkldggkakd).
2. Choose the correct companion package on the [setup and download site](https://gsus2k.github.io/discord-status/#downloads).
3. Keep Discord desktop open and start Discord Status Companion.
4. Choose **Smart Auto**, use **Pin tab** for one source, or open **Custom** to write your own status.

The companion can also show custom activities, VLC, supported desktop apps, and games without a browser tab.

| System | Normal choice | Alternative |
| --- | --- | --- |
| Windows | Setup `.exe` | Managed `.msi` |
| macOS | Apple Silicon `.dmg` | Intel `.dmg` |
| Linux | Portable `.AppImage` | Debian/Ubuntu `.deb` |

Every release includes `SHA256SUMS.txt` for verification.

## New in 1.0.56

- **Share another website.** Alongside the 40 built-in integrations, you can [preview and approve individual sites](#other-websites). Extra sites start off.
- **Keep a source pinned.** Switching tabs leaves your selection in place. Close a pinned tab to return to automatic selection, or use **Return to Auto** at any time.
- **Check what was sent.** The companion waits for Discord to acknowledge activity changes. If a custom status fails, check the companion for an error and use **Reconnect**.

Already using 1.0.55? Open **Settings → Updates → Check for updates** in the companion. Chrome delivers the extension separately after store approval. Refresh open media tabs after updating.

## Product tour

[Browse all 14 screenshots](https://gsus2k.github.io/discord-status/#interfaces) or select an image below to open it at full size. The live Discord capture shows the Netflix icon, episode and playback timer. The companion and editor use sample media to show how covers and badges appear.

<p align="center">
  <a href="docs/assets/tour/01-profile.png"><img src="docs/assets/tour/01-profile.png?v=1054" width="940" alt="Discord profile showing the Netflix episode Right and Left with a playback timer"></a>
</p>

### Chrome and privacy

<p align="center">
  <a href="docs/assets/tour/02-sites.png"><img src="docs/assets/tour/02-sites.png" width="48%" alt="All 40 site toggles and the extension site search"></a>
  <a href="docs/assets/tour/05-privacy.png"><img src="docs/assets/tour/05-privacy.png" width="48%" alt="Incognito, playback, domain and meeting settings"></a>
</p>

<p align="center">
  <a href="docs/assets/tour/08-rules.png"><img src="docs/assets/tour/08-rules.png" width="48%" alt="GitHub rule with Deep work entered as the profile"></a>
  <a href="docs/assets/tour/14-backup.png"><img src="docs/assets/tour/14-backup.png" width="48%" alt="Site filter with two music results and local import and export controls"></a>
</p>

### Custom activities

<p align="center">
  <a href="docs/assets/tour/03-custom.png"><img src="docs/assets/tour/03-custom.png?v=1054" width="48%" alt="Custom activity with Starboy cover art, Spotify badge and the artwork uploader"></a>
  <a href="docs/assets/tour/07-presets.png"><img src="docs/assets/tour/07-presets.png?v=1054" width="48%" alt="Two example presets and an editable Studio session draft"></a>
</p>

<p align="center">
  <a href="docs/assets/tour/12-selector.png"><img src="docs/assets/tour/12-selector.png?v=1054" width="48%" alt="Custom status editor with album cover, Spotify badge and Listen along link"></a>
  <a href="docs/assets/tour/04-keys.png"><img src="docs/assets/tour/04-keys.png" width="48%" alt="Alt menu shortcuts beside the Forest theme and Mint accent"></a>
</p>

### Desktop companion

<p align="center">
  <a href="docs/assets/tour/13-companion.png"><img src="docs/assets/tour/13-companion.png?v=1054" width="48%" alt="Chrome sharing modes and the companion showing Stranger Things with Netflix artwork"></a>
  <a href="docs/assets/tour/11-desktop.png"><img src="docs/assets/tour/11-desktop.png" width="48%" alt="Desktop app detection, privacy rules and icon settings"></a>
</p>

<p align="center">
  <a href="docs/assets/tour/06-settings.png"><img src="docs/assets/tour/06-settings.png" width="48%" alt="Companion setup checklist and launch preferences"></a>
  <a href="docs/assets/tour/09-setup.png"><img src="docs/assets/tour/09-setup.png?v=1054" width="48%" alt="Discord connection indicator and the interactive setup guide"></a>
</p>

### Updates and release notes

<p align="center">
  <a href="docs/assets/tour/10-updates.png"><img src="docs/assets/tour/10-updates.png" width="780" alt="Companion and extension version comparison and release highlights"></a>
</p>

## What It Shows

- Media titles, series, seasons, episodes, tracks, artists, playback state, timing, and source artwork when available.
- YouTube, Netflix, Prime Video, Hulu, Disney+, Apple TV, Hotstar, Crunchyroll, Twitch, Spotify, YouTube Music, SoundCloud, Apple Music, and Bandcamp.
- GitHub, VS Code Web, Linear, Jira, Notion, Google Docs, Figma, Canva, ChatGPT, Google Meet, and other supported browser tools.
- VLC, approved desktop apps, games, and activities written manually.

## Controls

| Mode | Behavior |
| --- | --- |
| Smart Auto | Prefers playing media and keeps a stable choice between background tabs. |
| Active Tab Only | Shares the focused tab if it is supported or approved. |
| Pin tab | Follows one selected tab even when you switch windows. |
| Custom | Keeps the current activity while you edit. Choose **Set status** to publish. |

Site toggles, blocked domains, hidden titles, incognito handling, meeting pauses, playback rules, and keyboard shortcuts are available in settings.

### Choosing artwork and websites

Open **Automatic detection** in the extension to search the supported sites, turn individual detectors on or off, or use site logos when page artwork fails. **Pin tab** jumps to the list of open tabs. A pin follows its tab across supported pages. Closing it returns to automatic selection. **Smart Auto** prefers playing media and keeps a stable background choice. **Active Tab Only** follows the focused tab. Choose **Return to Auto** to release a custom status or desktop pin.

For an eligible web page, choose **Custom**, pick an open website, review the title and message, then select **Set status**. This copies a snapshot without attaching the page URL. Incognito and blocked sites are excluded. Manual sharing in the extension requires normal privacy mode.

The extension and companion **Custom** editors accept an optional thumbnail and a smaller badge. Use public direct HTTPS image links up to 300 characters. Avoid private links and expiring tokens. Discord must be able to retrieve the image without signing in. The Visual Studio icon is provided by [Icons8](https://icons8.com/icons/set/visual-studio).

### Other websites

Open the popup on a regular web page outside the 40 integrations. Expand **Other website** and choose **Preview** to review the text locally. Use **Share this tab** for the current tab until it closes or leaves the site, or **Always share** to approve future visits to the same origin. **Pin tab** selects that tab over other sources. Custom status and existing pins take priority.

Choose **Site name only** to hide titles and playback. You can override the name and public HTTPS image or use {site}, {title} and {action} in the title format. **Never share** blocks the site. Reset permissions in extension settings under **Other websites**. Browser restrictions, embedded players and unavailable artwork can limit detection. Sensitive-page checks are best effort. Only approve sites you trust.

### Upload an image

In **Custom**, choose **Upload artwork**, then select a thumbnail or badge. The extension opens a separate tab to keep the editor open during file selection. Choose a PNG, JPEG or WebP up to 8 MB. The preview stays on your device until you click **Upload image**.

New artwork uses [BasePic’s free API](https://basepic.com/developers) with no scheduled deletion, login, API key or configuration. Open the companion before uploading from Chrome. Choose **Upload image**, preview the file and confirm to publish it. Anyone with the link can view it. Keep the original because hosting and availability depend on BasePic. Open **Manage uploaded images** in the original app and profile to reuse or delete a picture. Deletion keys stay local and are excluded from backups.

Older PixelVault links still expire after 30 days. Re-upload the original and update each preset or rule that uses it.

### Setup and updates in 1.0.56

1. Start Discord desktop, sign in and launch Discord Status Companion. Enable **Launch at login** if desired.
2. For browser activity, enable the Chrome extension and refresh existing tabs. Play media or open a supported page. Check **Guide** for the live connection state.
3. Pick an activity, use automatic detection or preview a custom status. Review **Privacy & icons** before sharing sensitive titles.
4. Click the version indicator to compare both components. **Check now** queries GitHub. If you have 1.0.54 or earlier, install the latest companion manually once. For future releases choose **Update now** or **Remind me later** (24 hours). **Settings → Updates** can install verified updates and restart automatically. This is off by default. OS permission prompts may still appear. Chrome handles Web Store updates separately. Store approval can take longer. Refresh tabs after updating.
5. Open **What’s new** for highlights. The blue dot clears after reading. If a release check fails, the last successful result stays visible with its timestamp.

### Presets, buttons and schedules

Open **Custom** in the extension or companion. The preview updates while you type. **Save preset** saves the title, details, artwork, buttons and duration locally. Saving the same title replaces that preset. Choose a preset to edit it, or click its **Use** button to publish immediately.

Under **Buttons and timing**, add up to two labels and public HTTPS destinations. Set a duration in minutes for automatic expiration. **Set status** starts immediately. **Schedule status** queues one start in local time per app and replaces its previous pending start. Use **Cancel schedule** to remove it.

The browser must run for extension schedules. Discord and the companion must be connected for publication. A late start may run after reopening unless the end time has passed. The extension skips scheduled starts when disabled or in private or platform-only mode. On expiry, automatic detection may show the next eligible activity.

### Privacy and settings

- In extension options or **Desktop apps** in companion settings, use **Artwork and privacy rules** to choose a website or exact process name, set a custom icon and choose details, name only or never share. Save the rule separately. Approve desktop apps separately for automatic detection.
- In companion settings, **Clear presence when idle** hides activity until you return. It is off by default. Windows and macOS use native idle time. Linux requires X11 and xprintidle.
- Use **Settings and presets** in each app for JSON export and import. Backups contain preset content and links. Treat them as private. Review the JSON before confirming replacement. Startup preference, pending schedules, upload deletion tokens, live activity and logs are excluded.

### Quick actions and shortcuts

Tap **Alt** and release it to see the letter keys, or click **Alt · Quick actions**. Press **F** to browse favorites, **T** for themes, accent, spacing and text size, or **C** to clear once. **Esc** closes the menu. In the activity selector use arrows and Enter to choose a source. Shortcuts do not intercept editing in text fields.

| Action | Default |
| --- | --- |
| Companion selector | Ctrl + Shift + Y |
| Companion settings | Ctrl + Alt + Shift + S |
| Privacy shield across all companion sources | Ctrl + Alt + Shift + P |
| Open Chrome popup | Alt + Shift + D |
| Pause or resume browser activity | Alt + Shift + P |
| Clear current activity once | Alt + Shift + C |
| Publish next saved extension preset | Alt + Shift + N |

On macOS use Command instead of Ctrl and Option for Alt. Record selector and settings keys in companion settings. Check Chrome assignments at chrome://extensions/shortcuts. Conflicting combinations may remain unassigned. One-time clearing allows the next automatic update. The shield stays on across launches until you turn it off in the companion. It only controls this integration, not Discord’s built-in game detection or other apps.

Star a source or preset under **Favorites**. Recent picks in this menu are shown first after favorites. In the source rules editor, choose a website or desktop app and enter an automatic profile such as Studying. Save the rule. The profile replaces detected details while the source is shared. Name-only and blocked rules take priority.

The 40 built-in integrations use page-specific or shared detectors. Artwork depends on public metadata and Discord’s ability to fetch it. If no usable image is provided, the companion sends a public repository icon. Unknown desktop apps use a generic icon. Set a custom icon in the source rule to override it. Desktop detection must be enabled in settings and depends on operating system window access.

### Windows startup

Windows installers register **Discord Status Companion** for the current user, disabled on a new installation. Enable it in **Task Manager → Startup apps** or **Settings → Launch at login**. The companion reads the Windows setting when its settings window regains focus. Silent installations under a system account register for the interactive user when they first run the app.

## How It Works

```text
Browser tab -> Chrome extension -> Discord Status Companion -> Discord desktop
Desktop app or custom activity -> Discord Status Companion -> Discord desktop
```

The extension sends selected activity to the companion at `http://localhost:17654`. The companion then updates Discord Rich Presence through Discord desktop. There is no hosted activity relay and no Discord Status account.

## Troubleshooting

**Discord is disconnected:** Open Discord desktop, restart the companion, and choose **Reconnect Discord**.

**The wrong tab is showing:** Use **Active tab**, choose an activity manually, or refresh the media page.

**A title or thumbnail is missing:** Some services do not expose full metadata or publicly reachable artwork. Discord Status uses the information the page or app makes available.

**The versions do not match:** Update both parts. Chrome updates the extension through the Web Store; the companion updates separately from GitHub Releases.

More help is available in [issues](https://github.com/GSUS2K/discord-status/issues).

## Development

Requirements: Node.js, npm, Rust, and the platform toolchain required by Tauri.

```bash
npm install
npm run check
npm run package:webstore
npm run companion:dev
```

The Web Store package is written to `dist/discord-status-webstore.zip`.

## Links

- [Setup and downloads](https://gsus2k.github.io/discord-status/)
- [Chrome Web Store](https://chromewebstore.google.com/detail/discord-status/ekobpekegflobmheipgceigkldggkakd)
- [Latest companion release](https://github.com/GSUS2K/discord-status/releases/latest)
- [Discord community](https://discord.gg/86mbTq2yZX)
- [Privacy policy](PRIVACY.md)
- [Issues and feature requests](https://github.com/GSUS2K/discord-status/issues)
