/** VinaX AI — the shapes the page shares with /api/ai/* (README.md (VinaX AI)). */

export interface ModelLabel {
  id: string;
  name: string;
  provider: string;
}

export interface PickerModel extends ModelLabel {
  group: 'fast' | 'balanced' | 'smart' | 'vision' | 'code' | 'more' | 'cloudflare' | 'claude' | 'apinex';
  description: string;
  flags: { vision: boolean; web: boolean; thinking: boolean; code: boolean; pdf?: boolean; tools?: boolean };
  available: boolean;
  /** 'locked': Claude, which this account may not use (the Worker's claudeAccess.ts). */
  reason?: 'not_configured' | 'busy' | 'locked';
  locked?: boolean;
  /** Thinking levels with a real provider switch on this model (always includes 'standard'). */
  thinkingLevels?: ThinkingLevel[];
  /** Capability filters in the picker. */
  kinds?: ModelKind[];
  /** About how much the model holds and writes (tokens). */
  contextTokens?: number;
  outputTokens?: number;
  /** One of Auto's first choices. */
  recommended?: boolean;
}

export type ThinkingLevel = 'fast' | 'standard' | 'extended' | 'max';
/** The composer's Thinking choice: Auto judges each message. */
export type ThinkingChoice = 'auto' | ThinkingLevel;
export const THINKING_CHOICES: readonly ThinkingChoice[] = ['auto', 'fast', 'standard', 'extended', 'max'];
export type ModelKind = 'fast' | 'reasoning' | 'code' | 'vision' | 'long';

/** How a reply was routed and how hard its model was asked to think (the stream's meta). */
export interface ReplyRoute {
  thinking?: { choice: ThinkingChoice; level: ThinkingLevel; used: ThinkingLevel };
  /** Auto only: the kind of message it judged this to be. */
  route?: { task: string; complexity: 'simple' | 'normal' | 'hard' };
  /** The reply was a Research run (several searches, a cited report). */
  research?: boolean;
  /** The connectors the reply could call. */
  connectors?: string[];
}

export interface ModelsResponse {
  enabled: boolean;
  configured: boolean;
  /** Web search is offered (the owner allows it and something can search). */
  search?: boolean;
  /** Research is offered: several planned searches, then a cited report (the owner allows it, with a daily allowance per person). */
  research?: boolean;
  groups: string[];
  models: PickerModel[];
  /** Voice features that have a provider key, and the voices to offer (phase 6). */
  voice?: VoiceInfo;
  /** The thinking levels Auto can give with the models in its ladders. */
  autoThinking?: ThinkingLevel[];
  /** The owner's file limits (counts, MB and pages). */
  limits?: Partial<Record<'imagesPerMessage' | 'filesPerMessage' | 'filesPerChat' | 'pdfMB' | 'pdfPages' | 'textMB', number>>;
  /** Create image (POST /api/ai/images): the owner's switch, the pictures a person may make a day, the longest prompt. */
  images?: ImagesInfo;
  /** Connectors (the + menu): the owner's switch, whether listeners may add their own, and the built-in ones. */
  connectors?: ConnectorsInfo;
}

export interface BuiltinConnector {
  id: string;
  name: string;
  description: string;
  tools: string[];
}

export interface ConnectorsInfo {
  enabled: boolean;
  custom: boolean;
  builtin: BuiltinConnector[];
}

