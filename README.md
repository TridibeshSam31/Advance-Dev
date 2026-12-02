# AdvanceDev — Complete Learning Roadmap & Study Order

Is repository me **Web Foundations → JavaScript → Frontend → Backend & Databases → Real-Time Systems → Architecture & Scaling → DevOps & AWS** tak saare notes aur projects hain.  
Agar confuse ho rahe ho ki **pehle kya aur baad me kya padhna chahiye**, toh neeche diya gaya **8-Phase Order** follow karo — har phase pichle phase ke concepts par build karta hai.

---

## Visual Roadmap

```text
Phase 1: Foundations (Internet, Git, Bash, HTML/CSS)
   │
   ▼
Phase 2: JavaScript Mastery (Basics -> Advance)
   │
   ├──────────────────────────┐
   ▼                          ▼
Phase 3: Frontend          Phase 4: Backend & APIs
(React, Next.js, Perf)     (Node Internals, OpenAPI, Testing, Lint)
   │                          │
   └──────────┬───────────────┘
              ▼
Phase 5: Databases & Data Performance
(SQL, Joins, Normalization, Indexing, Prisma, Connection Pooling)
              │
              ▼
Phase 6: Real-Time & Communication Protocols
(SSE -> WebSocket Basics -> Real-Time-Systems [01..09] -> WebRTC -> gRPC)
              │
              ▼
Phase 7: System Architecture, Security & Scaling
(State/Singleton/PubSub, Backend Perf, DDoS/Rate-Limiting, Serverless)
              │
              ▼
Phase 8: Monorepo, DevOps, Observability & Cloud
(Monorepo/TurboRepo -> Docker -> CI/CD -> Monitoring/NewRelic -> AWS)
```

---

## Detailed Phase-by-Phase Study Order

### Phase 1 — Computer, Web & Tooling Foundations
*Pehle base strong karo taaki baaki sab effortlessly samajh aaye.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 1 | **Basic Computer** | Internet vs WWW, IP/routers, HTTP basics | [info.txt](Basic%20Computer/info.txt) |
| 2 | **VersionControl** | Git workflows, branching, commits | [info.txt](VersionControl/info.txt) |
| 3 | **html** & **CSS** | HTML structure, layout & styling basics | [html/info.txt](html/info.txt) · [CSS/info.txt](CSS/info.txt) |
| 4 | **Assignment 1** & **Assignment 2** | HTML/CSS UI practice assignments | [Assignment 1](Assignment%201/index.html) · [Assignment 2](Assignment%202/index.html) |
| 5 | **BashScripting** | Terminal automation & shell scripting (helpful before Docker/CI-CD) | [Scripting.md](BashScripting/Scripting.md) · [info.txt](BashScripting/info.txt) |

---

### Phase 2 — JavaScript Deep Dive
*React, Next.js, Node.js aur Real-Time code samajhne ke liye JS crystal-clear honi chahiye.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 6 | **JavaScript/Basics** | `01_basics` se `11_fun_with_js` + har module ke `THEORY_NOTES.md` (Variables, Arrays, Objects, Scope, DOM, Events, Promises, OOP) | [Basics README](JavaScript/Basics/README.md) |
| 7 | **JavaScript/Level1 & Level2** | Core built-ins practice (`Array`, `String`, `Number`, `Object`, `Date`, `Math`, `JSON`, `class`) | [Level1](JavaScript/Level1) · [Level2](JavaScript/Level2) |
| 8 | **JavaScript/Advance** | Closures, Hoisting, Scope, Promises internals | [Advance/info.txt](JavaScript/Advance/info.txt) |

---

### Phase 3 — Modern Frontend (React, Next.js & Performance)
*JS ke baad UI architecture aur rendering modes samjho.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 9 | **ReactDeepDive** | React internals, hooks, reconciliation & interview Q&A | [info.txt](ReactDeepDive/info.txt) · [reactInterviewQuestions.txt](ReactDeepDive/reactInterviewQuestions.txt) |
| 10 | **Nextjs** | CSR vs SSR vs SSG, Middleware, Server Actions, Next.js Backend | [FullNextjs.md](Nextjs/FullNextjs.md) · [CSRvsSSRvsSSG.txt](Nextjs/CSRvsSSRvsSSG.txt) |
| 11 | **Frontend-optimization** | Bundle size, caching, lazy loading, Core Web Vitals | [notes.md](Frontend-optimization/notes.md) |

---

### Phase 4 — Backend Core, APIs & Code Quality
*Node.js runtime kaise kaam karta hai, APIs kaise design/test karte hain.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 12 | **Backend** | Node.js Event Loop (`phase0` → `phase9`), File Handling, Caching, Architecture | [info.txt](Backend/info.txt) · [phase0.txt](Backend/phase0.txt) |
| 13 | **openApiSpex** | OpenAPI/Swagger specs with Hono & Zod | [openApi.md](openApiSpex/openApi.md) |
| 14 | **eslint** | Linting rules & consistent code quality | [notes.md](eslint/notes.md) |
| 15 | **Testing** | Unit, integration & E2E testing strategies | [Testing.md](Testing/Testing.md) · [E2E.md](Testing/E2E.md) |

---

