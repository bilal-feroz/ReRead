import type { Metadata } from "next";
import Link from "next/link";

import below from "@/ui/below.module.css";
import { Header } from "@/ui/Header";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main style={{ position: "relative", display: "grid", minHeight: "100svh", alignContent: "center", gap: 16, padding: "0 var(--edge)" }}>
      <Header />
      <h1 className={below.title}>There is no page here</h1>
      <p className={below.text}>
        The address may be old or mistyped.{" "}
        <Link href="/" className={below.link}>
          Look up a variant
        </Link>
      </p>
    </main>
  );
}
