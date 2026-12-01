@echo off
powershell -WindowStyle Hidden -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0notify.ps1" -TextFile "%~dp0notify-last.txt" -Seconds 20