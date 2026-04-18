function formatUpdatedAt(value) {
  try {
    return new Date(value).toLocaleString("en-US", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  } catch {
    return "";
  }
}

export default function HistoryDrawer({
  open,
  conversations,
  activeConversationId,
  onClose,
  onSelect,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation
}) {
  return (
    <div
      className={`history-drawer-mask ${open ? "open" : ""}`}
      aria-hidden={!open}
      onClick={onClose}
    >
      <div className="history-drawer" onClick={(event) => event.stopPropagation()}>
        <section className="panel-card history-card">
          <div className="panel-head">
            <div>
              <div className="eyebrow">History</div>
              <h2>Conversation history</h2>
            </div>
            <button className="ghost" type="button" onClick={onClose}>
              Close
            </button>
          </div>

          <div className="history-tools">
            <button type="button" onClick={onNewConversation}>
              New chat
            </button>
            <button className="ghost" type="button" onClick={onRenameConversation}>
              Rename
            </button>
            <button className="ghost danger" type="button" onClick={onDeleteConversation}>
              Delete
            </button>
          </div>

          <div className="conversation-list">
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={`conversation-item ${
                  conversation.id === activeConversationId ? "active" : ""
                }`}
                type="button"
                onClick={() => onSelect(conversation.id)}
              >
                <strong>{conversation.title}</strong>
                <div className="conversation-meta">{formatUpdatedAt(conversation.updatedAt)}</div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
