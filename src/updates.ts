export function latestVersion(current: string, candidate: unknown) {
  if (
    typeof candidate !== "string" ||
    !/^v?\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(candidate)
  )
    return null;
  const next = candidate.replace(/^v/, "").split(".").map(Number);
  const installed = current.split(".").map(Number);
  for (let index = 0; index < 3; index++)
    if (next[index] !== installed[index]) return next[index] > installed[index];
  return false;
}
