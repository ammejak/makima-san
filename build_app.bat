@echo off
setlocal
cd /d "%~dp0"
set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo C# compiler not found at %CSC%
  exit /b 1
)
set "ICON_FLAG="
if exist "makima.ico" set "ICON_FLAG=/win32icon:makima.ico"
"%CSC%" /nologo /target:winexe /optimize+ %ICON_FLAG% /out:MakimaCompanion.exe /r:System.Windows.Forms.dll /r:System.Drawing.dll MakimaLauncher.cs
if errorlevel 1 exit /b 1
echo Built MakimaCompanion.exe successfully!
