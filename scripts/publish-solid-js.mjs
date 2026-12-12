// solid-js 1.x publishes to the `v1-latest` dist-tag (see publishConfig in
// packages/solid/package.json) so it never takes `latest` from 2.x.
// `changeset publish` always passes `--tag latest`, which overrides
// publishConfig, so solid-js is published here first, with the tag passed
// explicitly: npm 11 in CI ignored publishConfig.tag and used `latest`.
// `changeset publish` then sees the version on npm and skips it, so this
// script waits until the registry shows it, and tags the release itself. It
// prints "New tag:" like `changeset publish`, so changesets/action pushes the
// tag and opens a GitHub release for it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const dir = new URL("../packages/solid/", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8"));
const { name, version } = pkg;
const distTag = pkg.publishConfig?.tag;
if (!distTag) throw new Error(`${name} needs publishConfig.tag so it never publishes to latest`);

function isPublished() {
  try {
    return !!execFileSync("npm", ["view", `${name}@${version}`, "version", "--prefer-online"], {
      encoding: "utf8"
    }).trim();
  } catch (e) {
    if (String(e.stderr).includes("E404")) return false;
    throw e;
  }
}

if (isPublished()) {
  console.log(`${name}@${version} is already on npm, skipping`);
} else {
  execFileSync("pnpm", ["publish", "--no-git-checks", "--tag", distTag], {
    cwd: dir,
    stdio: "inherit"
  });

  // npm can stage a version for a maintainer's approval instead of publishing
  // it. A staged version is not visible yet, so `changeset publish` would try
  // to publish it again and fail. Wait for it, and stop with an explanation
  // if it never shows up.
  let visible = false;
  for (let i = 0; i < 18 && !(visible = isPublished()); i++) {
    await new Promise(resolve => setTimeout(resolve, 10_000));
  }
  if (!visible) {
    throw new Error(
      `${name}@${version} is not on npm after 3 minutes. npm probably staged it: ` +
        `approve it with \`npm stage list ${name}\` and \`npm stage approve <id>\` (npm >= 11.15), ` +
        `then check its dist-tags.`
    );
  }

  const tag = `${name}@${version}`;
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`], {
      stdio: "ignore"
    });
  } catch {
    execFileSync("git", ["tag", tag], { stdio: "inherit" });
    console.log(`New tag: ${tag}`);
  }
}
