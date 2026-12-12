// Everything the app knows about real-estate shots: rooms, camera moves,
// light, output formats and AI models. Prompts are built from these.

export type Aspect = "9:16" | "4:5" | "1:1" | "16:9";

export const ASPECTS: Record<Aspect, { w: number; h: number; label: string; hint: string; hintEn: string }> = {
  "9:16": { w: 1080, h: 1920, label: "9:16", hint: "Reel וסטורי", hintEn: "Reels and Stories" },
  "4:5": { w: 1080, h: 1350, label: "4:5", hint: "פיד", hintEn: "Feed" },
  "1:1": { w: 1080, h: 1080, label: "1:1", hint: "ריבוע", hintEn: "Square" },
  "16:9": { w: 1920, h: 1080, label: "16:9", hint: "אתר ויוטיוב", hintEn: "Website and YouTube" },
};

export type MotionId =
  | "push_in"
  | "pull_out"
  | "slide"
  | "orbit"
  | "drone_rise"
  | "tilt_up"
  | "walkthrough";

// Ken Burns parameters are used for the free preview (before AI video exists).
// s = scale, x/y = offset as a fraction of the frame.
export type KB = { s0: number; s1: number; x0: number; x1: number; y0: number; y1: number };

export const MOTIONS: Record<MotionId, { he: string; eng: string; en: string; kb: KB }> = {
  push_in: {
    he: "דולי פנימה",
    eng: "Dolly in",
    en: "The camera performs a slow, smooth dolly-in, moving steadily forward into the space.",
    kb: { s0: 1.0, s1: 1.16, x0: 0, x1: 0, y0: 0, y1: 0 },
  },
  pull_out: {
    he: "דולי החוצה",
    eng: "Dolly out",
    en: "The camera performs a slow, smooth dolly-out, moving backward to gradually reveal more of the space.",
    kb: { s0: 1.18, s1: 1.0, x0: 0, x1: 0, y0: 0, y1: 0 },
  },
  slide: {
    he: "החלקה לצד",
    eng: "Slide sideways",
    en: "The camera glides in a slow lateral tracking move from right to left, with natural parallax between foreground and background.",
    kb: { s0: 1.14, s1: 1.14, x0: 0.05, x1: -0.05, y0: 0, y1: 0 },
  },
  orbit: {
    he: "קשת סביב החלל",
    eng: "Arc around the space",
    en: "The camera moves in a slow, gentle arc around the center of the space, revealing depth and parallax.",
    kb: { s0: 1.12, s1: 1.2, x0: -0.04, x1: 0.04, y0: 0, y1: 0 },
  },
  drone_rise: {
    he: "רחפן עולה",
    eng: "Rising drone",
    en: "Aerial drone shot, slowly rising upward while gently pushing toward the building.",
    kb: { s0: 1.12, s1: 1.22, x0: 0, x1: 0, y0: 0.04, y1: -0.04 },
  },
  tilt_up: {
    he: "טילט למעלה",
    eng: "Tilt up",
    en: "The camera slowly tilts up to reveal the ceiling height and the windows.",
    kb: { s0: 1.14, s1: 1.14, x0: 0, x1: 0, y0: 0.05, y1: -0.05 },
  },
  walkthrough: {
    he: "הליכה פנימה",
    eng: "Walk in",
    en: "Steady first-person gimbal walkthrough, moving forward through the space as if a buyer is walking in.",
    kb: { s0: 1.0, s1: 1.28, x0: 0, x1: 0, y0: 0, y1: 0 },
  },
};

export type RoomId =
  | "exterior"
  | "area"
  | "lobby"
  | "amenities"
  | "living"
  | "kitchen"
  | "dining"
  | "bedroom"
  | "bathroom"
  | "balcony"
  | "view"
  | "other";

// Order here = order of a typical tour (used by "sort by tour").
export const ROOMS: { id: RoomId; he: string; eng: string; en: string; motion: MotionId }[] = [
  { id: "exterior", he: "חזית", eng: "Exterior", en: "the exterior facade of a residential building", motion: "drone_rise" },
  { id: "area", he: "הרחוב והשכונה", eng: "Street and neighbourhood", en: "the street and neighbourhood around the building", motion: "drone_rise" },
  { id: "lobby", he: "לובי", eng: "Lobby", en: "an elegant residential building lobby", motion: "walkthrough" },
  { id: "amenities", he: "בריכה ומתקנים", eng: "Pool and amenities", en: "the building's amenities and pool area", motion: "orbit" },
  { id: "living", he: "סלון", eng: "Living room", en: "a living room", motion: "push_in" },
  { id: "kitchen", he: "מטבח", eng: "Kitchen", en: "a kitchen", motion: "slide" },
  { id: "dining", he: "פינת אוכל", eng: "Dining area", en: "a dining area", motion: "orbit" },
  { id: "bedroom", he: "חדר שינה", eng: "Bedroom", en: "a bedroom", motion: "push_in" },
  { id: "bathroom", he: "חדר רחצה", eng: "Bathroom", en: "a bathroom", motion: "slide" },
  { id: "balcony", he: "מרפסת", eng: "Balcony", en: "a balcony terrace", motion: "push_in" },
  { id: "view", he: "נוף", eng: "View", en: "the view from the apartment", motion: "slide" },
  { id: "other", he: "לא צוין", eng: "Not specified", en: "an interior space", motion: "push_in" },
];

