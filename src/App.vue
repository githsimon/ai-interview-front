<script setup lang="ts">
import QRCode from 'qrcode'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { privacyDocument } from './legal/privacyContent'
import { termsDocument } from './legal/termsContent'
import type { LegalDocument } from './legal/types'

type UploadKind = 'resume' | 'questionBank'
type SessionState = 'draft' | 'running'
type WorkspaceTab = 'resume' | 'knowledge' | 'session' | 'interview'
type InterviewMode = 'mobile' | 'desktop'
type QuickAnswerSource = 'shortcut' | 'sentence' | 'button'
type AsrStatus = 'idle' | 'connecting' | 'authenticating' | 'ready' | 'live' | 'stopping' | 'error' | 'closed'
type MicMonitorState = 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported'
type InterviewSessionStatus = 'created' | 'in_progress' | 'completed' | string
type PaymentOrderStatus = 'PENDING' | 'PAID' | 'CLOSED' | 'EXPIRED' | 'FAILED' | string
type LegalPageKind = 'terms' | 'privacy'
interface UploadedFile {
  name: string
  uploadedAt: string
  status: 'ready' | 'uploading' | 'failed'
  message: string
  fileSize?: number | null
}

interface Question {
  id: number
  text: string
  sourceIndex: number
}

interface AnswerPage {
  id: number
  question: string
  basis: string
  answerPoints: string[]
  followUpTips: string[]
  generatedAnswer: string
  createdAt: string
  source: QuickAnswerSource
  matchedQuestion?: string
  matchedAnswer?: string
  similarityScore?: number | null
  matchedResumeSnippets?: ResumeSnippet[]
  provider?: string
  isStreamingStarted?: boolean
}

interface InterviewLine {
  id: number
  text: string
  source: 'manual' | 'speech'
  createdAt: string
  speakerId?: string
  speakerLabel?: string
  asrSegments?: AsrSegment[]
  hasPartial?: boolean
}

interface InterviewAnswerRequest {
  questions: string[]
  provider: string
}

interface InterviewAnswerResponse {
  detectedQuestion?: string
  question?: string
  matchedQuestion?: string
  matchedAnswer?: string
  similarityScore?: number
  matchedResumeSnippets?: ResumeSnippet[]
  generatedAnswer?: string
  answer?: string
  answerPoints?: string[]
  followUpTips?: string[]
  basis?: string
  provider?: string
}

interface QuickAnswerStreamEvent extends InterviewAnswerResponse {
  type?: 'metadata' | 'delta' | 'done' | 'error' | string
  content?: string
}

interface AuthResponseData {
  token?: string
  accessToken?: string
  jwt?: string
}

interface AsrQuota {
  balanceSeconds: number
  balanceMinutes: number
  totalGrantedSeconds: number
  totalUsedSeconds: number
}

interface RechargePackage {
  packageId: string
  name: string
  priceCents: number
  grantSeconds: number
  description: string
}

interface PaymentOrder {
  orderId: string
  status: PaymentOrderStatus
  amountCents: number
  grantSeconds: number
  qrCodeUrl?: string
  qrCodeContent?: string
  expiresAt?: string | null
  quota?: AsrQuota
}

interface ResumeInfo {
  id: number
  fileName?: string | null
  fileType?: string | null
  fileSize?: number | null
  uploadedAt?: string | null
  updatedAt?: string | null
  profileSummary?: string | null
}

interface KnowledgeImportFailure {
  index: number
  reason: string
}

interface KnowledgeImportResult {
  fileName?: string | null
  fileType?: string | null
  fileSize?: number | null
  totalCount?: number
  successCount?: number
  failedCount?: number
  failures?: KnowledgeImportFailure[]
  uploadedAt?: string | null
}

interface KnowledgeItem {
  id: number
  question: string
  answer: string
  category?: string | null
  tags: string[]
  createdAt?: string | null
  updatedAt?: string | null
}

interface KnowledgePage {
  items: KnowledgeItem[]
  page: number
  size: number
  total: number
}

interface ResumeSnippet {
  sourceId?: number
  content: string
  similarityScore?: number
}

interface AsrClientMessage {
  command: 'AUTH' | 'START' | 'STOP'
  token?: string
  requestId?: string
  interviewSessionId?: number | string
}

type AsrServerMessageType = 'AUTH_OK' | 'AUTH_FAILED' | 'READY' | 'PARTIAL' | 'FINAL' | 'ERROR' | 'CLOSED'

interface AsrServerMessage {
  type?: AsrServerMessageType | string
  text?: string
  finalResult?: boolean
  requestId?: string
  message?: string
  speakerId?: string | number
  speakerLabel?: string
  segmentId?: string | number
  segments?: AsrSegmentPayload[]
  startTimeMs?: number
  endTimeMs?: number
}

interface SpeechSpeakerInfo {
  speakerId: string
  speakerLabel: string
}

interface AsrSegmentPayload {
  segmentId?: string | number
  text?: string
  speakerId?: string | number | null
  speakerLabel?: string
  definite?: boolean
  startTimeMs?: number | null
  endTimeMs?: number | null
}

interface AsrSegment {
  segmentId: string
  text: string
  speakerId: string
  speakerLabel: string
  definite: boolean
  startTimeMs?: number | null
  endTimeMs?: number | null
}

interface InterviewSessionSummary {
  id: number
  title: string
  jobTitle: string
  language: string
  status: InterviewSessionStatus
  startedAt?: string | null
  completedAt?: string | null
  createdAt?: string | null
  updatedAt?: string | null
}

interface InterviewTranscriptSegment {
  id?: number
  segmentId?: string | number
  segmentIndex?: number
  speakerId?: string | number | null
  speakerLabel?: string | null
  text?: string | null
  definite?: boolean
  startTimeMs?: number | null
  endTimeMs?: number | null
  createdAt?: string | null
  updatedAt?: string | null
}

interface TranscriptSegmentPageInfo {
  totalElements: number
  totalPages: number
  defaultPageSize: number
  latestPage: number | null
}

interface TranscriptSegmentPage {
  page: number
  size: number
  totalElements: number
  totalPages: number
  hasPrevious: boolean
  hasNext: boolean
  items: InterviewTranscriptSegment[]
}

interface InterviewSessionDetail extends InterviewSessionSummary {
  jobDescription?: string | null
  transcriptText?: string | null
  transcriptSegments?: InterviewTranscriptSegment[]
  transcriptSegmentPageInfo?: TranscriptSegmentPageInfo
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}

const acceptedExtensions = ['pdf', 'doc', 'docx']
const promptWords = ['介绍一下', '说一下', '讲讲', '为什么', '怎么', '如何', '是否', '有没有', '能不能', '请描述']
const speechNoiseWords = ['嗯', '啊', '呃', '额', '喂', '哦', '噢', '哎', '唉', '诶', '哈']
const usageGuideUrl = 'https://my.feishu.cn/wiki/JUxIwqKFzilD9XkjmjRcQTybnGb'
const siteIcpRecord = '粤ICP备2026069734号'
const siteIcpRecordUrl = 'https://beian.miit.gov.cn/'

const authStorageKey = 'miaoshangan_user_email'
const authTokenStorageKey = 'miaoshangan_auth_token'
const loginEmailDraftStorageKey = 'miaoshangan_login_email_draft'
const interviewAnswerPagesStoragePrefix = 'miaoshangan_interview_answer_pages'
const asrSampleRate = 16000
const asrFrameSize = 4096
const asrEndpoint = '/ws/asr'
const apiBase = '/api'
const asrQuotaEndpoint = `${apiBase}/asr/quota/me`
const asrMinStartSeconds = 60
const asrInsufficientBalanceMessage = 'ASR 时长余额不足'
const asrStopGraceMs = 3000
const asrIdleTimeoutMs = 30000
const asrIdleCheckIntervalMs = 1000
const activeMicLevelThreshold = 16
const speechCommitPauseMs = 1200
const transcriptPageSize = 5
const quickAnswerRecentLineCount = 5
const mobileTranscriptPreviewCount = 3
const maxInterviewSessions = 4
const interviewSessionLimitMessage = `最多创建 ${maxInterviewSessions} 条面试记录，请先删除现有记录后再新建`
const authEndpoints = {
  login: `${apiBase}/auth/login`,
  sendLoginCode: '/api/auth/email-code/send',
}

const interviewEndpoints = {
  list: `${apiBase}/interview-sessions`,
  create: `${apiBase}/interview-sessions`,
  detail: (sessionId: string | number) => (
    `${apiBase}/interview-sessions/${encodeURIComponent(String(sessionId))}`
  ),
  delete: (sessionId: string | number) => (
    `${apiBase}/interview-sessions/${encodeURIComponent(String(sessionId))}`
  ),
  transcriptSegments: (sessionId: string | number, page: number, size: number) => (
    `${apiBase}/interview-sessions/${encodeURIComponent(String(sessionId))}`
    + `/transcript-segments?page=${page}&size=${size}`
  ),
  answer: (sessionId: string) => (
    `${apiBase}/interview-sessions/${encodeURIComponent(sessionId)}/answer`
  ),
}

const resumeEndpoints = {
  upload: `${apiBase}/resumes/upload`,
  current: `${apiBase}/resumes/current`,
}

const knowledgeEndpoints = {
  import: `${apiBase}/knowledge/import`,
  items: (page = 0, size = 20) => `${apiBase}/knowledge/items?page=${page}&size=${size}`,
  deleteItem: (id: number) => `${apiBase}/knowledge/items/${encodeURIComponent(String(id))}`,
}

const knowledgeTemplateUrl = '/templates/我的知识库模板.docx'
const knowledgeTemplateName = '我的知识库模板.docx'


const paymentEndpoints = {
  createAsrOrder: `${apiBase}/payments/asr-orders`,
  asrOrder: (orderId: string | number) => (
    `${apiBase}/payments/asr-orders/${encodeURIComponent(String(orderId))}`
  ),
}

const quickAnswerEndpoints = {
  stream: `${apiBase}/quick-answer/stream`,
  polishSetting: `${apiBase}/quick-answer/polish-setting`,
}
const defaultRechargePackages: RechargePackage[] = [
  {
    packageId: 'pkg_60m',
    name: '60 分钟套餐',
    priceCents: 2990,
    grantSeconds: 60 * 60,
    description: '适合近期 1-2 场模拟面试使用',
  },
  {
    packageId: 'pkg_180m',
    name: '3 小时套餐',
    priceCents: 5990,
    grantSeconds: 3 * 60 * 60,
    description: '适合集中练习和多轮面试准备',
  },
]

interface ApiPayload {
  code?: number | string
  message?: string
  msg?: string
  error?: string
  success?: boolean
  data?: unknown
}

interface CachedAnswerPagesState {
  version: 1
  pages: AnswerPage[]
  activeAnswerIndex: number
}

class ApiRequestError extends Error {
  code: string
  status: number

  constructor(message: string, code = '', status = 0) {
    super(message)
    this.name = 'ApiRequestError'
    this.code = code
    this.status = status
  }
}

const loginForm = reactive({
  email: '',
  code: '',
  acceptedLegal: false,
})

const sessionForm = reactive({
  title: '',
  role: '',
  jobDescription: '',
})

const userEmail = ref('')
const authToken = ref('')
const asrQuota = ref<AsrQuota | null>(null)
const isAsrQuotaLoading = ref(false)
const asrQuotaError = ref('')
const loginError = ref('')
const legalPage = ref<LegalPageKind | null>(null)
const isLoginSubmitting = ref(false)
const isCodeSending = ref(false)
const codeCountdown = ref(0)
let codeTimer = 0
const activeTab = ref<WorkspaceTab>('resume')
const isRechargePage = ref(false)
const rechargeReturnPath = ref('/')
const rechargePackages = ref<RechargePackage[]>(defaultRechargePackages)
const rechargeError = ref('')
const selectedRechargePackageId = ref('')
const activePaymentOrder = ref<PaymentOrder | null>(null)
const paymentOrderCache = ref<Record<string, PaymentOrder>>({})
const isPaymentOrderCreating = ref(false)
const isPackageQrFlipped = ref(false)
const isSidebarOpen = ref(false)
const resume = ref<UploadedFile | null>(null)
const questionBank = ref<UploadedFile | null>(null)
const currentResume = ref<ResumeInfo | null>(null)
const isResumeLoading = ref(false)
const knowledgeItems = ref<KnowledgeItem[]>([])
const knowledgePage = ref<KnowledgePage>({
  items: [],
  page: 0,
  size: 20,
  total: 0,
})
const isKnowledgeLoading = ref(false)
const polishEnabled = ref(true)
const isPolishSettingLoading = ref(false)
const isPolishSettingUpdating = ref(false)
const deletingKnowledgeItemIds = ref<Set<number>>(new Set())
const sessionState = ref<SessionState>('draft')
const interviewSessions = ref<InterviewSessionSummary[]>([])
const activeInterviewSession = ref<InterviewSessionDetail | null>(null)
const isSessionsLoading = ref(false)
const sessionsError = ref('')
const openSessionMenuId = ref<number | null>(null)
const deletingSessionIds = ref<Set<number>>(new Set())
const isInterviewDetailLoading = ref(false)
const showCreateInterviewModal = ref(false)
const isCreatingInterview = ref(false)
const createInterviewError = ref('')
const chatDraft = ref('')
const chatLog = ref('')
const questions = ref<Question[]>([])
const selectedQuestionId = ref<number | null>(null)
const isGenerating = ref(false)
const isQuickAnswerRequesting = ref(false)
const answerPages = ref<AnswerPage[]>([])
const activeAnswerIndex = ref(-1)
const interviewLines = ref<InterviewLine[]>([])
const selectedLineId = ref<number | null>(null)
const interviewSessionId = ref('')
const transcriptPageInfo = ref<TranscriptSegmentPageInfo | null>(null)
const transcriptCurrentPage = ref<number | null>(null)
const loadedTranscriptPages = ref<Set<number>>(new Set())
const isTranscriptPageLoading = ref(false)
const isTranscriptLoadingPrevious = ref(false)
const transcriptError = ref('')
const preserveTranscriptScroll = ref(false)
const interviewMode = ref<InterviewMode>('desktop')
const isListening = ref(false)
const speechInterimText = ref('')
const isSpeechStarting = ref(false)
const asrStatus = ref<AsrStatus>('idle')
const asrError = ref('')
const speechPendingLabel = ref('正在识别')
const speechFinalBuffer = ref('')
const speechFinalBufferSpeaker = ref<SpeechSpeakerInfo | null>(null)
const speechPendingSpeaker = ref<SpeechSpeakerInfo | null>(null)
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1280)
const toast = ref('')
const shortcutPulse = ref(false)
const isMobileManualInputOpen = ref(false)
const transcriptPanelRef = ref<HTMLElement | null>(null)
const micLevel = ref(0)
const micMonitorState = ref<MicMonitorState>('idle')
const lastSpeechTextAt = ref(0)
const lastAsrTextAt = ref(0)
const lastMicVoiceAt = ref(0)
let micStream: MediaStream | null = null
let audioContext: AudioContext | null = null
let audioAnalyser: AnalyserNode | null = null
let audioProcessor: ScriptProcessorNode | null = null
let audioLevelFrame = 0
let asrStopTimer = 0
let asrIdleTimer = 0
let asrStartVersion = 0
let asrConnectStartedAt = 0
let asrSocket: WebSocket | null = null
let paymentOrderPollTimer = 0
let toastTimer = 0
const lastAsrFinalCompactBySpeaker = new Map<string, string>()
let speechCommitTimer = 0
let transcriptLoadVersion = 0

const isLoggedIn = computed(() => Boolean(userEmail.value))
const isInterviewSessionLimitReached = computed(() => interviewSessions.value.length >= maxInterviewSessions)
const hasAuthToken = computed(() => Boolean(authToken.value || getStoredAuthToken()))
const isInterviewPage = computed(() => !isRechargePage.value && activeTab.value === 'interview')
const isMobileViewport = computed(() => viewportWidth.value <= 760)
const asrBalanceLabel = computed(() => {
  if (isAsrQuotaLoading.value && !asrQuota.value) return '查询中'
  if (!asrQuota.value || asrQuota.value.balanceSeconds < asrMinStartSeconds) return '充值'
  return `剩余 ${asrQuota.value.balanceMinutes} 分钟`
})
const asrBalanceTitle = computed(() => {
  if (!asrQuota.value) return asrQuotaError.value || '点击查看充值套餐'
  return `剩余 ${asrQuota.value.balanceSeconds} 秒，累计使用 ${asrQuota.value.totalUsedSeconds} 秒`
})
const rawInterviewText = computed(() => interviewLines.value.map((line) => `${getLineSpeakerLabel(line)}：${line.text}`).join('\n'))
const currentInterviewTitle = computed(() => activeInterviewSession.value?.title || sessionForm.title || '我的面试')
const currentInterviewSubtitle = computed(() => {
  const parts = [
    activeInterviewSession.value?.jobTitle || sessionForm.role,
    getLanguageLabel(activeInterviewSession.value?.language || 'zh-CN'),
  ].filter(Boolean)
  return parts.join(' · ')
})
const asrBusinessInterviewSessionId = computed(() => {
  const numericId = Number(interviewSessionId.value)
  return Number.isFinite(numericId) ? numericId : interviewSessionId.value
})
const currentAnswerPage = computed(() => {
  if (activeAnswerIndex.value < 0) return null
  return answerPages.value[activeAnswerIndex.value] ?? null
})
const hasPreviousTranscriptPage = computed(() => Boolean(transcriptCurrentPage.value && transcriptCurrentPage.value > 1))
const isTranscriptInitialLoading = computed(() => isTranscriptPageLoading.value && interviewLines.value.length === 0)
const quickAnswerLabel = computed(() => (isMobileViewport.value ? '快答' : '快答 Ctrl + Enter'))
const interviewAudioStatus = computed(() => {
  if (asrStatus.value === 'connecting' || asrStatus.value === 'authenticating') return '正在连接实时听写'
  if (asrStatus.value === 'ready') return '听写通道已就绪'
  if (isListening.value) {
    return interviewMode.value === 'mobile'
      ? '正在通过电脑麦克风流式识别手机外放声音'
      : '正在通过后端流式识别麦克风声音'
  }
  if (asrStatus.value === 'error') return asrError.value || '实时听写连接异常'
  return interviewMode.value === 'mobile' ? '手机面试 · 电脑麦克风流式识别外放' : '浏览器模式 · 后端实时听写'
})
const interviewModeTip = computed(() => 'AI会智能纠错并理解真实意图，识别小错无妨，放心点击快答')
const mobileTranscriptPreviewLines = computed(() => (
  interviewLines.value.slice(-mobileTranscriptPreviewCount)
))
const mobileListenButtonLabel = computed(() => {
  if (isSpeechStarting.value) return '连接中'
  if (isListening.value) return '暂停'
  return '识别'
})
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
        hint: questionBank.value || knowledgeItems.value.length ? '题库已准备' : '当前没有题库文件',
      }
    case 'session':
      return {
        title: '我的面试',
        subtitle: '先创建面试记录，再进入真正面试页连接实时听写。',
        hint: isSessionsLoading.value ? '正在加载' : `${interviewSessions.value.length} 场面试`,
      }
    case 'interview':
      return {
        title: '我的面试',
        subtitle: '实时转写面试对话，按单个问题生成分页回答。',
        hint: '面试页',
      }
    default:
      return {
        title: '我的简历',
        subtitle: '上传、替换、删除简历文件，准备回答依据。',
        hint: resume.value ? '简历已上传' : '当前没有简历文件',
      }
  }
})

