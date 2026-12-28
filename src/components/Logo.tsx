import { Languages } from "lucide-react";
import { cn } from "@/utils/meeting";

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-white shadow-sm ring-1 ring-white/15">
        <Languages className="h-[18px] w-[18px]" />
      </div>
      {!compact && (
        <div className="flex items-baseline gap-1 leading-none">
          <span className="font-display text-[17px] font-bold tracking-tight text-foreground">
            VoiceBridge
          </span>
          <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
            AI
          </span>
        </div>
      )}
    </div>
  );
}
