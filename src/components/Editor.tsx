import { useState, useRef, useCallback, useEffect } from "react";
import { Lock, RefreshCw, AlertTriangle, Check, X, WifiOff } from "lucide-react";
import type { R2Item } from "../types";
import { BlockNoteEditor, type BlockNoteEditorMethods } from "./BlockNoteEditor";
import { useDebounce } from "../hooks/useDebounce";
import { useEditorStats } from "../hooks/useEditorStats";
import { useNotes } from "../hooks/useNotes";
import { useEncryption } from "../hooks/useEncryption";
import { useSync } from "../hooks/useSync";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// Default content for new notes
const defaultNewNoteContent = `# New Note

Start writing your note here...
`;

// Format file size to human readable format
function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const size = bytes / Math.pow(k, i);
  return `${size % 1 === 0 ? size : size.toFixed(1)} ${units[i]}`;
}

interface EditorProps {
  selectedItem: R2Item | null;
  onEncrypt: () => void;
  onNoteUpdated?: () => void;
  onNoteRenamed?: (oldKey: string, newKey: string) => void;
}

export function Editor({
  selectedItem,
  onEncrypt,
  onNoteUpdated,
  onNoteRenamed,
}: EditorProps) {
  const isLocked = selectedItem?.isEncrypted;

  const getDisplayTitle = (item: R2Item | null) => {
    if (!item) return "Untitled";
    let name = item.name;
    if (name.endsWith(".md.enc")) {
      name = name.slice(0, -7);
    } else if (name.endsWith(".md")) {
      name = name.slice(0, -3);
    }
    return name;
  };

  return (
    <main className="col-span-8 flex flex-col overflow-hidden">
      {/* Editor Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4">
          <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
            <span className="text-muted-foreground mr-1">FILE://</span>
            <span className="text-accent">{selectedItem?.key || "untitled.md"}</span>
          </Badge>
          {!isLocked && (
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="text-accent">&gt;</span>
              <span>CREATED: 2024-01-15</span>
              <span className="text-border">|</span>
              <span>
                MODIFIED:{" "}
                {selectedItem?.lastModified
                  ? new Date(selectedItem.lastModified).toLocaleDateString()
                  : "N/A"}
              </span>
              <span className="text-border">|</span>
              <span>SIZE: {formatFileSize(selectedItem?.size || 0)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Editor View */}
      {isLocked ? (
        <LockedView item={selectedItem} />
      ) : (
        <NormalEditorView
          item={selectedItem}
          onEncrypt={onEncrypt}
          getDisplayTitle={getDisplayTitle}
          onNoteUpdated={onNoteUpdated}
          onNoteRenamed={onNoteRenamed}
        />
      )}
    </main>
  );
}

interface NormalEditorViewProps {
  item: R2Item | null;
  onEncrypt: () => void;
  getDisplayTitle: (item: R2Item | null) => string;
  onNoteUpdated?: () => void;
  onNoteRenamed?: (oldKey: string, newKey: string) => void;
}

type SaveStatus = "saved" | "saving" | "unsaved" | "syncing" | "error" | "offline";

