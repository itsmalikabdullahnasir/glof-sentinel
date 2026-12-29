import type { Metadata } from "next";
import { ValleyGame } from "@/components/play/ValleyGame";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "The valley below",
  description: "A short game: a glacier lake breaks out, and you have a radio and a few minutes to warn the villages below.",
  alternates: { canonical: `${SITE}/play` },
};

export default function PlayPage() {
  return <ValleyGame />;
}
