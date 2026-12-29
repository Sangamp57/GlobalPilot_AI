import { cn } from "@/lib/utils";

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[10px] bg-primary text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]", className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 32 32" width={size} height={size} fill="none">
        <path d="M7 21.5 25 7.5l-5.6 17-4-6.6L7 21.5Z" fill="currentColor" />
        <path d="M15.4 17.9 25 7.5" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="24.6" cy="23.6" r="2.2" fill="var(--accent)" />
      </svg>
    </span>
  );
}

export function Logo({ compact, className, dark }: { compact?: boolean; className?: string; dark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={32} />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className={cn("text-[15px] font-semibold tracking-tight", dark ? "text-white" : "text-fg")}>GlobalPilot AI</span>
          <span className={cn("mt-1 text-[10.5px] font-medium tracking-[0.18em] uppercase", dark ? "text-slate-400" : "text-muted")}>智航跨境</span>
        </span>
      ) : null}
    </span>
  );
}
