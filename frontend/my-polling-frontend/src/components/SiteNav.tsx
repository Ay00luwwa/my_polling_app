"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SiteNav() {
  const path = usePathname();

  return (
    <nav aria-label="Main navigation" className="site-nav">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>Create</Link>
      <Link href="/questions" aria-current={path === "/questions" ? "page" : undefined}>Browse</Link>
    </nav>
  );
}
