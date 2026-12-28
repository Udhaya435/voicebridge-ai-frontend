import { Languages } from "lucide-react";
import { cn } from "@/utils/meeting";

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Languages className="h-5 w-5" />
      </div>
      <div className="leading-tight">
        <span className="text-base font-bold tracking-tight">VoiceBridge</span>
        <span className="ml-1 text-xs font-semibold text-primary">AI</span>
      </div>
    </div>
  );
}
