"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { deleteProject, getUser, listProjects, signOut, signedUrls, type CloudProject } from "@/lib/cloud";
import Thinking from "@/components/Thinking";
import { GoogleButton } from "@/components/Studio";
import { IconPlus } from "@/components/Icons";
import { useLang, useT } from "@/components/Lang";
import { makeT, type Lang } from "@/lib/i18n";

const when = (lang: Lang, iso: string) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "he-IL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default function Projects() {
  const t = useT();
  const lang = useLang();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [items, setItems] = useState<CloudProject[] | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const u = await getUser().catch(() => null);
      setUser(u);
      if (!u) return;
      try {
        const list = await listProjects();
        setItems(list);
        setCovers(await signedUrls(list.map((p) => p.cover_path).filter((x): x is string => Boolean(x))));
      } catch {
        setError(makeT(lang)("לא הצלחנו לטעון את הפרויקטים. רעננו את העמוד.", "We couldn't load your projects. Refresh the page."));
        setItems([]);
      }
    })();
  }, [lang]);

  if (user === undefined) return <main className="page"><Thinking lines={[t("טוען את החשבון", "Loading your account")]} /></main>;

  if (!user)
    return (
      <main className="page narrow">
        <header className="page-head">
          <h1>{t("הסטודיו", "Studio")}</h1>
          <p>
            {t(
              "מתחברים עם Google, וכל פרויקט נשמר בחשבון: התמונות, הקליפים, המותג והטקסטים. פותחים אותו מכל מכשיר.",
              "Sign in with Google and every project is saved to your account: the photos, the clips, the branding and the copy. Open it on any device.",
            )}
          </p>
        </header>
        <div className="row-actions">
          <GoogleButton next="/projects" />
          <Link className="link" href="/studio">
            {t("להמשיך בלי חשבון", "Continue without an account")}
          </Link>
        </div>
      </main>
    );

  const name = (user.user_metadata?.full_name as string | undefined) ?? user.email;
  return (
    <main className="page">
      <header className="page-head projects-head">
        <div>
          <h1>{t("הסטודיו", "Studio")}</h1>
          <p>
            {t(`מחובר בתור ${name}.`, `Signed in as ${name}.`)}{" "}
            <button
              type="button"
              className="link"
              onClick={async () => {
                await signOut();
                location.href = "/";
              }}
            >
              {t("התנתקות", "Sign out")}
            </button>
          </p>
        </div>
        <Link className="btn btn-primary" href="/studio?new=1">
          <IconPlus /> {t("פרויקט חדש", "New project")}
        </Link>
      </header>
      {error && <p className="error-inline">{error}</p>}
      {items === null ? (
        <Thinking lines={[t("טוען את הפרויקטים", "Loading your projects")]} />
      ) : items.length === 0 ? (
        <div className="block empty-block">
          <p>{t("עוד אין פרויקטים. כל פרויקט שתפתחו יישמר כאן אוטומטית.", "No projects yet. Every project you start is saved here automatically.")}</p>
        </div>
      ) : (
        <div className="projects">
          {items.map((p) => {
            const shots = ((p.data as { shots?: unknown[] }).shots ?? []).length;
            return (
              <article key={p.id} className="project">
                <Link href={`/studio?p=${p.id}`} className="project-open">
                  <span className="project-cover">
                    {p.cover_path && covers[p.cover_path] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={covers[p.cover_path]} alt="" />
                    ) : null}
                  </span>
                  <b>{p.name || t("בלי שם", "Untitled")}</b>
                  <small>
                    {t(
                      `${shots} חללים · עודכן ${when(lang, p.updated_at)}`,
                      `${shots} ${shots === 1 ? "space" : "spaces"} · updated ${when(lang, p.updated_at)}`,
                    )}
                  </small>
                </Link>
                <button
                  type="button"
                  className="link project-del"
                  onClick={async () => {
                    if (
                      !confirm(
                        t(
                          `למחוק את "${p.name || t("בלי שם", "Untitled")}"? התמונות והקליפים יימחקו מהחשבון.`,
                          `Delete "${p.name || t("בלי שם", "Untitled")}"? The photos and clips will be deleted from your account.`,
                        ),
                      )
                    )
                      return;
                    await deleteProject(user.id, p.id).catch(() => setError(t("המחיקה נכשלה", "Delete failed")));
                    setItems((xs) => xs?.filter((x) => x.id !== p.id) ?? null);
                  }}
                >
                  {t("מחיקה", "Delete")}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
