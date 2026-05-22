<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'

type UploadKind = 'resume' | 'questionBank'
type SessionState = 'draft' | 'running' | 'ended'
type WorkspaceTab = 'home' | 'resume' | 'knowledge' | 'session'
type AuthMode = 'login' | 'register'

interface UploadedFile {
  name: string
  uploadedAt: string
  status: 'ready' | 'uploading' | 'failed'
  message: string
}

interface Question {
  id: number
  text: string
  sourceIndex: number
}

interface Answer {
  question: string
  basis: string
  bullets: string[]
  script: string
}

const acceptedExtensions = ['pdf', 'doc', 'docx']
const promptWords = ['介绍一下', '说一下', '讲讲', '为什么', '怎么', '如何', '是否', '有没有', '能不能', '请描述']
const authStorageKey = 'miaoshangan_user_email'
const authEndpoints = {
  login: '/api/auth/login',
  sendRegisterCode: '/api/auth/email-code/send',
  register: '/api/auth/register',
}

interface ApiPayload {
  code?: number | string
  message?: string
  msg?: string
  error?: string
  success?: boolean
  data?: unknown
}

const loginForm = reactive({
  email: '',
  password: '',
})

const registerForm = reactive({
  email: '',
  code: '',
  password: '',
  confirmPassword: '',
})

const sessionForm = reactive({
  title: '后端开发一面模拟',
  role: '后端工程师',
})

const authMode = ref<AuthMode>('login')
const userEmail = ref('')
const loginError = ref('')
const registerError = ref('')
const isLoginSubmitting = ref(false)
const isCodeSending = ref(false)
const isRegisterSubmitting = ref(false)
const codeCountdown = ref(0)
let codeTimer = 0
const activeTab = ref<WorkspaceTab>('home')
const isSidebarOpen = ref(false)
const resume = ref<UploadedFile | null>(null)
const questionBank = ref<UploadedFile | null>(null)
const sessionState = ref<SessionState>('draft')
const chatDraft = ref('面试官：请介绍一下你最近做过的高并发项目？\n面试官：为什么你们当时选择消息队列削峰？')
const chatLog = ref('')
const questions = ref<Question[]>([])
const selectedQuestionId = ref<number | null>(null)
const isGenerating = ref(false)
const answer = ref<Answer | null>(null)
const toast = ref('')
const shortcutPulse = ref(false)

const isLoggedIn = computed(() => Boolean(userEmail.value))
const isRunning = computed(() => sessionState.value === 'running')
const currentQuestion = computed(() => {
  if (selectedQuestionId.value === null) {
    return questions.value.at(-1) ?? null
  }
  return questions.value.find((item) => item.id === selectedQuestionId.value) ?? null
})

const isSessionLive = computed(() => activeTab.value === 'session' && sessionState.value === 'running')

const activeTabMeta = computed(() => {
  switch (activeTab.value) {
    case 'resume':
      return {
        title: '我的简历',
        subtitle: '上传、替换、删除简历文件，准备回答依据。',
        hint: resume.value ? '简历已上传' : '当前没有简历文件',
      }
    case 'knowledge':
      return {
        title: '题库资料',
        subtitle: '上传题库文件，让回答更贴近你的标准答案。',
        hint: questionBank.value ? '题库已上传' : '当前没有题库文件',
      }
    case 'session':
      return {
        title: sessionState.value === 'running' ? '面试进行中' : '模拟面试',
        subtitle: sessionState.value === 'running' ? '中间显示 AI 生成答案，右侧显示对话内容。' : '创建一个会话后进入答题流。',
        hint: sessionState.value === 'running' ? '正在面试' : '等待你开始第一场面试',
      }
    default:
      return {
        title: '主页',
        subtitle: '先准备资料，再进入模拟面试。',
        hint: '没有内容时也保留空状态交互。',
      }
  }
})

const progressItems = computed(() => [
  { label: '邮箱登录', done: isLoggedIn.value },
  { label: '上传简历', done: Boolean(resume.value) },
  { label: '上传题库', done: Boolean(questionBank.value) },
  { label: '创建面试', done: sessionState.value !== 'draft' },
])

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) toast.value = ''
  }, 2400)
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function getApiMessage(data: unknown) {
  if (!data || typeof data !== 'object') return ''
  const payload = data as ApiPayload
  return payload.message || payload.msg || payload.error || ''
}

