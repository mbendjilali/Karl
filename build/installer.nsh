; Réglages propres à Karl pour l'installateur NSIS (electron-builder)

; Avant d'installer : KarlVeille tourne en permanence et verrouille son fichier -> on l'arrête
!macro customInit
  nsExec::Exec 'taskkill /IM KarlVeille.exe /F'
!macroend

; Après installation : si l'option "Ouvrir avec Dofus" est active (entrée de démarrage présente),
; on relance KarlVeille depuis le nouveau dossier
!macro customInstall
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KarlVeille"
  StrCmp $0 "" fin_veille
    Exec '"$INSTDIR\KarlVeille.exe"'
  fin_veille:
!macroend

; Désinstallation réelle (pas une mise à jour) : on arrête KarlVeille et on le retire du démarrage
!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::Exec 'taskkill /IM KarlVeille.exe /F'
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KarlVeille"
  ${endIf}
!macroend
