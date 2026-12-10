// The sample tour shown to prospects: a made-up penthouse built in the studio
// from written descriptions, then saved here as plain files so its link always
// works (public/demo/tzameret32). Opens at /tour/tzameret32.
import { TOUR_LIGHT_ORDER, type TourLight, type ViewEntry, type ViewPlan, type ViewSpace } from "./tour";

export const DEMO_TOUR_ID = "tzameret32";
const DIR = "/demo/tzameret32";

const NEXT = { yaw: 0.55, pitch: 0.02 };
const PREV = { yaw: 2.6, pitch: 0.02 };

const ROOMS: { id: string; title: string; titleEn: string; outdoors?: boolean; at?: [number, number] }[] = [
  { id: "qsr83ya2", title: "הרחוב והשכונה", titleEn: "Street and neighbourhood", outdoors: true },
  { id: "datdmqu1", title: "לובי", titleEn: "Lobby" },
  { id: "utk9vku0", title: "סלון", titleEn: "Living room", at: [0.48, 0.55] },
  { id: "x0kzrrji", title: "מטבח", titleEn: "Kitchen", at: [0.19, 0.62] },
  { id: "2f5lbu1g", title: "חדר שינה", titleEn: "Bedroom", at: [0.83, 0.64] },
  { id: "2xoeb2p5", title: "חדר רחצה", titleEn: "Bathroom", at: [0.82, 0.38] },
  { id: "o615ibwn", title: "מרפסת", titleEn: "Terrace", at: [0.5, 0.17] },
];

export function demoTour(lang: "he" | "en") {
  const spaces: ViewSpace[] = ROOMS.map((r, i) => ({
    id: r.id,
    title: lang === "en" ? r.titleEn : r.title,
    yaw: 0,
    outdoors: r.outdoors,
    links: [...(ROOMS[i + 1] ? [{ to: ROOMS[i + 1].id, ...NEXT }] : []), ...(ROOMS[i - 1] ? [{ to: ROOMS[i - 1].id, ...PREV }] : [])],
    panos: Object.fromEntries(TOUR_LIGHT_ORDER.map((l) => [l, `${DIR}/${r.id}_${l}.jpg`])) as Record<TourLight, string>,
  }));
  const entry: ViewEntry = { overview: `${DIR}/overview.jpg`, x: 0.5, y: 0.4, video: `${DIR}/approach.mp4` };
  const plan: ViewPlan = { image: `${DIR}/plan.webp`, points: Object.fromEntries(ROOMS.filter((r) => r.at).map((r) => [r.id, r.at!])) };
  return {
    spaces,
    entry,
    plan,
    name: lang === "en" ? "Tzameret 32 Penthouse" : "פנטהאוז צמרת 32",
    location: lang === "en" ? "Park Tzameret, Tel Aviv" : "פארק צמרת, תל אביב",
    cta: lang === "en" ? "Book a private tour" : "לתיאום סיור פרטי",
    phone: "*3200",
    website: "",
    logo: `${DIR}/logo.png`,
    demo: true,
  };
}
