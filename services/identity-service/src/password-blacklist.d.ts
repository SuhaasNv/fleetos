declare module 'password-blacklist/in-memory' {
  /** True when the password is in the SecLists common-password list (437,651 entries). */
  const isCommonPassword: (password: string) => boolean;
  export default isCommonPassword;
}
