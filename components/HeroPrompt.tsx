"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setHandoff } from "@/lib/handoff";
import type { T } from "@/lib/i18n";
import { IconPlus } from "./Icons";
import { useT } from "./Lang";

const ideas = (t: T) => [t("דירת 4 חדרים עם נוף לים", "3-bedroom apartment with a sea view"), t("פנטהאוז עם מרפסת גג", "Penthouse with a roof terrace"), t("וילה עם בריכה וגינה", "Villa with a pool and garden")];

// The landing's first action: describe the property or attach photos, renders or a plan.
export default function HeroPrompt() {
  const router = useRouter();
  const t = useT();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const ok = Array.from(list).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    setFiles((prev) => [...prev, ...ok].slice(0, 10));
  };

  const go = () => {
    if (!text.trim() && !files.length) {
      area.current?.focus();
      return;
    }
    setHandoff({ files, text: text.trim() });
    router.push("/studio?new=1");
  };

  return (
    <div className="hp" id="start">
      <form
        className={`hp-box${drag ? " is-drag" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
      >
        <label htmlFor="hp-text" className="sr-only">
          {t("מה הנכס?", "What's the property?")}
        </label>
        <textarea
          id="hp-text"
          ref={area}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              go();
            }
          }}
          placeholder={t("תארו את הנכס או צרפו תמונות", "Describe the property or attach photos")}
        />
        {files.length > 0 && (
          <div className="hp-files">
            {files.map((f, i) => (
              <span key={i} className="hp-file">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={URL.createObjectURL(f)} alt="" />
                <button type="button" aria-label={t(`הסרת ${f.name}`, `Remove ${f.name}`)} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="hp-bar">
          <button type="button" className="hp-attach" onClick={() => input.current?.click()}>
            <IconPlus />
            {t("צירוף תמונות", "Attach photos")}
          </button>
          <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => add(e.target.files)} />
          <button type="submit" className="hp-send" aria-label={t("יוצרים סרטון", "Create the video")} data-ready={text.trim() !== "" || files.length > 0}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
          </button>
        </div>
      </form>
      <div className="hp-ideas">
        {ideas(t).map((idea) => (
          <button
            key={idea}
            type="button"
            onClick={() => {
              setText(idea);
              area.current?.focus();
            }}
          >
            {idea}
          </button>
        ))}
      </div>
    </div>
  );
}
