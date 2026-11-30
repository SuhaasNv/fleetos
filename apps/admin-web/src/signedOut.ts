let byUser = false;

/** Call just before a deliberate sign out so the idle-timeout notice is not shown. */
export function markSignOutByUser(): void {
  byUser = true;
}

export function signedOutByUser(): boolean {
  return byUser;
}

/** Call after a successful sign in. */
export function resetSignedOutFlag(): void {
  byUser = false;
}