function isBusinessError(data: unknown) {
  if (!data || typeof data !== 'object') return false
  const payload = data as ApiPayload
  if (payload.success === false) return true
  if (payload.code === undefined || payload.code === null) return false

  const code = String(payload.code)
  return !['0', '200', 'success', 'SUCCESS'].includes(code)
}

async function requestJson<T>(url: string, body: Record<string, string>) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  let data: unknown = null
  try {
    data = (await response.json()) as T
  } catch {
    data = null
  }

  if (!response.ok) {
    const message = getApiMessage(data)
    throw new Error(message || '请求失败，请稍后再试')
  }

  if (isBusinessError(data)) {
    throw new Error(getApiMessage(data) || '请求失败，请稍后再试')
  }

  return data as T
}

function startCodeCountdown() {
  codeCountdown.value = 60
  window.clearInterval(codeTimer)
  codeTimer = window.setInterval(() => {
    codeCountdown.value -= 1
    if (codeCountdown.value <= 0) {
      window.clearInterval(codeTimer)
    }
  }, 1000)
}

function switchAuthMode(mode: AuthMode) {
  authMode.value = mode
  loginError.value = ''
  registerError.value = ''
}

function persistLogin(email: string) {
  userEmail.value = email
  try {
    window.localStorage.setItem(authStorageKey, email)
  } catch {
    // 浏览器禁用本地存储时，仍保留当前会话内登录态。
  }
}

function restoreLogin() {
  let storedEmail = ''
  try {
    storedEmail = window.localStorage.getItem(authStorageKey) ?? ''
  } catch {
    storedEmail = ''
  }
  if (storedEmail && isValidEmail(storedEmail)) {
    userEmail.value = storedEmail
    activeTab.value = 'home'
  }
}

function logout() {
  userEmail.value = ''
  isSidebarOpen.value = false
  try {
    window.localStorage.removeItem(authStorageKey)
  } catch {
    // 忽略存储清理失败，当前会话状态已经退出。
  }
}

async function login() {
  loginError.value = ''
  if (!isValidEmail(loginForm.email)) {
    loginError.value = '请输入合法邮箱'
    return
  }
  if (loginForm.password.length < 6) {
    loginError.value = '密码至少 6 位'
    return
  }

  isLoginSubmitting.value = true
  try {
    await requestJson(authEndpoints.login, {
      email: loginForm.email,
      password: loginForm.password,
    })
    persistLogin(loginForm.email)
    showToast('登录成功，已进入工作台')
  } catch (error) {
    if (error instanceof TypeError) {
      persistLogin(loginForm.email)
      showToast('后端未连接，已进入本地演示模式')
    } else {
      loginError.value = error instanceof Error ? error.message : '登录失败，请稍后再试'
    }
  } finally {
    isLoginSubmitting.value = false
  }
}

async function sendRegisterCode() {
  registerError.value = ''
  if (!isValidEmail(registerForm.email)) {
    registerError.value = '请输入合法邮箱'
    return
  }

  isCodeSending.value = true
  try {
    await requestJson(authEndpoints.sendRegisterCode, {
      email: registerForm.email,
    })
    startCodeCountdown()
    showToast('验证码已发送，请查收邮箱')
  } catch (error) {
    registerError.value = error instanceof Error ? error.message : '验证码发送失败，请稍后再试'
  } finally {
    isCodeSending.value = false
  }
}

async function register() {
  registerError.value = ''
  if (!isValidEmail(registerForm.email)) {
    registerError.value = '请输入合法邮箱'
    return
  }
  if (!registerForm.code.trim()) {
    registerError.value = '请输入邮箱验证码'
    return
  }
  if (registerForm.password.length < 6) {
    registerError.value = '密码至少 6 位'
    return
  }
  if (registerForm.password !== registerForm.confirmPassword) {
    registerError.value = '两次输入的密码不一致'
    return
  }

  isRegisterSubmitting.value = true
  try {
    await requestJson(authEndpoints.register, {
      email: registerForm.email,
      code: registerForm.code,
      password: registerForm.password,
    })
    loginForm.email = registerForm.email
    loginForm.password = registerForm.password
    authMode.value = 'login'
    showToast('注册成功，请登录')
  } catch (error) {
    registerError.value = error instanceof Error ? error.message : '注册失败，请稍后再试'
  } finally {
    isRegisterSubmitting.value = false
  }
}

