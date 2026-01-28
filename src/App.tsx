/**
 * R2.DRIVE Main Application
 *
 * Handles app initialization, onboarding flow, and main interface.
 * Requirements: 12.1-12.6
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Sidebar,
  RightPanel,
  SettingsModal,
  EncryptModal,
  ConfirmDialog,
  OnboardingScreen,
  UploadProgressModal,
  type UploadFile,
} from "./components";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { PreviewArea } from "./components/PreviewArea";
import { type MarkdownPreviewRef } from "./components/previews/MarkdownPreview";
import type { R2Item, TocItem } from "./types";
import { useEncryption } from "./hooks/useEncryption";
import { useAppState } from "./hooks/useAppState";
import { useAutoSave } from "./contexts/AutoSaveContext";
import { useEncryptionSession } from "./contexts/EncryptionSessionContext";
import { ChevronLeft, ChevronRight, RefreshCw, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// Panel size constraints
const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 400;
const DEFAULT_SIDEBAR_WIDTH = 300;

const MIN_RIGHT_PANEL_WIDTH = 180;
const MAX_RIGHT_PANEL_WIDTH = 400;
const DEFAULT_RIGHT_PANEL_WIDTH = 260;

function App() {
  const { appState, error, retry, reconfigure } = useAppState();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [encryptModalOpen, setEncryptModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<R2Item | null>(null);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
  const [toc, setToc] = useState<TocItem[]>([]);

  // Auto-save state for file switching
  const [isSavingBeforeSwitch, setIsSavingBeforeSwitch] = useState(false);

  // Panel state
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [rightPanelWidth, setRightPanelWidth] = useState(
    DEFAULT_RIGHT_PANEL_WIDTH,
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);

  // Delete confirmation dialog state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    item: R2Item | null;
  }>({ isOpen: false, item: null });

  // Upload progress state
  const [uploadState, setUploadState] = useState<{
    isOpen: boolean;
    files: UploadFile[];
    currentIndex: number;
  }>({ isOpen: false, files: [], currentIndex: 0 });

  // Refs for smooth dragging (avoid re-renders during drag)
  const containerRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<MarkdownPreviewRef>(null);
  const isDraggingLeftRef = useRef(false);
  const isDraggingRightRef = useRef(false);

  const { encryptNote } = useEncryption();
  const { hasUnsavedChanges, getUnsavedContent, markSaved } =
    useAutoSave();
  const { saveEncryptedContent } = useEncryptionSession();

  // Handle resize drag - optimized with refs to avoid re-renders
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const containerRect = containerRef.current.getBoundingClientRect();

      if (isDraggingLeftRef.current && sidebarRef.current) {
        const newWidth = Math.min(
          MAX_SIDEBAR_WIDTH,
          Math.max(MIN_SIDEBAR_WIDTH, e.clientX - containerRect.left - 12),
        );
        sidebarRef.current.style.width = `${newWidth}px`;
      }

      if (isDraggingRightRef.current && rightPanelRef.current) {
        const newWidth = Math.min(
          MAX_RIGHT_PANEL_WIDTH,
          Math.max(MIN_RIGHT_PANEL_WIDTH, containerRect.right - e.clientX - 12),
        );
        rightPanelRef.current.style.width = `${newWidth}px`;
      }
    };

    const handleMouseUp = () => {
      if (isDraggingLeftRef.current && sidebarRef.current) {
        const finalWidth =
          parseInt(sidebarRef.current.style.width) || DEFAULT_SIDEBAR_WIDTH;
        setSidebarWidth(finalWidth);
      }
      if (isDraggingRightRef.current && rightPanelRef.current) {
        const finalWidth =
          parseInt(rightPanelRef.current.style.width) ||
          DEFAULT_RIGHT_PANEL_WIDTH;
        setRightPanelWidth(finalWidth);
      }

      isDraggingLeftRef.current = false;
      isDraggingRightRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  // Start dragging handlers
  const startDraggingLeft = useCallback(() => {
    isDraggingLeftRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const startDraggingRight = useCallback(() => {
    isDraggingRightRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const showToast = (message: string) => {
    toast(message);
  };

  const handleEncrypt = () => {
    setEncryptModalOpen(true);
  };

  /**
   * Handle file selection with auto-save check.
   * When current file has unsaved changes, save the file before switching.
   */
  const handleSelectItem = useCallback(
    async (newItem: R2Item | null) => {
      // If no current item, just switch
      if (!selectedItem) {
        setSelectedItem(newItem);
        return;
      }

      // Check if current file has unsaved changes
      if (hasUnsavedChanges(selectedItem.key)) {
        const unsavedContent = getUnsavedContent(selectedItem.key);
        if (unsavedContent) {
          // Show saving indicator
          setIsSavingBeforeSwitch(true);

          try {
            // Save the current file
            if (selectedItem.isEncrypted) {
              await saveEncryptedContent(selectedItem.key, unsavedContent);
            } else {
              await invoke("save_note", {
                key: selectedItem.key,
                content: unsavedContent,
              });
            }

            // Mark as saved and switch to new item
            markSaved(selectedItem.key);
            setSelectedItem(newItem);
            setSidebarRefreshKey((k) => k + 1);
          } catch (err) {
            console.error("Save before switch failed:", err);
            showToast("SAVE FAILED");
            // Still switch to allow user to proceed
            setSelectedItem(newItem);
          } finally {
            setIsSavingBeforeSwitch(false);
          }
          return;
        }
      }

      // No unsaved changes, just switch
      setSelectedItem(newItem);
    },
    [
      selectedItem,
      hasUnsavedChanges,
      getUnsavedContent,
      markSaved,
      saveEncryptedContent,
    ],
  );

  /**
   * Handle TOC updates from MarkdownPreview
   */
  const handleTocUpdate = useCallback((newToc: TocItem[]) => {
    setToc(newToc);
  }, []);

  /**
   * Create a new note with a unique name
   * If a folder is selected, create the note inside that folder
   * If a file inside a folder is selected, create the note in the same folder
   */
  const handleCreateNote = useCallback(async () => {
    try {
      // Generate a unique filename with 4 random characters
      const randomSuffix = Math.random().toString(36).substring(2, 6);
      const fileName = `untitled-${randomSuffix}.md`;

      // Determine the folder path based on selected item
      let folderPath = "";
      if (selectedItem) {
        if (selectedItem.isFolder) {
          // Selected item is a folder, create inside it
          folderPath = selectedItem.key;
        } else {
          // Selected item is a file, check if it's in a folder
          const lastSlash = selectedItem.key.lastIndexOf("/");
          if (lastSlash > 0) {
            folderPath = selectedItem.key.substring(0, lastSlash + 1);
          }
        }
      }

      const newKey = folderPath + fileName;
      const initialContent = `# New Note\n\nStart writing here...`;

      // Save the new note to R2
      await invoke("save_note", { key: newKey, content: initialContent });

      // Create the new item and select it
      const newItem: R2Item = {
        key: newKey,
        name: fileName,
        isFolder: false,
        isEncrypted: false,
      };

      setSelectedItem(newItem);
      setSidebarRefreshKey((k) => k + 1);
      showToast("NOTE CREATED");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create note";
      showToast(msg);
    }
  }, [selectedItem]);

  /**
   * Create a new folder
   */
  const handleCreateFolder = useCallback(async () => {
    try {
      // Generate a unique folder name with 4 random characters
      const randomSuffix = Math.random().toString(36).substring(2, 6);
      const folderPath = `folder-${randomSuffix}/`;

      // Create the folder in R2
      await invoke("create_folder", { folderPath });

      setSidebarRefreshKey((k) => k + 1);
      showToast("FOLDER CREATED");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to create folder";
      showToast(msg);
    }
  }, []);

  /**
   * Handle file upload
   * Opens file dialog and uploads selected files with progress tracking
   * If a folder is selected, upload files to that folder
   */
  const handleUpload = useCallback(async () => {
    try {
      // Open file dialog to select files
      const selected = await open({
        multiple: true,
        title: "Select files to upload",
      });

      if (!selected || (Array.isArray(selected) && selected.length === 0)) {
        return;
      }

      // Determine the target folder based on selected item
      let targetFolder = "";
      if (selectedItem) {
        if (selectedItem.isFolder) {
          targetFolder = selectedItem.key;
        } else {
          const lastSlash = selectedItem.key.lastIndexOf("/");
          if (lastSlash > 0) {
            targetFolder = selectedItem.key.substring(0, lastSlash + 1);
          }
        }
      }

      const filePaths = Array.isArray(selected) ? selected : [selected];

      // Initialize upload state with all files as pending
      const uploadFiles: UploadFile[] = filePaths.map((path) => ({
        name: path.split("/").pop() || path,
        path,
        status: "pending" as const,
      }));

      setUploadState({
        isOpen: true,
        files: uploadFiles,
        currentIndex: 0,
      });

      // Upload files one by one
      for (let i = 0; i < filePaths.length; i++) {
        const filePath = filePaths[i];

        // Update current file to uploading
        setUploadState((prev) => ({
          ...prev,
          currentIndex: i,
          files: prev.files.map((f, idx) =>
            idx === i ? { ...f, status: "uploading" as const } : f,
          ),
        }));

        try {
          await invoke("upload_file", { filePath, targetFolder });

          // Mark as completed
          setUploadState((prev) => ({
            ...prev,
            files: prev.files.map((f, idx) =>
              idx === i ? { ...f, status: "completed" as const } : f,
            ),
          }));
        } catch (err) {
          // Mark as error
          const errorMsg = err instanceof Error ? err.message : "Failed";
          setUploadState((prev) => ({
            ...prev,
            files: prev.files.map((f, idx) =>
              idx === i
                ? { ...f, status: "error" as const, error: errorMsg }
                : f,
            ),
          }));
        }
      }

      // Refresh sidebar after all uploads
      setSidebarRefreshKey((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      showToast(msg);
      setUploadState({ isOpen: false, files: [], currentIndex: 0 });
    }
  }, [selectedItem]);

  /**
   * Handle note rename from Editor
   */
  const handleNoteRenamed = useCallback((oldKey: string, newKey: string) => {
    // Update selected item with new key
    setSelectedItem((prev) => {
      if (prev && prev.key === oldKey) {
        const newName = newKey.split("/").pop() || newKey;
        return {
          ...prev,
          key: newKey,
          name: newName,
        };
      }
      return prev;
    });
    // Refresh sidebar to show updated filename
    setSidebarRefreshKey((k) => k + 1);
  }, []);

  /**
   * Handle encryption confirmation.
   * Uses global password (already set or just set in modal).
   */
  const handleConfirmEncrypt = useCallback(async () => {
    if (!selectedItem) return;

    try {
      await encryptNote(selectedItem.key);
      setEncryptModalOpen(false);
      showToast("NOTE ENCRYPTED");
      // Update selected item to reflect encrypted state
      setSelectedItem((prev) =>
        prev
          ? {
              ...prev,
              key: prev.key + ".enc",
              name: prev.name + ".enc",
              isEncrypted: true,
            }
          : null,
      );
      // Refresh sidebar to show updated file
      setSidebarRefreshKey((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Encryption failed";
      showToast(msg);
    }
  }, [selectedItem, encryptNote]);

  /**
   * Handle note updates (e.g., after save)
   */
  const handleNoteUpdated = useCallback(() => {
    setSidebarRefreshKey((k) => k + 1);
  }, []);

  /**
   * Handle file delete - show confirmation dialog
   */
  const handleDelete = useCallback((item: R2Item) => {
    setDeleteConfirm({ isOpen: true, item });
  }, []);

  /**
   * Actually perform the delete after confirmation
   */
  const performDelete = useCallback(async () => {
    if (!deleteConfirm.item) return;

    const item = deleteConfirm.item;

    try {
      await invoke("delete_file", { key: item.key });

      // Clear selection if deleted item was selected
      if (selectedItem?.key === item.key) {
        setSelectedItem(null);
        setToc([]);
      }

      setSidebarRefreshKey((k) => k + 1);
      showToast("FILE DELETED");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      showToast(msg);
    } finally {
      setDeleteConfirm({ isOpen: false, item: null });
    }
  }, [deleteConfirm.item, selectedItem]);

  /**
   * Handle file export
   */
  const handleExport = useCallback(async (item: R2Item) => {
    try {
      await invoke("download_file", { key: item.key });
      showToast("FILE EXPORTED");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Export failed";
      showToast(msg);
    }
  }, []);

  /**
   * Handle file share (placeholder)
   */
  const handleShare = useCallback((_item: R2Item) => {
    showToast("SHARE NOT IMPLEMENTED");
  }, []);

  // Loading state
  if (appState === "loading") {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="h-12 w-12 animate-spin text-accent" />
          <span className="text-sm text-muted-foreground">Loading...</span>
        </div>
      </div>
    );
  }

  // Onboarding state - show setup screen
  if (appState === "onboarding") {
    return <OnboardingScreen onComplete={retry} />;
  }

  // Connecting state
  if (appState === "connecting") {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="h-12 w-12 animate-spin text-accent" />
          <span className="text-sm text-muted-foreground">
            Connecting to R2...
          </span>
        </div>
      </div>
    );
  }

  // Error state - show error with retry/reconfigure options
  if (appState === "error") {
    return (
      <div className="h-screen flex items-center justify-center p-8 bg-background">
        <div className="max-w-md text-center">
          <div className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center bg-destructive/15 border border-destructive">
            <AlertTriangle className="h-10 w-10 text-destructive" />
          </div>

          <h2 className="text-xl font-bold mb-2 text-foreground">
            Connection Failed
          </h2>

          <p className="text-sm mb-4 text-muted-foreground">
            Unable to connect to your R2 storage.
          </p>

          {error && (
            <div className="mb-6 px-4 py-3 rounded-lg text-sm text-left bg-destructive/15 text-destructive border border-destructive">
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={retry}
              className="flex-1"
            >
              Retry
            </Button>
            <Button
              onClick={reconfigure}
              className="flex-1"
            >
              Reconfigure
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Ready state - show main interface with resizable panels
  return (
    <div className="font-sans h-screen overflow-hidden select-none bg-background">
      <div ref={containerRef} className="h-full flex p-3 gap-0">
        {/* Sidebar */}
        <div
          ref={sidebarRef}
          className={`flex-shrink-0 overflow-hidden ${sidebarCollapsed ? 'transition-all duration-200' : ''}`}
          style={{ width: sidebarCollapsed ? 0 : sidebarWidth }}
        >
          {!sidebarCollapsed && (
            <Sidebar
              refreshTrigger={sidebarRefreshKey}
              onOpenSettings={() => setSettingsOpen(true)}
              onSelectItem={handleSelectItem}
              selectedItemKey={selectedItem?.key || null}
              onCreateNote={handleCreateNote}
              onCreateFolder={handleCreateFolder}
              onUpload={handleUpload}
            />
          )}
        </div>

        {/* Left Resize Handle + Collapse Button */}
        <div className="flex-shrink-0 flex items-center relative">
          {/* Collapse/Expand Button */}
          <Button
            variant="outline"
            size="icon"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="absolute z-10 h-6 w-6 rounded-full transition-all hover:scale-110"
            style={{ left: sidebarCollapsed ? "4px" : "-8px" }}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-3 w-3" />
            ) : (
              <ChevronLeft className="h-3 w-3" />
            )}
          </Button>

          {/* Resize Handle */}
          {!sidebarCollapsed && (
            <div
              className="w-3 h-full flex items-center justify-center cursor-col-resize group"
              onMouseDown={startDraggingLeft}
            >
              <div className="w-1 h-16 rounded-full bg-border transition-colors group-hover:bg-accent" />
            </div>
          )}
        </div>

        {/* Main Content Area (Preview) */}
        <div className="flex-1 min-w-0">
          <PreviewArea
            ref={previewRef}
            selectedItem={selectedItem}
            onEncrypt={handleEncrypt}
            onNoteUpdated={handleNoteUpdated}
            onNoteRenamed={handleNoteRenamed}
            onTocUpdate={handleTocUpdate}
          />
        </div>

        {/* Right Resize Handle + Collapse Button */}
        <div className="flex-shrink-0 flex items-center relative">
          {/* Resize Handle */}
          {!rightPanelCollapsed && (
            <div
              className="w-3 h-full flex items-center justify-center cursor-col-resize group"
              onMouseDown={startDraggingRight}
            >
              <div className="w-1 h-16 rounded-full bg-border transition-colors group-hover:bg-accent" />
            </div>
          )}

          {/* Collapse/Expand Button */}
          <Button
            variant="outline"
            size="icon"
            onClick={() => setRightPanelCollapsed(!rightPanelCollapsed)}
            className="absolute z-10 h-6 w-6 rounded-full transition-all hover:scale-110"
            style={{ right: rightPanelCollapsed ? "4px" : "-8px" }}
            title={rightPanelCollapsed ? "Expand panel" : "Collapse panel"}
          >
            {rightPanelCollapsed ? (
              <ChevronLeft className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </Button>
        </div>

        {/* Right Panel */}
        <div
          ref={rightPanelRef}
          className={`flex-shrink-0 overflow-hidden ${rightPanelCollapsed ? 'transition-all duration-200' : ''}`}
          style={{ width: rightPanelCollapsed ? 0 : rightPanelWidth }}
        >
          {!rightPanelCollapsed && (
            <RightPanel
              selectedItem={selectedItem}
              toc={toc}
              onDelete={handleDelete}
              onExport={handleExport}
              onShare={handleShare}
              onTocClick={(id) => previewRef.current?.scrollToHeading(id)}
            />
          )}
        </div>
      </div>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      <EncryptModal
        isOpen={encryptModalOpen}
        onClose={() => setEncryptModalOpen(false)}
        onConfirm={handleConfirmEncrypt}
        fileName={selectedItem?.key || "untitled.md"}
      />

      <Toaster position="bottom-center" />

      {/* Auto Saving Overlay */}
      {isSavingBeforeSwitch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="flex items-center gap-3 px-6 py-4 rounded-xl bg-card border">
            <RefreshCw className="h-5 w-5 animate-spin text-accent" />
            <span className="text-sm text-foreground">
              Auto saving...
            </span>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={() => setDeleteConfirm({ isOpen: false, item: null })}
        onConfirm={performDelete}
        title="Delete File"
        message={`Delete "${deleteConfirm.item?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />

      {/* Upload Progress Modal */}
      <UploadProgressModal
        isOpen={uploadState.isOpen}
        onClose={() =>
          setUploadState({ isOpen: false, files: [], currentIndex: 0 })
        }
        files={uploadState.files}
        currentIndex={uploadState.currentIndex}
        totalFiles={uploadState.files.length}
      />
    </div>
  );
}

export default App;
