import React, { useRef, useState } from 'react';

interface UploadAreaProps {
  pasteText: string;
  onPasteChange: (value: string) => void;
  onFilesSelected: (files: FileList | null) => void;
  onPasteSubmit: () => void;
}

/**
 * Accessible upload card supporting file selection, folder selection, drag-and-drop, and pasted snippets.
 */
export function UploadArea({
  pasteText,
  onPasteChange,
  onFilesSelected,
  onPasteSubmit,
}: UploadAreaProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  }

  return (
    <section
      className={`upload-card ${isDragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      aria-label="Upload project folder, files, or paste snippet"
    >
      <h1 className="upload-title">Upload code, logs, diffs, or a project folder</h1>
      <p className="upload-subtitle">
        DevMate inspects your files first, then lets you choose one of 4 focused developer tools.
      </p>

      <div className="upload-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={() => fileInputRef.current?.click()}
        >
          Select Files
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => folderInputRef.current?.click()}
        >
          Select Folder
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => onFilesSelected(e.target.files)}
        aria-label="Select files"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        hidden
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => onFilesSelected(e.target.files)}
        aria-label="Select project folder"
      />

      <label htmlFor="paste-input" className="sr-only">
        Paste stack trace, diff, git branch list, or commit log
      </label>
      <textarea
        id="paste-input"
        className="paste-box"
        placeholder="Or paste a raw stack trace, diff, git branch list, or commit log here..."
        value={pasteText}
        onChange={(e) => onPasteChange(e.target.value)}
      />
      <div>
        <button
          type="button"
          className="btn-secondary"
          onClick={onPasteSubmit}
          disabled={!pasteText.trim()}
        >
          Scan Pasted Input
        </button>
      </div>
    </section>
  );
}
