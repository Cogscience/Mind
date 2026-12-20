#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Mind Computer Use CLI (Windows 原生屏幕感知 + 鼠标键盘操控工具)
零额外第三方依赖：基于 Python 标准库 + ctypes Win32 API + Pillow + pywin32
支持：
- DPI 1:1 精准坐标对齐（Per-Monitor DPI Aware）
- 高清截屏 + 可选物理坐标网格标注（让视觉 Agent 一眼看准像素坐标）
- 窗口枚举、定位与前置切换
- 鼠标移动、左/右/中键单击、双击、拖拽、滚轮
- 键盘输入（Unicode SendInput + UTF-8 剪贴板粘贴双模式，100% 支持中文）与组合快捷键
- 左上角 (0, 0) 紧急安全中止开关（Fail-Safe）
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import sys
import time
from pathlib import Path

# 强制 UTF-8 标准输出，避免 Windows GBK 控制台乱码
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

# 开启 Per-Monitor DPI 感知，确保截图尺寸与鼠标物理像素坐标 100% 一致
def enable_dpi_awareness() -> None:
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        return
    except Exception:
        pass
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
        return
    except Exception:
        pass
    try:
        ctypes.windll.user32.SetProcessDPIAware()
    except Exception:
        pass


enable_dpi_awareness()

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

# 可选引擎检测
try:
    from PIL import Image, ImageDraw, ImageFont, ImageGrab  # type: ignore
    HAS_PIL = True
except Exception:
    HAS_PIL = False

try:
    import win32gui  # type: ignore
    import win32process  # type: ignore
    import win32con  # type: ignore
    HAS_WIN32 = True
except Exception:
    HAS_WIN32 = False


# ---------------- Win32 SendInput 结构体 ----------------
ULONG_PTR = ctypes.c_uint64 if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_uint32

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1

MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x01000
MOUSEEVENTF_ABSOLUTE = 0x8000
MOUSEEVENTF_VIRTUALDESK = 0x4000

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("union", _INPUT_UNION)]


class POINT(ctypes.Structure):
    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]


class RECT(ctypes.Structure):
    _fields_ = [
        ("left", wintypes.LONG),
        ("top", wintypes.LONG),
        ("right", wintypes.LONG),
        ("bottom", wintypes.LONG),
    ]


VK_MAP: dict[str, int] = {
    "backspace": 0x08, "bs": 0x08,
    "tab": 0x09,
    "enter": 0x0D, "return": 0x0D,
    "shift": 0x10, "lshift": 0xA0, "rshift": 0xA1,
    "ctrl": 0x11, "control": 0x11, "lctrl": 0xA2, "rctrl": 0xA3,
    "alt": 0x12, "menu": 0x12, "lalt": 0xA4, "ralt": 0xA5,
    "pause": 0x13, "capslock": 0x14,
    "esc": 0x1B, "escape": 0x1B,
    "space": 0x20,
    "pageup": 0x21, "pgup": 0x21,
    "pagedown": 0x22, "pgdn": 0x22,
    "end": 0x23, "home": 0x24,
    "left": 0x25, "up": 0x26, "right": 0x27, "down": 0x28,
    "printscreen": 0x2C, "prtsc": 0x2C,
    "insert": 0x2D, "ins": 0x2D,
    "delete": 0x2E, "del": 0x2E,
    "win": 0x5B, "lwin": 0x5B, "meta": 0x5B, "cmd": 0x5B, "rwin": 0x5C,
    "apps": 0x5D,
    "f1": 0x70, "f2": 0x71, "f3": 0x72, "f4": 0x73,
    "f5": 0x74, "f6": 0x75, "f7": 0x76, "f8": 0x77,
    "f9": 0x78, "f10": 0x79, "f11": 0x7A, "f12": 0x7B,
    "numlock": 0x90, "scrolllock": 0x91,
    "volumemute": 0xAD, "volumedown": 0xAE, "volumeup": 0xAF,
    "playpause": 0xB3,
    ";": 0xBA, "=": 0xBB, ",": 0xBC, "-": 0xBD, ".": 0xBE, "/": 0xBF,
    "`": 0xC0, "[": 0xDB, "\\": 0xDC, "]": 0xDD, "'": 0xDE,
}
for _c in "abcdefghijklmnopqrstuvwxyz":
    VK_MAP[_c] = ord(_c.upper())
