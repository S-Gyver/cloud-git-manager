@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [!] สร้างไฟล์ .env ให้แล้ว กรุณาเปิดไฟล์ .env แล้วใส่ CLOUDINARY_API_KEY กับ CLOUDINARY_API_SECRET ก่อนนะครับ
)
start "" http://localhost:8787
node server.js
pause
