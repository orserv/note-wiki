<div align="center">

# 📝 Note-Wiki

**一个基于 AI 大语言模型的个人智能笔记系统**

*输入主题即可生成结构化笔记，阅读时随时向 AI 追问*

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.136-009688?logo=fastapi&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-Compatible-412991?logo=openai&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

</div>

---

## 📖 项目简介

Note-Wiki 是一个「输入标题、AI 生成笔记」的个人知识管理工具。你只需输入一个主题，AI 就会自动生成一篇结构清晰、内容丰富的 Markdown 笔记。阅读过程中可以随时向 AI 追问，获取更深入的解释。

相比传统的笔记工具，Note-Wiki 的核心优势是**零门槛记录**——你不需要自己组织语言，AI 帮你完成从零到一的内容生成，你只需要阅读、追问、补充。

## ✨ 功能特性

### 🤖 AI 笔记生成
- 输入笔记标题，AI 自动生成结构化的 Markdown 内容
- 内容包含：核心概念、关键要点、详细说明、实际应用、延伸阅读
- 也支持手动编写笔记，不依赖 AI 生成

### 💬 智能追问
- 阅读笔记时，可随时向 AI 提问
- AI 基于笔记上下文回答，优先引用笔记内容
- 支持多轮追问，问答记录自动保存

### 🏷️ 自动分类
- AI 根据笔记内容自动判断分类（技术/科学/文化/历史/生活/工作/学习/其他）
- 支持按分类筛选笔记列表

### 📋 笔记管理
- 笔记列表按创建时间降序排列
- 支持编辑和删除笔记
- 笔记数据以 JSON 文件持久化存储

### 🎨 界面设计
- 双栏布局：左侧笔记列表 + 右侧阅读区
- Markdown 渲染：标题、列表、代码块、引用等完整支持
- 亮色/暗色主题切换，偏好自动记忆
- 响应式设计，适配不同屏幕尺寸

## 🛠️ 技术栈

| 技术 | 用途 |
|------|------|
| **Python 3.10+** | 后端语言 |
| **FastAPI** | Web 框架，提供 RESTful API |
| **OpenAI SDK** | 对接大语言模型（兼容 DeepSeek 等接口） |
| **Pydantic** | 数据校验与序列化 |
| **marked.js** | 前端 Markdown 渲染 |
| **原生 HTML/CSS/JS** | 前端实现，无框架依赖 |

## 🚀 快速开始

```bash
# 克隆项目
git clone git@github_orserv:orserv/note-wiki.git
cd note-wiki

# 安装依赖
pip install -r requirements.txt

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入你的 API Key

# 启动服务
python main.py
```

访问 `http://localhost:8000` 开始使用。

## 📁 项目结构

```
note-wiki/
├── main.py                 # FastAPI 后端（路由、AI 交互、笔记管理）
├── requirements.txt        # Python 依赖
├── .env.example            # 环境变量模板
├── .gitignore
├── notes/                  # 笔记数据目录（JSON 文件，运行时生成）
└── static/
    ├── index.html          # 前端页面（双栏布局）
    ├── style.css           # 样式（亮色/暗色主题）
    └── app.js              # 前端交互逻辑
```

## 📡 API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/` | 前端页面 |
| `POST` | `/api/notes` | 创建笔记（支持 AI 自动生成） |
| `GET` | `/api/notes` | 获取笔记列表 |
| `GET` | `/api/notes/{id}` | 获取笔记详情 |
| `PUT` | `/api/notes/{id}` | 更新笔记 |
| `DELETE` | `/api/notes/{id}` | 删除笔记 |
| `POST` | `/api/notes/{id}/ask` | 对笔记追问 |
| `GET` | `/api/categories` | 获取分类统计 |

## 📜 License

MIT

---

<div align="center">

**⭐ 如果觉得不错，请给个 Star 支持一下！**

</div>
