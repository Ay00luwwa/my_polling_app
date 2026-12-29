"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SiteNav() {
  const path = usePathname();
  const browseCurrent = path === "/questions" ? "page" : path.startsWith("/surveys/") ? "location" : undefined;

  return (
    <nav aria-label="Main navigation" className="site-nav">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>Create</Link>
      <Link href="/drafts" aria-current={path === "/drafts" ? "page" : undefined}>Drafts</Link>
      <Link href="/questions" aria-current={browseCurrent}>Browse</Link>
    </nav>
  );
}
