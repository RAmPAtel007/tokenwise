import type { Metadata, Viewport } from "next";
import { Geist, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { CommandPalette } from "@/components/command-palette";
import { DuelTray } from "@/components/duel-tray";
import { Header } from "@/components/shell/header";
import { Shortcuts } from "@/components/shell/shortcuts";
import { Toaster } from "@/components/shell/toaster";
import { SubmitDrawer } from "@/components/submit-drawer";
import { toView } from "@/lib/filter";
import { getAllModels } from "@/server/repo";
import "./globals.css";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Tokenwise — pick the right AI model in seconds", template: "%s · Tokenwise" },
  description: "Explore AI models by price, context and capability, simulate your monthly bill, and duel models side by side.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f0e8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0e0b" },
  ],
};

// Applied before first paint so the saved theme never flashes.
const themeScript = `try{var t=JSON.parse(localStorage.getItem('tokenwise:theme'));if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The catalog is tiny (≈30 rows); the palette, duel tray and submit form all
  // need it, so it's read once here and handed to those client components.
  const catalog = (await getAllModels()).map((m) => toView(m));

  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${serif.variable} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="grain flex min-h-dvh flex-col font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-bg">
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 pt-8 pb-32 sm:px-6">
          {children}
        </main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-4 py-6 text-xs text-ink-3 sm:flex-row sm:justify-between sm:px-6">
            <p>Prices are list prices in USD per 1M tokens · snapshot of the models.dev catalog with the Artificial Analysis Intelligence Index.</p>
            <p>
              Press <span className="num">?</span> for keyboard shortcuts
            </p>
          </div>
        </footer>
        <DuelTray catalog={catalog} />
        <CommandPalette catalog={catalog} />
        <SubmitDrawer catalog={catalog} />
        <Shortcuts />
        <Toaster />
      </body>
    </html>
  );
}
