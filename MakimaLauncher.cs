using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace MakimaCompanionApp
{
    public class LauncherForm : Form
    {
        private readonly string _baseDir;
        private readonly string _botDir;
        private readonly string _envPath;
        private readonly string _localServerScript;

        private Process _botProc;
        private Process _webProc;

        private Label _botStatusLbl;
        private Label _webStatusLbl;
        private Button _btnBotToggle;
        private Button _btnWebToggle;
        private TextBox _logBox;
        private NotifyIcon _trayIcon;
        private bool _forceClose = false;

        public LauncherForm()
        {
            _baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            _botDir = Path.Combine(_baseDir, "discord-bot");
            _envPath = Path.Combine(_botDir, ".env");
            _localServerScript = Path.Combine(_baseDir, "start_local.ps1");

            Text = "Makima Companion · Division 4 Launcher";
            Size = new Size(640, 490);
            MinimumSize = new Size(560, 420);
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
                AppendLog("Makima Companion Launcher ready.");
                AppendLog("Folder: " + _baseDir);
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

        private Button MakeBtn(string text, Color bg, Color fg, int width = 132)
        {
            Button b = new Button
            {
                Text = text,
                Width = width,
                Height = 34,
                FlatStyle = FlatStyle.Flat,
                BackColor = bg,
                ForeColor = fg,
                Font = new Font("Segoe UI Semibold", 9.5f),
                Cursor = Cursors.Hand,
                Margin = new Padding(0, 0, 8, 0)
            };
            b.FlatAppearance.BorderColor = Color.FromArgb(90, 255, 207, 146);
            b.FlatAppearance.BorderSize = 1;
            return b;
        }

        private void BuildUI()
        {
            Color cardBg = Color.FromArgb(30, 16, 25);
            Color gold = Color.FromArgb(255, 207, 146);
            Color crimson = Color.FromArgb(196, 52, 82);
            Color muted = Color.FromArgb(195, 175, 182);
            Color subtleBtn = Color.FromArgb(46, 26, 38);

            // Header
            Panel header = new Panel { Dock = DockStyle.Top, Height = 64, Padding = new Padding(18, 12, 18, 8), BackColor = Color.FromArgb(25, 12, 20) };
            Label title = new Label
            {
                Text = "MAKIMA · SPECIAL DIVISION 4",
                Font = new Font("Segoe UI Semibold", 13.5f),
                ForeColor = gold,
                AutoSize = true,
                Location = new Point(18, 12)
            };
            Label sub = new Label
            {
                Text = "Desktop Launcher for Local 2.5D Companion & Discord Voice Bot",
                Font = new Font("Segoe UI", 9f),
                ForeColor = muted,
                AutoSize = true,
                Location = new Point(19, 38)
            };
            header.Controls.Add(title);
            header.Controls.Add(sub);

            // Controls container
            Panel controls = new Panel { Dock = DockStyle.Top, Height = 178, Padding = new Padding(18, 10, 18, 10) };

            // Card 1: Discord Bot
            Panel botCard = new Panel
            {
                Location = new Point(18, 10),
                Size = new Size(586, 72),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                BackColor = cardBg,
                Padding = new Padding(14, 10, 14, 10)
            };
            Label botTitle = new Label { Text = "Discord Voice & Chat Bot", Font = new Font("Segoe UI Semibold", 10.5f), ForeColor = Color.White, AutoSize = true, Location = new Point(14, 12) };
            _botStatusLbl = new Label { Text = "● Offline", Font = new Font("Segoe UI", 9f), ForeColor = muted, AutoSize = true, Location = new Point(14, 38) };

            FlowLayoutPanel botBtns = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.RightToLeft,
                Dock = DockStyle.Right,
                Width = 310,
                Padding = new Padding(0, 10, 0, 0),
                WrapContents = false
            };
            Button btnEnv = MakeBtn("Edit .env", subtleBtn, gold, 96);
            btnEnv.Click += (s, e) => OpenEnvFile();
            _btnBotToggle = MakeBtn("Start Bot", crimson, Color.White, 118);
            _btnBotToggle.Click += (s, e) => ToggleBot();
            botBtns.Controls.Add(btnEnv);
            botBtns.Controls.Add(_btnBotToggle);

            botCard.Controls.Add(botBtns);
            botCard.Controls.Add(botTitle);
            botCard.Controls.Add(_botStatusLbl);

            // Card 2: Web Companion
            Panel webCard = new Panel
            {
                Location = new Point(18, 92),
                Size = new Size(586, 72),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                BackColor = cardBg,
                Padding = new Padding(14, 10, 14, 10)
            };
            Label webTitle = new Label { Text = "Makima 2.5D Web Companion", Font = new Font("Segoe UI Semibold", 10.5f), ForeColor = Color.White, AutoSize = true, Location = new Point(14, 12) };
            _webStatusLbl = new Label { Text = "● Local server stopped", Font = new Font("Segoe UI", 9f), ForeColor = muted, AutoSize = true, Location = new Point(14, 38) };

            FlowLayoutPanel webBtns = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.RightToLeft,
                Dock = DockStyle.Right,
                Width = 365,
                Padding = new Padding(0, 10, 0, 0),
                WrapContents = false
            };
            Button btnLive = MakeBtn("Live Site", subtleBtn, gold, 90);
            btnLive.Click += (s, e) => OpenUrl("https://ammejak.github.io/makima-companion/");
            Button btnLocalOpen = MakeBtn("Open Local", subtleBtn, Color.White, 100);
            btnLocalOpen.Click += (s, e) => OpenUrl("http://127.0.0.1:8000/?companion=1");
            _btnWebToggle = MakeBtn("Start Local", Color.FromArgb(62, 42, 74), Color.White, 112);
            _btnWebToggle.Click += (s, e) => ToggleWeb();
            webBtns.Controls.Add(btnLive);
            webBtns.Controls.Add(btnLocalOpen);
            webBtns.Controls.Add(_btnWebToggle);

            webCard.Controls.Add(webBtns);
            webCard.Controls.Add(webTitle);
            webCard.Controls.Add(_webStatusLbl);

            controls.Controls.Add(botCard);
            controls.Controls.Add(webCard);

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
            menu.Items.Add("Open Live Website", null, (s, e) => OpenUrl("https://ammejak.github.io/makima-companion/"));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit Makima Companion", null, (s, e) =>
            {
                _forceClose = true;
                Close();
            });

            _trayIcon = new NotifyIcon
            {
                Icon = appIcon,
                Text = "Makima Companion Launcher",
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
            string stamp = DateTime.Now.ToString("HH:mm:ss");
            _logBox.AppendText("[" + stamp + "] " + line + Environment.NewLine);
        }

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
                AppendLog("ERROR: discord-bot\\bot.js not found in " + _botDir);
                return;
            }

            string nodeExe = FindNodeExe();
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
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
                _botProc.Exited += (s, e) =>
                {
                    AppendLog("Discord Bot stopped.");
                    UpdateBotUi(false);
                };

                _botProc.Start();
                _botProc.BeginOutputReadLine();
                _botProc.BeginErrorReadLine();
                UpdateBotUi(true);
                AppendLog("Starting Makima Discord Bot...");
            }
            catch (Exception ex)
            {
                AppendLog("Failed to start Discord Bot: " + ex.Message);
                UpdateBotUi(false);
            }
        }

        private void UpdateBotUi(bool running)
        {
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<bool>(UpdateBotUi), running); } catch { }
                return;
            }
            _botStatusLbl.Text = running ? "● Online (Running in background)" : "● Offline";
            _botStatusLbl.ForeColor = running ? Color.FromArgb(110, 231, 183) : Color.FromArgb(195, 175, 182);
            _btnBotToggle.Text = running ? "Stop Bot" : "Start Bot";
            _btnBotToggle.BackColor = running ? Color.FromArgb(120, 32, 48) : Color.FromArgb(196, 52, 82);
        }

        private void ToggleWeb()
        {
            if (_webProc != null && !_webProc.HasExited)
            {
                StopProcess(ref _webProc, "Local Web Server");
                UpdateWebUi(false);
                return;
            }

            if (!File.Exists(_localServerScript))
            {
                AppendLog("ERROR: start_local.ps1 not found.");
                return;
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + _localServerScript + "\" -Port 8000 -NoBrowser",
                    WorkingDirectory = _baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                _webProc = new Process { StartInfo = psi, EnableRaisingEvents = true };
                _webProc.OutputDataReceived += (s, e) => { if (e.Data != null) AppendLog("[WEB] " + e.Data); };
                _webProc.ErrorDataReceived += (s, e) => { if (e.Data != null) AppendLog("[WEB ERR] " + e.Data); };
                _webProc.Exited += (s, e) =>
                {
                    AppendLog("Local Web Server stopped.");
                    UpdateWebUi(false);
                };

                _webProc.Start();
                _webProc.BeginOutputReadLine();
                _webProc.BeginErrorReadLine();
                UpdateWebUi(true);
                AppendLog("Local Web Server started at http://127.0.0.1:8000/?companion=1");
            }
            catch (Exception ex)
            {
                AppendLog("Failed to start Local Web Server: " + ex.Message);
                UpdateWebUi(false);
            }
        }

        private void UpdateWebUi(bool running)
        {
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<bool>(UpdateWebUi), running); } catch { }
                return;
            }
            _webStatusLbl.Text = running ? "● Running at http://127.0.0.1:8000/?companion=1" : "● Local server stopped";
            _webStatusLbl.ForeColor = running ? Color.FromArgb(110, 231, 183) : Color.FromArgb(195, 175, 182);
            _btnWebToggle.Text = running ? "Stop Local" : "Start Local";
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

        private void OpenUrl(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (Exception ex) { AppendLog("Could not open browser: " + ex.Message); }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_forceClose && e.CloseReason == CloseReason.UserClosing &&
                ((_botProc != null && !_botProc.HasExited) || (_webProc != null && !_webProc.HasExited)))
            {
                e.Cancel = true;
                Hide();
                _trayIcon.ShowBalloonTip(2000, "Makima Companion", "Still running quietly in the system tray. Right-click the tray icon to Exit.", ToolTipIcon.Info);
                return;
            }

            StopProcess(ref _botProc, "Discord Bot");
            StopProcess(ref _webProc, "Local Web Server");
            if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); }
        }

        [STAThread]
        public static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm());
        }
    }
}
