/**
 * "How to find players": the ways to search that the app really understands, each with an example the
 * visitor can tap. The examples are checked against the real query reader in the tests, so a change to
 * the search can never leave the help promising something it no longer does.
 */
export type TipKind = "entity" | "league" | "nation" | "position";

export interface FindTip {
  id: string;
  /** The way to search, in a few words. */
  way: string;
  /** What it gives back. */
  text: string;
  /** A real query; tapping it runs the search. */
  example: string;
  /** What the search reads the example as. */
  kind: TipKind;
  /** Where the example also names a position, the line of the team it must be read as. */
  position?: "goalkeeper" | "defender" | "midfielder" | "forward";
}

export const FIND_TIPS: readonly FindTip[] = [
  {
    id: "name",
    way: "باسم لاعب",
    text: "بالعربية أو بالإنجليزية، وتظهر الاقتراحات وأنت تكتب.",
    example: "ميسي",
    kind: "entity",
  },
  {
    id: "club",
    way: "بنادٍ",
    text: "يعرض لاعبي النادي الحاليين.",
    example: "لاعبو برشلونة",
    kind: "entity",
  },
  {
    id: "league",
    way: "بدوري",
    text: "نجوم الدوري، وأكثرهم بحثًا هذه الأيام في المقدمة.",
    example: "الدوري السعودي",
    kind: "league",
  },
  {
    id: "nation",
    way: "ببلدٍ أو منتخب",
    text: "أبرز لاعبي ذلك البلد.",
    example: "أفضل لاعبي مصر",
    kind: "nation",
  },
  {
    id: "position",
    way: "بمركز",
    text: "حراس المرمى أو المدافعون أو لاعبو الوسط أو المهاجمون.",
    example: "حراس المرمى",
    kind: "position",
    position: "goalkeeper",
  },
  {
    id: "mixed",
    way: "مركز مع دوري",
    text: "اجمع المركز مع الدوري في جملة واحدة.",
    example: "مهاجمين الدوري الإنجليزي",
    kind: "league",
    position: "forward",
  },
];

/** The other ways in: tapping, holding, shuffling and comparing. Plain sentences, nothing to run. */
export const FIND_HABITS: readonly string[] = [
  "اضغط على أي فقاعة لفتح ملف اللاعب.",
  "اضغط مطوّلًا على الفقاعة لتثبيتها أو إضافتها إلى المفضّلة أو مقارنتها أو مشاركتها.",
  "زر التحديث في أعلى الصفحة يجلب مجموعة جديدة من اللاعبين.",
  "زر «قارن بين اللاعبين» فوق خانة البحث يضع لاعبَين وجهًا لوجه.",
];
