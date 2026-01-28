import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { R2Item } from '../../types';
import { formatFileSize } from '../../types';
import { Download, ZoomIn, ZoomOut, ImageIcon, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface ImagePreviewProps {
  item: R2Item;
}

function getMimeType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const mimeMap: Record<string, string> = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'gif': 'image/gif',
    'webp': 'image/webp',
    'svg': 'image/svg+xml',
    'ico': 'image/x-icon',
  };
  return mimeMap[ext || ''] || 'image/png';
}

export function ImagePreview({ item }: ImagePreviewProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let url: string | null = null;

    const loadImage = async () => {
      setIsLoading(true);
      setError(null);
      setZoom(1);

      try {
        // Get binary content from R2
        const data = await invoke<number[]>('get_file_binary', { key: item.key });
        const blob = new Blob([new Uint8Array(data)], { type: getMimeType(item.name) });
        url = URL.createObjectURL(blob);
        setImageUrl(url);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load image');
      } finally {
        setIsLoading(false);
      }
    };

    loadImage();

    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.key, item.name]);

  const handleDownload = async () => {
    try {
      await invoke('download_file', { key: item.key });
    } catch (err) {
      console.error('Download failed:', err);
    }
  };

  const handleZoomIn = () => setZoom(z => Math.min(4, z + 0.25));
  const handleZoomOut = () => setZoom(z => Math.max(0.25, z - 0.25));
  const handleZoomReset = () => setZoom(1);

  return (
    <main className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4">
          <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
            <span className="text-muted-foreground mr-1">FILE://</span>
            <span className="text-accent">{item.key}</span>
          </Badge>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="text-accent">&gt;</span>
            <span>SIZE: {formatFileSize(item.size || 0)}</span>
            <span className="text-border">|</span>
            <span>TYPE: {item.name.split('.').pop()?.toUpperCase()}</span>
          </div>
        </div>
      </div>

      {/* Image Container */}
      <Card className="flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="px-4 py-2 flex items-center justify-between border-b">
          <span className="text-sm font-medium">
            {item.name}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={handleZoomOut}
              title="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleZoomReset}
              className="min-w-[60px] font-mono text-xs"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleZoomIn}
              title="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <div className="w-px h-6 mx-2 bg-border" />
            <Button onClick={handleDownload} size="sm">
              <Download className="h-4 w-4 mr-2" />
              Download
            </Button>
          </div>
        </div>

        {/* Image Display */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-4 bg-muted/50">
          {isLoading ? (
            <div className="flex flex-col items-center gap-3">
              <RefreshCw className="h-8 w-8 animate-spin text-accent" />
              <span className="text-sm text-muted-foreground">
                Loading image...
              </span>
            </div>
          ) : error ? (
            <div className="text-center">
              <ImageIcon className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
              <span className="text-sm text-destructive block mb-2">
                Failed to load image
              </span>
              <span className="text-xs text-muted-foreground">{error}</span>
            </div>
          ) : (
            <img
              src={imageUrl!}
              alt={item.name}
              style={{
                transform: `scale(${zoom})`,
                transition: 'transform 0.2s ease',
                maxWidth: zoom <= 1 ? '100%' : 'none',
                maxHeight: zoom <= 1 ? '100%' : 'none',
                objectFit: 'contain',
                imageRendering: zoom > 2 ? 'pixelated' : 'auto'
              }}
              draggable={false}
            />
          )}
        </div>
      </Card>
    </main>
  );
}