for _d in "0123456789":
    VK_MAP[_d] = ord(_d)

EXTENDED_VKS = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B, 0x5C}


def get_screen_size() -> tuple[int, int]:
    w = int(user32.GetSystemMetrics(0))
    h = int(user32.GetSystemMetrics(1))
    return w, h


def get_cursor_pos() -> tuple[int, int]:
    pt = POINT()
    user32.GetCursorPos(ctypes.byref(pt))
    return int(pt.x), int(pt.y)


def check_failsafe(no_failsafe: bool = False) -> None:
    if no_failsafe:
        return
    x, y = get_cursor_pos()
    if x <= 3 and y <= 3:
        raise RuntimeError("FAILSAFE: 鼠标当前位于屏幕左上角安全中止区 (0,0)，已紧急停止操控。")


def send_inputs(inputs: list[INPUT]) -> None:
    if not inputs:
        return
    arr = (INPUT * len(inputs))(*inputs)
    user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def move_cursor(x: int, y: int, duration: float = 0.0, no_failsafe: bool = False) -> None:
    check_failsafe(no_failsafe)
    if duration <= 0.01:
        user32.SetCursorPos(int(x), int(y))
        return
    sx, sy = get_cursor_pos()
    steps = max(4, min(40, int(duration * 60)))
    for i in range(1, steps + 1):
        check_failsafe(no_failsafe)
        t = i / steps
        # 平滑缓动
        ease = t * t * (3.0 - 2.0 * t)
        nx = int(round(sx + (x - sx) * ease))
        ny = int(round(sy + (y - sy) * ease))
        user32.SetCursorPos(nx, ny)
        time.sleep(duration / steps)


def mouse_button(button: str, down: bool) -> None:
    flags_map = {
        ("left", True): MOUSEEVENTF_LEFTDOWN,
        ("left", False): MOUSEEVENTF_LEFTUP,
        ("right", True): MOUSEEVENTF_RIGHTDOWN,
        ("right", False): MOUSEEVENTF_RIGHTUP,
        ("middle", True): MOUSEEVENTF_MIDDLEDOWN,
        ("middle", False): MOUSEEVENTF_MIDDLEUP,
    }
    flag = flags_map.get((button, down))
    if not flag:
        raise ValueError(f"不支持的鼠标按键: {button}")
    inp = INPUT(type=INPUT_MOUSE)
    inp.union.mi = MOUSEINPUT(0, 0, 0, flag, 0, 0)
    send_inputs([inp])


def key_vk_event(vk: int, key_up: bool = False) -> INPUT:
    flags = 0
    if vk in EXTENDED_VKS:
        flags |= KEYEVENTF_EXTENDEDKEY
    if key_up:
        flags |= KEYEVENTF_KEYUP
    inp = INPUT(type=INPUT_KEYBOARD)
    inp.union.ki = KEYBDINPUT(vk, 0, flags, 0, 0)
    return inp


def resolve_vk(key_name: str) -> int:
    k = key_name.strip().lower()
    if k in VK_MAP:
        return VK_MAP[k]
    raise ValueError(f"未知按键名: {key_name}")


def send_hotkey(combo: str, no_failsafe: bool = False) -> None:
    check_failsafe(no_failsafe)
    parts = [p.strip() for p in combo.split("+") if p.strip()]
    if not parts:
        raise ValueError("快捷键组合不能为空")
    vks = [resolve_vk(p) for p in parts]
    events: list[INPUT] = []
    for vk in vks:
        events.append(key_vk_event(vk, key_up=False))
    send_inputs(events)
    time.sleep(0.04)
    up_events = [key_vk_event(vk, key_up=True) for vk in reversed(vks)]
    send_inputs(up_events)


