import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Plus,
  FolderPlus,
  Folder,
  Search,
  Lock,
  Unlock,
  Settings,
  Pencil,
  Trash2,
  Upload,
  FileText,
  FileCode,
  FileImage,
  FileJson,
  File,
  Check,
  X,
  ChevronRight,
  RefreshCw,
  Cloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { useNotes, type R2Object } from "@/hooks/useNotes";
import type { R2Item } from "@/types";
import { getFileCategory } from "@/types";
import { useEncryptionSession } from "@/contexts/EncryptionSessionContext";
import { useAutoSave } from "@/contexts/AutoSaveContext";

/**
 * Transforms R2Object[] from the backend into R2Item[] for the UI
 */
function transformR2ObjectsToItems(objects: R2Object[]): R2Item[] {
  const items: R2Item[] = [];
  const folderKeys = new Set<string>();

  objects.forEach((obj) => {
    const key = obj.key;
    const lastSlash = key.lastIndexOf("/");
    if (lastSlash > 0) {
      const folderPath = key.substring(0, lastSlash + 1);
      folderKeys.add(folderPath);
    }
    if (obj.is_folder) {
      folderKeys.add(key.endsWith("/") ? key : `${key}/`);
    }
  });

  folderKeys.forEach((folderKey) => {
    const name =
      folderKey.slice(0, -1).split("/").pop() || folderKey.slice(0, -1);
    items.push({ key: folderKey, name, isFolder: true, isEncrypted: false });
  });

  objects.forEach((obj) => {
    if (!obj.is_folder) {
      const name = obj.key.split("/").pop() || obj.key;
      items.push({
        key: obj.key,
        name,
        isFolder: false,
        isEncrypted: obj.key.endsWith(".enc"),
        size: obj.size,
        lastModified: obj.last_modified || undefined,
      });
    }
  });

  return items;
}

function parseR2Structure(items: R2Item[]) {
  const folders = items.filter((item) => item.isFolder);
  const files = items.filter((item) => !item.isFolder);
  const filesByFolder: Record<string, R2Item[]> = { "": [] };

  folders.forEach((folder) => {
    filesByFolder[folder.key] = [];
  });

  files.forEach((file) => {
    const lastSlash = file.key.lastIndexOf("/");
    const parentFolder =
      lastSlash > 0 ? file.key.substring(0, lastSlash + 1) : "";
    if (filesByFolder[parentFolder]) {
      filesByFolder[parentFolder].push(file);
    } else {
      filesByFolder[""].push(file);
    }
  });

  return { folders, filesByFolder };
}

interface SidebarProps {
  onOpenSettings: () => void;
  onSelectItem: (item: R2Item | null) => void;
  selectedItemKey: string | null;
  onCreateNote?: () => void;
  onCreateFolder?: () => void;
  onUpload?: () => void;
  refreshTrigger?: number;
}

