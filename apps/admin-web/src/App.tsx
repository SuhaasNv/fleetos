import { useRef } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router';
import { AuthLayout, useAuth } from '@fleetos/web-kit';
import { Shell } from './components/Shell';
import { Categories } from './pages/Categories';
import { NewOperator } from './pages/NewOperator';
import { OperatorDetail } from './pages/OperatorDetail';
import { Operators } from './pages/Operators';
import { SignIn } from './pages/SignIn';
import { signedOutByUser } from './signedOut';

export const IDLE_NOTICE = 'Signed out after 15 minutes without activity';

/**
 * Waits for the start-up refresh. If the user was signed in and is now gone
 * without pressing Sign out, the session ended (idle or expired): say so.
 */
function RequireAuth() {
  const { ready, user } = useAuth();
  const wasSignedIn = useRef<boolean>(false);
  if (!ready)
    return (
      <p className="card" role="status">
        Loading…
      </p>
    );
  if (user) {
    wasSignedIn.current = true;
    return <Shell />;
  }
  const idle = wasSignedIn.current && !signedOutByUser();
  return (
    <Navigate
      to="/sign-in"
      replace
      state={idle ? { notice: IDLE_NOTICE } : null}
    />
  );
}

function NotFound() {
  return (
    <section className="panel">
      <h1 className="page-title">Page not found</h1>
      <Link to="/operators">Go to operators</Link>
    </section>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<RequireAuth />}>
        <Route index element={<Navigate to="/operators" replace />} />
        <Route path="operators" element={<Operators />} />
        <Route path="operators/new" element={<NewOperator />} />
        <Route path="operators/:id" element={<OperatorDetail />} />
        <Route path="categories" element={<Categories />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<AuthLayout />}>
        <Route path="sign-in" element={<SignIn />} />
      </Route>
    </Routes>
  );
}
