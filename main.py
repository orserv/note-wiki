"""
LLM-Wiki：个人智能笔记系统
===============================
一个基于 AI 大语言模型的个人笔记应用。
用户可以创建笔记、搜索整理、与 AI 对话式追问，
让 AI 帮助总结、扩展、解答笔记中的问题。

技术栈：FastAPI + OpenAI SDK + 原生前端
"""

import os
import json
import logging
import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel
from openai import OpenAI
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from starlette.requests import Request

import dotenv

# ==================== 项目根目录 ====================
# 基于当前文件位置计算绝对路径，避免工作目录不同时找不到文件
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ==================== 加载环境变量 ====================
# 从 .env 文件中读取 API Key 和 Base URL
dotenv.load_dotenv(os.path.join(BASE_DIR, ".env"))

# ==================== 创建 AI 客户端 ====================
# 使用 OpenAI SDK，通过环境变量配置 API 地址和密钥
# 这样可以兼容 DeepSeek、GPT 等多种 OpenAI 兼容接口
client = OpenAI(
    api_key=os.getenv('OPENAI_API_KEY_FREE0'),
    base_url=os.getenv('OPENAI_BASE_URL0'),
)

# ==================== 日志配置 ====================
# 常见日志级别：DEBUG < INFO < WARNING < ERROR < FATAL
# %(asctime)s  时间戳
# %(levelname)s  日志级别
# %(filename)s  文件名
# %(lineno)d  行号
# %(message)s  日志内容
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(filename)s:%(lineno)d - %(message)s"
)

# ==================== 创建 FastAPI 应用 ====================
app = FastAPI(title="LLM-Wiki 个人笔记")

# ==================== 挂载静态文件 ====================
# 将 static/ 目录映射到 /static 路径，前端 HTML/CSS/JS 文件放在这里
# 使用绝对路径，确保从任意目录运行都能找到文件
STATIC_DIR = os.path.join(BASE_DIR, "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# ==================== 确保笔记存储目录存在 ====================
# 笔记以 JSON 文件形式存储在 notes/ 目录下
NOTES_DIR = os.path.join(BASE_DIR, "notes")
if not os.path.exists(NOTES_DIR):
    os.mkdir(NOTES_DIR)


# ==================== 数据模型定义 ====================

class ApiResponse(BaseModel):
    """
    统一响应模型
    所有接口都使用这个格式返回数据，保持一致性
    - code: 状态码（200 成功，500 失败）
    - message: 提示信息
    - data: 业务数据（任意类型）
    """
    code: int
    message: str
    data: Any


class NoteCreateRequest(BaseModel):
    """
    创建笔记的请求参数
    - title: 笔记标题
    - content: 笔记内容（可选，为空时由 AI 根据标题生成）
    """
    title: str
    content: str = ""


class NoteUpdateRequest(BaseModel):
    """
    更新笔记的请求参数
    - title: 新标题
    - content: 新内容
    """
    title: str
    content: str


class AskRequest(BaseModel):
    """
    追问请求参数
    - question: 用户的问题
    """
    question: str


# ==================== AI 系统提示词 ====================

# 笔记生成提示词：要求 AI 以笔记风格输出结构化内容
NOTE_SYSTEM_PROMPT = """
你是一个专业的个人笔记助手。用户给你一个主题，你需要生成一份结构清晰、内容丰富的笔记。

## 输出要求
1. 使用 Markdown 格式
2. 包含以下板块（根据主题灵活调整）：
   - 核心概念：用简洁的语言解释主题
   - 关键要点：用列表形式列出 3-5 个重点
   - 详细说明：展开讲解，适当举例
   - 实际应用/案例：结合实际场景
   - 延伸阅读：推荐相关知识点
3. 语言风格：专业但不晦涩，适合个人学习参考
4. 内容要有深度，不要泛泛而谈
5. 直接输出笔记内容，不要加任何前缀说明
"""

# 追问提示词：基于已有笔记内容回答用户问题
ASK_SYSTEM_PROMPT = """
你是一个智能笔记助手。用户有一份笔记，现在对笔记内容有疑问，你需要基于笔记内容回答问题。

## 回答要求
1. 优先基于笔记内容回答
2. 如果笔记中没有相关信息，可以适当补充，但要注明"补充知识"
3. 回答简洁明了，直击要点
4. 如果问题与笔记无关，礼貌地引导用户回到笔记主题
"""

# 分类提示词：自动判断笔记所属类别
CATEGORY_SYSTEM_PROMPT = """
根据以下笔记标题和内容，判断它属于哪个类别。
只返回一个类别名称，不要返回其他内容。

可选类别：技术、科学、文化、历史、生活、工作、学习、其他
"""


# ==================== 工具函数 ====================

def generate_note_id() -> str:
    """
    生成笔记唯一标识
    格式：日期时间-随机ID（如 2026-05-09_14-30-00_a1b2c3）
    使用 UUID 前4位避免同一秒创建多个笔记时的冲突
    """
    now = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    short_id = uuid.uuid4().hex[:6]
    return f"{now}_{short_id}"


def get_note_path(note_id: str) -> str:
    """
    根据笔记 ID 获取对应的文件路径
    笔记以 JSON 文件存储：notes/2026-05-09_14-30-00_a1b2c3.json
    """
    return f"{NOTES_DIR}/{note_id}.json"


def save_note(note_id: str, data: dict) -> None:
    """
    将笔记数据保存到 JSON 文件
    - note_id: 笔记唯一标识
    - data: 笔记完整数据（字典格式）
    使用 utf-8 编码，ensure_ascii=False 保证中文正常显示
    indent=2 使 JSON 文件格式化，便于人工查看
    """
    path = get_note_path(note_id)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_note(note_id: str) -> dict:
    """
    从 JSON 文件加载笔记数据
    - note_id: 笔记唯一标识
    返回：笔记数据字典
    """
    path = get_note_path(note_id)
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def call_ai(system_prompt: str, user_message: str, temperature: float = 0.7) -> str:
    """
    调用 AI 大模型的通用函数

    参数：
    - system_prompt: 系统提示词（设定 AI 的角色和行为规则）
    - user_message: 用户消息
    - temperature: 温度参数（0-1），越高越随机创造性，越低越稳定准确

    返回：AI 的回复文本

    流程：
    1. 构建消息列表（系统提示 + 用户消息）
    2. 调用 OpenAI SDK 的 chat.completions.create 方法
    3. 从响应中提取回复文本并返回
    """
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_message}
    ]

    response = client.chat.completions.create(
        model="gpt-3.5-turbo",
        messages=messages,
        stream=False,
        temperature=temperature
    )

    return response.choices[0].message.content


