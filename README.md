# Cloud & Git Manager

เว็บแอปจัดการ **Cloudinary (ทุกโฟลเดอร์จริง + ลบไฟล์จริง)** และ **GitHub Repositories (ดู/แก้โค้ด/อัปโหลด/สร้าง-ลบ Repo)** ในหน้าเดียว

## วิธีเริ่มต้นใช้งานบนเครื่อง (1 นาที)

1. คัดลอกไฟล์ `.env.example` เป็น `.env` แล้วใส่ค่าจาก **Cloudinary Dashboard → Settings → API Keys**:
   ```env
   CLOUDINARY_CLOUD_NAME=xn7rvu6g
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   PORT=8787
   ```
2. ดับเบิลคลิก **`start.bat`** (หรือรัน `node server.js` ใน Terminal) — ไม่ต้อง `npm install`!
3. เปิดเว็บที่ `http://localhost:8787`
4. กดปุ่ม **ตั้งค่า (⚙️)** มุมซ้ายล่างเพื่อใส่ **GitHub Personal Access Token** (`repo` scope) สำหรับจัดการ GitHub Repo

## โฮสต์ออนไลน์ 24 ชม. (ฟรี)
- นำ `worker/cloudflare-worker.js` ไปวางใน Cloudflare Workers แล้วใส่ Secret ทั้ง 3 ตัว (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`)
- นำ URL ของ Worker ไปใส่ในช่อง **Cloudinary Proxy URL** ในหน้าตั้งค่าของเว็บนี้