const hasQuestionBank = computed(() => Boolean(questionBank.value) || knowledgeItems.value.length > 0)

const progressItems = computed(() => [
  { label: '邮箱登录', done: isLoggedIn.value },
  { label: '上传简历', done: Boolean(resume.value) },
  { label: '上传题库', done: Boolean(questionBank.value) || knowledgeItems.value.length > 0 },
  { label: '创建面试', done: sessionState.value !== 'draft' || interviewSessions.value.length > 0 },
])
function isPackagePaymentTarget(packageId: string) {
  return selectedRechargePackageId.value === packageId && Boolean(activePaymentOrder.value)
}

function isPackageFlippedToQr(packageId: string) {
  if (!isPackagePaymentTarget(packageId) || !isPackageQrFlipped.value) return false
  const order = activePaymentOrder.value
  return Boolean(order?.qrCodeUrl || order?.qrCodeContent)
}

function flipPackageToInfo() {
  isPackageQrFlipped.value = false
}

function flipPackageToQr() {
  const order = activePaymentOrder.value
  if (order?.qrCodeUrl || order?.qrCodeContent) {
    isPackageQrFlipped.value = true
  }
}


function showToast(message: string) {
  window.clearTimeout(toastTimer)
  toast.value = message
  toastTimer = window.setTimeout(() => {
    if (toast.value === message) toast.value = ''
    toastTimer = 0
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

function getApiCode(data: unknown) {
  if (!data || typeof data !== 'object') return ''
  const payload = data as ApiPayload
  return payload.code === undefined || payload.code === null ? '' : String(payload.code)
}

function isBusinessError(data: unknown) {
  if (!data || typeof data !== 'object') return false
  const payload = data as ApiPayload
  if (payload.success === false) return true
  if (payload.code === undefined || payload.code === null) return false

  const code = String(payload.code)
  return !['0', '200', 'success', 'SUCCESS'].includes(code)
}

function getApiData<T>(data: unknown) {
  if (data && typeof data === 'object' && 'data' in data) return (data as ApiPayload).data as T
  return data as T
}

async function requestApi<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    body?: Record<string, unknown>
    auth?: boolean
  } = {},
) {
  const headers: Record<string, string> = {}
  if (options.body) headers['Content-Type'] = 'application/json'
  if (options.auth) {
    const token = getAuthToken()
    if (!token) throw new ApiRequestError('登录态已失效，请重新登录后再试', 'UNAUTHORIZED', 401)
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(url, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })

  let data: unknown = null
  try {
    data = (await response.json()) as T
  } catch {
    data = null
  }

  if (!response.ok) {
    const message = getApiMessage(data)
    throw new ApiRequestError(message || '请求失败，请稍后再试', getApiCode(data), response.status)
  }

  if (isBusinessError(data)) {
    throw new ApiRequestError(getApiMessage(data) || '请求失败，请稍后再试', getApiCode(data), response.status)
  }

  return data as T
}

async function requestJson<T>(url: string, body: Record<string, unknown>, auth = false) {
  return requestApi<T>(url, { method: 'POST', body, auth })
}

function parseSseEvent(rawEvent: string): QuickAnswerStreamEvent | null {
  const lines = rawEvent.split('\n')
  let eventName = ''
  const dataLines: string[] = []

  lines.forEach((line) => {
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''))
    }
  })

  if (!dataLines.length) return null

  try {
    const payload = JSON.parse(dataLines.join('\n')) as QuickAnswerStreamEvent
    return {
      ...payload,
      type: payload.type || eventName,
    }
  } catch {
    throw new ApiRequestError('快答流解析失败，请稍后重试')
  }
}

async function requestQuickAnswerStream(
  url: string,
  body: InterviewAnswerRequest,
  onEvent: (event: QuickAnswerStreamEvent) => void,
) {
  const token = getAuthToken()
  if (!token) throw new ApiRequestError('登录态已失效，请重新登录后再试', 'UNAUTHORIZED', 401)

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    let data: unknown = null
    try {
      data = await response.clone().json()
    } catch {
      try {
        const message = await response.text()
        data = message ? { message } : null
      } catch {
        data = null
      }
    }
    throw new ApiRequestError(getApiMessage(data) || '快答生成失败，请稍后重试', getApiCode(data), response.status)
  }

  if (!response.body) {
    throw new ApiRequestError('当前浏览器不支持流式读取，请稍后重试')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const events = buffer.replace(/\r\n/g, '\n').split('\n\n')
    buffer = events.pop() ?? ''
    events.forEach((rawEvent) => {
      const event = parseSseEvent(rawEvent)
      if (event) onEvent(event)
    })
  }

  buffer += decoder.decode()
  const event = parseSseEvent(buffer.replace(/\r\n/g, '\n'))
  if (event) onEvent(event)
}

async function requestForm<T>(url: string, formData: FormData, auth = false) {
  const headers: Record<string, string> = {}
  if (auth) {
    const token = getAuthToken()
    if (!token) throw new ApiRequestError('登录态已失效，请重新登录后再试', 'UNAUTHORIZED', 401)
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: formData,
  })

  let data: unknown = null
  try {
    data = (await response.json()) as T
  } catch {
    data = null
  }

  if (!response.ok) {
    const message = getApiMessage(data)
    throw new ApiRequestError(message || '上传失败，请稍后再试', getApiCode(data), response.status)
  }

  if (isBusinessError(data)) {
    throw new ApiRequestError(getApiMessage(data) || '上传失败，请稍后再试', getApiCode(data), response.status)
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

function persistLogin(email: string, token = '') {
  userEmail.value = email
  authToken.value = token
  try {
    window.localStorage.setItem(authStorageKey, email)
    if (token) {
      window.localStorage.setItem(authTokenStorageKey, token)
    } else {
      window.localStorage.removeItem(authTokenStorageKey)
    }
    window.localStorage.removeItem(loginEmailDraftStorageKey)
  } catch {
    // 浏览器禁用本地存储时，仍保留当前会话内登录态。
  }
}

function getStoredAuthToken() {
  try {
    return window.localStorage.getItem(authTokenStorageKey) ?? ''
  } catch {
    return ''
  }
}

function getAuthToken() {
  return authToken.value || getStoredAuthToken()
}

function getAuthTokenFromLoginResponse(data: unknown) {
  const payload = data && typeof data === 'object' && 'data' in data ? (data as ApiPayload).data : data
  const authData = (payload && typeof payload === 'object' ? payload : {}) as AuthResponseData
  return authData.token || authData.accessToken || authData.jwt || ''
}

function getInterviewAnswerPagesStorageKey(sessionId: string | number = interviewSessionId.value) {
  const normalizedEmail = userEmail.value.trim().toLowerCase()
  const normalizedSessionId = String(sessionId || '').trim()
  if (!normalizedEmail || !normalizedSessionId) return ''
  return [
    interviewAnswerPagesStoragePrefix,
    encodeURIComponent(normalizedEmail),
    encodeURIComponent(normalizedSessionId),
  ].join(':')
}

function normalizeStringList(value: unknown) {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => String(item || '').trim())
    .filter(Boolean)
}

function normalizeAsrQuota(data: unknown): AsrQuota | null {
  if (!data || typeof data !== 'object') return null
  const quota = data as Partial<AsrQuota>
  const balanceSeconds = normalizePositiveInteger(quota.balanceSeconds)
  return {
    balanceSeconds,
    balanceMinutes: normalizePositiveInteger(quota.balanceMinutes, Math.ceil(balanceSeconds / asrMinStartSeconds)),
    totalGrantedSeconds: normalizePositiveInteger(quota.totalGrantedSeconds),
    totalUsedSeconds: normalizePositiveInteger(quota.totalUsedSeconds),
  }
}


function normalizePaymentOrderStatus(status: unknown): PaymentOrderStatus {
  const raw = String(status || 'pending').trim().toLowerCase()
  switch (raw) {
    case 'paid':
      return 'PAID'
    case 'closed':
      return 'CLOSED'
    case 'expired':
      return 'EXPIRED'
    case 'failed':
      return 'FAILED'
    case 'pending':
    case 'created':
      return 'PENDING'
    default:
      return raw ? raw.toUpperCase() : 'PENDING'
  }
}

function getPaymentCodeUrl(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const record = data as Record<string, unknown>
  return String(record.codeUrl || record.qrCodeContent || '').trim()
}

async function attachQrCodeToPaymentOrder(order: PaymentOrder, raw: unknown): Promise<PaymentOrder> {
  if (order.qrCodeUrl) return order
  const codeUrl = getPaymentCodeUrl(raw) || order.qrCodeContent || ''
  if (!codeUrl) return order
  try {
    const qrCodeUrl = await QRCode.toDataURL(codeUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
    })
    return { ...order, qrCodeUrl, qrCodeContent: codeUrl }
  } catch {
    return { ...order, qrCodeContent: codeUrl }
  }
}

function normalizePaymentOrder(data: unknown): PaymentOrder | null {
  if (!data || typeof data !== 'object') return null
  const order = data as Record<string, unknown>
  const orderId = String(order.orderId || '').trim()
  if (!orderId) return null
  const quota = normalizeAsrQuota(order.quota)
  const codeUrl = getPaymentCodeUrl(order)
  return {
    orderId,
    status: normalizePaymentOrderStatus(order.status),
    amountCents: normalizePositiveInteger(order.amountCents ?? order.amountFen),
    grantSeconds: normalizePositiveInteger(order.grantSeconds ?? order.quotaSeconds),
    qrCodeUrl: order.qrCodeUrl ? String(order.qrCodeUrl) : undefined,
    qrCodeContent: codeUrl || undefined,
    expiresAt: (order.expiresAt as string | null | undefined) ?? null,
    quota: quota ?? undefined,
  }
}

function normalizeCachedResumeSnippets(value: unknown): ResumeSnippet[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item): ResumeSnippet | null => {
      if (!item || typeof item !== 'object') return null
      const snippet = item as Partial<ResumeSnippet>
      const content = String(snippet.content || '').trim()
      if (!content) return null
      const normalizedSnippet: ResumeSnippet = {
        content,
      }
      if (snippet.sourceId !== undefined) normalizedSnippet.sourceId = snippet.sourceId
      if (isValidNumber(snippet.similarityScore)) normalizedSnippet.similarityScore = snippet.similarityScore
      return normalizedSnippet
    })
    .filter((item): item is ResumeSnippet => Boolean(item))
}

function formatPrice(priceCents: number) {
  return (priceCents / 100).toFixed(1).replace(/\.0$/, '')
}


async function loadAsrQuota(options: { silent?: boolean } = {}) {
  if (!isLoggedIn.value) return null
  if (!options.silent) isAsrQuotaLoading.value = true
  asrQuotaError.value = ''
  try {
    const response = await requestApi<unknown>(asrQuotaEndpoint, { method: 'GET', auth: true })
    const quota = normalizeAsrQuota(getApiData(response))
    if (!quota) throw new Error('后端返回的时长数据不完整')
    asrQuota.value = quota
    return quota
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return null
    }
    asrQuotaError.value = error instanceof Error ? error.message : '剩余时长查询失败'
    if (!options.silent) showToast(asrQuotaError.value)
    return null
  } finally {
    if (!options.silent) isAsrQuotaLoading.value = false
  }
}


function clearPaymentOrderPoll() {
  window.clearInterval(paymentOrderPollTimer)
  paymentOrderPollTimer = 0
}

function isTerminalPaymentStatus(status?: PaymentOrderStatus) {
  return status === 'PAID' || status === 'CLOSED' || status === 'EXPIRED' || status === 'FAILED'
}

function isReusablePaymentOrder(order: PaymentOrder | null | undefined) {
  if (!order) return false
  if (isTerminalPaymentStatus(order.status)) return false
  return Boolean(order.qrCodeUrl || order.qrCodeContent)
}

function getCachedPaymentOrder(packageId: string) {
  const order = paymentOrderCache.value[packageId]
  return isReusablePaymentOrder(order) ? order : null
}

function setCachedPaymentOrder(packageId: string, order: PaymentOrder) {
  const next = { ...paymentOrderCache.value }
  if (isTerminalPaymentStatus(order.status)) {
    delete next[packageId]
  } else if (isReusablePaymentOrder(order)) {
    next[packageId] = order
  }
  paymentOrderCache.value = next
}

function clearPaymentOrderCache() {
  paymentOrderCache.value = {}
}


async function loadPaymentOrder(orderId: string) {
  const response = await requestApi<unknown>(paymentEndpoints.asrOrder(orderId), { method: 'GET', auth: true })
  const raw = getApiData(response)
  const order = normalizePaymentOrder(raw)
  if (!order) throw new Error('后端返回的订单数据不完整')
  const previousQrCodeUrl = activePaymentOrder.value?.qrCodeUrl
  let enriched = await attachQrCodeToPaymentOrder(order, raw)
  if (!enriched.qrCodeUrl && previousQrCodeUrl) {
    enriched = { ...enriched, qrCodeUrl: previousQrCodeUrl, qrCodeContent: enriched.qrCodeContent || activePaymentOrder.value?.qrCodeContent }
  }
  activePaymentOrder.value = enriched
  const packageId = selectedRechargePackageId.value
  if (packageId) {
    setCachedPaymentOrder(packageId, enriched)
  }
  if (order.quota) asrQuota.value = order.quota
  if (order.status === 'PAID') {
    clearPaymentOrderPoll()
    await loadAsrQuota({ silent: true })
    showToast('充值成功，时长已到账')
    closeRechargePage()
  } else if (isTerminalPaymentStatus(order.status)) {
    clearPaymentOrderPoll()
  }
}

function startPaymentOrderPoll(orderId: string) {
  clearPaymentOrderPoll()
  paymentOrderPollTimer = window.setInterval(() => {
    void loadPaymentOrder(orderId).catch((error) => {
      rechargeError.value = error instanceof Error ? error.message : '支付状态查询失败'
    })
  }, 2500)
}

async function createPaymentOrder(item: RechargePackage) {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  selectedRechargePackageId.value = item.packageId
  rechargeError.value = ''

  const cached = getCachedPaymentOrder(item.packageId)
  if (cached) {
    activePaymentOrder.value = cached
    flipPackageToQr()
    if (cached.status === 'PENDING') {
      startPaymentOrderPoll(cached.orderId)
    }
    return
  }

  isPaymentOrderCreating.value = true
  activePaymentOrder.value = null
  clearPaymentOrderPoll()
  try {
    const response = await requestJson<unknown>(paymentEndpoints.createAsrOrder, { packageId: item.packageId }, true)
    const raw = getApiData(response)
    const order = normalizePaymentOrder(raw)
    if (!order) throw new Error('后端返回的订单数据不完整')
    const enriched = await attachQrCodeToPaymentOrder(order, raw)
    activePaymentOrder.value = enriched
    setCachedPaymentOrder(item.packageId, enriched)
    flipPackageToQr()
    if (order.status === 'PAID') {
      await loadAsrQuota({ silent: true })
      showToast('充值成功，时长已到账')
      closeRechargePage()
      return
    }
    startPaymentOrderPoll(order.orderId)
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    rechargeError.value = error instanceof Error ? error.message : '支付接口待后端接入，请稍后再试'
    showToast(rechargeError.value)
  } finally {
    isPaymentOrderCreating.value = false
  }
}

function isAnswerPageCacheable(page: AnswerPage) {
  return Boolean(page.generatedAnswer.trim())
}

function normalizeCachedAnswerPage(value: unknown, index: number): AnswerPage | null {
  if (!value || typeof value !== 'object') return null
  const page = value as Partial<AnswerPage>
  const generatedAnswer = String(page.generatedAnswer || '')
  if (!generatedAnswer.trim()) return null
  const source = page.source === 'shortcut' || page.source === 'sentence' || page.source === 'button'
    ? page.source
    : 'button'

  return {
    id: isValidNumber(page.id) ? page.id : Date.now() + index,
    question: String(page.question || '').trim() || '未命名问题',
    basis: String(page.basis || '').trim(),
    answerPoints: normalizeStringList(page.answerPoints),
    followUpTips: normalizeStringList(page.followUpTips),
    generatedAnswer,
    createdAt: String(page.createdAt || '').trim() || formatTime(),
    source,
    matchedQuestion: page.matchedQuestion ? String(page.matchedQuestion) : undefined,
    matchedAnswer: page.matchedAnswer ? String(page.matchedAnswer) : undefined,
    similarityScore: isValidNumber(page.similarityScore) ? page.similarityScore : null,
    matchedResumeSnippets: normalizeCachedResumeSnippets(page.matchedResumeSnippets),
    provider: page.provider ? String(page.provider) : undefined,
    isStreamingStarted: true,
  }
}