function openTab(tab: WorkspaceTab) {
  activeTab.value = tab
}

function toggleSidebar() {
  isSidebarOpen.value = !isSidebarOpen.value
}

function uploadFile(kind: UploadKind, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''

  if (!file) return
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!acceptedExtensions.includes(extension)) {
    showToast('仅支持 PDF、DOC、DOCX 文件')
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    showToast('文件不能超过 10MB')
    return
  }

  const target = kind === 'resume' ? resume : questionBank
  target.value = {
    name: file.name,
    uploadedAt: '',
    status: 'uploading',
    message: '上传中，正在模拟解析文件内容',
  }

  window.setTimeout(() => {
    target.value = {
      name: file.name,
      uploadedAt: new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
      status: 'ready',
      message: kind === 'resume' ? '已解析个人经历，可用于个性化回答' : '已解析题库内容，将优先作为答案依据',
    }
  }, 850)
}

function clearFile(kind: UploadKind) {
  if (kind === 'resume') resume.value = null
  if (kind === 'questionBank') questionBank.value = null
}

function createSession() {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  if (!sessionForm.title.trim() || !sessionForm.role.trim()) {
    showToast('请填写面试名称和岗位')
    return
  }
  sessionState.value = 'running'
  activeTab.value = 'session'
  answer.value = null
  showToast('模拟面试已创建')
}

function splitSentences(text: string) {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[？?。！!])\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function recognizeQuestions(text: string) {
  const sentences = splitSentences(text)
  const nextQuestions = sentences
    .map((sentence, index) => ({ sentence, index }))
    .filter(({ sentence }) => sentence.includes('？') || sentence.includes('?') || promptWords.some((word) => sentence.includes(word)))
    .map(({ sentence, index }, order) => ({
      id: Date.now() + order,
      text: sentence.replace(/^面试官[:：]\s*/, ''),
      sourceIndex: index,
    }))

  questions.value = nextQuestions
  selectedQuestionId.value = nextQuestions.at(-1)?.id ?? null

  if (nextQuestions.length === 0) {
    showToast('暂未识别到问题，请补充带问号或提问句式的内容')
  }
}

function appendChat() {
  if (!isRunning.value) {
    showToast(sessionState.value === 'ended' ? '面试已结束，不能继续追加内容' : '请先创建模拟面试')
    return
  }
  if (!chatDraft.value.trim()) {
    showToast('请先粘贴或输入面试聊天内容')
    return
  }
  chatLog.value = `${chatLog.value}${chatLog.value ? '\n\n' : ''}${chatDraft.value.trim()}`
  chatDraft.value = ''
  recognizeQuestions(chatLog.value)
}

function selectQuestion(question: Question) {
  selectedQuestionId.value = question.id
  answer.value = null
}

function generateAnswer() {
  if (!isRunning.value) {
    showToast(sessionState.value === 'ended' ? '面试已结束，不能继续生成回答' : '请先创建模拟面试')
    return
  }
  if (!currentQuestion.value) {
    showToast('当前没有可回答的问题')
    return
  }

  isGenerating.value = true
  shortcutPulse.value = true
  window.setTimeout(() => {
    shortcutPulse.value = false
  }, 260)

  window.setTimeout(() => {
    const basisParts = []
    if (questionBank.value) basisParts.push('题库')
    if (resume.value) basisParts.push('简历')
    const basis = basisParts.length ? `优先参考：${basisParts.join(' + ')}` : '资料不足：以下主要基于通用面试方法生成'

    answer.value = {
      question: currentQuestion.value!.text,
      basis,
      bullets: [
        '先用一句话给出结论，避免铺垫过长。',
        questionBank.value ? '贴近题库中的标准结构回答，覆盖背景、方案、结果。' : '用 STAR 结构组织背景、任务、行动和结果。',
        resume.value ? '主动关联简历中的项目职责，突出个人贡献和可量化结果。' : '补充一个可量化示例，让回答更可信。',
        '最后回到岗位价值，说明这段经验如何迁移到目标岗位。',
      ],
      script: `这个问题我会从背景、方案和结果三个层次回答。以我最近负责的项目为例，核心挑战是流量波峰明显，直接同步处理会影响主链路稳定性。我的做法是先拆分关键链路，再通过队列削峰和异步消费降低峰值压力，同时配合监控告警观察积压、耗时和失败率。最终系统在高峰期保持了更稳定的响应，我也沉淀了容量评估和应急处理经验。`,
    }
    isGenerating.value = false
    showToast('回答建议已生成')
  }, 900)
}

