#!/usr/bin/env node
// Prints the Homebrew formula of a release: node tools/formula.mjs build/SHA256SUMS > Formula/doe.rb in jimnguyendev/homebrew-tap.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const version = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../VERSION'), 'utf8').trim()
const from = process.env.DOE_RELEASE ?? `https://github.com/jimnguyendev/doe/releases/download/v${version}`
const sums = new Map(readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => line.split(/\s+/).reverse()))
const file = (end, indent) => {
  const name = `doe-${version}-${end}`
  if (!sums.has(name)) throw new Error(`${name} is not in ${process.argv[2]}`)
  return `url "${from}/${name}"\n${indent}sha256 "${sums.get(name)}"`
}

console.log(`class Doe < Formula
  desc "API client for one developer and their agents"
  homepage "https://jimnguyendev.github.io/doe/"
  version "${version}"
  license "Apache-2.0"

  on_macos do
    depends_on arch: :arm64
    depends_on macos: :sequoia
    on_arm do
      ${file('mac-arm64.zip', '      ')}
    end
  end

  on_linux do
    on_arm do
      ${file('linux-arm64.tar.gz', '      ')}
    end
    on_intel do
      ${file('linux-x86_64.tar.gz', '      ')}
    end
  end

  def install
    if OS.mac?
      (prefix/"Doe.app").install "Contents"
      bin.install_symlink prefix/"Doe.app/Contents/Resources/doe"
    else
      bin.install "bin/doe", "bin/doe-app"
      share.install Dir["share/*"]
    end
  end

  def caveats
    unless OS.mac?
      return <<~EOS
        The window needs Wayland or X11 and a Vulkan driver:
          https://github.com/jimnguyendev/doe/blob/main/docs/linux.md
      EOS
    end

    <<~EOS
      Open the window with:
        doe open
      To have Doe in Applications too:
        ln -sfn #{opt_prefix}/Doe.app /Applications/Doe.app
    EOS
  end

  test do
    (testpath/"doe.toml").write "name = \\"here\\"\\n"
    assert_match version.to_s, shell_output("#{bin}/doe --version")
    system bin/"doe", "ls"
  end
end`)
