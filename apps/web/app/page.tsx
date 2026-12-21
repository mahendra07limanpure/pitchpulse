"use client";
import { SessionNav } from "./session-nav";
import { useEffect, useState } from "react";
import { healthPath, isHealthy } from "@pitchpulse/shared";
export default function Home() {
  const [status, setStatus] = useState("Checking…");
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      let healthy = false;
      try {
        const res = await fetch(process.env.NEXT_PUBLIC_API_URL + healthPath, {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        healthy = res.status === 200 && isHealthy(await res.json());
      } catch {
        healthy = false;
      }
      if (active) {
        setStatus(healthy ? "Connected" : "Unavailable");
        timer = setTimeout(check, 10000);
      }
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <main className="mx-auto flex min-h-svh max-w-5xl flex-col justify-between gap-16 px-6 py-10 sm:p-16">
      <header className="flex items-center gap-2 flex-wrap text-xl font-bold tracking-tight">
        <svg
          aria-hidden="true"
          viewBox="0 0 56 40"
          width="48"
          fill="none"
          stroke="#bafb56"
          strokeWidth="4"
          strokeLinejoin="round"
        >
          <path d="M0 21h13l7-16 10 30 7-14h18" />
        </svg>
        PitchPulse <SessionNav />
      </header>
      <section>
        <h1 className="text-[clamp(2.8rem,9vw,6.8rem)] font-bold leading-[.98] tracking-[-.065em]">
          Every Ball. <br />
          Every Fan. <br />
          <span className="text-[#bafb56]">Every Second.</span>
        </h1>
        <p className="mt-7 text-lg text-slate-300">
          Our cricket match centre is in development.
        </p>
      </section>
      <footer className="flex flex-wrap justify-between gap-4 border-t border-white/20 pt-6 text-sm font-medium">
        <span>Backend connection</span>
        <span role="status" className="flex items-center gap-2">
          <span
            className={
              "size-2 rounded-full " +
              (status === "Connected" ? "bg-lime-300" : "bg-amber-300")
            }
          />
          {status}
        </span>
      </footer>
    </main>
  );
}
