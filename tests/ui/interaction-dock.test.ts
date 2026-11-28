import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  InteractionDock,
  type InteractionDockProps,
} from "../../src/components/ui/InteractionDock";

function renderDock(overrides: Partial<InteractionDockProps> = {}): string {
  const props: InteractionDockProps = {
    mode: "talk",
    onModeChange: () => {},
    draftText: "",
    onDraftChange: () => {},
    onSendText: () => {},
    isListening: true,
    onToggleListening: () => {},
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(InteractionDock, props));
}

describe("InteractionDock telephone-style call controls", () => {
  test("live / unmuted state shows Mic icon, Mute label, and aria-pressed=false", () => {
    const html = renderDock({ isListening: true, isMuted: false });
    assert.match(html, /aria-label="Mute microphone"/);
    assert.match(html, /aria-pressed="false"/);
    assert.match(html, /lucide-mic\b/);
    assert.doesNotMatch(html, /lucide-mic-off\b/);
    assert.match(html, />Mute<\/span>/);
    assert.match(html, /Mic live · Speak naturally/);
  });

  test("muted state shows MicOff icon, Unmute label, and aria-pressed=true", () => {
    const html = renderDock({ isListening: false, isMuted: true });
    assert.match(html, /aria-label="Unmute microphone"/);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, /lucide-mic-off\b/);
    assert.match(html, />Unmute<\/span>/);
    assert.match(html, /Mic muted · Tap Unmute or hold Space/);
  });

  test("falls back to !isListening when isMuted is omitted", () => {
    const html = renderDock({ isListening: false });
    assert.match(html, /aria-label="Unmute microphone"/);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, />Unmute<\/span>/);
  });

  test("connecting state disables mic button and shows Connecting…", () => {
    const html = renderDock({
      isListening: false,
      isMuted: false,
      isConnecting: true,
    });
    assert.match(html, /aria-label="Connecting microphone"/);
    assert.match(html, /disabled=""/);
    assert.match(html, />Connecting…<\/span>/);
    assert.match(html, /Connecting voice…/);
  });

  test("speaker mute toggle reflects audioEnabled state when onToggleAudio is provided", () => {
    const onHtml = renderDock({
      audioEnabled: true,
      onToggleAudio: () => {},
    });
    assert.match(onHtml, /aria-label="Mute patient audio"/);
    assert.match(onHtml, /lucide-volume-2/);
    assert.match(onHtml, />Speaker<\/span>/);

    const mutedHtml = renderDock({
      audioEnabled: false,
      onToggleAudio: () => {},
    });
    assert.match(mutedHtml, /aria-label="Unmute patient audio"/);
    assert.match(mutedHtml, /lucide-volume-x/);
    assert.match(mutedHtml, />Speaker muted<\/span>/);

    const omittedHtml = renderDock({ onToggleAudio: undefined });
    assert.doesNotMatch(omittedHtml, /patient audio/);
  });

  test("write mode hides talk call controls and renders text input", () => {
    const html = renderDock({ mode: "write", onToggleAudio: () => {} });
    assert.doesNotMatch(html, /Mute microphone/);
    assert.doesNotMatch(html, /patient audio/);
    assert.match(html, /aria-label="Send message"/);
  });
});
