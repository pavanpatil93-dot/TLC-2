import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./site-header.module.css";

type SiteHeaderProps = {
  onHomepage?: boolean;
  onBrowseLeases?: () => void;
  extraNavigation?: ReactNode;
  account?: ReactNode;
  shortlist?: ReactNode;
};

export default function SiteHeader({
  onHomepage = false,
  onBrowseLeases,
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
            <small>Pune Commercial Real Estate</small>
          </span>
        </Link>
        <nav className={styles.navigation} aria-label="Main navigation">
          {onBrowseLeases ? (
            <button type="button" onClick={onBrowseLeases}>Lease</button>
          ) : (
            <Link href="/#inventory-results">Lease</Link>
          )}
          <Link href={onHomepage ? "#new-projects" : "/#new-projects"}>Buy</Link>
          <Link href="/projects">Projects</Link>
          {extraNavigation}
          {account ?? <Link href="/login">Sign In</Link>}
        </nav>
        <div className={styles.actions}>
          {shortlist}
          <Link href={onHomepage ? "#list-property" : "/#list-property"} className={styles.listButton}>List Your Property</Link>
        </div>
      </div>
    </header>
  );
}
