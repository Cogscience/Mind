# Mind desktop module

Windows desktop wrapper for the Mind application.

## Properties

- The desktop app stores its WebView2 data separately in
  `%LOCALAPPDATA%\Mind\DesktopData`.
- Embedded WebView2 assemblies and the current standalone HTML are extracted to
  `%LOCALAPPDATA%\Mind\Runtime\<content-hash>`.
- The output `release\Mind.exe` is portable and requires Microsoft WebView2 Runtime.
- Closing or minimizing the main window keeps Mind running in the system tray.
  Use the tray icon's right-click menu to reopen or fully exit.
- Each time the window is opened from the tray, the wordmark and tray icon use a
  new random color.

## Data

The desktop version keeps its data in its own WebView2 profile and does not
read or modify the Edge profile.

To import a previously exported browser backup:

1. Open the browser version and choose **数据设置 → 导出 JSON**.
2. Open the desktop version and choose **数据设置 → 导入 JSON**.
3. Confirm that the records appear before continuing to use the desktop version.

## Build

```powershell
cd ..
npm run build:desktop
```

The command builds the React interface into `desktop\app`, then embeds it into
`release\Mind.exe`. To compile only the embedded HTML use
`npm run build:desktop-ui`.
