Unicode true
!include MUI2.nsh
Name "Blue Cench"
OutFile "${OUT}/BlueCenchChat-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Blue Cench"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "${ROOT}/desktop/icon.ico"
!define MUI_UNICON "${ROOT}/desktop/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Blue Cench.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Blue Cench"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\BlueCench"
Section
  nsExec::Exec 'taskkill /IM "Blue Cench.exe" /F'
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "${APP}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Blue Cench.lnk" "$INSTDIR\Blue Cench.exe"
  CreateShortcut "$DESKTOP\Blue Cench.lnk" "$INSTDIR\Blue Cench.exe"
  WriteRegStr HKCU "${UN}" "DisplayName" "Blue Cench"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\Blue Cench.exe"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall" ; chats and accounts in AppData stay, so a new install finds them again
  nsExec::Exec 'taskkill /IM "Blue Cench.exe" /F'
  Delete "$SMPROGRAMS\Blue Cench.lnk"
  Delete "$DESKTOP\Blue Cench.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\Blue Cench"
  DeleteRegKey HKCU "${UN}"
SectionEnd
