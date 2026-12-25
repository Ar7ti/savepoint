; The older installer (build/linux.nsi) left its own entry in Installed apps. Remove it so there is only one.
!macro customInstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Savepoint"
  Delete "$INSTDIR\Uninstall.exe"
!macroend
