"use client";

import { useState } from "react";

/** Shown only in the GitHub Pages demo build, so nobody mistakes sample data for a hosted product. */
export function DemoBanner() {
  const [gone, setGone] = useState(false);
  if (process.env.NEXT_PUBLIC_DEMO !== "1" || gone) return null;
  async function reset() {
    const { resetDemo } = await import("@/lib/demo/server");
    resetDemo();
    window.location.assign(window.location.pathname.split("/").slice(0, 2).join("/") + "/login/");
  }
  return (
    <div className="no-print flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">
      <span><b>Live demo.</b> Sample data runs in your browser. Nothing is sent to a server, and no database is hosted for it.</span>
      <button onClick={reset} className="font-medium underline">Reset demo data</button>
      <button onClick={() => setGone(true)} aria-label="Hide banner" className="text-amber-700">✕</button>
    </div>
  );
}
