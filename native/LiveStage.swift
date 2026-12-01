import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    let projectDir = Bundle.main.bundleURL.deletingLastPathComponent()
    var window: NSWindow!
    var web: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSWindow.allowsAutomaticWindowTabbing = false

        let html = projectDir.appendingPathComponent("index.html")
        guard FileManager.default.fileExists(atPath: html.path) else {
            let alert = NSAlert()
            alert.messageText = "找不到画面"
            alert.informativeText = html.path
            alert.runModal()
            NSApp.terminate(nil)
            return
        }

        let size = fittedSize()
        window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "直播画面"
        window.tabbingMode = .disallowed
        window.titlebarSeparatorStyle = .none
        window.isRestorable = false
        window.backgroundColor = .black
        window.contentAspectRatio = NSSize(width: 2160, height: 1920)
        window.minSize = NSSize(width: 540, height: 480)
        window.setContentSize(size)

        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        let web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.allowsMagnification = false
        web.underPageBackgroundColor = .black
        web.autoresizingMask = [.width, .height]
        self.web = web
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        web.loadFileURL(html, allowingReadAccessTo: FileManager.default.homeDirectoryForCurrentUser)

        guard ProcessInfo.processInfo.environment["LIVE_DEBUG"] == "1" else { return }
        Timer.scheduledTimer(withTimeInterval: 2.5, repeats: false) { [weak self] _ in
            self?.web.evaluateJavaScript(
                "(() => { const v = document.getElementById('film'); const title = document.querySelector('#card .title'); return JSON.stringify({paused:v.paused,t:v.currentTime,rs:v.readyState,err:v.error&&v.error.code,title:title&&title.textContent}); })()"
            ) { result, error in
                fputs("MEDIA \(String(describing: result)) \(error?.localizedDescription ?? "")\n", stderr)
                fflush(stderr)
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fputs("LOAD \(error.localizedDescription)\n", stderr)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fputs("LOAD \(error.localizedDescription)\n", stderr)
    }

    private func fittedSize() -> NSSize {
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1080, height: 1920)
        let maxW = visible.width * 0.86
        let maxH = visible.height * 0.9
        var height = maxH
        var width = height * 2160 / 1920
        if width > maxW {
            width = maxW
            height = width * 1920 / 2160
        }
        return NSSize(width: floor(width), height: floor(height))
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
let mainMenu = NSMenu()
let appItem = NSMenuItem()
mainMenu.addItem(appItem)
let appMenu = NSMenu(title: "直播画面")
appMenu.addItem(withTitle: "关闭直播画面", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
appItem.submenu = appMenu
app.mainMenu = mainMenu
app.run()
