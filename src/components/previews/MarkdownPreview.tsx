import {
  useState,
  useRef,
  useCallback,
  useEffect,
  forwardRef,
  useImperativeHandle,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Lock,
  Unlock,
  RefreshCw,
  AlertTriangle,
  Eye,
  EyeOff,
} from "lucide-react";
import type { R2Item, TocItem } from "../../types";
import { formatFileSize } from "../../types";
import {
  BlockNoteEditor,
  type BlockNoteEditorMethods,
} from "../BlockNoteEditor";
import { useDebounce } from "../../hooks/useDebounce";
import { useSync } from "../../hooks/useSync";
import { useEncryptionSession } from "../../contexts/EncryptionSessionContext";
import { useAutoSave } from "../../contexts/AutoSaveContext";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

// Default content for new notes
const defaultNewNoteContent = `# New Note

Start writing your note here...
`;

interface MarkdownPreviewProps {
  item: R2Item;
  onEncrypt: () => void;
  onNoteUpdated?: () => void;
  onNoteRenamed?: (oldKey: string, newKey: string) => void;
  onTocUpdate?: (toc: TocItem[]) => void;
}

export interface MarkdownPreviewRef {
  scrollToHeading: (id: string) => void;
}

export const MarkdownPreview = forwardRef<
  MarkdownPreviewRef,
  MarkdownPreviewProps
>(({ item, onEncrypt, onNoteUpdated, onNoteRenamed, onTocUpdate }, ref) => {
  const isEncrypted = item?.isEncrypted;
  const { isUnlocked, lockSession, remainingTime } = useEncryptionSession();
  const [decryptedContent, setDecryptedContent] = useState<string | null>(null);
  const editorRef = useRef<BlockNoteEditorMethods>(null);

  // Expose methods to parent
  useImperativeHandle(ref, () => ({
    scrollToHeading: (id: string) => {
      // Only applicable if not encrypted or unlocked
      if (!isEncrypted || (isEncrypted && isUnlocked)) {
        editorRef.current?.scrollToHeading(id);
      }
    },
  }));

  // Check if this specific file is unlocked in the session
  const fileUnlocked = isEncrypted && isUnlocked && decryptedContent !== null;

  // Get display name without extension for title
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

  // Handle successful unlock
  const handleUnlock = useCallback((content: string) => {
    setDecryptedContent(content);
  }, []);

  // Handle manual lock
  const handleLock = useCallback(() => {
    setDecryptedContent(null);
    lockSession();
  }, [lockSession]);

  // Reset decrypted content when item changes or session locks
  useEffect(() => {
    if (!isUnlocked) {
      setDecryptedContent(null);
    }
  }, [isUnlocked]);

  // Reset when item changes
  useEffect(() => {
    setDecryptedContent(null);
  }, [item?.key]);

  return (
    <main className="h-full flex flex-col">
      {/* Editor Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4">
          <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
            <span className="text-muted-foreground mr-1">FILE://</span>
            <span className="text-accent">{item?.key || "untitled.md"}</span>
          </Badge>
          {(!isEncrypted || fileUnlocked) && (
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="text-accent">&gt;</span>
              <span>
                MODIFIED:{" "}
                {item?.lastModified
                  ? new Date(item.lastModified).toLocaleDateString()
                  : "N/A"}
              </span>
              <span className="text-border">|</span>
              <span>SIZE: {formatFileSize(item?.size || 0)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Editor View */}
      {isEncrypted && !fileUnlocked ? (
        <LockedView item={item} onUnlock={handleUnlock} />
      ) : (
        <EditorView
          ref={editorRef}
          item={item}
          initialContent={fileUnlocked ? decryptedContent : null}
          isEncrypted={isEncrypted || false}
          onEncrypt={onEncrypt}
          onLock={handleLock}
          remainingTime={remainingTime}
          getDisplayTitle={getDisplayTitle}
          onNoteUpdated={onNoteUpdated}
          onNoteRenamed={onNoteRenamed}
          onTocUpdate={onTocUpdate}
        />
      )}
    </main>
  );
});

