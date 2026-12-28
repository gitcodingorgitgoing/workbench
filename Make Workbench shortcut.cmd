@echo off
rem Creates "Workbench.lnk" in this folder: a shortcut that opens Workbench and has its icon.
rem Keep this file, workbench.ico and Workbench.html in the same folder.
rem Nothing is installed. If you move the folder, run this again.
setlocal DisableDelayedExpansion
set "APP_HOME=%~dp0"
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; try { $d=$env:APP_HOME.TrimEnd('\'); $i=Join-Path $d 'workbench.ico'; $p=Join-Path $d 'Workbench.html'; foreach($f in 'workbench.ico','Workbench.html'){ if(-not (Test-Path -LiteralPath (Join-Path $d $f))){ throw ($f+' was not found next to this file.') } }; $n=Join-Path $d 'Workbench.lnk'; $t=Join-Path (New-Object -ComObject Scripting.FileSystemObject).GetFolder($env:TEMP).ShortPath ('app-'+$PID+'.lnk'); $b=(New-Object -ComObject WScript.Shell).CreateShortcut($t); $b.TargetPath=$env:ComSpec; $b.Description='Workbench'; $b.Save(); Move-Item -LiteralPath $t -Destination $n -Force; $l=(New-Object -ComObject Shell.Application).NameSpace($d).ParseName('Workbench.lnk').GetLink; $l.Path=$p; $l.WorkingDirectory=$d; $l.ShowCommand=1; $l.SetIconLocation($i,0); $l.Save(); Write-Host 'Done. Created Workbench.lnk. You can move it to your Desktop.' } catch { Write-Host $_.Exception.Message; exit 1 }"
set "APP_RESULT=%errorlevel%"
if not defined APP_QUIET pause
exit /b %APP_RESULT%