function NormalEditorView({
  item,
  onEncrypt,
  getDisplayTitle,
  onNoteUpdated,
  onNoteRenamed,
}: NormalEditorViewProps) {
  const editorRef = useRef<BlockNoteEditorMethods>(null);
  const [content, setContent] = useState(defaultNewNoteContent);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState("");

  const { getNoteContent, saveNote, renameNote } = useNotes();
  const { syncSettings } = useSync();
  const stats = useEditorStats(content);

  useEffect(() => {
    setTitle(getDisplayTitle(item));
  }, [item?.key, getDisplayTitle]);

  const handleTitleBlur = useCallback(async () => {
    if (!item || item.isFolder) return;

    const newTitle = title.trim();
    const oldTitle = getDisplayTitle(item);

    if (newTitle === oldTitle || !newTitle) {
      setTitle(oldTitle);
      return;
    }

    const lastSlash = item.key.lastIndexOf("/");
    const folderPath = lastSlash > 0 ? item.key.substring(0, lastSlash + 1) : "";
    const extension = item.isEncrypted ? ".md.enc" : ".md";
    const newKey = `${folderPath}${newTitle}${extension}`;

    try {
      await renameNote(item.key, newKey);
      onNoteRenamed?.(item.key, newKey);
    } catch (err) {
      console.error("Rename failed:", err);
      setTitle(oldTitle);
    }
  }, [item, title, getDisplayTitle, renameNote, onNoteRenamed]);

  const handleTitleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      (e.target as HTMLInputElement).blur();
    }
  }, []);

  useEffect(() => {
    const loadContent = async () => {
      if (!item || item.isFolder) {
        setContent(defaultNewNoteContent);
        setSaveStatus("saved");
        setLoadError(null);
        return;
      }

      setIsLoadingContent(true);
      setLoadError(null);

      try {
        const noteContent = await getNoteContent(item.key);
        setContent(noteContent);
        setSaveStatus("saved");

        if (editorRef.current) {
          editorRef.current.setMarkdown(noteContent);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setLoadError(errorMsg);
        setContent(defaultNewNoteContent);
        setSaveStatus("offline");
      } finally {
        setIsLoadingContent(false);
      }
    };

    loadContent();
  }, [item?.key, getNoteContent]);

  const debouncedSave = useDebounce(async (newContent: string) => {
    if (!item || item.isFolder) return;

    const autoUpload = syncSettings?.auto_upload_on_save ?? true;
    setSaveStatus(autoUpload ? "syncing" : "saving");

    try {
      const etag = await saveNote(item.key, newContent);

      if (etag) {
        setSaveStatus("saved");
      } else {
        setSaveStatus("offline");
      }

      onNoteUpdated?.();
    } catch (err) {
      console.error("Save failed:", err);
      setSaveStatus("error");
    }
  }, 100);

  const handleContentChange = useCallback(
    (newContent: string) => {
      setContent(newContent);
      setSaveStatus("unsaved");
      debouncedSave(newContent);
    },
    [debouncedSave],
  );

  const getSaveStatusDisplay = () => {
    switch (saveStatus) {
      case "saved":
        return { text: "Saved", color: "text-green-500", Icon: Check };
      case "saving":
        return { text: "Saving...", color: "text-accent", Icon: RefreshCw, spin: true };
      case "syncing":
        return { text: "Syncing...", color: "text-accent", Icon: RefreshCw, spin: true };
      case "unsaved":
        return { text: "Unsaved", color: "text-yellow-500", Icon: null };
      case "error":
        return { text: "Save Failed", color: "text-destructive", Icon: X };
      case "offline":
        return { text: "Offline", color: "text-yellow-500", Icon: WifiOff };
    }
  };

  const statusDisplay = getSaveStatusDisplay();

  return (
    <Card className="flex-1 overflow-hidden flex flex-col">
      {/* Title Header */}
      <div className="px-8 pt-6 pb-4 flex items-center justify-between border-b">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={handleTitleBlur}
          onKeyDown={handleTitleKeyDown}
          className="flex-1 bg-transparent font-sans text-2xl font-bold focus:outline-none tracking-tight text-foreground"
          placeholder="Untitled"
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={onEncrypt}
          className="text-muted-foreground ml-4"
        >
          <Lock className="w-3.5 h-3.5 mr-1.5" />
          Lock
        </Button>
      </div>

      {/* Editor */}
      <div className="flex-1 overflow-hidden relative">
        {isLoadingContent ? (
          <div className="absolute inset-0 flex items-center justify-center bg-card">
            <div className="flex flex-col items-center gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-accent" />
              <span className="text-sm text-muted-foreground">Loading note...</span>
            </div>
          </div>
        ) : loadError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-card">
            <div className="flex flex-col items-center gap-3 max-w-md text-center px-4">
              <AlertTriangle className="w-8 h-8 text-yellow-500" />
              <span className="text-sm text-muted-foreground">Failed to load note</span>
              <span className="text-xs text-muted-foreground">{loadError}</span>
            </div>
          </div>
        ) : (
          <BlockNoteEditor
            ref={editorRef}
            markdown={content}
            onChange={handleContentChange}
            placeholder="Start writing your note..."
            className="h-full"
          />
        )}
      </div>

      {/* Status Bar */}
      <div className="px-8 py-2 flex items-center justify-between text-xs border-t bg-muted/30">
        <div className="flex items-center gap-4 text-muted-foreground">
          <span>
            <span className="text-accent">Words:</span> {stats.wordCount.toLocaleString()}
          </span>
          <span className="text-border">|</span>
          <span>
            <span className="text-accent">Lines:</span> {stats.lineCount.toLocaleString()}
          </span>
          <span className="text-border">|</span>
          <span>
            <span className="text-accent">Chars:</span> {stats.charCount.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`flex items-center gap-1.5 ${statusDisplay.color}`}>
            {statusDisplay.Icon && (
              <statusDisplay.Icon className={`w-3 h-3 ${statusDisplay.spin ? "animate-spin" : ""}`} />
            )}
            <span>{statusDisplay.text}</span>
          </span>
        </div>
      </div>
    </Card>
  );
}

