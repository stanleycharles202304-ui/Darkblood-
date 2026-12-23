Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "LogicLib.nsh"
!define PRODUCT "Xeroyo AI"
!define BIN "Xeroyo AI.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\XeroyoAI3"
Name "${PRODUCT}"
OutFile "Xeroyo-AI-3.2.0-Windows-x64-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Xeroyo AI 3"
RequestExecutionLevel user
SetCompressor /FINAL zlib
VIProductVersion 3.2.0.0
VIAddVersionKey "ProductName" "Xeroyo AI"
VIAddVersionKey "ProductVersion" "3.2.0"
VIAddVersionKey "FileVersion" "3.2.0"
VIAddVersionKey "FileDescription" "Xeroyo AI for Windows"
VIAddVersionKey "LegalCopyright" "Xeroyo"
!define MUI_ICON "xeroyo.ico"
!define MUI_UNICON "xeroyo.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Xeroyo AI 3.2"
!define MUI_WELCOMEPAGE_TEXT "This installs Xeroyo AI for your Windows account and adds Desktop and Start menu shortcuts.$\r$\n$\r$\nClose Xeroyo before installing. After setup, create an account and start chatting. Xeroyo needs an internet connection to answer."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${BIN}"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "This package needs 64-bit Windows."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "This package needs Windows 10 or later."
    Abort
  ${EndIf}
FunctionEnd
Section "Xeroyo AI"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "runtime\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Xeroyo AI.lnk" "$INSTDIR\${BIN}" "" "$INSTDIR\xeroyo.ico"
  CreateShortcut "$SMPROGRAMS\Xeroyo AI.lnk" "$INSTDIR\${BIN}" "" "$INSTDIR\xeroyo.ico"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "Xeroyo AI 3"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Xeroyo"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "3.2.0"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\xeroyo.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\Xeroyo AI.lnk"
  Delete "$SMPROGRAMS\Xeroyo AI.lnk"
  !include "installed-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
