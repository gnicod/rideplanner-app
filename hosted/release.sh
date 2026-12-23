#!/usr/bin/env bash
set -euo pipefail
version=$(git tag --sort=-v:refname | grep -Ex 'v[0-9]+\.[0-9]+\.[0-9]+' | sed -n '1p' || true)
if [[ -n $version && $(git rev-list -1 "$version") == "$GITHUB_SHA" ]]; then
  echo 'Already deployed'
  echo 'skip=true' >> "$GITHUB_OUTPUT"
  exit 0
fi
range=HEAD
if [[ -n $version ]]; then range="$version..HEAD"; else version=v1.369.0; fi
IFS=. read -r major minor patch <<< "${version#v}"
messages=$(git log "$range" --pretty=%s)
if grep -Eq '^([[:alpha:]]+)(\(.+\))?!:|BREAKING CHANGE' <<< "$messages"; then
  next="v$((major+1)).0.0"
elif grep -Eq '^feat(\(.+\))?:' <<< "$messages"; then
  next="v$major.$((minor+1)).0"
else
  next="v$major.$minor.$((patch+1))"
fi
echo "version=$next" >> "$GITHUB_OUTPUT"
for name in frontend backend poi-import; do
  image="$REGISTRY/$IMAGE_PREFIX-$name"
  docker pull "$image:$GITHUB_SHA"
  docker tag "$image:$GITHUB_SHA" "$image:$next"
  docker push "$image:$next"
done
