from __future__ import annotations

import json
import os
import pathlib
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

import asyncio
import jwt
from dotenv import load_dotenv
from fastapi import (Depends, FastAPI, HTTPException, Header, Request, WebSocket,
                     WebSocketDisconnect)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

load_dotenv()

from .db import (Interview, InterviewStatusEvent, Report, Turn, User,  # noqa: E402
                 SessionLocal, get_db,
                 hash_password, init_db, verify_password)
from .llm import LLM_MODEL, llm_ready, sse_response                    # noqa: E402
from .asr import ASR_MODEL, asr_ready, transcribe_audio                # noqa: E402
from .scoring import score_session                                     # noqa: E402
from .enrich import enrich_report                                       # noqa: E402
from . import (assistant as assistant_mod, kbsearch,                # noqa: E402
               codecheck as codecheck_mod)                          # noqa: E402

# mcp_server.py 位于 backend/ 根目录（stdio 独立入口），SSE 传输复用其 handle()
_BACKEND_ROOT = str(pathlib.Path(__file__).resolve().parent.parent)
if _BACKEND_ROOT not in sys.path:
    sys.path.insert(0, _BACKEND_ROOT)
import mcp_server as mcp_mod  # noqa: E402

def _resolve_secret_key() -> str:
    """JWT 签名密钥。

    早期版本在未配置时回退到硬编码常量，等于任何人都能伪造令牌——
    这里改为「未配置则进程启动时随机生成」：开发体验不变，
    生产漏配时最坏结果只是重启后旧令牌失效，而不是令牌可伪造。
    """
    key = (os.getenv("SECRET_KEY") or "").strip()
    if key:
        return key
    generated = secrets.token_urlsafe(48)
    print("[warn] SECRET_KEY 未设置，已随机生成临时密钥（进程重启后旧令牌失效）。"
          "生产环境请在 backend/.env 中显式配置。", file=sys.stderr)
    return generated


SECRET_KEY = _resolve_secret_key()

# 本进程的随机标识（不是机器名，也不含部署信息）。
# 镜像站会起多个工作进程，/api/health 里带上它就能从外部数清实例个数。
INSTANCE_ID = secrets.token_hex(4)


