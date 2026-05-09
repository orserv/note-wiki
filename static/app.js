/**
 * LLM-Wiki 个人智能笔记 - 前端交互逻辑
 * ==========================================
 * 本文件负责所有前端交互功能：
 * - 笔记列表管理（加载、筛选、渲染）
 * - 笔记的创建、编辑、删除
 * - 笔记内容的 Markdown 渲染
 * - 追问对话功能
 * - 主题切换（亮色/暗色）
 */

// ==================== 全局状态管理 ====================
// 使用一个统一的 state 对象管理应用状态
// 所有 UI 变更都通过修改 state 后重新渲染来实现
const state = {
    currentNote: null,      // 当前选中的笔记 ID
    notes: [],              // 笔记列表数据
    isLoading: false,       // 是否正在加载（防止重复请求）
    activeCategory: null,   // 当前筛选的分类（null 表示全部）
    theme: 'light'          // 当前主题：light / dark
};

// API 基础路径（所有接口都以 /api 开头）
const API_BASE_URL = '/api';

// ==================== DOM 元素引用缓存 ====================
// 提前获取所有需要操作的 DOM 元素，避免重复查询
const elements = {
    // 侧边栏相关
    noteList: document.getElementById('noteList'),
    noteCount: document.getElementById('noteCount'),
    categoryTags: document.getElementById('categoryTags'),
    newNoteBtn: document.getElementById('newNoteBtn'),
    themeBtn: document.getElementById('themeBtn'),

    // 笔记详情视图
    noteView: document.getElementById('noteView'),
    noteTitle: document.getElementById('noteTitle'),
    noteInfo: document.getElementById('noteInfo'),
    noteContent: document.getElementById('noteContent'),
    editBtn: document.getElementById('editBtn'),
    deleteNoteBtn: document.getElementById('deleteNoteBtn'),
    backBtn: document.getElementById('backBtn'),

    // 追问面板
    qaHistory: document.getElementById('qaHistory'),
    askInput: document.getElementById('askInput'),
    askBtn: document.getElementById('askBtn'),

    // 编辑视图
    noteEdit: document.getElementById('noteEdit'),
    editTitle: document.getElementById('editTitle'),
    editTitleInput: document.getElementById('editTitleInput'),
    editContentInput: document.getElementById('editContentInput'),
    saveNoteBtn: document.getElementById('saveNoteBtn'),
    cancelEditBtn: document.getElementById('cancelEditBtn'),

    // 空状态
    emptyState: document.getElementById('emptyState'),
    mainContent: document.getElementById('mainContent')
};

// ==================== 初始化 ====================

/**
 * 页面加载完成后执行初始化
 * 1. 绑定所有事件监听器
 * 2. 加载主题偏好
 * 3. 加载笔记列表和分类
 */
document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();           // 绑定事件
    loadTheme();            // 加载保存的主题
    await loadNotes();      // 加载笔记列表
    await loadCategories(); // 加载分类统计
});

/**
 * 绑定所有事件监听器
 * 将 DOM 事件与处理函数关联起来
 */
function bindEvents() {
    // 新建笔记按钮 → 打开编辑视图
    elements.newNoteBtn.addEventListener('click', () => openEditor());

    // 编辑按钮 → 以编辑模式打开当前笔记
    elements.editBtn.addEventListener('click', () => {
        if (state.currentNote) openEditor(state.currentNote);
    });

    // 删除按钮 → 删除当前笔记
    elements.deleteNoteBtn.addEventListener('click', deleteCurrentNote);

    // 返回按钮 → 回到空状态
    elements.backBtn.addEventListener('click', showEmpty);

    // 保存按钮 → 保存笔记
    elements.saveNoteBtn.addEventListener('click', saveNote);

    // 取消编辑按钮 → 关闭编辑视图
    elements.cancelEditBtn.addEventListener('click', () => {
        if (state.currentNote) {
            // 如果之前有选中的笔记，回到详情视图
            loadNoteDetail(state.currentNote);
        } else {
            showEmpty();
        }
    });

    // 追问发送按钮
    elements.askBtn.addEventListener('click', askQuestion);

    // 追问输入框回车发送
    elements.askInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') askQuestion();
    });

    // 主题切换按钮
    elements.themeBtn.addEventListener('click', toggleTheme);
}

// ==================== 主题管理 ====================

/**
 * 从 localStorage 加载保存的主题偏好
 * 用户上次选择的主题会在页面刷新后自动恢复
 */
function loadTheme() {
    const saved = localStorage.getItem('llm-wiki-theme') || 'light';
    applyTheme(saved);
}

/**
 * 切换亮色/暗色主题
 * 点击按钮时在两种主题间切换
 */
function toggleTheme() {
    const newTheme = state.theme === 'light' ? 'dark' : 'light';
    applyTheme(newTheme);
}

