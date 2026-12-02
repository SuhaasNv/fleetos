import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { VersionFooter, useAuth } from '@fleetos/web-kit';
import { markSignOutByUser } from '../signedOut';

/** Signed-in shell: top bar (logo, Admin, Sign out) and the two sections. */
export function Shell() {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  async function onSignOut() {
    markSignOutByUser();
    await signOut();
    void navigate('/sign-in', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="app-bar-inner">
          <Link to="/" className="logo-link" aria-label="FleetOS Admin home">
            <img
              src="/fleetos-horizontal.svg"
              alt="FleetOS"
              width="129"
              height="38"
            />
          </Link>
          <span className="bar-label">Admin</span>
          <button
            type="button"
            className="bar-btn"
            onClick={() => void onSignOut()}
          >
            Sign out
          </button>
        </div>
        <nav className="app-nav" aria-label="Main">
          <NavLink to="/operators">Operators</NavLink>
          <NavLink to="/categories">Categories</NavLink>
        </nav>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
      <VersionFooter />
    </div>
  );
}
