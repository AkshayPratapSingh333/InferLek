import type { Metadata } from "next";
import "./globals.css";
import "katex/dist/katex.min.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: {
    default: "InferLek Research Lab",
    template: "%s · InferLek Research Lab",
  },
  description:
    "InferLek Research Lab helps you explore documents, connect findings, and create useful research artifacts grounded in source evidence.",
  applicationName: "InferLek Research Lab",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-[var(--highlight-wash)] selection:text-foreground">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