/**
 * 应用指定主题
 * @param {string} theme - 主题名称 ('light' 或 'dark')
 *
 * 实现方式：
 * 1. 在 body 上切换 theme-dark 类名
 * 2. CSS 变量会根据类名自动切换颜色值
 * 3. 保存到 localStorage 以便刷新后恢复
 */
function applyTheme(theme) {
    state.theme = theme;

    if (theme === 'dark') {
        document.body.classList.add('theme-dark');
        elements.themeBtn.textContent = '☀️';
    } else {
        document.body.classList.remove('theme-dark');
        elements.themeBtn.textContent = '🌙';
    }

    localStorage.setItem('llm-wiki-theme', theme);
}

// ==================== 笔记列表管理 ====================

/**
 * 从服务器加载笔记列表
 *
 * 流程：
 * 1. 向 GET /api/notes 发送请求
 * 2. 获取笔记列表数据
 * 3. 存入 state.notes
 * 4. 调用 renderNoteList() 渲染列表
 */
async function loadNotes() {
    try {
        const response = await fetch(`${API_BASE_URL}/notes`);
        const result = await response.json();

        if (result.code === 200) {
            state.notes = result.data || [];
            renderNoteList();
        }
    } catch (error) {
        console.error('加载笔记列表失败:', error);
    }
}

/**
 * 渲染笔记列表
 *
 * 根据当前筛选分类过滤笔记，然后生成列表 DOM。
 * 每个笔记条目显示：标题、分类标签、创建时间。
 * 点击条目加载对应的笔记详情。
 */
function renderNoteList() {
    const list = elements.noteList;
    list.innerHTML = '';

    // 根据分类筛选
    let filtered = state.notes;
    if (state.activeCategory) {
        filtered = filtered.filter(n => n.category === state.activeCategory);
    }

    // 更新笔记数量
    elements.noteCount.textContent = filtered.length;

    // 如果没有笔记，显示空提示
    if (filtered.length === 0) {
        list.innerHTML = `
            <div style="text-align: center; padding: 20px; color: var(--text-muted); font-size: 0.8rem;">
                ${state.activeCategory ? '该分类下暂无笔记' : '暂无笔记，点击上方按钮创建'}
            </div>
        `;
        return;
    }

    // 遍历生成每个笔记条目
    filtered.forEach(note => {
        const item = document.createElement('div');
        item.className = `note-item ${note.id === state.currentNote ? 'active' : ''}`;

        // 简化日期显示（只取月-日 时:分）
        const shortDate = note.created_at ? note.created_at.slice(5, 16).replace('-', '/') : '';

        item.innerHTML = `
            <div class="note-item-title">${escapeHtml(note.title)}</div>
            <div class="note-item-meta">
                <span class="note-item-category">${escapeHtml(note.category || '其他')}</span>
                <span>${shortDate}</span>
            </div>
        `;

        // 点击笔记条目 → 加载详情
        item.addEventListener('click', () => loadNoteDetail(note.id));
        list.appendChild(item);
    });
}

// ==================== 分类管理 ====================

/**
 * 从服务器加载分类统计
 *
 * 向 GET /api/categories 请求各分类的笔记数量
 * 然后渲染分类标签供用户筛选
 */
async function loadCategories() {
    try {
        const response = await fetch(`${API_BASE_URL}/categories`);
        const result = await response.json();

        if (result.code === 200) {
            renderCategories(result.data || {});
        }
    } catch (error) {
        console.error('加载分类失败:', error);
    }
}

/**
 * 渲染分类筛选标签
 *
 * @param {Object} categories - 分类统计对象，如 {"技术": 5, "科学": 3}
 *
 * 生成「全部」按钮 + 各分类按钮。
 * 点击按钮切换筛选分类，再次点击取消筛选。
 */
function renderCategories(categories) {
    const container = elements.categoryTags;
    container.innerHTML = '';

    // 「全部」标签
    const allTag = document.createElement('button');
    allTag.className = `category-tag ${!state.activeCategory ? 'active' : ''}`;
    allTag.textContent = `全部 (${state.notes.length})`;
    allTag.addEventListener('click', () => {
        state.activeCategory = null;
        renderNoteList();
        renderCategories(categories);
    });
    container.appendChild(allTag);

    // 各分类标签
    for (const [cat, count] of Object.entries(categories)) {
        const tag = document.createElement('button');
        tag.className = `category-tag ${state.activeCategory === cat ? 'active' : ''}`;
        tag.textContent = `${cat} (${count})`;
        tag.addEventListener('click', () => {
            state.activeCategory = state.activeCategory === cat ? null : cat;
            renderNoteList();
            renderCategories(categories);
        });
        container.appendChild(tag);
    }
}

