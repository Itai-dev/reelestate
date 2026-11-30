import type { Metadata } from "next";
import Projects from "./Projects";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("הסטודיו — Reel Estate", "Studio — Reel Estate") };
}

export default function ProjectsPage() {
  return <Projects />;
}
