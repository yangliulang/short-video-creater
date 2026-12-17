function pageHref(name, query) {
  const pages = {
    home: "home.html",
    login: "login.html",
    archive: "archive.html",
    settings: "settings.html",
    help: "help.html",
    about: "about.html",
    tasks: "tasks.html",
    logs: "logs.html",
    bills: "bills.html",
    watch: "watch.html",
    posters: "posters.html",
    listing: "listing.html",
    analysis: "index.html",
    script: "script.html",
    long: "long.html",
    free: "free.html",
    live: "live.html",
    shop: "shop.html",
    capture: "capture.html",
  }
  const file = pages[name]
  if (!query) return file
  const parts = []
  for (const key of Object.keys(query)) {
    const value = query[key]
    if (value == null || value === "") continue
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
  }
  return parts.length ? `${file}?${parts.join("&")}` : file
}
