const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawnSync } = require("child_process")

const root = path.resolve(__dirname, "..")
const dest = path.join(root, "build", "vendor")

function fail(message) {
  console.error(message)
  process.exit(1)
}

function hypitPackage() {
  const bins = []
  const versions = path.join(os.homedir(), ".nvm/versions/node")
  if (fs.existsSync(versions)) {
    for (const version of fs.readdirSync(versions)) {
      const bin = path.join(versions, version, "bin", "hypit")
      if (fs.existsSync(bin)) bins.push(bin)
    }
  }
  const bin = bins.sort().reverse().find((item) => fs.existsSync(path.join(path.dirname(item), "node")))
  if (!bin) fail("这台电脑上没有找到 Hypit，没法把它打进安装包。")
  const script = fs.realpathSync(bin)
  const pkg = path.resolve(path.dirname(script), "..")
  if (!fs.existsSync(path.join(pkg, "package.json"))) fail("Hypit 安装不完整，没法把它打进安装包。")
  return { node: path.join(path.dirname(bin), "node"), pkg }
}

function copyExecutable(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
  fs.chmodSync(to, 0o755)
}

function downloadTool(name) {
  const arch = process.arch === "arm64" ? "arm64" : process.arch === "x64" ? "x64" : ""
  if (!arch) fail("只给 Apple 芯片和 Intel 的 Mac 打包分析组件。")
  const dir = path.join(dest, "bin")
  fs.mkdirSync(dir, { recursive: true })
  const gz = path.join(dir, `${name}.gz`)
  const urls = [
    `https://cdn.npmmirror.com/binaries/ffmpeg-static/b6.1.1/${name}-darwin-${arch}.gz`,
    `https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/${name}-darwin-${arch}.gz`,
  ]
  let saved = false
  for (const url of urls) {
    const result = spawnSync("curl", [
      "-L", "--ipv4", "--http1.1", "--fail",
      "--connect-timeout", "20", "--retry", "2", "--max-time", "180",
      "-o", gz, url,
    ], { stdio: "inherit" })
    if (result.status === 0 && fs.existsSync(gz) && fs.statSync(gz).size > 1_000_000) {
      saved = true
      break
    }
    fs.rmSync(gz, { force: true })
  }
  if (!saved) fail(`没有下到 ${name}。`)
  const gunzip = spawnSync("gunzip", ["-f", gz], { stdio: "inherit" })
  if (gunzip.status !== 0) fail(`没有解开 ${name}。`)
  const file = path.join(dir, name)
  if (!fs.existsSync(file)) fail(`解开之后没有看到 ${name}。`)
  fs.chmodSync(file, 0o755)
}

function main() {
  if (process.platform !== "darwin") fail("分析组件按 macOS 安装包来打包，请在 Mac 上运行。")
  const found = hypitPackage()
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(dest, { recursive: true })
  console.log("复制 Hypit…")
  fs.cpSync(found.pkg, path.join(dest, "hypit"), { recursive: true })
  console.log("复制 Node…")
  copyExecutable(found.node, path.join(dest, "node", "node"))
  const uvLink = "/opt/homebrew/bin/uv"
  if (!fs.existsSync(uvLink)) fail("这台电脑上没有找到 uv，没法把它打进安装包。")
  console.log("复制 uv…")
  copyExecutable(fs.realpathSync(uvLink), path.join(dest, "bin", "uv"))
  console.log("下载 ffmpeg…")
  downloadTool("ffmpeg")
  console.log("下载 ffprobe…")
  downloadTool("ffprobe")
  fs.writeFileSync(path.join(dest, "manifest.json"), JSON.stringify({
    platform: process.platform,
    arch: process.arch,
  }, null, 2))
  console.log("分析组件已放进 build/vendor。")
}

main()
