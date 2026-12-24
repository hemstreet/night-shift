#!/bin/bash
# Puts the committed game on the public page: npm run release. It builds, then pushes the result to the gh-pages branch.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Commit your changes first."
  exit 1
fi
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "Push main first, so the page matches the code."
  exit 1
fi

# The page is public, and so is the address on its commits.
name="$(git config user.name || true)"
email="$(git config user.email || true)"
if [ -z "$name" ] || [[ "$email" != *@users.noreply.github.com ]]; then
  echo "This would publish your name and email address as git knows them here. Give this folder the ones GitHub may show:"
  echo '  git config user.name "<your GitHub name>"'
  echo '  git config user.email "<the noreply address from GitHub, Settings, Emails>"'
  exit 1
fi

commit="$(git rev-parse --short HEAD)"
remote="$(git remote get-url origin)"
npm run build

# Source maps name the files they were made from. With node_modules somewhere else, that is a full path on this computer.
if grep -rqF -e "$HOME/" -e "$PWD/" dist; then
  echo "The build contains a path from this computer. Build in a normal clone, after npm install."
  exit 1
fi

# Exit code 2 means that there is no such branch. Anything else that goes wrong must not look like a first release.
found=0
git ls-remote --exit-code --heads "$remote" gh-pages > /dev/null || found=$?
page="$(mktemp -d)"
if [ "$found" -eq 0 ]; then
  git clone -q --depth 1 --branch gh-pages "$remote" "$page"
  find "$page" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
elif [ "$found" -eq 2 ]; then
  git init -q -b gh-pages "$page"
  git -C "$page" remote add origin "$remote"
else
  echo "Could not ask the remote for its branches."
  exit 1
fi

cp -R dist/. "$page"
touch "$page/.nojekyll"
cd "$page"
git add -A
if git diff --cached --quiet; then
  echo "The page is already up to date."
  exit 0
fi
git -c user.name="$name" -c user.email="$email" commit -qm "Build of $commit"
git push -q origin gh-pages
if [ "$found" -eq 2 ]; then
  echo "This was the first release. Once: GitHub, Settings, Pages, deploy from the branch gh-pages, folder / (root)."
fi
echo "Pushed. GitHub needs about a minute: https://hemstreet.github.io/night-shift/"
