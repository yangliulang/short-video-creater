globalThis.__pianxiShelfRun = (input) => {
      const command = input || {}
      const wanted = { warm: "预热", explain: "讲解" }[command.action]
      const norm = (value) => String(value || "").replace(/[\s【】\[\]（）()·,，。！!？?、]/g, "").toLowerCase()
      const name = norm(command.name)
      const compact = String(command.name || "").replace(/\s+/g, "")
      const wantId = /^\d{8,}$/.test(compact) ? compact : ""
      const titleOf = (item) => {
        const node = item.querySelector("[class*='titleLink']") || item.querySelector("[class*='title-']")
        return (node && node.innerText) || ""
      }
      const idOf = (item) => {
        const badge = item.querySelector("[class*='rightId']")
        if (!badge) return ""
        const key = Object.keys(badge).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? badge[key] : null
        for (let i = 0; fiber && i < 8; i += 1) {
          const title = fiber.memoizedProps && fiber.memoizedProps.title
          const text = typeof title === "string" ? title.trim() : typeof title === "number" ? String(title) : ""
          if (/^\d{8,}$/.test(text)) return text
          fiber = fiber.return
        }
        return ""
      }
      const locate = () => {
        const items = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        if (wantId) {
          const byTip = items.find((item) => idOf(item) === wantId)
          if (byTip) return byTip
          const entry = catalog().find((item) => String(item.promotion_id || "") === wantId || String(item.product_id || "") === wantId)
          if (!entry) return null
          const ids = new Set([String(entry.promotion_id || ""), String(entry.product_id || "")].filter(Boolean))
          return items.find((item) => ids.has(idOf(item))) || null
        }
        let best = null
        let bestScore = 0
        for (const item of items) {
          const folded = norm(titleOf(item))
          if (!name || name.length < 2 || !folded) continue
          let score = 0
          if (folded.includes(name)) score = name.length / folded.length
          else if (folded.length >= 8 && name.includes(folded)) score = folded.length / name.length
          if (score > bestScore) { best = item; bestScore = score }
        }
        return best
      }
      const stockOf = (item) => {
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 24) {
          seen.add(fiber)
          const props = fiber.memoizedProps || {}
          const bags = [props.record, props.goods, props.item, props.data, props.info]
          for (const bag of bags) {
            const value = bag && bag.stock_info && bag.stock_info.stock_num
            if (value == null || value === "") continue
            return String(value).replace(/\D/g, "").slice(0, 7)
          }
          fiber = fiber.return
        }
        return ""
      }
      const indexOf = (item) => {
        const field = item.querySelector("[class*='indexWrapper'] input")
        if (!field || field.disabled) return ""
        return String(field.value || "").replace(/\D/g, "").slice(0, 4)
      }
      const catalog = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return []
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 40) {
          seen.add(fiber)
          const list = fiber.memoizedProps && fiber.memoizedProps.list
          if (Array.isArray(list) && list.length && list[0] && list[0].stock_info) return list
          fiber = fiber.return
        }
        return []
      }
      const fromList = () => {
        const list = catalog()
        let best = null
        let bestScore = 0
        if (wantId) best = list.find((entry) => String(entry.promotion_id || "") === wantId || String(entry.product_id || "") === wantId) || null
        else {
          for (const entry of list) {
            const folded = norm(entry.title || entry.elastic_title || "")
            if (!name || name.length < 2 || !folded) continue
            let score = 0
            if (folded.includes(name)) score = name.length / folded.length
            else if (folded.length >= 8 && name.includes(folded)) score = folded.length / name.length
            if (score > bestScore) { best = entry; bestScore = score }
          }
        }
        if (!best) return null
        const qty = best.stock_info && best.stock_info.stock_num
        const index = best.index
        const live = livingId()
        const explaining = !!live && (String(best.promotion_id || "") === live || String(best.product_id || "") === live)
        return {
          qty: qty == null || qty === "" ? "" : String(qty).replace(/\D/g, "").slice(0, 7),
          index: index == null || index === "" ? "" : String(index).replace(/\D/g, "").slice(0, 4),
          at: list.indexOf(best),
          explaining,
        }
      }
      const livingId = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return ""
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 50) {
          seen.add(fiber)
          const props = fiber.memoizedProps || {}
          if (props.livingPromotionId) return String(props.livingPromotionId)
          const data = props.data
          if (data && data.livingPromotionId) return String(data.livingPromotionId)
          fiber = fiber.return
        }
        return ""
      }
      const scrollerOf = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return null
        let node = item.parentElement
        while (node && node !== document.body) {
          const style = getComputedStyle(node)
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 8) return node
          node = node.parentElement
        }
        return null
      }
      const reveal = async () => {
        const ready = locate()
        if (ready) return ready
        const found = fromList()
        const scroller = scrollerOf()
        if (!found || found.at < 0 || !scroller) return null
        const before = scroller.scrollTop
        const rows = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        const stride = rows.length >= 2 ? Math.max(1, rows[1].offsetTop - rows[0].offsetTop) : 216
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
        scroller.scrollTop = Math.min(max, Math.max(0, found.at * stride - 24))
        const start = Date.now()
        while (Date.now() - start < 500) {
          const row = locate()
          if (row) return row
          await new Promise((resolve) => setTimeout(resolve, 40))
        }
        const step = Math.max(stride, Math.floor(scroller.clientHeight * 0.7))
        const deadline = Date.now() + 1200
        for (let y = 0; y <= max && Date.now() < deadline; y += step) {
          scroller.scrollTop = y
          await new Promise((resolve) => setTimeout(resolve, 50))
          const row = locate()
          if (row) return row
        }
        scroller.scrollTop = before
        return null
      }
      const find = async () => {
        const best = await reveal()
        if (!best) return { reason: "missing" }
        const textOf = (node) => (node.innerText || "").replace(/\s+/g, "")
        const labels = command.action === "explain" ? (command.start ? ["讲解"] : ["取消讲解", "讲解"]) : [wanted]
        const button = [...best.querySelectorAll("button")].find((node) => labels.includes(textOf(node)))
        if (!button && command.action === "explain" && command.start) {
          const cancel = [...best.querySelectorAll("button")].find((node) => textOf(node) === "取消讲解")
          if (cancel) return { reason: "already" }
        }
        if (!button || button.disabled) return { reason: "no-button" }
        return { button, label: textOf(button) }
      }
      const readStock = () => {
        const row = locate()
        let qty = row ? stockOf(row) : ""
        let index = row ? indexOf(row) : ""
        if (!qty || !index) {
          const found = fromList()
          if (found) {
            if (!qty) qty = found.qty
            if (!index) index = found.index
          }
        }
        const explaining = row
          ? [...row.querySelectorAll("button")].some((node) => (node.innerText || "").replace(/\s+/g, "") === "取消讲解")
          : !!(fromList() || {}).explaining
        if (!qty && !index && !explaining) return { ok: false, reached: true, reason: row ? "no-stock" : "missing", action: "read" }
        return { ok: true, reached: true, qty, index, explaining, action: "read" }
      }
      const sort = async () => {
        const row = await reveal()
        if (!row) return { ok: false, reached: true, reason: "missing", action: "sort" }
        const field = row.querySelector("[class*='indexWrapper'] input")
        if (!field || field.disabled) return { ok: false, reached: true, reason: "no-sort", action: "sort" }
        const index = String(command.index || "").replace(/\D/g, "").slice(0, 4)
        const committedOf = (node) => {
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const props = fiber.memoizedProps || {}
            if (typeof props.onConfirm === "function" && props.value != null && String(props.value) !== "") return String(props.value).replace(/\D/g, "").slice(0, 4)
            fiber = fiber.return
          }
          return ""
        }
        const writeValue = (node, value) => {
          const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")
          proto.set.call(node, value)
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const fn = fiber.memoizedProps && fiber.memoizedProps.onChange
            if (typeof fn === "function" && Function.prototype.toString.call(fn).includes("persist")) {
              fn({ target: { value: String(value) }, persist() {}, stopPropagation() {}, preventDefault() {} })
              return true
            }
            fiber = fiber.return
          }
          node.dispatchEvent(new InputEvent("input", { bubbles: true, data: String(value) }))
          return false
        }
        const confirmOf = (node) => {
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const props = fiber.memoizedProps || {}
            if (typeof props.onConfirm === "function" && Function.prototype.toString.call(props.onConfirm).includes("promotion_id")) {
              return {
                fn: props.onConfirm,
                max: typeof props.max === "number" ? props.max : 0,
                committed: props.value == null ? "" : String(props.value).replace(/\D/g, "").slice(0, 4),
              }
            }
            fiber = fiber.return
          }
          return { fn: null, max: 0, committed: committedOf(node) }
        }
        if (!command.commit) {
          writeValue(field, index)
          return { ok: true, reached: true, filled: !!index, action: "sort" }
        }
        if (!index) return { ok: false, reached: true, reason: "need-index", action: "sort" }
        const meta = confirmOf(field)
        const amount = Number(index)
        if (!meta.fn) return { ok: false, reached: true, filled: true, reason: "no-sort", action: "sort" }
        if (!amount || amount <= 0 || (meta.max && amount > meta.max)) {
          writeValue(field, index)
          const tip = row.querySelector("[class*='indexTips']")
          const hint = tip ? (tip.innerText || "").replace(/\s+/g, "").slice(0, 20) : ""
          return { ok: false, reached: true, reason: "range", hint, action: "sort" }
        }
        if (meta.committed && meta.committed === index) return { ok: true, reached: true, filled: true, confirmed: true, same: true, action: "sort" }
        writeValue(field, index)
        meta.fn(amount)
        return { ok: true, reached: true, filled: true, confirmed: true, acted: true, action: "sort" }
      }
      const stock = async () => {
        const qty = String(command.qty || "").replace(/\D/g, "").slice(0, 7)
        const row = await reveal()
        if (!row) return { ok: false, reached: true, reason: "missing", action: "stock" }
        const openButton = [...row.querySelectorAll("button")].find((node) => (node.innerText || "").replace(/\s+/g, "") === "库存管理")
        if (!openButton) return { ok: false, reached: true, reason: "no-button", action: "stock" }
        const mark = norm(titleOf(row)).slice(0, 12)
        const drawerOf = () => [...document.querySelectorAll(".auxo-drawer")].find((node) => node.getClientRects().length && (node.innerText || "").includes("库存管理")) || null
        const matched = (drawer) => !!(drawer && mark && norm(drawer.innerText).includes(mark))
        let drawer = drawerOf()
        if (!matched(drawer)) {
          openButton.click()
          const start = Date.now()
          while (Date.now() - start < 2200) {
            await new Promise((resolve) => setTimeout(resolve, 120))
            drawer = drawerOf()
            if (matched(drawer)) break
          }
        }
        drawer = drawerOf()
        if (!matched(drawer)) return { ok: false, reached: true, reason: "no-stock", action: "stock" }
        const inputs = [...drawer.querySelectorAll("input")].filter((input) => (input.placeholder || "").includes("请输入"))
        if (!inputs.length) return { ok: false, reached: true, filled: false, reason: "no-stock", action: "stock" }
        if (qty) {
          const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")
          for (const input of inputs) {
            proto.set.call(input, qty)
            input.dispatchEvent(new InputEvent("input", { bubbles: true, data: qty }))
            input.dispatchEvent(new Event("change", { bubbles: true }))
          }
        }
        if (!command.commit) return { ok: true, reached: true, filled: !!qty, action: "stock" }
        if (!qty) return { ok: false, reached: true, reason: "need-qty", action: "stock" }
        let ok = null
        const waitStart = Date.now()
        while (Date.now() - waitStart < 700) {
          ok = [...drawer.querySelectorAll("button")].find((node) => (node.innerText || "").replace(/\s+/g, "") === "确定" && !node.disabled) || null
          if (ok) break
          await new Promise((resolve) => setTimeout(resolve, 80))
        }
        if (!ok) return { ok: false, reached: true, filled: true, reason: "confirm", action: "stock" }
        ok.click()
        return { ok: true, reached: true, filled: true, confirmed: true, acted: true, action: "stock" }
      }
      const act = async () => {
        if (!wanted) return { ok: false, reason: "unknown" }
        let found = await find()
        if (found.reason === "already") return { ok: true, reached: true, already: true, acted: false, action: "explain" }
        if (!found.button) {
          const tabName = command.action === "on" ? "待上架商品" : "直播商品"
          const tab = [...document.querySelectorAll("div")].find((node) => String(node.className || "").includes("switchItem") && (node.innerText || "").trim() === tabName)
          if (tab && !String(tab.className).includes("active")) {
            const before = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")].map((item) => titleOf(item)).join("|")
            tab.click()
            const start = Date.now()
            while (Date.now() - start < 2000) {
              await new Promise((resolve) => setTimeout(resolve, 200))
              const now = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")].map((item) => titleOf(item)).join("|")
              if (now && now !== before) break
            }
            found = await find()
          }
        }
        if (!found.button) return { ok: false, reached: true, reason: found.reason || "missing", action: command.action }
        const cancel = found.label === "取消讲解"
        found.button.scrollIntoView({ block: "center", inline: "nearest" })
        found.button.click()
        if (command.action !== "warm" && command.action !== "explain") return { ok: true, reached: true, acted: true, action: command.action }
        const confirmWarm = async () => {
          const start = Date.now()
          let saw = false
          while (Date.now() - start < 2600) {
            const nodes = [...document.querySelectorAll(".auxo-modal-root, .auxo-modal-confirm, .auxo-popconfirm, [role='dialog']")]
            for (const node of nodes) {
              if (!node.getClientRects().length) continue
              const text = (node.innerText || "").replace(/\s+/g, "")
              if (!text.includes(wanted)) continue
              saw = true
              const candidates = [...node.querySelectorAll("button")].filter((item) => {
                if (item.disabled || String(item.className || "").includes("modal-close")) return false
                const label = (item.innerText || "").replace(/\s+/g, "")
                if (!label || label.includes("取消") || label.includes("暂不")) return false
                return label === "确认" || label === "确定" || label === "确认" + wanted || label.includes(wanted)
              })
              const button = candidates.find((item) => String(item.className || "").includes("btn-primary")) || candidates[0]
              if (button) {
                button.click()
                return "ok"
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 120))
          }
          return saw ? "stuck" : "none"
        }
        const confirmed = await confirmWarm()
        if (confirmed === "stuck") return { ok: false, reached: true, acted: true, confirmed: false, reason: "confirm", cancel, action: command.action }
        return { ok: true, reached: true, acted: true, confirmed: confirmed === "ok", cancel, action: command.action }
      }
      const interact = async () => {
        const line = String(command.text || "").trim()
        if (line.length < 2) return { ok: false, reached: true, reason: "need-text", action: "interact" }
        const visible = (node) => !!(node && node.getClientRects && node.getClientRects().length)
        const labelOf = (node) => (node.innerText || node.textContent || "").replace(/\s+/g, "")
        const commentField = () => [...document.querySelectorAll("textarea")].find((item) => {
          if (!visible(item) || item.disabled || item.readOnly) return false
          const hint = item.getAttribute("placeholder") || ""
          if (!hint.includes("回复观众") || !hint.includes("直接发评")) return false
          if (String(item.id || "").indexOf("quick-comment") === 0) return false
          if (hint.includes("常用话术")) return false
          return true
        }) || null
        const field = commentField()
        if (!field) return { ok: false, reached: true, reason: "no-input", action: "interact" }
        const cap = Number(field.maxLength)
        const spoken = cap > 1 && cap < line.length ? line.slice(0, cap) : line
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")
        if (field._valueTracker) field._valueTracker.setValue("")
        if (setter && setter.set) setter.set.call(field, spoken)
        else field.value = spoken
        field.dispatchEvent(new InputEvent("input", { bubbles: true, data: spoken, inputType: "insertText" }))
        field.dispatchEvent(new Event("change", { bubbles: true }))
        const commentScope = () => {
          let node = field.parentElement
          for (let i = 0; node && i < 8; i += 1) {
            const text = labelOf(node)
            if (text.includes("发布后置顶") && text.includes("发布")) return node
            node = node.parentElement
          }
          return field.parentElement
        }
        const turnedOff = (node) => {
          const cls = String(node.className || "").toLowerCase()
          if (node.disabled || cls.includes("disabled")) return true
          const parent = node.parentElement
          return !!(parent && String(parent.className || "").toLowerCase().includes("disabled"))
        }
        const publishOf = () => {
          const scope = commentScope()
          if (!scope) return null
          let best = null
          let bestArea = Infinity
          for (const node of scope.querySelectorAll("div, span, button")) {
            if (!visible(node) || turnedOff(node)) continue
            if (labelOf(node) !== "发布") continue
            if (node.querySelector("textarea, input")) continue
            const rect = node.getBoundingClientRect()
            const area = rect.width * rect.height
            if (!area || area > 8000 || area >= bestArea) continue
            best = node
            bestArea = area
          }
          return best
        }
        let send = null
        const start = Date.now()
        while (Date.now() - start < 900) {
          send = publishOf()
          if (send) break
          await new Promise((resolve) => setTimeout(resolve, 80))
        }
        if (!send) return { ok: false, reached: true, filled: field.value === spoken, reason: "no-button", action: "interact" }
        send.click()
        return { ok: true, reached: true, acted: true, action: "interact" }
      }
      const grab = () => {
        const seen = new Set()
        const comments = []
        for (const node of document.querySelectorAll("[class*='commentItem']")) {
          const nickNode = node.querySelector("[class*='nickname']")
          const bodyNode = node.querySelector("[class*='description']")
          const name = String(nickNode && nickNode.innerText || "").replace(/\s+/g, " ").trim().replace(/[：:]$/, "")
          const text = String(bodyNode && bodyNode.innerText || "").replace(/\s+/g, " ").trim()
          if (!text || name.indexOf("主播") === 0) continue
          const key = name + "\n" + text
          if (seen.has(key)) continue
          seen.add(key)
          comments.push({ name: name.slice(0, 40), text: text.slice(0, 200) })
          if (comments.length >= 30) break
        }
        return { ok: true, reached: true, acted: true, action: "grab", comments }
      }
      const shelfImage = (value) => {
        const text = String(value || "").trim()
        if (!text) return ""
        const raw = text.startsWith("//") ? `https:${text}` : text
        if (!/^https?:\/\//i.test(raw)) return ""
        if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(raw)) return ""
        return raw.slice(0, 800)
      }
      const shelfPictures = (value, found = [], depth = 0) => {
        if (depth > 5 || found.length >= 12) return found
        if (typeof value === "string") {
          const url = shelfImage(value)
          if (url && found.indexOf(url) < 0) found.push(url)
          return found
        }
        if (Array.isArray(value)) {
          value.forEach((item) => shelfPictures(item, found, depth + 1))
          return found
        }
        if (!value || typeof value !== "object") return found
        Object.keys(value).forEach((key) => {
          if (/video|play|stream|qr/i.test(key)) return
          if (!depth && !/img|image|pic|cover|photo|thumb|main/i.test(key)) return
          shelfPictures(value[key], found, depth + 1)
        })
        return found
      }
      const shelfSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const shelfVisible = (node) => !!(node && node.getClientRects && node.getClientRects().length)
      const shelfRowById = (id, productId) => {
        const items = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        const ids = new Set([id, productId].filter(Boolean))
        return items.find((item) => ids.has(idOf(item))) || null
      }
      const shelfReveal = async (item) => {
        const ready = shelfRowById(item.id, item.productId)
        if (ready) return ready
        const scroller = scrollerOf()
        if (!scroller || item.at < 0) return null
        const rows = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        const stride = rows.length >= 2 ? Math.max(1, rows[1].offsetTop - rows[0].offsetTop) : 216
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
        scroller.scrollTop = Math.min(max, Math.max(0, item.at * stride - 24))
        const start = Date.now()
        while (Date.now() - start < 700) {
          const row = shelfRowById(item.id, item.productId)
          if (row) return row
          await shelfSleep(40)
        }
        return shelfRowById(item.id, item.productId)
      }
      const shelfCover = (row) => {
        const imgs = [...row.querySelectorAll("img")].filter((img) => {
          const rect = img.getBoundingClientRect()
          return rect.width >= 32 && rect.height >= 32 && shelfVisible(img)
        })
        imgs.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        return imgs[0] || null
      }
      const shelfPreviewNodes = () => [...document.querySelectorAll("[class*='image-preview'], [class*='ImagePreview']")].filter((node) => {
        if (!shelfVisible(node)) return false
        const rect = node.getBoundingClientRect()
        return rect.width > 240 && rect.height > 240
      })
      const shelfPreviewRoots = () => shelfPreviewNodes().filter((node) => {
        const parent = node.parentElement
        return !parent || !parent.closest("[class*='image-preview'], [class*='ImagePreview']")
      })
      const shelfLayers = () => {
        const roots = shelfPreviewRoots()
        if (roots.length) return roots
        return [...document.querySelectorAll(".auxo-image-preview-wrap, .auxo-image-preview")].filter(shelfVisible)
      }
      const shelfPopupRoots = () => [...document.querySelectorAll(".auxo-image-preview-root, .ant-image-preview-root, [class*='image-preview-root']")]
      const shelfPressEscape = () => {
        const event = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true })
        document.dispatchEvent(event)
        window.dispatchEvent(event)
      }
      const shelfClickClose = (layer) => {
        if (!layer) return false
        const close = layer.querySelector(".auxo-image-preview-operations-operation-close, .ant-image-preview-operations-operation-close, .auxo-image-preview-close, [class*='operation-close'], [class*='preview-close'], [class*='modal-close'], [class*='drawer-close'], [aria-label='关闭'], [aria-label='Close'], [aria-label='close'], .anticon-close")
        const button = close ? (close.closest("button, li, [class*='operation'], [class*='close']") || close) : null
        if (!button) return false
        button.click()
        return true
      }
      const shelfDismissPopups = async () => {
        for (let pass = 0; pass < 40; pass += 1) {
          const roots = shelfPopupRoots().filter(shelfVisible)
          if (!roots.length) break
          const layer = roots[roots.length - 1]
          if (!shelfClickClose(layer)) {
            const mask = [...document.querySelectorAll(".auxo-image-preview-mask, .ant-image-preview-mask, [class*='preview-mask']")].filter(shelfVisible).pop()
            if (mask) mask.click()
          }
          shelfPressEscape()
          await shelfSleep(80)
          if (shelfPopupRoots().filter(shelfVisible).length >= roots.length) {
            const root = layer.closest(".auxo-image-preview-root, .ant-image-preview-root") || layer
            root.remove()
          }
        }
        document.querySelectorAll(".auxo-image-preview-root, .ant-image-preview-root, .auxo-image-preview-wrap, .ant-image-preview-wrap, .auxo-image-preview-mask, .ant-image-preview-mask, [class*='image-preview-operations']").forEach((node) => node.remove())
        document.body.classList.remove("auxo-scrolling-effect", "ant-scrolling-effect")
        if (document.body.style.overflow === "hidden") document.body.style.overflow = ""
      }
      const shelfDismissNew = async (prior) => {
        const fresh = () => [...document.querySelectorAll(".auxo-modal-root, .auxo-modal-wrap, .auxo-drawer, [role='dialog']")].filter((node) => {
          if (!shelfVisible(node) || prior.has(node)) return false
          if (node.querySelector(".rpa_lc__live-goods__goods-item")) return false
          return true
        })
        for (let pass = 0; pass < 20 && fresh().length; pass += 1) {
          const nodes = fresh()
          const layer = nodes[nodes.length - 1]
          shelfClickClose(layer)
          shelfPressEscape()
          await shelfSleep(80)
          if (layer.isConnected && shelfVisible(layer) && !prior.has(layer)) layer.remove()
        }
      }
      const shelfBigSrc = (layer) => {
        const imgs = [...layer.querySelectorAll("img")].filter((img) => {
          const rect = img.getBoundingClientRect()
          return rect.width >= 80 && rect.height >= 80 && shelfVisible(img)
        })
        imgs.sort((a, b) => {
          const ar = a.getBoundingClientRect()
          const br = b.getBoundingClientRect()
          return (br.width * br.height) - (ar.width * ar.height)
        })
        return imgs[0] ? shelfImage(imgs[0].currentSrc || imgs[0].src) : ""
      }
      const shelfCloseLayer = async () => {
        await shelfDismissPopups()
      }
      const shelfGallery = async (row) => {
        const cover = shelfCover(row)
        if (!cover) return []
        const before = new Set(shelfLayers())
        const link = cover.closest("a")
        if (link) link.addEventListener("click", (event) => event.preventDefault(), { capture: true, once: true })
        const stay = location.href
        cover.click()
        if (location.href !== stay) {
          history.back()
          await shelfSleep(300)
          return []
        }
        let layer = null
        const opened = Date.now()
        while (Date.now() - opened < 1800) {
          layer = shelfLayers().find((node) => !before.has(node)) || null
          if (layer) break
          await shelfSleep(80)
        }
        if (!layer) return []
        const thumbs = [...layer.querySelectorAll("img")].filter((img) => {
          const rect = img.getBoundingClientRect()
          return rect.width >= 36 && rect.width <= 140 && rect.height >= 36 && rect.height <= 140 && shelfVisible(img)
        })
        thumbs.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left || a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        const strip = []
        for (const img of thumbs) {
          const src = shelfImage(img.currentSrc || img.src)
          if (src && strip.indexOf(src) < 0) strip.push(src)
          if (strip.length >= 12) break
        }
        if (strip.length >= 2) {
          await shelfCloseLayer()
          return strip
        }
        const gathered = []
        for (let n = 0; n < 12; n += 1) {
          const src = shelfBigSrc(layer)
          if (!src || gathered.indexOf(src) >= 0) break
          gathered.push(src)
          const next = layer.querySelector(".auxo-image-preview-switch-right, [class*='switch-right']")
          const turned = next && (String(next.className).includes("disabled") || next.getAttribute("aria-disabled") === "true")
          const progress = String(layer.innerText || "").match(/(\d+)\s*\/\s*(\d+)/)
          if (!next || turned || (progress && Number(progress[1]) >= Number(progress[2]))) break
          next.click()
          const spin = Date.now()
          while (Date.now() - spin < 500) {
            await shelfSleep(60)
            const now = shelfBigSrc(layer)
            if (now && now !== src) break
          }
        }
        await shelfCloseLayer()
        return gathered
      }
      const importGoods = async () => {
        const list = catalog()
        const rows = []
        list.forEach((entry, at) => {
          const name = String(entry.title || entry.elastic_title || entry.name || "").replace(/\s+/g, " ").trim()
          const id = String(entry.promotion_id || entry.product_id || "").replace(/\D/g, "")
          if (!id || id.length < 8) return
          const qtyRaw = entry.stock_info && entry.stock_info.stock_num
          const qty = qtyRaw == null || qtyRaw === "" ? "" : String(qtyRaw).replace(/\D/g, "").slice(0, 7)
          const index = entry.index == null || entry.index === "" ? "" : String(entry.index).replace(/\D/g, "").slice(0, 4)
          rows.push({
            name: (name || `商品${index || at + 1}`).slice(0, 80),
            id,
            productId: String(entry.product_id || "").replace(/\D/g, ""),
            qty,
            index,
            at,
            stored: shelfPictures(entry),
          })
        })
        if (!rows.length) return { ok: false, reached: true, reason: "missing", action: "import", goods: [] }
        const ranked = rows.every((item) => item.index) ? rows.slice().sort((a, b) => Number(a.index) - Number(b.index) || a.at - b.at) : rows
        const known = new Set((Array.isArray(command.known) ? command.known : []).map((id) => String(id || "").replace(/\D/g, "")).filter((id) => id.length >= 8))
        const kept = (item) => known.has(item.id) || (item.productId && known.has(item.productId))
        const fresh = ranked.filter((item) => !kept(item))
        const pictures = new Map()
        if (fresh.length) {
          const scroller = scrollerOf()
          const home = scroller ? scroller.scrollTop : 0
          const homeUrl = location.href
          const priorOverlays = new Set(document.querySelectorAll(".auxo-modal-root, .auxo-modal-wrap, .auxo-drawer, [role='dialog']"))
          const opened = []
          const nativeOpen = window.open
          window.open = function (...args) {
            const child = nativeOpen.apply(this, args)
            if (child) opened.push(child)
            return child
          }
          for (const item of fresh) {
            let images = []
            try {
              const row = await shelfReveal(item)
              images = row ? await shelfGallery(row) : []
            } catch { images = [] }
            if (!images.length) images = item.stored.slice(0, 12)
            if (!images.length) {
              const row = shelfRowById(item.id, item.productId)
              const cover = row ? shelfCover(row) : null
              const src = cover ? shelfImage(cover.currentSrc || cover.src) : ""
              if (src) images = [src]
            }
            pictures.set(item, images)
          }
          window.open = nativeOpen
          opened.forEach((child) => {
            try { child.close() } catch { /* 这个预览窗口已经关了 */ }
          })
          if (location.href !== homeUrl) history.back()
          if (scroller) scroller.scrollTop = home
          await shelfDismissPopups()
          await shelfDismissNew(priorOverlays)
        }
        const goods = ranked.map((item) => ({
          name: item.name,
          id: item.id,
          productId: item.productId,
          qty: item.qty,
          index: item.index,
          images: pictures.get(item) || [],
        }))
        return { ok: true, reached: true, acted: true, action: "import", goods }
      }
      if (command.action === "import") return importGoods()
      if (command.action === "grab") return grab()
      if (command.action === "interact") return interact()
      if (command.action === "explain" && command.start && !command.half) return { ok: true, reached: true, skipped: true, action: "explain" }
      if (command.action === "stock") return stock()
      if (command.action === "sort") return sort()
      if (command.action === "read") return readStock()
      return act()
}
