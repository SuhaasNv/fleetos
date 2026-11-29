import { Link, Outlet } from 'react-router';

/** Header with the horizontal logo plus the page content. */
export function Layout() {
  return (
    <>
      <header className="site-header">
        <Link to="/" className="logo-link" aria-label="FleetOS home">
          <img
            src="/fleetos-horizontal.svg"
            alt="FleetOS"
            width="129"
            height="38"
          />
        </Link>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
