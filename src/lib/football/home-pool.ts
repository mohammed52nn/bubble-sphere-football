import { ROSTER } from "./roster";
import { shuffled } from "./query-classify";

/**
 * Who can appear on the home screen. Names only: no club or "current / retired" claim is ever
 * stored or shown here, so nothing can go stale. Each group mixes players of today with legends.
 */
export type Role = "player" | "keeper" | "coach";
export interface HomePerson {
  latinName: string;
  displayName: string;
  role: Role;
}

const make = (role: Role, rows: [string, string][]): HomePerson[] =>
  rows.map(([latinName, displayName]) => ({ latinName, displayName, role }));

const LEGENDS = make("player", [
  ["Pelé", "بيليه"], ["Diego Maradona", "دييغو مارادونا"], ["Zinedine Zidane", "زين الدين زيدان"],
  ["Ronaldinho", "رونالدينيو"], ["Thierry Henry", "تييري هنري"], ["Andrés Iniesta", "أندريس إنييستا"],
  ["Xavi", "تشافي"], ["Francesco Totti", "فرانشيسكو توتي"], ["Paolo Maldini", "باولو مالديني"],
  ["Roberto Baggio", "روبيرتو باجيو"], ["Johan Cruyff", "يوهان كرويف"], ["Franz Beckenbauer", "فرانتس بيكنباور"],
  ["Michel Platini", "ميشيل بلاتيني"], ["Zlatan Ibrahimović", "زلاتان إبراهيموفيتش"], ["Wayne Rooney", "واين روني"],
  ["Steven Gerrard", "ستيفن جيرارد"], ["Frank Lampard", "فرانك لامبارد"], ["David Beckham", "ديفيد بيكهام"],
  ["Kaká", "كاكا"], ["Andrea Pirlo", "أندريا بيرلو"], ["Samuel Eto'o", "صامويل إيتو"],
  ["Didier Drogba", "ديدييه دروغبا"], ["Alessandro Del Piero", "أليساندرو ديل بييرو"],
  ["Roberto Carlos", "روبرتو كارلوس"], ["Cafu", "كافو"], ["Carles Puyol", "كارليس بويول"],
]);

const KEEPERS = make("keeper", [
  ["Thibaut Courtois", "تيبو كورتوا"], ["Alisson Becker", "أليسون بيكر"], ["Marc-André ter Stegen", "مارك أندريه تير شتيغن"],
  ["Gianluigi Donnarumma", "جانلويجي دوناروما"], ["Manuel Neuer", "مانويل نوير"], ["Emiliano Martínez", "إيميليانو مارتينيز"],
  ["Yassine Bounou", "ياسين بونو"], ["Mike Maignan", "مايك مينيان"], ["Jan Oblak", "يان أوبلاك"], ["Ederson", "إيدرسون"],
  ["Gianluigi Buffon", "جانلويجي بوفون"], ["Iker Casillas", "إيكر كاسياس"], ["Oliver Kahn", "أوليفر كان"],
  ["Peter Schmeichel", "بيتر شمايكل"], ["Lev Yashin", "ليف ياشين"], ["Petr Čech", "بيتر تشيك"],
  ["Edwin van der Sar", "إدوين فان دير سار"], ["Essam El-Hadary", "عصام الحضري"], ["Dino Zoff", "دينو زوف"],
]);

const COACHES = make("coach", [
  ["Pep Guardiola", "بيب غوارديولا"], ["Carlo Ancelotti", "كارلو أنشيلوتي"], ["Mikel Arteta", "ميكيل أرتيتا"],
  ["Arne Slot", "أرنه سلوت"], ["Hansi Flick", "هانسي فليك"], ["Luis Enrique", "لويس إنريكي"],
  ["Diego Simeone", "دييغو سيميوني"], ["José Mourinho", "جوزيه مورينيو"], ["Antonio Conte", "أنطونيو كونتي"],
  ["Thomas Tuchel", "توماس توخل"], ["Alex Ferguson", "أليكس فيرغسون"], ["Arsène Wenger", "أرسين فينغر"],
  ["Jürgen Klopp", "يورغن كلوب"], ["Fabio Capello", "فابيو كابيلو"], ["Marcello Lippi", "مارتشيلو ليبي"],
  ["Arrigo Sacchi", "أريغو ساكي"], ["Vicente del Bosque", "فيسنتي ديل بوسكي"], ["Rinus Michels", "رينوس ميشيلز"],
  ["Bobby Robson", "بوبي روبسون"], ["Helenio Herrera", "هيلينيو هيريرا"],
]);

const TODAY = make("player", ROSTER.map((p) => [p.latinName, p.displayName] as [string, string]));

export const HOME_POOL: Record<Role, HomePerson[]> = {
  player: [...TODAY, ...LEGENDS],
  keeper: KEEPERS,
  coach: COACHES,
};

/** What the home screen shows: 9 players, 1 goalkeeper and 1 coach, all random, in random order. */
export const HOME_MIX: Record<Role, number> = { player: 9, keeper: 1, coach: 1 };
export const HOME_SIZE = HOME_MIX.player + HOME_MIX.keeper + HOME_MIX.coach;

export function pickHome(skip: ReadonlySet<string> = new Set(), random: () => number = Math.random): HomePerson[] {
  const picks: HomePerson[] = [];
  for (const role of Object.keys(HOME_MIX) as Role[]) {
    const free = HOME_POOL[role].filter((p) => !skip.has(p.latinName));
    const source = free.length >= HOME_MIX[role] ? free : HOME_POOL[role];
    picks.push(...shuffled(source, random).slice(0, HOME_MIX[role]));
  }
  return shuffled(picks, random);
}
