import "./globals.css";
export const metadata = { title: "PitchPulse | Development status" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
