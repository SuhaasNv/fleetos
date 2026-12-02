import { useEffect } from 'react';
import { Link, NavLink, Navigate, Outlet } from 'react-router';
import { VersionFooter, useAuth } from '@fleetos/web-kit';
import { setExpiredHandler } from '../api/http';
import { useOperator } from '../api/queries';

export const useIsAdmin = (): boolean =>
  Boolean(useAuth().user?.roles.includes('OPERATOR_ADMIN'));

/** Signed-in shell: logo, operator name, nav and Sign out. Sends signed-out visitors to sign in. */
export function Layout() {
  const { ready, user, signOut } = useAuth();
  const isAdmin = useIsAdmin();
  const operator = useOperator();

  useEffect(() => {
    setExpiredHandler(() => void signOut());
    return () => setExpiredHandler(null);
  }, [signOut]);

  if (!ready) {
    return (
      <p className="panel" role="status">
        Loading…
      </p>
    );
  }
  if (!user) return <Navigate to="/sign-in" replace />;
  const isOperator = isAdmin || user.roles.includes('OPERATOR_STAFF');

  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="app-bar-inner">
          <Link to="/vehicles" className="logo-link" aria-label="FleetOS home">
            <img
              src="/fleetos-horizontal.svg"
              alt="FleetOS"
              width="129"
              height="38"
            />
          </Link>
          {isOperator && operator.data && (
            <p className="operator-name">{operator.data.data.displayName}</p>
          )}
          <button
            type="button"
            className="bar-btn"
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
        {isOperator && (
          <nav className="app-nav" aria-label="Main">
            <NavLink to="/vehicles">Vehicles</NavLink>
            <NavLink to="/locations">Locations</NavLink>
            {isAdmin && <NavLink to="/staff">Staff</NavLink>}
            <NavLink to="/company">Company</NavLink>
          </nav>
        )}
      </header>
      <main className="app-main">
        {isOperator ? (
          <Outlet />
        ) : (
          <p className="panel" role="alert">
            This account does not have access to the fleet app. Sign out and use
            an operator account.
          </p>
        )}
      </main>
      <VersionFooter />
    </div>
  );
}

/** Pages only operator admins may open. */
export function AdminOnly() {
  return useIsAdmin() ? <Outlet /> : <Navigate to="/vehicles" replace />;
}
