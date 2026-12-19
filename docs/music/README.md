# Encore: your own music app

A music player that installs to your phone's home screen like an app (iPhone, Android or computer). Your music is stored on the device at full quality and plays offline.

**Address:** `https://<your-github-username>.github.io/Robby-PHP/music/` once GitHub Pages is on (see the main README). It is separate from Together: its own icon and its own storage.

## What it does

- **Your own files at full quality.** Tap **Add music** and pick FLAC, WAV, AIFF, ALAC or MP3 files (on a computer you can drag them in). They are stored byte for byte and never re-encoded, so a 24-bit / 96 kHz FLAC stays 24-bit / 96 kHz. Encore reads the title, artist, album, track number and cover art from the file.
- **Free music to download.** **Search** looks through the Internet Archive's free music: live concerts shared with the bands' permission, public-domain recordings and Creative Commons albums. For each song Encore picks the best format on offer (24-bit FLAC, then FLAC, WAV, then the highest-bitrate MP3) that your browser can play. **Lossless only** (on by default) shows only albums that have FLAC or WAV. Tap the download arrow on a song, or **Download album**.
- **Spotify and YouTube Music links.** Tap **Add music → Spotify or YouTube Music link** (or paste a link into Search). In the Spotify or YouTube Music app, tap ⋯ → **Share → Copy link** on a song, album or playlist, then paste it. It goes into your library, playlists, Liked Songs and queue next to your own files, and plays through Spotify's or YouTube's official player, shown in the Now Playing screen or docked above the mini player.
- **The quality is shown everywhere:** FLAC / MP3 badges, **Hi-Res** for anything above CD quality, and the exact bit depth and sample rate in the player.
- Albums, artists, playlists and Liked Songs; shuffle, repeat, a queue (**Play next** / **Add to queue**) and a sleep timer.
- Lock-screen and headphone controls, and it keeps playing when the screen is off.
- **Save file to device** (⋯ menu) gives you the original file back, for example to put it in Files or copy it to another player.
- Remembers where you were, so it picks up the same song after a restart.

## Things to know

- **Spotify, Apple Music, Tidal, YouTube and similar services can't be downloaded from.** Their music is copy-protected, and saving it breaks their terms and copyright law. Music you bought as files (Bandcamp, Qobuz, 7digital, HDtracks…) or ripped from your own CDs works perfectly: add those files with **Add music**.
- **Spotify and YouTube links stream; they don't download.** They need internet and don't play offline. The quality is whatever Spotify or YouTube streams, not lossless files.
  - **Spotify** plays full songs only if you're signed in to Spotify in the same browser. Otherwise it plays 30-second previews. On iPhone, a Home Screen app has its own sign-in separate from Safari, so you may only get previews there.
  - **YouTube** shows the video while it plays (YouTube requires its player to be visible). Some record labels don't allow their videos to play outside YouTube. For those, Encore offers **⋯ → Open in YouTube**.
  - On phones, YouTube and Spotify players usually stop when the screen locks. Your own files and Internet Archive downloads keep playing.
  - Short `spotify.link/...` links can't be read. Open them in a browser first and copy the `open.spotify.com` address.
- **ALAC (Apple Lossless, .m4a)** plays in Safari (iPhone, iPad, Mac) but not in Chrome. FLAC and WAV play everywhere.
- Music lives in this browser's storage on this device. Deleting the app or clearing the browser's website data deletes the music too, so keep your original files. Each phone has its own library.
- On iPhone, add it to the Home Screen (Safari → Share → **Add to Home Screen**) before adding a large library: Safari keeps the storage of home-screen apps and can clear the storage of websites you haven't visited for a while.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page that loads the app |
| `app.js` | Everything: library, tag reading, Internet Archive search and downloads, Spotify/YouTube links, the player and all screens |
| `styles.css` | Look and feel (light and dark follow your phone's setting) |
| `sw.js` | Lets the app open instantly and offline. After changing a file here, change `CACHE = 'encore-v2'` to `v3`, `v4`… so phones pick up the update |
| `manifest.webmanifest`, `icons/` | App name and home-screen icon |