# ==================== API 路由 ====================

@app.get("/")
def read_root():
    """
    根路由：返回前端页面
    当用户访问 http://localhost:8000 时，返回 static/index.html
    """
    logging.info("访问首页")
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.post("/api/notes")
def create_note(request: NoteCreateRequest) -> ApiResponse:
    """
    创建新笔记

    流程：
    1. 如果用户只提供了标题没有内容，则调用 AI 根据标题生成笔记
    2. 如果用户提供了内容，直接保存
    3. 调用 AI 自动判断笔记分类
    4. 生成笔记 ID，保存到 JSON 文件
    5. 返回创建的笔记数据

    请求示例：
    POST /api/notes
    {"title": "量子计算基础", "content": ""}

    响应示例：
    {"code": 200, "message": "笔记创建成功", "data": {...笔记数据...}}
    """
    logging.info(f"创建笔记: {request.title}")

    # 如果没有提供内容，让 AI 根据标题生成
    if not request.content.strip():
        logging.info("内容为空，调用 AI 生成笔记")
        content = call_ai(NOTE_SYSTEM_PROMPT, request.title)
    else:
        content = request.content

    # 调用 AI 自动分类
    category = call_ai(CATEGORY_SYSTEM_PROMPT,
                       f"标题：{request.title}\n内容：{content[:200]}", temperature=0.3)
    category = category.strip()  # 去除可能的多余空白

    # 生成笔记 ID 和创建时间
    note_id = generate_note_id()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # 组装笔记数据
    note_data = {
        "id": note_id,
        "title": request.title,
        "content": content,
        "category": category,
        "qa_history": [],  # 追问历史记录，初始为空
        "created_at": now,
        "updated_at": now
    }

    # 保存到文件
    save_note(note_id, note_data)

    logging.info(f"笔记创建成功: {note_id}")
    return ApiResponse(code=200, message="笔记创建成功", data=note_data)


@app.get("/api/notes")
def list_notes() -> ApiResponse:
    """
    获取所有笔记列表

    流程：
    1. 扫描 notes/ 目录下所有 JSON 文件
    2. 读取每个文件的笔记数据
    3. 按创建时间降序排列（最新的在前面）
    4. 返回笔记列表

    响应示例：
    {"code": 200, "message": "获取成功", "data": [{...}, {...}]}
    """
    logging.info("获取笔记列表")

    # 获取 notes/ 目录下所有文件
    files = os.listdir(NOTES_DIR)
    notes = []

    for filename in files:
        if filename.endswith(".json"):
            try:
                note = load_note(filename.replace(".json", ""))
                # 列表只需要摘要信息，不需要完整内容和追问历史
                notes.append({
                    "id": note["id"],
                    "title": note["title"],
                    "category": note.get("category", "其他"),
                    "created_at": note["created_at"],
                    "updated_at": note.get("updated_at", note["created_at"])
                })
            except (json.JSONDecodeError, KeyError):
                # 跳过损坏的文件，不影响其他笔记的加载
                continue

    # 按创建时间降序排序
    notes.sort(key=lambda x: x["created_at"], reverse=True)

    return ApiResponse(code=200, message="获取成功", data=notes)


