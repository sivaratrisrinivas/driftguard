import { Suspense } from "react";
import DriftGuardApp from "@/components/DriftGuardApp";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-4xl px-6 py-20 text-center text-sm text-[#64605A]">
          Loading DriftGuard…
        </main>
      }
    >
      <DriftGuardApp />
    </Suspense>
  );
}