def set_clipboard_text(text: str) -> None:
    CF_UNICODETEXT = 13
    GMEM_MOVEABLE = 0x0002
    data = text.encode("utf-16-le") + b"\x00\x00"
    for _ in range(5):
        if user32.OpenClipboard(0):
            break
        time.sleep(0.03)
    else:
        raise RuntimeError("无法打开 Windows 剪贴板")
    try:
        user32.EmptyClipboard()
        h_mem = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
        if not h_mem:
            raise RuntimeError("GlobalAlloc 分配剪贴板内存失败")
        ptr = kernel32.GlobalLock(h_mem)
        try:
            ctypes.memmove(ptr, data, len(data))
        finally:
            kernel32.GlobalUnlock(h_mem)
        user32.SetClipboardData(CF_UNICODETEXT, h_mem)
    finally:
        user32.CloseClipboard()


def send_unicode_text(text: str, no_failsafe: bool = False) -> None:
    check_failsafe(no_failsafe)
    for ch in text:
        if ch == "\n":
            send_inputs([key_vk_event(0x0D, False), key_vk_event(0x0D, True)])
            time.sleep(0.01)
            continue
        if ch == "\r":
            continue
        code = ord(ch)
        down = INPUT(type=INPUT_KEYBOARD)
        down.union.ki = KEYBDINPUT(0, code, KEYEVENTF_UNICODE, 0, 0)
        up = INPUT(type=INPUT_KEYBOARD)
        up.union.ki = KEYBDINPUT(0, code, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, 0, 0)
        send_inputs([down, up])
        time.sleep(0.005)


def get_process_name(pid: int) -> str:
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(512)
        size = wintypes.DWORD(512)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return os.path.basename(buf.value)
        return ""
    finally:
        kernel32.CloseHandle(h)


