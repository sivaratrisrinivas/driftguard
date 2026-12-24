import type { Metadata } from "next";
import { Inter, Newsreader, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DriftGuard — Human Grading Drift Harness",
  description:
    "Catch sequential grading fatigue and alphabetical bias in real time with silent anchor injection, live rubric recitation, and backpressure recalibration. 100% human judgment, zero AI grading.",
  openGraph: {
    title: "DriftGuard — Human Grading Drift Harness",
    description:
      "Wrap around human essay grading to catch sequential fatigue and alphabetical bias in real time. 100% human judgment, zero AI grading.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#FAF8F5] text-[#1A1917] antialiased selection:bg-[#EFE6D8] selection:text-[#1A1917]">
        {children}
      </body>
    </html>
  );
}