interface LockedViewProps {
  item: R2Item | null;
  onUnlock?: (decryptedContent: string) => void;
}

function LockedView({ item, onUnlock }: LockedViewProps) {
  const displayName = item?.name.replace(".md.enc", "") || "Encrypted Note";
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);

  const { getDecryptedContent, hasGlobalPassword } = useEncryption();

  useEffect(() => {
    const checkAndDecrypt = async () => {
      if (!item) return;

      try {
        const passwordSet = await hasGlobalPassword();
        setHasPassword(passwordSet);

        if (passwordSet) {
          setIsUnlocking(true);
          setUnlockError(null);
          const decryptedContent = await getDecryptedContent(item.key);
          onUnlock?.(decryptedContent);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setUnlockError(
          errorMsg.includes("invalid password") || errorMsg.includes("decryption")
            ? "Failed to decrypt. The global password may have changed."
            : errorMsg,
        );
      } finally {
        setIsUnlocking(false);
      }
    };

    checkAndDecrypt();
  }, [item?.key, hasGlobalPassword, getDecryptedContent, onUnlock]);

  const handleRetry = async () => {
    if (!item) return;

    setIsUnlocking(true);
    setUnlockError(null);

    try {
      const passwordSet = await hasGlobalPassword();
      setHasPassword(passwordSet);

      if (passwordSet) {
        const decryptedContent = await getDecryptedContent(item.key);
        onUnlock?.(decryptedContent);
      } else {
        setUnlockError("Please set a global encryption password in Settings first.");
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      setUnlockError(
        errorMsg.includes("invalid password") || errorMsg.includes("decryption")
          ? "Failed to decrypt. Check your global password in Settings."
          : errorMsg,
      );
    } finally {
      setIsUnlocking(false);
    }
  };

  return (
    <Card className="flex-1 overflow-hidden flex flex-col">
      <div className="px-8 pt-8 pb-4 border-b">
        <div className="flex items-center gap-3">
          <Lock className="w-8 h-8 text-yellow-500" />
          <input
            type="text"
            value={displayName}
            readOnly
            className="flex-1 bg-transparent font-sans text-3xl font-bold focus:outline-none tracking-tight text-foreground"
          />
        </div>
        <div className="flex items-center gap-4 mt-4 text-xs text-muted-foreground">
          <span className="text-yellow-500">ENCRYPTED</span>
          <span className="text-border">//</span>
          <span>
            MODIFIED:{" "}
            {item?.lastModified ? new Date(item.lastModified).toLocaleDateString() : "N/A"}
          </span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-sm text-center">
          <div className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center bg-yellow-500/15 border border-yellow-500">
            {isUnlocking ? (
              <RefreshCw className="w-10 h-10 animate-spin text-yellow-500" />
            ) : (
              <Lock className="w-10 h-10 text-yellow-500" />
            )}
          </div>

          {isUnlocking ? (
            <>
              <h3 className="text-lg font-semibold mb-2 text-foreground">Decrypting...</h3>
              <p className="text-sm mb-6 text-muted-foreground">
                Using your global encryption password
              </p>
            </>
          ) : hasPassword === false ? (
            <>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                No encryption password set
              </h3>
              <p className="text-sm mb-6 text-muted-foreground">
                Please set a global encryption password in Settings to decrypt this note.
              </p>
              <Button onClick={handleRetry} className="w-full">
                Retry After Setting Password
              </Button>
            </>
          ) : unlockError ? (
            <>
              <h3 className="text-lg font-semibold mb-2 text-foreground">Decryption failed</h3>
              <div className="mb-4 px-4 py-2 rounded-lg text-sm bg-destructive/15 text-destructive border border-destructive">
                {unlockError}
              </div>
              <Button onClick={handleRetry} className="w-full">
                Retry
              </Button>
            </>
          ) : (
            <>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                This note is encrypted
              </h3>
              <p className="text-sm mb-6 text-muted-foreground">
                Checking encryption password...
              </p>
            </>
          )}

          <p className="text-xs mt-6 text-muted-foreground">
            All encrypted notes use the same global password.
          </p>
        </div>
      </div>
    </Card>
  );
}
