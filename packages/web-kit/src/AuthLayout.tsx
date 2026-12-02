import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { SignInIcon } from './icons';
import { ResultBadge } from './ResultBadge';
import { VersionFooter } from './VersionFooter';

/** Sky background with decorative arcs, the logo top-left and the page in the middle. */
export function AuthLayout() {
  return (
    <div className="auth-shell">
      <div className="auth-arcs" aria-hidden="true">
        <span className="arc arc-1" />
        <span className="arc arc-2" />
        <span className="arc arc-3" />
        <span className="arc arc-4" />
      </div>
      <header className="auth-header">
        <Link to="/" className="logo-link" aria-label="FleetOS home">
          <img
            src="/fleetos-horizontal.svg"
            alt="FleetOS"
            width="129"
            height="38"
          />
        </Link>
      </header>
      <main className="auth-main">
        <Outlet />
      </main>
      <VersionFooter />
    </div>
  );
}

interface AuthCardProps {
  title: string;
  subtitle?: string;
  /** Tile icon; defaults to the sign-in arrow. */
  icon?: ReactNode;
  /** Result screens: a large animated seal badge (success or danger) replaces the tile. */
  tone?: 'success' | 'danger';
  children: ReactNode;
  /** Line under the card, such as "New to FleetOS? Create an account". */
  footer?: ReactNode;
}

/** The centred white card used by every auth screen. */
export function AuthCard({
  title,
  subtitle,
  icon,
  tone,
  children,
  footer,
}: AuthCardProps) {
  return (
    <>
      <section
        className={
          tone ? `auth-card auth-card--result auth-card--${tone}` : 'auth-card'
        }
      >
        {tone ? (
          <ResultBadge tone={tone} />
        ) : (
          <div className="auth-tile">{icon ?? <SignInIcon />}</div>
        )}
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        {children}
      </section>
      {footer && <p className="auth-alt">{footer}</p>}
    </>
  );
}
