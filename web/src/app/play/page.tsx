import type { Metadata } from "next";
import { Facts } from "@/components/play/Facts";
import { ValleyGame } from "@/components/play/ValleyGame";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "The valley below",
  description: "A short game: a glacier lake breaks out, and you have a radio and a few minutes to warn the villages below.",
  openGraph: {
    title: "The valley below",
    description: "A glacier lake breaks out. Warn the villages in time.",
    images: [{ url: `${SITE}/valley.jpg`, width: 1200, height: 630 }],
  },
  alternates: { canonical: `${SITE}/play` },
};

export default function PlayPage() {
  return (
    <>
      <ValleyGame />
      <Facts />
    </>
  );
}
