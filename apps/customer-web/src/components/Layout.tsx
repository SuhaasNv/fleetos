import { Link, Outlet } from 'react-router';
import { VersionFooter, useAuth } from '@fleetos/web-kit';

/** Signed-in shell: top bar with the logo and Sign out, calm content column. */
export function Layout() {
  const { user, signOut } = useAuth();
  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="app-bar-inner">
          <Link to="/" className="logo-link" aria-label="FleetOS home">
            <img
              src="/fleetos-horizontal.svg"
              alt="FleetOS"
              width="129"
              height="38"
            />
          </Link>
          {user && (
            <button
              type="button"
              className="bar-btn"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
      <VersionFooter />
    </div>
  );
}
