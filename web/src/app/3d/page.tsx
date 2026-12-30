import type { Metadata } from "next";
import { LandPage } from "@/components/LandPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "The lakes in 3D",
  description: "Turn the real mountains around 20 glacial lakes and watch each lake grow and shrink over two years.",
  alternates: { canonical: `${SITE}/3d` },
};
export default function Page() {
  return <LandPage slug="rupal" />;
}