function persistInterviewAnswerPages(sessionId: string | number = interviewSessionId.value) {
  const storageKey = getInterviewAnswerPagesStorageKey(sessionId)
  if (!storageKey) return
  try {
    const pages = answerPages.value.filter(isAnswerPageCacheable).map((page) => ({
      ...page,
      isStreamingStarted: true,
    }))
    if (!pages.length) {
      window.localStorage.removeItem(storageKey)
      return
    }
    const activePageId = currentAnswerPage.value && isAnswerPageCacheable(currentAnswerPage.value)
      ? currentAnswerPage.value.id
      : pages.at(-1)?.id
    const nextActiveAnswerIndex = activePageId
      ? Math.max(0, pages.findIndex((page) => page.id === activePageId))
      : Math.min(activeAnswerIndex.value, pages.length - 1)
    const cachedState: CachedAnswerPagesState = {
      version: 1,
      pages,
      activeAnswerIndex: nextActiveAnswerIndex >= 0 ? nextActiveAnswerIndex : pages.length - 1,
    }
    window.localStorage.setItem(storageKey, JSON.stringify(cachedState))
  } catch {
    // 本地缓存只是刷新兜底，失败不影响快答主流程。
  }
}

function restoreInterviewAnswerPages(sessionId: string | number = interviewSessionId.value) {
  const storageKey = getInterviewAnswerPagesStorageKey(sessionId)
  if (!storageKey) return
  try {
    const cachedState = JSON.parse(window.localStorage.getItem(storageKey) || 'null') as Partial<CachedAnswerPagesState> | null
    const pages = Array.isArray(cachedState?.pages)
      ? cachedState.pages
        .map(normalizeCachedAnswerPage)
        .filter((page): page is AnswerPage => Boolean(page))
      : []
    answerPages.value = pages
    activeAnswerIndex.value = pages.length
      ? Math.min(Math.max(Number(cachedState?.activeAnswerIndex) || 0, 0), pages.length - 1)
      : -1
  } catch {
    answerPages.value = []
    activeAnswerIndex.value = -1
  }
}

function persistLoginEmailDraft(email: string) {
  try {
    if (email) {
      window.localStorage.setItem(loginEmailDraftStorageKey, email)
    } else {
      window.localStorage.removeItem(loginEmailDraftStorageKey)
    }
  } catch {
    // 浏览器禁用本地存储时，登录页仍使用当前内存里的输入。
  }
}

function restoreLoginEmailDraft() {
  try {
    loginForm.email = window.localStorage.getItem(loginEmailDraftStorageKey) ?? ''
  } catch {
    loginForm.email = ''
  }
}

function restoreLogin() {
  let storedEmail = ''
  try {
    const storedToken = getStoredAuthToken()
    storedEmail = window.localStorage.getItem(authStorageKey) ?? ''
    authToken.value = storedToken
  } catch {
    storedEmail = ''
    authToken.value = ''
  }
  if (storedEmail && isValidEmail(storedEmail)) {
    userEmail.value = storedEmail
    activeTab.value = 'resume'
    return
  }
  restoreLoginEmailDraft()
}

function logout() {
  stopAsrStream(false)
  clearPaymentOrderPoll()
  userEmail.value = ''
  authToken.value = ''
  asrQuota.value = null
  asrQuotaError.value = ''
  isRechargePage.value = false
  rechargeReturnPath.value = '/'
  activePaymentOrder.value = null
  selectedRechargePackageId.value = ''
  isPackageQrFlipped.value = false
  clearPaymentOrderCache()
  isSidebarOpen.value = false
  activeTab.value = 'resume'
  resume.value = null
  questionBank.value = null
  currentResume.value = null
  knowledgeItems.value = []
  knowledgePage.value = {
    items: [],
    page: 0,
    size: 20,
    total: 0,
  }
  polishEnabled.value = true
  isPolishSettingLoading.value = false
  isPolishSettingUpdating.value = false
  interviewSessions.value = []
  activeInterviewSession.value = null
  interviewSessionId.value = ''
  try {
    window.localStorage.removeItem(authStorageKey)
    window.localStorage.removeItem(authTokenStorageKey)
    window.localStorage.removeItem(loginEmailDraftStorageKey)
  } catch {
    // 忽略存储清理失败，当前会话状态已经退出。
  }
}

function handleUnauthorized() {
  showToast('登录态已失效，请重新登录')
  logout()
  clearInterviewRoute()
}