export function Sidebar({
  onOpenSettings,
  onSelectItem,
  selectedItemKey,
  onCreateNote,
  onUpload,
  refreshTrigger,
}: SidebarProps) {
  const [openFolders, setOpenFolders] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const { unsavedCount, saveStatus, saveAllUnsaved } = useAutoSave();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [createFolderError, setCreateFolderError] = useState<string | null>(
    null,
  );
  const newFolderInputRef = useRef<HTMLInputElement>(null);
  const [renamingFolderKey, setRenamingFolderKey] = useState<string | null>(
    null,
  );
  const [renameFolderName, setRenameFolderName] = useState("");
  const [renameFolderError, setRenameFolderError] = useState<string | null>(
    null,
  );
  const renameFolderInputRef = useRef<HTMLInputElement>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    type: "file" | "folder";
    item: R2Item | null;
    fileCount?: number;
  }>({ isOpen: false, type: "file", item: null });

  const { notes, isLoading, isRefreshing, error, listNotes, createFolder } =
    useNotes();
  const showRefreshingIndicator = isManualRefreshing || isRefreshing;

  useEffect(() => {
    listNotes();
  }, [listNotes]);

  const prevRefreshTrigger = useRef(refreshTrigger);
  useEffect(() => {
    if (
      refreshTrigger !== undefined &&
      refreshTrigger !== prevRefreshTrigger.current
    ) {
      prevRefreshTrigger.current = refreshTrigger;
      listNotes(true);
    }
  }, [refreshTrigger, listNotes]);

  const r2Items = useMemo(() => transformR2ObjectsToItems(notes), [notes]);
  const { folders, filesByFolder } = useMemo(
    () => parseR2Structure(r2Items),
    [r2Items],
  );

  const folderExists = useCallback(
    (name: string, excludeKey?: string) => {
      const normalizedName = name.toLowerCase().trim();
      return folders.some(
        (f) => f.name.toLowerCase() === normalizedName && f.key !== excludeKey,
      );
    },
    [folders],
  );

  const hasInitializedFolders = useRef(false);
  useEffect(() => {
    if (folders.length > 0 && !hasInitializedFolders.current) {
      setOpenFolders([folders[0].key]);
      hasInitializedFolders.current = true;
    }
  }, [folders]);

  useEffect(() => {
    if (isCreatingFolder && newFolderInputRef.current) {
      newFolderInputRef.current.focus();
    }
  }, [isCreatingFolder]);

  useEffect(() => {
    if (renamingFolderKey && renameFolderInputRef.current) {
      renameFolderInputRef.current.focus();
      renameFolderInputRef.current.select();
    }
  }, [renamingFolderKey]);

  const filteredFilesByFolder = useMemo(() => {
    if (!searchQuery.trim()) return filesByFolder;
    const query = searchQuery.toLowerCase();
    const filtered: Record<string, R2Item[]> = {};
    Object.entries(filesByFolder).forEach(([folderKey, files]) => {
      const matchingFiles = files.filter(
        (file) =>
          file.name.toLowerCase().includes(query) ||
          file.key.toLowerCase().includes(query),
      );
      if (matchingFiles.length > 0) {
        filtered[folderKey] = matchingFiles;
      }
    });
    return filtered;
  }, [filesByFolder, searchQuery]);

  const toggleFolder = (folderKey: string) => {
    setOpenFolders((prev) =>
      prev.includes(folderKey)
        ? prev.filter((key) => key !== folderKey)
        : [...prev, folderKey],
    );
  };

  const handleItemClick = (item: R2Item) => {
    if (item.isFolder) {
      toggleFolder(item.key);
      onSelectItem(item);
    } else {
      onSelectItem(item);
    }
  };

  const handleNewFolderClick = () => {
    setIsCreatingFolder(true);
    setNewFolderName("");
    setCreateFolderError(null);
  };

  const handleNewFolderNameChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const value = e.target.value;
    setNewFolderName(value);
    if (value.trim() && folderExists(value)) {
      setCreateFolderError("Folder already exists");
    } else if (value.includes("/")) {
      setCreateFolderError("Invalid character: /");
    } else {
      setCreateFolderError(null);
    }
  };

  const handleCreateFolder = async () => {
    const trimmedName = newFolderName.trim();
    if (!trimmedName) {
      setIsCreatingFolder(false);
      return;
    }
    if (folderExists(trimmedName)) {
      setCreateFolderError("Folder already exists");
      return;
    }
    if (trimmedName.includes("/")) {
      setCreateFolderError("Invalid character: /");
      return;
    }
    try {
      await createFolder(trimmedName);
      setIsCreatingFolder(false);
      setNewFolderName("");
      setCreateFolderError(null);
    } catch (err) {
      setCreateFolderError(
        err instanceof Error ? err.message : "Failed to create folder",
      );
    }
  };

  const handleCancelNewFolder = () => {
    setIsCreatingFolder(false);
    setNewFolderName("");
    setCreateFolderError(null);
  };

  const handleNewFolderKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCreateFolder();
    } else if (e.key === "Escape") {
      handleCancelNewFolder();
    }
  };

  const handleRenameFolderNameChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const value = e.target.value;
    setRenameFolderName(value);
    if (value.trim() && folderExists(value, renamingFolderKey || undefined)) {
      setRenameFolderError("Folder already exists");
    } else if (value.includes("/")) {
      setRenameFolderError("Invalid character: /");
    } else {
      setRenameFolderError(null);
    }
  };

  const handleConfirmRename = async () => {
    if (!renamingFolderKey) return;
    const trimmedName = renameFolderName.trim();
    const oldFolder = folders.find((f) => f.key === renamingFolderKey);
    if (!trimmedName || !oldFolder) {
      setRenamingFolderKey(null);
      return;
    }
    if (trimmedName === oldFolder.name) {
      setRenamingFolderKey(null);
      return;
    }
    if (folderExists(trimmedName, renamingFolderKey)) {
      setRenameFolderError("Folder already exists");
      return;
    }
    if (trimmedName.includes("/")) {
      setRenameFolderError("Invalid character: /");
      return;
    }
    try {
      const oldPrefix = renamingFolderKey;
      const newPrefix = `${trimmedName}/`;
      const filesInFolder = filesByFolder[oldPrefix] || [];
      for (const file of filesInFolder) {
        const newKey = file.key.replace(oldPrefix, newPrefix);
        await invoke("rename_note", { oldKey: file.key, newKey });
      }
      await invoke("delete_file", { key: `${oldPrefix}.keep` });
      await createFolder(trimmedName);
      setRenamingFolderKey(null);
      setRenameFolderName("");
      setRenameFolderError(null);
      await listNotes(true);
    } catch (err) {
      setRenameFolderError(
        err instanceof Error ? err.message : "Failed to rename folder",
      );
    }
  };

  const handleCancelRename = () => {
    setRenamingFolderKey(null);
    setRenameFolderName("");
    setRenameFolderError(null);
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleConfirmRename();
    } else if (e.key === "Escape") {
      handleCancelRename();
    }
  };

  const performFolderDelete = async () => {
    if (!deleteConfirm.item || deleteConfirm.type !== "folder") return;
    const folder = deleteConfirm.item;
    const filesInFolder = filesByFolder[folder.key] || [];
    try {
      for (const file of filesInFolder) {
        await invoke("delete_file", { key: file.key });
      }
      await invoke("delete_file", { key: `${folder.key}.keep` });
      await listNotes(true);
    } catch (err) {
      console.error("Failed to delete folder:", err);
    } finally {
      setDeleteConfirm({ isOpen: false, type: "file", item: null });
    }
  };

  const handleFileRename = async (oldKey: string, newKey: string) => {
    await invoke("rename_note", { oldKey, newKey });
    await listNotes(true);
    if (selectedItemKey === oldKey) {
      const newName = newKey.split("/").pop() || newKey;
      onSelectItem({
        key: newKey,
        name: newName,
        isFolder: false,
        isEncrypted: newKey.endsWith(".enc"),
      });
    }
  };

  const handleFileDelete = async (key: string) => {
    const item = r2Items.find((i) => i.key === key);
    if (!item) return;
    setDeleteConfirm({ isOpen: true, type: "file", item });
  };

  const performFileDelete = async () => {
    if (!deleteConfirm.item || deleteConfirm.type !== "file") return;
    const key = deleteConfirm.item.key;
    try {
      await invoke("delete_file", { key });
      await listNotes(true);
      if (selectedItemKey === key) {
        onSelectItem(null);
      }
    } catch (err) {
      console.error("Failed to delete file:", err);
    } finally {
      setDeleteConfirm({ isOpen: false, type: "file", item: null });
    }
  };

  const handleConfirmDelete = () => {
    if (deleteConfirm.type === "file") {
      performFileDelete();
    } else {
      performFolderDelete();
    }
  };

  const allFiles = useMemo(
    () => r2Items.filter((item) => !item.isFolder),
    [r2Items],
  );

  const getTargetFolderName = useCallback(() => {
    if (!selectedItemKey) return "root";
    const selectedFolder = folders.find((f) => f.key === selectedItemKey);
    if (selectedFolder) return selectedFolder.name;
    const lastSlash = selectedItemKey.lastIndexOf("/");
    if (lastSlash > 0) {
      const folderKey = selectedItemKey.substring(0, lastSlash + 1);
      const folder = folders.find((f) => f.key === folderKey);
      if (folder) return folder.name;
    }
    return "root";
  }, [selectedItemKey, folders]);

  const handleRefresh = useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      if (unsavedCount > 0) {
        await saveAllUnsaved();
      }
      await listNotes(true);
    } catch (err) {
      console.error("[Refresh] Error:", err);
    } finally {
      setIsManualRefreshing(false);
    }
  }, [unsavedCount, saveAllUnsaved, listNotes]);

  return (
    <>
      <aside className="h-full flex flex-col border rounded-xl bg-card overflow-hidden relative z-[1]">
        {/* Brand Header */}
        <div className="p-4 flex items-center gap-2 border-b">
          <Cloud className="h-5 w-5 text-primary" />
          <span className="text-lg font-bold">R2.DRIVE</span>
        </div>

        {/* Action Buttons */}
        <div className="p-3 border-b">
          <div className="flex gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button onClick={onCreateNote} className="flex-1" size="sm">
                  <Plus className="h-4 w-4 mr-1" />
                  New
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Create new file in {getTargetFolderName()}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="icon" onClick={onUpload}>
                  <Upload className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Upload file to {getTargetFolderName()}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleNewFolderClick}
                >
                  <FolderPlus className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>New folder</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Search */}
        <div className="p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {/* File Tree */}
        <ScrollArea className="flex-1 min-h-0" hideScrollbar>
          <nav className="p-2 pr-3 space-y-1">
            {isLoading && (
              <div className="flex items-center justify-center py-8">
                <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />
                <span className="ml-2 text-sm text-muted-foreground">
                  Loading...
                </span>
              </div>
            )}

            {error && !isLoading && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30">
                <p className="text-sm text-destructive mb-2">Failed to load</p>
                <p className="text-xs text-muted-foreground mb-2">{error}</p>
                <Button variant="outline" size="sm" onClick={() => listNotes()}>
                  Retry
                </Button>
              </div>
            )}

            {!isLoading &&
              !error &&
              r2Items.length === 0 &&
              !isCreatingFolder && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <File className="h-8 w-8 mb-2 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">No files yet</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Create your first file to get started
                  </p>
                </div>
              )}

            {!isLoading && !error && (
              <>
                {isCreatingFolder && (
                  <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-muted">
                    <Folder className="h-4 w-4 text-primary" />
                    <Input
                      ref={newFolderInputRef}
                      type="text"
                      value={newFolderName}
                      onChange={handleNewFolderNameChange}
                      onKeyDown={handleNewFolderKeyDown}
                      onBlur={handleCancelNewFolder}
                      placeholder="Folder name"
                      className={cn(
                        "h-7 text-sm",
                        createFolderError && "border-destructive",
                      )}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleCreateFolder();
                      }}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleCancelNewFolder();
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
                {createFolderError && isCreatingFolder && (
                  <p className="text-xs text-destructive px-2">
                    {createFolderError}
                  </p>
                )}

                {/* Root level files */}
                {filteredFilesByFolder[""]?.map((file) => (
                  <FileItem
                    key={file.key}
                    item={file}
                    isSelected={selectedItemKey === file.key}
                    onClick={() => handleItemClick(file)}
                    onRename={handleFileRename}
                    onDelete={handleFileDelete}
                    allFiles={allFiles}
                  />
                ))}

                {/* Folders */}
                {folders.map((folder) => {
                  const folderFiles = filteredFilesByFolder[folder.key] || [];
                  const isOpen = openFolders.includes(folder.key);
                  const isRenaming = renamingFolderKey === folder.key;
                  const isSelected = selectedItemKey === folder.key;

                  if (searchQuery && folderFiles.length === 0) return null;

                  return (
                    <div key={folder.key}>
                      <ContextMenu>
                        <ContextMenuTrigger asChild>
                          <div
                            className={cn(
                              "group flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors",
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "hover:bg-accent/10 dark:hover:bg-accent/30",
                            )}
                            onClick={() =>
                              !isRenaming && handleItemClick(folder)
                            }
                          >
                            <ChevronRight
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isSelected
                                  ? "text-primary-foreground/70"
                                  : "text-muted-foreground",
                                isOpen && "rotate-90",
                              )}
                            />
                            <Folder
                              className={cn(
                                "h-4 w-4",
                                isSelected
                                  ? "text-primary-foreground"
                                  : "text-primary",
                              )}
                            />

                            {isRenaming ? (
                              <>
                                <Input
                                  ref={renameFolderInputRef}
                                  type="text"
                                  value={renameFolderName}
                                  onChange={handleRenameFolderNameChange}
                                  onKeyDown={handleRenameKeyDown}
                                  onClick={(e) => e.stopPropagation()}
                                  className={cn(
                                    "h-7 flex-1 text-sm",
                                    renameFolderError && "border-destructive",
                                  )}
                                />
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleConfirmRename();
                                  }}
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCancelRename();
                                  }}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </>
                            ) : (
                              <span className="text-sm flex-1 truncate">
                                {folder.name}
                              </span>
                            )}
                          </div>
                        </ContextMenuTrigger>
                        <ContextMenuContent>
                          <ContextMenuItem
                            onClick={() => {
                              setRenamingFolderKey(folder.key);
                              setRenameFolderName(folder.name);
                              setRenameFolderError(null);
                            }}
                          >
                            <Pencil className="h-4 w-4 mr-2" />
                            Rename
                          </ContextMenuItem>
                          <ContextMenuSeparator />
                          <ContextMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => {
                              const filesInFolder =
                                filesByFolder[folder.key] || [];
                              setDeleteConfirm({
                                isOpen: true,
                                type: "folder",
                                item: folder,
                                fileCount: filesInFolder.length,
                              });
                            }}
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete
                          </ContextMenuItem>
                        </ContextMenuContent>
                      </ContextMenu>
                      {renameFolderError && isRenaming && (
                        <p className="text-xs text-destructive px-2 mt-1">
                          {renameFolderError}
                        </p>
                      )}

                      {isOpen && (
                        <div className="pl-4 mt-1 space-y-0.5">
                          {folderFiles.map((file) => (
                            <FileItem
                              key={file.key}
                              item={file}
                              isSelected={selectedItemKey === file.key}
                              onClick={() => handleItemClick(file)}
                              onRename={handleFileRename}
                              onDelete={handleFileDelete}
                              allFiles={allFiles}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </nav>
        </ScrollArea>

        {/* Bottom: Status & Settings */}
        <div className="p-3 flex items-center justify-between border-t">
          <div className="flex items-center gap-2">
            {saveStatus === "saving" ? (
              <>
                <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                <span className="text-xs text-primary">Saving...</span>
              </>
            ) : saveStatus === "unsaved" || unsavedCount > 0 ? (
              <>
                <div className="h-2 w-2 rounded-full bg-yellow-500" />
                <span className="text-xs text-yellow-500">
                  {unsavedCount} Unsaved
                </span>
              </>
            ) : (
              <>
                <div className="h-2 w-2 rounded-full bg-green-500" />
                <span className="text-xs text-green-500">Synced</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleRefresh}
                  disabled={showRefreshingIndicator}
                >
                  <RefreshCw
                    className={cn(
                      "h-4 w-4",
                      showRefreshingIndicator && "animate-spin",
                    )}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {unsavedCount > 0
                  ? `Refresh (will save ${unsavedCount} file${unsavedCount > 1 ? "s" : ""})`
                  : "Refresh"}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={onOpenSettings}>
                  <Settings className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Settings</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={deleteConfirm.isOpen}
        onOpenChange={(open) =>
          !open && setDeleteConfirm({ isOpen: false, type: "file", item: null })
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteConfirm.type === "folder"
                ? "Delete Folder"
                : "Delete File"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteConfirm.type === "folder" &&
              deleteConfirm.fileCount &&
              deleteConfirm.fileCount > 0
                ? `Delete folder "${deleteConfirm.item?.name}" and all ${deleteConfirm.fileCount} file(s) inside? This action cannot be undone.`
                : `Delete "${deleteConfirm.item?.name}"? This action cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// File type icon component
function FileTypeIcon({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  switch (category) {
    case "markdown":
    case "text":
      return <FileText className={className} />;
    case "code":
      return <FileCode className={className} />;
    case "image":
      return <FileImage className={className} />;
    case "json":
      return <FileJson className={className} />;
    default:
      return <File className={className} />;
  }
}

// File item component
function FileItem({
  item,
  isSelected,
  onClick,
  onRename,
  onDelete,
  allFiles,
}: {
  item: R2Item;
  isSelected: boolean;
  onClick: () => void;
  onRename?: (oldKey: string, newKey: string) => Promise<void>;
  onDelete?: (key: string) => Promise<void>;
  allFiles: R2Item[];
}) {
  const category = getFileCategory(item.name);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newName, setNewName] = useState(item.name);
  const [renameError, setRenameError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { isUnlocked } = useEncryptionSession();
  const { hasUnsavedChanges } = useAutoSave();
  const isUnsaved = hasUnsavedChanges(item.key);

  useEffect(() => {
    if (isRenaming && inputRef.current) {
      inputRef.current.focus();
      const dotIndex = item.name.lastIndexOf(".");
      if (dotIndex > 0) {
        inputRef.current.setSelectionRange(0, dotIndex);
      } else {
        inputRef.current.select();
      }
    }
  }, [isRenaming, item.name]);

  const fileExists = useCallback(
    (name: string) => {
      const normalizedName = name.toLowerCase().trim();
      return allFiles.some(
        (f) => f.name.toLowerCase() === normalizedName && f.key !== item.key,
      );
    },
    [allFiles, item.key],
  );

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setNewName(value);
    if (value.trim() && fileExists(value)) {
      setRenameError("File already exists");
    } else if (value.includes("/")) {
      setRenameError("Invalid character: /");
    } else {
      setRenameError(null);
    }
  };

  const handleConfirmRename = async () => {
    const trimmedName = newName.trim();
    if (!trimmedName || trimmedName === item.name) {
      setIsRenaming(false);
      return;
    }
    if (fileExists(trimmedName)) {
      setRenameError("File already exists");
      return;
    }
    if (trimmedName.includes("/")) {
      setRenameError("Invalid character: /");
      return;
    }
    try {
      const lastSlash = item.key.lastIndexOf("/");
      const newKey =
        lastSlash > 0
          ? item.key.substring(0, lastSlash + 1) + trimmedName
          : trimmedName;
      await onRename?.(item.key, newKey);
      setIsRenaming(false);
      setRenameError(null);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : "Failed to rename");
    }
  };

  const handleCancelRename = () => {
    setIsRenaming(false);
    setNewName(item.name);
    setRenameError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleConfirmRename();
    } else if (e.key === "Escape") {
      handleCancelRename();
    }
  };

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors",
              isSelected
                ? "bg-primary text-primary-foreground"
                : "hover:bg-accent/10 dark:hover:bg-accent/30",
            )}
            onClick={() => !isRenaming && onClick()}
          >
            {item.isEncrypted ? (
              isUnlocked ? (
                <Unlock
                  className={cn(
                    "h-4 w-4",
                    isSelected ? "text-green-300" : "text-green-500",
                  )}
                />
              ) : (
                <Lock
                  className={cn(
                    "h-4 w-4",
                    isSelected ? "text-yellow-300" : "text-yellow-500",
                  )}
                />
              )
            ) : (
              <FileTypeIcon
                category={category}
                className={cn(
                  "h-4 w-4",
                  isSelected
                    ? "text-primary-foreground/70"
                    : "text-muted-foreground",
                )}
              />
            )}

            {isRenaming ? (
              <>
                <Input
                  ref={inputRef}
                  type="text"
                  value={newName}
                  onChange={handleNameChange}
                  onKeyDown={handleKeyDown}
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    "h-7 flex-1 text-sm",
                    renameError && "border-destructive",
                  )}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleConfirmRename();
                  }}
                >
                  <Check className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCancelRename();
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                {isUnsaved && (
                  <span className="text-yellow-500 font-bold">•</span>
                )}
                <span className="text-sm flex-1 truncate">{item.name}</span>
              </>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem
            onClick={() => {
              setIsRenaming(true);
              setNewName(item.name);
              setRenameError(null);
            }}
          >
            <Pencil className="h-4 w-4 mr-2" />
            Rename
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => onDelete?.(item.key)}
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {renameError && isRenaming && (
        <p className="text-xs text-destructive px-2 mt-1">{renameError}</p>
      )}
    </div>
  );
}
