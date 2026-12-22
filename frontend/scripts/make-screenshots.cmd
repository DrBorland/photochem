@echo off
rem make-screenshots.cmd - take help screenshots with one command (Windows).
rem The logic lives in make-screenshots.ps1; this wrapper only bypasses the
rem default execution policy, which forbids running .ps1 files.
rem
rem   make-screenshots.cmd                  ru and en
rem   make-screenshots.cmd -Lang ru         russian only
rem   make-screenshots.cmd -Only films      part of the spec
rem   make-screenshots.cmd -NoSeed          do not touch the database
rem   make-screenshots.cmd -KeepServers     keep the servers running

setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-screenshots.ps1" %*
exit /b %ERRORLEVEL%
