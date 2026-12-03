import { useState } from "react";
import { groupAchievements, type AchievementGroup } from "@/lib/football/profile-view";

const GROUPS: { key: AchievementGroup; title: string; icon: string }[] = [
  { key: "team", title: "بطولات جماعية", icon: "🏆" },
  { key: "individual", title: "جوائز فردية", icon: "⭐" },
  { key: "record", title: "أرقام قياسية", icon: "📈" },
  { key: "other", title: "تكريمات أخرى", icon: "🎖️" },
];
const PREVIEW = 8;

/** Team trophies, personal awards and records in separate groups; a group with nothing in it is not drawn. */
export function Achievements({ items }: { items: string[] }) {
  const grouped = groupAchievements(items);
  const [expanded, setExpanded] = useState<Set<AchievementGroup>>(new Set());
  const present = GROUPS.filter((g) => grouped[g.key].length > 0);
  if (present.length === 0) return null;
  return (
    <div className="space-y-4">
      {present.map((group) => {
        const list = grouped[group.key];
        const all = expanded.has(group.key);
        const shown = all ? list : list.slice(0, PREVIEW);
        return (
          <div key={group.key}>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span aria-hidden>{group.icon}</span>
              {group.title}
              <span className="rounded-full bg-secondary/50 px-1.5 text-[10px] tabular-nums">{list.length}</span>
            </p>
            <ul className="flex flex-wrap gap-2">
              {shown.map((item, index) => (
                <li
                  key={item}
                  className="glass-panel reveal rounded-full px-3 py-1.5 text-xs text-silver"
                  style={{ "--i": Math.min(index, 8) } as React.CSSProperties}
                >
                  {item}
                </li>
              ))}
            </ul>
            {list.length > PREVIEW && (
              <button
                type="button"
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(group.key)) next.delete(group.key);
                    else next.add(group.key);
                    return next;
                  })
                }
                className="mt-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {all ? "عرض أقل" : `عرض الكل (${list.length})`}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