export const roomById = (id: RoomId) => ROOMS.find((r) => r.id === id) ?? ROOMS[ROOMS.length - 1];

export type LightId = "day" | "golden" | "dusk";

export const LIGHTS: Record<LightId, { he: string; eng: string; en: string; sky: [string, string] }> = {
  day: {
    he: "יום",
    eng: "Day",
    en: "Bright natural daylight, true to the original photo.",
    sky: ["#D7E8F4", "#8DB8DE"],
  },
  golden: {
    he: "שעת זהב",
    eng: "Golden hour",
    en: "Warm golden-hour sunlight gradually pours in, casting soft long shadows that slowly drift across the surfaces.",
    sky: ["#F6D08A", "#E07B3F"],
  },
  dusk: {
    he: "דמדומים",
    eng: "Dusk",
    en: "The light gradually shifts to blue-hour dusk, and warm interior lights softly turn on and glow.",
    sky: ["#7D86C2", "#232B57"],
  },
};

export const LIFE_EN =
  "Subtle signs of life: sheer curtains move gently in a breeze, plants sway slightly.";

export const NEGATIVE_PROMPT =
  "people, person, text, watermark, logo, warped walls, bent straight lines, morphing furniture, new objects, extra rooms, fisheye, shaky camera, blur, flicker, low quality";

export type ShotPromptInput = {
  room: RoomId;
  motion: MotionId;
  light: LightId;
  life: boolean;
};

export function buildPrompt(s: ShotPromptInput): string {
  const room = roomById(s.room);
  return [
    `Photorealistic luxury real-estate video of ${room.en}.`,
    MOTIONS[s.motion].en,
    LIGHTS[s.light].en,
    s.life ? LIFE_EN : "",
    "Cinematic stabilized gimbal movement, slow and smooth, architectural videography, sharp detail, straight vertical lines.",
    "Keep the exact architecture, layout, furniture, materials and colors of the photo. No people, no text, no new objects.",
  ]
    .filter(Boolean)
    .join(" ");
}

export type Family = "seedance" | "wan";
export type Resolution = "720p" | "1080p";
export type ModelKey = "seedance720" | "seedance1080" | "wan720" | "wan1080";

export const FAMILIES: Record<Family, { name: string; note: string; noteEn: string }> = {
  seedance: { name: "Seedance 2.5", note: "הכי מציאותי. יקר, ולוקח כמה דקות לקליפ.", noteEn: "The most realistic. Expensive, and takes a few minutes per clip." },
  wan: { name: "Wan 3.0", note: "זול פי 4–5 ומהיר יותר. טוב לטיוטות ולהשוואה.", noteEn: "4–5 times cheaper and faster. Good for drafts and comparison." },
};

// Prices are fal.ai list prices for one 5-second clip without audio (Nov 2026).
export const MODELS: Record<
  ModelKey,
  { family: Family; resolution: Resolution; endpoint: string; he: string; name: string; note: string; noteEn: string; pricePerClip: number }
> = {
  seedance720: {
    family: "seedance",
    resolution: "720p",
    endpoint: "bytedance/seedance-2.5/image-to-video",
    he: "Seedance 720p",
    name: "Seedance 2.5",
    note: "ברירת המחדל. מספיק לרשתות",
    noteEn: "The default. Enough for social",
    pricePerClip: 2.37,
  },
  seedance1080: {
    family: "seedance",
    resolution: "1080p",
    endpoint: "bytedance/seedance-2.5/image-to-video",
    he: "Seedance 1080p",
    name: "Seedance 2.5",
    note: "הכי חד, לאתר ולמסכים גדולים",
    noteEn: "The sharpest, for websites and large screens",
    pricePerClip: 5.82,
  },
  wan720: {
    family: "wan",
    resolution: "720p",
    endpoint: "alibaba/wan-3.0/image-to-video",
    he: "Wan 720p",
    name: "Wan 3.0",
    note: "זול ומהיר, לטיוטות",
    noteEn: "Cheap and fast, for drafts",
    pricePerClip: 0.5,
  },
  wan1080: {
    family: "wan",
    resolution: "1080p",
    endpoint: "alibaba/wan-3.0/image-to-video",
    he: "Wan 1080p",
    name: "Wan 3.0",
    note: "זול, חד",
    noteEn: "Cheap and sharp",
    pricePerClip: 1.0,
  },
};