### Phase 5 — Databases & Data Performance
*Backend ke baad data modeling, queries aur production DB bottlenecks padho.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 16 | **SQLDATABASES** | Relational DB fundamentals, SQL queries & TypeScript examples | [info.txt](SQLDATABASES/info.txt) · [info2.txt](SQLDATABASES/info2.txt) |
| 17 | **Normailisation** | 1NF, 2NF, 3NF, BCNF & schema design trade-offs | [info.txt](Normailisation/info.txt) |
| 18 | **SQLJOINS** | INNER, LEFT, RIGHT, FULL joins + visual `.tldr` & code | [info.txt](SQLJOINS/info.txt) · [index.ts](SQLJOINS/index.ts) |
| 19 | **Indexing** | B-Trees, composite indexes & query optimization | [info.txt](Indexing/info.txt) |
| 20 | **PrismaORM** | Schema, migrations & typed queries with Prisma | [info.txt](PrismaORM/info.txt) · [index.ts](PrismaORM/index.ts) |
| 21 | **ConnectionPooling** | Why opening DB connections per request fails & how pooling fixes it | [info.txt](ConnectionPooling/info.txt) |

---

### Phase 6 — Real-Time Systems & Communication Protocols
*Yahan progression follow karna bahut zaroori hai: pehle SSE aur basic WebSocket rooms, fir full production Real-Time Systems.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 22 | **ServerSideEvents** | SSE vs WebSockets (one-way live streaming) | [info.txt](ServerSideEvents/info.txt) |
| 23 | **WebSocket** | Raw WebSocket chat evolution (Step 1 → Step 26: broadcast → rooms → JWT auth → 3-map cleanup) | [info.txt](WebSocket/info.txt) |
| 24 | **Websockets / Websockets2 / Websockets3** | Hands-on TypeScript `ws` practice projects (broadcast & rooms) | [Websockets3/src/index.ts](Websockets3/src/index.ts) |
| 25 | **Real-Time-Systems** | Complete 9-topic production deep-dive + runnable `ws` demos:<br>1. `01-WebSocket-Protocol`<br>2. `02-WebSocket-Lifecycle`<br>3. `03-Heartbeats`<br>4. `04-Reconnection`<br>5. `05-Message-Ordering`<br>6. `06-Redis-Pub-Sub`<br>7. `07-Horizontal-WebSocket-Scaling`<br>8. `08-Backpressure`<br>9. `09-Graceful-Shutdown` | [Real-Time-Systems/README.md](Real-Time-Systems/README.md) |
| 26 | **webrtc** | Peer-to-peer audio/video/data (STUN, TURN, ICE, SDP signaling) | [info.md](webrtc/info.md) |
| 27 | **GRPC** | HTTP/2 + Protocol Buffers for fast microservice-to-microservice RPC | [info.txt](GRPC/info.txt) |

---

### Phase 7 — Architecture, Security & Scaling
*Jab backend aur real-time samajh aa jaye, tab system-design aur security patterns padho.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 28 | **SingletonPatterns** | Stateful vs Stateless backends, Singleton pattern & Pub/Sub state | [info.md](SingletonPatterns/info.md) |
| 29 | **Backend-optimization** | Caching, query tuning & throughput improvements | [notes.md](Backend-optimization/notes.md) |
| 30 | **DDOS** | Rate limiting, abuse mitigation & DDoS protection | [info.md](DDOS/info.md) |
| 31 | **ServerlessArchitecture** | Serverless / Cloudflare Workers concepts & starter apps | [info.txt](ServerlessArchitecture/info.txt) |
| — | **Scaling** | *(Currently empty placeholder: [info.txt](Scaling/info.txt) is 0 bytes — scaling concepts are covered in [Real-Time-Systems/07](Real-Time-Systems/07-Horizontal-WebSocket-Scaling/THEORY.md) & [AWS 12–13](AWS/12-Load-Balancing.md))* | [info.txt](Scaling/info.txt) |

---

### Phase 8 — Monorepos, Containers, CI/CD, Monitoring & Cloud (AWS)
*Production me code ship, scale aur monitor karne ka complete stack.*

| Order | Folder | Kya Hai Isme | Start File |
| :-: | :--- | :--- | :--- |
| 32 | **Monorepo** & **TurboRepo** | Workspace sharing, build caching & multi-app repo architecture | [Monorepo.md](Monorepo/Monorepo.md) · [Turborepo.md](TurboRepo/Turborepo.md) |
| 33 | **Docker** | Images, containers, volumes, networking & compose | [dockerComplete.md](Docker/dockerComplete.md) |
| 34 | **ActionableDocker** | Hands-on Docker practice project | [info.txt](ActionableDocker/info.txt) |
| 35 | **CICD** | Automated test, build & deploy pipelines | [notes.md](CICD/notes.md) |
| 36 | **Monitoring_Logging_and_Newrellic** | Metrics, structured logging, APM & alerting | [notes.md](Monitoring_Logging_and_Newrellic/notes.md) |
| 37 | **AWS** | 21-module structured AWS guide (`01-AWS-Basics` → VPC, EC2, S3, CloudFront, RDS, Load Balancing, Auto Scaling, ElastiCache Redis, SQS/SNS, ECS, Lambda, CloudWatch → `21-AWS-Interview-Questions`) | [AWS/00-README.md](AWS/00-README.md) |

---

## Fast-Track Paths (Goal-Based)

- **Backend / System Design Interview Revision:**
  `Backend` → `SQLDATABASES` + `Indexing` + `ConnectionPooling` → `SingletonPatterns` → `Real-Time-Systems (01–09)` → `DDOS` → `Docker` → `AWS (12–15, 20–21)`
- **Full-Stack Web Dev Path:**
  `JavaScript/Basics` → `ReactDeepDive` → `Nextjs` → `Backend` → `PrismaORM` → `Testing` → `Docker`
- **Real-Time / Chat / Multiplayer Deep-Dive:**
  `ServerSideEvents` → `WebSocket/info.txt` → `Websockets3` → `Real-Time-Systems (01 → 09)` → `webrtc`
