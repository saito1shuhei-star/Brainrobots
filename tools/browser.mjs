import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

export async function launch() {
  const executablePath = [
    process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(p => p && existsSync(p))
  if (!executablePath) throw new Error('BROWSER_PATH に Chromium 系ブラウザの実行パスを指定してください。')
  return chromium.launch({ executablePath, headless:true, args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'] })
}
