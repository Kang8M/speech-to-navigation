import type { Metadata } from "next";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./globals.css";
import { Header } from "@/client/chung/Header";
import { getClinicActorDisplay } from "@/server/clinic/demo-actor";
import { getProviderName, loadTheme } from "@/server/du-lieu/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trợ lý điền bệnh án TMH",
  description: "Prototype nhập một lần, điền ba chỗ. Chỉ dùng dữ liệu giả.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const doctor = getClinicActorDisplay();
  const cssVars = Object.entries(loadTheme())
    .map(([name, value]) => `--${name}:${value};`)
    .join("");
  return (
    <html lang="vi" className="h-full antialiased">
      <head>
        <style>{`:root{${cssVars}}`}</style>
      </head>
      <body className="flex min-h-full flex-col">
        <Header provider={getProviderName()} doctorName={doctor.doctorName} room={doctor.room} />
        {children}
      </body>
    </html>
  );
}
