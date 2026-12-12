"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type AppShellProps = {
  className?: string;
  children: React.ReactNode;
};

/**
 * AppShell - Unified layout wrapper for all non-auth routes
 * Extends the same visual system as AuthShell: black background, minimal styling, no effects
 */
export function AppShell({ className, children }: AppShellProps) {
  return (
    <div
      className={cn(
        "min-h-[calc(100dvh-4rem)] bg-black text-white px-4 sm:px-8 py-8",
        className
      )}
    >
      {children}
    </div>
  );
}

export default AppShell;