interface EditorViewProps {
  item: R2Item | null;
  initialContent: string | null;
  isEncrypted: boolean;
  onEncrypt: () => void;
  onLock: () => void;
  remainingTime: number;
  getDisplayTitle: (item: R2Item | null) => string;
  onNoteUpdated?: () => void;
  onNoteRenamed?: (oldKey: string, newKey: string) => void;
  onTocUpdate?: (toc: TocItem[]) => void;
}

type SaveStatus =
  | "pristine"
  | "saved"
  | "saving"
  | "unsaved"
  | "syncing"
  | "error"
  | "offline";

/**
 * Extract TOC from markdown content
 */
function extractToc(markdown: string): TocItem[] {
  // Remove code blocks to avoid matching # comments inside them as headings
  // Standard code blocks ``` ... ```
  let protectedMarkdown = markdown.replace(/```[\s\S]*?```/g, "");
  // Indented code blocks (4 spaces) could also be an issue but are harder to reliably regex without context.
  // For now, handling fenced code blocks solves the reported issue.

  const headingRegex = /^(#{1,6})\s+(.+)$/gm;
  const toc: TocItem[] = [];
  let match;

  while ((match = headingRegex.exec(protectedMarkdown)) !== null) {
    const rawTitle = match[2].trim();

    // Convert markdown links [text](url) to just text
    // This ensures the ID matches what BlockNoteEditor generates from rendered content
    const plainTitle = rawTitle.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

    toc.push({
      level: match[1].length,
      title: plainTitle,
      // Use Unicode property escapes to support Chinese and other non-ASCII characters
      // \p{L} matches any letter (including Chinese), \p{N} matches any number
      id: plainTitle
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .replace(/\s+/g, "-"),
    });
  }

  return toc;
}

// Status icon component
function StatusIcon({
  icon,
  className,
  style,
}: {
  icon: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  switch (icon) {
    case "check":
      return (
        <svg
          className={className}
          style={style}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5 13l4 4L19 7"
          />
        </svg>
      );
    case "spin":
      return (
        <svg
          className={`${className} animate-spin`}
          style={style}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
          />
        </svg>
      );
    case "dot":
      return (
        <svg
          className={className}
          style={style}
          fill="currentColor"
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
    case "error":
      return (
        <svg
          className={className}
          style={style}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      );
    default:
      return null;
  }
}

const EditorView = forwardRef<BlockNoteEditorMethods, EditorViewProps>(
  (
    {
      item,
      initialContent,
      isEncrypted,
      onEncrypt,
      onLock,
      remainingTime,
      getDisplayTitle,
      onNoteUpdated,
      onNoteRenamed,
      onTocUpdate,
    },
    ref,
  ) => {
    // Use a local ref if none provided, or sync with provided ref
    // However, since we are forwarding to BlockNoteEditor which also uses useImperativeHandle,
    // we can just pass 'ref' directly to BlockNoteEditor.
    // But wait, EditorView uses editorRef internally for setMarkdown etc.
    // So we need to ensure both internal usage and external ref work.
    const localRef = useRef<BlockNoteEditorMethods>(null);
    // Flag to track if we're in the initial loading phase
    const isInitialLoadRef = useRef(true);
    // Flag to track if we're renaming (to skip reloading content)
    const isRenamingRef = useRef(false);
    // Store the last saved content to compare against
    const savedContentRef = useRef<string>(defaultNewNoteContent);

    // Expose internal ref to parent ref
    useImperativeHandle(ref, () => ({
      getMarkdown: () => localRef.current?.getMarkdown() || "",
      setMarkdown: (md: string) => localRef.current?.setMarkdown(md),
      focus: () => localRef.current?.focus(),
      scrollToHeading: (id: string) => localRef.current?.scrollToHeading(id),
    }));

    const [content, setContent] = useState(defaultNewNoteContent);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>("pristine");
    const [isLoadingContent, setIsLoadingContent] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [title, setTitle] = useState("");

    const { syncSettings } = useSync();
    const { saveEncryptedContent } = useEncryptionSession();
    const { autoSaveEnabled, markUnsaved, markSaved } = useAutoSave();

    // Reset initial load flag when switching files
    useEffect(() => {
      isInitialLoadRef.current = true;
    }, [item?.key]);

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

      // Ensure content is saved before renaming to properly persist latest changes
      if (content !== savedContentRef.current) {
        try {
          setSaveStatus("saving");
          if (isEncrypted) {
            await saveEncryptedContent(item.key, content);
          } else {
            await invoke("save_note", { key: item.key, content });
          }
          savedContentRef.current = content;
          markSaved(item.key);
        } catch (err) {
          console.error("Save before rename failed:", err);
          setSaveStatus("error");
          // Abort rename if save fails to prevent data inconsistency
          setTitle(oldTitle);
          return;
        }
      }

      const lastSlash = item.key.lastIndexOf("/");
      const folderPath =
        lastSlash > 0 ? item.key.substring(0, lastSlash + 1) : "";
      const extension = isEncrypted ? ".md.enc" : ".md";
      const newKey = `${folderPath}${newTitle}${extension}`;

      try {
        await invoke("rename_note", { oldKey: item.key, newKey });
        // Set renaming flag to skip content reload
        isRenamingRef.current = true;
        // Update autosave context key tracking if needed, though markSaved above handles the old key
        onNoteRenamed?.(item.key, newKey);
      } catch (err) {
        console.error("Rename failed:", err);
        setTitle(oldTitle);
      }
    }, [item, title, isEncrypted, getDisplayTitle, onNoteRenamed]);

    const handleTitleKeyDown = useCallback((e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        (e.target as HTMLInputElement).blur();
      }
    }, []);

    // Load content
    useEffect(() => {
      const loadContent = async () => {
        if (!item || item.isFolder) {
          setContent(defaultNewNoteContent);
          savedContentRef.current = defaultNewNoteContent;
          setSaveStatus("pristine");
          setLoadError(null);
          onTocUpdate?.([]);
          return;
        }

        // If this is a rename operation, content is already correct
        if (isRenamingRef.current) {
          isRenamingRef.current = false;
          setSaveStatus("pristine");
          setLoadError(null);
          isInitialLoadRef.current = false;
          return;
        }

        // If we have pre-loaded content (decrypted), use it
        if (initialContent !== null) {
          setContent(initialContent);
          savedContentRef.current = initialContent;
          setSaveStatus("pristine");
          setLoadError(null);
          const toc = extractToc(initialContent);
          onTocUpdate?.(toc);
          // Allow editor to initialize, then enable change tracking
          requestAnimationFrame(() => {
            isInitialLoadRef.current = false;
          });
          return;
        }

        // Otherwise load from backend (for non-encrypted files)
        setIsLoadingContent(true);
        setLoadError(null);

        try {
          const noteContent = await invoke<string>("get_note_content", {
            key: item.key,
          });
          setContent(noteContent);
          savedContentRef.current = noteContent;
          setSaveStatus("pristine");

          // Extract and update TOC
          const toc = extractToc(noteContent);
          onTocUpdate?.(toc);

          // Allow editor to initialize, then enable change tracking
          requestAnimationFrame(() => {
            isInitialLoadRef.current = false;
          });
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : String(err);
          setLoadError(errorMsg);
          setContent(defaultNewNoteContent);
          setSaveStatus("offline");
          onTocUpdate?.([]);
          isInitialLoadRef.current = false;
        } finally {
          setIsLoadingContent(false);
        }
      };

      loadContent();
    }, [item?.key, initialContent, onTocUpdate]);

    // Save function - handles both encrypted and non-encrypted files
    const saveContent = useCallback(
      async (newContent: string) => {
        if (!item || item.isFolder) return;

        const autoUpload = syncSettings?.auto_upload_on_save ?? true;
        setSaveStatus(autoUpload ? "syncing" : "saving");

        try {
          if (isEncrypted) {
            await saveEncryptedContent(item.key, newContent);
          } else {
            await invoke("save_note", { key: item.key, content: newContent });
          }

          setSaveStatus("saved");
          // Update saved content reference
          savedContentRef.current = newContent;
          markSaved(item.key);
          console.log("Saved to R2:", item.key);
          onNoteUpdated?.();
        } catch (err) {
          console.error("Save failed:", err);
          setSaveStatus("error");
        }
      },
      [
        item,
        isEncrypted,
        syncSettings,
        saveEncryptedContent,
        onNoteUpdated,
        markSaved,
      ],
    );

    // Debounced save - 2 seconds for cloud drive mode
    const debouncedSave = useDebounce(saveContent, 2000);

    const handleContentChange = useCallback(
      (newContent: string) => {
        // Skip change handling during initial load to prevent false "unsaved" state
        if (isInitialLoadRef.current) {
          return;
        }

        setContent(newContent);

        // Compare with saved content to determine status
        // This is more accurate than comparing with last change
        if (newContent === savedContentRef.current) {
          // Content matches saved version - either pristine or saved
          setSaveStatus(saveStatus === "pristine" ? "pristine" : "saved");
        } else {
          setSaveStatus("unsaved");
        }

        // Extract and update TOC on content change
        const toc = extractToc(newContent);
        onTocUpdate?.(toc);

        if (autoSaveEnabled) {
          // Auto save mode: use debounced save
          debouncedSave(newContent);
        } else {
          // Manual save mode: mark as unsaved
          if (item && newContent !== savedContentRef.current) {
            markUnsaved(item.key, newContent);
          }
        }
      },
      [
        debouncedSave,
        onTocUpdate,
        autoSaveEnabled,
        item,
        markUnsaved,
        saveStatus,
      ],
    );

    // Keyboard shortcut: Cmd+S to save
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "s") {
          e.preventDefault();
          if (saveStatus === "unsaved" && item) {
            saveContent(content);
          }
        }
      };

      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }, [content, saveContent, saveStatus, item]);

    const getSaveStatusDisplay = () => {
      switch (saveStatus) {
        case "pristine":
          return null; // Don't show status indicator on initial load
        case "saved":
          return {
            text: "Saved",
            color: "text-green-500",
            icon: "check",
          };
        case "saving":
          return {
            text: "Saving...",
            color: "text-accent",
            icon: "spin",
          };
        case "syncing":
          return {
            text: "Syncing...",
            color: "text-accent",
            icon: "spin",
          };
        case "unsaved":
          return {
            text: "Unsaved",
            color: "text-yellow-500",
            icon: "dot",
          };
        case "error":
          return {
            text: "Save Failed",
            color: "text-destructive",
            icon: "error",
          };
        case "offline":
          return {
            text: "Offline",
            color: "text-yellow-500",
            icon: "dot",
          };
      }
    };

    const statusDisplay = getSaveStatusDisplay();

    // Format remaining time as MM:SS
    const formatRemainingTime = (seconds: number) => {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return `${mins}:${secs.toString().padStart(2, "0")}`;
    };

    return (
      <Card className="flex-1 flex flex-col min-h-0">
        {/* Title Header */}
        <div className="px-8 pt-6 pb-4 flex items-center justify-between border-b">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {isEncrypted && (
              <Unlock className="w-5 h-5 flex-shrink-0 text-accent" />
            )}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
              className="flex-1 min-w-0 bg-transparent font-sans text-2xl font-bold focus:outline-none tracking-tight text-foreground"
              placeholder="Untitled"
            />
          </div>

          {/* Right side: status + actions */}
          <div className="flex items-center gap-3 flex-shrink-0 ml-4">
            {/* Save status - only show if not pristine */}
            {statusDisplay && (
              <span
                className={`flex items-center gap-1.5 text-xs ${statusDisplay.color}`}
              >
                <StatusIcon icon={statusDisplay.icon} className="w-3 h-3" />
                <span>{statusDisplay.text}</span>
              </span>
            )}

            {/* Encrypted file: show timer and lock button */}
            {isEncrypted && (
              <>
                {remainingTime > 0 && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {formatRemainingTime(remainingTime)}
                  </Badge>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onLock}
                  className="text-yellow-500 hover:text-yellow-600"
                >
                  <Lock className="w-3.5 h-3.5 mr-1.5" />
                  Lock
                </Button>
              </>
            )}

            {/* Normal file: show encrypt button */}
            {!isEncrypted && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onEncrypt}
                className="text-muted-foreground"
              >
                <Lock className="w-3.5 h-3.5 mr-1.5" />
                Encrypt
              </Button>
            )}
          </div>
        </div>

        {/* Editor */}
        <div className="flex-1 min-h-0 overflow-visible relative">
          {isLoadingContent ? (
            <div className="absolute inset-0 flex items-center justify-center bg-card">
              <div className="flex flex-col items-center gap-3">
                <RefreshCw className="w-8 h-8 animate-spin text-accent" />
                <span className="text-sm text-muted-foreground">
                  Loading note...
                </span>
              </div>
            </div>
          ) : loadError ? (
            <div className="absolute inset-0 flex items-center justify-center bg-card">
              <div className="flex flex-col items-center gap-3 max-w-md text-center px-4">
                <AlertTriangle className="w-8 h-8 text-yellow-500" />
                <span className="text-sm text-muted-foreground">
                  Failed to load note
                </span>
                <span className="text-xs text-muted-foreground">
                  {loadError}
                </span>
              </div>
            </div>
          ) : (
            <BlockNoteEditor
              ref={localRef}
              markdown={content}
              onChange={handleContentChange}
              placeholder="Start writing your note..."
            />
          )}
        </div>
      </Card>
    );
  },
);

