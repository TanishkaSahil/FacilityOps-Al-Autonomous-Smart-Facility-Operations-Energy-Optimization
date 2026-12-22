@echo off
title Agentic FacilityOps AI Platform
echo ==============================================================
echo   Starting Agentic FacilityOps AI Platform (SQLite Real-Time)
echo ==============================================================
echo.
start "" "http://localhost:8000/dashboard.html"
python "%~dp0server.py"
pause
