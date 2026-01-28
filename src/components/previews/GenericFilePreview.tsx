import { invoke } from '@tauri-apps/api/core';
import type { R2Item } from '../../types';
import { formatFileSize, getFileCategory } from '../../types';
import { Download, FileText, FileCode, FileImage, File } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

function FileTypeIcon({ category, className }: { category: string; className?: string }) {
  const iconClass = className || '';
  switch (category) {
    case "markdown":
    case "text":
      return <FileText className={iconClass} />;
    case "code":
      return <FileCode className={iconClass} />;
    case "image":
      return <FileImage className={iconClass} />;
    default:
      return <File className={iconClass} />;
  }
}

interface GenericFilePreviewProps {
  item: R2Item;
}

function getFileTypeName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const typeMap: Record<string, string> = {
    'pdf': 'PDF Document',
    'doc': 'Word Document',
    'docx': 'Word Document',
    'xls': 'Excel Spreadsheet',
    'xlsx': 'Excel Spreadsheet',
    'ppt': 'PowerPoint Presentation',
    'pptx': 'PowerPoint Presentation',
    'txt': 'Text File',
    'rtf': 'Rich Text File',
    'csv': 'CSV File',
    'zip': 'ZIP Archive',
    'rar': 'RAR Archive',
    '7z': '7-Zip Archive',
    'tar': 'TAR Archive',
    'gz': 'GZip Archive',
    'js': 'JavaScript File',
    'ts': 'TypeScript File',
    'jsx': 'React JSX File',
    'tsx': 'React TSX File',
    'py': 'Python File',
    'rs': 'Rust File',
    'go': 'Go File',
    'java': 'Java File',
    'c': 'C Source File',
    'cpp': 'C++ Source File',
    'h': 'C Header File',
    'css': 'CSS Stylesheet',
    'scss': 'SCSS Stylesheet',
    'html': 'HTML File',
    'xml': 'XML File',
    'yaml': 'YAML File',
    'yml': 'YAML File',
    'toml': 'TOML File',
    'sh': 'Shell Script',
    'mp3': 'MP3 Audio',
    'wav': 'WAV Audio',
    'flac': 'FLAC Audio',
    'mp4': 'MP4 Video',
    'mov': 'QuickTime Video',
    'avi': 'AVI Video',
    'mkv': 'MKV Video',
    'webm': 'WebM Video',
    'enc': 'Encrypted File',
  };
  return typeMap[ext] || `${ext.toUpperCase()} File`;
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return 'Unknown';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function GenericFilePreview({ item }: GenericFilePreviewProps) {
  const category = getFileCategory(item.name);
  const extension = item.name.split('.').pop()?.toLowerCase() || '';

  const handleDownload = async () => {
    try {
      await invoke('download_file', { key: item.key });
    } catch (err) {
      console.error('Download failed:', err);
    }
  };

  return (
    <main className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
          <span className="text-muted-foreground mr-1">FILE://</span>
          <span className="text-accent">{item.key}</span>
        </Badge>
      </div>

      {/* File Info Container */}
      <Card className="flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="px-4 py-2 flex items-center justify-between border-b">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">
              {item.name}
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              {extension.toUpperCase()}
            </Badge>
          </div>
          <Button onClick={handleDownload} size="sm">
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
        </div>

        {/* File Info Display */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-8 bg-muted/30">
          <div className="text-center max-w-md">
            {/* Large File Icon */}
            <div className="w-24 h-24 mx-auto mb-6 rounded-2xl flex items-center justify-center bg-card border shadow-sm">
              <FileTypeIcon category={category} className="w-12 h-12 text-accent" />
            </div>

            {/* File Name */}
            <h2 className="text-lg font-medium mb-2 break-all text-foreground">
              {item.name}
            </h2>

            {/* File Type */}
            <p className="text-sm text-muted-foreground mb-6">
              {getFileTypeName(item.name)}
            </p>

            {/* File Details Grid */}
            <Card className="p-4">
              <div className="grid grid-cols-2 gap-4 text-left">
                <div>
                  <span className="text-[10px] font-medium tracking-wider block mb-1 text-muted-foreground uppercase">
                    Size
                  </span>
                  <span className="text-sm font-medium text-accent">
                    {formatFileSize(item.size || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-medium tracking-wider block mb-1 text-muted-foreground uppercase">
                    Type
                  </span>
                  <span className="text-sm font-medium text-foreground">
                    {extension.toUpperCase()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-medium tracking-wider block mb-1 text-muted-foreground uppercase">
                    Modified
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatDate(item.lastModified)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-medium tracking-wider block mb-1 text-muted-foreground uppercase">
                    Path
                  </span>
                  <span className="text-sm text-muted-foreground truncate block" title={item.key}>
                    {item.key.includes('/') ? item.key.substring(0, item.key.lastIndexOf('/')) || '/' : '/'}
                  </span>
                </div>
              </div>
            </Card>

            {/* Download CTA */}
            <Button onClick={handleDownload} className="mt-6 w-full" size="lg">
              <Download className="h-5 w-5 mr-2" />
              Download File
            </Button>

            {/* Preview Note */}
            <p className="mt-4 text-xs text-muted-foreground">
              Preview not available for this file type
            </p>
          </div>
        </div>
      </Card>
    </main>
  );
}