async function login() {
  loginError.value = ''
  if (!isValidEmail(loginForm.email)) {
    loginError.value = '请输入合法邮箱'
    return
  }
  if (!loginForm.code.trim()) {
    loginError.value = '请输入邮箱验证码'
    return
  }
  if (!loginForm.acceptedLegal) {
    loginError.value = '请先阅读并同意《服务条款》和《隐私政策》'
    return
  }

  isLoginSubmitting.value = true
  try {
    const data = await requestJson<unknown>(authEndpoints.login, {
      email: loginForm.email,
      code: loginForm.code.trim(),
    })
    const token = getAuthTokenFromLoginResponse(data)
    if (!token) throw new ApiRequestError('登录响应缺少登录凭证，请稍后重试')
    persistLogin(loginForm.email, token)
    if (window.location.pathname === '/recharge') {
      isRechargePage.value = true
      void prepareRechargePage()
    }
    void loadWorkspaceData()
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

async function sendLoginCode() {
  loginError.value = ''
  if (!isValidEmail(loginForm.email)) {
    loginError.value = '请输入合法邮箱'
    return
  }

  isCodeSending.value = true
  try {
    await requestJson(authEndpoints.sendLoginCode, {
      email: loginForm.email,
    })
    startCodeCountdown()
    showToast('验证码已发送，请查收邮箱')
  } catch (error) {
    loginError.value = error instanceof Error ? error.message : '验证码发送失败，请稍后再试'
  } finally {
    isCodeSending.value = false
  }
}

function formatDisplayDate(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatFileSize(size?: number | null) {
  if (!size || size <= 0) return ''
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))}KB`
  return `${(size / 1024 / 1024).toFixed(1)}MB`
}

function fileToUploadedResume(data: ResumeInfo): UploadedFile {
  const uploadedAt = formatDisplayDate(data.uploadedAt || data.updatedAt)
  const sizeText = formatFileSize(data.fileSize)
  const summary = data.profileSummary?.trim()
  return {
    name: data.fileName || '简历文件',
    uploadedAt,
    status: 'ready',
    fileSize: data.fileSize ?? null,
    message: summary
      ? `已解析：${summary}`
      : sizeText
        ? `已保存文件，大小 ${sizeText}`
        : '已保存简历文件',
  }
}

function isResumeFile(data: ResumeInfo | null | undefined): data is ResumeInfo {
  if (!data) return false
  return Boolean(data.fileName?.trim() || data.fileType?.trim() || (data.fileSize && data.fileSize > 0))
}

function fileToUploadedKnowledge(data: KnowledgeImportResult): UploadedFile {
  const uploadedAt = formatDisplayDate(data.uploadedAt)
  const successCount = data.successCount ?? 0
  const failedCount = data.failedCount ?? 0
  const countMessage = data.totalCount !== undefined
    ? `已导入 ${successCount}/${data.totalCount} 条`
    : '已上传知识库'
  return {
    name: data.fileName || '知识库文件',
    uploadedAt,
    status: failedCount > 0 ? 'failed' : 'ready',
    fileSize: data.fileSize ?? null,
    message: failedCount > 0 ? `${countMessage}，${failedCount} 条失败` : `${countMessage}，快答将优先参考题库`,
  }
}

function normalizeKnowledgeItem(data: unknown): KnowledgeItem | null {
  if (!data || typeof data !== 'object') return null
  const item = data as Partial<KnowledgeItem>
  const id = Number(item.id)
  if (!Number.isFinite(id)) return null
  const rawTags = (data as { tags?: unknown }).tags
  const tags = Array.isArray(rawTags)
    ? rawTags.map(String).filter(Boolean)
    : typeof rawTags === 'string'
      ? rawTags.split(/[,，]/).map((tag: string) => tag.trim()).filter(Boolean)
      : []
  return {
    id,
    question: String(item.question || ''),
    answer: String(item.answer || ''),
    category: item.category ?? '',
    tags,
    createdAt: item.createdAt ?? null,
    updatedAt: item.updatedAt ?? null,
  }
}

function normalizeKnowledgePage(data: unknown): KnowledgePage {
  const pageData = data && typeof data === 'object' ? data as Partial<KnowledgePage> : {}
  const items = Array.isArray(pageData.items)
    ? pageData.items.map(normalizeKnowledgeItem).filter((item): item is KnowledgeItem => Boolean(item))
    : []
  return {
    items,
    page: normalizePositiveInteger(pageData.page),
    size: normalizePositiveInteger(pageData.size, 20) || 20,
    total: normalizePositiveInteger(pageData.total, items.length),
  }
}

async function loadCurrentResume() {
  if (!isLoggedIn.value) return
  isResumeLoading.value = true
  try {
    const response = await requestApi<unknown>(resumeEndpoints.current, { method: 'GET', auth: true })
    const data = getApiData<ResumeInfo | null>(response)
    const fileResume = isResumeFile(data) ? data : null
    currentResume.value = fileResume
    resume.value = fileResume ? fileToUploadedResume(fileResume) : null
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(error instanceof Error ? error.message : '简历状态加载失败')
  } finally {
    isResumeLoading.value = false
  }
}

async function loadKnowledgeItems(page = knowledgePage.value.page) {
  if (!isLoggedIn.value) return
  isKnowledgeLoading.value = true
  try {
    const response = await requestApi<unknown>(knowledgeEndpoints.items(page, knowledgePage.value.size), { method: 'GET', auth: true })
    const nextPage = normalizeKnowledgePage(getApiData(response))
    knowledgePage.value = nextPage
    knowledgeItems.value = nextPage.items
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(error instanceof Error ? error.message : '题库列表加载失败')
  } finally {
    isKnowledgeLoading.value = false
  }
}

function normalizePolishSetting(data: unknown) {
  const payload = data && typeof data === 'object' ? data as { polishEnabled?: unknown } : {}
  return payload.polishEnabled !== false
}

async function loadPolishSetting() {
  if (!isLoggedIn.value || !hasQuestionBank.value) return
  isPolishSettingLoading.value = true
  try {
    const response = await requestApi<unknown>(quickAnswerEndpoints.polishSetting, { method: 'GET', auth: true })
    polishEnabled.value = normalizePolishSetting(getApiData(response))
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(error instanceof Error ? error.message : '润色设置加载失败')
  } finally {
    isPolishSettingLoading.value = false
  }
}

async function updatePolishSetting(nextEnabled: boolean) {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  const previousEnabled = polishEnabled.value
  polishEnabled.value = nextEnabled
  isPolishSettingUpdating.value = true
  try {
    const response = await requestApi<unknown>(quickAnswerEndpoints.polishSetting, {
      method: 'PUT',
      body: { polishEnabled: nextEnabled },
      auth: true,
    })
    polishEnabled.value = normalizePolishSetting(getApiData(response))
    showToast(polishEnabled.value ? '已开启快答润色' : '已关闭快答润色')
  } catch (error) {
    polishEnabled.value = previousEnabled
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(error instanceof Error ? error.message : '润色设置更新失败')
  } finally {
    isPolishSettingUpdating.value = false
  }
}

async function onPolishEnabledChange(event: Event) {
  const input = event.target as HTMLInputElement
  await updatePolishSetting(input.checked)
}

async function loadWorkspaceData() {
  if (!isLoggedIn.value) return
  await Promise.all([
    loadCurrentResume(),
    loadKnowledgeItems(0),
    loadAsrQuota({ silent: true }),
  ])
  await loadPolishSetting()
}

function openTab(tab: WorkspaceTab) {
  if (tab !== 'interview') isMobileManualInputOpen.value = false
  if (isRechargePage.value) {
    isRechargePage.value = false
    clearPaymentOrderPoll()
    if (window.location.pathname === '/recharge') window.history.pushState({}, '', '/')
  }
  if (tab === 'interview') {
    enterInterviewPage()
    return
  }
  if (isInterviewPage.value && isListening.value) stopAsrStream(true)
  activeTab.value = tab
  isSidebarOpen.value = false
  if (tab === 'session') {
    clearInterviewRoute()
    void loadInterviewSessions()
    void loadAsrQuota({ silent: true })
  } else if (tab === 'resume') {
    void loadCurrentResume()
    void loadAsrQuota({ silent: true })
  } else if (tab === 'knowledge') {
    void loadKnowledgeItems(0).then(() => loadPolishSetting())
    void loadAsrQuota({ silent: true })
  }
}

function toggleSidebar() {
  isSidebarOpen.value = !isSidebarOpen.value
}

async function uploadFile(kind: UploadKind, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''

  if (!file) return
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!acceptedExtensions.includes(extension)) {
    showToast('仅支持 PDF、DOC、DOCX 文件')
    return
  }
  if (file.size <= 0) {
    showToast('文件内容为空，请重新选择')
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
    message: kind === 'resume' ? '上传中，正在解析简历内容' : '上传中，正在导入题库内容',
  }

  const formData = new FormData()
  formData.append('file', file)

  try {
    if (kind === 'resume') {
      const response = await requestForm<unknown>(resumeEndpoints.upload, formData, true)
      const data = getApiData<ResumeInfo>(response)
      currentResume.value = data
      resume.value = fileToUploadedResume(data)
      showToast('简历上传成功')
      return
    }

    const response = await requestForm<unknown>(knowledgeEndpoints.import, formData, true)
    const data = getApiData<KnowledgeImportResult>(response)
    questionBank.value = fileToUploadedKnowledge(data)
    await loadKnowledgeItems(0)
    await loadPolishSetting()
    if (data.failedCount && data.failedCount > 0) {
      const firstFailure = data.failures?.[0]
      showToast(firstFailure ? `题库部分导入失败：第 ${firstFailure.index} 条 ${firstFailure.reason}` : '题库部分导入失败，请检查文件内容')
    } else {
      showToast('题库上传成功')
    }
  } catch (error) {
    target.value = {
      name: file.name,
      uploadedAt: '',
      status: 'failed',
      message: error instanceof Error ? error.message : '上传失败，请稍后重试',
    }
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(target.value.message)
  }
}

function clearFile(kind: UploadKind) {
  if (kind === 'resume') resume.value = null
  if (kind === 'questionBank') questionBank.value = null
}

function setKnowledgeItemDeleting(itemId: number, deleting: boolean) {
  const nextIds = new Set(deletingKnowledgeItemIds.value)
  if (deleting) {
    nextIds.add(itemId)
  } else {
    nextIds.delete(itemId)
  }
  deletingKnowledgeItemIds.value = nextIds
}

function isKnowledgeItemDeleting(itemId: number) {
  return deletingKnowledgeItemIds.value.has(itemId)
}

async function deleteKnowledgeItem(item: KnowledgeItem) {
  if (isKnowledgeItemDeleting(item.id)) return
  const confirmed = window.confirm('删除后该条题库不会再参与快答检索。确定删除吗？')
  if (!confirmed) return

  setKnowledgeItemDeleting(item.id, true)
  try {
    await requestApi<unknown>(knowledgeEndpoints.deleteItem(item.id), { method: 'DELETE', auth: true })
    knowledgeItems.value = knowledgeItems.value.filter((current) => current.id !== item.id)
    knowledgePage.value = {
      ...knowledgePage.value,
      total: Math.max(0, knowledgePage.value.total - 1),
    }
    showToast('题库条目已删除')
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      handleUnauthorized()
      return
    }
    showToast(error instanceof Error ? error.message : '删除失败，请稍后重试')
  } finally {
    setKnowledgeItemDeleting(item.id, false)
  }
}

function isSessionDeleting(sessionId: number) {
  return deletingSessionIds.value.has(sessionId)
}

function setSessionDeleting(sessionId: number, deleting: boolean) {
  const nextIds = new Set(deletingSessionIds.value)
  if (deleting) {
    nextIds.add(sessionId)
  } else {
    nextIds.delete(sessionId)
  }
  deletingSessionIds.value = nextIds
}

function toggleSessionMenu(sessionId: number) {
  openSessionMenuId.value = openSessionMenuId.value === sessionId ? null : sessionId
}

function getLanguageLabel(language?: string | null) {
  if (!language || language === 'zh-CN') return '中文'
  if (language === 'en-US') return '英文'
  return language
}

function formatSessionDate(value?: string | null) {
  if (!value) return '未开始'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function normalizeSessionSummary(data: unknown): InterviewSessionSummary | null {
  if (!data || typeof data !== 'object') return null
  const session = data as Partial<InterviewSessionSummary>
  const id = Number(session.id)
  if (!Number.isFinite(id)) return null
  return {
    id,
    title: String(session.title || '未命名面试'),
    jobTitle: String(session.jobTitle || '未填写岗位'),
    language: String(session.language || 'zh-CN'),
    status: session.status || 'created',
    startedAt: session.startedAt ?? null,
    completedAt: session.completedAt ?? null,
    createdAt: session.createdAt ?? null,
    updatedAt: session.updatedAt ?? null,
  }
}

function normalizePositiveInteger(value: unknown, fallback = 0) {
  const numberValue = Number(value)
  if (!Number.isFinite(numberValue) || numberValue < 0) return fallback
  return Math.floor(numberValue)
}

function normalizeTranscriptPageInfo(data: unknown): TranscriptSegmentPageInfo | undefined {
  if (!data || typeof data !== 'object') return undefined
  const pageInfo = data as Partial<TranscriptSegmentPageInfo>
  const latestPage = pageInfo.latestPage === null || pageInfo.latestPage === undefined
    ? null
    : normalizePositiveInteger(pageInfo.latestPage, 0)
  return {
    totalElements: normalizePositiveInteger(pageInfo.totalElements),
    totalPages: normalizePositiveInteger(pageInfo.totalPages),
    defaultPageSize: normalizePositiveInteger(pageInfo.defaultPageSize, transcriptPageSize) || transcriptPageSize,
    latestPage: latestPage && latestPage > 0 ? latestPage : null,
  }
}

function normalizeSessionDetail(data: unknown): InterviewSessionDetail | null {
  const summary = normalizeSessionSummary(data)
  if (!summary || !data || typeof data !== 'object') return null
  const detail = data as Partial<InterviewSessionDetail>
  return {
    ...summary,
    jobDescription: detail.jobDescription ?? '',
    transcriptText: detail.transcriptText ?? '',
    transcriptSegments: Array.isArray(detail.transcriptSegments) ? detail.transcriptSegments : [],
    transcriptSegmentPageInfo: normalizeTranscriptPageInfo(detail.transcriptSegmentPageInfo),
  }
}

function normalizeTranscriptSegmentPage(data: unknown): TranscriptSegmentPage {
  const pageData = data && typeof data === 'object' ? data as Partial<TranscriptSegmentPage> : {}
  const page = normalizePositiveInteger(pageData.page, 1) || 1
  const size = normalizePositiveInteger(pageData.size, transcriptPageSize) || transcriptPageSize
  return {
    page,
    size,
    totalElements: normalizePositiveInteger(pageData.totalElements),
    totalPages: normalizePositiveInteger(pageData.totalPages),
    hasPrevious: Boolean(pageData.hasPrevious),
    hasNext: Boolean(pageData.hasNext),
    items: Array.isArray(pageData.items) ? pageData.items : [],
  }
}

function getLatestTranscriptPage(pageInfo?: TranscriptSegmentPageInfo | null) {
  if (!pageInfo?.totalElements) return null
  return Math.ceil(pageInfo.totalElements / transcriptPageSize)
}

function upsertSessionListItem(session: InterviewSessionSummary) {
  const index = interviewSessions.value.findIndex((item) => item.id === session.id)
  if (index >= 0) {
    interviewSessions.value.splice(index, 1, session)
  } else {
    interviewSessions.value = [session, ...interviewSessions.value]
  }
}

function removeSessionListItem(sessionId: number) {
  interviewSessions.value = interviewSessions.value.filter((item) => item.id !== sessionId)
  if (openSessionMenuId.value === sessionId) openSessionMenuId.value = null
}

function syncSessionFormFromDetail(session: InterviewSessionDetail | InterviewSessionSummary) {
  sessionForm.title = session.title
  sessionForm.role = session.jobTitle
  sessionForm.jobDescription = 'jobDescription' in session ? session.jobDescription || '' : sessionForm.jobDescription
}

async function loadInterviewSessions() {
  if (!isLoggedIn.value) return
  isSessionsLoading.value = true
  sessionsError.value = ''
  try {
    const response = await requestApi<unknown>(interviewEndpoints.list, { method: 'GET', auth: true })
    const payload = getApiData<unknown>(response)
    const items = Array.isArray(payload)
      ? payload
      : payload && typeof payload === 'object' && Array.isArray((payload as { items?: unknown[] }).items)
        ? (payload as { items: unknown[] }).items
        : []
    interviewSessions.value = items
      .map(normalizeSessionSummary)
      .filter((item): item is InterviewSessionSummary => Boolean(item))
  } catch (error) {
    sessionsError.value = error instanceof Error ? error.message : '面试列表加载失败，请稍后再试'
  } finally {
    isSessionsLoading.value = false
  }
}

function openCreateInterviewModal() {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  if (isInterviewSessionLimitReached.value) {
    showToast(interviewSessionLimitMessage)
    return
  }
  createInterviewError.value = ''
  showCreateInterviewModal.value = true
}

function closeCreateInterviewModal() {
  if (isCreatingInterview.value) return
  showCreateInterviewModal.value = false
  createInterviewError.value = ''
}

async function createSession() {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  if (!sessionForm.title.trim() || !sessionForm.role.trim()) {
    createInterviewError.value = '请填写面试名称和面试岗位'
    showToast('请填写面试名称和岗位')
    return
  }
  if (isInterviewSessionLimitReached.value) {
    createInterviewError.value = interviewSessionLimitMessage
    showToast(interviewSessionLimitMessage)
    return
  }

  isCreatingInterview.value = true
  createInterviewError.value = ''
  try {
    const response = await requestJson<unknown>(interviewEndpoints.create, {
      title: sessionForm.title.trim(),
      jobTitle: sessionForm.role.trim(),
      jobDescription: sessionForm.jobDescription.trim(),
      language: 'zh-CN',
    }, true)
    const detail = normalizeSessionDetail(getApiData(response))
    if (!detail) throw new Error('后端返回的面试数据不完整')
    upsertSessionListItem(detail)
    applyInterviewDetail(detail)
    activeTab.value = 'interview'
    isSidebarOpen.value = false
    pushInterviewRoute(detail.id)
    syncInterviewModeWithViewport()
    showCreateInterviewModal.value = false
    showToast('我的面试已创建')
  } catch (error) {
    createInterviewError.value = error instanceof Error ? error.message : '创建面试失败，请稍后再试'
  } finally {
    isCreatingInterview.value = false
  }
}

function getDeleteSessionErrorMessage(error: unknown) {
  if (error instanceof ApiRequestError) {
    if (error.code === 'UNAUTHORIZED' || error.status === 401) return 'UNAUTHORIZED'
    if (error.code === 'BAD_REQUEST' && error.message === '面试不存在或无权访问') {
      return '记录已不存在或无权限，列表已刷新'
    }
  }
  return '删除失败，请稍后重试'
}

async function deleteInterviewSession(session: InterviewSessionSummary | InterviewSessionDetail) {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }

  const confirmed = window.confirm('删除后会同时删除该面试的转写记录，无法恢复。确定删除吗？')
  if (!confirmed || isSessionDeleting(session.id)) return

  openSessionMenuId.value = null
  if (activeInterviewSession.value?.id === session.id || String(session.id) === interviewSessionId.value) {
    stopAsrStream(true)
  }

  setSessionDeleting(session.id, true)
  try {
    await requestApi<unknown>(interviewEndpoints.delete(session.id), { method: 'DELETE', auth: true })
    removeSessionListItem(session.id)
    if (activeInterviewSession.value?.id === session.id || String(session.id) === interviewSessionId.value) {
      resetInterviewWorkspace()
      activeInterviewSession.value = null
      interviewSessionId.value = ''
      sessionState.value = 'draft'
      activeTab.value = 'session'
      clearInterviewRoute()
    }
    showToast('面试已删除')
  } catch (error) {
    const message = getDeleteSessionErrorMessage(error)
    if (message === 'UNAUTHORIZED') {
      handleUnauthorized()
      return
    }
    if (message === '记录已不存在或无权限，列表已刷新') {
      removeSessionListItem(session.id)
      if (activeInterviewSession.value?.id === session.id || String(session.id) === interviewSessionId.value) {
        resetInterviewWorkspace()
        activeInterviewSession.value = null
        interviewSessionId.value = ''
        sessionState.value = 'draft'
        activeTab.value = 'session'
        clearInterviewRoute()
      }
      void loadInterviewSessions()
      showToast(message)
      return
    }
    showToast(message || '删除失败，请稍后重试')
  } finally {
    setSessionDeleting(session.id, false)
  }
}

function resetInterviewWorkspace() {
  isMobileManualInputOpen.value = false
  stopAsrStream(false)
  chatLog.value = ''
  chatDraft.value = ''
  questions.value = []
  selectedQuestionId.value = null
  interviewLines.value = []
  selectedLineId.value = null
  answerPages.value = []
  activeAnswerIndex.value = -1
  clearSpeechPendingPreview()
  resetAsrSegmentState()
  asrStatus.value = 'idle'
  asrError.value = ''
  transcriptPageInfo.value = null
  transcriptCurrentPage.value = null
  loadedTranscriptPages.value = new Set()
  isTranscriptPageLoading.value = false
  isTranscriptLoadingPrevious.value = false
  transcriptError.value = ''
  preserveTranscriptScroll.value = false
  transcriptLoadVersion += 1
}

function transcriptSegmentToLine(segment: InterviewTranscriptSegment, index: number): InterviewLine | null {
  const text = cleanSpeechChunk(segment.text ?? '')
  if (!text) return null
  const speakerInfo = getSpeakerInfo({
    speakerId: segment.speakerId,
    speakerLabel: segment.speakerLabel ?? undefined,
  })
  const segmentId = segment.segmentId !== undefined && segment.segmentId !== null
    ? String(segment.segmentId)
    : `saved-${segment.id ?? index}`
  const lineId = segment.id ?? (segment.segmentIndex !== undefined ? -(segment.segmentIndex + 1) : Date.now() + index)
  return {
    id: lineId,
    text,
    source: 'speech',
    createdAt: formatSessionDate(segment.updatedAt || segment.createdAt),
    speakerId: speakerInfo.speakerId,
    speakerLabel: speakerInfo.speakerLabel,
    asrSegments: [{
      segmentId,
      text,
      speakerId: speakerInfo.speakerId,
      speakerLabel: speakerInfo.speakerLabel,
      definite: segment.definite ?? true,
      startTimeMs: isValidNumber(segment.startTimeMs) ? segment.startTimeMs : null,
      endTimeMs: isValidNumber(segment.endTimeMs) ? segment.endTimeMs : null,
    }],
    hasPartial: segment.definite === false,
  }
}

function segmentsToInterviewLines(segments: InterviewTranscriptSegment[]) {
  return segments
    .map(transcriptSegmentToLine)
    .filter((line): line is InterviewLine => Boolean(line))
}

async function scrollTranscriptToLatest(behavior: ScrollBehavior = 'smooth') {
  await nextTick()
  const panel = transcriptPanelRef.value
  if (!panel) return
  panel.scrollTo({
    top: panel.scrollHeight,
    behavior,
  })
}

function applyTranscriptPage(pageData: TranscriptSegmentPage, mode: 'replace' | 'prepend') {
  const lines = segmentsToInterviewLines(pageData.items)
  const existingIds = new Set(interviewLines.value.map((line) => line.id))
  const uniqueLines = lines.filter((line) => !existingIds.has(line.id))

  if (mode === 'prepend') {
    interviewLines.value = [...uniqueLines, ...interviewLines.value]
  } else {
    interviewLines.value = uniqueLines
    selectedLineId.value = uniqueLines.at(-1)?.id ?? null
  }

  transcriptCurrentPage.value = pageData.page
  loadedTranscriptPages.value = new Set(loadedTranscriptPages.value).add(pageData.page)
  transcriptPageInfo.value = {
    totalElements: pageData.totalElements,
    totalPages: pageData.totalPages,
    defaultPageSize: pageData.size,
    latestPage: pageData.totalPages > 0 ? pageData.totalPages : null,
  }
  syncInterviewTextFromLines(false)
}

async function loadTranscriptPage(page: number, mode: 'replace' | 'prepend' = 'replace') {
  if (!interviewSessionId.value || page < 1 || isTranscriptPageLoading.value) return
  if (loadedTranscriptPages.value.has(page)) return

  const version = transcriptLoadVersion
  const panel = transcriptPanelRef.value
  const previousScrollHeight = panel?.scrollHeight ?? 0
  const previousScrollTop = panel?.scrollTop ?? 0
  isTranscriptPageLoading.value = true
  isTranscriptLoadingPrevious.value = mode === 'prepend'
  transcriptError.value = ''
  preserveTranscriptScroll.value = mode === 'prepend'

  try {
    const response = await requestApi<unknown>(
      interviewEndpoints.transcriptSegments(interviewSessionId.value, page, transcriptPageSize),
      { method: 'GET', auth: true },
    )
    if (version !== transcriptLoadVersion) return
    applyTranscriptPage(normalizeTranscriptSegmentPage(getApiData(response)), mode)
    if (mode === 'prepend') {
      await nextTick()
      const nextPanel = transcriptPanelRef.value
      if (nextPanel) {
        nextPanel.scrollTop = nextPanel.scrollHeight - previousScrollHeight + previousScrollTop
      }
    } else {
      void scrollTranscriptToLatest('auto')
    }
  } catch (error) {
    if (version !== transcriptLoadVersion) return
    transcriptError.value = error instanceof Error ? error.message : '历史对话加载失败，请稍后再试'
    showToast(transcriptError.value)
  } finally {
    if (version === transcriptLoadVersion) {
      isTranscriptPageLoading.value = false
      isTranscriptLoadingPrevious.value = false
      preserveTranscriptScroll.value = false
    }
  }
}

async function loadPreviousTranscriptPage() {
  const previousPage = (transcriptCurrentPage.value ?? 1) - 1
  if (previousPage < 1) return
  await loadTranscriptPage(previousPage, 'prepend')
}

function handleTranscriptScroll() {
  const panel = transcriptPanelRef.value
  if (!panel || !hasPreviousTranscriptPage.value || isTranscriptPageLoading.value) return
  if (panel.scrollTop <= 80) void loadPreviousTranscriptPage()
}

function applyInterviewDetail(detail: InterviewSessionDetail) {
  activeInterviewSession.value = detail
  interviewSessionId.value = String(detail.id)
  syncSessionFormFromDetail(detail)
  sessionState.value = 'running'
  resetInterviewWorkspace()
  activeInterviewSession.value = detail
  interviewSessionId.value = String(detail.id)
  const latestPage = getLatestTranscriptPage(detail.transcriptSegmentPageInfo)
  transcriptPageInfo.value = detail.transcriptSegmentPageInfo
    ? {
      ...detail.transcriptSegmentPageInfo,
      defaultPageSize: transcriptPageSize,
      latestPage,
    }
    : null
  const lines = segmentsToInterviewLines(detail.transcriptSegments ?? [])
  interviewLines.value = lines
  selectedLineId.value = lines.at(-1)?.id ?? null
  restoreInterviewAnswerPages(detail.id)
  syncInterviewTextFromLines(false)
}

function pushInterviewRoute(sessionId: string | number) {
  const nextPath = `/interviews/${encodeURIComponent(String(sessionId))}`
  if (window.location.pathname !== nextPath) {
    window.history.pushState({}, '', nextPath)
  }
}

function clearInterviewRoute() {
  if (
    window.location.pathname.startsWith('/interviews/')
    || window.location.pathname === '/recharge'
    || window.location.pathname === '/terms'
    || window.location.pathname === '/privacy'
  ) {
    window.history.pushState({}, '', '/')
  }
}

async function loadInterviewDetail(sessionId: string | number, options: { pushRoute?: boolean } = {}) {
  if (!isLoggedIn.value) return
  isInterviewDetailLoading.value = true
  try {
    const response = await requestApi<unknown>(interviewEndpoints.detail(sessionId), { method: 'GET', auth: true })
    const detail = normalizeSessionDetail(getApiData(response))
    if (!detail) throw new Error('后端返回的面试详情不完整')
    applyInterviewDetail(detail)
    upsertSessionListItem(detail)
    activeTab.value = 'interview'
    isSidebarOpen.value = false
    if (options.pushRoute) pushInterviewRoute(detail.id)
    const latestPage = getLatestTranscriptPage(detail.transcriptSegmentPageInfo)
    if (latestPage) {
      await loadTranscriptPage(latestPage, 'replace')
    } else {
      void scrollTranscriptToLatest('auto')
    }
    syncInterviewModeWithViewport()
  } catch (error) {
    showToast(error instanceof Error ? error.message : '面试详情加载失败，请稍后再试')
    activeTab.value = 'session'
    clearInterviewRoute()
  } finally {
    isInterviewDetailLoading.value = false
  }
}

function enterInterviewSession(session: InterviewSessionSummary) {
  if (isSessionDeleting(session.id)) return
  void loadInterviewDetail(session.id, { pushRoute: true })
}

function splitSentences(text: string) {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[？?。！!])\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function recognizeQuestions(text: string, showNoQuestionToast = true) {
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

  if (nextQuestions.length === 0 && showNoQuestionToast) {
    showToast('暂未识别到问题，请补充带问号或提问句式的内容')
  }
}

function isQuestionLike(text: string) {
  return text.includes('？') || text.includes('?') || promptWords.some((word) => text.includes(word))
}

function formatTime(date = new Date()) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function normalizeLineText(text: string) {
  return text.replace(/^(面试官|候选人|说话人\s*\d+)[:：]\s*/, '').trim()
}

function normalizeSpeakerId(speakerId?: string | number | null) {
  return speakerId !== undefined && speakerId !== null && String(speakerId).trim()
    ? String(speakerId)
    : 'unknown'
}

function getLineSpeakerId(line?: Partial<InterviewLine>) {
  return line?.speakerId || 'unknown'
}

function getLineSpeakerLabel(line?: Partial<InterviewLine>) {
  if (line?.speakerLabel) return line.speakerLabel
  const speakerId = getLineSpeakerId(line)
  return speakerId === 'unknown' ? '未知说话人' : `说话人 ${speakerId}`
}

function getSpeakerInfo(message?: AsrServerMessage | AsrSegmentPayload | Partial<InterviewLine> | null): SpeechSpeakerInfo {
  const speakerId = normalizeSpeakerId(message?.speakerId)
  return {
    speakerId,
    speakerLabel: message?.speakerLabel?.trim() || (speakerId === 'unknown' ? '未知说话人' : `说话人 ${speakerId}`),
  }
}

function isSameSpeaker(left?: SpeechSpeakerInfo | null, right?: SpeechSpeakerInfo | null) {
  if (!left || !right) return false
  return left.speakerId === right.speakerId
}

function cleanSpeechChunk(text: string) {
  return normalizeLineText(text)
    .replace(/\s+/g, ' ')
    .replace(/^[。！？!?；;，,、\s]+/g, '')
    .trim()
}

function compactSpeechChunk(text: string) {
  return cleanSpeechChunk(text).replace(/\s+/g, '').replace(/[。！？!?；;，,、]+$/g, '')
}

function speechContentKey(text: string) {
  return compactSpeechChunk(text)
    .split('')
    .filter((char) => !speechNoiseWords.includes(char))
    .join('')
}

function normalizeSpeechDisplayText(text: string) {
  const fragments = cleanSpeechChunk(text)
    .split(/(?<=[。！？!?；;，,、])\s*/)
    .map((fragment) => fragment.trim())
    .filter(Boolean)

  const seen = new Set<string>()
  const output: string[] = []
  for (const fragment of fragments) {
    const key = speechContentKey(fragment)
    if (!key) continue
    if (seen.has(key)) continue
    seen.add(key)
    output.push(fragment)
  }

  return output.join(' ').trim()
}

function findSpeechOverlapLength(previous: string, next: string) {
  const maxLength = Math.min(previous.length, next.length)
  for (let length = maxLength; length >= 4; length -= 1) {
    if (previous.slice(-length) === next.slice(0, length)) return length
  }
  return 0
}

function longestCommonSubstringLength(previous: string, next: string) {
  if (!previous || !next) return 0
  const row = new Array(next.length + 1).fill(0)
  let best = 0
  for (let i = 1; i <= previous.length; i += 1) {
    let prevCell = 0
    for (let j = 1; j <= next.length; j += 1) {
      const current = row[j]
      if (previous[i - 1] === next[j - 1]) {
        row[j] = prevCell + 1
        best = Math.max(best, row[j])
      } else {
        row[j] = 0
      }
      prevCell = current
    }
  }
  return best
}

function speechSimilarityScore(previousText: string, nextText: string) {
  const previousKey = speechContentKey(previousText)
  const nextKey = speechContentKey(nextText)
  if (!previousKey || !nextKey) return 0
  const commonLength = longestCommonSubstringLength(previousKey, nextKey)
  return commonLength / Math.max(1, Math.min(previousKey.length, nextKey.length))
}

function mergeSpeechTexts(previousText: string, nextText: string) {
  const previousKey = speechContentKey(previousText)
  const nextKey = speechContentKey(nextText)
  if (!previousKey) return nextText
  if (!nextKey) return previousText
  if (previousKey === nextKey) return previousText
  if (previousKey.includes(nextKey)) return previousText
  if (nextKey.includes(previousKey)) return nextText

  const overlapLength = findSpeechOverlapLength(previousKey, nextKey)
  if (overlapLength >= Math.min(12, Math.floor(Math.min(previousKey.length, nextKey.length) * 0.6))) {
    return `${previousText}${nextText.slice(findCompactPrefixEndIndex(nextText, nextKey.slice(0, overlapLength)))}`
  }

  return ''
}

function upsertSpeechText(text: string, speakerInfo: SpeechSpeakerInfo) {
  const normalizedText = normalizeSpeechDisplayText(text)
  if (!normalizedText) return
  const lastSpeechLine = interviewLines.value.at(-1)
  const shouldMergeLastLine = lastSpeechLine?.source === 'speech' && isSameSpeaker(getSpeakerInfo(lastSpeechLine), speakerInfo)
  if (!shouldMergeLastLine) {
    addInterviewText(normalizedText, 'speech', speakerInfo)
    return
  }
  if (!lastSpeechLine) {
    addInterviewText(normalizedText, 'speech', speakerInfo)
    return
  }

  const mergedText = mergeSpeechTexts(lastSpeechLine.text, normalizedText)
  if (!mergedText) {
    const similarity = speechSimilarityScore(lastSpeechLine.text, normalizedText)
    if (similarity >= 0.55) {
      lastSpeechLine.text = normalizeLineText(normalizedText)
      lastSpeechLine.createdAt = formatTime()
      lastSpeechLine.speakerId = speakerInfo.speakerId
      lastSpeechLine.speakerLabel = speakerInfo.speakerLabel
      selectedLineId.value = lastSpeechLine.id
      return
    }
    addInterviewText(normalizedText, 'speech', speakerInfo)
    return
  }

  lastSpeechLine.text = normalizeLineText(mergedText)
  lastSpeechLine.createdAt = formatTime()
  lastSpeechLine.speakerId = speakerInfo.speakerId
  lastSpeechLine.speakerLabel = speakerInfo.speakerLabel
  selectedLineId.value = lastSpeechLine.id
}

function getAsrFinalDelta(text: string, speakerId: string) {
  const compactText = compactSpeechChunk(text)
  if (!compactText) return ''
  const lastAsrFinalCompact = lastAsrFinalCompactBySpeaker.get(speakerId) ?? ''
  if (compactText === lastAsrFinalCompact) return ''

  const duplicateLine = [...interviewLines.value]
    .reverse()
    .find((line) => line.source === 'speech' && getLineSpeakerId(line) === speakerId && compactSpeechChunk(line.text) === compactText)
  if (duplicateLine) {
    lastAsrFinalCompactBySpeaker.set(speakerId, compactText)
    return ''
  }

  if (lastAsrFinalCompact && compactText.startsWith(lastAsrFinalCompact)) {
    return text.slice(findCompactPrefixEndIndex(text, lastAsrFinalCompact))
  }

  return text
}

function findCompactPrefixEndIndex(text: string, compactPrefix: string) {
  let compactIndex = 0
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (/\s/.test(char)) continue
    if (char !== compactPrefix[compactIndex]) break
    compactIndex += 1
    if (compactIndex >= compactPrefix.length) return index + 1
  }
  return compactPrefix.length
}

function isNoiseChunk(text: string) {
  const compactText = compactSpeechChunk(text)
  return Boolean(compactText) && [...compactText].every((char) => speechNoiseWords.includes(char))
}

function getLineStableStatus(line: InterviewLine) {
  if (line.source !== 'speech') return '手动输入'
  return line.hasPartial ? '实时修正中' : '稳定'
}

function isValidNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function normalizeAsrSegment(segment: AsrSegmentPayload, message: AsrServerMessage, index: number): AsrSegment | null {
  const text = cleanSpeechChunk(segment.text ?? '')
  if (!text || isNoiseChunk(text)) return null
  const speakerInfo = getSpeakerInfo(segment)
  const fallbackKey = compactSpeechChunk(text).slice(0, 24) || index
  const segmentId = segment.segmentId !== undefined && segment.segmentId !== null
    ? String(segment.segmentId)
    : `${message.requestId || 'asr'}-${message.type || 'segment'}-${index}-${fallbackKey}`

  return {
    segmentId,
    text,
    speakerId: speakerInfo.speakerId,
    speakerLabel: speakerInfo.speakerLabel,
    definite: segment.definite ?? (message.type === 'FINAL' || Boolean(message.finalResult)),
    startTimeMs: isValidNumber(segment.startTimeMs) ? segment.startTimeMs : null,
    endTimeMs: isValidNumber(segment.endTimeMs) ? segment.endTimeMs : null,
  }
}

function getAsrSegmentsFromMessage(message: AsrServerMessage) {
  if (Array.isArray(message.segments) && message.segments.length) {
    return message.segments
      .map((segment, index) => normalizeAsrSegment(segment, message, index))
      .filter((segment): segment is AsrSegment => Boolean(segment))
  }

  const text = message.text ?? ''
  if (!text.trim()) return []
  return [
    normalizeAsrSegment({
      segmentId: message.segmentId,
      text,
      speakerId: message.speakerId,
      speakerLabel: message.speakerLabel,
      definite: message.type === 'FINAL' || Boolean(message.finalResult),
      startTimeMs: message.startTimeMs ?? null,
      endTimeMs: message.endTimeMs ?? null,
    }, message, 0),
  ].filter((segment): segment is AsrSegment => Boolean(segment))
}

function getLineTextFromSegments(segments: AsrSegment[]) {
  return normalizeLineText(segments.map((segment) => segment.text).join('')).trim()
}

function refreshAsrLine(line: InterviewLine) {
  if (!line.asrSegments?.length) {
    line.text = ''
    line.hasPartial = false
    return
  }
  line.text = getLineTextFromSegments(line.asrSegments)
  line.hasPartial = line.asrSegments.some((segment) => !segment.definite)
  line.createdAt = formatTime()
}

function removeEmptyAsrLines() {
  interviewLines.value = interviewLines.value.filter((line) => line.source !== 'speech' || line.text || line.asrSegments?.length)
}

function findAsrSegmentLine(segmentId: string) {
  for (const line of interviewLines.value) {
    const segmentIndex = line.asrSegments?.findIndex((segment) => segment.segmentId === segmentId) ?? -1
    if (segmentIndex >= 0) return { line, segmentIndex }
  }
  return null
}

function upsertAsrSegment(segment: AsrSegment) {
  const existing = findAsrSegmentLine(segment.segmentId)
  if (existing) {
    const previousSegment = existing.line.asrSegments?.[existing.segmentIndex]
    if (previousSegment && previousSegment.speakerId !== segment.speakerId) {
      existing.line.asrSegments?.splice(existing.segmentIndex, 1)
      refreshAsrLine(existing.line)
      removeEmptyAsrLines()
    } else if (existing.line.asrSegments) {
      existing.line.asrSegments.splice(existing.segmentIndex, 1, segment)
      existing.line.speakerId = segment.speakerId
      existing.line.speakerLabel = segment.speakerLabel
      refreshAsrLine(existing.line)
      selectedLineId.value = existing.line.id
      return
    }
  }

  const lastLine = interviewLines.value.at(-1)
  if (lastLine?.source === 'speech' && getLineSpeakerId(lastLine) === segment.speakerId) {
    lastLine.asrSegments = [...(lastLine.asrSegments ?? []), segment]
    lastLine.speakerId = segment.speakerId
    lastLine.speakerLabel = segment.speakerLabel
    refreshAsrLine(lastLine)
    selectedLineId.value = lastLine.id
    return
  }

  const nextLine: InterviewLine = {
    id: Date.now() + interviewLines.value.length,
    text: segment.text,
    source: 'speech',
    createdAt: formatTime(),
    speakerId: segment.speakerId,
    speakerLabel: segment.speakerLabel,
    asrSegments: [segment],
    hasPartial: !segment.definite,
  }
  interviewLines.value.push(nextLine)
  selectedLineId.value = nextLine.id
}

function applyAsrSegments(segments: AsrSegment[]) {
  if (!segments.length) return false
  markAsrTextActivity()
  segments.forEach(upsertAsrSegment)
  speechInterimText.value = ''
  speechFinalBuffer.value = ''
  speechFinalBufferSpeaker.value = null
  speechPendingSpeaker.value = null
  speechPendingLabel.value = '正在识别'
  syncInterviewTextFromLines(false)
  lastSpeechTextAt.value = Date.now()
  return true
}

function clearSpeechCommitTimer() {
  window.clearTimeout(speechCommitTimer)
  speechCommitTimer = 0
}

function flushSpeechFinalBuffer() {
  clearSpeechCommitTimer()
  const bufferedText = cleanSpeechChunk(speechFinalBuffer.value || speechInterimText.value)
  const bufferedSpeaker = speechFinalBufferSpeaker.value || speechPendingSpeaker.value
  speechFinalBuffer.value = ''
  speechFinalBufferSpeaker.value = null
  if (!bufferedText || isNoiseChunk(bufferedText)) {
    speechInterimText.value = ''
    speechPendingLabel.value = '正在识别'
    speechPendingSpeaker.value = null
    return
  }

  speechInterimText.value = ''
  speechPendingLabel.value = bufferedSpeaker?.speakerLabel || '正在识别'
  speechPendingSpeaker.value = null
  if (bufferedSpeaker) upsertSpeechText(bufferedText, bufferedSpeaker)
  syncInterviewTextFromLines(false)
  lastSpeechTextAt.value = Date.now()
}

function scheduleSpeechFinalFlush() {
  clearSpeechCommitTimer()
  if (!speechFinalBuffer.value) return
  speechCommitTimer = window.setTimeout(() => {
    flushSpeechFinalBuffer()
  }, speechCommitPauseMs)
}

function addInterviewText(text: string, source: InterviewLine['source'], speakerInfo?: SpeechSpeakerInfo) {
  const nextLines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

  nextLines.forEach((line, index) => {
    interviewLines.value.push({
      id: Date.now() + index,
      text: normalizeLineText(line),
      source,
      createdAt: formatTime(),
      speakerId: speakerInfo?.speakerId,
      speakerLabel: speakerInfo?.speakerLabel,
    })
  })

  const lastQuestion = [...interviewLines.value].reverse().find((line) => isQuestionLike(line.text))
  selectedLineId.value = lastQuestion?.id ?? interviewLines.value.at(-1)?.id ?? null
}

function enterInterviewPage() {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  void loadAsrQuota({ silent: true })
  if (activeInterviewSession.value) {
    activeTab.value = 'interview'
    isRechargePage.value = false
    isSidebarOpen.value = false
    pushInterviewRoute(activeInterviewSession.value.id)
    syncInterviewModeWithViewport()
    return
  }
  activeTab.value = 'session'
  isSidebarOpen.value = false
  clearInterviewRoute()
  void loadInterviewSessions()
  showToast('请先选择或新建一场面试')
}

function getCurrentAppPath() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`
}