interface LockedViewProps {
  item: R2Item | null;
  onUnlock: (decryptedContent: string) => void;
}

function LockedView({ item, onUnlock }: LockedViewProps) {
  const displayName = item?.name.replace(".md.enc", "") || "Encrypted Note";
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const { unlockSession, getDecryptedContent, isUnlocked } =
    useEncryptionSession();

  // Try to auto-decrypt if session is already unlocked
  useEffect(() => {
    const tryAutoDecrypt = async () => {
      if (!item || !isUnlocked) return;

      setIsUnlocking(true);
      setUnlockError(null);

      try {
        const decryptedContent = await getDecryptedContent(item.key);
        onUnlock(decryptedContent);
      } catch (err) {
        console.log("Auto-decrypt failed, waiting for password input");
      } finally {
        setIsUnlocking(false);
      }
    };

    tryAutoDecrypt();
  }, [item?.key, isUnlocked, getDecryptedContent, onUnlock]);

  const handleUnlock = async () => {
    if (!item || !password.trim()) return;

    setIsUnlocking(true);
    setUnlockError(null);

    try {
      await unlockSession(password);
      const decryptedContent = await getDecryptedContent(item.key);
      onUnlock(decryptedContent);
      setPassword("");
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      if (
        errorMsg.includes("invalid") ||
        errorMsg.includes("decrypt") ||
        errorMsg.includes("Decryption failed")
      ) {
        setUnlockError("Incorrect password. Please try again.");
      } else {
        setUnlockError(errorMsg);
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleUnlock();
    }
  };

  return (
    <Card className="flex-1 overflow-hidden flex flex-col">
      <div className="px-8 pt-8 pb-4 border-b">
        <div className="flex items-center gap-3">
          <Lock className="w-8 h-8 text-yellow-500" />
          <span className="flex-1 font-sans text-3xl font-bold tracking-tight text-foreground">
            {displayName}
          </span>
        </div>
        <div className="flex items-center gap-4 mt-4 text-xs text-muted-foreground">
          <span className="text-yellow-500">ENCRYPTED</span>
          <span className="text-border">//</span>
          <span>
            MODIFIED:{" "}
            {item?.lastModified
              ? new Date(item.lastModified).toLocaleDateString()
              : "N/A"}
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

          <h3 className="text-lg font-semibold mb-2 text-foreground">
            This note is encrypted
          </h3>
          <p className="text-sm mb-6 text-muted-foreground">
            Enter your password to view and edit the content
          </p>

          {/* Password Input */}
          <div className="relative mb-4">
            <Input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter password"
              autoFocus
              className={`pr-12 ${unlockError ? "border-destructive" : ""}`}
              disabled={isUnlocking}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-0 top-0 h-full"
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </Button>
          </div>

          {/* Error Message */}
          {unlockError && (
            <div className="mb-4 px-4 py-2 rounded-lg text-sm bg-destructive/15 text-destructive border border-destructive">
              {unlockError}
            </div>
          )}

          {/* Unlock Button */}
          <Button
            onClick={handleUnlock}
            disabled={isUnlocking || !password.trim()}
            className="w-full"
          >
            {isUnlocking ? "Decrypting..." : "Unlock"}
          </Button>

          <p className="text-xs mt-6 text-muted-foreground">
            Once unlocked, all encrypted notes will be accessible for a limited
            time.
          </p>
        </div>
      </div>
    </Card>
  );
}
