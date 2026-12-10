import Link from "next/link";
import type { ReactNode } from "react";
import { House, Search, Building2, SquarePlus, UserRound } from "lucide-react";
import styles from "./site-header.module.css";

type SiteHeaderProps = {
  onHomepage?: boolean;
  extraNavigation?: ReactNode;
  account?: ReactNode;
  shortlist?: ReactNode;
};

export default function SiteHeader({
  onHomepage = false,
  extraNavigation,
  account,
  shortlist,
}: SiteHeaderProps = {}) {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand} aria-label="The Leasing Company home">
          <img src="/tlc-mark.svg" width={52} height={13} alt="" />
          <span>
            <strong>The Leasing Company</strong>
            <small>Pune Real Estate</small>
          </span>
        </Link>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link href={onHomepage ? "#inventory-results" : "/properties"}>Explore</Link>
          <Link href={onHomepage ? "#localities" : "/#localities"}>Localities</Link>
          <Link href={onHomepage ? "#new-projects" : "/projects"}>Projects</Link>
          {extraNavigation}
          {account ?? <Link href="/login">Sign In</Link>}
        </nav>
        <div className={styles.actions}>
          {shortlist}
          <Link href="/post-property" className={styles.listButton}>List Your Property</Link>
        </div>
      </div>
      <nav className={styles.mobileNavigation} aria-label="Quick navigation">
        <Link href="/"><House size={20} aria-hidden="true" />Home</Link>
        <Link href={onHomepage ? "#inventory-results" : "/properties"}><Search size={20} aria-hidden="true" />Explore</Link>
        <Link href="/projects"><Building2 size={20} aria-hidden="true" />Projects</Link>
        <Link href="/post-property"><SquarePlus size={20} aria-hidden="true" />Post</Link>
        <Link href="/login"><UserRound size={20} aria-hidden="true" />Account</Link>
      </nav>
    </header>
  );
}
