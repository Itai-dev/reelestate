import type { Metadata } from "next";
import Studio from "@/components/Studio";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("סטודיו — Reel Estate", "Studio — Reel Estate") };
}

export default function Page() {
  return <Studio />;
}
