import { cn } from "@/lib/utils";

/** A titled block of the comparison screen; `index` staggers its entrance. */
export function CompareSection({
  title,
  index = 0,
  children,
  className,
}: {
  title: string;
  index?: number;
  children: React.ReactNode;
  className?: string | undefined;
}) {
  return (
    <section
      className={cn("reveal mt-6", className)}
      style={{ "--i": index } as React.CSSProperties}
    >
      <h3 className="font-display mb-2.5 flex items-center gap-3 text-sm font-semibold text-silver">
        <span className="shrink-0">{title}</span>
        <span className="section-rule h-px flex-1" aria-hidden />
      </h3>
      {children}
    </section>
  );
}
