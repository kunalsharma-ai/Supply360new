/** Set by the sign-in page, taken once by the app: the film belongs to signing in, not to every reload. */
const KEY = 's360-welcome';
export const askWelcome = () => {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    /* storage unavailable: no film */
  }
};
export const takeWelcome = () => {
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return v === '1';
  } catch {
    return false;
  }
};
