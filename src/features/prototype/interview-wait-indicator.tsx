import { Hourglass } from "lucide-react";
import type { ReactNode } from "react";

export function InterviewWaitIndicator({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-start gap-2">
      <Hourglass
        aria-hidden="true"
        focusable="false"
        className="mt-0.5 size-4 shrink-0 motion-safe:animate-spin"
      />
      <span>{children}</span>
    </span>
  );
}
