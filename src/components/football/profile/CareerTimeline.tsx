import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { CareerStep } from "@/lib/football/types";
import { stepDetails } from "@/lib/football/profile-view";
import { initialsOf } from "@/lib/football/format";
import { ClubLogo } from "./ClubLogo";

/** Career as a vertical timeline, oldest first. Each stop opens to show only what the data really holds. */
export function CareerTimeline({ career }: { career: CareerStep[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ol className="relative glass-card px-4 py-2">
      <span className="timeline-line pointer-events-none absolute inset-y-4 start-[2.2rem] w-px" aria-hidden />
      {career.map((step, index) => {
        const d = stepDetails(career, index);
        const rows: [string, string][] = [];
        if (d?.from) rows.push(["من", d.from]);
        if (d?.open) rows.push(["إلى", "حتى الآن"]);
        else if (d?.to) rows.push(["إلى", d.to]);
        if (d?.duration) rows.push(["المدة", d.duration]);
        if (d?.previousClub) rows.push(["جاء من", d.previousClub]);
        if (d?.nextClub) rows.push(["انتقل إلى", d.nextClub]);
        if (d?.matches != null) rows.push(["المباريات", String(d.matches)]);
        if (d?.goals != null) rows.push(["الأهداف", String(d.goals)]);
        const expandable = rows.length > 0 || !!step.note;
        const isOpen = open === index;
        const current = d?.open === true;
        return (
          <li key={`${step.club}-${index}`} className="reveal py-1.5" style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
            <button
              type="button"
              disabled={!expandable}
              aria-expanded={expandable ? isOpen : undefined}
              onClick={() => setOpen(isOpen ? null : index)}
              className="flex w-full items-center gap-3 rounded-lg py-1.5 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className={`timeline-node relative z-[1] flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full ${current ? "timeline-node-current" : ""}`}>
                <ClubLogo src={step.logo} alt="" className="h-7 w-7" />
                {!step.logo && <span className="text-[10px] font-semibold text-silver/80">{initialsOf(step.club)}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{step.club}</span>
                <span className="block text-[11px] text-muted-foreground" style={{ direction: "ltr", textAlign: "start" }}>
                  {step.period}
                  {d?.duration ? ` · ${d.duration}` : ""}
                </span>
              </span>
              {expandable && (
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}
                  aria-hidden
                />
              )}
            </button>
            {expandable && (
              <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="overflow-hidden">
                  <dl className="ms-[3.25rem] me-1 mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5 pb-2 text-xs">
                    {rows.map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-[10px] text-muted-foreground">{label}</dt>
                        <dd className="truncate font-medium text-foreground">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {step.note && <p className="ms-[3.25rem] pb-2 text-xs leading-relaxed text-muted-foreground">{step.note}</p>}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
