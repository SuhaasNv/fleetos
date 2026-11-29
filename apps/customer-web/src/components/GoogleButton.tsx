import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { GoogleG } from './icons';

/** "or" divider plus Continue with Google; renders nothing unless the server says Google is configured. */
export function GoogleButton() {
  const providers = useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => api<{ google: boolean }>('/v1/auth/providers'),
    staleTime: Infinity,
    retry: false,
  });
  if (!providers.data?.google) return null;
  return (
    <>
      <div className="divider">
        <span>or</span>
      </div>
      <a className="btn-google" href="/v1/auth/google/start?client=web">
        <GoogleG />
        Continue with Google
      </a>
    </>
  );
}
