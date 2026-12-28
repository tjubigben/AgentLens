import assert from "node:assert/strict";
import test from "node:test";
import { chain, group, find, peers } from "../src/model.ts";

const rule = (root, rel, text, key = root) => ({
  key,
  root,
  rel,
  path: root + "/" + rel,
  personal: root === "/home",
  branch: "main",
  time: 0,
  text,
});
const personal = rule("/home", "AGENTS.md", "personal");
const repo = rule("/repo", "AGENTS.md", "repo");
const web = rule("/repo", "web/AGENTS.md", "web");
const child = rule("/repo", "web/contract/AGENTS.md", "contract\n审核");
const other = rule("/repo", "web-other/AGENTS.md", "other");
const work = rule("/work", "web/contract/AGENTS.md", child.text, "/repo");

test("only applicable ancestors load, regardless of list order", () => {
  const files = [other, child, personal, work, repo, web];
  assert.deepEqual(chain(files, child), [personal, repo, web, child]);
  assert.deepEqual(chain(files, work), [personal, work]);
  assert.deepEqual(chain(files, repo), [personal, repo]);
});
test("override and empty rules", () => {
  const ov = rule("/repo", "web/AGENTS.override.md", "override");
  const global = rule("/home", "AGENTS.override.md", "global");
  assert.deepEqual(chain([web, ov, personal, global, repo, child], child), [
    global,
    repo,
    ov,
    child,
  ]);
  assert.deepEqual(chain([web, { ...ov, text: " " }, repo, child], child), [
    repo,
    web,
    child,
  ]);
});
test("collapse same worktree content, preserve different versions and paths", () => {
  const changed = { ...work, text: "审核修改" };
  assert.deepEqual(group([work, child], ["/repo", "/work"]), [
    ["/repo", [child]],
  ]);
  assert.deepEqual(peers([changed, child], child), [child, changed]);
  assert.equal(find([work, child], "审核", "全部", () => false).length, 1);
  assert.deepEqual(
    find([changed, child], "审核", "目录级", () => false).map((x) => x.line),
    [2, 1],
  );
  assert.equal(
    find([work, child], "审核", "有草稿", (f) => f === child)[0].f,
    child,
  );
});

import { latestVersion } from "../src/updates.ts";
test("compare only stable numeric releases", () => {
  assert.equal(latestVersion("0.2.0", "v0.10.0"), true);
  assert.equal(latestVersion("0.2.0", "0.2.0"), false);
  assert.equal(latestVersion("0.2.0", "v0.1.8"), false);
  assert.equal(latestVersion("0.2.0", "v1.0.0-beta"), null);
  assert.equal(latestVersion("0.2.0", null), null);
});
test("generic project ordering and duplicate names", () => {
  const a = rule("/work/b/sample", "AGENTS.md", "one");
  const b = rule("/work/a/sample", "AGENTS.md", "two");
  const c = rule("/work/demo", "AGENTS.md", "three");
  assert.deepEqual(
    group([a, b, c], []).map(([key]) => key),
    [c.key, b.key, a.key],
  );
});

test("favorites order by project key across empty projects and linked worktrees", () => {
  const linked = rule("/trees/w", "AGENTS.md", "linked", "/b/demo");
  const roots = ["/a/demo", "/b/demo", "/c/zero", "/z/alpha"];
  const result = group([personal, linked], roots, ["/b/demo", "/c/zero"]);
  assert.deepEqual(result.map(([k]) => k), ["/b/demo", "/c/zero", "/z/alpha", "/a/demo"]);
  assert.deepEqual(result[0][1], [linked]);
  assert.deepEqual(group([linked], roots).map(([k]) => k), ["/z/alpha", "/a/demo", "/b/demo", "/c/zero"]);
});