def get_active_window_info() -> dict:
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return {"hwnd": 0, "title": "", "process": "", "rect": None}
    length = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    pid = wintypes.DWORD(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    r = RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    return {
        "hwnd": int(hwnd),
        "title": buf.value,
        "process": get_process_name(int(pid.value)),
        "rect": {"x": r.left, "y": r.top, "w": r.right - r.left, "h": r.bottom - r.top},
    }


def list_windows(filter_text: str = "") -> list[dict]:
    active_hwnd = int(user32.GetForegroundWindow() or 0)
    results: list[dict] = []
    q = filter_text.strip().lower()

    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def callback(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip()
        if not title:
            return True
        r = RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        w, h = r.right - r.left, r.bottom - r.top
        if w < 50 or h < 30:
            return True
        pid = wintypes.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        proc = get_process_name(int(pid.value))
        if q and (q not in title.lower() and q not in proc.lower()):
            return True
        results.append({
            "hwnd": int(hwnd),
            "title": title,
            "process": proc,
            "active": int(hwnd) == active_hwnd,
            "minimized": bool(user32.IsIconic(hwnd)),
            "rect": {"x": int(r.left), "y": int(r.top), "w": int(w), "h": int(h)},
        })
        return True

    user32.EnumWindows(WNDENUMPROC(callback), 0)
    return results


def focus_window_by_query(query: str) -> dict:
    wins = list_windows(query)
    if not wins:
        raise RuntimeError(f"未找到匹配的可见窗口: {query}")
    target = wins[0]
    hwnd = target["hwnd"]
    SW_RESTORE = 9
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, SW_RESTORE)
    fg = user32.GetForegroundWindow()
    fg_tid = user32.GetWindowThreadProcessId(fg, None) if fg else 0
    cur_tid = kernel32.GetCurrentThreadId()
    if fg_tid and fg_tid != cur_tid:
        user32.AttachThreadInput(cur_tid, fg_tid, True)
    try:
        user32.BringWindowToTop(hwnd)
        user32.SetForegroundWindow(hwnd)
    finally:
        if fg_tid and fg_tid != cur_tid:
            user32.AttachThreadInput(cur_tid, fg_tid, False)
    time.sleep(0.12)
    return target


def default_screenshot_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home())
    out_dir = Path(base) / "Mind" / "computer-use"
    out_dir.mkdir(parents=True, exist_ok=True)
    # 清理旧截图，保留最近 12 张
    try:
        files = sorted(out_dir.glob("screen_*.png"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in files[12:]:
            old.unlink(missing_ok=True)
    except Exception:
        pass
    return out_dir


def take_screenshot(
    out_path: str | None,
    grid: bool = False,
    grid_step: int = 200,
    scale: float = 1.0,
    window_query: str | None = None,
) -> dict:
    if not HAS_PIL:
        raise RuntimeError("当前 Python 环境缺少 Pillow (PIL)，无法截屏")

    bbox = None
    origin_x, origin_y = 0, 0
    matched_win = None
    if window_query:
        matched_win = focus_window_by_query(window_query)
        r = matched_win["rect"]
        bbox = (r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])
        origin_x, origin_y = r["x"], r["y"]

    img = ImageGrab.grab(bbox=bbox, all_screens=False)
    orig_w, orig_h = img.size

    if scale and 0.2 <= scale < 0.99:
        new_w = max(1, int(round(orig_w * scale)))
        new_h = max(1, int(round(orig_h * scale)))
        img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
    else:
        scale = 1.0

    if grid:
        img = img.convert("RGBA")
        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        w, h = img.size
        step = max(50, int(grid_step))
        try:
            font = ImageFont.truetype("C:\\Windows\\Fonts\\consola.ttf", 14)
        except Exception:
            font = ImageFont.load_default()

        # 竖线 (X 物理像素坐标)
        for px in range(0, orig_w, step):
            dx = int(round(px * scale))
            draw.line([(dx, 0), (dx, h)], fill=(255, 70, 70, 120), width=1)
            label = str(origin_x + px)
            draw.rectangle([(dx + 2, 2), (dx + 46, 20)], fill=(0, 0, 0, 185))
            draw.text((dx + 4, 3), label, fill=(255, 235, 80, 255), font=font)

        # 横线 (Y 物理像素坐标)
        for py in range(0, orig_h, step):
            dy = int(round(py * scale))
            draw.line([(0, dy), (w, dy)], fill=(255, 70, 70, 120), width=1)
            if py > 0:
                label = str(origin_y + py)
                draw.rectangle([(2, dy + 2), (46, dy + 20)], fill=(0, 0, 0, 185))
                draw.text((4, dy + 3), label, fill=(255, 235, 80, 255), font=font)

        # 标注当前鼠标光标位置（绿色十字准星）
        cx, cy = get_cursor_pos()
        if origin_x <= cx <= origin_x + orig_w and origin_y <= cy <= origin_y + orig_h:
            mx = int(round((cx - origin_x) * scale))
            my = int(round((cy - origin_y) * scale))
            draw.ellipse([(mx - 8, my - 8), (mx + 8, my + 8)], outline=(0, 255, 140, 240), width=2)
            draw.line([(mx - 14, my), (mx + 14, my)], fill=(0, 255, 140, 240), width=2)
            draw.line([(mx, my - 14), (mx, my + 14)], fill=(0, 255, 140, 240), width=2)

        img = Image.alpha_composite(img, overlay).convert("RGB")

    if out_path:
        target_path = Path(out_path)
        target_path.parent.mkdir(parents=True, exist_ok=True)
    else:
        ts = time.strftime("%Y%m%d_%H%M%S")
        target_path = default_screenshot_dir() / f"screen_{ts}_{int((time.time() % 1) * 1000):03d}.png"

    img.save(str(target_path), format="PNG", optimize=True)
    return {
        "ok": True,
        "path": str(target_path),
        "screenWidth": orig_w,
        "screenHeight": orig_h,
        "imageWidth": img.size[0],
        "imageHeight": img.size[1],
        "scale": scale,
        "grid": grid,
        "gridStep": grid_step if grid else None,
        "cursor": list(get_cursor_pos()),
        "window": matched_win,
    }


def emit(data: dict, as_json: bool) -> None:
    if as_json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    else:
        print(json.dumps(data, ensure_ascii=False))


def main() -> int:
    parser = argparse.ArgumentParser(prog="computer-cli", description="Mind Windows Computer Use CLI")
    parser.add_argument("--json", action="store_true", help="格式化 JSON 输出")
    parser.add_argument("--no-failsafe", action="store_true", help="关闭左上角安全中止检测")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="检查 Computer Use 引擎状态")
    sub.add_parser("screen-info", help="获取屏幕分辨率、光标位置与当前焦点窗口")

    p_shot = sub.add_parser("screenshot", help="截取桌面或指定窗口截图")
    p_shot.add_argument("--out", default="", help="输出图片路径（默认保存到 %LOCALAPPDATA%\\Mind\\computer-use）")
    p_shot.add_argument("--grid", action="store_true", help="叠加物理像素坐标网格，便于精准定位")
    p_shot.add_argument("--grid-step", type=int, default=200, help="网格间距（像素，默认 200）")
    p_shot.add_argument("--scale", type=float, default=1.0, help="缩放比例（如 0.75，网格标注仍为真实坐标）")
    p_shot.add_argument("--window", default="", help="仅截取指定标题/进程名的窗口")

    p_wins = sub.add_parser("windows", help="列出当前桌面所有可见窗口")
    p_wins.add_argument("--filter", default="", help="按标题或进程名过滤")

    p_focus = sub.add_parser("focus-window", help="将指定窗口恢复并置于最前")
    p_focus.add_argument("query", help="窗口标题或进程名关键词")

    p_move = sub.add_parser("move", help="移动鼠标到指定坐标")
    p_move.add_argument("x", type=int)
    p_move.add_argument("y", type=int)
    p_move.add_argument("--duration", type=float, default=0.12)

    p_click = sub.add_parser("click", help="在指定坐标点击鼠标")
    p_click.add_argument("x", type=int, nargs="?", default=None)
    p_click.add_argument("y", type=int, nargs="?", default=None)
    p_click.add_argument("--button", choices=["left", "right", "middle"], default="left")
    p_click.add_argument("--double", action="store_true")
    p_click.add_argument("--triple", action="store_true")
    p_click.add_argument("--duration", type=float, default=0.08)

    p_drag = sub.add_parser("drag", help="从 (x1, y1) 拖拽到 (x2, y2)")
    p_drag.add_argument("x1", type=int)
    p_drag.add_argument("y1", type=int)
    p_drag.add_argument("x2", type=int)
    p_drag.add_argument("y2", type=int)
    p_drag.add_argument("--button", choices=["left", "right"], default="left")
    p_drag.add_argument("--duration", type=float, default=0.25)

    p_scroll = sub.add_parser("scroll", help="滚动鼠标滚轮（正数向上，负数向下）")
    p_scroll.add_argument("clicks", type=int)
    p_scroll.add_argument("--x", type=int, default=None)
    p_scroll.add_argument("--y", type=int, default=None)
    p_scroll.add_argument("--horizontal", action="store_true")

    p_type = sub.add_parser("type", help="输入文本（100% 支持中文与多行）")
    p_type.add_argument("--text", default=None)
    p_type.add_argument("--text-file", default=None)
    p_type.add_argument("--mode", choices=["auto", "clipboard", "unicode"], default="auto")
    p_type.add_argument("--enter", action="store_true", help="输入后自动按回车")

    p_press = sub.add_parser("press", help="按下单个按键")
    p_press.add_argument("key")
    p_press.add_argument("--times", type=int, default=1)

    p_hotkey = sub.add_parser("hotkey", help="按下组合快捷键，如 ctrl+c / alt+tab / win+d")
    p_hotkey.add_argument("combo")

    p_wait = sub.add_parser("wait", help="等待指定毫秒数")
    p_wait.add_argument("ms", type=int)

    args = parser.parse_args()
    nf = bool(args.no_failsafe)

    try:
        if args.cmd == "status":
            w, h = get_screen_size()
            cx, cy = get_cursor_pos()
            emit({
                "ok": True,
                "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
                "screen": {"width": w, "height": h},
                "cursor": {"x": cx, "y": cy},
                "activeWindow": get_active_window_info(),
                "engines": {
                    "screenshot": HAS_PIL,
                    "mouseKeyboard": True,
                    "win32": HAS_WIN32,
                },
            }, args.json)
            return 0

        if args.cmd == "screen-info":
            w, h = get_screen_size()
            cx, cy = get_cursor_pos()
            emit({
                "ok": True,
                "screen": {"width": w, "height": h},
                "cursor": {"x": cx, "y": cy},
                "activeWindow": get_active_window_info(),
            }, args.json)
            return 0

        if args.cmd == "screenshot":
            res = take_screenshot(
                out_path=args.out or None,
                grid=bool(args.grid),
                grid_step=args.grid_step,
                scale=args.scale,
                window_query=args.window or None,
            )
            emit(res, args.json)
            return 0

        if args.cmd == "windows":
            wins = list_windows(args.filter)
            emit({"ok": True, "count": len(wins), "windows": wins}, args.json)
            return 0

        if args.cmd == "focus-window":
            win = focus_window_by_query(args.query)
            emit({"ok": True, "window": win}, args.json)
            return 0

        if args.cmd == "move":
            move_cursor(args.x, args.y, duration=args.duration, no_failsafe=nf)
            emit({"ok": True, "action": "move", "x": args.x, "y": args.y}, args.json)
            return 0

        if args.cmd == "click":
            if args.x is not None and args.y is not None:
                move_cursor(args.x, args.y, duration=args.duration, no_failsafe=nf)
            else:
                check_failsafe(nf)
            cx, cy = get_cursor_pos()
            count = 3 if args.triple else 2 if args.double else 1
            for i in range(count):
                mouse_button(args.button, True)
                time.sleep(0.03)
                mouse_button(args.button, False)
                if i < count - 1:
                    time.sleep(0.06)
            emit({"ok": True, "action": "click", "x": cx, "y": cy, "button": args.button, "count": count}, args.json)
            return 0

        if args.cmd == "drag":
            move_cursor(args.x1, args.y1, duration=0.06, no_failsafe=nf)
            mouse_button(args.button, True)
            time.sleep(0.05)
            move_cursor(args.x2, args.y2, duration=args.duration, no_failsafe=nf)
            time.sleep(0.04)
            mouse_button(args.button, False)
            emit({
                "ok": True,
                "action": "drag",
                "from": [args.x1, args.y1],
                "to": [args.x2, args.y2],
                "button": args.button,
            }, args.json)
            return 0

        if args.cmd == "scroll":
            if args.x is not None and args.y is not None:
                move_cursor(args.x, args.y, duration=0.05, no_failsafe=nf)
            else:
                check_failsafe(nf)
            delta = int(args.clicks) * 120
            flag = MOUSEEVENTF_HWHEEL if args.horizontal else MOUSEEVENTF_WHEEL
            inp = INPUT(type=INPUT_MOUSE)
            inp.union.mi = MOUSEINPUT(0, 0, ctypes.c_uint32(delta).value, flag, 0, 0)
            send_inputs([inp])
            emit({"ok": True, "action": "scroll", "clicks": args.clicks, "horizontal": args.horizontal}, args.json)
            return 0

        if args.cmd == "type":
            text = args.text
            if args.text_file:
                text = Path(args.text_file).read_text(encoding="utf-8-sig")
            if text is None:
                raise ValueError("请提供 --text 或 --text-file")
            check_failsafe(nf)
            mode = args.mode
            if mode == "auto":
                mode = "clipboard" if ("\n" in text or len(text) > 30) else "unicode"
            if mode == "clipboard":
                set_clipboard_text(text)
                time.sleep(0.05)
                send_hotkey("ctrl+v", no_failsafe=nf)
            else:
                send_unicode_text(text, no_failsafe=nf)
            if args.enter:
                time.sleep(0.05)
                send_inputs([key_vk_event(0x0D, False), key_vk_event(0x0D, True)])
            emit({"ok": True, "action": "type", "length": len(text), "mode": mode, "enter": args.enter}, args.json)
            return 0

        if args.cmd == "press":
            check_failsafe(nf)
            vk = resolve_vk(args.key)
            for _ in range(max(1, args.times)):
                send_inputs([key_vk_event(vk, False), key_vk_event(vk, True)])
                time.sleep(0.03)
            emit({"ok": True, "action": "press", "key": args.key, "times": args.times}, args.json)
            return 0

        if args.cmd == "hotkey":
            send_hotkey(args.combo, no_failsafe=nf)
            emit({"ok": True, "action": "hotkey", "combo": args.combo}, args.json)
            return 0

        if args.cmd == "wait":
            time.sleep(max(0, args.ms) / 1000.0)
            emit({"ok": True, "action": "wait", "ms": args.ms}, args.json)
            return 0

        return 1
    except Exception as exc:
        emit({"ok": False, "error": str(exc)}, args.json)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
