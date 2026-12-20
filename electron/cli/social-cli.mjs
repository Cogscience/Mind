#!/usr/bin/env node
/**
 * Mind Social CLI (WeChat / QQ)
 * Safely bridges Mind Agent with local WeChat (Weixin.exe / WeChat.exe) and QQ (QQ.exe):
 * - Review-first draft queue (draft-create / draft-list / draft-send / draft-delete)
 * - Direct prepare (pastes into chat box without sending) & confirmed send (--confirm)
 * - Supports both Chinese/Unicode text messages and local file attachments (Clipboard FileDropList)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = true
      }
    } else {
      positional.push(a)
    }
  }
  return { command: positional[0] || 'help', args: positional.slice(1), flags }
}

function getDraftsFilePath() {
  const base = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Mind')
  fs.mkdirSync(base, { recursive: true })
  return path.join(base, 'social-drafts.json')
}

function loadDrafts() {
  const file = getDraftsFilePath()
  if (!fs.existsSync(file)) return []
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function saveDrafts(drafts) {
  fs.writeFileSync(getDraftsFilePath(), JSON.stringify(drafts, null, 2), 'utf8')
}

function runPowerShellSTA(script) {
  const full = `$ProgressPreference = 'SilentlyContinue'\n${script}`
  const encoded = Buffer.from(full, 'utf16le').toString('base64')
  return execFileSync(
    'powershell.exe',
    ['-STA', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { encoding: 'utf8', windowsHide: true, timeout: 25000, stdio: ['ignore', 'pipe', 'ignore'] },
  )
}

function detectProcessInfo(processNames) {
  if (process.platform !== 'win32') return { running: false, exePath: '' }
  try {
    const list = processNames.map((n) => `'${n}'`).join(',')
    const out = runPowerShellSTA(
      `$p = Get-Process -Name ${list} -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1; if ($p) { Write-Output $p.Path }`,
    ).trim()
    return { running: Boolean(out), exePath: out }
  } catch {
    return { running: false, exePath: '' }
  }
}

function detectWeChat(override) {
  const proc = detectProcessInfo(['Weixin', 'WeChat'])
  const candidates = [
    override || '',
    process.env.MIND_WECHAT_EXE || '',
    proc.exePath,
    'E:\\software\\微信\\Weixin\\Weixin.exe',
    'C:\\Program Files\\Tencent\\Weixin\\Weixin.exe',
    'C:\\Program Files\\Tencent\\WeChat\\WeChat.exe',
    'C:\\Program Files (x86)\\Tencent\\WeChat\\WeChat.exe',
    'D:\\Program Files\\Tencent\\WeChat\\WeChat.exe',
  ].filter(Boolean)
  const exePath = candidates.find((p) => fs.existsSync(p)) || ''
  return { app: 'wechat', label: '微信', exePath, running: proc.running }
}

function detectQQ(override) {
  const proc = detectProcessInfo(['QQ'])
  const candidates = [
    override || '',
    process.env.MIND_QQ_EXE || '',
    proc.exePath,
    'E:\\software\\QQ\\QQ.exe',
    'C:\\Program Files\\Tencent\\QQNT\\QQ.exe',
    'C:\\Program Files (x86)\\Tencent\\QQ\\Bin\\QQ.exe',
  ].filter(Boolean)
  const exePath = candidates.find((p) => fs.existsSync(p)) || ''
  return { app: 'qq', label: 'QQ', exePath, running: proc.running }
}

function normalizeApp(raw) {
  const v = String(raw || 'wechat').trim().toLowerCase()
  if (v === 'qq') return 'qq'
  return 'wechat'
}

function escapePsSingle(str) {
  return String(str || '').replace(/'/g, "''")
}

function resolveMessageText(flags) {
  if (typeof flags['text-file'] === 'string' && flags['text-file'].trim()) {
    const p = path.resolve(flags['text-file'].trim())
    if (!fs.existsSync(p)) {
      throw new Error(`找不到消息正文文件：${p}`)
    }
    return fs.readFileSync(p, 'utf8')
  }
  if (typeof flags.text === 'string') {
    // 兼容命令行传入的字面 \n 换行
    return flags.text.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n')
  }
  return ''
}

function automateChat({ appInfo, contact, text, filePath, confirmSend }) {
  if (!appInfo.exePath || !fs.existsSync(appInfo.exePath)) {
    throw new Error(`未检测到 ${appInfo.label} 客户端程序，请先在 Mind 插件设置中配置 ${appInfo.label} 路径。`)
  }
  if (filePath && !fs.existsSync(filePath)) {
    throw new Error(`找不到要发送的本地文件：${filePath}`)
  }

  // 用 UTF-8 临时文件把联系人与正文安全传给 PowerShell，彻底杜绝中文乱码、换行与引号转义问题
  const stamp = `${process.pid}-${Date.now()}`
  const contactFile = contact ? path.join(os.tmpdir(), `mind-social-contact-${stamp}.txt`) : ''
  const textFile = text ? path.join(os.tmpdir(), `mind-social-text-${stamp}.txt`) : ''
  if (contactFile) fs.writeFileSync(contactFile, contact, 'utf8')
  if (textFile) fs.writeFileSync(textFile, text.replace(/\r?\n/g, '\r\n'), 'utf8')

  const exeEsc = escapePsSingle(appInfo.exePath)
  const procNames = appInfo.app === 'qq' ? "'QQ'" : "'Weixin','WeChat'"
  const contactFileEsc = escapePsSingle(contactFile)
  const textFileEsc = escapePsSingle(textFile)
  const fileEsc = escapePsSingle(filePath ? path.resolve(filePath) : '')
  const doConfirm = confirmSend ? '$true' : '$false'

  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MindWin32Input {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  public const uint KEYEVENTF_KEYUP = 0x0002;
  public const byte VK_CONTROL = 0x11;
  public const byte VK_RETURN = 0x0D;
  public const byte VK_A = 0x41;
  public const byte VK_F = 0x46;
  public const byte VK_V = 0x56;

  public static void FocusWindow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    ShowWindow(hWnd, 9); // SW_RESTORE
    SetForegroundWindow(hWnd);
  }
  public static void MinimizeWindow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    ShowWindow(hWnd, 6); // SW_MINIMIZE
  }
  public static void PressCtrlKey(byte vk) {
    keybd_event(VK_CONTROL, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(25);
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(30);
    keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    System.Threading.Thread.Sleep(25);
    keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
  }
  public static void PressEnter() {
    keybd_event(VK_RETURN, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(30);
    keybd_event(VK_RETURN, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
  }
}
"@

$exe = '${exeEsc}'
$contactFile = '${contactFileEsc}'
$textFile = '${textFileEsc}'
$filePath = '${fileEsc}'
$confirmSend = ${doConfirm}

# 记录发送前用户正在操作的窗口，发完后立刻还给用户
$prevHwnd = [MindWin32Input]::GetForegroundWindow()

# 1. 快速定位或唤醒微信 / QQ 主窗口
$targetProc = Get-Process -Name ${procNames} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$wasHiddenOrMinimized = $true
if ($targetProc) {
  $wasHiddenOrMinimized = [MindWin32Input]::IsIconic($targetProc.MainWindowHandle)
  [MindWin32Input]::FocusWindow($targetProc.MainWindowHandle)
  Start-Sleep -Milliseconds 180
} else {
  Start-Process -FilePath $exe
  Start-Sleep -Milliseconds 750
  $targetProc = Get-Process -Name ${procNames} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($targetProc) {
    [MindWin32Input]::FocusWindow($targetProc.MainWindowHandle)
    Start-Sleep -Milliseconds 220
  }
}

$targetHwnd = if ($targetProc) { $targetProc.MainWindowHandle } else { [IntPtr]::Zero }

if ($contactFile -ne '' -and (Test-Path $contactFile)) {
  $contact = [System.IO.File]::ReadAllText($contactFile, [System.Text.Encoding]::UTF8).Trim()
  if ($contact -ne '') {
    # 2. 强制保焦点：Ctrl+F 搜索联系人 -> 粘贴 -> 回车打开聊天框
    if ($targetHwnd -ne [IntPtr]::Zero) { [MindWin32Input]::FocusWindow($targetHwnd) }
    [System.Windows.Forms.Clipboard]::SetText($contact)
    Start-Sleep -Milliseconds 80
    [MindWin32Input]::PressCtrlKey([MindWin32Input]::VK_F)
    Start-Sleep -Milliseconds 220
    [MindWin32Input]::PressCtrlKey([MindWin32Input]::VK_A)
    Start-Sleep -Milliseconds 60
    [MindWin32Input]::PressCtrlKey([MindWin32Input]::VK_V)
    Start-Sleep -Milliseconds 550
    [MindWin32Input]::PressEnter()
    Start-Sleep -Milliseconds 320
  }
}

if ($filePath -ne '' -and (Test-Path $filePath)) {
  if ($targetHwnd -ne [IntPtr]::Zero) { [MindWin32Input]::FocusWindow($targetHwnd) }
  $col = New-Object System.Collections.Specialized.StringCollection
  [void]$col.Add($filePath)
  [System.Windows.Forms.Clipboard]::SetFileDropList($col)
  Start-Sleep -Milliseconds 100
  [MindWin32Input]::PressCtrlKey([MindWin32Input]::VK_V)
  Start-Sleep -Milliseconds 300
  if ($confirmSend) {
    [MindWin32Input]::PressEnter()
    Start-Sleep -Milliseconds 220
  }
}

if ($textFile -ne '' -and (Test-Path $textFile)) {
  $msgText = [System.IO.File]::ReadAllText($textFile, [System.Text.Encoding]::UTF8)
  if ($msgText -ne '') {
    if ($targetHwnd -ne [IntPtr]::Zero) { [MindWin32Input]::FocusWindow($targetHwnd) }
    [System.Windows.Forms.Clipboard]::SetText($msgText)
    Start-Sleep -Milliseconds 100
    [MindWin32Input]::PressCtrlKey([MindWin32Input]::VK_V)
    Start-Sleep -Milliseconds 220
    if ($confirmSend) {
      [MindWin32Input]::PressEnter()
      Start-Sleep -Milliseconds 150
    }
  }
}

# 4. 正式发送完毕后，自动将微信/QQ 退回后台并恢复用户原本的窗口焦点，不打扰当前工作
if ($confirmSend -and $prevHwnd -ne [IntPtr]::Zero -and $prevHwnd -ne $targetHwnd) {
  if ($wasHiddenOrMinimized -and $targetHwnd -ne [IntPtr]::Zero) {
    [MindWin32Input]::MinimizeWindow($targetHwnd)
  }
  [MindWin32Input]::SetForegroundWindow($prevHwnd)
}

Write-Output 'OK'
`
  try {
    runPowerShellSTA(ps)
  } finally {
    if (contactFile) {
      try {
        fs.rmSync(contactFile, { force: true })
      } catch {
        // ignore
      }
    }
    if (textFile) {
      try {
        fs.rmSync(textFile, { force: true })
      } catch {
        // ignore
      }
    }
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function printHelp() {
  console.log(`Mind Social CLI — 微信与 QQ 联动工具（支持审核草稿、发消息、发文件）

用法：
  social-cli <command> [options]

命令：
  status                                    查看本机微信 / QQ 客户端路径、运行状态与待审核草稿数
  open --app wechat|qq [--to <联系人>]      唤醒微信或 QQ 窗口（可选直接定位到联系人会话）

  【审核草稿工作流（推荐：先审后发）】
  draft-create --app wechat|qq --to <联系人> [--text <正文>] [--file <文件路径>]
                                            创建待审核草稿（不触碰微信/QQ，先展示给用户审核）
  draft-list                                列出所有待审核草稿
  draft-send <draftId> [--confirm]          执行草稿：不加 --confirm 仅粘贴进输入框待核对；加 --confirm 正式发送
  draft-delete <draftId>                    删除/取消草稿

  【直接操作】
  prepare --app wechat|qq --to <联系人> [--text <正文>] [--file <文件路径>]
                                            打开会话并将内容/文件粘贴到输入框（不按回车，由用户人工确认发送）
  send --app wechat|qq --to <联系人> [--text <正文>] [--file <文件路径>] --confirm
                                            经用户明确确认后正式发送消息或文件（必须显式传 --confirm）

全局选项：
  --wechat-exe <路径>                       自定义微信程序路径
  --qq-exe <路径>                           自定义 QQ 程序路径
  --json                                    以 JSON 格式输出结果`)
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2))
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp()
    return
  }

  const asJson = Boolean(flags.json)
  const wechat = detectWeChat(typeof flags['wechat-exe'] === 'string' ? flags['wechat-exe'] : '')
  const qq = detectQQ(typeof flags['qq-exe'] === 'string' ? flags['qq-exe'] : '')

  if (command === 'status') {
    const drafts = loadDrafts()
    const out = { wechat, qq, pendingDrafts: drafts.length }
    if (asJson) {
      console.log(JSON.stringify(out, null, 2))
    } else {
      console.log(`微信: ${wechat.exePath || '未检测到'}（${wechat.running ? '运行中' : '未运行'}）`)
      console.log(`QQ: ${qq.exePath || '未检测到'}（${qq.running ? '运行中' : '未运行'}）`)
      console.log(`待审核草稿: ${drafts.length} 条`)
    }
    return
  }

  if (command === 'draft-create') {
    const app = normalizeApp(flags.app)
    const to = typeof flags.to === 'string' ? flags.to.trim() : ''
    const text = resolveMessageText(flags)
    const filePath = typeof flags.file === 'string' ? flags.file.trim() : ''
    if (!to) {
      console.error('请通过 --to 指定接收人或群聊名称')
      process.exit(1)
    }
    if (!text && !filePath) {
      console.error('请至少提供 --text（消息正文）或 --file（本地文件路径）')
      process.exit(1)
    }
    let fileInfo = null
    if (filePath) {
      const resolved = path.resolve(filePath)
      if (!fs.existsSync(resolved)) {
        console.error(`附件文件不存在：${resolved}`)
        process.exit(1)
      }
      const stat = fs.statSync(resolved)
      fileInfo = { path: resolved, name: path.basename(resolved), size: stat.size }
    }
    const draft = {
      id: crypto.randomBytes(3).toString('hex'),
      app,
      appLabel: app === 'qq' ? 'QQ' : '微信',
      to,
      text,
      file: fileInfo,
      createdAt: new Date().toISOString(),
    }
    const drafts = loadDrafts()
    drafts.unshift(draft)
    saveDrafts(drafts.slice(0, 50))

    if (asJson) {
      console.log(JSON.stringify(draft, null, 2))
    } else {
      console.log(`已创建待审核草稿 [${draft.id}]（尚未发送）：`)
      console.log(`- 软件: ${draft.appLabel}`)
      console.log(`- 接收人: ${draft.to}`)
      if (draft.file) console.log(`- 附件: ${draft.file.name} (${formatBytes(draft.file.size)}) -> ${draft.file.path}`)
      if (draft.text) console.log(`- 消息内容:\n${draft.text}`)
      console.log(`\n审核通过后可执行：social-cli draft-send ${draft.id} --confirm`)
    }
    return
  }

  if (command === 'draft-list') {
    const drafts = loadDrafts()
    if (asJson) {
      console.log(JSON.stringify(drafts, null, 2))
    } else if (!drafts.length) {
      console.log('当前没有待审核草稿。')
    } else {
      for (const d of drafts) {
        console.log(`[${d.id}] ${d.appLabel} -> ${d.to} (${d.createdAt})`)
        if (d.file) console.log(`  附件: ${d.file.path}`)
        if (d.text) console.log(`  正文: ${d.text.slice(0, 160)}`)
      }
    }
    return
  }

  if (command === 'draft-delete') {
    const id = args[0]
    if (!id) {
      console.error('请提供草稿 ID')
      process.exit(1)
    }
    const drafts = loadDrafts()
    const next = drafts.filter((d) => d.id !== id)
    if (next.length === drafts.length) {
      console.error(`未找到草稿 ${id}`)
      process.exit(1)
    }
    saveDrafts(next)
    console.log(`已删除草稿 ${id}`)
    return
  }

  if (command === 'draft-send') {
    const id = args[0]
    if (!id) {
      console.error('请提供草稿 ID')
      process.exit(1)
    }
    const drafts = loadDrafts()
    const draft = drafts.find((d) => d.id === id)
    if (!draft) {
      console.error(`未找到草稿 ${id}`)
      process.exit(1)
    }
    const appInfo = draft.app === 'qq' ? qq : wechat
    const confirmSend = Boolean(flags.confirm)
    automateChat({
      appInfo,
      contact: draft.to,
      text: draft.text,
      filePath: draft.file?.path || '',
      confirmSend,
    })
    if (confirmSend) {
      saveDrafts(drafts.filter((d) => d.id !== id))
      console.log(`已通过 ${appInfo.label} 向「${draft.to}」发送草稿 [${draft.id}]。`)
    } else {
      console.log(`已在 ${appInfo.label} 中打开「${draft.to}」并粘贴草稿 [${draft.id}] 到输入框（未按回车发送，请核对后发送或传 --confirm）。`)
    }
    return
  }

  if (command === 'open') {
    const app = normalizeApp(flags.app)
    const appInfo = app === 'qq' ? qq : wechat
    const to = typeof flags.to === 'string' ? flags.to.trim() : ''
    if (!appInfo.exePath) {
      console.error(`未检测到 ${appInfo.label} 客户端程序`)
      process.exit(1)
    }
    if (to) {
      automateChat({ appInfo, contact: to, text: '', filePath: '', confirmSend: false })
      console.log(`已在 ${appInfo.label} 中定位到「${to}」会话。`)
    } else {
      spawn(appInfo.exePath, [], { detached: true, stdio: 'ignore' }).unref()
      console.log(`已唤醒 ${appInfo.label}：${appInfo.exePath}`)
    }
    return
  }

  if (command === 'prepare' || command === 'send') {
    const app = normalizeApp(flags.app)
    const appInfo = app === 'qq' ? qq : wechat
    const to = typeof flags.to === 'string' ? flags.to.trim() : ''
    const text = resolveMessageText(flags)
    const filePath = typeof flags.file === 'string' ? flags.file.trim() : ''
    if (!to) {
      console.error('请通过 --to 指定接收人或群聊名称')
      process.exit(1)
    }
    if (!text && !filePath) {
      console.error('请至少提供 --text（消息正文）或 --file（本地文件路径）')
      process.exit(1)
    }
    const confirmSend = command === 'send' && Boolean(flags.confirm)
    if (command === 'send' && !flags.confirm) {
      console.error('安全保护：send 命令必须显式传入 --confirm 才会正式发送；如需先放入输入框审核请使用 prepare，或用 draft-create 生成审核草稿。')
      process.exit(1)
    }
    automateChat({ appInfo, contact: to, text, filePath, confirmSend })
    if (confirmSend) {
      console.log(`已通过 ${appInfo.label} 向「${to}」发送${filePath ? '文件' : ''}${filePath && text ? '与' : ''}${text ? '消息' : ''}。`)
    } else {
      console.log(`已在 ${appInfo.label} 中打开「${to}」并将内容粘贴到输入框（未发送，请核对后按回车发送）。`)
    }
    return
  }

  console.error(`未知命令：${command}`)
  printHelp()
  process.exit(1)
}

main().catch((err) => {
  console.error(`Social CLI 执行失败：${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