function openRechargePage(returnPath = getCurrentAppPath()) {
  if (!isLoggedIn.value) {
    showToast('请先完成邮箱登录')
    return
  }
  if (returnPath && returnPath !== '/recharge') rechargeReturnPath.value = returnPath
  isRechargePage.value = true
  isSidebarOpen.value = false
  clearPaymentOrderPoll()
  activePaymentOrder.value = null
  selectedRechargePackageId.value = ''
  isPackageQrFlipped.value = false
  clearPaymentOrderCache()
  if (window.location.pathname !== '/recharge') {
    window.history.pushState({}, '', '/recharge')
  }
  void prepareRechargePage()
}

function closeRechargePage() {
  clearPaymentOrderPoll()
  isRechargePage.value = false
  activePaymentOrder.value = null
  selectedRechargePackageId.value = ''
  isPackageQrFlipped.value = false
  clearPaymentOrderCache()
  const targetPath = rechargeReturnPath.value && rechargeReturnPath.value !== '/recharge'
    ? rechargeReturnPath.value
    : '/'
  if (window.location.pathname !== targetPath) {
    window.history.pushState({}, '', targetPath)
  }
  applyCurrentRoute()
}

async function prepareRechargePage() {
  if (!isLoggedIn.value) return
  rechargePackages.value = defaultRechargePackages
  await loadAsrQuota({ silent: true })
}

function openUsageGuide() {
  isSidebarOpen.value = false
  window.open(usageGuideUrl, '_blank', 'noopener,noreferrer')
}

function syncInterviewModeWithViewport() {
  interviewMode.value = isMobileViewport.value ? 'mobile' : 'desktop'
}

function getAudioConstraints(): MediaTrackConstraints | boolean {
  if (interviewMode.value !== 'mobile') return true
  return {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  }
}

function updateMicLevel() {
  if (!audioAnalyser) return
  const samples = new Uint8Array(audioAnalyser.fftSize)
  audioAnalyser.getByteTimeDomainData(samples)
  let sum = 0
  for (const sample of samples) {
    const centered = sample - 128
    sum += centered * centered
  }
  const rms = Math.sqrt(sum / samples.length)
  micLevel.value = Math.min(100, Math.round(rms * 5.8))
  if (isListening.value && asrStatus.value === 'live' && micLevel.value >= activeMicLevelThreshold) {
    lastMicVoiceAt.value = Date.now()
  }
  audioLevelFrame = window.requestAnimationFrame(updateMicLevel)
}

function getAsrSocketUrl() {
  const { protocol, host } = window.location
  const wsProtocol = protocol === 'https:' ? 'wss:' : 'ws:'
  return `${wsProtocol}//${host}${asrEndpoint}`
}

function getSocketReadyState(socket = asrSocket) {
  if (!socket) return 'none'
  switch (socket.readyState) {
    case WebSocket.CONNECTING:
      return 'CONNECTING'
    case WebSocket.OPEN:
      return 'OPEN'
    case WebSocket.CLOSING:
      return 'CLOSING'
    case WebSocket.CLOSED:
      return 'CLOSED'
    default:
      return String(socket.readyState)
  }
}

function logAsrEvent(
  stage: string,
  detail: Record<string, unknown> = {},
  level: 'info' | 'warn' | 'error' = 'info',
  socket = asrSocket,
) {
  const elapsedMs = asrConnectStartedAt ? Date.now() - asrConnectStartedAt : 0
  console[level]('[ASR]', {
    stage,
    elapsedMs,
    status: asrStatus.value,
    socketState: getSocketReadyState(socket),
    requestId: interviewSessionId.value,
    interviewSessionId: interviewSessionId.value,
    ...detail,
  })
}

function sendAsrCommand(message: AsrClientMessage, socket = asrSocket) {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    logAsrEvent('command_skipped_socket_not_open', { command: message.command }, 'warn', socket)
    return false
  }
  socket.send(JSON.stringify(message))
  logAsrEvent('command_sent', {
    command: message.command,
    interviewSessionId: message.interviewSessionId,
    tokenPresent: Boolean(message.token),
    tokenLength: message.token?.length ?? 0,
  }, 'info', socket)
  return true
}

function clearAsrIdleTimer() {
  window.clearInterval(asrIdleTimer)
  asrIdleTimer = 0
}

function markAsrTextActivity() {
  lastAsrTextAt.value = Date.now()
}

function resetAsrIdleActivity() {
  const now = Date.now()
  lastAsrTextAt.value = now
  lastMicVoiceAt.value = now
}

function checkAsrIdleTimeout() {
  if (!isListening.value || asrStatus.value !== 'live') return
  const now = Date.now()
  const hasRecentAsrText = now - lastAsrTextAt.value < asrIdleTimeoutMs
  const hasRecentMicVoice = now - lastMicVoiceAt.value < asrIdleTimeoutMs
  if (hasRecentAsrText || hasRecentMicVoice) return

  logAsrEvent('idle_timeout_stop', {
    idleMs: asrIdleTimeoutMs,
    lastAsrTextAt: lastAsrTextAt.value,
    lastMicVoiceAt: lastMicVoiceAt.value,
  }, 'warn')
  stopAsrStream(true)
  showToast('长时间未检测到语音输入，已自动暂停识别')
}

function startAsrIdleTimer() {
  clearAsrIdleTimer()
  resetAsrIdleActivity()
  asrIdleTimer = window.setInterval(checkAsrIdleTimeout, asrIdleCheckIntervalMs)
}

function floatToPcm16(samples: Float32Array) {
  const output = new Int16Array(samples.length)
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]))
    output[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return output.buffer
}

function downsampleBuffer(input: Float32Array, inputSampleRate: number) {
  if (inputSampleRate === asrSampleRate) return input
  const ratio = inputSampleRate / asrSampleRate
  const length = Math.round(input.length / ratio)
  const output = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const start = Math.floor(index * ratio)
    const end = Math.min(Math.floor((index + 1) * ratio), input.length)
    let sum = 0
    for (let offset = start; offset < end; offset += 1) sum += input[offset]
    output[index] = sum / Math.max(1, end - start)
  }
  return output
}

function handleAsrServerMessage(message: AsrServerMessage, socket = asrSocket) {
  const speakerInfo = getSpeakerInfo(message)
  const protocolSegments = Array.isArray(message.segments) ? getAsrSegmentsFromMessage(message) : []
  const messageType = normalizeAsrServerMessageType(message.type)
  switch (messageType) {
    case 'AUTH_OK':
      asrStatus.value = 'ready'
      if (!sendAsrCommand({ command: 'START', requestId: interviewSessionId.value }, socket)) {
        asrStatus.value = 'error'
        asrError.value = '实时听写启动命令发送失败，请重新开始'
        logAsrEvent('start_command_failed', { message: asrError.value }, 'error', socket)
        showToast(asrError.value)
      } else {
        asrStatus.value = 'live'
        logAsrEvent('start_command_accepted', { readySource: 'AUTH_OK' }, 'info', socket)
      }
      return
    case 'READY':
      asrStatus.value = 'live'
      return
    case 'PARTIAL':
      if (protocolSegments.length) {
        applyAsrSegments(protocolSegments)
        return
      }
      applyAsrPartial(message.text ?? '', speakerInfo)
      return
    case 'FINAL':
      if (protocolSegments.length) {
        applyAsrSegments(protocolSegments)
        return
      }
      applyAsrFinal(message.text ?? '', speakerInfo)
      return
    case 'AUTH_FAILED':
    case 'ERROR':
      if (message.message === asrInsufficientBalanceMessage) {
        handleAsrInsufficientBalance()
        return
      }
      handleAsrFailure(message.message || '实时听写异常，请重新开始', socket)
      return
    case 'CLOSED':
      asrStatus.value = 'closed'
      window.clearTimeout(asrStopTimer)
      asrStopTimer = 0
      closeAsrSocket()
      return
    default:
      return
  }
}

