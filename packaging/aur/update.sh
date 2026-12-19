#!/usr/bin/env bash
# Met à jour le PKGBUILD pour une version publiée : ./update.sh 0.3.0
set -euo pipefail
v="${1:?version attendue, ex. 0.3.0}"
cd "$(dirname "$0")"
url="https://github.com/Ben-Jii35/Carnet.-/releases/download/v${v}/Carnet_${v}_amd64.deb"
sum=$(curl -fsSL "$url" | sha256sum | cut -d' ' -f1)
sed -i "s/^pkgver=.*/pkgver=${v}/; s/^pkgrel=.*/pkgrel=1/; s/^sha256sums_x86_64=.*/sha256sums_x86_64=('${sum}')/" PKGBUILD
echo "PKGBUILD mis à jour (${v}, ${sum}). Puis : makepkg --printsrcinfo > .SRCINFO"
