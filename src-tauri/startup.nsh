!macro NSIS_HOOK_POSTINSTALL
  ExecWait '"$INSTDIR\Discord Status Companion.exe" --register-startup' $0
  StrCmp $0 0 +2
  DetailPrint "Could not register startup. The companion will retry on first launch."
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  StrCmp $UpdateMode 1 +2
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Discord Status Companion"
!macroend
