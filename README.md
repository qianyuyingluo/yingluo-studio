# Yingluo Studio

Yingluo Studio is a React + Electron desktop chat client for OpenAI-compatible APIs. It supports text chat, optional image vision input, document-to-text uploads, KaTeX formula rendering, and desktop packaging for Windows.

## Features

- Full-screen chat interface built with React components
- OpenAI-compatible chat completion requests
- Optional vision mode for image-capable models
- Upload support for `PDF`, `DOCX`, `PPTX`, `XLS/XLSX/XLSM`, `CSV`, `TXT`, `MD`, and `JSON`
- Document files are converted to text before sending
- Configurable API URL, API key, model, system prompt, max tokens, context length, and temperature
- KaTeX rendering for formulas in assistant messages
- Import and export configuration as JSON
- Electron desktop shell with Windows packaging support

## Tech Stack

- React 18
- Vite
- Electron
- `react-markdown` + `rehype-katex`
- `pdfjs-dist`, `mammoth`, `xlsx`, `jszip`
- `electron-builder`

## Getting Started

Install dependencies:

```bash
npm.cmd install
```

Start the desktop development app:

```bash
npm start
```

This command runs the Vite dev server and Electron together.

If you only want the web dev server:

```bash
npm.cmd run dev
```

## Build the Frontend

```bash
npm.cmd run build
```

## Package as a Windows App

Create the installer:

```bash
npm.cmd run electron:pack
```

The build output is written to:

```text
release
```

### Installer behavior

- The NSIS installer allows the user to choose the installation directory.
- When the packaged app has write access to the install location, it stores local app data beside the installation in:

```text
<install-directory>\yingluo-studio-data
```

- If the install directory is not writable, Electron automatically falls back to the system default storage path.

## Local Data

During development, the app stores local data through Electron's browser storage. In packaged builds, the app prefers a local folder next to the installation directory when permissions allow it.

Stored data includes:

- API settings
- Conversation history
- Runtime logs

## Supported Upload Types

- Images: any browser-supported image file
- Documents: `PDF`, `DOCX`, `PPTX`
- Spreadsheets: `XLS`, `XLSX`, `XLSM`, `CSV`
- Plain text: `TXT`, `MD`, `MARKDOWN`, `JSON`

## Notes

- Legacy binary Office formats such as `.doc` and `.ppt` are not parsed directly.
- PDF parsing is slower than `DOCX`, `PPTX`, and `XLSX` because the app extracts text page by page in the client.
- Vision input depends on whether the target model supports image content in an OpenAI-compatible request.
