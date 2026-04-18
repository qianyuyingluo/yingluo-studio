function ThemeOptions({ value, onChange }) {
  return (
    <div className="theme-grid">
      {[
        ["blue", "Blue"],
        ["pink", "Pink"],
        ["purple", "Purple"],
        ["orange", "Orange"]
      ].map(([themeValue, label]) => (
        <button
          key={themeValue}
          className={`theme-chip ${value === themeValue ? "active" : ""}`}
          type="button"
          onClick={() => onChange("uiTheme", themeValue)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsDrawer({
  open,
  config,
  logs,
  onClose,
  onConfigChange,
  onExportConfig,
  onImportConfig,
  onClearLogs
}) {
  return (
    <>
      <div className={`settings-drawer-mask ${open ? "open" : ""}`} onClick={onClose} />

      <aside className={`history-panel ${open ? "open" : ""}`}>
        <section className="panel-card settings-card single-settings-card">
          <div className="panel-head">
            <div>
              <div className="eyebrow">Settings</div>
              <h2>Yingluo Studio Settings</h2>
              <p className="subline">
                All model requests use an OpenAI-compatible API format. Documents are converted
                to text before sending.
              </p>
            </div>
            <div className="settings-actions">
              <button className="ghost" type="button" onClick={onImportConfig}>
                Import config
              </button>
              <button className="ghost" type="button" onClick={onExportConfig}>
                Export JSON
              </button>
              <button type="button" onClick={onClose}>
                Close
              </button>
            </div>
          </div>

          <div className="form-grid">
            <label className="full">
              <span>API URL</span>
              <input
                type="text"
                value={config.apiUrl}
                placeholder="https://api.example.com/v1"
                onChange={(event) => onConfigChange("apiUrl", event.target.value)}
              />
            </label>

            <label>
              <span>API Key</span>
              <input
                type="password"
                value={config.apiKey}
                placeholder="Enter API key"
                onChange={(event) => onConfigChange("apiKey", event.target.value)}
              />
            </label>

            <label>
              <span>Model name</span>
              <input
                type="text"
                value={config.model}
                placeholder="For example: qwen3.5-flash"
                onChange={(event) => onConfigChange("model", event.target.value)}
              />
            </label>

            <label>
              <span>Max output tokens</span>
              <input
                type="number"
                min="1"
                max="32768"
                value={config.maxTokens}
                onChange={(event) => onConfigChange("maxTokens", Number(event.target.value) || 1)}
              />
            </label>

            <label>
              <span>Context length</span>
              <input
                type="number"
                min="1200"
                max="262144"
                value={config.contextLength}
                onChange={(event) =>
                  onConfigChange("contextLength", Number(event.target.value) || 1200)
                }
              />
            </label>

            <label>
              <span>Temperature</span>
              <input
                type="number"
                min="0"
                max="2"
                step="0.1"
                value={config.temperature}
                onChange={(event) => onConfigChange("temperature", Number(event.target.value) || 0)}
              />
            </label>

            <label className="switch-row">
              <span>Enable vision</span>
              <input
                type="checkbox"
                checked={config.enableVision}
                onChange={(event) => onConfigChange("enableVision", event.target.checked)}
              />
            </label>

            <div className="field-block full">
              <span>UI theme</span>
              <ThemeOptions value={config.uiTheme} onChange={onConfigChange} />
            </div>

            <label className="full">
              <span>System prompt</span>
              <textarea
                rows="8"
                value={config.systemPrompt}
                placeholder="Enter a system prompt"
                onChange={(event) => onConfigChange("systemPrompt", event.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="panel-card logs-card">
          <div className="panel-head">
            <div>
              <div className="eyebrow">Logs</div>
              <h2>Runtime logs</h2>
            </div>
            <button className="ghost" type="button" onClick={onClearLogs}>
              Clear
            </button>
          </div>
          <pre className="log-output">{logs}</pre>
        </section>
      </aside>
    </>
  );
}
