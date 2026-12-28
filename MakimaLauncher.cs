using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace MakimaCompanionApp
{
    public class LauncherForm : Form
    {
        private readonly string _baseDir;
        private readonly string _botDir;
        private readonly string _envPath;
        private readonly string _bridgeScript;
        private readonly string _petDir;

        private HttpListener _httpListener;
        private Thread _httpThread;
        private volatile bool _webRunning;
        private readonly int _webPort = 8000;

        private Process _botProc;
        private Process _bridgeProc;
        private Process _petProc;

        private Label _botStatusLbl;
        private Label _webStatusLbl;
        private Label _bridgeStatusLbl;
        private Button _btnBotToggle;
        private Button _btnWebToggle;
        private Button _btnBridgeToggle;
        private Button _btnPetToggle;
        private TextBox _logBox;
        private NotifyIcon _trayIcon;
        private bool _forceClose = false;

        private const string CurrentVersion = "v1.2.2";
        private const string LiveSiteUrl = "https://ammejak.github.io/makima-san/";
        private const string LatestReleaseApiUrl = "https://api.github.com/repos/ammejak/makima-san/releases/latest";
        private const string ReleasesPageUrl = "https://github.com/ammejak/makima-san/releases/latest";

        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".js", "application/javascript; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".wasm", "application/wasm" },
            { ".png", "image/png" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".svg", "image/svg+xml" },
            { ".psd", "application/octet-stream" },
            { ".brs1", "application/octet-stream" },
            { ".lzma", "application/octet-stream" },
            { ".data", "application/octet-stream" },
            { ".binarypb", "application/octet-stream" },
            { ".mp3", "audio/mpeg" },
            { ".wav", "audio/wav" },
            { ".ico", "image/x-icon" },
            { ".md", "text/markdown; charset=utf-8" }
        };

        public LauncherForm()
        {
            _baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            _botDir = Path.Combine(_baseDir, "discord-bot");
            _envPath = Path.Combine(_botDir, ".env");
            _bridgeScript = Path.Combine(_baseDir, "local-bridge", "bridge.js");
            _petDir = Path.Combine(_baseDir, "desktop-pet");

            Text = "Makima-san · Local Desktop Suite";
            Size = new Size(820, 640);
            MinimumSize = new Size(740, 540);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 10, 16);
            ForeColor = Color.FromArgb(255, 244, 232);
            Font = new Font("Segoe UI", 9.5f);

            Icon appIcon = CreateMakimaEyeIcon();
            Icon = appIcon;

            BuildUI();
            BuildTray(appIcon);

            FormClosing += OnFormClosing;
            Shown += (s, e) =>
            {
                AppendLog("Makima-san Local Desktop Suite ready.");
                AppendLog("Workspace: " + _baseDir);
                AppendLog("Tip: Click 'Run Online' for GitHub Pages, or open Settings (gear icon) inside the web app to configure GitHub Gist sync.");
                CheckLocalStackAsync();
            };
        }

        private Icon CreateMakimaEyeIcon()
        {
            Bitmap bmp = new Bitmap(64, 64);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.FromArgb(28, 12, 19));
                using (Pen pOuter = new Pen(Color.FromArgb(242, 184, 102), 4f))
                    g.DrawEllipse(pOuter, 8, 8, 48, 48);
                using (Pen pMid = new Pen(Color.FromArgb(224, 90, 109), 3.2f))
                    g.DrawEllipse(pMid, 18, 18, 28, 28);
                using (Brush bCore = new SolidBrush(Color.FromArgb(242, 184, 102)))
                    g.FillEllipse(bCore, 27, 27, 10, 10);
            }
            return Icon.FromHandle(bmp.GetHicon());
        }

        private Button MakeBtn(string text, Color bg, Color fg, int minWidth = 92)
        {
            Button b = new Button
            {
                Text = text,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                MinimumSize = new Size(minWidth, 34),
                Padding = new Padding(8, 0, 8, 0),
                FlatStyle = FlatStyle.Flat,
                BackColor = bg,
                ForeColor = fg,
                Font = new Font("Segoe UI Semibold", 9f),
                Cursor = Cursors.Hand,
                Margin = new Padding(6, 4, 0, 4)
            };
            b.FlatAppearance.BorderColor = Color.FromArgb(90, 255, 207, 146);
            b.FlatAppearance.BorderSize = 1;
            return b;
        }

        private Panel MakeCard(string titleText, out Label statusLabel, string initialStatus, Color cardBg, Color muted, params Button[] buttons)
        {
            TableLayoutPanel card = new TableLayoutPanel
            {
                Dock = DockStyle.Top,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                BackColor = cardBg,
                Padding = new Padding(14, 10, 14, 10),
                Margin = new Padding(0, 0, 0, 10),
                ColumnCount = 2,
                RowCount = 1
            };
            card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            card.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            card.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            FlowLayoutPanel left = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.TopDown,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                WrapContents = false,
                Dock = DockStyle.Fill,
                Margin = new Padding(0, 2, 10, 2)
            };
            Label lblTitle = new Label
            {
                Text = titleText,
                Font = new Font("Segoe UI Semibold", 10.2f),
                ForeColor = Color.White,
                AutoSize = true,
                Margin = new Padding(0, 0, 0, 3)
            };
            statusLabel = new Label
            {
                Text = initialStatus,
                Font = new Font("Segoe UI", 9f),
                ForeColor = muted,
                AutoSize = true,
                Margin = new Padding(0)
            };
            left.Controls.Add(lblTitle);
            left.Controls.Add(statusLabel);

            FlowLayoutPanel right = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.LeftToRight,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                WrapContents = false,
                Anchor = AnchorStyles.Right,
                Margin = new Padding(0)
            };
            for (int i = 0; i < buttons.Length; i++)
            {
                right.Controls.Add(buttons[i]);
            }

            card.Controls.Add(left, 0, 0);
            card.Controls.Add(right, 1, 0);
            return card;
        }

        private void BuildUI()
        {
            Color cardBg = Color.FromArgb(30, 16, 25);
            Color gold = Color.FromArgb(255, 207, 146);
            Color crimson = Color.FromArgb(196, 52, 82);
            Color muted = Color.FromArgb(195, 175, 182);
            Color subtleBtn = Color.FromArgb(46, 26, 38);

            // Header with 1-click Run Online, Start Local & Stop All
            TableLayoutPanel header = new TableLayoutPanel
            {
                Dock = DockStyle.Top,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                Padding = new Padding(18, 12, 18, 12),
                BackColor = Color.FromArgb(25, 12, 20),
                ColumnCount = 2,
                RowCount = 1
            };
            header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            header.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            header.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            FlowLayoutPanel titleStack = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.TopDown,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                WrapContents = false,
                Margin = new Padding(0)
            };
            Label title = new Label
            {
                Text = "MAKIMA-SAN · DESKTOP & ONLINE SUITE",
                Font = new Font("Segoe UI Semibold", 13f),
                ForeColor = gold,
                AutoSize = true,
                Margin = new Padding(0, 0, 0, 2)
            };
            Label sub = new Label
            {
                Text = "Online PWA · Built-in Server · Multi-LLM / Beras-TTS · MCP Bridge · Discord Bot · Desktop Pet",
                Font = new Font("Segoe UI", 8.6f),
                ForeColor = muted,
                AutoSize = true,
                Margin = new Padding(0)
            };
            titleStack.Controls.Add(title);
            titleStack.Controls.Add(sub);

            FlowLayoutPanel headBtns = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.LeftToRight,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                WrapContents = false,
                Anchor = AnchorStyles.Right,
                Margin = new Padding(10, 4, 0, 0)
            };
            Button btnUpdate = MakeBtn("Update", subtleBtn, gold, 76);
            btnUpdate.Click += (s, e) => CheckForUpdatesAsync();
            Button btnRunOnline = MakeBtn("Run Online", Color.FromArgb(34, 62, 50), Color.FromArgb(167, 243, 208), 96);
            btnRunOnline.Click += (s, e) => OpenUrl(LiveSiteUrl);
            Button btnStartLocal = MakeBtn("Start Local", gold, Color.FromArgb(26, 12, 18), 98);
            btnStartLocal.Click += (s, e) => StartAllLocal();
            Button btnStopAll = MakeBtn("Stop All", subtleBtn, Color.FromArgb(252, 165, 165), 82);
            btnStopAll.Click += (s, e) => StopAllServices();
            headBtns.Controls.Add(btnUpdate);
            headBtns.Controls.Add(btnRunOnline);
            headBtns.Controls.Add(btnStartLocal);
            headBtns.Controls.Add(btnStopAll);

            header.Controls.Add(titleStack, 0, 0);
            header.Controls.Add(headBtns, 1, 0);

            // Cards container (TableLayoutPanel ensures zero horizontal clipping at any Windows DPI)
            TableLayoutPanel controls = new TableLayoutPanel
            {
                Dock = DockStyle.Top,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                Padding = new Padding(18, 12, 18, 4),
                ColumnCount = 1,
                RowCount = 3
            };
            controls.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            controls.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            controls.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            controls.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            // Card 1: Embedded Local Web Server & Online Site
            _btnWebToggle = MakeBtn("Start Web", Color.FromArgb(62, 42, 74), Color.White, 92);
            _btnWebToggle.Click += (s, e) => ToggleWeb();
            Button btnLocalOpen = MakeBtn("Open Local", subtleBtn, Color.White, 92);
            btnLocalOpen.Click += (s, e) => { if (!_webRunning) StartWebServer(); OpenUrl("http://127.0.0.1:" + _webPort + "/?companion=1"); };
            Button btnObsOverlay = MakeBtn("OBS Overlay", subtleBtn, gold, 96);
            btnObsOverlay.Click += (s, e) => { if (!_webRunning) StartWebServer(); OpenUrl("http://127.0.0.1:" + _webPort + "/?companion=1&overlay=1"); };
            Button btnLive = MakeBtn("Live Site", subtleBtn, Color.FromArgb(167, 243, 208), 82);
            btnLive.Click += (s, e) => OpenUrl(LiveSiteUrl);
            Panel webCard = MakeCard(
                "Makima-san 2.5D Companion (Web & OBS)",
                out _webStatusLbl,
                "● Stopped (zero-overhead native server)",
                cardBg,
                muted,
                _btnWebToggle, btnLocalOpen, btnObsOverlay, btnLive
            );

            // Card 2: Offline MCP / TTS Bridge & Desktop Pet
            _btnBridgeToggle = MakeBtn("Start Bridge", subtleBtn, gold, 96);
            _btnBridgeToggle.Click += (s, e) => ToggleBridge();
            _btnPetToggle = MakeBtn("Desktop Pet", crimson, Color.White, 98);
            _btnPetToggle.Click += (s, e) => TogglePet();
            Button btnCheck = MakeBtn("Check Local", subtleBtn, muted, 92);
            btnCheck.Click += (s, e) => CheckLocalStackAsync();
            Panel petCard = MakeCard(
                "Offline TTS / MCP Bridge & Desktop Pet",
                out _bridgeStatusLbl,
                "● Bridge stopped · Pet closed",
                cardBg,
                muted,
                _btnBridgeToggle, _btnPetToggle, btnCheck
            );

            // Card 3: Discord Bot & Gist Sync Config
            _btnBotToggle = MakeBtn("Start Bot", crimson, Color.White, 96);
            _btnBotToggle.Click += (s, e) => ToggleBot();
            Button btnEnv = MakeBtn("Gist / .env", subtleBtn, gold, 92);
            btnEnv.Click += (s, e) => OpenEnvFile();
            Panel botCard = MakeCard(
                "Discord Voice, Slash Commands & Gist Sync Bot",
                out _botStatusLbl,
                "● Offline",
                cardBg,
                muted,
                _btnBotToggle, btnEnv
            );

            controls.Controls.Add(webCard, 0, 0);
            controls.Controls.Add(petCard, 0, 1);
            controls.Controls.Add(botCard, 0, 2);

            // Log area
            Panel logWrap = new Panel { Dock = DockStyle.Fill, Padding = new Padding(18, 4, 18, 14) };
            Label logLbl = new Label { Text = "LIVE ACTIVITY LOG", Dock = DockStyle.Top, Height = 20, Font = new Font("Segoe UI Semibold", 8.5f), ForeColor = gold };
            _logBox = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(13, 7, 12),
                ForeColor = Color.FromArgb(236, 224, 228),
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 9f)
            };
            logWrap.Controls.Add(_logBox);
            logWrap.Controls.Add(logLbl);

            Controls.Add(logWrap);
            Controls.Add(controls);
            Controls.Add(header);
        }

        private void BuildTray(Icon appIcon)
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("Open Launcher", null, (s, e) => RestoreFromTray());
            menu.Items.Add("Run Online (GitHub Pages)", null, (s, e) => OpenUrl(LiveSiteUrl));
            menu.Items.Add("Check for Updates", null, (s, e) => CheckForUpdatesAsync());
            menu.Items.Add("Start Local Stack", null, (s, e) => StartAllLocal());
            menu.Items.Add("Open Local Companion", null, (s, e) => OpenUrl("http://127.0.0.1:" + _webPort + "/?companion=1"));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit Makima-san", null, (s, e) =>
            {
                _forceClose = true;
                Close();
            });

            _trayIcon = new NotifyIcon
            {
                Icon = appIcon,
                Text = "Makima-san · Desktop Suite",
                Visible = true,
                ContextMenuStrip = menu
            };
            _trayIcon.DoubleClick += (s, e) => RestoreFromTray();
        }

        private void RestoreFromTray()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        private void AppendLog(string line)
        {
            if (string.IsNullOrWhiteSpace(line)) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<string>(AppendLog), line); } catch { }
                return;
            }
            if (_logBox.TextLength > 32000) _logBox.Clear();
            string stamp = DateTime.Now.ToString("HH:mm:ss");
            _logBox.AppendText("[" + stamp + "] " + line + Environment.NewLine);
        }

        // ---------- Native Embedded HTTP Static Server (Zero PowerShell Overhead) ----------
        private void StartWebServer()
        {
            if (_webRunning) return;
            try
            {
                _httpListener = new HttpListener();
                _httpListener.Prefixes.Add("http://127.0.0.1:" + _webPort + "/");
                _httpListener.Start();
                _webRunning = true;

                _httpThread = new Thread(HttpAcceptLoop) { IsBackground = true };
                _httpThread.Start();

                UpdateWebUi(true);
                AppendLog("Built-in Web Server started at http://127.0.0.1:" + _webPort + "/?companion=1");
            }
            catch (Exception ex)
            {
                _webRunning = false;
                UpdateWebUi(false);
                AppendLog("Web Server failed (port " + _webPort + " may already be in use): " + ex.Message);
            }
        }

        private void StopWebServer()
        {
            _webRunning = false;
            try { if (_httpListener != null) { _httpListener.Stop(); _httpListener.Close(); } } catch { }
            _httpListener = null;
            UpdateWebUi(false);
            AppendLog("Built-in Web Server stopped.");
        }

        private void HttpAcceptLoop()
        {
            while (_webRunning && _httpListener != null)
            {
                try
                {
                    HttpListenerContext ctx = _httpListener.GetContext();
                    ThreadPool.QueueUserWorkItem(_ => HandleHttpRequest(ctx));
                }
                catch
                {
                    if (!_webRunning) break;
                }
            }
        }

        private static bool IsBlockedHttpPath(string rel)
        {
            string norm = rel.Replace('/', '\\').TrimStart('\\');
            string[] parts = norm.Split('\\');
            for (int i = 0; i < parts.Length; i++)
            {
                string seg = parts[i];
                if (seg.StartsWith(".", StringComparison.Ordinal)) return true; // .env, .git, etc.
            }
            if (norm.StartsWith("discord-bot\\", StringComparison.OrdinalIgnoreCase) ||
                norm.StartsWith("local-bridge\\", StringComparison.OrdinalIgnoreCase) ||
                norm.StartsWith("desktop-pet\\", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
            string file = Path.GetFileName(norm);
            if (file.Equals("memory.json", StringComparison.OrdinalIgnoreCase) ||
                file.Equals("local_memory.json", StringComparison.OrdinalIgnoreCase) ||
                file.Equals("mcp_servers.json", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
            string ext = Path.GetExtension(norm);
            if (ext.Equals(".cs", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".bat", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".ps1", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".exe", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".env", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
            return false;
        }

        private void HandleHttpRequest(HttpListenerContext ctx)
        {
            HttpListenerResponse res = ctx.Response;
            try
            {
                string rel = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath.TrimStart('/'));
                if (string.IsNullOrWhiteSpace(rel)) rel = "index.html";
                rel = rel.Replace('/', '\\');
                if (IsBlockedHttpPath(rel))
                {
                    res.StatusCode = 403;
                    byte[] denied = Encoding.UTF8.GetBytes("403 Forbidden");
                    res.OutputStream.Write(denied, 0, denied.Length);
                    return;
                }
                string rootWithSep = _baseDir.EndsWith("\\", StringComparison.Ordinal) ? _baseDir : _baseDir + "\\";
                string full = Path.GetFullPath(Path.Combine(_baseDir, rel));

                if (!full.StartsWith(rootWithSep, StringComparison.OrdinalIgnoreCase) || !File.Exists(full))
                {
                    res.StatusCode = 404;
                    byte[] msg = Encoding.UTF8.GetBytes("404 Not Found");
                    res.OutputStream.Write(msg, 0, msg.Length);
                    return;
                }

                string ext = Path.GetExtension(full);
                string mime;
                res.ContentType = MimeTypes.TryGetValue(ext, out mime) ? mime : "application/octet-stream";
                res.AddHeader("X-Content-Type-Options", "nosniff");
                res.AddHeader("Cache-Control", ext.Equals(".psd", StringComparison.OrdinalIgnoreCase) ? "public, max-age=3600" : "no-cache");

                using (FileStream fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    res.ContentLength64 = fs.Length;
                    fs.CopyTo(res.OutputStream);
                }
            }
            catch
            {
                try { res.StatusCode = 500; } catch { }
            }
            finally
            {
                try { res.OutputStream.Close(); } catch { }
            }
        }

        private void ToggleWeb()
        {
            if (_webRunning) StopWebServer();
            else StartWebServer();
        }

        private void UpdateWebUi(bool running)
        {
            if (InvokeRequired) { try { BeginInvoke(new Action<bool>(UpdateWebUi), running); } catch { } return; }
            _webStatusLbl.Text = running ? "● Running at http://127.0.0.1:" + _webPort + "/?companion=1" : "● Stopped (zero-overhead native server)";
            _webStatusLbl.ForeColor = running ? Color.FromArgb(110, 231, 183) : Color.FromArgb(195, 175, 182);
            _btnWebToggle.Text = running ? "Stop Web" : "Start Web";
        }

        // ---------- 1-Click Local Stack & Readiness Check ----------
        private void StartAllLocal()
        {
            if (!_webRunning) StartWebServer();
            if (_bridgeProc == null || _bridgeProc.HasExited) ToggleBridge();
            OpenUrl("http://127.0.0.1:" + _webPort + "/?companion=1");
        }

        private void StopAllServices()
        {
            if (_webRunning) StopWebServer();
            StopProcess(ref _bridgeProc, "MCP Bridge");
            StopProcess(ref _botProc, "Discord Bot");
            StopProcess(ref _petProc, "Desktop Pet");
            UpdateBotUi(false);
            UpdateBridgeUi();
        }

        private bool IsPortOpen(int port)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect("127.0.0.1", port, null, null);
                    bool ok = ar.AsyncWaitHandle.WaitOne(250);
                    if (ok) { c.EndConnect(ar); return true; }
                }
            }
            catch { }
            return false;
        }

        private void CheckLocalStackAsync()
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                bool nodeOk = File.Exists(FindNodeExe());
                bool ollamaOn = IsPortOpen(11434);
                bool lmOn = IsPortOpen(1234);
                bool bridgeOn = IsPortOpen(8787);
                AppendLog("Local Check -> Node.js: " + (nodeOk ? "OK" : "Missing") +
                          " | Bridge :8787: " + (bridgeOn ? "ON" : "OFF") +
                          " | Ollama :11434: " + (ollamaOn ? "ON" : "Not running") +
                          " | LM Studio :1234: " + (lmOn ? "ON" : "Not running"));
                if (!ollamaOn && !lmOn)
                {
                    AppendLog("Tip: For 100% offline local LLM, install Ollama (winget install Ollama.Ollama) then run: ollama run llama3.2");
                }
            });
        }

        // ---------- External Child Services ----------
        private string FindNodeExe()
        {
            string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            if (File.Exists(pf)) return pf;
            return "node.exe";
        }

        private void ToggleBot()
        {
            if (_botProc != null && !_botProc.HasExited)
            {
                StopProcess(ref _botProc, "Discord Bot");
                UpdateBotUi(false);
                return;
            }
            if (!Directory.Exists(_botDir) || !File.Exists(Path.Combine(_botDir, "bot.js")))
            {
                AppendLog("ERROR: discord-bot\\bot.js not found.");
                return;
            }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "bot.js",
                    WorkingDirectory = _botDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };
                _botProc = new Process { StartInfo = psi, EnableRaisingEvents = true };
                _botProc.OutputDataReceived += (s, e) => { if (e.Data != null) AppendLog("[BOT] " + e.Data); };
                _botProc.ErrorDataReceived += (s, e) => { if (e.Data != null) AppendLog("[BOT ERR] " + e.Data); };
                _botProc.Exited += (s, e) => { AppendLog("Discord Bot stopped."); UpdateBotUi(false); };
                _botProc.Start();
                _botProc.BeginOutputReadLine();
                _botProc.BeginErrorReadLine();
                UpdateBotUi(true);
                AppendLog("Starting Makima Discord Bot...");
            }
            catch (Exception ex) { AppendLog("Failed to start Discord Bot: " + ex.Message); UpdateBotUi(false); }
        }

        private void UpdateBotUi(bool running)
        {
            if (InvokeRequired) { try { BeginInvoke(new Action<bool>(UpdateBotUi), running); } catch { } return; }
            _botStatusLbl.Text = running ? "● Online (Running in background)" : "● Offline";
            _botStatusLbl.ForeColor = running ? Color.FromArgb(110, 231, 183) : Color.FromArgb(195, 175, 182);
            _btnBotToggle.Text = running ? "Stop Bot" : "Start Bot";
            _btnBotToggle.BackColor = running ? Color.FromArgb(120, 32, 48) : Color.FromArgb(196, 52, 82);
        }

        private void ToggleBridge()
        {
            if (_bridgeProc != null && !_bridgeProc.HasExited)
            {
                StopProcess(ref _bridgeProc, "MCP Bridge");
                UpdateBridgeUi();
                return;
            }
            if (!File.Exists(_bridgeScript)) { AppendLog("ERROR: local-bridge\\bridge.js not found."); return; }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "\"" + _bridgeScript + "\"",
                    WorkingDirectory = Path.GetDirectoryName(_bridgeScript),
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                _bridgeProc = new Process { StartInfo = psi, EnableRaisingEvents = true };
                _bridgeProc.OutputDataReceived += (s, e) => { if (e.Data != null) AppendLog("[MCP] " + e.Data); };
                _bridgeProc.ErrorDataReceived += (s, e) => { if (e.Data != null) AppendLog("[MCP ERR] " + e.Data); };
                _bridgeProc.Exited += (s, e) => { AppendLog("MCP Bridge stopped."); UpdateBridgeUi(); };
                _bridgeProc.Start();
                _bridgeProc.BeginOutputReadLine();
                _bridgeProc.BeginErrorReadLine();
                UpdateBridgeUi();
            }
            catch (Exception ex) { AppendLog("Failed to start MCP Bridge: " + ex.Message); }
        }

        private void TogglePet()
        {
            if (_petProc != null && !_petProc.HasExited)
            {
                StopProcess(ref _petProc, "Desktop Pet");
                UpdateBridgeUi();
                return;
            }
            if (!_webRunning) StartWebServer();
            string electronCmd = Path.Combine(_petDir, "node_modules", ".bin", "electron.cmd");
            if (!File.Exists(electronCmd))
            {
                AppendLog("Desktop Pet Electron binary not ready yet. Opening Transparent Pet Mode in browser instead!");
                OpenUrl("http://127.0.0.1:" + _webPort + "/?companion=1&pet=1");
                return;
            }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = electronCmd,
                    Arguments = ".",
                    WorkingDirectory = _petDir,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                _petProc = new Process { StartInfo = psi, EnableRaisingEvents = true };
                _petProc.Exited += (s, e) => { AppendLog("Desktop Pet closed."); UpdateBridgeUi(); };
                _petProc.Start();
                AppendLog("Launched Transparent Desktop Pet (Ctrl+Shift+T toggles click-through).");
                UpdateBridgeUi();
            }
            catch (Exception ex) { AppendLog("Failed to launch Desktop Pet: " + ex.Message); }
        }

        private void UpdateBridgeUi()
        {
            if (InvokeRequired) { try { BeginInvoke(new Action(UpdateBridgeUi)); } catch { } return; }
            bool bOn = _bridgeProc != null && !_bridgeProc.HasExited;
            bool pOn = _petProc != null && !_petProc.HasExited;
            _bridgeStatusLbl.Text = (bOn ? "● Bridge :8787 ON" : "● Bridge stopped") + " · " + (pOn ? "Pet Running" : "Pet closed");
            _bridgeStatusLbl.ForeColor = (bOn || pOn) ? Color.FromArgb(110, 231, 183) : Color.FromArgb(195, 175, 182);
            _btnBridgeToggle.Text = bOn ? "Stop Bridge" : "Start Bridge";
            _btnPetToggle.Text = pOn ? "Close Pet" : "Desktop Pet";
        }

        private void StopProcess(ref Process proc, string label)
        {
            try
            {
                if (proc != null && !proc.HasExited)
                {
                    proc.Kill();
                    proc.WaitForExit(2000);
                    AppendLog("Stopped " + label + ".");
                }
            }
            catch { }
            finally
            {
                if (proc != null) { try { proc.Dispose(); } catch { } proc = null; }
            }
        }

        private void OpenEnvFile()
        {
            if (!File.Exists(_envPath))
            {
                string example = Path.Combine(_botDir, ".env.example");
                if (File.Exists(example)) File.Copy(example, _envPath);
            }
            try { Process.Start("notepad.exe", "\"" + _envPath + "\""); }
            catch (Exception ex) { AppendLog("Could not open .env: " + ex.Message); }
        }

        private void CheckForUpdatesAsync()
        {
            AppendLog("Checking GitHub for updates (current: " + CurrentVersion + ")...");
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls;
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(LatestReleaseApiUrl);
                    req.UserAgent = "MakimaSanLauncher/" + CurrentVersion;
                    req.Accept = "application/vnd.github+json";
                    req.Timeout = 8000;

                    string json;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        json = sr.ReadToEnd();
                    }

                    Match m = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
                    string latestTag = m.Success ? m.Groups[1].Value.Trim() : "";
                    if (string.IsNullOrEmpty(latestTag))
                    {
                        AppendLog("Could not read latest release tag. Opening Releases page...");
                        OpenUrl(ReleasesPageUrl);
                        return;
                    }

                    if (string.Equals(latestTag, CurrentVersion, StringComparison.OrdinalIgnoreCase))
                    {
                        AppendLog("Makima-san is up to date (" + CurrentVersion + ").");
                        BeginInvoke(new Action(() =>
                        {
                            MessageBox.Show(
                                "Makima-san is already up to date (" + CurrentVersion + ").",
                                "Makima-san Update",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Information
                            );
                        }));
                    }
                    else
                    {
                        AppendLog("New release available: " + latestTag + " (you have " + CurrentVersion + ").");
                        BeginInvoke(new Action(() =>
                        {
                            DialogResult r = MessageBox.Show(
                                "A new Makima-san release is available: " + latestTag + " (current: " + CurrentVersion + ").\n\nOpen the GitHub Releases page to download the latest package?",
                                "Makima-san Update Available",
                                MessageBoxButtons.YesNo,
                                MessageBoxIcon.Information
                            );
                            if (r == DialogResult.Yes) OpenUrl(ReleasesPageUrl);
                        }));
                    }
                }
                catch (Exception ex)
                {
                    AppendLog("Update check failed: " + ex.Message + " — opening Releases page.");
                    OpenUrl(ReleasesPageUrl);
                }
            });
        }

        private void OpenUrl(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (Exception ex) { AppendLog("Could not open browser: " + ex.Message); }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_forceClose && e.CloseReason == CloseReason.UserClosing &&
                (_webRunning || (_botProc != null && !_botProc.HasExited) || (_bridgeProc != null && !_bridgeProc.HasExited)))
            {
                e.Cancel = true;
                Hide();
                _trayIcon.ShowBalloonTip(2000, "Makima-san", "Running quietly in the system tray. Right-click to Exit.", ToolTipIcon.Info);
                return;
            }

            StopAllServices();
            if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); }
        }

        [STAThread]
        public static void Main()
        {
            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\MakimaSanSuiteMutex", out createdNew))
            {
                if (!createdNew)
                {
                    MessageBox.Show("Makima-san is already running (check your system tray).", "Makima-san", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new LauncherForm());
            }
        }
    }
}
