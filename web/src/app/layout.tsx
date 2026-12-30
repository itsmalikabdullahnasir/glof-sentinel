import type { Metadata } from "next";
import { Archivo, Source_Sans_3 } from "next/font/google";
import Link from "next/link";
import { SITE } from "@/lib/site";
import "./globals.css";

const display = Archivo({ variable: "--font-display-face", subsets: ["latin"] });
const body = Source_Sans_3({ variable: "--font-body", subsets: ["latin"] });

const description =
  "How large the glacial lakes of Gilgit-Baltistan and Chitral are, measured each week from free satellite images. Unofficial research tool, not a warning service.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "GLOF Sentinel", template: "%s | GLOF Sentinel" },
  description,
  openGraph: { title: "GLOF Sentinel", description, type: "website" },
};

const NAV = [
  ["/", "Lakes"],
  ["/play", "Play"],
  ["/3d", "3D"],
  ["/flood", "Flood"],
  ["/methods", "How it works"],
  ["/data", "Data"],
] as const;

const REPO = "https://github.com/itsmalikabdullahnasir/glof-sentinel";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3"
        >
          Skip to content
        </a>
        <p className="bg-amber px-4 py-2 text-center text-[0.95rem] text-umber">
          <strong>Unofficial.</strong> This is not a warning service. Follow NDMA, GBDMA and PMD
          advisories.
        </p>
        <header className="border-b border-line bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-4 py-4 sm:px-6">
            <Link href="/" className="font-display text-xl font-bold tracking-tight">
              GLOF Sentinel
            </Link>
            <nav aria-label="Main" className="flex gap-4 sm:gap-6">
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} className="py-1 hover:text-lake hover:underline">
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main id="main" className="flex-1">
          {children}
        </main>
        <footer className="mt-20 border-t border-line bg-card">
          <div className="mx-auto max-w-6xl space-y-2 px-4 py-8 text-[0.95rem] text-muted sm:px-6">
            <p>
              All areas are estimates. Contains modified Copernicus Sentinel data. Full credits are
              on the{" "}
              <Link href="/data" className="link">
                data page
              </Link>
              .
            </p>
            <p>
              Open source:{" "}
              <a href={REPO} className="link">
                code and history on GitHub
              </a>
              .
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