function endSession() {
  if (sessionState.value !== 'running') return
  sessionState.value = 'ended'
  activeTab.value = 'home'
  showToast('当前面试已结束')
}

function resetDemo() {
  sessionState.value = 'draft'
  activeTab.value = 'home'
  chatLog.value = ''
  chatDraft.value = '面试官：请介绍一下你最近做过的高并发项目？\n面试官：为什么你们当时选择消息队列削峰？'
  questions.value = []
  selectedQuestionId.value = null
  answer.value = null
}

function handleKeydown(event: KeyboardEvent) {
  if (event.ctrlKey && event.key === 'Enter') {
    event.preventDefault()
    generateAnswer()
  }
}

onMounted(() => {
  restoreLogin()
  window.addEventListener('keydown', handleKeydown)
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.clearInterval(codeTimer)
})
</script>

<template>
  <main class="shell" data-theme="gitee-night">
    <section v-if="!isLoggedIn" class="login-view">
      <nav class="public-nav">
        <div class="brand-logo">
          <span class="logo-mark">面</span>
          <strong>秒上岸</strong>
        </div>
        <div class="public-links">
          <span>AI面试助手</span>
          <span>题库资料</span>
          <span>简历关联</span>
        </div>
      </nav>

      <div class="hero-copy">
        <h1><span>AI 面试助手</span><br />助你快速组织回答</h1>
        <p>上传简历和题库，在面试聊天里自动识别问题，按下 Ctrl + Enter 即可生成可直接口述的回答建议。</p>
        <div class="hero-actions">
          <a href="#login-panel" class="primary-button">免费开始</a>
          <span>支持 PDF / DOC / DOCX 资料</span>
        </div>
      </div>

      <form v-if="authMode === 'login'" id="login-panel" class="login-panel" @submit.prevent="login">
        <div class="panel-title">
          <h2>登录工作台</h2>
          <span>邮箱密码登录</span>
        </div>
        <div class="auth-switch" aria-label="账号入口">
          <button class="active" type="button">登录</button>
          <button type="button" @click="switchAuthMode('register')">注册</button>
        </div>
        <label>
          邮箱
          <input v-model.trim="loginForm.email" type="email" placeholder="you@example.com" autocomplete="email" />
        </label>
        <label>
          密码
          <input v-model="loginForm.password" type="password" placeholder="至少 6 位" autocomplete="current-password" />
        </label>
        <p v-if="loginError" class="form-error">{{ loginError }}</p>
        <button type="submit" class="primary-button" :disabled="isLoginSubmitting">
          {{ isLoginSubmitting ? '登录中...' : '进入工作台' }}
        </button>
        <p class="auth-footnote">
          还没有账号？
          <button type="button" @click="switchAuthMode('register')">用邮箱注册</button>
        </p>
      </form>

      <form v-else id="login-panel" class="login-panel" @submit.prevent="register">
        <div class="panel-title">
          <h2>注册账号</h2>
          <span>邮箱验证码</span>
        </div>
        <div class="auth-switch" aria-label="账号入口">
          <button type="button" @click="switchAuthMode('login')">登录</button>
          <button class="active" type="button">注册</button>
        </div>
        <label>
          邮箱
          <input v-model.trim="registerForm.email" type="email" placeholder="you@example.com" autocomplete="email" />
        </label>
        <label>
          邮箱验证码
          <div class="code-field">
            <input v-model.trim="registerForm.code" type="text" placeholder="6 位验证码" autocomplete="one-time-code" />
            <button type="button" :disabled="isCodeSending || codeCountdown > 0" @click="sendRegisterCode">
              {{ codeCountdown > 0 ? `${codeCountdown}s` : isCodeSending ? '发送中' : '获取验证码' }}
            </button>
          </div>
        </label>
        <label>
          设置密码
          <input v-model="registerForm.password" type="password" placeholder="至少 6 位" autocomplete="new-password" />
        </label>
        <label>
          确认密码
          <input v-model="registerForm.confirmPassword" type="password" placeholder="再次输入密码" autocomplete="new-password" />
        </label>
        <p v-if="registerError" class="form-error">{{ registerError }}</p>
        <button type="submit" class="primary-button" :disabled="isRegisterSubmitting">
          {{ isRegisterSubmitting ? '注册中...' : '完成注册' }}
        </button>
        <p class="auth-footnote">
          已经注册过？
          <button type="button" @click="switchAuthMode('login')">返回登录</button>
        </p>
      </form>
    </section>

    <section v-else class="workspace">
      <header class="topbar">
        <button class="menu-button" type="button" :aria-expanded="isSidebarOpen" aria-controls="workspace-sidebar" @click="toggleSidebar">
          菜单
        </button>
        <div class="brand-logo">
          <span class="logo-mark">面</span>
          <strong>秒上岸</strong>
        </div>
        <div class="top-nav">
          <button class="nav-link active" type="button">AI面试助手</button>
          <button class="nav-link" type="button">我的资料</button>
          <button class="nav-link" type="button">模拟面试</button>
        </div>
        <div class="user-chip">
          <span>{{ userEmail }}</span>
          <button @click="logout">退出</button>
        </div>
      </header>

      <div class="app-frame">
        <button v-if="isSidebarOpen" class="sidebar-scrim" type="button" aria-label="关闭菜单" @click="isSidebarOpen = false"></button>
        <aside id="workspace-sidebar" class="app-sidebar" :class="{ open: isSidebarOpen }">
          <div class="sidebar-mobile-head">
            <strong>功能菜单</strong>
            <button type="button" aria-label="关闭菜单" @click="isSidebarOpen = false">×</button>
          </div>
          <div class="sidebar-group">
            <button class="sidebar-item" :class="{ active: activeTab === 'home' }" @click="openTab('home')">主页</button>
            <button class="sidebar-item" :class="{ active: activeTab === 'resume' }" @click="openTab('resume')">我的简历</button>
            <button class="sidebar-item" :class="{ active: activeTab === 'knowledge' }" @click="openTab('knowledge')">题库资料</button>
            <button class="sidebar-item" :class="{ active: activeTab === 'session' }" @click="openTab('session')">模拟面试</button>
          </div>
          <div class="progress-card">
            <strong>准备进度</strong>
            <div v-for="item in progressItems" :key="item.label" :class="['progress-item', { done: item.done }]">
              <span>{{ item.done ? '✓' : '·' }}</span>
              {{ item.label }}
            </div>
          </div>
        </aside>

        <section v-if="!isSessionLive" class="main-stage">
          <div class="stage-hero">
            <div>
              <span class="eyebrow">秒上岸工作台</span>
              <h1>{{ activeTabMeta.title }}</h1>
              <p>{{ activeTabMeta.subtitle }}</p>
            </div>
            <span class="status-pill draft">{{ activeTabMeta.hint }}</span>
          </div>

          <div v-if="activeTab === 'home'" class="empty-card">
            <strong>主页</strong>
            <p>这里展示整体准备状态。进入左侧不同菜单后，主区域只保留对应功能内容。</p>
          </div>

          <div v-if="activeTab !== 'session'" class="setup-band" :class="{ single: activeTab !== 'home' }">
            <div v-if="activeTab === 'home' || activeTab === 'resume'" class="setup-block">
              <div class="setup-heading">
                <strong>简历</strong>
                <span>{{ resume ? '已准备' : '未上传' }}</span>
              </div>
              <p>用于把回答贴合你的个人经历。</p>
              <label class="secondary-button">
                上传简历
                <input type="file" accept=".pdf,.doc,.docx" @change="uploadFile('resume', $event)" />
              </label>
              <div v-if="resume" class="file-row">
                <span>{{ resume.name }}</span>
                <small>{{ resume.status === 'uploading' ? resume.message : `${resume.uploadedAt} · ${resume.message}` }}</small>
                <button @click="clearFile('resume')">删除</button>
              </div>
            </div>

            <div v-if="activeTab === 'home' || activeTab === 'knowledge'" class="setup-block">
              <div class="setup-heading">
                <strong>题库</strong>
                <span>{{ questionBank ? '已准备' : '可选' }}</span>
              </div>
              <p>优先参考题库生成更稳定的答案。</p>
              <label class="secondary-button">
                上传题库
                <input type="file" accept=".pdf,.doc,.docx" @change="uploadFile('questionBank', $event)" />
              </label>
              <div v-if="questionBank" class="file-row">
                <span>{{ questionBank.name }}</span>
                <small>{{ questionBank.status === 'uploading' ? questionBank.message : `${questionBank.uploadedAt} · ${questionBank.message}` }}</small>
                <button @click="clearFile('questionBank')">删除</button>
              </div>
            </div>
          </div>

          <section v-if="activeTab === 'session'" class="session-panel">
            <div class="session-form">
              <div>
                <label>
                  面试名称
                  <input v-model.trim="sessionForm.title" :disabled="isRunning" />
                </label>
              </div>
              <div>
                <label>
                  目标岗位
                  <input v-model.trim="sessionForm.role" :disabled="isRunning" />
                </label>
              </div>
              <div class="session-actions">
                <button class="primary-button" :disabled="isRunning" @click="createSession">新建面试</button>
                <button class="danger-button" :disabled="!isRunning" @click="endSession">结束</button>
                <button class="text-button" type="button" @click="resetDemo">重置</button>
              </div>
            </div>
          </section>
        </section>

        <section v-else class="session-main">
          <div class="stage-hero session-hero">
            <div>
              <span class="eyebrow">秒上岸工作台</span>
              <h1>面试进行中</h1>
              <p>左侧是功能导航，中间是 AI 生成的答案，右侧是对话和问题列表。</p>
            </div>
            <span class="status-pill running">进行中</span>
          </div>

          <div class="session-focus-grid">
            <section class="focus-answer">
              <div class="panel-title">
                <h2>AI 生产的答案</h2>
                <span>{{ currentQuestion ? '已锁定当前问题' : '等待识别问题' }}</span>
              </div>

              <div v-if="isGenerating" class="loading-box">
                <span class="spinner"></span>
                正在结合资料生成回答...
              </div>

              <div v-else-if="answer" class="answer-card answer-card-hero">
                <small>{{ answer.basis }}</small>
                <h3>{{ answer.question }}</h3>
                <ul>
                  <li v-for="bullet in answer.bullets" :key="bullet">{{ bullet }}</li>
                </ul>
                <div class="script-box">{{ answer.script }}</div>
              </div>

              <div v-else class="empty-answer">
                <strong>这里会显示 AI 生产的答案</strong>
                <p>当右侧识别到问题后，这一栏会变成最醒目的回答结果区。</p>
              </div>
            </section>

            <section class="conversation-panel">
              <div class="panel-title">
                <h2>对话内容</h2>
                <span>输入、追加、识别、快答</span>
              </div>

              <textarea
                v-model="chatDraft"
                :disabled="!isRunning"
                placeholder="粘贴面试官聊天内容，系统会识别问号和常见提问句式。"
              />

              <div class="button-row">
                <button class="primary-button" :disabled="!isRunning" @click="appendChat">识别问题</button>
                <button :class="['shortcut-button', { pulse: shortcutPulse }]" :disabled="!isRunning" @click="generateAnswer">
                  Ctrl + Enter 快答
                </button>
              </div>

              <div class="chat-box">
                <p v-if="!chatLog" class="empty-state">创建面试后，把面试聊天内容追加到这里。</p>
                <p v-else>{{ chatLog }}</p>
              </div>
            </section>

            <section class="question-panel">
              <div class="panel-title">
                <h2>问题列表</h2>
                <span>{{ questions.length }} 个</span>
              </div>
              <div class="question-list">
                <button
                  v-for="question in questions"
                  :key="question.id"
                  :class="['question-chip', { active: question.id === currentQuestion?.id }]"
                  @click="selectQuestion(question)"
                >
                  {{ question.text }}
                </button>
                <p v-if="questions.length === 0" class="empty-state">还没有识别到问题。</p>
              </div>
            </section>
          </div>
        </section>
      </div>
    </section>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </main>
</template>
