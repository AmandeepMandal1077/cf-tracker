"use client";

import AppShell from "@/components/layouts/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdminPage() {
  return (
    <AppShell>
      <Card className="border-white/10 bg-neutral-950 text-white shadow-none">
        <CardHeader>
          <CardTitle className="text-lg">Admin</CardTitle>
        </CardHeader>
        <CardContent className="text-neutral-300">
          Minimal admin area. Add controls here.
        </CardContent>
      </Card>
    </AppShell>
  );
}
