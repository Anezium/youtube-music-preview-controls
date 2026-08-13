// ==UserScript==
// @name         YouTube Music Preview Sound Button
// @namespace    https://github.com/AneziaLabs
// @version      1.2.5
// @description  Restores sound and an interactive seek bar on YouTube inline previews when YouTube hides its native controls for music videos.
// @homepageURL  https://github.com/Anezium/youtube-music-preview-controls
// @supportURL   https://github.com/Anezium/youtube-music-preview-controls/issues
// @downloadURL  https://raw.githubusercontent.com/Anezium/youtube-music-preview-controls/main/youtube-music-preview-controls.user.js
// @updateURL    https://raw.githubusercontent.com/Anezium/youtube-music-preview-controls/main/youtube-music-preview-controls.user.js
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @grant        unsafeWindow
// @noframes
// ==/UserScript==

(() => {
  "use strict";

  const pageWindow = typeof unsafeWindow === "undefined" ? window : unsafeWindow;
  const pageDocument = pageWindow.document;
  const CONTROLS_SELECTOR = "yt-inline-player-controls";
  const NATIVE_MUTE_SELECTOR = "yt-mute-toggle-button, ytm-mute-button";
  const NATIVE_SEEK_SELECTOR = 'yt-progress-bar [role="slider"]';
  const BUTTON_CLASS = "anez-youtube-preview-sound";
  const SEEK_CLASS = "anez-youtube-preview-seek";
  const STYLE_ID = "anez-youtube-preview-sound-style";
  const guardedVideos = new Map();
  const seekStates = new WeakMap();
  const activeSeekPointers = new Map();
  let preferredAudible = null;

  function installStyles() {
    if (pageDocument.getElementById(STYLE_ID)) return;

    const style = pageDocument.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .${BUTTON_CLASS} {
        position: absolute;
        top: 8px;
        right: 8px;
        z-index: 10000;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: 0;
        border-radius: 999px;
        color: #fff;
        background: rgba(0, 0, 0, 0.72);
        cursor: pointer;
        pointer-events: auto;
        transition: background-color 120ms ease, transform 120ms ease, opacity 120ms ease;
      }

      .${BUTTON_CLASS}:hover {
        background: rgba(0, 0, 0, 0.9);
        transform: scale(1.05);
      }

      .${BUTTON_CLASS}:focus-visible {
        outline: 2px solid #fff;
        outline-offset: 2px;
      }

      .${BUTTON_CLASS}:disabled {
        cursor: default;
        opacity: 0.45;
        transform: none;
      }

      .${BUTTON_CLASS} svg {
        width: 24px;
        height: 24px;
        overflow: visible;
      }

      .${SEEK_CLASS} {
        --anez-progress: 0%;
        position: absolute;
        right: 52px;
        bottom: 7px;
        left: 12px;
        z-index: 10000;
        width: auto;
        height: 18px;
        margin: 0;
        padding: 0;
        appearance: none;
        -webkit-appearance: none;
        background: transparent;
        cursor: pointer;
        pointer-events: auto;
      }

      .${SEEK_CLASS}:disabled {
        cursor: default;
        opacity: 0.45;
      }

      .${SEEK_CLASS}::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: 999px;
        background:
          linear-gradient(to right, #f03 0 var(--anez-progress), rgba(255, 255, 255, 0.45) var(--anez-progress) 100%);
      }

      .${SEEK_CLASS}::-webkit-slider-thumb {
        width: 14px;
        height: 14px;
        margin-top: -5px;
        border: 2px solid #fff;
        border-radius: 50%;
        appearance: none;
        -webkit-appearance: none;
        background: #f03;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
        opacity: 0;
        transition: opacity 100ms ease, transform 100ms ease;
      }

      .${SEEK_CLASS}:hover::-webkit-slider-thumb,
      .${SEEK_CLASS}:focus-visible::-webkit-slider-thumb,
      .${SEEK_CLASS}[data-seeking="true"]::-webkit-slider-thumb {
        opacity: 1;
      }

      .${SEEK_CLASS}:focus-visible {
        outline: 2px solid #fff;
        outline-offset: 2px;
        border-radius: 4px;
      }
    `;
    (pageDocument.head || pageDocument.documentElement).append(style);
  }

  function getInlinePlayer(controls) {
    const preview = controls.closest("ytd-video-preview");
    const playerHost =
      preview?.querySelector("ytd-player#inline-player") ||
      pageDocument.querySelector("ytd-player#inline-player");

    try {
      return playerHost?.getPlayer?.() || null;
    } catch {
      return null;
    }
  }

  function getInlineVideo(controls) {
    const preview = controls.closest("ytd-video-preview");
    return (
      preview?.querySelector("ytd-player#inline-player video.html5-main-video") ||
      preview?.querySelector("video.html5-main-video") ||
      preview?.querySelector("video") ||
      null
    );
  }

  function isMuteGuardActive(video, state) {
    const controls = state.controls;
    return Boolean(
      state.audible &&
      controls?.isConnected &&
      !controls.querySelector(NATIVE_MUTE_SELECTOR) &&
      controls.querySelector(`.${BUTTON_CLASS}`)?.dataset.requestedSound === "audible" &&
      getInlineVideo(controls) === video
    );
  }

  function releaseVideoMute(video) {
    const state = guardedVideos.get(video);

    if (!state) return;

    state.audible = false;
    state.controls = null;
    try {
      delete video.muted;
    } catch {
      try {
        Object.defineProperty(video, "muted", state.descriptor);
      } catch {
        // The guard is disabled even if YouTube made the property non-configurable.
      }
    }
    guardedVideos.delete(video);
  }

  function guardVideoMute(video, controls) {
    let state = guardedVideos.get(video);

    if (!state) {
      const descriptor = Object.getOwnPropertyDescriptor(
        pageWindow.HTMLMediaElement.prototype,
        "muted",
      );
      if (!descriptor?.get || !descriptor?.set) return false;

      state = { audible: false, controls: null, descriptor };
      try {
        Object.defineProperty(video, "muted", {
          configurable: true,
          enumerable: descriptor.enumerable,
          get() {
            return descriptor.get.call(this);
          },
          set(value) {
            if (Boolean(value) && isMuteGuardActive(video, state)) return;
            descriptor.set.call(this, value);
          },
        });
        guardedVideos.set(video, state);
      } catch {
        return false;
      }
    }

    state.controls = controls;
    state.audible = true;
    try {
      state.descriptor.set.call(video, false);
      return true;
    } catch {
      return false;
    }
  }

  function isActuallyMuted(controls) {
    const video = getInlineVideo(controls);
    const player = getInlinePlayer(controls);
    let playerMuted = null;

    try {
      const state = player?.isMuted?.();
      if (state === true || state === false) playerMuted = state;
    } catch {
      // The media element remains a useful source of truth below.
    }

    if (video) {
      const videoMuted = video.muted || video.volume <= 0;
      return playerMuted === null ? videoMuted : videoMuted || playerMuted;
    }

    return playerMuted ?? true;
  }

  function setSoundState(controls, audible) {
    const player = getInlinePlayer(controls);
    const video = getInlineVideo(controls);

    if (video) {
      if (audible && !controls.querySelector(NATIVE_MUTE_SELECTOR)) {
        guardVideoMute(video, controls);
      } else {
        releaseVideoMute(video);
      }
    }

    try {
      if (audible) {
        const currentVolume = Number(player?.getVolume?.());
        if (!Number.isFinite(currentVolume) || currentVolume <= 0) {
          player?.setVolume?.(50);
        }
        player?.unMute?.();
      } else {
        player?.mute?.();
      }
    } catch {
      // The media-element fallback below still works when YouTube's facade does not.
    }

    if (!video) return;

    try {
      if (audible) {
        if (!Number.isFinite(video.volume) || video.volume <= 0) video.volume = 0.5;
        video.defaultMuted = false;
        video.muted = false;
        const playResult = video.play?.();
        playResult?.catch?.(() => {});
      } else {
        video.muted = true;
      }
    } catch {
      // YouTube may replace the media element while the preview is starting.
    }
  }

  function syncSoundPreference(controls, customButton = null) {
    if (preferredAudible === null) return;

    if (customButton) {
      customButton.dataset.requestedSound = preferredAudible ? "audible" : "muted";
    }

    const video = getInlineVideo(controls);
    if (isActuallyMuted(controls) === preferredAudible) {
      setSoundState(controls, preferredAudible);
    } else if (customButton && preferredAudible && video) {
      guardVideoMute(video, controls);
    } else if (!preferredAudible && video) {
      releaseVideoMute(video);
    }
  }

  function createIcon(muted) {
    const svg = pageDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    const speaker = pageDocument.createElementNS("http://www.w3.org/2000/svg", "path");
    speaker.setAttribute("d", "M4 9v6h4l5 4V5L8 9H4Z");
    speaker.setAttribute("fill", "currentColor");
    svg.append(speaker);

    const sound = pageDocument.createElementNS("http://www.w3.org/2000/svg", "path");
    sound.setAttribute("fill", "none");
    sound.setAttribute("stroke", "currentColor");
    sound.setAttribute("stroke-width", "2");
    sound.setAttribute("stroke-linecap", "round");

    if (muted) {
      sound.setAttribute("d", "m16.5 9 5 5m0-5-5 5");
    } else {
      sound.setAttribute("d", "M16 8.8a4 4 0 0 1 0 6.4M19 6a8 8 0 0 1 0 12");
    }

    svg.append(sound);
    return svg;
  }

  function updateButton(controls, button) {
    const player = getInlinePlayer(controls);
    const video = getInlineVideo(controls);
    let muted = isActuallyMuted(controls);
    let playable = false;

    try {
      playable =
        player?.getVideoData?.()?.isPlayable === true ||
        Boolean(video && video.readyState >= 1);
    } catch {
      playable = false;
    }

    button.disabled = !playable;
    button.setAttribute(
      "aria-label",
      muted
        ? "Activer le son de l\u2019aper\u00e7u"
        : "Couper le son de l\u2019aper\u00e7u",
    );
    button.title = button.getAttribute("aria-label");

    const nextState = muted ? "muted" : "audible";
    if (button.dataset.soundState !== nextState) {
      button.dataset.soundState = nextState;
      button.replaceChildren(createIcon(muted));
    }
  }

  function createButton(controls) {
    const button = pageDocument.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;

    for (const eventName of ["pointerdown", "mousedown", "mouseup"]) {
      button.addEventListener(eventName, (event) => event.stopPropagation());
    }

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();

      const audible = isActuallyMuted(controls);
      preferredAudible = audible;
      button.dataset.requestedSound = audible ? "audible" : "muted";
      setSoundState(controls, audible);

      for (const delay of [0, 50, 250, 750, 1500]) {
        pageWindow.setTimeout(() => {
          if (!button.isConnected) return;
          if (preferredAudible && button.dataset.requestedSound === "audible") {
            setSoundState(controls, true);
          }
          updateButton(controls, button);
        }, delay);
      }
    });

    updateButton(controls, button);
    return button;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const whole = Math.floor(seconds);
    const minutes = Math.floor(whole / 60);
    return `${minutes}:${String(whole % 60).padStart(2, "0")}`;
  }

  function getTiming(controls) {
    const player = getInlinePlayer(controls);
    const video = getInlineVideo(controls);
    let currentTime = Number.NaN;
    let duration = Number.NaN;

    try {
      currentTime = Number(player?.getCurrentTime?.());
      duration = Number(player?.getDuration?.());
    } catch {
      // Use the media-element values below.
    }

    if (!Number.isFinite(currentTime)) currentTime = Number(video?.currentTime);
    if (!Number.isFinite(duration) || duration <= 0) duration = Number(video?.duration);
    return { currentTime, duration };
  }

  function seekTo(controls, seconds) {
    const player = getInlinePlayer(controls);
    const video = getInlineVideo(controls);

    try {
      player?.seekTo?.(seconds, true);
    } catch {
      // The direct media seek below is the fallback.
    }

    try {
      if (video && Number.isFinite(video.duration)) video.currentTime = seconds;
    } catch {
      // Ignore transient seeks while YouTube swaps the preview video.
    }
  }

  function updateSeek(controls, seek) {
    const { currentTime, duration } = getTiming(controls);
    const ready = Number.isFinite(duration) && duration > 0;
    seek.disabled = !ready;
    if (!ready || seek.dataset.seeking === "true") return;

    const safeTime = Math.min(Math.max(Number.isFinite(currentTime) ? currentTime : 0, 0), duration);
    const progress = Math.round((safeTime / duration) * 1000);
    seek.value = String(progress);
    seek.style.setProperty("--anez-progress", `${progress / 10}%`);
    seek.setAttribute("aria-valuetext", `${formatTime(safeTime)} / ${formatTime(duration)}`);
    seek.title = `${formatTime(safeTime)} / ${formatTime(duration)}`;
  }

  function getSeekFromEvent(event) {
    const selector = `.${SEEK_CLASS}, ${CONTROLS_SELECTOR} ${NATIVE_SEEK_SELECTOR}`;
    return event.composedPath().find((node) => node?.matches?.(selector)) || null;
  }

  function getSeekState(seek) {
    let state = seekStates.get(seek);
    if (state) return state;

    const controls = seek.closest?.(CONTROLS_SELECTOR);
    if (!controls) return null;
    state = { controls, custom: seek.matches(`.${SEEK_CLASS}`) };
    seekStates.set(seek, state);
    return state;
  }

  function seekFromPointer(seek, clientX) {
    const state = getSeekState(seek);
    if (!state) return;

    const rect = seek.getBoundingClientRect();
    if (!Number.isFinite(rect.width) || rect.width <= 0) return;
    const progress = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    if (state.custom) {
      seek.value = String(Math.round(progress * 1000));
      seek.style.setProperty("--anez-progress", `${progress * 100}%`);
    }

    const { duration } = getTiming(state.controls);
    if (Number.isFinite(duration) && duration > 0) {
      seekTo(state.controls, progress * duration);
    }
  }

  function handleSeekPointer(event) {
    const capturedSeek = activeSeekPointers.get(event.pointerId);
    const seek = capturedSeek || getSeekFromEvent(event);
    if (!seek) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    if (event.type === "pointerdown") {
      activeSeekPointers.set(event.pointerId, seek);
      seek.dataset.seeking = "true";
      seek.focus?.({ preventScroll: true });
      try {
        seek.setPointerCapture?.(event.pointerId);
      } catch {
        // Pointer capture is optional; the window-level map still tracks the drag.
      }
      seekFromPointer(seek, event.clientX);
      return;
    }

    if (event.type === "pointermove") {
      if (capturedSeek) seekFromPointer(seek, event.clientX);
      return;
    }

    if (event.type === "pointerup") seekFromPointer(seek, event.clientX);
    seek.dataset.seeking = "false";
    activeSeekPointers.delete(event.pointerId);
    try {
      seek.releasePointerCapture?.(event.pointerId);
    } catch {
      // Ignore capture loss when YouTube replaces the preview during a drag.
    }

    const state = getSeekState(seek);
    if (state?.custom) updateSeek(state.controls, seek);
  }

  function shieldSeekCompatibilityEvent(event) {
    if (!getSeekFromEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function createSeek(controls) {
    const seek = pageDocument.createElement("input");
    seek.type = "range";
    seek.className = SEEK_CLASS;
    seek.min = "0";
    seek.max = "1000";
    seek.step = "1";
    seek.value = "0";
    seek.setAttribute("aria-label", "Position de l\u2019aper\u00e7u vid\u00e9o");

    seekStates.set(seek, { controls, custom: true });

    const applySeek = () => {
      const { duration } = getTiming(controls);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const progress = Number(seek.value) / 1000;
      seek.style.setProperty("--anez-progress", `${progress * 100}%`);
      seekTo(controls, progress * duration);
    };

    seek.addEventListener("input", applySeek);
    seek.addEventListener("change", () => {
      applySeek();
      seek.dataset.seeking = "false";
      updateSeek(controls, seek);
    });
    updateSeek(controls, seek);
    return seek;
  }

  function reconcileControls(controls) {
    const customButton = controls.querySelector(`.${BUTTON_CLASS}`);
    const customSeek = controls.querySelector(`.${SEEK_CLASS}`);
    const nativeSeek = controls.querySelector(NATIVE_SEEK_SELECTOR);
    if (nativeSeek) seekStates.set(nativeSeek, { controls, custom: false });

    if (controls.querySelector(NATIVE_MUTE_SELECTOR)) {
      const video = getInlineVideo(controls);
      if (video) releaseVideoMute(video);
      customButton?.remove();
      customSeek?.remove();
      if (preferredAudible === null) {
        preferredAudible = !isActuallyMuted(controls);
      } else {
        syncSoundPreference(controls);
      }
      return;
    }

    const button = customButton || createButton(controls);
    if (!customButton) controls.append(button);
    const seek = customSeek || createSeek(controls);
    if (!customSeek) controls.append(seek);
    syncSoundPreference(controls, button);
    updateButton(controls, button);
    updateSeek(controls, seek);
  }

  function handleNativeMuteClick(event) {
    const eventPath = event.composedPath();
    const nativeButton = eventPath.find(
      (node) => node?.matches?.(NATIVE_MUTE_SELECTOR) || node?.closest?.(NATIVE_MUTE_SELECTOR),
    );
    // Only the native mute button flips the preference: every other control in the
    // inline overlay (subtitles, expand, …) must leave the sound state untouched.
    if (!nativeButton) return;

    const controls =
      nativeButton.closest?.(NATIVE_MUTE_SELECTOR)?.closest?.(CONTROLS_SELECTOR) ||
      nativeButton.closest?.(CONTROLS_SELECTOR);
    if (!controls) return;

    // Capture the state before YouTube handles the click: the desired state is its inverse.
    preferredAudible = isActuallyMuted(controls);
  }

  function scan() {
    pageDocument.querySelectorAll(CONTROLS_SELECTOR).forEach(reconcileControls);
    for (const [video, state] of guardedVideos) {
      if (!isMuteGuardActive(video, state)) releaseVideoMute(video);
    }
  }

  installStyles();
  for (const eventName of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
    pageWindow.addEventListener(eventName, handleSeekPointer, true);
  }
  for (const eventName of ["mousedown", "mouseup", "click", "dblclick"]) {
    pageWindow.addEventListener(eventName, shieldSeekCompatibilityEvent, true);
  }
  pageDocument.addEventListener("click", handleNativeMuteClick, true);
  scan();

  const observer = new MutationObserver(scan);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });

  // The inline player can change mute state without mutating its controls DOM.
  pageWindow.setInterval(scan, 250);
})();
