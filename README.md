# POM Vault — Next.js + Node.js

## Structure
```
pom-vault/
├── server/          Node.js + Express API (port 4001)
└── client/          Next.js 14 frontend (port 3000)
```

## Quick Start (Windows PowerShell)

### 1. Setup server
```powershell
cd server
npm install
npm run migrate:all
npm run dev
```

### 2. Setup client (new terminal)
```powershell
cd client
npm install
npm run dev
```

### 3. Open http://localhost:3000

Login: **ike@pom.app** / **pom2026**

## .env (server/.env)
Fill in ANTHROPIC_API_KEY from console.anthropic.com

## CLI Tool
```powershell
cd cli
npm install
npm link
pom login
pom repo create my-project
pom repo use my-project
pom push "first commit"
```
