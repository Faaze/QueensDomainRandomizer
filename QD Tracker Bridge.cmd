@echo off
rem Feeds PopTracker from a standalone Queen's Domain seed. Leave this window open while you play.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\QDTrackerBridge.ps1" %*
pause
