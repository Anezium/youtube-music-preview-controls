# YouTube Music Preview Controls

A small Tampermonkey userscript that restores sound and seeking controls on YouTube inline previews when YouTube hides them for music-classified videos.

![YouTube music inline preview with restored sound and seek controls](assets/youtube-music-preview-controls.png)

## Features

- Adds a mute/unmute button to affected music previews.
- Keeps that button synchronized with YouTube's native mute button on regular previews.
- Adds a clickable, draggable, and keyboard-accessible seek bar.
- Works around YouTube reporting the inline player as unmuted while keeping the underlying media element muted.
- Leaves YouTube's native controls untouched when they are already available.
- Supports YouTube's single-page navigation and dynamically created previews.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) in a Chromium-based browser.
2. Open the [userscript installation link](https://raw.githubusercontent.com/Anezium/youtube-music-preview-controls/main/youtube-music-preview-controls.user.js).
3. Confirm the installation in Tampermonkey.
4. Refresh any YouTube tabs that were already open.

## Usage

Hover a YouTube video thumbnail to start its inline preview. On affected music videos:

- Use the button in the upper-right corner to enable or disable sound.
- Click or drag the progress bar along the bottom to seek.
- Focus the progress bar and use the arrow keys for keyboard seeking.

The sound choice is shared between music previews and regular previews: changing either
mute button updates the state used by the other player.

## Why this exists

Some YouTube music previews omit the native sound and caption controls. In this state, YouTube's player API can report that the preview is unmuted while the underlying `<video>` element remains forcibly muted. This userscript keeps the real media element in sync with the user's sound choice and exposes an interactive seek control.

## Privacy

The userscript runs only on `https://www.youtube.com/*`. It does not collect, store, or transmit data.

## License

[MIT](LICENSE)
