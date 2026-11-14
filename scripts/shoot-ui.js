const fs = require("fs")
const http = require("http")
const os = require("os")
const path = require("path")

const ROOT = "file:///Users/yangyong/Desktop/pianxi/src/renderer/pages"
const OUT = path.join(__dirname, "..", "ui-shots")
const PORT = 9224

function jobsRoot() {
  return path.join(os.homedir(), "Library/Application Support/pianxi/jobs")
}

function pickJobs() {
  const root = jobsRoot()
  let ids = []
  try {
    ids = fs.readdirSync(root).filter((name) => /^\d{4}-/.test(name))
  } catch {
    ids = []
  }
  const ready = ids.filter((id) => fs.existsSync(path.join(root, id, "result.json")))
  const withScript = ready.filter((id) => fs.existsSync(path.join(root, id, "script.json")))
  const prefer = "2026-11-13T04-20-51-045Z"
  return {
    analysis: ready.includes(prefer) ? prefer : ready[ready.length - 1] || "",
    script: withScript.includes(prefer) ? prefer : withScript[withScript.length - 1] || "",
  }
}

function getTargets() {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${PORT}/json`, (res) => {
      let body = ""
      res.on("data", (chunk) => { body += chunk })
      res.on("end", () => resolve(JSON.parse(body)))
    }).on("error", reject)
  })
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const pending = new Map()
    let seq = 0
    ws.addEventListener("open", () => {
      resolve({
        ws,
        send(method, params) {
          const id = ++seq
          return new Promise((res, rej) => {
            pending.set(id, { res, rej })
            ws.send(JSON.stringify({ id, method, params }))
          })
        },
      })
    })
    ws.addEventListener("error", () => reject(new Error("没有连上六郎爆款的调试端口。先打开六郎爆款。")))
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data)
      if (!message.id || !pending.has(message.id)) return
      const { res, rej } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) rej(new Error(JSON.stringify(message.error)))
      else res(message.result)
    })
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  const jobs = pickJobs()
  fs.mkdirSync(OUT, { recursive: true })
  let client = await connect((await getTargets()).find((item) => item.type === "page").webSocketDebuggerUrl)
  await client.send("Page.enable").catch(() => {})
  await ev(`sessionStorage.setItem("liulang-gate", "in")`).catch(() => {})

  const saved = []
  let theme = "night"

  async function ev(expression) {
    const result = await client.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails) {
      const text = result.exceptionDetails.exception && result.exceptionDetails.exception.description
      throw new Error(text || "页面脚本没有跑成")
    }
    return result.result.value
  }

  async function go(file) {
    await ev(`location.href = ${JSON.stringify(`${ROOT}/${file}`)}`)
    await sleep(800)
  }

  async function shoot(name) {
    await sleep(280)
    const metrics = await client.send("Page.getLayoutMetrics")
    const view = metrics.cssLayoutViewport || metrics.layoutViewport || {}
    const content = metrics.cssContentSize || metrics.contentSize || {}
    const width = Math.ceil(view.clientWidth || content.width || 1080)
    const height = Math.ceil(Math.min(4800, Math.max(view.clientHeight || 0, content.height || 0)))
    const shot = await client.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    })
    const folder = path.join(OUT, theme === "day" ? "白天" : "夜间")
    fs.mkdirSync(folder, { recursive: true })
    const file = path.join(folder, `${String(saved.filter((item) => item.theme === theme).length + 1).padStart(2, "0")}-${name}.png`)
    fs.writeFileSync(file, Buffer.from(shot.data, "base64"))
    saved.push({ theme, name, file })
    console.log(path.relative(path.join(__dirname, ".."), file))
  }

  async function click(selector) {
    const hit = await ev(`(() => {
      const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => {
        if (item.hidden || item.closest("[hidden]") || item.disabled) return false
        const box = item.getBoundingClientRect()
        return box.width > 1 && box.height > 1
      })
      if (!node) return false
      node.click()
      return true
    })()`)
    if (hit) await sleep(420)
    return hit
  }

  async function clickText(text) {
    const hit = await ev(`(() => {
      const node = [...document.querySelectorAll("button")].find((button) => {
        const label = button.textContent.replace(/\\s+/g, "")
        if (label !== ${JSON.stringify(text)}) return false
        if (button.disabled || button.hidden || button.closest("[hidden]")) return false
        const box = button.getBoundingClientRect()
        return box.width > 1 && box.height > 1
      })
      if (!node) return false
      node.click()
      return true
    })()`)
    if (hit) await sleep(420)
    return hit
  }

  async function scrollBottom(name) {
    const moved = await ev(`(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (max < 120) return false
      window.scrollTo(0, max)
      return true
    })()`)
    if (!moved) return
    await shoot(name)
    await ev("window.scrollTo(0, 0)")
  }

  async function setTheme(next) {
    theme = next
    await ev(`localStorage.setItem("pianxi-theme", ${JSON.stringify(next)})`)
  }

  if (await ev(`!!document.querySelector(".analysis-confirm")`)) {
    await shoot("分析-模型费用确认")
  }

  for (const next of ["night", "day"]) {
    await setTheme(next)
    await go("home.html")
    await shoot("首页")
    if (await click("#build-blank")) {
      await shoot("首页-给项目起名")
      await click("#name-dialog-cancel")
    }

    await go("settings.html")
    await shoot("设置")
    if (await click('[data-panel="key"]')) {
      await shoot("设置-接口密钥")
      await click(".settings-back")
    }
    if (await click('[data-panel="hypit"]')) {
      await shoot("设置-本机分析")
      await click(".settings-back")
    }
    if (await click('[data-panel="cast"]')) {
      await shoot("设置-固定角色")
      if (await click("#add-role")) await shoot("设置-新角色表单")
    }

    await go("help.html")
    await shoot("帮助")
    await scrollBottom("帮助-下半页")
    await go("about.html")
    await shoot("简介")

    await go("tasks.html")
    await shoot("任务")
    if (await click(".task-group-toggle")) {
      await shoot("任务-展开成片")
      if (await click(".film-task-clip")) {
        await shoot("任务-播放成片")
        await click("#task-player-close")
      }
    }

    await go("logs.html")
    await shoot("日志")
    if (await click(".log-card")) {
      await shoot("日志-调用详情")
      await click("#log-detail-close")
    }

    await go("archive.html")
    await shoot("项目")

    await go("watch.html")
    await shoot("实时监控")
    if (await click(".watch-open")) {
      await sleep(1600)
      await shoot("实时监控-账号主页")
    }
    if (await click("#open-library")) {
      await sleep(300)
      await shoot("实时监控-监控视频")
    }

    await go("index.html")
    await shoot("分析-新建")
    if (jobs.analysis) {
      await go(`index.html?job=${encodeURIComponent(jobs.analysis)}`)
      await sleep(400)
      await shoot("分析-结果")
      await scrollBottom("分析-结果下半页")
      if (await click("#open-map")) {
        await shoot("分析-分镜展开")
        await click("#map-close")
      }
      if (await click(".view-frame")) {
        await shoot("分析-查看原图")
        await click("#frame-close")
      }
    }

    await go("script.html?mode=piece")
    await shoot("口播-分析已有成片")
    if (jobs.script) {
      await go(`script.html?job=${encodeURIComponent(jobs.script)}`)
      await sleep(500)
      await shoot("口播编辑")
      await scrollBottom("口播编辑-下半页")
      if (await click("#whole-film-open")) {
        await shoot("口播-生成整段视频")
        await click("#whole-film-close")
        await sleep(400)
      }
      if (await clickText("AI创意")) {
        await shoot("口播-AI创意")
        await clickText("取消")
      }
    }
  }

  await setTheme("night")
  await go("home.html")
  const manifest = path.join(OUT, "清单.json")
  fs.writeFileSync(manifest, JSON.stringify(saved.map((item) => ({
    theme: item.theme === "day" ? "白天" : "夜间",
    name: item.name,
    file: path.relative(OUT, item.file),
  })), null, 2))
  console.log(`共 ${saved.length} 张，在 ${OUT}`)
  client.ws.close()
}

main().catch((error) => {
  console.error(error.message || error)
  process.exit(1)
})
