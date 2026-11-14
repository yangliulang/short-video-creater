const fs = require("fs")
const path = require("path")
const { resolveJob } = require("./files")

function versionsFile(dir) {
  return path.join(dir, "prompt-versions.json")
}

function present(item) {
  const kind = item && item.kind === "original" ? "original" : "optimized"
  const styleLabel = String(item && item.styleLabel || "").trim()
  return {
    id: String(item && item.id || ""),
    at: String(item && item.at || ""),
    kind,
    styleId: String(item && item.styleId || ""),
    styleLabel,
    title: String(item && item.title || (kind === "original" ? "原稿" : (styleLabel || "优化"))),
    prompt: String(item && item.prompt || ""),
  }
}

function readPromptVersions(id) {
  const dir = resolveJob(id)
  if (!dir) return { current: "", versions: [] }
  try {
    const data = JSON.parse(fs.readFileSync(versionsFile(dir), "utf8"))
    const versions = (Array.isArray(data.versions) ? data.versions : [])
      .map(present)
      .filter((item) => item.id && item.prompt)
      .slice(-20)
    const current = versions.some((item) => item.id === data.current)
      ? String(data.current)
      : (versions.length ? versions[versions.length - 1].id : "")
    return { current, versions }
  } catch {
    return { current: "", versions: [] }
  }
}

function writeVersions(dir, record) {
  const versions = record.versions.slice(-20)
  const current = versions.some((item) => item.id === record.current)
    ? record.current
    : (versions.length ? versions[versions.length - 1].id : "")
  fs.writeFileSync(versionsFile(dir), JSON.stringify({ current, versions }, null, 2))
  return { current, versions }
}

function rememberPromptVersion(id, input) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const prompt = String(input && input.prompt || "").trim()
  if (!prompt) throw new Error("提示词是空的。")
  const record = readPromptVersions(id)
  const kind = input && input.kind === "original" ? "original" : "optimized"
  const styleId = String(input && input.styleId || "").trim().slice(0, 24)
  const styleLabel = String(input && input.styleLabel || "").trim().slice(0, 16)
  const same = record.versions.find((item) => item.kind === kind && item.prompt === prompt && (item.styleId || "") === styleId)
  if (same) {
    record.current = same.id
    return writeVersions(dir, record)
  }
  const count = record.versions.filter((item) => item.kind === kind).length + 1
  const prior = styleId ? record.versions.filter((item) => item.kind === "optimized" && item.styleId === styleId).length : 0
  const title = kind === "original"
    ? "原稿"
    : (styleLabel ? (prior ? `${styleLabel} ${prior + 1}` : styleLabel) : `优化 ${count}`)
  record.versions.push({
    id: `prompt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    kind,
    styleId,
    styleLabel,
    title,
    prompt,
  })
  record.current = record.versions[record.versions.length - 1].id
  return writeVersions(dir, record)
}

function usePromptVersion(id, versionId) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const record = readPromptVersions(id)
  if (!record.versions.some((item) => item.id === String(versionId || ""))) {
    throw new Error("找不到这一版提示词。")
  }
  record.current = String(versionId)
  return writeVersions(dir, record)
}

function keepPromptVersion(id, versionId, prompt) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const text = String(prompt || "").trim()
  if (!text) throw new Error("提示词是空的。")
  const record = readPromptVersions(id)
  const item = record.versions.find((entry) => entry.id === String(versionId || ""))
  if (!item) throw new Error("找不到这一版提示词。")
  item.prompt = text
  record.current = item.id
  return writeVersions(dir, record)
}

function forgetPromptVersion(id, versionId) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const record = readPromptVersions(id)
  const index = record.versions.findIndex((item) => item.id === String(versionId || ""))
  if (index < 0) throw new Error("找不到这一版提示词。")
  if (record.versions[index].kind === "original") throw new Error("原稿留着。")
  const removed = record.versions.splice(index, 1)[0]
  if (record.current === removed.id) {
    record.current = record.versions.length ? record.versions[record.versions.length - 1].id : ""
  }
  return writeVersions(dir, record)
}

module.exports = { readPromptVersions, rememberPromptVersion, usePromptVersion, keepPromptVersion, forgetPromptVersion }
