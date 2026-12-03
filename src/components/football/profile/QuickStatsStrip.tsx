import type { StatCard } from "@/lib/football/profile-view";

/** Only real, verified numbers. No cards at all (and no empty space) when there are none. */
export function QuickStatsStrip({ cards, note, title }: { cards: StatCard[]; note: string | null; title: string }) {
  if (cards.length === 0) return null;
  const cols =
    cards.length === 1 ? "grid-cols-1" : cards.length === 2 ? "grid-cols-2" : cards.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4";
  return (
    <section className="mt-5" aria-label={title}>
      <ul className={`grid gap-2 ${cols}`}>
        {cards.map((card, index) => (
          <li
            key={card.label}
            className="glass-panel aura-rim reveal rounded-xl px-3 py-3 text-center"
            style={{ "--i": index } as React.CSSProperties}
          >
            <p className="font-display text-silver-gradient text-2xl leading-none font-bold tabular-nums" style={{ direction: "ltr" }}>
              {card.value}
            </p>
            <p className="mt-1.5 text-[11px] text-muted-foreground">{card.label}</p>
            {card.hint && <p className="mt-0.5 truncate text-[10px] text-muted-foreground/70">{card.hint}</p>}
          </li>
        ))}
      </ul>
      {note && <p className="mt-1.5 px-1 text-[10px] leading-relaxed text-muted-foreground/80">{note}</p>}
    </section>
  );
}