@app.get("/api/notes/{note_id}")
def get_note(note_id: str) -> ApiResponse:
    """
    获取指定笔记的完整内容

    路径参数：
    - note_id: 笔记唯一标识

    返回笔记的完整数据，包括内容和追问历史
    """
    logging.info(f"获取笔记详情: {note_id}")

    try:
        note = load_note(note_id)
        return ApiResponse(code=200, message="获取成功", data=note)
    except FileNotFoundError:
        return ApiResponse(code=404, message="笔记不存在", data=None)


@app.put("/api/notes/{note_id}")
def update_note(note_id: str, request: NoteUpdateRequest) -> ApiResponse:
    """
    更新笔记内容

    路径参数：
    - note_id: 笔记唯一标识

    请求体：
    - title: 新标题
    - content: 新内容

    更新笔记的标题和内容，同时更新修改时间
    """
    logging.info(f"更新笔记: {note_id}")

    try:
        note = load_note(note_id)
        note["title"] = request.title
        note["content"] = request.content
        note["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        save_note(note_id, note)
        return ApiResponse(code=200, message="笔记更新成功", data=note)
    except FileNotFoundError:
        return ApiResponse(code=404, message="笔记不存在", data=None)


@app.delete("/api/notes/{note_id}")
def delete_note(note_id: str) -> ApiResponse:
    """
    删除指定笔记

    路径参数：
    - note_id: 笔记唯一标识

    删除对应的 JSON 文件，如果文件不存在则返回成功（幂等操作）
    """
    logging.info(f"删除笔记: {note_id}")

    path = get_note_path(note_id)
    if os.path.exists(path):
        os.remove(path)

    return ApiResponse(code=200, message="笔记删除成功", data=None)


@app.post("/api/notes/{note_id}/ask")
def ask_note(note_id: str, request: AskRequest) -> ApiResponse:
    """
    对笔记进行追问

    这是本项目的核心交互功能：
    用户阅读笔记时，可以随时向 AI 提问，AI 会基于笔记内容回答。

    流程：
    1. 加载笔记的完整内容
    2. 构建包含笔记上下文的消息（笔记内容 + 用户问题）
    3. 调用 AI 获取回答
    4. 将问答记录保存到笔记的 qa_history 中
    5. 返回 AI 的回答

    参数：
    - note_id: 笔记 ID（路径参数）
    - question: 用户的问题（请求体）

    响应示例：
    {"code": 200, "message": "回答成功", "data": "AI 的回答内容"}
    """
    logging.info(f"追问笔记 {note_id}: {request.question}")

    # 1. 加载笔记
    try:
        note = load_note(note_id)
    except FileNotFoundError:
        return ApiResponse(code=404, message="笔记不存在", data=None)

    # 2. 构建包含笔记上下文的用户消息
    # 将笔记内容作为上下文，让 AI 在回答时参考
    context_message = f"""
## 笔记内容
标题：{note['title']}
内容：
{note['content']}

## 用户问题
{request.question}
"""

    # 3. 调用 AI 获取回答
    answer = call_ai(ASK_SYSTEM_PROMPT, context_message)

    # 4. 保存问答记录到笔记的 qa_history 中
    note["qa_history"].append({
        "question": request.question,
        "answer": answer,
        "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    })
    note["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    save_note(note_id, note)

    # 5. 返回回答
    return ApiResponse(code=200, message="回答成功", data=answer)


@app.get("/api/categories")
def get_categories() -> ApiResponse:
    """
    获取所有笔记的分类统计

    扫描所有笔记，统计每个分类下的笔记数量
    用于前端分类筛选功能

    响应示例：
    {"code": 200, "message": "获取成功", "data": {"技术": 5, "科学": 3, "生活": 2}}
    """
    logging.info("获取分类统计")

    files = os.listdir(NOTES_DIR)
    categories = {}

    for filename in files:
        if filename.endswith(".json"):
            try:
                note = load_note(filename.replace(".json", ""))
                cat = note.get("category", "其他")
                categories[cat] = categories.get(cat, 0) + 1
            except (json.JSONDecodeError, KeyError):
                continue

    return ApiResponse(code=200, message="获取成功", data=categories)


# ==================== 全局异常处理 ====================

@app.exception_handler(Exception)
def handle_exception(request: Request, exc: Exception):
    """
    全局异常处理器
    捕获所有未处理的异常，返回统一的错误格式
    避免将内部错误细节暴露给前端
    """
    logging.error(f"异常捕获 - 请求路径: {request.url} - 错误: {exc}")
    return JSONResponse(
        content={"code": 500, "message": "服务器内部错误，请稍后重试", "data": None}
    )


# ==================== 启动入口 ====================

if __name__ == "__main__":
    import uvicorn
    # host="0.0.0.0" 允许外部访问
    # port=8000 监听端口
    # access_log=False 关闭 uvicorn 的访问日志（减少控制台输出）
    uvicorn.run(app, host="0.0.0.0", port=8000)