// ==================== 笔记详情 ====================

/**
 * 加载并显示笔记详情
 *
 * @param {string} noteId - 笔记 ID
 *
 * 流程：
 * 1. 向 GET /api/notes/{noteId} 请求笔记完整数据
 * 2. 更新当前选中状态
 * 3. 渲染笔记标题、信息、内容（Markdown → HTML）
 * 4. 渲染追问历史
 * 5. 高亮列表中的对应条目
 */
async function loadNoteDetail(noteId) {
    try {
        const response = await fetch(`${API_BASE_URL}/notes/${noteId}`);
        const result = await response.json();

        if (result.code !== 200) {
            alert(result.message || '加载笔记失败');
            return;
        }

        const note = result.data;
        state.currentNote = noteId;

        // 设置标题
        elements.noteTitle.textContent = note.title;

        // 设置信息栏：分类 · 创建时间 · 更新时间
        const info = `${note.category || '其他'} · 创建于 ${note.created_at}`;
        elements.noteInfo.textContent = info;

        // 使用 marked 库将 Markdown 渲染为 HTML
        elements.noteContent.innerHTML = marked.parse(note.content);

        // 渲染追问历史
        renderQaHistory(note.qa_history || []);

        // 切换到详情视图
        showView('view');

        // 刷新列表以更新选中状态
        renderNoteList();

    } catch (error) {
        console.error('加载笔记详情失败:', error);
        alert('加载笔记失败');
    }
}

/**
 * 渲染追问历史
 *
 * @param {Array} history - 问答历史数组，每项包含 question 和 answer
 *
 * 将历史问答记录渲染为对话气泡样式
 */
function renderQaHistory(history) {
    const container = elements.qaHistory;
    container.innerHTML = '';

    if (history.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: var(--text-muted); font-size: 0.8rem;">
                💡 阅读笔记时，可以在这里向 AI 提问
            </div>
        `;
        return;
    }

    history.forEach(qa => {
        const item = document.createElement('div');
        item.className = 'qa-item';
        item.innerHTML = `
            <div class="qa-question">
                <span class="qa-icon">Q</span>
                <span class="qa-text">${escapeHtml(qa.question)}</span>
            </div>
            <div class="qa-answer">${escapeHtml(qa.answer)}</div>
        `;
        container.appendChild(item);
    });

    // 滚动到底部，显示最新的问答
    container.scrollTop = container.scrollHeight;
}

// ==================== 追问功能 ====================

/**
 * 向 AI 追问当前笔记相关问题
 *
 * 流程：
 * 1. 获取输入框中的问题文本
 * 2. 显示加载状态
 * 3. 向 POST /api/notes/{noteId}/ask 发送请求
 * 4. 获取 AI 回答后，追加到追问历史中
 * 5. 清空输入框
 */
async function askQuestion() {
    const question = elements.askInput.value.trim();
    if (!question || state.isLoading || !state.currentNote) return;

    elements.askInput.value = '';
    state.isLoading = true;

    // 先在 UI 中显示用户的问题
    appendQaToUI(question, null);

    try {
        const response = await fetch(`${API_BASE_URL}/notes/${state.currentNote}/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question })
        });

        const result = await response.json();

        // 移除加载状态，显示 AI 回答
        removeLoading();
        if (result.code === 200) {
            appendAnswerToUI(result.data);
        } else {
            appendAnswerToUI('抱歉，回答失败，请重试。');
        }
    } catch (error) {
        console.error('追问失败:', error);
        removeLoading();
        appendAnswerToUI('网络错误，请重试。');
    } finally {
        state.isLoading = false;
    }
}

/**
 * 在追问面板中追加一条问答（问题 + 加载动画）
 *
 * @param {string} question - 用户的问题
 */
function appendQaToUI(question) {
    // 如果显示空提示，先清空
    const emptyHint = elements.qaHistory.querySelector('[style]');
    if (emptyHint) elements.qaHistory.innerHTML = '';

    const item = document.createElement('div');
    item.className = 'qa-item';
    item.id = 'currentQa';
    item.innerHTML = `
        <div class="qa-question">
            <span class="qa-icon">Q</span>
            <span class="qa-text">${escapeHtml(question)}</span>
        </div>
        <div class="qa-answer">
            <div class="loading">
                <div class="loading-dot"></div>
                <div class="loading-dot"></div>
                <div class="loading-dot"></div>
            </div>
        </div>
    `;
    elements.qaHistory.appendChild(item);
    elements.qaHistory.scrollTop = elements.qaHistory.scrollHeight;
}

/**
 * 将 AI 回答填充到当前问答气泡中
 *
 * @param {string} answer - AI 的回答文本
 */
