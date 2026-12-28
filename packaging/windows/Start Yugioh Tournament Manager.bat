@echo off
rem Opens the app in its own window, offline.
set "P=%~dp0app\index.html"
set "P=%P:\=/%"
start "" msedge --app="file:///%P%"
if errorlevel 1 start "" "%~dp0app\index.html"