function normalizeAsrServerMessageType(type: AsrServerMessage['type']) {
  return String(type || '').trim().toUpperCase() as AsrServerMessageType | ''
}

function handleAsrFailure(message: string, socket = asrSocket) {
  asrStatus.value = 'error'
  asrError.value = message
  showToast(asrError.value)
  clearAsrIdleTimer()
  clearSpeechPendingPreview()
  stopMicMonitor()
  isListening.value = false
  closeAsrSocket(socket)
  if (isLoggedIn.value) void loadAsrQuota({ silent: true })
}

function closeAsrSocket(socket = asrSocket) {
  if (!socket) return
  if (asrSocket === socket) asrSocket = null
  if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close()
}

function handleAsrInsufficientBalance() {
  handleAsrFailure('ASR 时长余额不足，请先充值')
  openRechargePage()
}

function applyAsrPartial(text: string, speakerInfo: SpeechSpeakerInfo) {
  const cleaned = cleanSpeechChunk(text)
  if (!cleaned) return
  markAsrTextActivity()
  if (!speechFinalBuffer.value) {
    speechPendingSpeaker.value = speakerInfo
    speechInterimText.value = cleaned
    speechPendingLabel.value = speakerInfo.speakerLabel || '实时听写'
  }
  lastSpeechTextAt.value = Date.now()
}

function applyAsrFinal(text: string, speakerInfo: SpeechSpeakerInfo) {
  const cleaned = cleanSpeechChunk(text)
  if (!cleaned || isNoiseChunk(cleaned)) return
  markAsrTextActivity()
  if (speechFinalBuffer.value && !isSameSpeaker(speechFinalBufferSpeaker.value, speakerInfo)) {
    flushSpeechFinalBuffer()
  }
  const delta = cleanSpeechChunk(getAsrFinalDelta(cleaned, speakerInfo.speakerId))
  lastAsrFinalCompactBySpeaker.set(speakerInfo.speakerId, compactSpeechChunk(cleaned))
  if (!delta || isNoiseChunk(delta)) {
    lastSpeechTextAt.value = Date.now()
    scheduleSpeechFinalFlush()
    return
  }
  if (!speechFinalBuffer.value) {
    speechFinalBufferSpeaker.value = speakerInfo
    speechPendingSpeaker.value = speakerInfo
  }
  speechFinalBuffer.value = speechFinalBuffer.value ? `${speechFinalBuffer.value}${delta}` : delta
  speechInterimText.value = speechFinalBuffer.value
  speechPendingLabel.value = speakerInfo.speakerLabel || '等待停顿'
  lastSpeechTextAt.value = Date.now()
  scheduleSpeechFinalFlush()
}

function clearSpeechPendingPreview() {
  clearSpeechCommitTimer()
  speechFinalBuffer.value = ''
  speechFinalBufferSpeaker.value = null
  speechInterimText.value = ''
  speechPendingLabel.value = '正在识别'
  speechPendingSpeaker.value = null
}

function resetAsrSegmentState() {
  lastAsrFinalCompactBySpeaker.clear()
}

async function startMicMonitor() {
  if (micMonitorState.value === 'active' || micMonitorState.value === 'requesting') return true
  if (!navigator.mediaDevices?.getUserMedia) {
    micMonitorState.value = 'unsupported'
    return false
  }

  micMonitorState.value = 'requesting'
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: getAudioConstraints() })
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext
    if (!AudioContextConstructor) {
      micMonitorState.value = 'unsupported'
      micStream.getTracks().forEach((track) => track.stop())
      micStream = null
      return false
    }

    audioContext = new AudioContextConstructor()
    const source = audioContext.createMediaStreamSource(micStream)
    audioAnalyser = audioContext.createAnalyser()
    audioAnalyser.fftSize = 1024
    audioAnalyser.smoothingTimeConstant = 0.72
    source.connect(audioAnalyser)

    audioProcessor = audioContext.createScriptProcessor(asrFrameSize, 1, 1)
    audioProcessor.onaudioprocess = (event) => {
      if (!isListening.value || asrStatus.value !== 'live' || !asrSocket || asrSocket.readyState !== WebSocket.OPEN) return
      const channel = event.inputBuffer.getChannelData(0)
      const downsampled = downsampleBuffer(channel, audioContext?.sampleRate ?? asrSampleRate)
      asrSocket.send(floatToPcm16(downsampled))
    }
    source.connect(audioProcessor)
    audioProcessor.connect(audioContext.destination)

    micLevel.value = 0
    micMonitorState.value = 'active'
    window.cancelAnimationFrame(audioLevelFrame)
    audioLevelFrame = window.requestAnimationFrame(updateMicLevel)
    return true
  } catch {
    stopMicMonitor()
    micMonitorState.value = 'denied'
    return false
  }
}

function stopMicMonitor() {
  window.cancelAnimationFrame(audioLevelFrame)
  audioLevelFrame = 0
  if (audioProcessor) {
    audioProcessor.onaudioprocess = null
    audioProcessor.disconnect()
  }
  audioProcessor = null
  micStream?.getTracks().forEach((track) => track.stop())
  micStream = null
  void audioContext?.close()
  audioContext = null
  audioAnalyser = null
  micLevel.value = 0
  micMonitorState.value = 'idle'
}

async function startAsrSocket(token: string) {
  if (!interviewSessionId.value) throw new Error('请先选择或创建面试后再开始识别')
  asrStartVersion += 1
  const startVersion = asrStartVersion
  closeAsrSocket()
  window.clearTimeout(asrStopTimer)
  asrStopTimer = 0
  asrConnectStartedAt = Date.now()
  asrStatus.value = 'connecting'
  asrError.value = ''

  await new Promise<void>((resolve, reject) => {
    let isSettled = false
    const url = getAsrSocketUrl()
    logAsrEvent('connect_start', { url, startVersion, tokenPresent: Boolean(token), tokenLength: token.length })
    const socket = new WebSocket(url)
    asrSocket = socket

    const settleReady = () => {
      isSettled = true
      logAsrEvent('startup_ready', { startVersion }, 'info', socket)
      resolve()
    }

    const failStartup = (message: string) => {
      isSettled = true
      logAsrEvent('startup_failed', { message, startVersion }, 'error', socket)
      closeAsrSocket(socket)
      reject(new Error(message))
    }

    socket.onopen = () => {
      if (asrSocket !== socket || asrStartVersion !== startVersion) return
      asrStatus.value = 'authenticating'
      logAsrEvent('socket_open', { startVersion }, 'info', socket)
      sendAsrCommand({
        command: 'AUTH',
        token,
        requestId: interviewSessionId.value,
        interviewSessionId: asrBusinessInterviewSessionId.value,
      }, socket)
    }
    socket.onmessage = (event) => {
      if (asrSocket !== socket || asrStartVersion !== startVersion) return
      let message: AsrServerMessage
      try {
        message = JSON.parse(String(event.data)) as AsrServerMessage
      } catch {
        asrStatus.value = 'error'
        asrError.value = '实时听写消息解析失败'
        logAsrEvent('server_message_parse_failed', { raw: String(event.data).slice(0, 300) }, 'error', socket)
        showToast(asrError.value)
        if (!isSettled) failStartup(asrError.value)
        return
      }

      logAsrEvent('server_message', {
        type: message.type,
        message: message.message,
        hasText: Boolean(message.text),
        segmentCount: message.segments?.length ?? 0,
        finalResult: Boolean(message.finalResult),
      }, normalizeAsrServerMessageType(message.type) === 'ERROR' || normalizeAsrServerMessageType(message.type) === 'AUTH_FAILED' ? 'error' : 'info', socket)
      handleAsrServerMessage(message, socket)
      const messageType = normalizeAsrServerMessageType(message.type)
      if ((messageType === 'AUTH_OK' || messageType === 'READY') && asrStatus.value === 'live' && !isSettled) {
        settleReady()
      }
      if ((messageType === 'AUTH_FAILED' || messageType === 'ERROR') && !isSettled) {
        failStartup(message.message || '实时听写异常，请重新开始')
      }
    }
    socket.onerror = () => {
      if (asrSocket !== socket || asrStartVersion !== startVersion) return
      asrStatus.value = 'error'
      asrError.value = '实时听写连接失败，请确认后端服务已启动'
      logAsrEvent('socket_error', { message: asrError.value, startVersion }, 'error', socket)
      if (!isSettled) failStartup(asrError.value)
    }
    socket.onclose = (event) => {
      if (asrSocket !== socket || asrStartVersion !== startVersion) return
      asrSocket = null
      logAsrEvent('socket_close', {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
        startVersion,
      }, asrStatus.value === 'error' ? 'error' : 'warn', socket)
      if (isListening.value) stopAsrStream(false)
      if (asrStatus.value !== 'error') asrStatus.value = 'closed'
      if (!isSettled) failStartup('实时听写连接已关闭，请重新开始')
    }
  })
}

async function toggleListening() {
  if (isSpeechStarting.value) {
    logAsrEvent('toggle_ignored_starting', {}, 'warn')
    return
  }
  if (isListening.value) {
    stopAsrStream(true)
    return
  }
  if (!interviewSessionId.value) {
    showToast('请先选择或新建一场面试')
    return
  }
  const token = getAuthToken()
  if (!token) {
    showToast('登录态已失效，请重新登录后再开始识别')
    return
  }

  isSpeechStarting.value = true
  try {
    const quota = await loadAsrQuota({ silent: true })
    if (!quota) throw new Error(asrQuotaError.value || '剩余时长查询失败，请稍后重试')
    if (quota.balanceSeconds < asrMinStartSeconds) {
      showToast('ASR 时长余额不足，请先充值')
      openRechargePage()
      return
    }
    clearSpeechPendingPreview()
    resetAsrSegmentState()
    await startAsrSocket(token)
    const monitorReady = await startMicMonitor()
    if (!monitorReady) throw new Error('麦克风检测未启动，请检查浏览器权限和系统输入设备')
    isListening.value = true
    startAsrIdleTimer()
    showToast(interviewMode.value === 'mobile' ? '正在流式识别手机外放声音' : '正在流式识别麦克风声音')
  } catch (error) {
    stopAsrStream(false)
    asrStatus.value = 'error'
    asrError.value = error instanceof Error ? error.message : '实时听写启动失败'
    showToast(asrError.value)
  } finally {
    isSpeechStarting.value = false
  }
}

function stopAsrStream(sendStop: boolean) {
  asrStartVersion += 1
  flushSpeechFinalBuffer()
  clearAsrIdleTimer()
  window.clearTimeout(asrStopTimer)
  asrStopTimer = 0

  const canSendStop = asrStatus.value === 'ready' || asrStatus.value === 'live'
  logAsrEvent('stop_requested', { sendStop, canSendStop, nextStartVersion: asrStartVersion })
  if (sendStop && canSendStop) {
    const socket = asrSocket
    if (!sendAsrCommand({ command: 'STOP', requestId: interviewSessionId.value }, socket)) {
      closeAsrSocket(socket)
    }
    if (asrStatus.value !== 'error') asrStatus.value = 'stopping'
    asrStopTimer = window.setTimeout(() => {
      closeAsrSocket(socket)
      if (asrStatus.value === 'stopping') asrStatus.value = 'closed'
      asrStopTimer = 0
    }, asrStopGraceMs)
  }
  clearSpeechPendingPreview()
  stopMicMonitor()
  isListening.value = false
  if (!sendStop || !canSendStop) {
    closeAsrSocket()
    if (asrStatus.value !== 'error') asrStatus.value = 'idle'
  }
  if (isLoggedIn.value) void loadAsrQuota({ silent: true })
}

function selectLine(line: InterviewLine) {
  selectedLineId.value = line.id
}

async function copyLine(line: InterviewLine) {
  try {
    await navigator.clipboard.writeText(line.text)
    showToast('已复制这句话')
  } catch {
    showToast('复制失败，请手动选择文本')
  }
}

function syncInterviewTextFromLines(showNoQuestionToast = false) {
  chatLog.value = rawInterviewText.value
  if (rawInterviewText.value.trim()) {
    recognizeQuestions(rawInterviewText.value, showNoQuestionToast)
  } else {
    questions.value = []
    selectedQuestionId.value = null
  }
}

function commitManualDraft(showEmptyToast = true) {
  if (!chatDraft.value.trim()) {
    if (showEmptyToast) showToast('请先输入或粘贴面试对话')
    return false
  }
  addInterviewText(chatDraft.value.trim(), 'manual')
  chatDraft.value = ''
  syncInterviewTextFromLines(true)
  return true
}

function appendManualInterviewText() {
  commitManualDraft(true)
}

function pickQuestionForQuickAnswer(line?: InterviewLine) {
  if (line) return line
  return [...interviewLines.value].reverse().find((item) => isQuestionLike(item.text)) ?? interviewLines.value.at(-1) ?? null
}

function getRecentQuickAnswerLines() {
  return interviewLines.value
    .filter((item) => item.text.trim())
    .slice(-quickAnswerRecentLineCount)
}

function getQuickAnswerCandidateText(line: InterviewLine) {
  const speakerLabel = getLineSpeakerLabel(line)
  return `${speakerLabel}：${line.text.trim()}`
}

function buildQuickAnswerContext(line?: InterviewLine) {
  if (line) {
    return {
      target: line,
      questions: [line.text.trim()],
    }
  }

  const recentLines = getRecentQuickAnswerLines()
  const target = [...recentLines].reverse().find((item) => isQuestionLike(item.text)) ?? recentLines.at(-1) ?? null

  return {
    target,
    questions: recentLines.map(getQuickAnswerCandidateText),
  }
}

function buildFallbackAnswer(question: string, source: QuickAnswerSource): AnswerPage {
  const basisParts = []
  if (questionBank.value) basisParts.push('题库')
  if (resume.value) basisParts.push('简历')
  const basis = basisParts.length ? `优先参考：${basisParts.join(' + ')}` : '资料不足：以下主要基于通用面试方法生成'

  return {
    id: Date.now(),
    question,
    basis,
    source,
    createdAt: formatTime(),
    answerPoints: [
      '先用一句话给出结论，避免铺垫过长。',
      questionBank.value ? '贴近题库中的标准结构回答，覆盖背景、方案、结果。' : '用 STAR 结构组织背景、任务、行动和结果。',
      resume.value ? '主动关联简历中的项目职责，突出个人贡献和可量化结果。' : '补充一个可量化示例，让回答更可信。',
      '最后回到岗位价值，说明这段经验如何迁移到目标岗位。',
    ],
    followUpTips: ['准备一个可量化结果', '说明你个人负责的部分', '补充失败预案或复盘经验'],
    generatedAnswer: `这个问题我会从背景、方案和结果三个层次回答。以我最近负责的项目为例，核心挑战是流量波峰明显，直接同步处理会影响主链路稳定性。我的做法是先拆分关键链路，再通过队列削峰和异步消费降低峰值压力，同时配合监控告警观察积压、耗时和失败率。最终系统在高峰期保持了更稳定的响应，我也沉淀了容量评估和应急处理经验。`,
  }
}

function buildAnswerBasis(answerData: InterviewAnswerResponse, fallbackBasis: string) {
  const basisParts = []
  if (answerData.matchedQuestion) basisParts.push(`题库命中：${answerData.matchedQuestion}`)
  if (Array.isArray(answerData.matchedResumeSnippets) && answerData.matchedResumeSnippets.length) basisParts.push('已结合简历经历')
  return (answerData.basis || basisParts.join(' · ') || fallbackBasis)
    .split(' · ')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('模型：'))
    .join(' · ')
}

function createStreamingAnswerPage(question: string, source: QuickAnswerSource): AnswerPage {
  const fallback = buildFallbackAnswer(question, source)
  return {
    ...fallback,
    id: Date.now(),
    answerPoints: [],
    generatedAnswer: '',
  }
}

function pushAnswerPage(page: AnswerPage) {
  answerPages.value.push(page)
  activeAnswerIndex.value = answerPages.value.length - 1
  persistInterviewAnswerPages()
  return answerPages.value[activeAnswerIndex.value] ?? page
}

function findAnswerPage(pageId: number) {
  return answerPages.value.find((item) => item.id === pageId) ?? null
}

function updateAnswerPage(pageId: number, updater: (page: AnswerPage) => void) {
  const pageIndex = answerPages.value.findIndex((item) => item.id === pageId)
  if (pageIndex < 0) return null
  const nextPage = { ...answerPages.value[pageIndex] }
  updater(nextPage)
  answerPages.value.splice(pageIndex, 1, nextPage)
  persistInterviewAnswerPages()
  return nextPage
}

function removeAnswerPage(pageId: number) {
  const pageIndex = answerPages.value.findIndex((item) => item.id === pageId)
  if (pageIndex < 0) return
  answerPages.value.splice(pageIndex, 1)
  activeAnswerIndex.value = answerPages.value.length ? Math.min(pageIndex, answerPages.value.length - 1) : -1
  persistInterviewAnswerPages()
}

