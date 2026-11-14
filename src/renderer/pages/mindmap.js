const palette = ["#e85d4c", "#ee8f3a", "#2f9d8a", "#3aa0c8", "#4c7fe0", "#8d64d4"]

function clean(text) {
  return String(text || "").replace(/`/g, "").replace(/\s+/g, " ").trim()
}
function noteFrom(raw) {
  const source = String(raw || "").trim()
  const match = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(source)
  if (match) return { kind: "note", text: "", image: match[2].trim(), children: [] }
  return { kind: "note", text: clean(source), image: "", children: [] }
}

function parseMarkdown(markdown) {
  const root = { kind: "heading", level: 1, text: "分析", children: [] }
  let current = root
  let buffer = []
  const flush = () => {
    const text = clean(buffer.join(" "))
    buffer = []
    if (!text) return
    current.children.push({ kind: "note", text, image: "", children: [] })
  }
  for (const raw of String(markdown || "").replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^(#{1,3})\s+(.+)$/.exec(raw)
    if (heading) {
      flush()
      const level = heading[1].length
      const node = { kind: "heading", level, text: clean(heading[2]), children: [] }
      if (level === 1) {
        root.text = node.text
        current = root
      } else if (level === 2) {
        root.children.push(node)
        current = node
      } else {
        const parent = current.level === 2 ? current : root
        parent.children.push(node)
        current = node
      }
      continue
    }
    const item = /^[-*]\s+(.+)$/.exec(raw)
    if (item) {
      flush()
      current.children.push(noteFrom(item[1]))
      continue
    }
    if (/^!\[/.test(raw.trim())) {
      flush()
      current.children.push(noteFrom(raw))
      continue
    }
    if (!raw.trim()) {
      flush()
      continue
    }
    buffer.push(raw.trim())
  }
  flush()
  return root
}

function paint(node, color) {
  node.color = color
  node.children.forEach((child) => paint(child, color))
}

function layout(node, side) {
  const gap = 22
  const reach = 78
  const stack = (items) => {
    const total = items.reduce((sum, item) => sum + item.subtreeH, 0) + gap * Math.max(0, items.length - 1)
    let y = -total / 2
    for (const item of items) {
      item.relY = y + item.subtreeH / 2
      y += item.subtreeH + gap
    }
    return items.length ? total : 0
  }
  if (!side) {
    const half = Math.ceil(node.children.length / 2)
    node.children.forEach((child, index) => {
      child.side = index < half ? 1 : -1
      layout(child, child.side)
    })
    const right = node.children.filter((child) => child.side > 0)
    const left = node.children.filter((child) => child.side < 0)
    const rightH = stack(right)
    const leftH = stack(left)
    node.subtreeH = Math.max(node.h + 8, rightH, leftH, 1)
  } else {
    node.children.forEach((child) => {
      child.side = side
      layout(child, side)
    })
    const total = stack(node.children)
    node.subtreeH = Math.max(node.h + 8, total, 1)
  }
  for (const item of node.children) {
    item.relX = item.side * (node.w / 2 + reach + item.w / 2)
  }
}

function place(node, x, y, nodes) {
  node.x = x
  node.y = y
  nodes.push(node)
  for (const child of node.children) place(child, x + child.relX, y + child.relY, nodes)
}

function fillNode(el, node) {
  el.replaceChildren()
  if (node.image) {
    const image = document.createElement("img")
    image.src = node.image
    image.alt = node.text || ""
    el.append(image)
  }
  if (node.text) el.append(document.createTextNode(node.text))
}
function renderMindmap(container, markdown) {
  const root = parseMarkdown(markdown)
  root.children.forEach((child, index) => paint(child, palette[index % palette.length]))
  root.color = "#1c1915"
  container.replaceChildren()
  container.classList.add("mindmap")
  const ruler = document.createElement("div")
  ruler.className = "mindmap-ruler"
  container.append(ruler)
  const nodes = []
  const walk = (node) => {
    const el = document.createElement("div")
    el.className = node.level === 1 ? "map-node root" : node.kind === "heading" ? "map-node branch" : "map-node note"
    if (node.level !== 1) el.style.setProperty("--branch", node.color)
    fillNode(el, node)
    ruler.append(el)
    node.w = Math.ceil(el.getBoundingClientRect().width)
    node.h = Math.ceil(el.getBoundingClientRect().height)
    nodes.push(node)
    node.children.forEach(walk)
  }
  walk(root)
  layout(root)
  const placed = []
  place(root, 0, 0, placed)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of placed) {
    minX = Math.min(minX, node.x - node.w / 2)
    minY = Math.min(minY, node.y - node.h / 2)
    maxX = Math.max(maxX, node.x + node.w / 2)
    maxY = Math.max(maxY, node.y + node.h / 2)
  }
  const pad = 36
  const width = Math.max(1, maxX - minX + pad * 2)
  const height = Math.max(1, maxY - minY + pad * 2)
  const shiftX = pad - minX
  const shiftY = pad - minY
  ruler.remove()
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("class", "mindmap-edges")
  svg.setAttribute("width", String(width))
  svg.setAttribute("height", String(height))
  const layer = document.createElement("div")
  layer.className = "mindmap-nodes"
  layer.style.width = `${width}px`
  layer.style.height = `${height}px`
  for (const node of placed) {
    for (const child of node.children) {
      const fromX = node.x + shiftX + child.side * node.w / 2
      const fromY = node.y + shiftY
      const toX = child.x + shiftX - child.side * child.w / 2
      const toY = child.y + shiftY
      const bend = (fromX + toX) / 2
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
      path.setAttribute("d", `M ${fromX} ${fromY} C ${bend} ${fromY}, ${bend} ${toY}, ${toX} ${toY}`)
      path.setAttribute("stroke", child.color || "#8d64d4")
      svg.append(path)
    }
    const el = document.createElement("div")
    el.className = node.level === 1 ? "map-node root" : node.kind === "heading" ? "map-node branch" : "map-node note"
    if (node.level !== 1) el.style.setProperty("--branch", node.color)
    el.style.left = `${node.x + shiftX - node.w / 2}px`
    el.style.top = `${node.y + shiftY - node.h / 2}px`
    fillNode(el, node)
    layer.append(el)
  }
  const board = document.createElement("div")
  board.className = "mindmap-board"
  board.style.width = `${width}px`
  board.style.height = `${height}px`
  board.append(svg, layer)
  container.append(board)
  return { width, height, board }
}

function fitMindmap(viewport) {
  const board = viewport.querySelector(".mindmap-board")
  if (!board) return null
  const bounds = viewport.getBoundingClientRect()
  const scale = Math.min((bounds.width - 24) / board.offsetWidth, (bounds.height - 24) / board.offsetHeight, 1)
  const x = (bounds.width - board.offsetWidth * scale) / 2
  const y = (bounds.height - board.offsetHeight * scale) / 2
  board.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
  return { x, y, scale }
}