def _utcnow() -> datetime:
    """naive UTC 时间戳。

    datetime.utcnow() 在 Python 3.12+ 已弃用（3.13 起有 DeprecationWarning），
    这里改用带时区的 now() 再去掉 tzinfo，语义完全一致且无告警。
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)
# 默认放开本地开发端口 + 两个在线演示域名（GitHub Pages / 国内镜像）；
# 部署时可用 CORS_ORIGINS 环境变量覆盖（allow_credentials=True 不能用 *，必须列名）
DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,"
    "https://penguin-zhou.github.io,https://futuremirror-demo.app.workbuddy.host"
)
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",") if o.strip()]
TOKEN_TTL = timedelta(hours=12)

# 演示账号：与前端 CONFIG.testAccount 保持一致；启动时自动种子，
# 保证线上全新数据库开箱即可一键登录（demo 邮箱注册即 VIP，见 register）
DEMO_EMAIL = os.getenv("DEMO_EMAIL", "demo@futuremirror.app")
# 默认口令与前端 CONFIG.testAccount 保持一致，可通过环境变量覆盖（改了需同步前端）
DEMO_PASSWORD = os.getenv("DEMO_PASSWORD", "Demo123456")


def _seed_demo_user() -> None:
    """lifespan 启动时确保演示账号存在（幂等，已存在则跳过）。"""
    db = SessionLocal()
    try:
        if not db.scalar(select(User).where(User.email == DEMO_EMAIL)):
            db.add(User(email=DEMO_EMAIL, name="演示用户",
                        password_hash=hash_password(DEMO_PASSWORD), is_vip=True))
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    _seed_demo_user()
    yield


app = FastAPI(title="面镜 FutureMirror API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# 单文件演示版 HTML 约 750KB（CSS/JS 全内联，零子请求换首屏确定性）。
# 但镜像网关不压缩，国内首屏要多传 540KB —— 这里补 gzip，
# 实测 765KB → 约 224KB（-70%），与 GitHub Pages 的压缩水位对齐。
# SSE 接口必须排除：某些代理会缓冲压缩流，逐字输出会退化成整段到达。
# 小助手也是逐帧 SSE（v68 补上）：漏了它会走压缩中间件，
# 个别代理会缓冲压缩流，回答从逐字变成整段到达。
GZIP_SKIP_PREFIXES = ("/api/chat/stream", "/api/assistant/chat")


class SelectiveGZipMiddleware(GZipMiddleware):
    """压缩静态页与 JSON 响应，跳过 SSE 流式接口。"""

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and scope.get("path", "").startswith(GZIP_SKIP_PREFIXES):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


app.add_middleware(SelectiveGZipMiddleware, minimum_size=1024)


# ---------------- 鉴权 ----------------
def make_token(user: User) -> str:
    return jwt.encode(
        {"sub": user.id, "exp": _utcnow() + TOKEN_TTL}, SECRET_KEY, algorithm="HS256"
    )


def current_user(authorization: str = Header(default=""),
                 x_auth_token: str = Header(default="", alias="X-Auth-Token"),
                 db: Session = Depends(get_db)) -> User:
    # 令牌优先取自 X-Auth-Token：公网托管平台的边缘网关会用自己的 JWT
    # 覆盖 Authorization 头（本地开发无网关，两种头都支持）。
    token = x_auth_token.strip() or (authorization[7:] if authorization.startswith("Bearer ") else "")
    if not token:
        raise HTTPException(401, "缺少访问令牌")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "令牌无效或已过期") from None
    user = db.get(User, payload["sub"])
    if not user:
        raise HTTPException(401, "用户不存在")
    return user


def user_payload(user: User) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "is_vip": user.is_vip}


def optional_user(authorization: str = Header(default=""),
                  x_auth_token: str = Header(default="", alias="X-Auth-Token"),
                  db: Session = Depends(get_db)) -> User | None:
    """和小助手一样「登录更好、不登录也能用」的端点用这个。

    与 current_user 的唯一区别是不抛 401：令牌缺失或失效一律返回 None，
    由端点自己决定要不要放行。这样访客不会看到一个 401 的报错气泡。
    """
    token = x_auth_token.strip() or (authorization[7:] if authorization.startswith("Bearer ") else "")
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    return db.get(User, payload.get("sub"))


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=20)
    email: EmailStr
    password: str = Field(min_length=6, max_length=64)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


@app.post("/api/auth/register")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(400, "该邮箱已注册")
    user = User(email=body.email, name=body.name,
                password_hash=hash_password(body.password),
                is_vip=body.email == DEMO_EMAIL)
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"token": make_token(user), "user": user_payload(user)}


@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "邮箱或密码不正确")
    return {"token": make_token(user), "user": user_payload(user)}


@app.get("/api/me")
def me(user: User = Depends(current_user)):
    return user_payload(user)


# ---------------- 健康检查（前端用它显示运行模式） ----------------
@app.get("/api/health")
def health(request: Request):
    return {"ok": True, "llm_ready": llm_ready(), "model": LLM_MODEL if llm_ready() else None,
            "asr_ready": asr_ready(), "asr_model": ASR_MODEL if asr_ready() else None,
            # v67：小助手的检索在服务端，把条目数一起报出来，线上核验不必另开接口
            "kb_count": kbsearch.stats()["count"],
            # v68：限额记账的落点与进程标识。同一进程每次返回同一串，
            # 不同进程不同——用来判断「线上到底起了几个实例」，
            # 以及限流是共用一份账还是各记各的。
            "instance": INSTANCE_ID,
            "rate_store": assistant_mod.rate_store_info(),
            "proxy": assistant_mod.proxy_shape(request)}


# ---------------- 语音转写（v46） ----------------
# 浏览器自带的语音识别走厂商云端，境内连不上；这里用同一条模型密钥在服务端转写。
# 音频只在请求里存在一次，不落盘、不写库、不进日志。
# 直接收原始音频字节而不是 multipart：少一个 python-multipart 依赖，
# 部署端不必重装依赖也不会因为缺包起不来。
@app.post("/api/asr")
async def asr(request: Request, user: User = Depends(current_user)):
    if not asr_ready():
        raise HTTPException(503, "服务端未配置转写模型")
    data = await request.body()
    if not data:
        raise HTTPException(400, "没有收到音频")
    mime = (request.headers.get("content-type") or "audio/wav").split(";")[0].strip()
    text, err = await transcribe_audio(data, filename="chunk.wav", mime=mime)
    if err == "no_speech":
        return {"text": "", "model": ASR_MODEL, "no_speech": True}
    if err == "too_large":
        raise HTTPException(413, "单段音频超出上限")
    if err:
        # 502 交给前端降级；错误码不带上游原始报文，避免把细节漏到客户端
        raise HTTPException(502, f"转写失败：{err}")
    return {"text": text, "model": ASR_MODEL}


# ---------------- v90 · MCP over SSE（与 stdio 共用 handle()） ----------------
_MCP_SSE_QUEUES: dict[str, asyncio.Queue] = {}


@app.get("/api/mcp/sse")
async def mcp_sse(request: Request):
    """MCP 2024-11-05 SSE 传输：首帧告诉客户端回传地址，后续帧是 JSON-RPC 响应。"""
    from fastapi.responses import StreamingResponse

    sid = secrets.token_urlsafe(16)
    q: asyncio.Queue = asyncio.Queue()
    _MCP_SSE_QUEUES[sid] = q

    async def events():
        try:
            yield f"event: endpoint\ndata: /api/mcp/messages?session_id={sid}\n\n"
            while not await request.is_disconnected():
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                yield f"event: message\ndata: {json.dumps(msg, ensure_ascii=False)}\n\n"
        finally:
            _MCP_SSE_QUEUES.pop(sid, None)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/mcp/messages")
async def mcp_messages(session_id: str, body: dict):
    q = _MCP_SSE_QUEUES.get(session_id)
    if q is None:
        raise HTTPException(404, "MCP SSE 会话不存在或已结束")
    resp = mcp_mod.handle(body)
    if resp is not None:
        await q.put(resp)
    return {"accepted": True}


class GroundedIn(BaseModel):
    question: str
    answer: str
    k: int = 5


@app.post("/api/kb/grounded")
def kb_grounded(body: GroundedIn):
    """v90：引用核验小 Agent——用与答复同一路检索结果核对数字/[n] 引用。"""
    hits = kbsearch.search(body.question, max(1, min(10, body.k)))
    return assistant_mod.groundedness_check(body.answer, hits)


@app.get("/api/safety/audit")
def safety_audit():
    """v90：只读护栏计数（注入拦截 / 引用不实打回），供开发者模式审计面板核对。"""
    return assistant_mod.safety_audit()


# ---------------- 大模型流式对话（Key 只在这一层） ----------------
class ChatIn(BaseModel):
    messages: list[dict]
    mode: str = "general"
    temperature: float | None = None


# 单条消息 / 整段会话的字符上限：既能挡住粘贴整本简历式的误用，
# 也能避免把上游按量计费的模型当成免费算力。
MAX_MESSAGE_CHARS = 4000
MAX_CONVERSATION_CHARS = 24000


@app.post("/api/chat/stream")
def chat_stream(body: ChatIn, user: User = Depends(current_user)):
    if not llm_ready():
        raise HTTPException(503, "服务端未配置 LLM_API_KEY，请使用 Mock 模式")
    if not body.messages or len(body.messages) > 40:
        raise HTTPException(400, "messages 数量异常")
    total = 0
    for m in body.messages:
        c = len(str(m.get("content") or ""))
        if c > MAX_MESSAGE_CHARS:
            raise HTTPException(400, f"单条消息过长（上限 {MAX_MESSAGE_CHARS} 字）")
        total += c
    if total > MAX_CONVERSATION_CHARS:
        raise HTTPException(400, f"会话上下文过长（上限 {MAX_CONVERSATION_CHARS} 字）")
    temp = body.temperature if body.temperature is not None else 0.6
    return sse_response(body.messages, temperature=max(0.0, min(1.2, temp)))


# ---------------- AI 小助手（v67：检索 + 生成都在服务端） ----------------
class AssistantIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    # 前端只传最近几轮，服务端仍要挡住「一次性塞几千条」的请求
    history: list[dict] = Field(default_factory=list)
    k: int = 3


MAX_ASSISTANT_HISTORY = 20


@app.post("/api/assistant/chat")
def assistant_chat(body: AssistantIn, request: Request,
                   user: User | None = Depends(optional_user)):
    """小助手的专用通道。

    与 /api/chat/stream 的分工：
      · 那个是通用转发，调用方自带 messages 与 system prompt，必须登录；
      · 这个是「知识库问答」，检索、参考资料编号、限流都在服务端完成，
        访客可用（额度更小），登录后额度放宽。
    之所以不合并成一个：通用端点一旦允许匿名，就等于把模型额度开放给任何脚本，
    且无法限制 prompt 内容；而小助手需要的是「只能问、不能改系统提示」。
    """
    if not llm_ready():
        raise HTTPException(503, "服务端未配置 LLM_API_KEY，请使用本地检索")
    if len(body.history) > MAX_ASSISTANT_HISTORY:
        raise HTTPException(400, f"历史消息过多（上限 {MAX_ASSISTANT_HISTORY} 条）")

    q = (body.question or "").strip()
    if not q:
        raise HTTPException(400, "问题不能为空")

    limiter = assistant_mod.user_limiter if user is not None else assistant_mod.anon_limiter
    ok, info = limiter.check(assistant_mod.client_key(request, user))
    if not ok:
        scope = "每分钟" if info.get("scope") == "minute" else "今日"
        raise HTTPException(
            429,
            f"{scope}额度已用完（上限 {info['limit']} 次），请 {info['retry_after']} 秒后再试",
            headers={"Retry-After": str(info["retry_after"])},
        )

    hits = kbsearch.search(q, body.k)
    meta = {
        "mode": "backend",
        "model": LLM_MODEL,
        "logged_in": user is not None,
        "citations": assistant_mod.citations_of(hits),
        "quota": info,
        "hits": len(hits),
    }
    return sse_response(assistant_mod.build_messages(q, hits, body.history),
                        temperature=0.5, meta=meta)


# ---------------- 编程实练 · AI 逐步检测（v88） ----------------
class CodeCheckIn(BaseModel):
    """前端序列化的题面 JSON 原样透传（服务端不解析题目结构）。"""
    problem: str = Field(min_length=1, max_length=4000)
    code: str = Field(min_length=1, max_length=8000)
    lang: str = "javascript"


@app.post("/api/kb/codecheck")
def kb_codecheck(body: CodeCheckIn, request: Request,
                 user: User | None = Depends(optional_user)):
    """编程实练的 AI 逐步检测。

    与 /api/assistant/chat 同一套骨架：检索无、限流独立（单次成本更高）、
    SSE 流式返回，访客可用（额度更小）。题目内容由前端数据层演进，
    这里只做提示词装配、长度闸门与限流——三类服务端才守得住的约束。
    """
    code = body.code.strip()
    problem = body.problem.strip()
    if not code:
        raise HTTPException(400, "代码不能为空")
    if not problem:
        raise HTTPException(400, "题目信息不能为空")
    if not llm_ready():
        raise HTTPException(503, "服务端未配置 LLM_API_KEY，请先使用本地测试")

    limiter = codecheck_mod.user_limiter if user is not None else codecheck_mod.anon_limiter
    ok, info = limiter.check(codecheck_mod.client_key(request, user))
    if not ok:
        scope = "每分钟" if info.get("scope") == "minute" else "今日"
        raise HTTPException(
            429,
            f"检测额度已用完（{scope}上限 {info['limit']} 次），请 {info['retry_after']} 秒后再试",
            headers={"Retry-After": str(info["retry_after"])},
        )

    meta = {
        "mode": "codecheck",
        "model": LLM_MODEL,
        "logged_in": user is not None,
        "quota": info,
    }
    return sse_response(codecheck_mod.build_messages(problem, code, body.lang),
                        temperature=0.2, meta=meta)


# ---------------- 面试会话持久化 ----------------
class CreateInterviewIn(BaseModel):
    mode: str = "general"
    job: str = ""


@app.post("/api/interviews")
def create_interview(body: CreateInterviewIn, user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    iv = Interview(user_id=user.id, mode=body.mode, job=body.job)
    db.add(iv)
    db.commit()
    db.refresh(iv)
    return {"id": iv.id}


class TurnIn(BaseModel):
    seq: int
    agent: str
    question: str
    answer: str
    notes: str = ""


class SyncTurnsIn(BaseModel):
    turns: list[TurnIn]


@app.post("/api/interviews/{interview_id}/sync")
def sync_turns(interview_id: str, body: SyncTurnsIn,
               user: User = Depends(current_user), db: Session = Depends(get_db)):
    """批量同步一轮会话的问答。

    v22.1：由「先删后插」改为按 seq 幂等去重——重复调用不产生脏数据，
    也不会因前端重试/刷新把已入库的轮次删掉重建。
    """
    iv = db.get(Interview, interview_id)
    if not iv or iv.user_id != user.id:
        raise HTTPException(404, "会话不存在")
    if len(body.turns) > 30:
        raise HTTPException(400, "单次同步轮次过多")
    existing = {t.seq for t in db.scalars(
        select(Turn).where(Turn.interview_id == interview_id)).all()}
    added = 0
    for item in body.turns:
        if item.seq in existing:
            continue
        db.add(Turn(interview_id=interview_id, **item.model_dump()))
        added += 1
    db.commit()
    return {"ok": True, "added": added, "total": len(body.turns)}


class VoiceFeaturesIn(BaseModel):
    """v90：前端 rhythmSummary 的核心声学指标（由转写时间戳算，不是模型猜测）。"""
    hasData: bool = False
    cpm: int = 0
    cpmStart: int = 0
    cpmEnd: int = 0
    pauseAvg: float = 0
    longPauses: int = 0
    filler: int = 0
    fillerRate: float = 0


class ReportIn(BaseModel):
    match_score: int | None = None
    code_score: float | None = None
    match_gaps: list[str] = []
    voice_features: VoiceFeaturesIn | None = None


@app.post("/api/interviews/{interview_id}/report")
def gen_report(interview_id: str, body: ReportIn,
               user: User = Depends(current_user), db: Session = Depends(get_db)):
    iv = db.get(Interview, interview_id)
    if not iv or iv.user_id != user.id:
        raise HTTPException(404, "会话不存在")
    turns = db.scalars(select(Turn).where(Turn.interview_id == interview_id)
                       .order_by(Turn.seq)).all()
    if not turns:
        raise HTTPException(400, "该会话还没有问答记录")
    result = score_session([{"agent": t.agent, "question": t.question,
                             "answer": t.answer, "notes": t.notes,
                             "mode": iv.mode} for t in turns],
                           body.match_score, body.code_score, body.match_gaps,
                           body.voice_features.model_dump() if body.voice_features else None)

    # v31.5：确定性评分之上，若服务端已配置 LLM，则叠加逐维质性点评与总评。
    # 分数始终由确定性引擎给出（可解释、不幻觉），LLM 只补文字层面的改进建议；
    # 任何异常或不可信结果都回退到规则评语，绝不影响主链路。
    enriched = None
    if llm_ready():
        try:
            enriched = enrich_report(
                result["dims"],
                [{"agent": t.agent, "question": t.question, "answer": t.answer}
                 for t in turns],
                {"match_score": body.match_score, "match_gaps": body.match_gaps}
                if body.match_score is not None else None,
            )
        except Exception:  # noqa: BLE001
            enriched = None
    if enriched:
        for d, c in zip(result["dims"], enriched["comments"]):
            d["comment"] = c
        if enriched.get("narrative"):
            result["narrative"] = enriched["narrative"]
        result["scoring"] = {"engine": "deterministic+llm", "llm_enriched": True,
                             "prompt_version": enriched.get("prompt_version", "v2-single-pass")}
        if enriched.get("drafts"):
            result["draft_analyses"] = enriched["drafts"]
    else:
        result["scoring"] = {"engine": "deterministic", "llm_enriched": False}

    # v34：把摄像头在场检测的后台聚合结果随报告一起返回，让「面试状态」
    # 与评分证据同处一份报告（在场率 / 专注率 / 采样次数 + 最近状态）。
    # 未开启摄像头时 count 为 0，前端据此给出中性提示。
    result["status"] = _status_summary(db, interview_id)

    old = db.scalar(select(Report).where(Report.interview_id == interview_id))
    if old:
        db.delete(old)
        db.commit()
    db.add(Report(interview_id=interview_id, total=result["total"],
                  dims_json=json.dumps(result["dims"], ensure_ascii=False),
                  plan_json=json.dumps({"plan": result["plan"],
                                        "evidence": result["evidence"]}, ensure_ascii=False)))
    iv.status = "finished"
    db.commit()
    return result


@app.get("/api/interviews")
def list_interviews(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Interview).where(Interview.user_id == user.id)
                      .order_by(Interview.created_at.desc()).limit(20)).all()
    out = []
    for r in rows:
        rep = db.scalar(select(Report).where(Report.interview_id == r.id))
        out.append({"id": r.id, "mode": r.mode, "job": r.job, "status": r.status,
                    "created_at": r.created_at.isoformat(),
                    "total": rep.total if rep else None})
    return out


# ---------------- 摄像头面试状态检测（前端识别 + 后端聚合） ----------------
class StatusIn(BaseModel):
    face_present: bool | None = None
    attentive: bool | None = None
    label: str = ""
    turn: int = 0
    detector: str = "faceapi"


def _status_summary(db: Session, interview_id: str) -> dict:
    """把一次面试的全部状态采样聚合成「在场率 / 专注率 / 最新状态」。"""
    rows = db.scalars(
        select(InterviewStatusEvent)
        .where(InterviewStatusEvent.interview_id == interview_id)
        .order_by(InterviewStatusEvent.ts)
    ).all()
    present = [r for r in rows if r.face_present is not None]
    att = [r for r in rows if r.attentive is not None]
    presence_rate = round(100.0 * sum(1 for r in present if r.face_present) / len(present), 1) if present else None
    attentive_rate = round(100.0 * sum(1 for r in att if r.attentive) / len(att), 1) if att else None
    latest = rows[-1] if rows else None
    return {
        "ok": True,
        "count": len(rows),
        "latest": latest.label if latest else None,
        "presence_rate": presence_rate,
        "attentive_rate": attentive_rate,
        "events": [
            {"ts": r.ts.isoformat(), "face_present": r.face_present,
             "attentive": r.attentive, "label": r.label, "turn": r.turn}
            for r in rows[-20:]
        ],
    }


@app.post("/api/interviews/{interview_id}/status")
def post_interview_status(interview_id: str, body: StatusIn,
                          user: User = Depends(current_user), db: Session = Depends(get_db)):
    """前端按节拍上报面试状态检测结果；后端记录并返回聚合指标。

    前端只发结构化结果（face_present/attentive/label），不传原始视频帧，
    因此原始像素不出浏览器，后端是状态的权威聚合方（「后台检测面试状态」）。
    """
    iv = db.get(Interview, interview_id)
    if not iv or iv.user_id != user.id:
        raise HTTPException(404, "会话不存在")
    db.add(InterviewStatusEvent(
        interview_id=interview_id,
        face_present=body.face_present,
        attentive=body.attentive,
        label=body.label,
        turn=body.turn,
        detector=body.detector,
    ))
    db.commit()
    return _status_summary(db, interview_id)


@app.get("/api/interviews/{interview_id}/status")
def get_interview_status(interview_id: str,
                         user: User = Depends(current_user), db: Session = Depends(get_db)):
    iv = db.get(Interview, interview_id)
    if not iv or iv.user_id != user.id:
        raise HTTPException(404, "会话不存在")
    return _status_summary(db, interview_id)


# ---------------- 实时看板：聚合指标（REST + WebSocket 双通道） ----------------
# 只暴露全局聚合量（会话数 / 轮次数 / 平均分 / LLM 就绪），不含任何个人数据。
def _live_stats(db: Session) -> dict:
    interviews = db.scalar(select(func.count(Interview.id))) or 0
    finished = db.scalar(select(func.count(Interview.id)).where(Interview.status == "finished")) or 0
    turns = db.scalar(select(func.count(Turn.id))) or 0
    avg = db.scalar(select(func.avg(Report.total)))
    return {
        "ok": True,
        "ts": _utcnow().isoformat() + "Z",
        "interviews": interviews,
        "finished": finished,
        "turns": turns,
        "avg_score": round(float(avg or 0), 1),
        "llm_ready": llm_ready(),
    }


@app.get("/api/live/stats")
def live_stats(db: Session = Depends(get_db)):
    """WebSocket 不可用时的降级通道（前端轮询）。"""
    return _live_stats(db)


# 同时在线的看板连接上限：超限时直接拒绝并给出明确关闭码，
# 避免异常客户端反复重连把数据库查询打满。
MAX_WS_CONNECTIONS = 50
_ws_connections = 0


@app.websocket("/ws/live")
async def ws_live(ws: WebSocket):
    """实时数据流：每 3 秒推送一次聚合指标；客户端断开即结束。

    前端 startLive() 优先连这里，连不上（如 Pages 纯静态环境无后端 WS）
    自动降级为 /api/live/stats 轮询，功能不缺失。
    """
    global _ws_connections
    if _ws_connections >= MAX_WS_CONNECTIONS:
        await ws.close(code=1008, reason="too many connections")
        return
    await ws.accept()
    _ws_connections += 1
    try:
        while True:
            db = SessionLocal()
            try:
                await ws.send_json(_live_stats(db))
            finally:
                db.close()
            await asyncio.sleep(3)
    except WebSocketDisconnect:
        return
    except Exception:                                  # 客户端异常断开/服务端中断
        try:
            await ws.close()
        except Exception:
            pass
    finally:
        _ws_connections = max(0, _ws_connections - 1)


# ---------------- 静态演示页（与 API 同源部署） ----------------
# backend/static/ 存在时（由 scripts/build-backend-static.js 生成，随源码上传至发布沙箱），
# 将单文件演示页、技术文档、更新日志与端侧模型挂载到站点根路径：
#   /                      演示页（apiBase=same-origin，与 API 同源，免除 CORS）
#   /docs/technical-doc.html   技术文档
#   /changelog.html            更新日志
#   /models/...                端侧模型权重
# 本地开发（无 static/）时保持纯 API 形态；挂载放在所有路由之后，/api/* 优先匹配。
_STATIC_DIR = pathlib.Path(__file__).resolve().parent.parent / "static"
if _STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_STATIC_DIR), html=True), name="static")