function applyQuickAnswerStreamEvent(pageId: number, event: QuickAnswerStreamEvent) {
  if (event.type === 'error') {
    throw new ApiRequestError(event.content || '快答生成失败，请稍后重试')
  }

  updateAnswerPage(pageId, (page) => {
    page.isStreamingStarted = true

    if (event.type === 'metadata') {
      page.question = event.detectedQuestion || event.question || page.question
      page.basis = buildAnswerBasis(event, page.basis)
      page.matchedQuestion = event.matchedQuestion
      page.matchedAnswer = event.matchedAnswer
      page.similarityScore = typeof event.similarityScore === 'number' ? event.similarityScore : null
      page.matchedResumeSnippets = Array.isArray(event.matchedResumeSnippets) ? event.matchedResumeSnippets : []
      page.provider = event.provider || page.provider
      return
    }

    if (event.type === 'delta') {
      page.generatedAnswer += event.content || ''
      page.provider = event.provider || page.provider
      return
    }

    if (event.type === 'done') {
      page.generatedAnswer = event.generatedAnswer || page.generatedAnswer
      if (Array.isArray(event.answerPoints) && event.answerPoints.length) {
        page.answerPoints = event.answerPoints
      }
      if (Array.isArray(event.followUpTips) && event.followUpTips.length) {
        page.followUpTips = event.followUpTips
      }
      page.provider = event.provider || page.provider
    }
  })
}

async function quickAnswer(source: QuickAnswerSource, line?: InterviewLine) {
  if (isQuickAnswerRequesting.value) {
    showToast('快答正在生成中，请等待当前回答完成')
    return
  }
  if (!interviewSessionId.value) {
    showToast('请先选择或新建一场面试')
    return
  }
  if (!hasAuthToken.value) {
    showToast('登录凭证缺失，请重新登录后再使用快答')
    return
  }
  if (!line) {
    commitManualDraft(false)
  }
  const { target, questions: quickAnswerQuestions } = buildQuickAnswerContext(line)
  if (!quickAnswerQuestions.length) {
    const fallbackTarget = pickQuestionForQuickAnswer(line)
    if (fallbackTarget) quickAnswerQuestions.push(fallbackTarget.text.trim())
  }
  if (!target) {
    showToast('当前没有可回答的问题')
    return
  }

  selectedLineId.value = target.id
  isGenerating.value = true
  shortcutPulse.value = true
  window.setTimeout(() => {
    shortcutPulse.value = false
  }, 260)

  const requestBody: InterviewAnswerRequest = {
    questions: quickAnswerQuestions,
    provider: 'deepseek',
  }
  const answerPage = pushAnswerPage(createStreamingAnswerPage(target.text, source))
  const answerPageId = answerPage.id

  isQuickAnswerRequesting.value = true
  try {
    await requestQuickAnswerStream(quickAnswerEndpoints.stream, requestBody, (event) => {
      applyQuickAnswerStreamEvent(answerPageId, event)
    })
    showToast('回答建议已生成')
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      removeAnswerPage(answerPageId)
      showToast('快答接口鉴权失败，已保留当前面试页，请稍后重试或重新登录')
      return
    }
    if (!(error instanceof TypeError)) {
      if (!findAnswerPage(answerPageId)?.generatedAnswer) removeAnswerPage(answerPageId)
      showToast(error instanceof Error ? error.message : '快答生成失败，请稍后重试')
      return
    }
    window.setTimeout(() => {
      updateAnswerPage(answerPageId, (page) => {
        Object.assign(page, {
          ...buildFallbackAnswer(target.text, source),
          id: answerPageId,
          isStreamingStarted: true,
        })
      })
      showToast('后端未连接，已使用演示回答')
    }, 500)
  } finally {
    isQuickAnswerRequesting.value = false
    window.setTimeout(() => {
      isGenerating.value = false
    }, 520)
  }
}

function goAnswerPage(direction: -1 | 1) {
  const nextIndex = activeAnswerIndex.value + direction
  if (nextIndex < 0 || nextIndex >= answerPages.value.length) return
  activeAnswerIndex.value = nextIndex
  persistInterviewAnswerPages()
}

async function copyCurrentAnswer() {
  if (!currentAnswerPage.value) return
  try {
    await navigator.clipboard.writeText(currentAnswerPage.value.generatedAnswer)
    showToast('已复制当前回答')
  } catch {
    showToast('复制失败，请手动选择文本')
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (
    (event.ctrlKey || event.metaKey) &&
    event.key === 'Enter' &&
    !isMobileViewport.value &&
    isInterviewPage.value
  ) {
    event.preventDefault()
    void quickAnswer('shortcut')
  }
}

function handleResize() {
  viewportWidth.value = window.visualViewport?.width ?? window.innerWidth
  if (isInterviewPage.value && !isListening.value) syncInterviewModeWithViewport()
}

function getSessionIdFromPath() {
  const match = window.location.pathname.match(/^\/interviews\/([^/]+)$/)
  return match ? decodeURIComponent(match[1]) : ''
}

function getLegalPageFromPath(): LegalPageKind | null {
  if (window.location.pathname === '/terms') return 'terms'
  if (window.location.pathname === '/privacy') return 'privacy'
  return null
}

const activeLegalDocument = computed<LegalDocument>(() => (
  legalPage.value === 'privacy' ? privacyDocument : termsDocument
))

function openLegalPage(kind: LegalPageKind) {
  const nextPath = kind === 'terms' ? '/terms' : '/privacy'
  if (window.location.pathname !== nextPath) {
    window.history.pushState({}, '', nextPath)
  }
  legalPage.value = kind
}

function closeLegalPage() {
  legalPage.value = null
  if (window.location.pathname === '/terms' || window.location.pathname === '/privacy') {
    window.history.pushState({}, '', '/')
  }
  applyCurrentRoute()
}

function applyCurrentRoute() {
  const nextLegalPage = getLegalPageFromPath()
  if (nextLegalPage) {
    legalPage.value = nextLegalPage
    return
  }
  if (legalPage.value) legalPage.value = null
  if (window.location.pathname === '/recharge') {
    if (!isLoggedIn.value) {
      isRechargePage.value = false
      showToast('请先完成邮箱登录')
      return
    }
    isRechargePage.value = true
    isSidebarOpen.value = false
    void prepareRechargePage()
    return
  }
  if (isRechargePage.value) {
    isRechargePage.value = false
    clearPaymentOrderPoll()
    activePaymentOrder.value = null
    selectedRechargePackageId.value = ''
    isPackageQrFlipped.value = false
    clearPaymentOrderCache()
  }
  const routeSessionId = getSessionIdFromPath()
  if (routeSessionId) {
    void loadInterviewDetail(routeSessionId)
    return
  }
  if (isInterviewPage.value) activeTab.value = 'session'
}

function handlePopState() {
  applyCurrentRoute()
}

watch(() => loginForm.email, (email) => {
  if (!isLoggedIn.value) persistLoginEmailDraft(email.trim())
})

watch([interviewLines, speechInterimText, isInterviewPage], () => {
  if (!isInterviewPage.value) return
  if (preserveTranscriptScroll.value || isTranscriptLoadingPrevious.value) return
  void scrollTranscriptToLatest()
}, { deep: true, flush: 'post' })

onMounted(() => {
  restoreLogin()
  viewportWidth.value = window.visualViewport?.width ?? window.innerWidth
  legalPage.value = getLegalPageFromPath()
  if (isLoggedIn.value) {
    applyCurrentRoute()
    if (!legalPage.value) {
      void loadInterviewSessions()
      void loadWorkspaceData()
    }
  } else if (!legalPage.value && (window.location.pathname === '/recharge' || getSessionIdFromPath())) {
    showToast('请先完成邮箱登录')
  }
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', handleResize)
  window.visualViewport?.addEventListener('resize', handleResize)
  window.addEventListener('popstate', handlePopState)
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleResize)
  window.visualViewport?.removeEventListener('resize', handleResize)
  window.removeEventListener('popstate', handlePopState)
  window.clearInterval(codeTimer)
  window.clearTimeout(toastTimer)
  clearPaymentOrderPoll()
  stopAsrStream(false)
})
</script>

