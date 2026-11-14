try {
  const theme = localStorage.getItem("pianxi-theme") === "day" ? "day" : "night"
  if (theme === "day") document.documentElement.dataset.theme = "day"
  if (window.pianxi && window.pianxi.setAppTheme) window.pianxi.setAppTheme(theme)
} catch (error) {
  /* 读不到时保持暗色 */
}
