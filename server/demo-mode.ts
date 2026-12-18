/**
 * Demo quick-login is for local work and explicit demo deploys.
 * Production stays off unless DEMO_MODE=true. DEMO_MODE=false hides it everywhere.
 */
export function demoModeEnabled(env: NodeJS.ProcessEnv = process.env) {
  const flag = env.DEMO_MODE?.trim();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return env.NODE_ENV !== "production";
}