<template>
  <main class="shell" data-theme="gitee-night">
    <section v-if="legalPage" class="legal-view">
      <header class="legal-topbar">
        <button class="room-back" type="button" aria-label="返回" @click="closeLegalPage">‹</button>
        <div class="brand-logo">
          <span class="logo-mark">秒上岸</span>
        </div>
        <span class="legal-topbar-spacer" aria-hidden="true"></span>
      </header>

      <article class="legal-document">
        <header class="legal-document-head">
          <h1>{{ activeLegalDocument.title }}</h1>
          <p>最后更新时间：{{ activeLegalDocument.updatedAt }}</p>
        </header>

        <p v-for="(paragraph, index) in activeLegalDocument.intro ?? []" :key="`intro-${index}`" class="legal-paragraph">
          {{ paragraph }}
        </p>

        <section v-for="section in activeLegalDocument.sections" :key="section.title" class="legal-section">
          <h2>{{ section.title }}</h2>
          <p v-for="(paragraph, index) in section.paragraphs" :key="`${section.title}-${index}`" class="legal-paragraph">
            {{ paragraph }}
          </p>
        </section>

        <footer class="legal-document-foot">
          <p>联系邮箱：<a :href="`mailto:${activeLegalDocument.contactEmail}`">{{ activeLegalDocument.contactEmail }}</a></p>
          <div class="site-record-footer legal-record-footer">
            <span>&copy; 2026 秒上岸AI，保留所有权利</span>
            <a :href="siteIcpRecordUrl" target="_blank" rel="noopener noreferrer">{{ siteIcpRecord }}</a>
          </div>
          <button type="button" class="ghost-button" @click="closeLegalPage">返回</button>
        </footer>
      </article>
    </section>

    <section v-else-if="!isLoggedIn" class="login-view">
      <nav class="public-nav">
        <div class="brand-logo">
          <span class="logo-mark">秒上岸</span>
        </div>
        <div class="public-links">
          <span>邮箱验证码登录</span>
          <span>简历关联</span>
          <span>题库辅助</span>
        </div>
      </nav>

      <div class="hero-copy">
        <h1><span>AI 面试助手</span><br />用邮箱验证码直接进入工作台</h1>
        <p>登录后即可上传简历和题库，在面试聊天里自动识别问题，并生成更贴近你经历的回答建议。</p>
        <div class="hero-actions">
          <a href="#login-panel" class="primary-button">免费开始</a>
          <span>支持 PDF / DOC / DOCX 资料</span>
        </div>
      </div>

      <form id="login-panel" class="login-panel auth-panel" @submit.prevent="login">
        <div class="panel-title">
          <h2>邮箱验证码登录</h2>
          <span>无需注册，直接登录</span>
        </div>
        <div class="auth-steps" aria-hidden="true">
          <span class="step active">1</span>
          <span class="step-line"></span>
          <span class="step">2</span>
        </div>
        <label>
          邮箱
          <input v-model.trim="loginForm.email" type="email" placeholder="输入您的邮箱" autocomplete="email" />
        </label>
        <label>
          验证码
          <div class="code-field">
            <input v-model.trim="loginForm.code" type="text" placeholder="输入邮箱验证码" autocomplete="one-time-code" />
            <button type="button" :disabled="isCodeSending || codeCountdown > 0" @click="sendLoginCode">
              {{ codeCountdown > 0 ? `${codeCountdown}s` : isCodeSending ? '发送中' : '获取验证码' }}
            </button>
          </div>
        </label>
        <p v-if="loginError" class="form-error">{{ loginError }}</p>
        <label class="auth-agreement">
          <input
            v-model="loginForm.acceptedLegal"
            class="auth-agreement-checkbox"
            type="checkbox"
          />
          <span class="auth-agreement-text">
            登录/注册即表示同意
            <button type="button" @click.stop.prevent="openLegalPage('terms')">《服务条款》</button>
            和
            <button type="button" @click.stop.prevent="openLegalPage('privacy')">《隐私政策》</button>
          </span>
        </label>
        <button type="submit" class="primary-button" :disabled="isLoginSubmitting || !loginForm.acceptedLegal">
          {{ isLoginSubmitting ? '登录中...' : '进入工作台' }}
        </button>
      </form>

      <footer class="site-record-footer login-record-footer">
        <span>&copy; 2026 秒上岸AI，保留所有权利</span>
        <a :href="siteIcpRecordUrl" target="_blank" rel="noopener noreferrer">{{ siteIcpRecord }}</a>
      </footer>
    </section>

    <section v-else-if="isRechargePage" class="recharge-view">
      <header class="recharge-topbar">
        <button class="room-back" type="button" aria-label="返回工作台" @click="closeRechargePage">‹</button>
        <div class="brand-logo">
          <span class="logo-mark">秒上岸</span>
        </div>
        <div class="user-chip">
          <div class="user-chip-main">
            <span>{{ userEmail }}</span>
            <button type="button" :title="asrBalanceTitle" @click="loadAsrQuota()">
              {{ asrBalanceLabel }}
            </button>
          </div>
          <button type="button" @click="logout">退出</button>
        </div>
      </header>

      <main class="recharge-main">
        <section class="recharge-hero">
          <h1>充值</h1>
          <p>{{ asrQuota?.balanceSeconds && asrQuota.balanceSeconds >= asrMinStartSeconds ? `当前剩余 ${asrQuota.balanceMinutes} 分钟` : '余额不足时请先购买时长，再开始实时识别。' }}</p>
        </section>

        <p v-if="rechargeError" class="recharge-error">{{ rechargeError }}</p>

        <section class="recharge-packages" aria-label="充值套餐">
          <article
            v-for="item in rechargePackages"
            :key="item.packageId"
            :class="[
              'recharge-package-flip',
              {
                active: selectedRechargePackageId === item.packageId,
                'is-flipped': isPackageFlippedToQr(item.packageId),
                'is-creating': isPaymentOrderCreating && selectedRechargePackageId === item.packageId,
              },
            ]"
          >
            <div class="recharge-package-inner">
              <div class="recharge-package recharge-package-face recharge-package-front">
                <strong class="package-title">{{ item.name }}</strong>
                <p>{{ item.description }}</p>
                <div class="package-price">
                  <small>¥</small>{{ formatPrice(item.priceCents) }}
                </div>
                <button
                  class="primary-button"
                  type="button"
                  :disabled="isPaymentOrderCreating"
                  @click="createPaymentOrder(item)"
                >
                  {{ isPaymentOrderCreating && selectedRechargePackageId === item.packageId ? '生成中...' : (getCachedPaymentOrder(item.packageId) ? '查看二维码' : '扫码购买') }}
                </button>
              </div>

              <div
                v-if="isPackagePaymentTarget(item.packageId) && (activePaymentOrder?.qrCodeUrl || activePaymentOrder?.qrCodeContent)"
                class="recharge-package recharge-package-face recharge-package-back"
                role="button"
                tabindex="0"
                aria-label="返回套餐信息"
                @click="flipPackageToInfo"
                @keydown.enter.prevent="flipPackageToInfo"
                @keydown.space.prevent="flipPackageToInfo"
              >
                <div v-if="activePaymentOrder?.qrCodeUrl" class="package-qr-box">
                  <img :src="activePaymentOrder.qrCodeUrl" alt="微信支付二维码" />
                </div>
                <div v-else class="package-qr-box package-qr-fallback">
                  <code>{{ activePaymentOrder?.qrCodeContent }}</code>
                </div>
                <p class="package-qr-tip">请使用微信扫一扫完成支付</p>
                <p class="package-qr-hint">点击二维码返回套餐信息</p>
              </div>
            </div>
          </article>
        </section>

        <footer class="site-record-footer recharge-record-footer">
          <span>&copy; 2026 秒上岸AI，保留所有权利</span>
          <a :href="siteIcpRecordUrl" target="_blank" rel="noopener noreferrer">{{ siteIcpRecord }}</a>
        </footer>
      </main>
    </section>

    <section v-else class="workspace" :class="{ 'interview-workspace': isInterviewPage }">
      <header v-if="!isInterviewPage" class="topbar">
        <button class="menu-button" type="button" :aria-expanded="isSidebarOpen" aria-controls="workspace-sidebar" @click="toggleSidebar">
          菜单
        </button>
        <div class="brand-logo">
          <span class="logo-mark">秒上岸</span>
        </div>
        <div class="top-nav">
          <button class="nav-link" :class="{ active: activeTab === 'resume' }" type="button" @click="openTab('resume')">AI面试助手</button>
          <button class="nav-link" :class="{ active: activeTab === 'knowledge' }" type="button" @click="openTab('knowledge')">我的资料</button>
          <button class="nav-link" :class="{ active: activeTab === 'session' || activeTab === 'interview' }" type="button" @click="openTab('session')">我的面试</button>
          <button class="nav-link" :class="{ active: isRechargePage }" type="button" @click="openRechargePage()">我的充值</button>
        </div>
        <div class="user-chip">
          <div class="user-chip-main">
            <span>{{ userEmail }}</span>
            <button type="button" :title="asrBalanceTitle" @click="openRechargePage()">
              {{ asrBalanceLabel }}
            </button>
          </div>
          <button type="button" @click="logout">退出</button>
        </div>
      </header>

      <div class="app-frame">
        <button v-if="isSidebarOpen && !isInterviewPage" class="sidebar-scrim" type="button" aria-label="关闭菜单" @click="isSidebarOpen = false"></button>
        <aside v-if="!isInterviewPage" id="workspace-sidebar" class="app-sidebar" :class="{ open: isSidebarOpen }">
          <div class="sidebar-mobile-head">
            <strong>功能菜单</strong>
            <button type="button" aria-label="关闭菜单" @click="isSidebarOpen = false">×</button>
          </div>
          <div class="sidebar-group">
            <button class="sidebar-item" :class="{ active: activeTab === 'resume' }" @click="openTab('resume')">我的简历</button>
            <button class="sidebar-item" :class="{ active: activeTab === 'knowledge' }" @click="openTab('knowledge')">题库资料</button>
            <button class="sidebar-item" :class="{ active: activeTab === 'session' || activeTab === 'interview' }" @click="openTab('session')">我的面试</button>
            <button class="sidebar-item" type="button" @click="openUsageGuide()">使用说明</button>
          </div>
          <div class="progress-card">
            <strong>准备进度</strong>
            <div v-for="item in progressItems" :key="item.label" :class="['progress-item', { done: item.done }]">
              <span>{{ item.done ? '✓' : '·' }}</span>
              {{ item.label }}
            </div>
          </div>
        </aside>

        <section v-if="!isInterviewPage" class="main-stage">
          <div class="stage-hero">
            <div>
              <span class="eyebrow">秒上岸工作台</span>
              <h1>{{ activeTabMeta.title }}</h1>
              <p>{{ activeTabMeta.subtitle }}</p>
            </div>
            <span class="status-pill draft">{{ activeTabMeta.hint }}</span>
          </div>

          <div v-if="activeTab !== 'session'" class="setup-band single">
            <div v-if="activeTab === 'resume'" class="setup-block">
              <div class="setup-heading">
                <strong>简历</strong>
                <span>{{ isResumeLoading ? '同步中' : resume ? '已准备' : '未上传' }}</span>
              </div>
              <p>上传 PDF、DOC、DOCX 简历文件，快答会自然结合你的项目和技能。</p>
              <label class="secondary-button">
                {{ resume?.status === 'uploading' ? '上传中' : '上传简历' }}
                <input type="file" accept=".pdf,.doc,.docx" @change="uploadFile('resume', $event)" />
              </label>
              <div v-if="resume" class="file-row">
                <span>{{ resume.name }}</span>
                <small>{{ resume.status === 'uploading' ? resume.message : `${resume.uploadedAt || '刚刚'} · ${resume.message}` }}</small>
                <button @click="clearFile('resume')">删除</button>
              </div>
            </div>

            <div v-if="activeTab === 'knowledge'" class="setup-block">
              <div class="setup-heading">
                <strong>题库</strong>
                <span>{{ isKnowledgeLoading ? '同步中' : questionBank || knowledgeItems.length ? '已准备' : '可选' }}</span>
              </div>
              <p>上传题库文件会覆盖旧题库。可先下载模板，按格式填写后再上传。</p>
              <div class="button-row">
                <label class="secondary-button">
                  {{ questionBank?.status === 'uploading' ? '上传中' : '上传题库' }}
                  <input type="file" accept=".pdf,.doc,.docx" @change="uploadFile('questionBank', $event)" />
                </label>
                <a
                  class="secondary-button"
                  :href="knowledgeTemplateUrl"
                  :download="knowledgeTemplateName"
                >
                  下载模板
                </a>
                <label
                  v-if="hasQuestionBank"
                  class="polish-setting-toggle"
                  :class="{ disabled: isPolishSettingLoading || isPolishSettingUpdating }"
                  title="开启润色表示匹配到知识库的问题和答案时，答案会被进行润色，不会按照知识库答案原样回答。"
                >
                  <span class="polish-setting-label">开启润色</span>
                  <input
                    type="checkbox"
                    class="polish-setting-input"
                    role="switch"
                    :checked="polishEnabled"
                    :disabled="isPolishSettingLoading || isPolishSettingUpdating"
                    :aria-checked="polishEnabled"
                    @change="onPolishEnabledChange"
                  />
                  <span class="polish-setting-track" aria-hidden="true"></span>
                </label>
              </div>
              <div v-if="questionBank" class="file-row">
                <span>{{ questionBank.name }}</span>
                <small>{{ questionBank.status === 'uploading' ? questionBank.message : `${questionBank.uploadedAt || '刚刚'} · ${questionBank.message}` }}</small>
                <button @click="clearFile('questionBank')">删除</button>
              </div>

              <div class="knowledge-list">
                <div class="knowledge-list-head">
                  <strong>题库条目</strong>
                  <span>{{ knowledgePage.total }} 条</span>
                  <button type="button" :disabled="isKnowledgeLoading" @click="loadKnowledgeItems(0)">刷新</button>
                </div>
                <div v-if="isKnowledgeLoading" class="mini-loading">正在加载题库...</div>
                <div v-else-if="knowledgeItems.length === 0" class="mini-empty">暂无题库条目，上传文件后会显示在这里。</div>
                <article v-for="item in knowledgeItems" v-else :key="item.id" class="knowledge-item">
                  <div>
                    <strong>{{ item.question }}</strong>
                    <small>{{ item.category || '未分类' }}<template v-if="item.tags.length"> · {{ item.tags.join('，') }}</template></small>
                  </div>
                  <p>{{ item.answer }}</p>
                  <button type="button" :disabled="isKnowledgeItemDeleting(item.id)" @click="deleteKnowledgeItem(item)">
                    {{ isKnowledgeItemDeleting(item.id) ? '删除中' : '删除' }}
                  </button>
                </article>
              </div>
            </div>
          </div>

          <section v-if="activeTab === 'session'" class="session-panel">
            <div class="session-list-head">
              <div>
                <strong>面试列表</strong>
                <span>创建记录后进入真正面试页，实时转写会绑定到当前面试。</span>
                <span v-if="isInterviewSessionLimitReached" class="session-limit-hint">{{ interviewSessionLimitMessage }}</span>
              </div>
              <button
                class="primary-button"
                type="button"
                :disabled="isInterviewSessionLimitReached"
                :title="isInterviewSessionLimitReached ? interviewSessionLimitMessage : undefined"
                @click="openCreateInterviewModal"
              >
                新建面试
              </button>
            </div>

            <div v-if="sessionsError" class="inline-error">
              <span>{{ sessionsError }}</span>
              <button type="button" @click="loadInterviewSessions">重试</button>
            </div>

            <div v-if="isSessionsLoading" class="loading-box session-loading">
              <span class="spinner"></span>
              正在加载我的面试...
            </div>

            <div v-else-if="interviewSessions.length === 0" class="empty-card session-empty-card">
              <strong>还没有面试记录</strong>
              <p>点击“新建面试”填写面试名称和岗位信息，保存后就能进入实时面试页。</p>
              <button class="secondary-button" type="button" @click="openCreateInterviewModal">新建第一场面试</button>
            </div>

            <div v-else class="interview-card-grid">
              <article
                v-for="session in interviewSessions"
                :key="session.id"
                :class="['interview-session-card', { deleting: isSessionDeleting(session.id) }]"
                tabindex="0"
                :aria-busy="isSessionDeleting(session.id)"
                @click="enterInterviewSession(session)"
                @keydown.enter.prevent="enterInterviewSession(session)"
              >
                <div class="session-card-heading">
                  <h2>{{ session.title }}</h2>
                  <div class="session-card-menu" @click.stop @keydown.stop>
                    <button
                      class="session-menu-trigger"
                      type="button"
                      aria-label="面试操作"
                      :aria-expanded="openSessionMenuId === session.id"
                      @click="toggleSessionMenu(session.id)"
                    >
                      ...
                    </button>
                    <div v-if="openSessionMenuId === session.id" class="session-menu-popover">
                      <button type="button" @click="enterInterviewSession(session)">
                        查看面试
                      </button>
                      <button
                        class="danger-menu-item"
                        type="button"
                        :disabled="isSessionDeleting(session.id)"
                        @click="deleteInterviewSession(session)"
                      >
                        {{ isSessionDeleting(session.id) ? '删除中...' : '删除面试' }}
                      </button>
                    </div>
                  </div>
                </div>
                <dl>
                  <div>
                    <dt>岗位</dt>
                    <dd>{{ session.jobTitle }}</dd>
                  </div>
                  <div>
                    <dt>语言</dt>
                    <dd>{{ getLanguageLabel(session.language) }}</dd>
                  </div>
                  <div>
                    <dt>最近更新</dt>
                    <dd>{{ formatSessionDate(session.updatedAt) }}</dd>
                  </div>
                </dl>
              </article>
            </div>
          </section>

        </section>

        <section v-else class="interview-room">
          <header class="interview-topbar">
            <button class="room-back" type="button" aria-label="返回我的面试" @click="openTab('session')">‹</button>
            <div class="room-title interview-desktop-only">
              <strong>{{ currentInterviewTitle }}</strong>
              <span>{{ currentInterviewSubtitle ? `${currentInterviewSubtitle} · ${interviewAudioStatus}` : interviewAudioStatus }}</span>
            </div>
            <span
              :class="['listen-live-dot interview-mobile-only', { active: isListening || isSpeechStarting }]"
              aria-hidden="true"
            ></span>
            <div class="room-actions">
              <button class="primary-button listen-button" type="button" :disabled="isSpeechStarting" @click="toggleListening">
                <span class="interview-desktop-only">{{ isSpeechStarting ? '连接中' : isListening ? '暂停识别' : '开始识别' }}</span>
                <span class="interview-mobile-only">{{ mobileListenButtonLabel }}</span>
              </button>
            </div>
          </header>

          <div v-if="isInterviewDetailLoading" class="interview-loading-strip">
            正在同步面试详情...
          </div>

          <div class="interview-notice-grid interview-desktop-only">
            <div class="ai-notice good">{{ interviewModeTip }}</div>
            <div class="ai-notice warn">AI 生成回答，仅供参考，请仔细甄别</div>
          </div>

          <div class="interview-grid">
            <section
              ref="transcriptPanelRef"
              class="transcript-panel interview-desktop-only"
              @scroll.passive="handleTranscriptScroll"
            >
              <div v-if="interviewLines.length === 0 && !speechInterimText" class="transcript-empty">
                <strong>{{ isTranscriptInitialLoading ? '正在加载最近对话' : '暂无面试问题' }}</strong>
                <p>{{ isTranscriptInitialLoading ? '稍等片刻，正在同步最后一页转写内容。' : '点击右上角开始识别，或在底部手动输入面试官问题。' }}</p>
              </div>

              <div v-else class="transcript-list">
                <div v-if="hasPreviousTranscriptPage || isTranscriptLoadingPrevious" class="transcript-history-loader">
                  <button
                    type="button"
                    :disabled="isTranscriptPageLoading"
                    @click="loadPreviousTranscriptPage"
                  >
                    {{ isTranscriptLoadingPrevious ? '正在加载更早对话...' : '加载更早对话' }}
                  </button>
                </div>
                <div v-else-if="loadedTranscriptPages.size > 0" class="transcript-history-end">
                  已显示最早对话
                </div>

                <article
                  v-for="line in interviewLines"
                  :key="line.id"
                  :class="['transcript-line', `speaker-${getLineSpeakerId(line)}`, { active: line.id === selectedLineId, question: isQuestionLike(line.text), partial: line.hasPartial }]"
                  @click="selectLine(line)"
                >
                  <div class="line-head">
                    <span class="speaker-dot" :data-speaker="getLineSpeakerId(line)"></span>
                    <strong>{{ getLineSpeakerLabel(line) }}</strong>
                    <small>{{ line.createdAt }}</small>
                    <span class="line-state">{{ getLineStableStatus(line) }}</span>
                    <button type="button" @click.stop="copyLine(line)">复制</button>
                    <button type="button" :disabled="isQuickAnswerRequesting" @click.stop="quickAnswer('sentence', line)">快答</button>
                  </div>
                  <p>{{ line.text }}</p>
                </article>

                <article v-if="speechInterimText" class="transcript-line pending">
                  <div class="line-head">
                    <span class="speaker-dot" :data-speaker="speechPendingSpeaker?.speakerId || 'pending'"></span>
                    <strong>{{ speechPendingLabel }}</strong>
                    <small>{{ speechPendingSpeaker?.speakerLabel || '等待提交' }}</small>
                  </div>
                  <p>{{ speechInterimText }}</p>
                </article>
              </div>
            </section>

            <section class="answer-pages-panel">
              <div class="answer-page-head">
                <div>
                  <small class="interview-desktop-only">回答页</small>
                  <strong>{{ currentAnswerPage?.question || '助手已准备就绪' }}</strong>
                </div>
                <button class="ghost-button" type="button" :disabled="!currentAnswerPage" @click="copyCurrentAnswer">
                  复制
                </button>
              </div>

              <div v-if="isGenerating && currentAnswerPage && !currentAnswerPage.isStreamingStarted" class="answer-loading">
                <span class="spinner"></span>
                正在生成本页回答...
              </div>

              <div v-else-if="currentAnswerPage" class="answer-page">
                <p v-if="currentAnswerPage.generatedAnswer" class="answer-main">{{ currentAnswerPage.generatedAnswer }}</p>
                <span v-if="currentAnswerPage.basis" class="answer-basis">{{ currentAnswerPage.basis }}</span>
                <details class="answer-support" :open="!isMobileViewport">
                  <summary>要点 / 依据 / 追问</summary>
                  <section>
                    <h2>回答要点</h2>
                    <ul>
                      <li v-for="point in currentAnswerPage.answerPoints" :key="point">{{ point }}</li>
                    </ul>
                  </section>
                  <section v-if="currentAnswerPage.matchedQuestion || currentAnswerPage.matchedAnswer">
                    <h2>题库依据</h2>
                    <p v-if="currentAnswerPage.matchedQuestion">命中问题：{{ currentAnswerPage.matchedQuestion }}<template v-if="currentAnswerPage.similarityScore">（相似度 {{ Math.round(currentAnswerPage.similarityScore * 100) }}%）</template></p>
                    <p v-if="currentAnswerPage.matchedAnswer">{{ currentAnswerPage.matchedAnswer }}</p>
                  </section>
                  <section v-if="currentAnswerPage.matchedResumeSnippets?.length">
                    <h2>简历依据</h2>
                    <ul>
                      <li v-for="snippet in currentAnswerPage.matchedResumeSnippets" :key="`${snippet.sourceId || 'resume'}-${snippet.content}`">
                        {{ snippet.content }}<template v-if="snippet.similarityScore">（{{ Math.round(snippet.similarityScore * 100) }}%）</template>
                      </li>
                    </ul>
                  </section>
                  <section>
                    <h2>可能追问</h2>
                    <ul>
                      <li v-for="tip in currentAnswerPage.followUpTips" :key="tip">{{ tip }}</li>
                    </ul>
                  </section>
                </details>
              </div>

              <div v-else class="empty-answer room-empty-answer">
                <strong>助手已准备就绪</strong>
                <p class="interview-mobile-only">识别到问题后，点击底部「快答」生成回答。AI 生成内容仅供参考。</p>
                <p class="interview-desktop-only">左侧识别到问题后，点击某句话的快答，或使用底部快答按钮生成第一页答案。</p>
              </div>

              <footer class="answer-pager">
                <button type="button" :disabled="activeAnswerIndex <= 0" @click="goAnswerPage(-1)">‹</button>
                <span>{{ answerPages.length ? `${activeAnswerIndex + 1} / ${answerPages.length}` : '0 / 0' }}</span>
                <button type="button" :disabled="activeAnswerIndex >= answerPages.length - 1" @click="goAnswerPage(1)">›</button>
              </footer>
            </section>

            <section class="transcript-strip interview-mobile-only" aria-label="最新转写">
              <div v-if="mobileTranscriptPreviewLines.length === 0 && !speechInterimText" class="transcript-strip-empty">
                开始识别后，最新转写会显示在这里
              </div>
              <div v-else class="transcript-strip-list">
                <article
                  v-for="line in mobileTranscriptPreviewLines"
                  :key="line.id"
                  :class="['transcript-strip-line', { question: isQuestionLike(line.text) }]"
                  @click="selectLine(line)"
                >
                  <span class="speaker-dot" :data-speaker="getLineSpeakerId(line)"></span>
                  <p>{{ line.text }}</p>
                  <button
                    v-if="line.id === mobileTranscriptPreviewLines.at(-1)?.id"
                    type="button"
                    :disabled="isQuickAnswerRequesting"
                    @click.stop="quickAnswer('sentence', line)"
                  >
                    快答
                  </button>
                </article>
                <article v-if="speechInterimText" class="transcript-strip-line pending">
                  <span class="speaker-dot" data-speaker="pending"></span>
                  <p>{{ speechInterimText }}</p>
                </article>
              </div>
            </section>
          </div>

          <footer :class="['interview-bottom-bar', { 'interview-bottom-bar--expanded': isMobileManualInputOpen }]">
            <div class="interview-bottom-desktop interview-desktop-only">
              <div class="manual-question-box">
                <textarea
                  v-model="chatDraft"
                  rows="2"
                  placeholder="粘贴或输入面试官的问题，回车加入识别记录"
                  @keydown.enter.exact.prevent="appendManualInterviewText"
                />
              </div>
              <div class="bottom-actions">
                <button
                  :class="['shortcut-button', { pulse: shortcutPulse }]"
                  type="button"
                  :disabled="isQuickAnswerRequesting"
                  @click="quickAnswer('button')"
                >
                  {{ quickAnswerLabel }}
                </button>
              </div>
            </div>
            <div class="interview-bottom-mobile interview-mobile-only">
              <div v-if="isMobileManualInputOpen" class="manual-question-box">
                <textarea
                  v-model="chatDraft"
                  rows="1"
                  placeholder="输入面试官问题，回车加入识别记录"
                  @keydown.enter.exact.prevent="appendManualInterviewText"
                />
              </div>
              <div class="bottom-actions mobile-bottom-actions">
                <button
                  :class="['shortcut-button', { pulse: shortcutPulse }]"
                  type="button"
                  :disabled="isQuickAnswerRequesting"
                  @click="quickAnswer('button')"
                >
                  {{ quickAnswerLabel }}
                </button>
                <button
                  v-if="!isMobileManualInputOpen"
                  class="ghost-button mobile-input-toggle"
                  type="button"
                  @click="isMobileManualInputOpen = true"
                >
                  输入
                </button>
                <button
                  v-else
                  class="ghost-button mobile-input-toggle"
                  type="button"
                  @click="isMobileManualInputOpen = false"
                >
                  收起
                </button>
              </div>
            </div>
          </footer>
        </section>
      </div>

      <div v-if="showCreateInterviewModal" class="interview-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-interview-title">
        <form class="interview-modal create-interview-modal" @submit.prevent="createSession">
          <button class="modal-close" type="button" aria-label="关闭" @click="closeCreateInterviewModal">×</button>
          <h2 id="create-interview-title">新建面试</h2>
          <p>保存后会生成一条面试记录，进入面试页时实时听写会绑定到这场面试。</p>

          <div class="create-interview-form">
            <label>
              面试名称
              <input v-model.trim="sessionForm.title" type="text" maxlength="200" placeholder="例如：后端开发一面模拟" />
            </label>
            <label>
              面试岗位
              <input v-model.trim="sessionForm.role" type="text" maxlength="200" placeholder="例如：Java工程师" />
            </label>
            <label class="full-field">
              岗位说明
              <textarea v-model.trim="sessionForm.jobDescription" rows="4" placeholder="例如：负责 Spring Boot 后端服务开发" />
            </label>
            <div class="language-preview">
              <strong>语言</strong>
              <span>中文</span>
            </div>
          </div>

          <p v-if="createInterviewError" class="form-error">{{ createInterviewError }}</p>

          <div class="modal-actions">
            <button class="ghost-button" type="button" @click="closeCreateInterviewModal">取消</button>
            <button class="primary-button" type="submit" :disabled="isCreatingInterview">
              {{ isCreatingInterview ? '保存中' : '保存' }}
            </button>
          </div>
        </form>
      </div>
    </section>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </main>
</template>
