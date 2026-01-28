export interface Note {
  id: string;
  title: string;
  folderId: string;
  encrypted?: boolean;
  content?: string;
  createdAt: string;
  modifiedAt: string;
}

// R2 flat storage item - can be file or folder (simulated via "/" separator)
export interface R2Item {
  key: string;           // Full path like "work/project-2024.md" or "work/"
  name: string;          // Display name like "project-2024.md" or "work"
  isFolder: boolean;     // true if key ends with "/"
  isEncrypted: boolean;  // true if ends with ".md.enc"
  size?: number;         // File size in bytes
  lastModified?: string; // ISO date string
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  noteCount: number;
}

export interface Theme {
  id: string;
  name: string;
  colors: [string, string, string];
  gradient: string;
  isDark: boolean;
}

export interface Vault {
  name: string;
  path: string;
  noteCount: number;
  folderCount: number;
  size: string;
  isActive?: boolean;
}

// File category for preview routing
export type FileCategory =
  | 'markdown'   // .md, .md.enc
  | 'image'      // .jpg, .png, .gif, .webp, .svg
  | 'json'       // .json
  | 'code'       // .js, .ts, .css, .html, .py, .rs
  | 'document'   // .pdf, .txt
  | 'media'      // .mp4, .mp3, .webm
  | 'other';

// Get file category from file name
export function getFileCategory(fileName: string): FileCategory {
  const ext = fileName.split('.').pop()?.toLowerCase();

  if (!ext) return 'other';

  // Encrypted MD files
  if (fileName.endsWith('.md.enc')) return 'markdown';

  const categoryMap: Record<string, FileCategory> = {
    'md': 'markdown',
    'jpg': 'image', 'jpeg': 'image', 'png': 'image',
    'gif': 'image', 'webp': 'image', 'svg': 'image', 'ico': 'image',
    'json': 'json',
    'js': 'code', 'ts': 'code', 'tsx': 'code', 'jsx': 'code',
    'css': 'code', 'html': 'code', 'py': 'code', 'rs': 'code',
    'go': 'code', 'java': 'code', 'c': 'code', 'cpp': 'code',
    'pdf': 'document', 'txt': 'document',
    'mp4': 'media', 'webm': 'media', 'mp3': 'media', 'wav': 'media',
    'ogg': 'media', 'mov': 'media',
  };

  return categoryMap[ext] || 'other';
}

// Check if file is editable (only markdown)
export function isEditable(category: FileCategory): boolean {
  return category === 'markdown';
}

// Format file size for display
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${units[i]}`;
}

// TOC item for markdown preview
export interface TocItem {
  level: number;
  title: string;
  id: string;
}
