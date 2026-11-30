import { Link, Navigate, Route, Routes } from 'react-router';
import { AuthLayout } from '@fleetos/web-kit';
import { AdminOnly, Layout } from './components/Layout';
import { AcceptInvitation } from './pages/AcceptInvitation';
import { Company } from './pages/Company';
import { ForgotPassword } from './pages/ForgotPassword';
import { LocationForm } from './pages/LocationForm';
import { Locations } from './pages/Locations';
import { SignIn } from './pages/SignIn';
import { Staff } from './pages/Staff';
import { VehicleDetail } from './pages/VehicleDetail';
import { VehicleForm } from './pages/VehicleForm';
import { Vehicles } from './pages/Vehicles';

function NotFound() {
  return (
    <section className="panel">
      <h1 className="page-title">Page not found</h1>
      <p>
        <Link to="/vehicles">Go to vehicles</Link>
      </p>
    </section>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/vehicles" replace />} />
        <Route path="vehicles" element={<Vehicles />} />
        <Route path="vehicles/:id" element={<VehicleDetail />} />
        <Route path="locations" element={<Locations />} />
        <Route path="company" element={<Company />} />
        <Route element={<AdminOnly />}>
          <Route path="vehicles/new" element={<VehicleForm />} />
          <Route path="vehicles/:id/edit" element={<VehicleForm />} />
          <Route path="locations/new" element={<LocationForm />} />
          <Route path="locations/:id/edit" element={<LocationForm />} />
          <Route path="staff" element={<Staff />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<AuthLayout />}>
        <Route path="sign-in" element={<SignIn />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="accept-invitation" element={<AcceptInvitation />} />
      </Route>
    </Routes>
  );
}
