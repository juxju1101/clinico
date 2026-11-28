import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesktopHeader } from "../../src/components/ui/DesktopFrame";
import { MobileFrameHeader } from "../../src/components/ui/MobileFrame";

describe("Header auth placement & logged-out profile guard", () => {
  test("DesktopHeader renders Log In and Sign Up buttons instead of /profile link when logged out", () => {
    const html = renderToStaticMarkup(
      React.createElement(DesktopHeader, {
        subtitle: "Clinical Simulation",
        showThemeToggle: false,
      })
    );

    assert.match(html, /Log In/);
    assert.match(html, /Sign Up/);
    assert.doesNotMatch(html, /href="\/profile"/);
  });

  test("MobileFrameHeader renders login button instead of /profile link when logged out", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileFrameHeader, {
        brand: "Clinico",
        showThemeToggle: false,
      })
    );

    assert.match(html, /aria-label="Log in to your account"/);
    assert.doesNotMatch(html, /href="\/profile"/);
  });

  test("Landing pages omit Guest mode box and streak metrics", () => {
    const desktopSrc = fs.readFileSync(
      path.resolve("src/components/desktop/DesktopDashboard.tsx"),
      "utf8"
    );
    const mobileSrc = fs.readFileSync(
      path.resolve("src/components/dashboard/DashboardWindow.tsx"),
      "utf8"
    );

    assert.doesNotMatch(desktopSrc, /Guest mode/);
    assert.doesNotMatch(mobileSrc, /Guest mode/);
    assert.doesNotMatch(desktopSrc, /currentStreakDays/);
    assert.doesNotMatch(mobileSrc, /currentStreakDays/);
    assert.match(desktopSrc, /grid-cols-3/);
    assert.match(desktopSrc, /practice`/);
  });

  test("Profile views guard unauthenticated access with useRequireAuth", () => {
    const desktopProfileSrc = fs.readFileSync(
      path.resolve("src/components/desktop/DesktopProfileView.tsx"),
      "utf8"
    );
    const mobileProfileSrc = fs.readFileSync(
      path.resolve("src/components/profile/MobileProfileView.tsx"),
      "utf8"
    );
    const guardSrc = fs.readFileSync(
      path.resolve("src/hooks/useRequireAuth.ts"),
      "utf8"
    );

    assert.match(desktopProfileSrc, /useRequireAuth\("login"\)/);
    assert.match(mobileProfileSrc, /useRequireAuth\("login"\)/);
    assert.match(guardSrc, /router\.replace\(`\/\?auth=\$\{mode\}`\)/);
    assert.match(guardSrc, /openAuthModal\(mode\)/);
  });
});
