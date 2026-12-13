import { execFileSync } from "node:child_process";
import { isAllowedUpdateFile, type UpdateMode } from "./update-scope-policy";

const [mode, base, candidate] = process.argv.slice(2);
if ((mode !== "news" && mode !== "law") || !base || !candidate ||
    !/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(candidate) ||
    base === candidate) throw new Error("Expected mode and distinct full commit IDs");
execFileSync("git", ["merge-base", "--is-ancestor", base, candidate]);
const entries = execFileSync("git", ["diff", "--raw", "--no-renames", "-z", base, candidate, "--"], { encoding: "utf8" }).split("\0");
for (let i = 0; i < entries.length - 1; i += 2) {
  const match = /^:(000000|100644) (000000|100644) [0-9a-f]+ [0-9a-f]+ [ADM]$/.exec(entries[i]);
  if (!match || /[^\x20-\x7e]/.test(entries[i + 1]) || !isAllowedUpdateFile(mode as UpdateMode, entries[i + 1])) {
    throw new Error(`Release contains a non-data or out-of-scope change: ${JSON.stringify(entries[i + 1])}`);
  }
}
