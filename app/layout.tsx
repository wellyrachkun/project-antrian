import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Joy Phone Antrian",
  description: "Generate nomor antrian Joy Phone"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
