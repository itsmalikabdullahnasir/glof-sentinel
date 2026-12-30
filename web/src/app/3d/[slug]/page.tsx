import type { Metadata } from "next";
import { LandPage } from "@/components/LandPage";
import { lakes } from "@/lib/data";
import { SITE } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => lakes.map(({ slug }) => ({ slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${lakes.find((l) => l.slug === slug)?.name} in 3D`, alternates: { canonical: `${SITE}/3d/${slug}` } };
}
export default async function Page({ params }: Props) {
  return <LandPage slug={(await params).slug} />;
}
