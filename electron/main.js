const { app, BrowserWindow, shell } = require("electron")
const path = require("path")
const { spawn } = require("child_process")
const http = require("http")

const isDev = !app.isPackaged

let mainWindow
let nextServer

function waitForServer(port, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout
    function check() {
      const req = http.get(`http://127.0.0.1:${port}`, (res) => {
        res.destroy()
        resolve()
      })
      req.on("error", () => {
        if (Date.now() > deadline) return reject(new Error("Timed out waiting for Next.js"))
        setTimeout(check, 500)
      })
      req.end()
    }
    check()
  })
}

async function startNextServer() {
  if (isDev) return // dev server launched separately by `electron:dev` script

  const userData = app.getPath("userData")
  const dbPath = path.join(userData, "alatar.db")

  // In packaged build, standalone server lives in resources/app/.next/standalone/server.js
  const serverScript = path.join(process.resourcesPath, "app", ".next", "standalone", "server.js")

  nextServer = spawn(process.execPath, [serverScript], {
    env: {
      ...process.env,
      PORT: "3000",
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      DATABASE_URL: `file:${dbPath}`,
    },
    stdio: "inherit",
  })

  nextServer.on("error", (err) => console.error("Next.js server error:", err))
  await waitForServer(3000)
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    title: "Alatar",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  mainWindow.loadURL("http://127.0.0.1:3000")

  // Open external links in the system browser, not inside the app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: "deny" }
  })

  mainWindow.on("closed", () => {
    mainWindow = null
  })
}

app.whenReady().then(async () => {
  try {
    await startNextServer()
    createWindow()
  } catch (err) {
    console.error("Failed to start server:", err)
    app.quit()
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on("window-all-closed", () => {
  if (nextServer) {
    nextServer.kill()
    nextServer = null
  }
  if (process.platform !== "darwin") app.quit()
})