function appendAnswerToUI(answer) {
    const currentQa = document.getElementById('currentQa');
    if (currentQa) {
        const answerDiv = currentQa.querySelector('.qa-answer');
        answerDiv.textContent = answer;
        currentQa.id = '';  // 移除 ID，避免下次更新时误修改
    }
}

/**
 * 移除加载动画
 */
function removeLoading() {
    const loading = elements.qaHistory.querySelector('.loading');
    if (loading) {
        loading.parentElement.innerHTML = '';
    }
}

// ==================== 笔记编辑 ====================

/**
 * 打开编辑器
 *
 * @param {string|null} noteId - 笔记 ID（新建时为 null）
 *
 * 如果提供了 noteId，加载现有笔记数据填充到编辑器
 * 如果没有 noteId，清空编辑器进入新建模式
 */
async function openEditor(noteId = null) {
    if (noteId) {
        // 编辑模式：加载现有笔记
        try {
            const response = await fetch(`${API_BASE_URL}/notes/${noteId}`);
            const result = await response.json();

            if (result.code === 200) {
                elements.editTitle.textContent = '✏️ 编辑笔记';
                elements.editTitleInput.value = result.data.title;
                elements.editContentInput.value = result.data.content;
            }
        } catch (error) {
            alert('加载笔记失败');
            return;
        }
    } else {
        // 新建模式：清空编辑器
        elements.editTitle.textContent = '📝 新建笔记';
        elements.editTitleInput.value = '';
        elements.editContentInput.value = '';
    }

    showView('edit');
}

/**
 * 保存笔记
 *
 * 判断当前是新建还是编辑模式：
 * - 有 state.currentNote → PUT 更新
 * - 没有 → POST 新建
 *
 * 新建时如果内容为空，后端会自动调用 AI 生成
 */
async function saveNote() {
    const title = elements.editTitleInput.value.trim();
    const content = elements.editContentInput.value.trim();

    if (!title) {
        alert('请输入笔记标题');
        return;
    }

    state.isLoading = true;
    elements.saveNoteBtn.textContent = '保存中...';
    elements.saveNoteBtn.disabled = true;

    try {
        let response;

        if (state.currentNote) {
            // 更新已有笔记
            response = await fetch(`${API_BASE_URL}/notes/${state.currentNote}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, content })
            });
        } else {
            // 创建新笔记
            response = await fetch(`${API_BASE_URL}/notes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, content })
            });
        }

        const result = await response.json();

        if (result.code === 200) {
            // 保存成功，更新状态
            state.currentNote = result.data.id;
            await loadNotes();          // 刷新笔记列表
            await loadCategories();     // 刷新分类统计
            loadNoteDetail(result.data.id);  // 显示笔记详情
        } else {
            alert(result.message || '保存失败');
        }
    } catch (error) {
        console.error('保存笔记失败:', error);
        alert('保存失败，请重试');
    } finally {
        state.isLoading = false;
        elements.saveNoteBtn.textContent = '💾 保存';
        elements.saveNoteBtn.disabled = false;
    }
}

/**
 * 删除当前笔记
 *
 * 弹出确认对话框，确认后删除笔记并返回空状态
 */
async function deleteCurrentNote() {
    if (!state.currentNote) return;

    if (!confirm('确定要删除这篇笔记吗？此操作不可撤销。')) return;

    try {
        const response = await fetch(`${API_BASE_URL}/notes/${state.currentNote}`, {
            method: 'DELETE'
        });

        const result = await response.json();

        if (result.code === 200) {
            state.currentNote = null;
            await loadNotes();
            await loadCategories();
            showEmpty();
        } else {
            alert(result.message || '删除失败');
        }
    } catch (error) {
        console.error('删除笔记失败:', error);
        alert('删除失败');
    }
}

// ==================== 视图切换 ====================

/**
 * 显示指定视图
 *
 * @param {string} view - 视图名称
 *   'empty' - 空状态（欢迎页）
 *   'view'  - 笔记详情（阅读 + 追问）
 *   'edit'  - 编辑器
 *
 * 通过控制 display 属性实现视图切换
 */
function showView(view) {
    elements.emptyState.style.display = view === 'empty' ? 'flex' : 'none';
    elements.noteView.style.display = view === 'view' ? 'flex' : 'none';
    elements.noteEdit.style.display = view === 'edit' ? 'flex' : 'none';
}

/**
 * 显示空状态视图
 */
function showEmpty() {
    state.currentNote = null;
    showView('empty');
    renderNoteList();
}

// ==================== 工具函数 ====================

/**
 * HTML 转义，防止 XSS 攻击
 *
 * 将特殊字符（<, >, &, ", '）转换为 HTML 实体
 * 这是防止跨站脚本攻击的基本手段
 *
 * @param {string} text - 原始文本
 * @returns {string} 转义后的安全文本
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
