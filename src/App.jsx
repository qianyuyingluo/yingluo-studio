import { useEffect, useMemo, useRef, useState } from "react";
import ChatPanel from "./components/ChatPanel";
import HistoryDrawer from "./components/HistoryDrawer";
import SettingsDrawer from "./components/SettingsDrawer";
import { extractFileText } from "./documentParsers";

const CONFIG_STORAGE_KEY = "yingluo.studio.config.v4";
const CONVERSATION_STORAGE_KEY = "yingluo.studio.conversations.v2";
const LOG_STORAGE_KEY = "yingluo.studio.logs.v2";

const DEFAULT_CONFIG = {
  apiUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  systemPrompt:
    "You are Yingluo Studio's multimodal AI assistant. Respond clearly and professionally, and prefer LaTeX when mathematical expressions are needed.",
  maxTokens: 1200,
  contextLength: 24000,
  temperature: 0.7,
  enableVision: true,
  uiTheme: "blue"
};

function uid() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatBytes(size) {
  if (!size) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
  return `${(size / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function normalizeApiUrl(value) {
  const input = String(value || "").trim();

  if (!input) return "";

  const trimmed = input.replace(/\/+$/, "");
  const lower = trimmed.toLowerCase();

  if (lower.endsWith("/chat/completions")) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);

    if (lower.endsWith("/v1")) {
      return `${trimmed}/chat/completions`;
    }

    if (!url.pathname || url.pathname === "/") {
      return `${trimmed}/v1/chat/completions`;
    }

    return `${trimmed}/chat/completions`;
  } catch {
    return trimmed;
  }
}

function cleanErrorMessage(error) {
  const raw = String(error?.message || error || "");
  const invokeMatch = raw.match(/Error invoking remote method '[^']+': Error: (.*)$/);
  return invokeMatch ? invokeMatch[1] : raw;
}

function normalizeAssistantText(content) {
  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") return item;
        if (item?.type === "text") return item.text || "";
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }

  return "";
}

function extractAssistantMessage(data) {
  return (
    normalizeAssistantText(data?.choices?.[0]?.message?.content) ||
    data?.choices?.[0]?.text ||
    data?.output_text ||
    data?.response?.output_text ||
    ""
  );
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function createWelcomeMessage() {
  return {
    id: uid(),
    role: "assistant",
    displayName: "Yingluo Studio",
    createdAt: new Date().toISOString(),
    content:
      "Welcome to Yingluo Studio. You can upload text, images, and common office documents here. Formulas are rendered with KaTeX, for example: $E=mc^2$."
  };
}

function createConversation() {
  const now = new Date().toISOString();
  return {
    id: uid(),
    title: "New chat",
    createdAt: now,
    updatedAt: now,
    messages: [createWelcomeMessage()]
  };
}

function sanitizeConversations(conversations) {
  return conversations.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) => ({
      id: message.id,
      role: message.role,
      displayName: message.displayName,
      content: message.content,
      createdAt: message.createdAt,
      attachments: (message.attachments || []).map((attachment) => ({
        id: attachment.id,
        kind: attachment.kind,
        name: attachment.name,
        size: attachment.size,
        mode: attachment.mode,
        summary: attachment.summary,
        previewText: attachment.previewText
      }))
    }))
  }));
}

function loadConversations() {
  const saved = window.localStorage.getItem(CONVERSATION_STORAGE_KEY);

  if (!saved) {
    return [createConversation()];
  }

  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createConversation()];
    }

    return parsed.map((conversation) => ({
      ...conversation,
      messages:
        conversation.messages?.length > 0
          ? conversation.messages
          : [createWelcomeMessage()]
    }));
  } catch {
    return [createConversation()];
  }
}

function loadConfig() {
  const saved = window.localStorage.getItem(CONFIG_STORAGE_KEY);

  if (!saved) return DEFAULT_CONFIG;

  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadLogs() {
  const saved = window.localStorage.getItem(LOG_STORAGE_KEY);
  if (!saved) return ["[System] Yingluo Studio is ready."];

  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : ["[System] Yingluo Studio is ready."];
  } catch {
    return ["[System] Yingluo Studio is ready."];
  }
}

function buildPreviewText(text, maxLines = 3) {
  const lines = String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .slice(0, maxLines);

  if (lines.length === 0) {
    return "No preview text was extracted.";
  }

  return lines.join("\n");
}

function createAttachmentSummary(images, documents, enableVision) {
  return [
    ...images.map((image) => ({
      id: image.id,
      kind: "image",
      name: image.name,
      size: image.size,
      mode: enableVision ? "Vision input" : "Filename only",
      dataUrl: image.dataUrl
    })),
    ...documents.map((document) => ({
      id: document.id,
      kind: "document",
      name: document.name,
      size: document.size,
      summary: document.summary,
      previewText: document.previewText
    }))
  ];
}

function buildDisplayText(text, images, documents, enableVision) {
  const sections = [];

  if (text.trim()) sections.push(text.trim());

  if (images.length > 0) {
    sections.push(
      `Image attachments: ${images.map((item) => item.name).join(", ")} (${enableVision ? "sent as vision input" : "vision disabled, sending image references only"})`
    );
  }

  if (documents.length > 0) {
    sections.push(
      `Document attachments: ${documents.map((item) => item.name).join(", ")} (converted to text)`
    );
  }

  return sections.join("\n\n");
}

function buildUserApiContent(text, images, documents, enableVision) {
  const sections = [];

  if (text.trim()) sections.push(text.trim());

  if (documents.length > 0) {
    sections.push(
      documents
        .map((document) => `File: ${document.name}\n${document.extractedText}`)
        .join("\n\n")
    );
  }

  if (!enableVision && images.length > 0) {
    sections.push(`The user also uploaded images: ${images.map((item) => item.name).join(", ")}.`);
  }

  const textBlock = sections.join("\n\n").trim() || "Please reply using the attachment context.";

  if (!enableVision || images.length === 0) {
    return textBlock;
  }

  return [
    { type: "text", text: textBlock },
    ...images.map((image) => ({
      type: "image_url",
      image_url: { url: image.dataUrl }
    }))
  ];
}

function deriveConversationTitle(messages) {
  const firstUserMessage = messages.find((message) => message.role === "user");

  if (!firstUserMessage?.content) {
    return "New chat";
  }

  const text = String(firstUserMessage.content)
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  return text ? text.slice(0, 22) : "New chat";
}

function trimMessagesForContext(messages, contextLength) {
  const limit = Math.max(Number(contextLength) || DEFAULT_CONFIG.contextLength, 1200);
  const picked = [];
  let total = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const size = JSON.stringify(message.apiContent ?? message.content ?? "").length;

    if (picked.length > 0 && total + size > limit) {
      break;
    }

    picked.unshift(message);
    total += size;
  }

  return picked;
}

async function requestChatCompletion(apiUrl, apiKey, requestBody) {
  const resolvedApiUrl = normalizeApiUrl(apiUrl);

  if (window.yingluoStudio?.chatCompletion) {
    return window.yingluoStudio.chatCompletion({
      apiUrl: resolvedApiUrl,
      apiKey,
      requestBody
    });
  }

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  try {
    const response = await fetch(resolvedApiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody)
    });

    const text = await response.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new Error(
        data?.error?.message ||
          text ||
          `Request failed, HTTP ${response.status}. Current endpoint: ${resolvedApiUrl}`
      );
    }

    return data;
  } catch (error) {
    if (String(error?.message || "").includes("Failed to fetch")) {
      throw new Error(
        "Request could not be sent. Please launch the desktop app with npm start first, or make sure the target API allows CORS."
      );
    }

    throw error;
  }
}

function normalizeImportedConfig(data) {
  const source = data?.config || data?.single || data || {};

  return {
    ...DEFAULT_CONFIG,
    apiUrl: source.apiUrl || source.apiBaseUrl || DEFAULT_CONFIG.apiUrl,
    apiKey: source.apiKey || source.key || "",
    model: source.model || source.apiModel || DEFAULT_CONFIG.model,
    systemPrompt:
      source.systemPrompt || source.customPrompt || source.prompt || DEFAULT_CONFIG.systemPrompt,
    maxTokens: Number(source.maxTokens || source.max_tokens || DEFAULT_CONFIG.maxTokens),
    contextLength: Number(
      source.contextLength || source.context_length || DEFAULT_CONFIG.contextLength
    ),
    temperature: Number(source.temperature ?? DEFAULT_CONFIG.temperature),
    enableVision:
      typeof source.enableVision === "boolean"
        ? source.enableVision
        : typeof source.visionEnabled === "boolean"
          ? source.visionEnabled
          : DEFAULT_CONFIG.enableVision,
    uiTheme: source.uiTheme || source.theme || DEFAULT_CONFIG.uiTheme
  };
}

export default function App() {
  const [config, setConfig] = useState(loadConfig);
  const [conversations, setConversations] = useState(loadConversations);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [draft, setDraft] = useState("");
  const [pendingImages, setPendingImages] = useState([]);
  const [pendingDocuments, setPendingDocuments] = useState([]);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [logs, setLogs] = useState(loadLogs);
  const imageInputRef = useRef(null);
  const documentInputRef = useRef(null);
  const importConfigInputRef = useRef(null);
  const pendingImagesRef = useRef([]);

  const activeConversation =
    conversations.find((conversation) => conversation.id === activeConversationId) ||
    conversations[0];

  const logOutput = useMemo(() => logs.join("\n"), [logs]);

  useEffect(() => {
    if (
      (!activeConversationId ||
        !conversations.some((item) => item.id === activeConversationId)) &&
      conversations[0]
    ) {
      setActiveConversationId(conversations[0].id);
    }
  }, [activeConversationId, conversations]);

  useEffect(() => {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    window.localStorage.setItem(
      CONVERSATION_STORAGE_KEY,
      JSON.stringify(sanitizeConversations(conversations))
    );
  }, [conversations]);

  useEffect(() => {
    window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(logs.slice(-120)));
  }, [logs]);

  useEffect(() => {
    document.body.dataset.theme = config.uiTheme;
    document.body.classList.toggle("settings-drawer-open", settingsOpen);
    document.body.classList.toggle("chat-composer-collapsed", !composerOpen);
  }, [composerOpen, config.uiTheme, settingsOpen]);

  useEffect(() => {
    pendingImagesRef.current = pendingImages;
  }, [pendingImages]);

  useEffect(
    () => () => {
      pendingImagesRef.current.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    },
    []
  );

  function pushLog(message) {
    const stamp = new Date().toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    setLogs((current) => [...current.slice(-119), `[${stamp}] ${message}`]);
  }

  function updateConfig(field, value) {
    setConfig((current) => ({ ...current, [field]: value }));
  }

  function clearPendingImages() {
    pendingImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    setPendingImages([]);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  function removePendingImage(imageId) {
    setPendingImages((current) => {
      const target = current.find((item) => item.id === imageId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }

      return current.filter((item) => item.id !== imageId);
    });
  }

  function clearPendingDocuments() {
    setPendingDocuments([]);
    if (documentInputRef.current) documentInputRef.current.value = "";
  }

  function removePendingDocument(documentId) {
    setPendingDocuments((current) => current.filter((item) => item.id !== documentId));
  }

  function replaceActiveConversation(messages) {
    const updatedAt = new Date().toISOString();
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === activeConversationId
          ? {
              ...conversation,
              messages,
              updatedAt,
              title: deriveConversationTitle(messages)
            }
          : conversation
      )
    );
  }

  async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    pushLog(`Started processing ${files.length} image(s).`);

    const results = await Promise.allSettled(
      files.map(async (file) => ({
        id: uid(),
        name: file.name,
        size: file.size,
        previewUrl: URL.createObjectURL(file),
        dataUrl: await fileToDataUrl(file)
      }))
    );

    const succeeded = [];

    results.forEach((result) => {
      if (result.status === "fulfilled") {
        succeeded.push(result.value);
      } else {
        pushLog(`Failed to read image: ${cleanErrorMessage(result.reason)}`);
      }
    });

    if (succeeded.length > 0) {
      setPendingImages((current) => [...current, ...succeeded]);
      pushLog(
        `Images added to the pending area: ${succeeded.map((item) => item.name).join(", ")}`
      );
    }

    event.target.value = "";
  }

  async function handleDocumentUpload(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    setError("");
    pushLog(`Started parsing ${files.length} document(s).`);

    const placeholders = files.map((file) => ({
      id: uid(),
      name: file.name,
      size: file.size,
      status: "processing",
      summary: "Parsing document content...",
      previewText: "Parsing document content, please wait..."
    }));

    setPendingDocuments((current) => [...current, ...placeholders]);

    const results = await Promise.allSettled(
      files.map(async (file, index) => {
        const extractedText = await extractFileText(file);
        return {
          id: placeholders[index].id,
          extractedText,
          status: "ready",
          summary: extractedText.slice(0, 180) || "Document parsed successfully.",
          previewText: buildPreviewText(extractedText)
        };
      })
    );

    results.forEach((result) => {
      if (result.status === "rejected") {
        pushLog(`Document parsing failed: ${cleanErrorMessage(result.reason)}`);
      }
    });

    setPendingDocuments((current) =>
      current.map((item) => {
        const matchedIndex = placeholders.findIndex((placeholder) => placeholder.id === item.id);

        if (matchedIndex === -1) {
          return item;
        }

        const result = results[matchedIndex];

        if (result.status === "fulfilled") {
          return {
            ...item,
            ...result.value
          };
        }

        const nextError = cleanErrorMessage(result.reason);
        return {
          ...item,
          status: "error",
          summary: `Parsing failed: ${nextError}`,
          previewText: `Parsing failed: ${nextError}`
        };
      })
    );

    const succeededNames = results
      .filter((result) => result.status === "fulfilled")
      .map((result) => result.value.id)
      .map((id) => placeholders.find((item) => item.id === id)?.name)
      .filter(Boolean);

    if (succeededNames.length > 0) {
      pushLog(`Documents converted to text: ${succeededNames.join(", ")}`);
    }

    event.target.value = "";
  }

  function handleNewConversation() {
    const conversation = createConversation();
    setConversations((current) => [conversation, ...current]);
    setActiveConversationId(conversation.id);
    setHistoryOpen(false);
    setError("");
  }

  function handleRenameConversation() {
    const nextTitle = window.prompt(
      "Enter a new conversation title",
      activeConversation?.title || "New chat"
    );
    if (!nextTitle?.trim()) return;

    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === activeConversationId
          ? { ...conversation, title: nextTitle.trim(), updatedAt: new Date().toISOString() }
          : conversation
      )
    );
  }

  function handleDeleteConversation() {
    if (!activeConversation) return;
    if (!window.confirm(`Delete "${activeConversation.title}"?`)) return;

    const remaining = conversations.filter(
      (conversation) => conversation.id !== activeConversationId
    );

    if (remaining.length === 0) {
      const nextConversation = createConversation();
      setConversations([nextConversation]);
      setActiveConversationId(nextConversation.id);
      return;
    }

    setConversations(remaining);
    setActiveConversationId(remaining[0].id);
  }

  function handleClearConversation() {
    if (!activeConversation) return;
    replaceActiveConversation([createWelcomeMessage()]);
  }

  async function handleSendMessage() {
    const readyDocuments = pendingDocuments.filter((item) => item.extractedText);
    const processingDocuments = pendingDocuments.filter((item) => item.status === "processing");

    if (processingDocuments.length > 0) {
      setError(
        `${processingDocuments.length} document(s) are still being parsed. Please wait before sending.`
      );
      return;
    }

    if (loading || (!draft.trim() && pendingImages.length === 0 && readyDocuments.length === 0)) {
      return;
    }

    const userMessage = {
      id: uid(),
      role: "user",
      displayName: "You",
      createdAt: new Date().toISOString(),
      content: buildDisplayText(draft, pendingImages, readyDocuments, config.enableVision),
      apiContent: buildUserApiContent(draft, pendingImages, readyDocuments, config.enableVision),
      attachments: createAttachmentSummary(pendingImages, readyDocuments, config.enableVision)
    };

    const nextMessages = [...activeConversation.messages, userMessage];
    replaceActiveConversation(nextMessages);
    setDraft("");
    clearPendingImages();
    clearPendingDocuments();
    setError("");
    setLoading(true);
    pushLog(`Sending request to ${normalizeApiUrl(config.apiUrl)}. Model: ${config.model}`);

    try {
      const requestBody = {
        model: config.model,
        messages: [
          ...(config.systemPrompt
            ? [{ role: "system", content: config.systemPrompt }]
            : []),
          ...trimMessagesForContext(nextMessages, config.contextLength).map((message) => ({
            role: message.role,
            content: message.apiContent ?? message.content
          }))
        ],
        max_tokens: Number(config.maxTokens),
        temperature: Number(config.temperature)
      };

      const data = await requestChatCompletion(config.apiUrl, config.apiKey, requestBody);
      const assistantMessage = {
        id: uid(),
        role: "assistant",
        displayName: config.model || "AI",
        createdAt: new Date().toISOString(),
        content: extractAssistantMessage(data) || "The model did not return any text."
      };

      replaceActiveConversation([...nextMessages, assistantMessage]);
      pushLog("Model reply received successfully.");
    } catch (requestError) {
      const nextError = cleanErrorMessage(requestError);
      setError(nextError);
      pushLog(`Request failed: ${nextError}`);
    } finally {
      setLoading(false);
    }
  }

  async function handleImportConfig(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      setConfig(normalizeImportedConfig(data));
      pushLog(`Imported config: ${file.name}`);
    } catch (importError) {
      setError(`Failed to import config: ${cleanErrorMessage(importError)}`);
    } finally {
      event.target.value = "";
    }
  }

  const statusLabel = loading ? "Requesting" : error ? "Request failed" : "Ready";

  return (
    <div className="shell">
      <input
        ref={importConfigInputRef}
        className="hidden"
        type="file"
        accept=".json,application/json"
        onChange={handleImportConfig}
      />

      <SettingsDrawer
        open={settingsOpen}
        config={config}
        logs={logOutput}
        onClose={() => setSettingsOpen(false)}
        onConfigChange={updateConfig}
        onExportConfig={() => downloadJson("yingluo-studio-config.json", config)}
        onImportConfig={() => importConfigInputRef.current?.click()}
        onClearLogs={() => setLogs(["[System] Logs cleared."])}
      />

      <ChatPanel
        overlayOpen={overlayOpen}
        assistantName={config.model || "AI"}
        conversation={activeConversation}
        draft={draft}
        error={error}
        loading={loading}
        pendingImages={pendingImages}
        pendingDocuments={pendingDocuments}
        imageInputRef={imageInputRef}
        documentInputRef={documentInputRef}
        config={config}
        statusLabel={statusLabel}
        formatBytes={formatBytes}
        onDraftChange={setDraft}
        onSend={handleSendMessage}
        onToggleOverlay={() => setOverlayOpen((current) => !current)}
        onToggleComposer={() => setComposerOpen((current) => !current)}
        onToggleSettings={() => {
          setOverlayOpen(true);
          setSettingsOpen((current) => !current);
        }}
        onToggleHistory={() => setHistoryOpen(true)}
        onNewConversation={handleNewConversation}
        onClearConversation={handleClearConversation}
        onUploadImages={handleImageUpload}
        onUploadDocuments={handleDocumentUpload}
        onClearImages={clearPendingImages}
        onClearDocuments={clearPendingDocuments}
        onRemoveImage={removePendingImage}
        onRemoveDocument={removePendingDocument}
      />

      <HistoryDrawer
        open={historyOpen}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onClose={() => setHistoryOpen(false)}
        onSelect={(conversationId) => {
          setActiveConversationId(conversationId);
          setHistoryOpen(false);
        }}
        onNewConversation={handleNewConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
      />
    </div>
  );
}
