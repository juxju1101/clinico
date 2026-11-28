import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileFrameHeader } from "../../src/components/ui/MobileFrame";

describe("MobileFrameHeader safe-area and right-edge clipping", () => {
  test("applies safe-area top padding, min-w-0 center wrapper, and shrink-0 right cluster", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileFrameHeader, {
        backLabel: "Configure",
        backHref: "/configure",
        showProfileButton: false,
        showThemeToggle: false,
        center: React.createElement(
          "div",
          { className: "min-w-0 flex-1 truncate" },
          "Very Long Specialist Name / Lv.5"
        ),
        right: React.createElement(
          "div",
          { className: "flex shrink-0 items-center gap-1.5" },
          React.createElement("button", { type: "button" }, "End")
        ),
      })
    );

    assert.match(html, /pt-\[max\(0\.75rem,env\(safe-area-inset-top\)\)\]/);
    assert.match(html, /px-4/);
    assert.match(html, /min-w-0 flex-1 items-center justify-center/);
    assert.match(html, /flex shrink-0 items-center gap-1\.5/);
    assert.match(html, />End<\/button>/);
  });
});