/** One of the listener's own connectors (GET /api/ai/connectors): a remote MCP server. */
export interface Connector {
  id: string;
  name: string;
  url: string;
  hasAuth: boolean;
  authKind: 'bearer' | 'header' | null;
  enabled: boolean;
  tools: Array<{ name: string; description: string }>;
  toolsAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A connector tool call a reply made (the `tool` event, kept with the message). */
export interface ToolCall {
  id: string;
  connector: string;
  connectorName: string;
  name: string;
  input: string;
  output: string;
  status: 'calling' | 'done' | 'error';
  ms: number;
}

/** Something a tool asks the page to do (the `action` event): play, pause or skip music. */
export interface ToolAction {
  kind: 'music';
  name: string;
  args: Record<string, unknown>;
}

export interface ImagesInfo {
  enabled: boolean;
  perDay: number;
  maxPrompt: number;
}

export interface VoiceInfo {
  dictation: boolean;
  readAloud: boolean;
  live: boolean;
  /** Read aloud voices (Groq Orpheus). */
  voices: string[];
  /** Live voices (Gemini), also used when Gemini reads aloud. */
  liveVoices: string[];
  /** Live voice may search the web (the owner allows web search). */
  liveSearch?: boolean;
  /** Live models the listener may pick (Auto tries them in this order). */
  liveModels?: Array<{ id: string; name: string; note?: string }>;
  /** Languages Live voice can be held to. */
  liveLanguages?: Array<{ code: string; name: string; native: string }>;
}

export type StopReason = 'end' | 'length' | 'aborted' | 'error';

export interface Source {
  n: number;
  url: string;
  title: string;
  site: string;
  snippet?: string;
}

/** The web sources of a reply; `research`: from several searches (Research). */
export interface SourcesInfo {
  items: Source[];
  via: 'grounding' | 'search' | 'research';
  queries?: string[];
  /** Google's search-suggestions HTML (grounding); shown in a sandboxed frame, as Google's terms require. */
  entryPointHtml?: string;
}

/** Where [n] markers go in a grounded reply (UTF-16 index in its text). */
export interface Marker {
  at: number;
  ns: number[];
}

/** A real step the Worker takes before the model answers (not a guess at the model's thinking). */
export interface ReplyProgress { step: 'reading'; count: number; names: string[] }

export type SearchStatus =
  | { step: 'searching'; query: string }
  | { step: 'searched'; count: number; sites: string[] }
  /** Research: the searches are being planned; then run (`done` of `queries.length` answered so far). */
  | { step: 'planning' }
  | { step: 'researching'; queries: string[]; done: number }
  /** Today's Research allowance is used up: this reply searches once instead. */
  | { step: 'research_limit' }
  /** A line from the Worker about this reply (e.g. thinking took the whole reply, so it is asked again at Fast). */
  | { step: 'note'; message: string };

export interface ReplyError {
  code: string;
  message: string;
  retryable: boolean;
  alternatives?: ModelLabel[];
}

/** A file in a message (as sent, or as saved in its content). */
export interface FileRef {
  id: string;
  name: string;
  kind: 'image' | 'pdf' | 'text';
  mime: string;
  size: number;
  pages?: number;
  /** This device's own copy of an image just sent (an object URL). */
  preview?: string;
}

export interface ChatMessage {
  id: string;
  parentId: string | null;
  role: 'user' | 'assistant';
  text: string;
  files?: FileRef[];
  thinking: string;
  /** How long the model reasoned, once its answer began (ms). */
  thinkingMs: number | null;
  model: ModelLabel | null;
  /** This session only: the thinking level and Auto's routing for this reply. */
  routing?: ReplyRoute;
  stopReason: StopReason | null;
  error: ReplyError | null;
  sources?: SourcesInfo | null;
  /** While the reply is written: what the web search is doing. */
  status?: SearchStatus | null;
  /** While the reply is written: the files it is reading. */
  progress?: ReplyProgress | null;
  /** The connector tool calls this reply made, in order. */
  tools?: ToolCall[] | null;
  createdAt: string;
  /** Only on this device so far (not yet confirmed by the server). */
  local?: boolean;
  /** While Create image is making this reply's picture. */
  imaging?: boolean;
  /** The listener's thumbs on this reply (POST /api/ai/feedback). */
  feedback?: MessageFeedback | null;
}

/** Thumbs up or down on a reply; a thumbs down may say why. */
export type FeedbackReason = 'wrong' | 'not_helpful' | 'too_slow' | 'other';
export interface MessageFeedback {
  rating: 'up' | 'down';
  reason?: FeedbackReason;
  note?: string;
}

/** One message as GET /api/ai/conversations/:id sends it. */
export interface ServerMessage {
  id: string;
  parentId: string | null;
  role: 'user' | 'assistant';
  content: Array<{ type: string; text?: string; id?: string; name?: string; kind?: FileRef['kind']; mime?: string; size?: number; pages?: number }>;
  thinking: string | null;
  thinkingMs: number | null;
  model: ModelLabel | null;
  stopReason: StopReason | null;
  sources?: SourcesInfo | null;
  tools?: ToolCall[] | null;
  createdAt: string;
  /** The listener's own rating of this reply, when they gave one. */
  feedback?: MessageFeedback;
}

/** One row of the conversation list. */
export interface ConversationSummary {
  id: string;
  title: string | null;
  starred: boolean;
  activeLeafId: string | null;
  /** The project the chat is in, or null. */
  projectId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServerConversation {
  id: string;
  title: string | null;
  starred: boolean;
  activeLeafId: string | null;
  projectId?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Never reads or adds to memory. */
  incognito?: boolean;
}

/** One note in VinaX AI's memory (GET /api/ai/memories). */
export interface MemoryItem {
  id: string;
  text: string;
  /** 'chat': learned from a chat; 'user': added in settings. */
  origin: 'chat' | 'user';
  createdAt: string;
}

export interface MemoryPrefs {
  use: boolean;
  learn: boolean;
  /** Reference past chats (off by default): a message about an earlier chat gets snippets of it. */
  referenceChats: boolean;
}

export interface MemoryState {
  /** False while the owner has memory off (notes can still be seen and deleted). */
  enabled: boolean;
  prefs: MemoryPrefs;
  items: MemoryItem[];
  max: number;
}

/** The named events of the chat stream. */
export type StreamEvent =
  /** `wire`: how the provider's own lines in the stream are written (wire.ts). */
  | { event: 'meta'; data: { conversationId: string; userMessageId: string; assistantMessageId: string; model: ModelLabel; continued?: boolean; wire?: string; research?: boolean; connectors?: string[] } & ReplyRoute }
  | { event: 'title'; data: { title: string } }
  | { event: 'thinking'; data: { delta: string } }
  | { event: 'text'; data: { delta: string } }
  | { event: 'status'; data: SearchStatus }
  | { event: 'progress'; data: ReplyProgress }
  | { event: 'note'; data: { message: string } }
  | { event: 'sources'; data: SourcesInfo & { markers?: Marker[] } }
  /** A connector tool call: `calling` first, then `done` or `error` with its answer. */
  | { event: 'tool'; data: ToolCall }
  /** A tool asks the page to do something (play music…). */
  | { event: 'action'; data: ToolAction }
  | { event: 'error'; data: ReplyError }
  /** `saved` false: the Worker did not save the reply, so the page keeps what it saw (POST /api/ai/keep). */
  | { event: 'done'; data: { stopReason: StopReason; usage?: { input: number; output: number }; saved?: boolean } };

// ---------- shared chats ----------

/** One of the listener's shared links (GET /api/ai/shares). */
export interface ShareSummary {
  id: string;
  conversationId: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

/** One turn of a shared chat: its text (artifacts inside), files by name only. */
export interface SharedMessage {
  role: 'user' | 'assistant';
  text: string;
  files?: Array<{ name: string; kind: FileRef['kind'] }>;
  sources?: SourcesInfo;
  createdAt: string;
}

/** A shared chat as anyone with the link reads it (GET /api/ai/shares/:id). */
export interface SharedChat {
  id: string;
  title: string;
  messages: SharedMessage[];
  createdAt: string;
  updatedAt: string;
}

/** One card of the artifacts gallery: an artifact's newest version in one chat (no content). */
export interface GalleryItem {
  conversationId: string;
  conversationTitle: string | null;
  artifactId: string;
  messageId: string;
  /** With `v=2` (this page) csv and slides come as themselves; older pages get them as code. */
  kind: 'code' | 'html' | 'svg' | 'mermaid' | 'markdown' | 'react' | 'csv' | 'slides';
  title: string;
  language: string | null;
  incomplete: boolean;
  versions: number;
  createdAt: string;
}

/** One artifact of the gallery with every version in its chat, oldest first. */
export interface GalleryArtifact {
  conversationId: string;
  conversationTitle: string | null;
  artifactId: string;
  versions: Array<{ messageId: string; createdAt: string; type: GalleryItem['kind']; title: string; language: string | null; content: string; incomplete: boolean }>;
}

// ---------- projects ----------

/** One of the listener's projects (GET /api/ai/projects). */
export interface Project {
  id: string;
  name: string;
  description: string | null;
  /** What every chat in the project follows. */
  instructions: string | null;
  starred: boolean;
  chatCount?: number;
  fileCount?: number;
  createdAt: string;
  updatedAt: string;
}

/** A file in a project's knowledge (never its text). */
export interface KnowledgeFile {
  id: string;
  name: string;
  mime: string;
  kind: FileRef['kind'];
  size: number;
  pages?: number;
  /** Characters of text it adds to the project. */
  chars: number;
  createdAt: string;
}

/** GET /api/ai/projects/:id */
export interface ProjectDetail {
  project: Project;
  files: KnowledgeFile[];
  chats: ConversationSummary[];
  limits: { files: number; chars: number; usedChars: number };
}
