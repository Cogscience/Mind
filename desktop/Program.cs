using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Mind")]
[assembly: AssemblyDescription("Mind 本地科研工作台桌面版")]
[assembly: AssemblyProduct("Mind")]
[assembly: AssemblyCompany("Mind")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace MindDesktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool startInBackground = false;
            if (args != null)
            {
                foreach (string arg in args)
                {
                    if (string.Equals(arg, "--autostart", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(arg, "--background", StringComparison.OrdinalIgnoreCase))
                    {
                        startInBackground = true;
                        break;
                    }
                }
            }

            const string showEventName = @"Local\MindDesktop.ShowRequested";
            bool isFirstInstance;
            using (var instance = new Mutex(true, @"Local\MindDesktop.SingleInstance", out isFirstInstance))
            {
                if (!isFirstInstance)
                {
                    if (startInBackground)
                        return;

                    try
                    {
                        using (EventWaitHandle showEvent = EventWaitHandle.OpenExisting(showEventName))
                            showEvent.Set();
                    }
                    catch
                    {
                        NativeWindowTools.ActivateExistingWindow();
                    }
                    return;
                }

                using (var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, showEventName))
                {
                    try
                    {
                        RuntimeAssets.Prepare();
                        RunApplication(showEvent, startInBackground);
                    }
                    catch (Exception exception)
                    {
                        MessageBox.Show(
                            "Mind 桌面版启动失败。\r\n\r\n" + exception.Message,
                            "Mind",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                    }
                }
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunApplication(EventWaitHandle showEvent, bool startInBackground)
        {
            DesktopApplication.Run(showEvent, startInBackground);
        }
    }

    internal static class NativeWindowTools
    {
        internal const int RestoreMindMessage = 0x8000 + 0x4D;

        internal static void ActivateExistingWindow()
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (DateTime.UtcNow < deadline)
            {
                IntPtr window = FindWindowW(null, "Mind");
                if (window != IntPtr.Zero)
                {
                    if (PostMessageW(window, RestoreMindMessage, IntPtr.Zero, IntPtr.Zero))
                        return;

                    ShowWindow(window, 9); // SW_RESTORE
                    SetForegroundWindow(window);
                    return;
                }

                Thread.Sleep(200);
            }
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindowW(string className, string windowName);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr window, int command);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr window);

        [DllImport("user32.dll")]
        private static extern bool PostMessageW(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        internal static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        internal static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct DwmMargins
        {
            public int Left;
            public int Right;
            public int Top;
            public int Bottom;
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("dwmapi.dll")]
        private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref DwmMargins margins);

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindowExW(IntPtr parentHandle, IntPtr childAfter, string className, string windowTitle);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongW")]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        internal static void ApplyRoundedCorners(IntPtr handle)
        {
            try
            {
                int preference = 2; // DWMWCP_ROUND
                DwmSetWindowAttribute(handle, 33, ref preference, sizeof(int));
            }
            catch
            {
                // Ignore on older Windows versions that do not support DWMWA_WINDOW_CORNER_PREFERENCE.
            }
        }

        internal static void HideWindowBorder(IntPtr handle)
        {
            try
            {
                int colorNone = unchecked((int)0xFFFFFFFE); // DWMWA_COLOR_NONE
                DwmSetWindowAttribute(handle, 34, ref colorNone, sizeof(int));
            }
            catch
            {
                // Ignore on older Windows versions that do not support DWMWA_BORDER_COLOR.
            }
        }

        internal static void ApplyBackdropTheme(IntPtr handle, bool isDark)
        {
            try
            {
                int darkValue = isDark ? 1 : 0;
                // DWMWA_USE_IMMERSIVE_DARK_MODE = 20 (fallback 19 on older Win10)
                if (DwmSetWindowAttribute(handle, 20, ref darkValue, sizeof(int)) != 0)
                {
                    DwmSetWindowAttribute(handle, 19, ref darkValue, sizeof(int));
                }

                // DWMWA_SYSTEMBACKDROP_TYPE = 38: 3 = Acrylic (毛玻璃), 1 = None (纯色)
                int backdrop = isDark ? 3 : 1;
                DwmSetWindowAttribute(handle, 38, ref backdrop, sizeof(int));

                var margins = isDark
                    ? new DwmMargins { Left = -1, Right = -1, Top = -1, Bottom = -1 }
                    : new DwmMargins { Left = 0, Right = 0, Top = 0, Bottom = 0 };
                DwmExtendFrameIntoClientArea(handle, ref margins);
            }
            catch
            {
                // Ignore on older Windows versions that do not support Win11 backdrop APIs.
            }
        }

        internal static void AttachToDesktopOwner(IntPtr handle)
        {
            try
            {
                IntPtr owner = FindDesktopShellOwner();
                if (owner == IntPtr.Zero)
                    return;

                const int gwlpHwndParent = -8;
                if (IntPtr.Size == 8)
                    SetWindowLongPtr64(handle, gwlpHwndParent, owner);
                else
                    SetWindowLong32(handle, gwlpHwndParent, owner.ToInt32());
            }
            catch
            {
                // Keep functioning as a normal floating window if shell lookup fails.
            }
        }

        private static IntPtr FindDesktopShellOwner()
        {
            IntPtr progman = FindWindowW("Progman", null);
            if (progman != IntPtr.Zero && FindWindowExW(progman, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
                return progman;

            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate(IntPtr topHandle, IntPtr lParam)
            {
                if (FindWindowExW(topHandle, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
                {
                    found = topHandle;
                    return false;
                }
                return true;
            }, IntPtr.Zero);

            return found != IntPtr.Zero ? found : progman;
        }
    }

    internal static class AutoStartHelper
    {
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ValueName = "Mind";

        internal static bool IsEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                {
                    if (key == null) return false;
                    object val = key.GetValue(ValueName);
                    return val != null && !string.IsNullOrWhiteSpace(val.ToString());
                }
            }
            catch
            {
                return false;
            }
        }

        internal static void SetEnabled(bool enabled)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key == null) return;
                    if (enabled)
                    {
                        string command = "\"" + Application.ExecutablePath + "\" --autostart";
                        key.SetValue(ValueName, command, RegistryValueKind.String);
                    }
                    else
                    {
                        if (key.GetValue(ValueName) != null)
                            key.DeleteValue(ValueName, false);
                    }
                }
            }
            catch
            {
                // Ignore registry write failures.
            }
        }
    }

    internal static class RuntimeAssets
    {
        private static string runtimeRoot;

        internal static string AppRoot
        {
            get { return Path.Combine(runtimeRoot, "app"); }
        }

        internal static string UserDataRoot
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Mind",
                    "DesktopData"
                );
            }
        }

        internal static void Prepare()
        {
            var resources = new Dictionary<string, string>
            {
                { "WebView2.Core.dll", "WebView2.Core.dll" },
                { "WebView2.WinForms.dll", "WebView2.WinForms.dll" },
                { "WebView2Loader.dll", "WebView2Loader.dll" },
                { "Mind.App.index.html", @"app\index.html" },
                { "Mind.App.favicon.svg", @"app\favicon.svg" }
            };

            var bytesByName = new Dictionary<string, byte[]>();
            using (var hash = SHA256.Create())
            {
                foreach (var resource in resources)
                {
                    byte[] bytes = ReadResource(resource.Key);
                    bytesByName.Add(resource.Key, bytes);
                    hash.TransformBlock(bytes, 0, bytes.Length, bytes, 0);
                }

                hash.TransformFinalBlock(new byte[0], 0, 0);
                string payloadId = BitConverter.ToString(hash.Hash).Replace("-", "").Substring(0, 16);
                runtimeRoot = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Mind",
                    "Runtime",
                    payloadId
                );
            }

            Directory.CreateDirectory(runtimeRoot);
            Directory.CreateDirectory(UserDataRoot);

            foreach (var resource in resources)
            {
                string target = Path.Combine(runtimeRoot, resource.Value);
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                byte[] expected = bytesByName[resource.Key];

                if (File.Exists(target) && new FileInfo(target).Length == expected.Length)
                    continue;

                string temporary = target + ".tmp";
                File.WriteAllBytes(temporary, expected);
                if (File.Exists(target))
                    File.SetAttributes(target, FileAttributes.Normal);
                File.Copy(temporary, target, true);
                File.Delete(temporary);
            }

            AppDomain.CurrentDomain.AssemblyResolve += ResolveWebView2Assembly;

            string loader = Path.Combine(runtimeRoot, "WebView2Loader.dll");
            SetDllDirectory(runtimeRoot);
            IntPtr handle = LoadLibraryW(loader);
            if (handle == IntPtr.Zero)
                throw new InvalidOperationException("无法加载 WebView2Loader.dll。");
        }

        private static byte[] ReadResource(string name)
        {
            using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (stream == null)
                    throw new InvalidOperationException("缺少桌面版资源：" + name);

                using (var memory = new MemoryStream())
                {
                    stream.CopyTo(memory);
                    return memory.ToArray();
                }
            }
        }

        private static Assembly ResolveWebView2Assembly(object sender, ResolveEventArgs args)
        {
            var name = new AssemblyName(args.Name).Name;
            if (name.Equals("Microsoft.Web.WebView2.Core", StringComparison.OrdinalIgnoreCase))
                return Assembly.LoadFrom(Path.Combine(runtimeRoot, "WebView2.Core.dll"));

            if (name.Equals("Microsoft.Web.WebView2.WinForms", StringComparison.OrdinalIgnoreCase))
                return Assembly.LoadFrom(Path.Combine(runtimeRoot, "WebView2.WinForms.dll"));

            return null;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryW(string fileName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string pathName);
    }

    internal static class DesktopApplication
    {
        internal static void Run(EventWaitHandle showEvent, bool startInBackground)
        {
            Application.Run(new MindDesktopForm(showEvent, startInBackground));
        }
    }

    internal sealed class MindDesktopForm : Form
    {
        private const string AppHost = "mind.local";
        private static readonly RandomNumberGenerator Random = RandomNumberGenerator.Create();

        private readonly WebView2 webView;
        private readonly NotifyIcon trayIcon;
        private readonly ContextMenuStrip trayMenu;
        private readonly ToolStripMenuItem autoStartItem;
        private readonly bool startInBackground;
        private CoreWebView2Environment sharedEnvironment;
        private MindWidgetForm widgetForm;
        private Icon trayBitmapIcon;
        private int currentHue = -1;
        private bool allowExit;
        private bool isDarkTheme;

        internal MindDesktopForm(EventWaitHandle showEvent, bool startInBackground)
        {
            this.startInBackground = startInBackground;
            Text = "Mind";
            Width = 1440;
            Height = 940;
            MinimumSize = new Size(960, 680);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = startInBackground ? FormWindowState.Normal : FormWindowState.Maximized;
            BackColor = Color.White;
            if (startInBackground)
            {
                Opacity = 0;
                ShowInTaskbar = false;
            }

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                // Keep the default application icon when extraction is unavailable.
            }

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.White
            };
            Controls.Add(webView);

            trayMenu = new ContextMenuStrip();
            var openItem = new ToolStripMenuItem("打开 Mind");
            openItem.Click += delegate { ShowFromTray(); };
            autoStartItem = new ToolStripMenuItem("开机自启动（后台运行）")
            {
                CheckOnClick = true,
                Checked = AutoStartHelper.IsEnabled()
            };
            autoStartItem.Click += delegate { AutoStartHelper.SetEnabled(autoStartItem.Checked); };
            var exitItem = new ToolStripMenuItem("退出 Mind");
            exitItem.Click += delegate { ExitApplication(); };
            trayMenu.Items.Add(openItem);
            trayMenu.Items.Add(autoStartItem);
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add(exitItem);

            trayBitmapIcon = Icon != null
                ? (Icon)Icon.Clone()
                : (Icon)SystemIcons.Application.Clone();
            trayIcon = new NotifyIcon
            {
                Text = "Mind",
                ContextMenuStrip = trayMenu,
                Icon = trayBitmapIcon,
                Visible = true
            };
            trayIcon.DoubleClick += delegate { ShowFromTray(); };
            trayIcon.BalloonTipClicked += delegate { ShowFromTray(); };
            trayIcon.MouseClick += delegate(object sender, MouseEventArgs args)
            {
                if (args.Button == MouseButtons.Left)
                    ShowFromTray();
            };

            FormClosing += OnFormClosing;
            FormClosed += delegate { DisposeTrayResources(); };
            Activated += delegate
            {
                if (isDarkTheme && IsHandleCreated)
                {
                    NativeWindowTools.ApplyBackdropTheme(Handle, true);
                }
            };
            var showListener = new Thread(delegate()
            {
                while (!IsDisposed)
                {
                    try
                    {
                        if (!showEvent.WaitOne())
                            continue;
                        if (IsDisposed)
                            return;
                        BeginInvoke(new Action(ShowFromTray));
                    }
                    catch (ObjectDisposedException)
                    {
                        return;
                    }
                    catch (InvalidOperationException)
                    {
                        return;
                    }
                }
            });
            showListener.IsBackground = true;
            showListener.Name = "Mind tray restore listener";
            showListener.Start();

            Shown += async delegate
            {
                if (startInBackground)
                {
                    Hide();
                    Opacity = 1;
                }

                try
                {
                    await InitializeAsync();
                    if (!startInBackground && Visible)
                    {
                        Activate();
                        BringToFront();
                    }
                }
                catch (Exception exception)
                {
                    MessageBox.Show(
                        this,
                        "无法初始化 Mind 桌面界面。\r\n\r\n" + exception.Message,
                        "Mind",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    ExitApplication();
                }
            };
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == NativeWindowTools.RestoreMindMessage)
            {
                ShowFromTray();
                return;
            }

            base.WndProc(ref message);
        }

        private void OnFormClosing(object sender, FormClosingEventArgs args)
        {
            if (allowExit || args.CloseReason == CloseReason.WindowsShutDown)
                return;

            args.Cancel = true;
            HideToTray();
        }

        private void HideToTray()
        {
            if (!Visible)
                return;

            Hide();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            if (isDarkTheme)
            {
                NativeWindowTools.ApplyBackdropTheme(Handle, true);
            }
        }

        private void ShowFromTray()
        {
            Opacity = 1;
            if (!ShowInTaskbar)
                ShowInTaskbar = true;
            Show();
            WindowState = FormWindowState.Maximized;
            if (isDarkTheme && IsHandleCreated)
            {
                ApplyWindowTheme(true);
            }
            Activate();
            BringToFront();
        }

        private void ExitApplication()
        {
            allowExit = true;
            if (widgetForm != null && !widgetForm.IsDisposed)
            {
                widgetForm.AllowRealClose();
                widgetForm.Close();
                widgetForm.Dispose();
                widgetForm = null;
            }
            DisposeTrayResources();
            Close();
            Application.Exit();
        }

        private void DisposeTrayResources()
        {
            if (trayIcon != null)
            {
                trayIcon.Visible = false;
                trayIcon.Dispose();
            }

            if (trayMenu != null)
                trayMenu.Dispose();

            if (trayBitmapIcon != null)
            {
                trayBitmapIcon.Dispose();
                trayBitmapIcon = null;
            }
        }

        private async System.Threading.Tasks.Task InitializeAsync()
        {
            sharedEnvironment = await CoreWebView2Environment.CreateAsync(
                null,
                RuntimeAssets.UserDataRoot,
                null
            );

            await webView.EnsureCoreWebView2Async(sharedEnvironment);

            CoreWebView2 core = webView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsZoomControlEnabled = true;
            core.Settings.AreBrowserAcceleratorKeysEnabled = true;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                AppHost,
                RuntimeAssets.AppRoot,
                CoreWebView2HostResourceAccessKind.Allow
            );

            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
            {
                Uri uri;
                if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri))
                    return;

                args.Handled = true;
                if (uri.Host.Equals(AppHost, StringComparison.OrdinalIgnoreCase))
                {
                    core.Navigate(uri.AbsoluteUri);
                    return;
                }

                if (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
                {
                    Process.Start(new ProcessStartInfo(uri.AbsoluteUri)
                    {
                        UseShellExecute = true
                    });
                }
            };

            core.DownloadStarting += delegate(object sender, CoreWebView2DownloadStartingEventArgs args)
            {
                string fileName = args.ResultFilePath;
                if (string.IsNullOrWhiteSpace(fileName))
                    fileName = "Mind-backup.json";

                using (var dialog = new SaveFileDialog
                {
                    FileName = Path.GetFileName(fileName),
                    Filter = "JSON 备份 (*.json)|*.json|所有文件 (*.*)|*.*",
                    DefaultExt = "json",
                    AddExtension = true,
                    OverwritePrompt = true,
                    InitialDirectory = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                        "Downloads"
                    )
                })
                {
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        args.ResultFilePath = dialog.FileName;
                        args.Handled = true;
                    }
                    else
                    {
                        args.Cancel = true;
                    }
                }
            };

            core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs args)
            {
                if (args.PermissionKind == CoreWebView2PermissionKind.ClipboardRead)
                    args.State = CoreWebView2PermissionState.Allow;
            };

            core.ContainsFullScreenElementChanged += delegate
            {
                WindowState = FormWindowState.Maximized;
            };

            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs args)
            {
                if (args.ProcessFailedKind != CoreWebView2ProcessFailedKind.BrowserProcessExited)
                    return;

                MessageBox.Show(
                    this,
                    "Mind 的页面进程意外退出，请重新打开软件。",
                    "Mind",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            };

            core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs args)
            {
                HandleWebMessage(args.TryGetWebMessageAsString());
            };

            webView.Source = new Uri("https://" + AppHost + "/index.html");
        }

        internal void HandleWebMessage(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw))
                return;

            string type = SimpleJson.GetString(raw, "type");
            if (type == "notify")
            {
                string title = SimpleJson.GetString(raw, "title");
                string body = SimpleJson.GetString(raw, "body");
                ShowDesktopNotification(
                    string.IsNullOrWhiteSpace(title) ? "Mind 提醒" : title,
                    string.IsNullOrWhiteSpace(body) ? "您有一条新的提醒通知" : body
                );
            }
            else if (type == "widget-toggle")
            {
                ToggleWidget();
            }
            else if (type == "widget-open")
            {
                ShowWidget();
            }
            else if (type == "widget-close")
            {
                HideWidget();
            }
            else if (type == "widget-pin")
            {
                bool pinned = SimpleJson.GetBool(raw, "pinned");
                if (widgetForm != null && !widgetForm.IsDisposed)
                    widgetForm.SetPinned(pinned);
            }
            else if (type == "widget-drag")
            {
                if (widgetForm != null && !widgetForm.IsDisposed)
                    widgetForm.BeginNativeDrag();
            }
            else if (type == "widget-resize")
            {
                if (widgetForm != null && !widgetForm.IsDisposed)
                    widgetForm.BeginNativeResize();
            }
            else if (type == "open-main")
            {
                ShowFromTray();
            }
            else if (type == "theme-change")
            {
                string theme = SimpleJson.GetString(raw, "theme");
                ApplyWindowTheme(theme == "dark");
            }
        }

        private void ApplyWindowTheme(bool isDark)
        {
            if (IsDisposed)
                return;

            if (InvokeRequired)
            {
                BeginInvoke(new Action<bool>(ApplyWindowTheme), isDark);
                return;
            }

            try
            {
                isDarkTheme = isDark;
                BackColor = isDark ? Color.Black : Color.White;
                webView.DefaultBackgroundColor = isDark ? Color.Transparent : Color.White;
                if (IsHandleCreated)
                {
                    NativeWindowTools.ApplyBackdropTheme(Handle, isDark);
                }
                Invalidate(true);
            }
            catch
            {
                // Ignore theme backdrop errors on unsupported environments.
            }
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            if (isDarkTheme)
            {
                e.Graphics.Clear(Color.Black);
                return;
            }
            base.OnPaintBackground(e);
        }

        private void ShowDesktopNotification(string title, string body)
        {
            if (trayIcon != null)
            {
                trayIcon.BalloonTipTitle = title;
                trayIcon.BalloonTipText = body;
                trayIcon.BalloonTipIcon = ToolTipIcon.Info;
                trayIcon.ShowBalloonTip(6000);
            }

            // 如果 Windows 全局通知开关被关闭（ToastEnabled == 0），弹出独立的右下角桌面提醒卡片兜底
            if (!IsWindowsToastEnabled())
            {
                MindToastForm.ShowToast(title, body, ShowFromTray);
            }
        }

        private static bool IsWindowsToastEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\PushNotifications"))
                {
                    if (key == null) return true;
                    object value = key.GetValue("ToastEnabled");
                    if (value is int && (int)value == 0) return false;
                }
            }
            catch
            {
                // Ignore registry read issues and assume enabled.
            }
            return true;
        }

        private void ToggleWidget()
        {
            if (widgetForm != null && !widgetForm.IsDisposed && widgetForm.Visible)
                HideWidget();
            else
                ShowWidget();
        }

        private void ShowWidget()
        {
            if (sharedEnvironment == null)
                return;

            if (widgetForm == null || widgetForm.IsDisposed)
            {
                widgetForm = new MindWidgetForm(sharedEnvironment, AppHost, HandleWebMessage);
                widgetForm.Show();
                return;
            }

            if (!widgetForm.Visible)
                widgetForm.Show();

            widgetForm.BringToFront();
            widgetForm.Activate();
        }

        private void HideWidget()
        {
            if (widgetForm != null && !widgetForm.IsDisposed && widgetForm.Visible)
                widgetForm.Hide();
        }

        private void ApplyNewBrandColor()
        {
            int hue;
            do
            {
                byte[] bytes = new byte[4];
                Random.GetBytes(bytes);
                hue = (int)(BitConverter.ToUInt32(bytes, 0) % 360);
            }
            while (currentHue >= 0 && HueDistance(hue, currentHue) < 55);

            currentHue = hue;
            UpdateTrayIcon(hue);
            ApplyBrandColor();
        }

        private void ApplyBrandColor()
        {
            if (currentHue < 0)
            {
                ApplyNewBrandColor();
                return;
            }

            if (webView.CoreWebView2 == null)
                return;

            int secondaryHue = (currentHue + 68) % 360;
            string script =
                "(function(h1,h2){" +
                "function apply(){var el=document.querySelector('.brand-mark');" +
                "if(!el)return false;var dark=document.documentElement.classList.contains('dark');" +
                "var l1=dark?73:50;var l2=dark?67:58;" +
                "el.style.backgroundImage='linear-gradient(90deg,hsl('+h1+',72%,'+l1+'%),hsl('+h2+',64%,'+l2+'%))';" +
                "el.style.webkitBackgroundClip='text';el.style.backgroundClip='text';" +
                "el.style.color='transparent';el.style.filter='saturate(.9)';return true;}" +
                "if(!window.__mindBrandObserver){window.__mindBrandObserver=new MutationObserver(apply);" +
                "window.__mindBrandObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class']});" +
                "var tries=0;var timer=setInterval(function(){if(apply()||++tries>40)clearInterval(timer);},250);}" +
                "apply();})(" + currentHue + "," + secondaryHue + ");";

            webView.CoreWebView2.ExecuteScriptAsync(script);
        }

        private void UpdateTrayIcon(int hue)
        {
            Icon nextIcon = BrandIcon.Create(hue);
            Icon previousIcon = trayBitmapIcon;
            trayBitmapIcon = nextIcon;
            trayIcon.Icon = nextIcon;

            if (previousIcon != null)
                previousIcon.Dispose();
        }

        private static int HueDistance(int first, int second)
        {
            int distance = Math.Abs(first - second);
            return Math.Min(distance, 360 - distance);
        }
    }

    internal static class BrandIcon
    {
        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr handle);

        internal static Icon Create(int hue)
        {
            using (var bitmap = new Bitmap(32, 32))
            using (Graphics graphics = Graphics.FromImage(bitmap))
            {
                graphics.SmoothingMode = SmoothingMode.AntiAlias;
                graphics.Clear(Color.Transparent);

                Color first = HslToColor(hue, 0.67, 0.61);
                Color second = HslToColor((hue + 68) % 360, 0.58, 0.58);
                using (var background = new LinearGradientBrush(
                    new Rectangle(0, 0, 32, 32),
                    Color.FromArgb(27, 28, 33),
                    Color.FromArgb(15, 16, 19),
                    50
                ))
                using (GraphicsPath shape = RoundedRectangle(new RectangleF(1, 1, 30, 30), 7))
                {
                    graphics.FillPath(background, shape);
                }

                using (var stroke = new Pen(Color.FromArgb(244, 245, 248), 3.2f))
                {
                    stroke.StartCap = LineCap.Round;
                    stroke.EndCap = LineCap.Round;
                    stroke.LineJoin = LineJoin.Round;
                    graphics.DrawLines(stroke, new[]
                    {
                        new PointF(7, 25),
                        new PointF(7, 9),
                        new PointF(16, 18),
                        new PointF(25, 9),
                        new PointF(25, 25)
                    });
                }

                using (var dot = new SolidBrush(second))
                    graphics.FillEllipse(dot, 22, 22, 6, 6);

                IntPtr handle = bitmap.GetHicon();
                try
                {
                    return (Icon)Icon.FromHandle(handle).Clone();
                }
                finally
                {
                    DestroyIcon(handle);
                }
            }
        }

        private static GraphicsPath RoundedRectangle(RectangleF bounds, float radius)
        {
            float diameter = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(bounds.Left, bounds.Top, diameter, diameter, 180, 90);
            path.AddArc(bounds.Right - diameter, bounds.Top, diameter, diameter, 270, 90);
            path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(bounds.Left, bounds.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static Color HslToColor(double hue, double saturation, double lightness)
        {
            double chroma = (1 - Math.Abs(2 * lightness - 1)) * saturation;
            double segment = hue / 60.0;
            double x = chroma * (1 - Math.Abs(segment % 2 - 1));
            double red = 0;
            double green = 0;
            double blue = 0;

            if (segment < 1) { red = chroma; green = x; }
            else if (segment < 2) { red = x; green = chroma; }
            else if (segment < 3) { green = chroma; blue = x; }
            else if (segment < 4) { green = x; blue = chroma; }
            else if (segment < 5) { red = x; blue = chroma; }
            else { red = chroma; blue = x; }

            double match = lightness - chroma / 2;
            return Color.FromArgb(
                255,
                (int)Math.Round((red + match) * 255),
                (int)Math.Round((green + match) * 255),
                (int)Math.Round((blue + match) * 255)
            );
        }
    }

    internal sealed class MindWidgetForm : Form
    {
        private const int WM_NCHITTEST = 0x84;
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;
        private const int HTLEFT = 10;
        private const int HTRIGHT = 11;
        private const int HTTOP = 12;
        private const int HTTOPLEFT = 13;
        private const int HTTOPRIGHT = 14;
        private const int HTBOTTOM = 15;
        private const int HTBOTTOMLEFT = 16;
        private const int HTBOTTOMRIGHT = 17;
        private const int CS_DROPSHADOW = 0x00020000;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int ResizeBorder = 6;

        private readonly CoreWebView2Environment environment;
        private readonly string appHost;
        private readonly Action<string> onMessage;
        private readonly WebView2 webView;
        private bool allowClose;
        private bool boundsLoaded;

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= WS_EX_TOOLWINDOW;
                cp.ClassStyle |= CS_DROPSHADOW;
                return cp;
            }
        }

        internal MindWidgetForm(CoreWebView2Environment environment, string appHost, Action<string> onMessage)
        {
            this.environment = environment;
            this.appHost = appHost;
            this.onMessage = onMessage;

            float dpiScale = 1.0f;
            try
            {
                using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
                    dpiScale = Math.Max(1.0f, g.DpiX / 96.0f);
            }
            catch
            {
                dpiScale = 1.0f;
            }

            Text = "Mind 桌面小组件";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Width = (int)Math.Round(420 * dpiScale);
            Height = (int)Math.Round(580 * dpiScale);
            MinimumSize = new Size((int)Math.Round(320 * dpiScale), (int)Math.Round(380 * dpiScale));
            Padding = Padding.Empty;
            ShowInTaskbar = false;
            TopMost = false;
            BackColor = Color.FromArgb(48, 55, 71);

            Rectangle workArea = Screen.PrimaryScreen.WorkingArea;
            Left = Math.Max(workArea.Left + 16, workArea.Right - Width - (int)Math.Round(24 * dpiScale));
            Top = workArea.Top + (int)Math.Round(24 * dpiScale);
            TryRestoreBounds();
            boundsLoaded = true;

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(48, 55, 71)
            };
            Controls.Add(webView);

            LocationChanged += delegate { if (boundsLoaded && Visible) SaveBounds(); };
            SizeChanged += delegate { if (boundsLoaded && Visible) SaveBounds(); };

            FormClosing += delegate(object sender, FormClosingEventArgs args)
            {
                SaveBounds();
                if (allowClose || args.CloseReason == CloseReason.WindowsShutDown)
                    return;
                args.Cancel = true;
                Hide();
            };

            Shown += async delegate
            {
                NativeWindowTools.ApplyRoundedCorners(Handle);
                NativeWindowTools.HideWindowBorder(Handle);
                NativeWindowTools.AttachToDesktopOwner(Handle);
                try
                {
                    await InitializeWidgetAsync();
                }
                catch
                {
                    Hide();
                }
            };
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_NCHITTEST)
            {
                int x = (short)(m.LParam.ToInt64() & 0xFFFF);
                int y = (short)((m.LParam.ToInt64() >> 16) & 0xFFFF);
                Point pt = PointToClient(new Point(x, y));

                bool left = pt.X <= ResizeBorder + 2;
                bool right = pt.X >= ClientSize.Width - ResizeBorder - 2;
                bool top = pt.Y <= ResizeBorder + 2;
                bool bottom = pt.Y >= ClientSize.Height - ResizeBorder - 2;

                if (top && left) { m.Result = (IntPtr)HTTOPLEFT; return; }
                if (top && right) { m.Result = (IntPtr)HTTOPRIGHT; return; }
                if (bottom && left) { m.Result = (IntPtr)HTBOTTOMLEFT; return; }
                if (bottom && right) { m.Result = (IntPtr)HTBOTTOMRIGHT; return; }
                if (left) { m.Result = (IntPtr)HTLEFT; return; }
                if (right) { m.Result = (IntPtr)HTRIGHT; return; }
                if (top) { m.Result = (IntPtr)HTTOP; return; }
                if (bottom) { m.Result = (IntPtr)HTBOTTOM; return; }
            }

            base.WndProc(ref m);
        }

        internal void AllowRealClose()
        {
            allowClose = true;
        }

        internal void SetPinned(bool pinned)
        {
            TopMost = pinned;
            if (!pinned)
                NativeWindowTools.AttachToDesktopOwner(Handle);
        }

        private static string BoundsFilePath
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Mind",
                    "widget-bounds.txt"
                );
            }
        }

        private void TryRestoreBounds()
        {
            try
            {
                if (!File.Exists(BoundsFilePath)) return;
                string[] parts = File.ReadAllText(BoundsFilePath).Trim().Split(',');
                if (parts.Length != 4) return;
                int x, y, w, h;
                if (!int.TryParse(parts[0], out x) || !int.TryParse(parts[1], out y) ||
                    !int.TryParse(parts[2], out w) || !int.TryParse(parts[3], out h))
                    return;
                if (w < MinimumSize.Width || h < MinimumSize.Height) return;
                Rectangle rect = new Rectangle(x, y, w, h);
                if (!SystemInformation.VirtualScreen.IntersectsWith(rect)) return;
                Left = x;
                Top = y;
                Width = w;
                Height = h;
            }
            catch
            {
                // Ignore corrupted bounds file.
            }
        }

        private void SaveBounds()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(BoundsFilePath));
                File.WriteAllText(BoundsFilePath, string.Format("{0},{1},{2},{3}", Left, Top, Width, Height));
            }
            catch
            {
                // Ignore IO errors when saving widget bounds.
            }
        }

        internal void BeginNativeDrag()
        {
            NativeWindowTools.ReleaseCapture();
            NativeWindowTools.SendMessage(Handle, WM_NCLBUTTONDOWN, new IntPtr(HTCAPTION), IntPtr.Zero);
        }

        internal void BeginNativeResize()
        {
            NativeWindowTools.ReleaseCapture();
            NativeWindowTools.SendMessage(Handle, WM_NCLBUTTONDOWN, new IntPtr(HTBOTTOMRIGHT), IntPtr.Zero);
        }

        private async System.Threading.Tasks.Task InitializeWidgetAsync()
        {
            await webView.EnsureCoreWebView2Async(environment);
            CoreWebView2 core = webView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                appHost,
                RuntimeAssets.AppRoot,
                CoreWebView2HostResourceAccessKind.Allow
            );

            core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs args)
            {
                onMessage(args.TryGetWebMessageAsString());
            };

            webView.Source = new Uri("https://" + appHost + "/index.html#/widget");
        }
    }

    internal static class SimpleJson
    {
        internal static string GetString(string json, string key)
        {
            if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(key))
                return null;

            string token = "\"" + key + "\"";
            int idx = json.IndexOf(token, StringComparison.Ordinal);
            if (idx < 0)
                return null;

            int colon = json.IndexOf(':', idx + token.Length);
            if (colon < 0)
                return null;

            int start = colon + 1;
            while (start < json.Length && char.IsWhiteSpace(json[start]))
                start++;

            if (start >= json.Length || json[start] != '"')
                return null;

            start++;
            var sb = new StringBuilder();
            for (int i = start; i < json.Length; i++)
            {
                char ch = json[i];
                if (ch == '\\' && i + 1 < json.Length)
                {
                    char next = json[++i];
                    if (next == '"' || next == '\\' || next == '/') sb.Append(next);
                    else if (next == 'n') sb.Append('\n');
                    else if (next == 'r') sb.Append('\r');
                    else if (next == 't') sb.Append('\t');
                    else if (next == 'u' && i + 4 < json.Length)
                    {
                        string hex = json.Substring(i + 1, 4);
                        int code;
                        if (int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out code))
                        {
                            sb.Append((char)code);
                            i += 4;
                        }
                    }
                    continue;
                }

                if (ch == '"')
                    return sb.ToString();

                sb.Append(ch);
            }

            return null;
        }

        internal static bool GetBool(string json, string key)
        {
            if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(key))
                return false;

            string token = "\"" + key + "\"";
            int idx = json.IndexOf(token, StringComparison.Ordinal);
            if (idx < 0)
                return false;

            int colon = json.IndexOf(':', idx + token.Length);
            if (colon < 0)
                return false;

            string tail = json.Substring(colon + 1).TrimStart();
            return tail.StartsWith("true", StringComparison.OrdinalIgnoreCase);
        }
    }

    internal sealed class MindToastForm : Form
    {
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const int WS_EX_TOPMOST = 0x00000008;
        private const int CS_DROPSHADOW = 0x00020000;

        private readonly System.Windows.Forms.Timer closeTimer;

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= WS_EX_NOACTIVATE | WS_EX_TOPMOST;
                cp.ClassStyle |= CS_DROPSHADOW;
                return cp;
            }
        }

        internal static void ShowToast(string title, string body, Action onClick)
        {
            var toast = new MindToastForm(title, body, onClick);
            toast.Show();
            try
            {
                System.Media.SystemSounds.Asterisk.Play();
            }
            catch
            {
                // Ignore audio playback errors.
            }
        }

        private MindToastForm(string title, string body, Action onClick)
        {
            float dpiScale = 1.0f;
            try
            {
                using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
                    dpiScale = Math.Max(1.0f, g.DpiX / 96.0f);
            }
            catch
            {
                dpiScale = 1.0f;
            }

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = true;
            Width = (int)Math.Round(340 * dpiScale);
            Height = (int)Math.Round(96 * dpiScale);
            BackColor = Color.FromArgb(24, 28, 38);
            ForeColor = Color.White;
            Cursor = Cursors.Hand;

            Rectangle workArea = Screen.PrimaryScreen.WorkingArea;
            Left = workArea.Right - Width - (int)Math.Round(18 * dpiScale);
            Top = workArea.Bottom - Height - (int)Math.Round(18 * dpiScale);

            int pad = (int)Math.Round(14 * dpiScale);
            var titleLabel = new Label
            {
                Text = title,
                AutoEllipsis = true,
                Font = new Font("Microsoft YaHei UI", 10f, FontStyle.Bold),
                ForeColor = Color.White,
                Left = pad,
                Top = pad,
                Width = Width - pad * 2 - (int)Math.Round(24 * dpiScale),
                Height = (int)Math.Round(24 * dpiScale),
                BackColor = Color.Transparent
            };

            var bodyLabel = new Label
            {
                Text = body,
                AutoEllipsis = true,
                Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(203, 213, 225),
                Left = pad,
                Top = pad + (int)Math.Round(28 * dpiScale),
                Width = Width - pad * 2,
                Height = Height - pad * 2 - (int)Math.Round(28 * dpiScale),
                BackColor = Color.Transparent
            };

            var closeBtn = new Label
            {
                Text = "×",
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font("Segoe UI", 11f, FontStyle.Bold),
                ForeColor = Color.FromArgb(148, 163, 184),
                Width = (int)Math.Round(24 * dpiScale),
                Height = (int)Math.Round(24 * dpiScale),
                Left = Width - (int)Math.Round(30 * dpiScale),
                Top = (int)Math.Round(8 * dpiScale),
                BackColor = Color.Transparent,
                Cursor = Cursors.Hand
            };
            closeBtn.Click += delegate { Close(); };

            EventHandler clickHandler = delegate
            {
                Close();
                if (onClick != null) onClick();
            };
            Click += clickHandler;
            titleLabel.Click += clickHandler;
            bodyLabel.Click += clickHandler;

            Controls.Add(closeBtn);
            Controls.Add(titleLabel);
            Controls.Add(bodyLabel);

            closeTimer = new System.Windows.Forms.Timer { Interval = 6500 };
            closeTimer.Tick += delegate
            {
                closeTimer.Stop();
                Close();
            };

            Shown += delegate
            {
                NativeWindowTools.ApplyRoundedCorners(Handle);
                closeTimer.Start();
            };
            FormClosed += delegate
            {
                closeTimer.Stop();
                closeTimer.Dispose();
            };
        }
    }
}
