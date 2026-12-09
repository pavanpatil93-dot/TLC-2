import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footgrid">
          <div>
            <Link href="/" className="brand" aria-label="The Leasing Company home">
              <img src="/tlc-mark.svg" className="brand-mark" width={52} height={13} alt="" />
              <span className="brand-text">
                <strong>The Leasing Company</strong>
                <small>Pune Commercial Real Estate</small>
              </span>
            </Link>
            <p>Commercial · Ascend Commercial Solutions LLP</p>
          </div>
          <div>
            <h4>Explore Commercial Properties</h4>
            <p>
              <Link href="/properties?type=lease">Commercial Leasing</Link><br />
              <Link href="/#new-projects">Buy Commercial Property</Link><br />
              <Link href="/projects">Commercial Projects</Link>
            </p>
          </div>
          <div>
            <h4>Contact TLC</h4>
            <p>
              Pawan S. Thorat Patil, Founder &amp; Director<br />
              <a href="https://wa.me/919766880099" target="_blank" rel="noopener noreferrer">WhatsApp +91 97668 80099</a><br />
              <a href="mailto:pawan@theleasingcompany.in">pawan@theleasingcompany.in</a>
            </p>
          </div>
        </div>
        <div className="footbottom">© {new Date().getFullYear()} The Leasing Company</div>
      </div>
    </footer>
  );
}
