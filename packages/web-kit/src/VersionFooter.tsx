/** Small muted build label; the version comes from VITE_APP_VERSION at build time. */
export function VersionFooter() {
  return (
    <p className="version-footer">
      FleetOS {import.meta.env.VITE_APP_VERSION ?? 'dev'}
    </p>
  );
}
