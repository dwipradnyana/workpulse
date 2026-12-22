const comparable = (path: string) => path.replace(/\\/g, "/").toLowerCase();

/** The part of a synced file's path inside the vault, or the full path when it isn't in this vault. */
export function pathInVault(filePath: string, vaultPath: string): string {
  const vault = vaultPath.replace(/[\\/]+$/, "");
  const inVault = vault !== "" && comparable(filePath).startsWith(`${comparable(vault)}/`);
  return inVault ? filePath.slice(vault.length + 1) : filePath;
}
