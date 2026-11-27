"use client";

import { useState, type ReactNode } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Button, Panel } from "@/components/ui";

export interface DesktopPlaceholderProps {
  sectionTitle: string;
  mobilePreview: ReactNode;
}

export function DesktopPlaceholder({
  sectionTitle,
  mobilePreview,
}: DesktopPlaceholderProps) {
  const [previewMobile, setPreviewMobile] = useState(false);

  if (previewMobile) {
    return (
      <div className="relative min-h-dvh w-full bg-background">
        <div className="fixed right-4 top-4 z-50">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewMobile(false)}
          >
            <Monitor className="h-3.5 w-3.5 text-primary" />
            Desktop View
          </Button>
        </div>
        {mobilePreview}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border px-8 py-4">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-primary" />
          <span className="font-mono text-xs font-semibold uppercase tracking-widest text-foreground">
            Avelios
          </span>
          <span className="text-xs text-muted">/ {sectionTitle}</span>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewMobile(true)}
          >
            <Smartphone className="h-3.5 w-3.5 text-primary" />
            Mobile Preview
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-8">
        <Panel className="max-w-md space-y-4 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
            <Monitor className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Desktop Website — {sectionTitle}
            </h1>
            <p className="text-xs leading-relaxed text-muted">
              Small screens and mobile devices automatically switch to the mobile
              version. The dedicated desktop layout will be built here next.
            </p>
          </div>
          <div className="pt-2">
            <Button
              variant="primary"
              size="md"
              onClick={() => setPreviewMobile(true)}
            >
              <Smartphone className="h-4 w-4" />
              Preview Mobile Version
            </Button>
          </div>
        </Panel>
      </main>
    </div>
  );
}
