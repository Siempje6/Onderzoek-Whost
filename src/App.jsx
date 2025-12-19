import React, { useState, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { WebContainer } from "@webcontainer/api";
import { Terminal } from "xterm";
import "xterm/css/xterm.css";

// Snippet voor .div
monaco.languages.registerCompletionItemProvider("html", {
  provideCompletionItems: () => ({
    suggestions: [
      {
        label: ".div",
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: '<div class="$1"></div>',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
      }
    ]
  })
});

// Themes
const lightTheme = { background: "#ffffff", color: "#000000", editorTheme: "vs-light" };
const darkTheme = { background: "#1e1e1e", color: "#d4d4d4", editorTheme: "vs-dark" };

// Initial files
const initialFiles = {
  "index.html": "<h1>Hello IDE</h1>",
  "style.css": "body { background: lightblue; }",
  "script.js": 'console.log("Hello World");',
  "folder/sample.txt": "This is a sample file."
};

export default function App() {
  const [files, setFiles] = useState(initialFiles);
  const [currentFile, setCurrentFile] = useState("index.html");
  const [showGrid, setShowGrid] = useState(false);
  const [showTerminal, setShowTerminal] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [theme, setTheme] = useState("dark");
  const [webcontainerInstance, setWebcontainerInstance] = useState(null);
  const [serverURL, setServerURL] = useState(null);
  const terminalRef = useRef();

  const currentTheme = theme === "dark" ? darkTheme : lightTheme;

  // Combine files for preview
  const previewHTML = `
    <style>${files["style.css"] || ""}</style>
    ${files["index.html"] || ""}
    <script>${files["script.js"] || ""}<\/script>
  `;

  // Boot WebContainer + terminal
  useEffect(() => {
    async function bootContainer() {
      const instance = await WebContainer.boot();
      setWebcontainerInstance(instance);

      const filesTree = {
        "package.json": {
          file: {
            contents: JSON.stringify({
              name: "web-ide",
              type: "module",
              scripts: { start: "node index.js" }
            })
          }
        },
        "index.js": {
          file: {
            contents: `console.log("Hello from WebContainer!");`
          }
        },
      };
      await instance.mount(filesTree);
      runServer(instance);
    }
    bootContainer();
  }, []);

  const runServer = async (instance) => {
    if (!instance) return;

    const install = await instance.spawn("npm", ["install"]);
    await install.exit;

    const server = await instance.spawn("npm", ["start"]);

    // Terminal
    const term = new Terminal({ convertEol: true });
    term.open(terminalRef.current);

    server.output.pipeTo(new WritableStream({ write: (data) => term.write(data) }));
    term.onData((input) => server.input.write(input));

    instance.on("server-ready", (port, url) => setServerURL(url));
  };

  // File management
  const createFile = () => {
    const name = prompt("Bestandsnaam (bijv: folder/nieuwbestand.js):");
    if (name) {
      if (files[name]) {
        alert("Bestand bestaat al!");
        return;
      }
      setFiles(prev => ({ ...prev, [name]: "" }));
    }
  };

  const deleteFile = (file) => {
    if (window.confirm(`Weet je zeker dat je ${file} wilt verwijderen?`)) {
      const newFiles = { ...files };
      delete newFiles[file];
      setFiles(newFiles);
      if (currentFile === file) setCurrentFile(Object.keys(newFiles)[0] || "");
    }
  };

  // Render file manager recursively
  const renderFileManager = (filesObj, deleteCallback, path = "") => {
    const tree = {};
    Object.keys(filesObj).forEach((filePath) => {
      const parts = filePath.split("/");
      let cur = tree;
      parts.forEach((p, i) => {
        if (!cur[p]) cur[p] = i === parts.length - 1 ? filesObj[filePath] : {};
        cur = cur[p];
      });
    });

    const renderTree = (node, curPath = "") =>
      Object.entries(node).map(([key, val]) => {
        const fullPath = curPath ? `${curPath}/${key}` : key;
        if (typeof val === "string") {
          return (
            <div key={fullPath} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingLeft: (fullPath.split("/").length - 1) * 10 + "px" }}>
              <span
                style={{
                  cursor: "pointer",
                  background: currentFile === fullPath ? "#ddd" : "transparent",
                  flex: 1,
                  padding: "2px 5px",
                  borderRadius: "2px"
                }}
                onClick={() => setCurrentFile(fullPath)}
              >
                {key}
              </span>
              <button onClick={() => deleteCallback(fullPath)} style={{ marginLeft: "5px" }}>🗑</button>
            </div>
          );
        } else {
          return (
            <div key={fullPath}>
              <div style={{ fontWeight: "bold", paddingLeft: (fullPath.split("/").length - 1) * 10 + "px" }}>{key}</div>
              {renderTree(val, fullPath)}
            </div>
          );
        }
      });

    return renderTree(tree);
  };

  return (
    <div style={{ display: "flex", height: "100vh", background: currentTheme.background, color: currentTheme.color, position: "relative" }}>
      
      {/* File Manager */}
      <div style={{ width: "15%", borderRight: "1px solid #ccc", padding: "10px", overflowY: "auto" }}>
        <h3>Files</h3>
        <button onClick={createFile} style={{ marginBottom: "5px" }}>+ Nieuw bestand</button>
        {renderFileManager(files, deleteFile)}
      </div>

      {/* Editor */}
      <div style={{ width: "70%" }}>
        <Editor
          height="90vh"
          theme={currentTheme.editorTheme}
          language={currentFile.endsWith(".js") ? "javascript" :
                   currentFile.endsWith(".css") ? "css" : "html"}
          value={files[currentFile]}
          onChange={(value) => setFiles((prev) => ({ ...prev, [currentFile]: value }))}
        />
      </div>

      {/* Right Panel - Mini Preview + Options */}
      <div style={{ width: "15%", borderLeft: "1px solid #ccc", padding: "10px" }}>
        <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? "Light Mode" : "Dark Mode"}
        </button>

        <h4>Preview</h4>
        <div style={{ width: "100%", height: "150px", border: "1px solid #999", overflow: "hidden", cursor: "pointer" }}
             onClick={() => setShowPreview(true)}>
          <iframe
            src={serverURL || undefined}
            srcDoc={serverURL ? undefined : previewHTML}
            style={{ width: "1200px", height: "800px", transform: "scale(0.15)", transformOrigin: "top left", border: "none" }}
          />
        </div>

        <div>
          <label>
            <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
            Grid overlay
          </label>
        </div>

        <button onClick={() => setShowTerminal(!showTerminal)}>Terminal</button>
      </div>

      {/* Grid Overlay */}
      {showGrid && (
        <div style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(#0002 1px, transparent 1px), linear-gradient(90deg, #0002 1px, transparent 1px)",
          backgroundSize: "20px 20px",
          pointerEvents: "none",
          zIndex: 10
        }} />
      )}

      {/* Preview Popup */}
      {showPreview && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
          background: "rgba(0,0,0,0.7)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 1000
        }}>
          <iframe
            src={serverURL || undefined}
            srcDoc={serverURL ? undefined : previewHTML}
            style={{ width: "1200px", height: "800px", border: "1px solid #000" }}
          />
          <button
            style={{ position: "absolute", top: 10, right: 10, padding: "10px" }}
            onClick={() => setShowPreview(false)}
          >
            Sluiten
          </button>
        </div>
      )}

      {/* Terminal */}
      {showTerminal && (
        <div ref={terminalRef} style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          width: "100%",
          height: "200px",
          background: "#111",
          color: "#0f0",
          fontFamily: "monospace",
          overflowY: "scroll",
          zIndex: 999
        }} />
      )}
    </div>
  );
}
