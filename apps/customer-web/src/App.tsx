import { Link, Navigate, Route, Routes } from 'react-router';
import { useAuth } from './api/auth';
import { AuthLayout } from './components/AuthLayout';
import { Layout } from './components/Layout';
import { AuthCallback } from './pages/AuthCallback';
import { CheckEmail } from './pages/CheckEmail';
import { ForgotPassword } from './pages/ForgotPassword';
import { Home } from './pages/Home';
import { Register } from './pages/Register';
import { ResetPassword } from './pages/ResetPassword';
import { SignIn } from './pages/SignIn';
import { VerifyEmail } from './pages/VerifyEmail';

/** Waits for the start-up refresh, then sends signed-out visitors to sign in. */
function RequireAuth() {
  const { ready, user } = useAuth();
  if (!ready)
    return (
      <p className="card" role="status">
        Loading…
      </p>
    );
  return user ? <Home /> : <Navigate to="/sign-in" replace />;
}

function NotFound() {
  return (
    <section className="card">
      <h1>Page not found</h1>
      <p className="alt">
        <Link to="/">Go to home</Link>
      </p>
    </section>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<RequireAuth />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<AuthLayout />}>
        <Route path="register" element={<Register />} />
        <Route
          path="register/check-email"
          element={
            <CheckEmail
              title="Check your email"
              what="a link to verify your email"
            />
          }
        />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="sign-in" element={<SignIn />} />
        <Route path="auth/callback" element={<AuthCallback />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route
          path="forgot-password/sent"
          element={
            <CheckEmail
              title="Check your email"
              what="a link to reset your password"
            />
          }
        />
        <Route path="reset-password" element={<ResetPassword />} />
      </Route>
    </Routes>
  );
}
