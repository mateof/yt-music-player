# YT Music Player Connect

Browser extension that sends your YouTube Music session (the cookies of `youtube.com`) to **your own**
YT Music Player server, so you don't have to copy cookies by hand. Works on Chrome, Edge, Brave and
Firefox — including **Firefox for Android**, which makes it the easiest way to log in from a phone.

## Why an extension?

A web page cannot read the cookies of another site (same-origin policy, `HttpOnly` cookies), Google does
not allow its login to be embedded in other pages, and the YouTube Music OAuth device flow used by
`ytmusicapi` stopped working in 2025. An extension can read the `youtube.com` cookies with your
permission and hand them to the server.

## How it works

1. Log in to <https://music.youtube.com> in the same browser.
2. In YT Music Player, open the login dialog and press **Connect with the extension**.
   (Or open the extension popup and enter the server URL and access token.)
3. The extension opens a confirmation tab showing which web page asked and which server will receive the
   session. Nothing is sent until you press **Send session**.
4. The extension calls `POST <server>/api/auth/login` with the cookies. The page never sees them.

Self-hosted frontend on another address? Open it, click the extension icon and press
**Allow the web of this tab**.

## Install

Download `yt-music-player-connect-<version>.zip` from the
[latest release](https://github.com/mateof/yt-music-player/releases/latest).

- **Chrome / Edge / Brave**: unzip it, open `chrome://extensions`, enable *Developer mode* and
  *Load unpacked* → select the folder.
- **Firefox (desktop and Android)**: install the signed `.xpi` from the same release (when available).
  On Firefox for Android, installing a file depends on the version (in recent versions: *Settings → About
  Firefox* → tap the logo 5 times to enable the debug menu → *Install add-on from file*). The most reliable
  option on Android is publishing it as a *listed* add-on on addons.mozilla.org.
  Without a signed `.xpi`, desktop Firefox can load it temporarily from `about:debugging`.

### Publishing the signed Firefox build

Create API credentials at <https://addons.mozilla.org/developers/addon/api/key/> and add them to the
repository secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`. The release workflow then signs the extension
as *unlisted* (self-distributed) and attaches the `.xpi` to the GitHub Release.

## Permissions

| Permission | Why |
|------------|-----|
| `cookies` + `https://*.youtube.com/*` | Read your YouTube Music session cookies |
| `storage` | Remember the server URL/token (popup) and the sites you trusted |
| `scripting`, `activeTab`, optional host access | Only when you add a self-hosted player web page |

The extension only talks to the server you configure. No analytics, no third parties.

## Development

```bash
npx web-ext lint --source-dir extension --self-hosted
npx web-ext run --source-dir extension            # Firefox
npx web-ext build --source-dir extension          # ZIP
```
