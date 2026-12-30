import type { Metadata } from "next";
import { Anton, Chakra_Petch, Great_Vibes, Montserrat, Oswald } from "next/font/google";
import "./globals.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton" });
const oswald = Oswald({ weight: ["500", "600", "700"], subsets: ["latin"], variable: "--font-oswald" });
const greatVibes = Great_Vibes({ weight: "400", subsets: ["latin"], variable: "--font-script" });
const montserrat = Montserrat({
  weight: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
  variable: "--font-geo",
});
const chakraPetch = Chakra_Petch({
  weight: ["500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-tech",
});

export const metadata: Metadata = {
  title: "BEYOND 2027 - The Silver Future | Swiss-Belhotel Waterfront Makassar",
  description: "Official New Year's Eve 2027 Lucky Draw & Doorprize System - Swiss-Belhotel Waterfront Makassar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${anton.variable} ${oswald.variable} ${greatVibes.variable} ${montserrat.variable} ${chakraPetch.variable}`}
    >
      <body className="font-sans bg-[#03050a] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
