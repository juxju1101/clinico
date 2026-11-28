import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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
  test("live / unmuted state shows Mic icon, emerald tint, hidden mobile label, and aria-pressed=false", () => {
    const html = renderDock({ isListening: true, isMuted: false });
    assert.match(html, /aria-label="Mute microphone"/);
    assert.match(html, /aria-pressed="false"/);
    assert.match(html, /lucide-mic\b/);
    assert.doesNotMatch(html, /lucide-mic-off\b/);
    assert.match(
      html,
      /border-emerald-600\/50 bg-emerald-500\/12 text-emerald-700 hover:border-emerald-600\/80 dark:border-emerald-500\/50 dark:bg-emerald-500\/12 dark:text-emerald-400/
    );
    assert.match(html, /h-11 w-11 md:w-auto/);
    assert.match(html, /class="hidden md:inline">Mute<\/span>/);
  });

  test("muted state shows MicOff icon, rose tint, hidden mobile label, and aria-pressed=true", () => {
    const html = renderDock({ isListening: false, isMuted: true });
    assert.match(html, /aria-label="Unmute microphone"/);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, /lucide-mic-off\b/);
    assert.match(
      html,
      /border-rose-600\/50 bg-rose-500\/12 text-rose-700 hover:border-rose-600\/80 dark:border-rose-500\/60 dark:bg-rose-500\/15 dark:text-rose-400/
    );
    assert.match(html, /class="hidden md:inline">Unmute<\/span>/);
  });

  test("falls back to !isListening when isMuted is omitted", () => {
    const html = renderDock({ isListening: false });
    assert.match(html, /aria-label="Unmute microphone"/);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, /class="hidden md:inline">Unmute<\/span>/);
  });

  test("connecting state disables mic button and shows Connecting…", () => {
    const html = renderDock({
      isListening: false,
      isMuted: false,
      isConnecting: true,
    });
    assert.match(html, /aria-label="Connecting microphone"/);
    assert.match(html, /disabled=""/);
    assert.match(html, /class="hidden md:inline">Connecting…<\/span>/);
  });

  test("speaker mute toggle reflects audioEnabled state when onToggleAudio is provided", () => {
    const onHtml = renderDock({
      audioEnabled: true,
      onToggleAudio: () => {},
    });
    assert.match(onHtml, /aria-label="Mute patient audio"/);
    assert.match(onHtml, /aria-pressed="false"/);
    assert.match(onHtml, /lucide-volume-2/);
    assert.match(onHtml, /class="hidden md:inline">Speaker<\/span>/);

    const mutedHtml = renderDock({
      audioEnabled: false,
      onToggleAudio: () => {},
    });
    assert.match(mutedHtml, /aria-label="Unmute patient audio"/);
    assert.match(mutedHtml, /aria-pressed="true"/);
    assert.match(mutedHtml, /lucide-volume-x/);
    assert.match(
      mutedHtml,
      /border-rose-600\/50 bg-rose-500\/12 text-rose-700 hover:border-rose-600\/80 dark:border-rose-500\/60 dark:bg-rose-500\/15 dark:text-rose-400/
    );
    assert.match(mutedHtml, /class="hidden md:inline">Speaker muted<\/span>/);

    const omittedHtml = renderDock({ onToggleAudio: undefined });
    assert.doesNotMatch(omittedHtml, /patient audio/);
  });

  test("write mode hides talk call controls and renders text input", () => {
    const html = renderDock({ mode: "write", onToggleAudio: () => {} });
    assert.doesNotMatch(html, /Mute microphone/);
    assert.doesNotMatch(html, /patient audio/);
    assert.match(html, /aria-label="Send message"/);
  });

  test("renders rightActions in both talk and write modes", () => {
    const rightActions = React.createElement(
      React.Fragment,
      null,
      React.createElement("button", { type: "button" }, "Coach Hint"),
      React.createElement("button", { type: "button" }, "Patient Chart 0/11")
    );

    const talkHtml = renderDock({ mode: "talk", rightActions });
    assert.match(talkHtml, /ml-auto flex shrink-0 items-center gap-2/);
    assert.match(talkHtml, /Coach Hint/);
    assert.match(talkHtml, /Patient Chart 0\/11/);

    const writeHtml = renderDock({ mode: "write", rightActions });
    assert.match(writeHtml, /ml-auto flex shrink-0 items-center gap-2/);
    assert.match(writeHtml, /Coach Hint/);
    assert.match(writeHtml, /Patient Chart 0\/11/);
  });

  test("keeps write input enabled with aria-busy=true when isBusy is true while disabling only the Send button", () => {
    const html = renderDock({
      mode: "write",
      draftText: "Do you have chest pain?",
      isBusy: true,
    });

    const inputMatch = html.match(/<input\b[^>]*>/);
    assert.ok(inputMatch, "Expected text <input> element");
    assert.match(inputMatch[0], /aria-busy="true"/);
    assert.doesNotMatch(inputMatch[0], /\bdisabled\b/);

    const sendBtnMatch = html.match(/<button\b[^>]*aria-label="Send message"[^>]*>/);
    assert.ok(sendBtnMatch, "Expected Send button element");
    assert.match(sendBtnMatch[0], /\bdisabled=""/);
  });

  test("prevents Send button mousedown from stealing input focus and guards modal focus", () => {
    const source = fs.readFileSync(
      path.resolve("src/components/ui/InteractionDock.tsx"),
      "utf8"
    );

    assert.match(source, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/);
    assert.match(source, /preventScroll:\s*true/);
    assert.match(source, /\[role="dialog"\]\[aria-modal="true"\]/);
  });

  test("renders voiceHint inline with high-contrast light/dark classes when provided", () => {
    const html = renderDock({
      mode: "talk",
      voiceHint: "Microphone permission denied. Switch to Write mode.",
    });

    assert.match(
      html,
      /text-rose-700 dark:text-rose-400[^>]*>Microphone permission denied\. Switch to Write mode\./
    );
  });
});