export const modelKeyOf = (family: Family, resolution: Resolution) =>
  `${family}${resolution === "720p" ? "720" : "1080"}` as ModelKey;

export const DEFAULT_MODEL: ModelKey = "wan720";

// What customers choose: a level of quality, never a model name.
export type Quality = "standard" | "hd" | "premium";
export const QUALITIES: Record<Quality, { he: string; eng: string; note: string; noteEn: string; model: ModelKey }> = {
  standard: { he: "רגיל", eng: "Standard", note: "720p. ל-⁠Reel, לסטורי ולמודעות. הכי מהיר.", noteEn: "720p. For Reels, Stories and ads. The fastest.", model: "wan720" },
  hd: { he: "HD", eng: "HD", note: "1080p. לאתר, ליוטיוב ולמסכים גדולים.", noteEn: "1080p. For websites, YouTube and large screens.", model: "wan1080" },
  premium: { he: "פרימיום", eng: "Premium", note: "הריאליזם הכי גבוה, לנכסי יוקרה ולשוט הפתיחה. לוקח כמה דקות.", noteEn: "The highest realism, for luxury properties and the opening shot. Takes a few minutes.", model: "seedance720" },
};
export const qualityOf = (m: ModelKey): Quality =>
  (Object.keys(QUALITIES) as Quality[]).find((q) => QUALITIES[q].model === m) ?? (m.startsWith("seedance") ? "premium" : m.endsWith("1080") ? "hd" : "standard");

// Chat edits of a finished clip (video-to-video). The clip keeps its motion; only what the
// sentence asks for changes.
export type EditKey = "edit720" | "edit1080";
export const EDITS: Record<EditKey, { endpoint: string; resolution: Resolution; name: string; pricePerClip: number }> = {
  edit720: { endpoint: "google/gemini-omni-flash/v1.2/edit", resolution: "720p", name: "Gemini Omni Flash", pricePerClip: 0.45 },
  edit1080: { endpoint: "google/gemini-omni-flash/v1.2/edit", resolution: "1080p", name: "Gemini Omni Flash", pricePerClip: 0.65 },
};

// Added to every edit so the property itself is never misrepresented.
export const EDIT_GUARD =
  "Keep the architecture, walls, floors, windows, the view outside, the room size and the camera motion exactly as they are.";

export const CLIP_SECONDS = 5;

export type Pace = "calm" | "brisk";
export const PACES: Record<Pace, { he: string; eng: string; seconds: number }> = {
  calm: { he: "רגוע", eng: "Calm", seconds: 4.6 },
  brisk: { he: "דינמי", eng: "Dynamic", seconds: 3 },
};

// Interior renders for projects that have no photos yet (from a plan and references).
// renderFinish: the render starts from a picture of the 3D model built from the plan,
// and the model only makes it look like a photograph, so every room stays the same
// apartment. It keeps the structure it is given far better than the other two.
export type RenderKey = "render" | "renderText" | "renderFinish";
export const RENDERS: Record<RenderKey, { endpoint: string; pricePerImage: number }> = {
  render: { endpoint: "fal-ai/nano-banana-pro/edit", pricePerImage: 0.15 },
  renderText: { endpoint: "fal-ai/nano-banana-pro", pricePerImage: 0.15 },
  renderFinish: { endpoint: "bytedance/seedream/v5.5/edit", pricePerImage: 0.0525 },
};
export const FINISH_SIZES: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1440, height: 2560 },
  "4:5": { width: 1728, height: 2160 },
  "1:1": { width: 2048, height: 2048 },
  "16:9": { width: 2560, height: 1440 },
};

// The interactive tour's images. One model with reference images makes them all:
// the 360° panorama of a space from a photo (2:1, as large as the model allows),
// the finished version of a 360° render that was uploaded, a panorama's relit
// copies, and the close view of the apartment that the camera approach ends on.
export type TourKey = "pano" | "panoFinish" | "panoLight" | "closeup";
const TOUR_ENDPOINT = "bytedance/seedream/v5.5/edit";
export const TOUR_IMAGES: Record<TourKey, { endpoint: string; width: number; height: number; pricePerImage: number }> = {
  pano: { endpoint: TOUR_ENDPOINT, width: 3040, height: 1520, pricePerImage: 0.0525 },
  panoFinish: { endpoint: TOUR_ENDPOINT, width: 3040, height: 1520, pricePerImage: 0.0525 },
  panoLight: { endpoint: TOUR_ENDPOINT, width: 3040, height: 1520, pricePerImage: 0.0525 },
  closeup: { endpoint: TOUR_ENDPOINT, width: 2560, height: 1440, pricePerImage: 0.0525 },
};
