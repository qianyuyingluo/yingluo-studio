import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

function formatMessageTime(value) {
  try {
    return new Date(value).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  } catch {
    return "";
  }
}

function ImageAttachmentCard({ attachment }) {
  return (
    <div className="attachment-visual-card">
      <div className="attachment-visual-title">{attachment.name}</div>
      <div className="attachment-visual-subtitle">Image attachment, {attachment.mode}</div>
      {attachment.dataUrl ? (
        <img className="attachment-visual-image" src={attachment.dataUrl} alt={attachment.name} />
      ) : (
        <div className="attachment-visual-placeholder">
          Image preview is unavailable outside the current session
        </div>
      )}
    </div>
  );
}

function DocumentAttachmentCard({ attachment }) {
  return (
    <div className="attachment-visual-card">
      <div className="attachment-visual-title">{attachment.name}</div>
      <div className="attachment-visual-subtitle">Document preview, first lines only</div>
      <pre className="attachment-visual-pre">{attachment.previewText || attachment.summary}</pre>
    </div>
  );
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
}

function MarkdownCode({ inline, className, children, ...props }) {
  const [copied, setCopied] = useState(false);
  const codeText = String(children).replace(/\n$/, "");

  if (inline) {
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  }

  async function handleCopy() {
    try {
      await copyTextToClipboard(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="markdown-code-shell">
      <button
        className="markdown-copy-button"
        type="button"
        onClick={handleCopy}
        aria-label="Copy code"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className="markdown-pre">
        <code className={className} {...props}>
          {codeText}
        </code>
      </pre>
    </div>
  );
}

function PendingRemoveButton({ onClick, label }) {
  return (
    <button
      className="attachment-remove-button"
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ×
    </button>
  );
}

function MessageBubble({ message, assistantName }) {
  const displayName =
    message.displayName || (message.role === "user" ? "You" : assistantName || "AI");

  return (
    <article className={`message ${message.role}`}>
      <div className="bubble">
        <div className="bubble-head">
          <strong>{displayName}</strong>
          <span>{formatMessageTime(message.createdAt)}</span>
        </div>

        <div className="markdown">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{
              pre({ children }) {
                return <>{children}</>;
              },
              code: MarkdownCode
            }}
          >
            {message.content}
          </ReactMarkdown>
        </div>

        {message.attachments?.length > 0 && (
          <div className="attachment-visual-grid">
            {message.attachments.map((attachment) =>
              attachment.kind === "image" ? (
                <ImageAttachmentCard key={attachment.id} attachment={attachment} />
              ) : (
                <DocumentAttachmentCard key={attachment.id} attachment={attachment} />
              )
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function PendingImages({ items, formatBytes, onRemove }) {
  if (items.length === 0) return null;

  return (
    <div className="image-preview-box">
      <div className="image-preview-head">
        <strong>Attached images</strong>
        <span className="hint">{items.length} item(s)</span>
      </div>

      <div className="attachment-visual-grid">
        {items.map((item) => (
          <div key={item.id} className="attachment-visual-card">
            <PendingRemoveButton
              label={`Remove image ${item.name}`}
              onClick={() => onRemove(item.id)}
            />
            <div className="attachment-visual-title">{item.name}</div>
            <div className="attachment-visual-subtitle">{formatBytes(item.size)}</div>
            <img className="attachment-visual-image" src={item.previewUrl} alt={item.name} />
          </div>
        ))}
      </div>
    </div>
  );
}

function PendingDocuments({ items, formatBytes, onRemove }) {
  if (items.length === 0) return null;

  const statusText = {
    processing: "Parsing",
    ready: "Ready",
    error: "Failed"
  };

  return (
    <div className="image-preview-box">
      <div className="image-preview-head">
        <strong>Attached files</strong>
        <span className="hint">{items.length} item(s)</span>
      </div>

      <div className="attachment-visual-grid">
        {items.map((item) => (
          <div key={item.id} className="attachment-visual-card">
            <PendingRemoveButton
              label={`Remove file ${item.name}`}
              onClick={() => onRemove(item.id)}
            />
            <div className="attachment-visual-title">{item.name}</div>
            <div className="attachment-visual-subtitle">
              {statusText[item.status] || "Pending"} · {formatBytes(item.size)}
            </div>
            <pre className="attachment-visual-pre">{item.previewText || item.summary}</pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ChatPanel({
  overlayOpen,
  assistantName,
  conversation,
  draft,
  error,
  loading,
  pendingImages,
  pendingDocuments,
  imageInputRef,
  documentInputRef,
  config,
  statusLabel,
  formatBytes,
  onDraftChange,
  onSend,
  onToggleOverlay,
  onToggleComposer,
  onToggleSettings,
  onToggleHistory,
  onNewConversation,
  onClearConversation,
  onUploadImages,
  onUploadDocuments,
  onClearImages,
  onClearDocuments,
  onRemoveImage,
  onRemoveDocument
}) {
  const messagesRef = useRef(null);
  const attachmentCount = useMemo(
    () => pendingImages.length + pendingDocuments.length,
    [pendingDocuments.length, pendingImages.length]
  );

  useEffect(() => {
    const node = messagesRef.current;
    if (!node) return;

    const lastMessage = node.lastElementChild;
    if (!lastMessage) return;

    requestAnimationFrame(() => {
      lastMessage.scrollIntoView({ block: "end", behavior: "smooth" });
    });
  }, [conversation?.messages, loading]);

  return (
    <main className="chat-panel">
      <section className="chat-card">
        <div className={`chat-overlay-shell ${overlayOpen ? "expanded" : ""}`}>
          <button
            className="chat-overlay-toggle chat-overlay-settings-btn"
            type="button"
            onClick={onToggleOverlay}
          >
            <strong>yingluo studio</strong>
          </button>

          <div className="chat-overlay-glass">
            <div className="chat-overlay-toolbar">
              <div className="chat-overlay-entry-actions">
                <button
                  className="chat-overlay-toggle chat-overlay-settings-btn"
                  type="button"
                  onClick={onToggleOverlay}
                >
                  <strong>yingluo studio</strong>
                </button>
                <button className="ghost action-chip" type="button" onClick={onToggleSettings}>
                  Settings
                </button>
              </div>

              <div className="overlay-status-bar">
                <span className={`status-pill ${loading ? "loading" : "warm"}`}>
                  Status: {statusLabel}
                </span>
                <span className="status-pill muted">Model: {config.model || "Not set"}</span>
                <span className="status-pill muted">
                  Vision: {config.enableVision ? "On" : "Off"}
                </span>
                <span className="status-pill muted">Attachments: {attachmentCount}</span>
              </div>

              <div className="chat-actions">
                <button className="ghost action-chip" type="button" onClick={onToggleHistory}>
                  History
                </button>
                <button className="ghost action-chip" type="button" onClick={onNewConversation}>
                  New chat
                </button>
                <button className="ghost action-chip" type="button" onClick={onClearConversation}>
                  Clear chat
                </button>
              </div>
            </div>
          </div>
        </div>

        <div ref={messagesRef} className="messages">
          {conversation?.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              assistantName={assistantName}
            />
          ))}

          {loading && (
            <article className="message assistant">
              <div className="bubble">
                <div className="bubble-head">
                  <strong>{assistantName || "AI"}</strong>
                  <span>Thinking</span>
                </div>
                <div className="thinking">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </article>
          )}
        </div>

        <div className="chat-composer-shell">
          <button className="chat-composer-toggle" type="button" onClick={onToggleComposer}>
            <span className="chat-composer-toggle-arrow" />
          </button>

          <div className="chat-composer-panel">
            <div className="composer composer-floating">
              {error && <div className="form-note error-note">{error}</div>}

              <label className="composer-main-label" htmlFor="user-input">
                Message
              </label>
              <textarea
                id="user-input"
                className="composer-textarea"
                rows="5"
                value={draft}
                placeholder="Ask anything. Text, images, and documents are supported. Press Ctrl/Cmd + Enter to send."
                onChange={(event) => onDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    event.preventDefault();
                    onSend();
                  }
                }}
              />

              <PendingImages
                items={pendingImages}
                formatBytes={formatBytes}
                onRemove={onRemoveImage}
              />
              <PendingDocuments
                items={pendingDocuments}
                formatBytes={formatBytes}
                onRemove={onRemoveDocument}
              />

              <div className="composer-actions">
                <div className="left-actions">
                  <label className="upload-btn ghost action-chip" htmlFor="image-file">
                    Choose images
                  </label>
                  <input
                    ref={imageInputRef}
                    id="image-file"
                    className="hidden"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={onUploadImages}
                  />

                  <label className="upload-btn ghost action-chip" htmlFor="document-file">
                    Choose files
                  </label>
                  <input
                    ref={documentInputRef}
                    id="document-file"
                    className="hidden"
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.xlsm,.csv,.txt,.md,.markdown,.json"
                    multiple
                    onChange={onUploadDocuments}
                  />

                  <button className="ghost action-chip" type="button" onClick={onClearImages}>
                    Clear images
                  </button>
                  <button className="ghost action-chip" type="button" onClick={onClearDocuments}>
                    Clear files
                  </button>
                </div>

                <button type="button" onClick={onSend} disabled={loading}>
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
